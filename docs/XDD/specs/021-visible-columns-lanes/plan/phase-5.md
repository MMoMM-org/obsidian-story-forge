---
title: "Phase 5: Wiring in the Anvil, main.ts and settings"
status: completed
version: "1.0"
phase: 5
---

# Phase 5: Wiring in the Anvil, main.ts and settings

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Interface Specifications; lines: 244-274]` — inbound and outbound interfaces
- `[ref: SDD/Internal API Changes; lines: 732-742]` — `AnvilViewOpts.layouts`, `refreshLayouts()`
- `[ref: SDD/Integration Points; lines: 781-800]` — AnvilView ↔ main.ts ↔ data.json, the settings row
- `[ref: SDD/Primary Flow; lines: 955-992]` — `_layoutAction`, `panel.update`, announcements
- `[ref: SDD/Secondary flows; lines: 994-1010]` — Character picker, section collapse
- `[ref: SDD/Runtime View W6; lines: 1106-1124]` — Reset layout vs Reset all
- `[ref: SDD/Error Handling; lines: 1141-1173]` — save failure Notice, last-visible re-check from fresh state, panel anchor gone
- `[ref: SDD/Architecture Decisions ADR-2, ADR-5]`
- `[ref: SDD/Implementation Gotchas; lines: 1594-1599]` — section toggles and the scope, Reset all and open Anvils
- Mockups C1, C2a, C3, C7a, T1a, T1b, P1, P2, P3a, S1; open points P8, P10
- Code: `src/anvil/AnvilView.ts` (opts :302-326, `inMemorySwimlaneBy` :352, `_collapse` :373 and its uses
  :777, :1204, :1411, :1422, :1758, bars in `onOpen` :560-601, `_syncToggle` :821, `_scopeKey` :1146,
  `_render` switch :1184-1207, `_renderTimeline` :1403, `_renderKanban` :1429, routers :645-669,
  `_announce` :1619), `src/main.ts` (opts wiring :270-304, `_saveOperational` :682, `setWrittenFrom`
  :693, `saveSettings` :700), `src/settings/SettingsTab.ts` (:372-375, :424),
  `test/anvil/AnvilView.swimlanePersist.test.ts`, `test/anvil/AnvilView.boardGroupBy.test.ts`,
  `test/main.swimlaneBy.test.ts`, `test/main.writtenFrom.test.ts`

**Key Decisions**:
- Only `AnvilView` knows the scope and the current (view, grouping); only `main.ts` knows
  `PluginSettings`. `layouts` copies the `board`/`timeline` opts shape; absent → in-memory record.
- One `_layoutAction` for toggle, move, collapse, Show all and Reset layout, from every entry point
  (panel, header menu, chevron, strip, chip, section toggle). It re-reads `layouts.get()` and enforces
  the last-visible rule on fresh state; a refused action writes nothing and announces
  "At least one stays visible".
- **ADR-5**: `AnvilView` stops using `CollapseStore`; Rail → `("timeline", scope, "rail")`, Plotlines →
  `("plotlines", scope, "groups")`, chosen from the current tab, not the element.
- `_saveLayouts` calls `dataFile.update` directly (not `saveSettings`), warns, and shows one Notice per
  run of failures: "Couldn't save the view layout. It shows now and is lost when Obsidian restarts."

**Notes from phase 3 (reviews, 2026-12-29)**:
- A view that empties or re-renders its host while a layout panel is open must call `handle.close(false)` first (and on unload); otherwise the panel's document `pointerdown` listener lingers until the next pointerdown.
- Panel styles (`.sf-lp*`, sheet, scrim) are still unstyled — T4.6. Placement uses `--sf-fixed-top/-left` (renamed from `--sf-kb-more-*`).
- `PanelItem.count` is optional (absent for "+ New"); the column header menu is `openColumnMenu(anchor, columnCaps(laid, boardKey(column), layout), actions)`; drop text comes from the strategy's optional `describeDrop`.

**Notes from phase 4 (T4.6, 2026-12-29)**:
- Use exactly the styled class names: `.sf-ws-layout-btn`, `.sf-ws-pgbar`, `.sf-ws-plbar`; hide a bar by toggling its `--hidden` class (`.sf-ws-pgbar--hidden`, `.sf-ws-plbar--hidden`), never `el.hidden` on an element whose class sets `display`.
- Renderer layout deps: `KanbanDeps.layout` (KanbanLayoutDeps), `TimelineOptions.layout` (TimelineLayoutDeps {summary, openPanel, showAll}), `renderPlotgrid(host, model, stages, layout?)` (PlotgridLayoutDeps {summary, showAll}), `PlotlinesDeps.layout` (PlotlinesLayoutDeps {summary, openPanel, showAll}); renderers get `boardLayout(...).columns` / `laneLayout(...).grid` / `plotgridLayout(...).model` / `groupLayout(...).groups`.

- The layout button must sit inside `.sf-ws-head` (its CSS is scoped `.sf-ws-head button.sf-ws-layout-btn` to beat Obsidian's `button:not(.clickable-icon)`); the Plotgrid/Plotlines bars too.

**Dependencies**:
- Phases 1–4.

---

## Tasks

This phase connects the pure layout core and the renderers to the Anvil, persists every layout through
plugin data, and adds the settings row that clears all layouts.

- [x] **T5.1 Anvil layout host: opts, `_layoutAction`, panel lifecycle, Board** `[ref: SDD/Primary Flow; lines: 955-992; PRD F1-1, F1-4, F1-5, F1-6, F1-8, F4-2, F4-3, F5-1, F5-5, F6-1, F6-2, F7-2]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Error Handling; lines: 1158-1169]`; `AnvilView.ts` `_renderKanban`, `_scopeKey`,
     `_announce`, the Board bar in `onOpen`; mockups C1, C2a, C3, C6, C7a.
  2. Test (RED, `test/anvil/AnvilView.layout.test.ts` NEW):
     - the Board bar has a native "Columns" button after Group by, label and `aria-label` from
       `buttonText` (F1-1, F5-1); activating it opens the panel with the Board `PanelModel`;
     - a checkbox change: `layouts.set` called once with the `withLayout` record, the Board redraws
       without the column, the panel stays open with focus kept, the live region says
       `ANNOUNCE.hidden(...)` (F1-4); Show all and Reset layout likewise (F1-5, F1-6); a move announces
       "<item> moved to position n of m" and keeps focus (F6-1, F6-2);
     - **last-visible from fresh state**: after a render, another writer's record hides every other
       column; hiding the remaining one through `_layoutAction` is refused: no `set`, no redraw,
       "At least one stays visible" announced (F1-8);
     - header chevron, strip, menu Hide/Move and chip all go through `_layoutAction`; the strip expands
       (F7-2); the chip opens the panel;
     - scope switch: another scope shows the natural Board; switching back restores the first (F4-2);
       Group by Status → Act → Status keeps each grouping's layout (F4-3);
     - the panel closes when the `(view, scope, grouping)` id changes, on tab switch and on `onClose`;
     - an outside edit moving a scene into a hidden column updates button and chip on the next redraw
       (F5-5);
     - without `opts.layouts`, an in-memory record lives as long as the view.
  3. Implement: in `src/anvil/AnvilView.ts`: `opts.layouts` + in-memory fallback, the Columns button,
     `_layoutTarget()`, `_layoutAction()`, panel open/update/close, `_renderKanban` through
     `boardLayout` with `KanbanDeps.layout`.
  4. Validate: suite green, existing AnvilView tests unchanged; lint, typecheck, typecheck:test clean;
     mutation-check per the README table (T5.1 row), including "last-visible from fresh state".
  5. Success:
     - [ ] Every layout entry point reaches one `_layoutAction` `[ref: SDD/Responsibility matrix; AnvilView]`
     - [ ] A layout action never writes a note `[ref: PRD F9-1]`

- [x] **T5.2 Timeline, Plotgrid and Plotlines bars; section collapse; Character picker** `[ref: SDD/Secondary flows; lines: 994-1010; PRD F1-1, F1-2, F1-9, F4-3, F4-4, F4-11, F5-4, F7-9, F8-1, F8-5, F10-5]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Architecture Decisions ADR-5; lines: 1438-1450]`; `_syncToggle`, `_render` switch,
     `_renderTimeline`, the section toggle router (:1758); mockups T1a, T1b, P1, P2, P3a; P8.
  2. Test (RED, `test/anvil/AnvilView.layout.test.ts`; MOD `test/anvil/AnvilView.swimlanePersist.test.ts`,
     `test/anvil/AnvilView.m6.test.ts`):
     - the swimlane picker lists POV, Location, Plotline, Character, built from `SWIMLANE_KEYS` and a
       label table; choosing Character stores it and draws Character lanes (F8-1);
     - "Lanes" button only in swimlane mode; none in Rail mode (F1-9). "Lane choices kept" means:
       switching Rail → Swimlane → Rail → Swimlane keeps the swimlane key picker value and that key's
       lane layout (hidden, order) unchanged; the mode switch writes nothing. Separately, Reset layout
       and Reset all clear only layouts and keep the swimlane key and the Board group-by value; each swimlane key has its own layout (F4-3, F8-5);
     - new `.sf-ws-pgbar` and `.sf-ws-plbar` bars with "Columns" / "Groups" buttons, shown only on their
       tabs via the `--hidden` class (F1-1, F1-2); the Plotgrid button counts hidden columns only (F5-4);
     - hiding a plotline in the Timeline leaves Plotgrid and Plotlines unchanged (F4-4);
     - Rail section toggle writes `collapsed` of `timeline/rail`, Plotlines of `plotlines/groups`, both
       per scope, survive a reopen through `layouts.get()`, and never count as hidden (F4-11); Board
       collapse of `act:2` and Rail collapse of `act:2` are independent (F7-9);
     - `AnvilView` no longer calls `CollapseStore` (spy); `SidebarView` behaviour unchanged;
     - `refreshLayouts()` closes an open panel and redraws;
     - bars wrap at phone width (class check; visual check in T6.2) (F10-5).
  3. Implement: in `src/anvil/AnvilView.ts`: bar buttons per view, the two new bars and `_syncToggle`,
     picker from `SWIMLANE_KEYS`, `_renderTimeline`/Plotgrid/Plotlines through their adapters with the
     note and fallback deps, section collapse through `_layoutAction`, removal of `_collapse`,
     `refreshLayouts()`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T5.2 row).
  5. Success:
     - [ ] 4 of 4 views have the control; 4 swimlane keys offered `[ref: PRD/Success Metrics; Adoption]`
     - [ ] Rail and Plotlines section collapse survive closing the Anvil `[ref: PRD F4-11]`

- [x] **T5.3 Settings row: Reset all view layouts** `[ref: SDD/Directory Map; lines: 503-505; PRD F12-1, F12-2]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: mockup S1; open point P10; `src/settings/sceneStagesRows.ts` (a drawn row) and
     `test/settings/sceneStagesRows.test.ts`.
  2. Test (RED, `test/settings/viewLayoutsRow.test.ts` NEW):
     - first state: name "Reset all view layouts", the S1 description, a "Reset…" button;
     - activating it replaces the row content inline (not a modal) with "Reset all view layouts?", the
       S1 text, Cancel and "Reset all" (P10);
     - Cancel returns to the first state and calls nothing (F12-2); "Reset all" calls
       `deps.resetViewLayouts()` once and returns to the first state when it settles (F12-1);
     - a rejected reset does not leave the row in the confirm state.
  3. Implement: create `src/settings/viewLayoutsRow.ts` with `renderResetLayoutsRow(setting, deps)`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T5.3 row).
  5. Success: the row matches S1 in both states `[ref: mockups S1]`

- [x] **T5.4 Plugin wiring: persistence, save notice, Reset all** `[ref: SDD/Integration Points; lines: 781-800; PRD F4-1, F4-5, F4-10, F7-7, F9-1, F12-1, F12-3]` `[activity: backend-api]`

  1. Prime: `[ref: SDD/Error Handling; lines: 1143-1151]`; `[ref: SDD/Runtime View W6]`; `main.ts` opts
     wiring, `_saveOperational`, `setWrittenFrom` (refresh pattern); `SettingsTab.ts` groups.
  2. Test (RED, `test/main.viewLayouts.test.ts` NEW; MOD `test/settings/settingsGroups.test.ts`):
     - `layouts.get` returns `settings.viewLayouts`; `set` replaces it and saves through `dataFile.update`;
       a reload (serialise → `normalizeSettings`) restores every view and grouping, Rail and Plotlines
       collapse included (F4-1, F7-7); a default layout leaves no key in `data.json` (F4-5);
     - a rejected save: `console.warn` with the `[StoryForge]` prefix, one Notice with the SDD text,
       no second Notice on the next failure, a Notice again after a good save then a failure; the
       in-memory record keeps the change (F4-10);
     - spies on `processFrontMatter`, `vault.modify` and the undo journal over hide, show, move,
       collapse, expand, Show all, Reset layout and Reset all: zero calls; `data.json` differs only in
       `settings.viewLayouts`; ↶ ↷ state unchanged (F9-1);
     - `resetViewLayouts()` sets `{}`, saves, calls `refreshLayouts()` on every open Anvil leaf; keeps
       `boardGroupBy`, `timelineSwimlaneBy`, `writtenFrom` (F12-1, F12-3);
     - settings tab: a "View layouts" group after "Scene stages" with the row, wired to
       `plugin.resetViewLayouts` (`settingsGroups`).
  3. Implement: in `src/main.ts`: `layouts` opts, `_saveLayouts` with the one-Notice flag,
     `resetViewLayouts()`, Anvil refresh; in `src/settings/SettingsTab.ts`: the group and row.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T5.4 row).
  5. Success:
     - [ ] 100 % of layout choices survive a restart in their scope and grouping `[ref: PRD/Success Metrics; Quality]`
     - [ ] 0 story-data writes from any layout action `[ref: PRD F9-1]`

- [x] **T5.5 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, typecheck:test, typecheck:mock, build. Run `npm run dev` into
    the test vault only if the user asks; otherwise jsdom only. Compare bar order and texts with C1, T1a,
    T1b, P1, P2, S1. Confirm `collapseStore.ts` and `SidebarView` are unchanged. Check every T5.x
    mutation result is in its commit body.

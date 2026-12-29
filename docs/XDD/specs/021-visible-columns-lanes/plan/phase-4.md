---
title: "Phase 4: Renderers for the four views"
status: completed
version: "1.0"
phase: 4
---

# Phase 4: Renderers for the four views

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 714-730]` — `BoardColumn` flags, `KanbanLayoutDeps`, `KanbanDeps.layout?`, `describeDrop`
- `[ref: SDD/Runtime View W1, W2, W3; lines: 1019-1075]` — chip counts, drag over hidden and collapsed columns, the collapsed unknown-stage strip, keyboard skip
- `[ref: SDD/Error Handling; lines: 1155-1157, 1170-1171]` — `allHidden` note, drops onto non-targets
- `[ref: SDD/User Interface & UX; lines: 1262-1266, 1317-1326]` — design system, strip sketch
- `[ref: SDD/Quality Requirements; lines: 1479-1499]` — no write into hidden or refused columns, accessibility, contrast, named mutations
- `[ref: SDD/Implementation Gotchas; lines: 1569-1597]` — hidden columns stay in the strategy's array, `ownIdx`, `hidden` attribute, swimlane grid early test
- `[ref: SDD/Architecture Decisions ADR-1, ADR-5, ADR-6]`
- Mockups C1, C3, C4a, C4b, C7a, C7b, C8b, C9, C10a, T1a, T1b, P1, P2, P3a/b, L1; open points P4, P5, P6, P11, P12
- Code: `src/workspace/renderKanban.ts` (`makeBoardDraggable` :159, `neighbour()` :196-203, `fieldEntry`
  :213-214, `refuses()`, `promptChapter`, `renderKanban` :330, `renderColumn`/`renderColumnHead`,
  `renderNewColumn`), `src/workspace/boardGrouping.ts` (`newColumnValue` :259),
  `src/workspace/renderTimeline.ts`, `renderPlotgrid.ts`, `renderPlotlines.ts`, `styles.css`
  (`.sf-ws-tlbar` :3086, `.sf-ws-kbbar` :3128, mobile :3150, `.sf-kb-col*`, reduced-motion :459)

**Key Decisions**:
- **ADR-1**: the Board renderer and strategy get every column (hidden ones flagged); hidden columns are
  not in the DOM (not `display: none`); Timeline, Plotgrid and Plotlines renderers get filtered lists.
- **ADR-6**: the strip keeps `data-sf-col-key` (and `data-sf-col-unknown` for role `unknown`) and is
  one native button; `computeDrop` refuses `target.hidden` and `target.role === "unknown" && target !== own`
  from the model, independent of the DOM.
- **CON-5**: `placeInColumn`, `renumberTracked`, `_writeCard` are not edited.
- **CON-6**: with `KanbanDeps.layout` absent and unfiltered lists, every existing renderer test stays
  green unchanged.
- `KanbanLayoutDeps` is plain data and callbacks; renderers never read settings.

**Notes from phase 2 (drift check, 2026-12-29)** — read before coding (see also phase 3):
- `ColumnMenuCaps` is three-state: `canHide` true = enabled; false without `whyNotHide` = Hide absent; false with `whyNotHide` = disabled, reason in the title.
- Call `columnCaps` with `boardKey(column)`, never `column.key` (unknown-stage columns use `unknown:`).
- `PanelItem.position`/`of` are absent for Status, tail and fixed rows; panel Up/Down step through hidden items (counts include them), the header menu uses `skipHidden`.
- `PanelItem.label` for "+ New" already includes "+ "; flags ("unresolved", "not in the list") need the "· " prefix from the renderer.
- Texts with no owner yet (add beside `PANEL_TEXT`/`ANNOUNCE` in `layoutViews.ts`): "No columns shown." + "Show all" (C7b); note links "Lanes…"/"Groups…" (T1a, P2); menu items "Hide", "Collapse", "Expand", "Move left", "Move right"; strip name "Revised, collapsed, 0 scenes. Expand" (C4, C9).

- Timeline: `laneLayout` filters `grid.lanes` but `actRows` and `laneOf` are unfiltered — the renderer must restrict `laneOf` keys to the shown lanes.
- The Timeline swimlane picker (`AnvilView.ts` ~:571) still lacks "Character" (F8-1, T5.2).

**Notes from phase 3 (reviews, 2026-12-29)**:
- A view that empties or re-renders its host while a layout panel is open must call `handle.close(false)` first (and on unload); otherwise the panel's document `pointerdown` listener lingers until the next pointerdown.
- Panel styles (`.sf-lp*`, sheet, scrim) are still unstyled — T4.6. Placement uses `--sf-fixed-top/-left` (renamed from `--sf-kb-more-*`).
- `PanelItem.count` is optional (absent for "+ New"); the column header menu is `openColumnMenu(anchor, columnCaps(laid, boardKey(column), layout), actions)`; drop text comes from the strategy's optional `describeDrop`.

**Dependencies**:
- Phase 2 (adapters, `ANNOUNCE`, `chipText`, `noteText`, `columnCaps`), Phase 3 (T3.2
  `renderLayoutNote`, T3.3 `openColumnMenu`, T3.4 `describeDrop` hook).
- Within the phase: T4.1 then T4.2 (both `renderKanban.ts`); T4.3, T4.4, T4.5 after T4.1/T4.2, in
  parallel with each other; T4.6 last.

---

## Tasks

This phase makes each view draw its laid-out items: the Board's hidden, collapsed and fixed columns with
header controls and the chip, a safe drop and keyboard strategy, and the filtered Timeline lanes,
Plotgrid columns and Plotlines groups with their notes and fallbacks.

- [x] **T4.1 Board columns: omitted, strip, header controls, chip, fallback** `[ref: SDD/Building Block View; renderKanban row; PRD F2-1, F2-5, F5-2, F7-1, F7-2, F7-6, F10-3, F11-1, F11-2]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Runtime View W1; lines: 1019-1033]`; `[ref: SDD/UI Visualization Guide; lines: 1317-1326]`;
     mockups C1, C3, C4a/b, C7a, C7b, C8b, C10a, L1; P4, P5, P6.
  2. Test (RED, `test/workspace/renderKanban.layout.test.ts` NEW):
     - without `deps.layout`: output identical to today (parity snapshot of classes and attributes);
     - a hidden column is not in the DOM; every kept attribute (`data-sf-col-key`, `data-sf-status`,
       `data-sf-col-unknown`, `data-sf-card-col`) unchanged on drawn columns (F2-1);
     - collapsed column: one native button with dot, vertical label, count, `aria-expanded="false"`, name
       "Draft, collapsed, 3 scenes. Expand", no cards rendered (not in the accessibility tree, no Tab
       stops) (F7-1, F10-3); activating it calls `toggleCollapsed(key)` (F7-2); a collapsed
       unknown-stage strip keeps `data-sf-col-unknown`, a dashed style class and a `title` with the full
       "· not in the list" text (P5);
     - header: chevron button (`aria-expanded` true) calls `toggleCollapsed`; "…" button opens
       `openColumnMenu` with `caps(key)` (F11-1); "+ New …" has no chevron (F7-6); "No …" has one;
       both buttons carry the class the touch rule keeps visible (F11-2, P6);
     - chip: drawn after the last value column and before the fixed columns (P4), a native button with
       `chipText`, calls `openPanel`; absent when `summary.hiddenScenes` is 0 (F5-2);
     - every scene in hidden columns: visible and fixed columns plus chip drawn, no "No scenes in scope"
       (F2-5; the empty check runs over the full array);
     - `summary.allHidden`: the "No columns shown." note with Show all (`renderLayoutNote`) before the
       fixed columns, calling `showAll` (C7b).
  3. Implement: in `src/workspace/renderKanban.ts`: `KanbanLayoutDeps`, `KanbanDeps.layout?`, hidden
     columns skipped in drawing, the strip, header tools (`.sf-kb-col-tools`), the chip
     (`.sf-kb-hidden-chip`), the fallback note.
  4. Validate: suite green, all existing `renderKanban*` tests unchanged; lint, typecheck,
     typecheck:test clean; mutation-check per the README table (T4.1 row).
  5. Success:
     - [ ] The Board matches C1, C3, C4a/b, C7b, C10a at the DOM level `[ref: mockups]`
     - [ ] No hidden column is ever in the DOM `[ref: SDD/Architecture Decisions ADR-6]`

- [x] **T4.2 Board strategy: skip hidden, refuse non-targets, announce collapsed** `[ref: SDD/Runtime View W2, W3; lines: 1035-1075; PRD F2-3, F2-4, F6-7, F7-3, F7-4, F7-5, F9-2]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Runtime View W2; lines: 1035-1060]` (including the named mutation test);
     `[ref: SDD/Implementation Gotchas; lines: 1569-1575]`; mockups C4a, C4b, C9.
  2. Test (RED, `test/workspace/makeBoardDraggable.layout.test.ts` NEW):
     - W3 table row by row: ←/→ skip hidden columns, land on a collapsed column, reach "No status"; the
       move into a collapsed column is announced "Moved <title> to <label>, collapsed, position n of m"
       (F2-3, F7-5);
     - W2: drop on a visible column writes `[status, order]` as before; drop on a collapsed known strip
       writes `[status = done, order = 10]`, renumbers no sibling, and `describeDrop` returns
       "Dropped in done, collapsed" (F7-3); `describeDrop` returns null for a visible or own column;
       a drop on the gap of a hidden column (pointer over the board) writes nothing (F2-3);
     - **named: "a card dropped on a collapsed unknown-stage strip writes nothing"** — run its two
       mutations each on its own: (a) strip without `data-sf-col-unknown` and no model-side
       `role === "unknown"` refusal, (b) only the model-side refusal removed with the strip drawn
       without the attribute; the test fails under both;
     - a model column with `hidden: true` is refused from the model even when a stale DOM element carries
       its key; drop onto "No …" collapsed still clears the field (F7-6);
     - drag over a collapsed known strip adds the over-class; over an unknown strip the refuse class
       (F7-4);
     - "+ New act" with Act 3 hidden numbers after the highest act in scope; the chapter prompt sees
       hidden chapters (F2-4);
     - reordered Act columns: a drop's `CommitEntry[]` is identical to the same drop on natural order;
       no layout action can reach `placeInColumn` (F6-7, F9-2);
     - every column pair with a hidden middle column: no entry ever targets the hidden column.
  3. Implement: in `src/workspace/renderKanban.ts`: `neighbour()` loop skips `hidden` as it skips
     `unknown`; `computeDrop` model-side refusals; `describeDrop`; `describeKeyMove` adds ", collapsed";
     `newColumnValue` and `promptChapter` keep reading the full array (assert, change only if needed).
  4. Validate: suite green, `makeBoardDraggable.test.ts` unchanged; lint, typecheck, typecheck:test
     clean; mutation-check per the README table (T4.2 row), both named mutations recorded separately.
  5. Success:
     - [ ] 0 hidden columns reachable as a drop target or by the keyboard move `[ref: PRD/Success Metrics; Quality]`
     - [ ] Card writes are exactly those before this spec `[ref: PRD F9-2]`

- [x] **T4.3 Timeline swimlanes: filtered lanes, note, fallback** `[ref: SDD/Building Block View; renderTimeline row; PRD F3-1, F3-3, F5-3]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `[ref: SDD/Implementation Gotchas; lines: 1591-1593]`; mockups T1a, T1b; P11.
  2. Test (RED, `test/workspace/renderTimeline.layout.test.ts` NEW):
     - three of eight lanes drawn; `--sf-sw-cols` from the filtered lane count (F3-1);
     - a scene whose only lane is hidden is drawn in no lane; its act row stays (F3-3);
     - the note "1 scene only in a hidden lane · Lanes…" above the lanes, its link opening the panel;
       no note at 0 (F5-3, P11);
     - all lanes hidden by a stale layout: "No lanes shown." with Show all, rows not hidden by the early
       "No scenes to place." test;
     - unfiltered input: output identical to today (parity); Rail rendering unchanged.
  3. Implement: `src/workspace/renderTimeline.ts` swimlane note and fallback (deps for `openPanel`,
     `showAll`, the summary passed in).
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T4.3 row).
  5. Success: Timeline lanes match T1a `[ref: mockups T1a]`

- [x] **T4.4 Plotgrid: filtered columns, rows kept, fallback** `[ref: SDD/Building Block View; renderPlotgrid row; PRD F3-4, F3-5, F3-6]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: mockups P1, P3a; `renderPlotgrid.ts` (`model.plotlines`, `has()`).
  2. Test (RED, `test/workspace/renderPlotgrid.layout.test.ts` NEW):
     - three of twelve columns drawn, every scene row drawn, cells of hidden plotlines not drawn (F3-4);
     - a row whose plotlines are all hidden is drawn with empty cells (F3-5);
     - an unresolved column is drawn flagged while shown (F3-6);
     - all columns hidden by a stale layout: "No plotline columns shown." with Show all; rows still drawn;
     - unfiltered model: output identical to today; no collapse affordance anywhere (PRD Won't).
  3. Implement: `src/workspace/renderPlotgrid.ts` fallback and deps.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T4.4 row).
  5. Success: Plotgrid matches P1 `[ref: mockups P1]`

- [x] **T4.5 Plotlines: filtered groups, note, collapse from the layout** `[ref: SDD/Secondary flow: section collapse; lines: 1004-1010; PRD F3-7, F4-11, F5-3]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: mockup P2; `renderPlotlines.ts` (`PlotlinesDeps.isCollapsed`).
  2. Test (RED, `test/workspace/renderPlotlines.layout.test.ts` NEW):
     - a hidden group is not drawn; its scenes stay under their other groups (F3-7);
     - the note "2 scenes only in hidden groups · Groups…" above the groups, link opens the panel (F5-3);
     - `isCollapsed` from the deps draws the section collapsed and the header toggle keeps its
       `data-sf-section-toggle`/`data-sf-group-key` markers (F4-11; the source is wired in T5.2);
     - `unassigned` drawn last; all groups hidden: "No groups shown." with Show all;
     - unfiltered input: output identical to today.
  3. Implement: `src/workspace/renderPlotlines.ts` note and fallback.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T4.5 row).
  5. Success: Plotlines matches P2 `[ref: mockups P2]`

- [x] **T4.6 Styles: buttons, bars, panel, sheet, strip, chip, note** `[ref: SDD/User Interface & UX; lines: 1262-1266; PRD F1-2, F7-1, F10-4, F10-5, F10-6, F10-7, F11-2]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Quality Requirements; Accessibility, Contrast; lines: 1486-1491]`; mockups C3,
     C4a/b, C10a/b, P3a/b, L1; P6, P9, P12; existing `test/styles/*.test.ts` patterns; the troubleshooting
     note on `el.hidden` and `display`.
  2. Test (RED, `test/styles/layoutStyles.test.ts` NEW, CSS parsed as in the existing style tests):
     - `.sf-ws-layout-btn` uses the 26 px bar height (32 px under `body.is-mobile`); `.sf-ws-pgbar` and
       `.sf-ws-plbar` match the other bars and have a `--hidden` class rule (no `[hidden]` on a
       `display` class) and wrap on mobile (F1-2, F10-5);
     - panel `.sf-lp*` and the mobile sheet: fixed to the bottom, max 70 % height, scrolls inside,
       scrim; rows, checkboxes and Up/Down at least 44 px under `body.is-mobile` (F10-4, P9);
     - strip `.sf-kb-col--collapsed` 40 px wide (44 px on touch), vertical label, muted text colour,
       dashed variant for unknown; chip dashed border, muted text; note muted text; all colours from
       theme variables, no hex (F7-1, F10-6, P12 muted unchecked rows);
     - `.sf-kb-col-tools` "…" shown on column hover and `:focus-within` on desktop, always on
       `body.is-mobile`; the chevron always visible (F11-2, P6);
     - no transition on collapse under `prefers-reduced-motion: reduce` (F10-7);
     - `test/noInlineStyles.test.ts` still passes (no inline styles introduced).
  3. Implement: the rules in `styles.css` next to `.sf-ws-kbbar`, `.sf-kb-col*` and the mobile and
     reduced-motion blocks.
  4. Validate: suite green; `npm run lint` (stylelint) clean; mutation-check per the README table (T4.6
     row).
  5. Success: CSS matches the signed-off sizes and the light and dark states C3/L1 `[ref: mockups L1]`

- [x] **T4.7 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, typecheck:test, build. Confirm the parity tests (no layout deps)
    are unchanged in every renderer. Compare DOM snapshots with C1, C3, C4a/b, C7b, C9, C10a, T1a, P1,
    P2. Check both named T4.2 mutations and every other T4.x mutation are in the commit bodies.

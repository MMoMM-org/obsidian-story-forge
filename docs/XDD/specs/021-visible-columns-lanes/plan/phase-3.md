---
title: "Phase 3: Panel, header menu and drop announcement"
status: completed
version: "1.0"
phase: 3
---

# Phase 3: Panel, header menu and drop announcement

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 688-712, 729-730]` — `PanelActions`, `LayoutPanelHandle`, `openLayoutPanel`, `renderLayoutNote`, `openColumnMenu`, `ColumnMenuCaps`, `Draggable.describeDrop`
- `[ref: SDD/Implementation Examples; lines: 906-920]` — `describeDrop` and the handler's flush
- `[ref: SDD/User Interface & UX; lines: 1255-1354]` — keyboard and focus table, row names, panel sketch, screen flow
- `[ref: SDD/Architecture Decisions ADR-3, ADR-6; lines: 1408-1418, 1452-1467]`
- `[ref: SDD/Implementation Gotchas; lines: 1567-1588]` — native controls and routers, fixed positioning, `Menu` mock
- Mockups C2a, C2b, C5a–c, C6, C7a, C10b, P3b (panel and sheet), open points P1, P2, P3, P7, P9, P12
- Code: `src/workspace/hiddenNamesList.ts` (`place()`/`fixedOrigin()`), `src/workspace/interactionHandler.ts`
  (`describeKeyMove` :88, per-file announce flag :161-168, :502-603), `src/navigation/keyboardRouting.ts`
  (`isFormControl`), `test/__mocks__/obsidian.ts` `Menu`/`MenuItem` (:1768-1860), `node_modules/obsidian/obsidian.d.ts`

**Key Decisions**:
- **ADR-3**: the panel is ours (native checkboxes and buttons, no `PopoverSuggest`, no `Menu`, no
  `role="button"` divs); only the header "…" uses `Menu`, limited to `addItem`, `addSeparator`,
  `setTitle`, `setIcon`, `setDisabled`, `onClick`, `showAtPosition`.
- **ADR-6**: `describeDrop` is optional; the handler asks it once with `computeDrop`, stores the text in
  the per-file map and speaks it only after the write succeeded. No existing strategy changes.
- The panel reads no settings and no vault: it draws `PanelModel` and calls `PanelActions`.
- Esc returns focus to the bar button on every device, the phone sheet included; scrim tap and outside
  click close without moving focus; no extra Close button (mockup C10b corrected 2026-12-29).

**Notes from phase 2 (drift check, 2026-12-29)** — read before coding:
- `ColumnMenuCaps` is three-state: `canHide` true = enabled; false without `whyNotHide` = Hide absent; false with `whyNotHide` = disabled, reason in the title.
- Call `columnCaps` with `boardKey(column)`, never `column.key` (unknown-stage columns use `unknown:`).
- `PanelItem.position`/`of` are absent for Status, tail and fixed rows; panel Up/Down step through hidden items (counts include them), the header menu uses `skipHidden`.
- `PanelItem.label` for "+ New" already includes "+ "; flags ("unresolved", "not in the list") need the "· " prefix from the renderer.
- Texts with no owner yet (add beside `PANEL_TEXT`/`ANNOUNCE` in `layoutViews.ts`): "No columns shown." + "Show all" (C7b); note links "Lanes…"/"Groups…" (T1a, P2); menu items "Hide", "Collapse", "Expand", "Move left", "Move right"; strip name "Revised, collapsed, 0 scenes. Expand" (C4, C9).

**Dependencies**:
- Phase 2 (T2.2 `PanelModel`, `PanelItem`, `ColumnMenuCaps`, `ANNOUNCE`).

---

## Tasks

This phase builds the three reusable UI pieces the views share: the layout panel (and sheet), the Board
column header menu, and the drop announcement hook in the interaction handler.

- [x] **T3.1 Extract `placeFixed` from the hidden-names list** `[ref: SDD/Directory Map; lines: 486-487; PRD F10-4]` `[activity: refactor]` `[parallel: true]` `[model: routine]`

  1. Prime: `src/workspace/hiddenNamesList.ts` `place()`/`fixedOrigin()`; spec 018 lesson (fixed
     position inside a leaf is leaf-relative); `test/workspace/hiddenNamesList.test.ts`.
  2. Test (RED): `test/workspace/placeFixed.test.ts` (new, small): placement below the anchor with the
     containing-block origin corrected; `win` used for the viewport size (popout-safe). Existing
     `hiddenNamesList` tests stay as the behaviour guard; MOD only their import path if they import the
     helper.
  3. Implement: create `src/workspace/placeFixed.ts` with `placeFixed(el, anchor, win)`; make
     `hiddenNamesList.ts` import it. No behaviour change.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; break the origin correction once to
     see both the new and the old tests fail, then restore (record in the commit body).
  5. Success: `hiddenNamesList` behaves byte for byte as before; one placement helper exists `[ref: SDD/Technical Debt; lines: 1564-1565]`

- [x] **T3.2 Layout panel and sheet** `[ref: SDD/Internal API Changes; lines: 688-706; PRD F1-3, F1-4, F1-7, F1-10, F6-1, F6-2, F6-8, F10-1, F10-2, F10-4]` `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/User Interface & UX; lines: 1275-1316]`; mockups C2a, C2b, C6, C10b, P3b; open
     points P2, P3, P9, P12.
  2. Test (RED, `test/workspace/layoutPanel.test.ts` NEW, jsdom):
     - DOM per `PanelModel`: title, `orderNote` under the title, one row per item with a native
       checkbox (checked = shown), label, flag text ("· unresolved", "· not in the list"), count; move
       buttons only where `position` is set; fixed rows checked and disabled with the reason line (P3);
       footer "Display only. Your notes are not changed." (F6-8), Show all, Reset layout (F1-3);
     - default model: Reset layout disabled and "Nothing to reset" shown (F1-7); no items: "Nothing to
       show" (F1-10);
     - names: checkbox "Draft, 3 scenes, shown" / "outline, 3 scenes, hidden"; "Move Draft up"; the
       disabled reason as `aria-describedby` text; the last-visible checkbox a real `disabled` input;
       end Up/Down `aria-disabled="true"`, still focusable, activation calls nothing (F10-2, F6-3);
     - actions: checkbox change → `toggle(key, shown)`; Up/Down → `move(key, ∓1)`; Alt+↑/Alt+↓ on any
       row control → `move` (F6-2); Show all and Reset layout call theirs; nothing writes or confirms;
     - focus: open moves focus to the first row's checkbox; `update(model)` keeps the panel open and
       restores focus to the same control of the same item; if the item left, the same control of the
       next row, else the previous row, else the bar button (F1-4, F6-1);
     - keys: Tab order rows (checkbox, Up, Down), Show all, Reset layout, not trapped; Esc closes, calls
       `onClosed`, focuses the anchor, `stopPropagation` (F10-1); outside click closes without moving
       focus; `close(false)` vs `close(true)`;
     - mobile: under `body.is-mobile` the root carries the sheet class and a scrim; scrim tap closes
       (P9) without moving focus; Esc on the sheet returns focus to the bar button (F10-4, F10-1);
     - placement: desktop uses `placeFixed` under the anchor (asserted on the call);
     - the bar button label helper sets text and `aria-label` from `buttonText`, and `aria-expanded`
       while open; `renderLayoutNote(host, text, actionLabel, onAction)` draws one line and a native
       button.
  3. Implement: create `src/workspace/layoutPanel.ts` (`PanelActions`, `LayoutPanelHandle`,
     `openLayoutPanel`, button label helper, `renderLayoutNote`) with `createDiv`/`createEl`,
     `ownerDocument`-safe listeners, cleanup on close. Class names `.sf-lp*` as the SDD Directory Map;
     styles come in T4.6.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T3.2 row).
  5. Success:
     - [ ] Keyboard-complete without a pointer; no drag path `[ref: PRD F10-1]`
     - [ ] The panel keeps no state but focus and the open flag `[ref: SDD/User Interface & UX]`

- [x] **T3.3 Board column header menu** `[ref: SDD/Internal API Changes; lines: 708-712; PRD F1-8, F6-5, F11-1]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `[ref: SDD/Implementation Gotchas; lines: 1585-1588]`; mockups C5a, C5b, C5c; open point P7;
     the `Menu` mock and `obsidian.d.ts`.
  2. Test (RED, `test/workspace/boardColumnMenu.test.ts` NEW, against the `Menu` mock):
     - Status value column (C5a): Hide, Collapse; no Move items;
     - Act column (C5b): Hide, Collapse, Move left, Move right; ends disabled per caps;
     - fixed "No status" (C5c): Collapse only, no Hide (P7);
     - collapsed column shows Expand; the last shown column's Hide is disabled with the title "Hide (at
       least one stays visible)" (F1-8);
     - each item's `onClick` calls `hide`, `toggleCollapsed`, `move(-1)`/`move(1)`;
     - only the shared `Menu`/`MenuItem` members are used (no `setChecked`, `setSection`, `setSubmenu`).
  3. Implement: create `src/workspace/boardColumnMenu.ts` with `openColumnMenu(anchor, caps, actions)`,
     shown with `showAtPosition` from the anchor's rect.
  4. Validate: suite green; lint, typecheck, typecheck:test and **typecheck:mock** clean; mutation-check
     per the README table (T3.3 row).
  5. Success: menu items match C5a–c exactly `[ref: PRD F11-1]`

- [x] **T3.4 `Draggable.describeDrop` announces after a successful drop** `[ref: SDD/Implementation Examples; lines: 906-920; PRD F7-3]` `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `[ref: SDD/Architecture Decisions ADR-6; lines: 1452-1467]`; `interactionHandler.ts` pointer
     drop path, `describeKeyMove` and the per-file announce map (spec 020 ADR-10 rule).
  2. Test (RED, `test/workspace/interactionHandler.describeDrop.test.ts` NEW):
     - a pointer drop with entries asks `describeDrop(card, target)` once, alongside `computeDrop`, and
       announces its text after the write resolves;
     - a failed write announces nothing; `describeDrop` returning null, or absent on the strategy,
       announces nothing and changes nothing else (existing strategies unaffected);
     - a drop with no entries does not call the hook's text into the live region;
     - existing `describeKeyMove` behaviour unchanged.
  3. Implement: the optional `describeDrop?` on `Draggable` and the pointer-drop branch in
     `src/workspace/interactionHandler.ts`.
  4. Validate: suite green (all existing handler tests unchanged); lint, typecheck, typecheck:test
     clean; mutation-check per the README table (T3.4 row).
  5. Success: the one contract change is optional and symmetric to `describeKeyMove` `[ref: SDD/Cross-Component Boundaries]`

- [x] **T3.5 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, typecheck:test, typecheck:mock, build. Compare the panel DOM
    (text, row names, disabled states) with C2a, C2b, C6, C10b and the menu with C5a–c. Check every T3.x mutation result is in its
    commit body.

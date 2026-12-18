---
title: "Phase 3: Anvil wiring, persistence and styles"
status: completed
version: "1.0"
phase: 3
---

# Phase 3: Anvil wiring, persistence and styles

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Data Storage Changes]`: `settings.boardGroupBy`
- `[ref: SDD/Integration Points]`: `main.ts` → AnvilView `board` options; `promptNewChapter` → modal →
  `_writeCard`
- `[ref: SDD/User Interface & UX; lines: 619-648]`: the Board bar, column classes, phone
- `[ref: SDD/ADR-4, ADR-5, ADR-12]`
- `mockups.html` G1, G9, G11 and G12
- Code:
  - `src/types/index.ts` (`editorDock` normalizer)
  - `src/main.ts` (editor `getDock` / `onDockChange` wiring)
  - `src/anvil/AnvilView.ts`: `onOpen` header, `_syncToggle`, `_scopeKey`, `_renderKanban`,
    `_writeCard`, the undo `openGroup`
  - `styles.css`: `.sf-ws-tlbar`, `.sf-kb-col*`

**Key Decisions**:
- **ADR-5:**
  - `boardGroupBy: Record<scopeKey, BoardGroupBy>`.
  - Choosing Status deletes the scope's entry.
  - The normalizer drops invalid entries.
- **ADR-12:** `sf-ws-kbbar` is a sibling of `sf-ws-tlbar` and is visible only on the Board tab.
- **ADR-4:** the Anvil owns the modal and the write. One undo group is opened for the confirmed write.

**Dependencies**:
- Phase 2.

---

## Tasks

This phase puts the control in the Anvil, remembers the choice per scope, and styles the new columns.

- [x] **T3.1 PluginSettings.boardGroupBy and its wiring** `[activity: backend-api]`

  1. Prime: ADR-5; the `editorDock` normalizer and its `main.ts` wiring.
  2. Test:
     - the normalizer keeps valid entries and drops unknown values, non-objects and non-string keys;
     - an absent key → `{}`;
     - `getGroupBy(scope)` → the stored value, or "status";
     - `onGroupByChange(scope, "status")` deletes the entry, and other values store it and call
       `saveSettings`;
     - a reload restores the value.
  3. Implement:
     - `boardGroupBy` in `PluginSettings`, `DEFAULT_SETTINGS` and the load normalizer
       (`src/types/index.ts`).
     - The `board: { getGroupBy, onGroupByChange }` options passed to AnvilView (`src/main.ts`).
  4. Validate: unit tests; typecheck. Mutation-check: store "status"; skip the normalizer.
  5. Success: the grouping is remembered per scope across restarts, and a bad value falls back to
     Status `[ref: PRD/F1 AC-2, AC-4, AC-5]`.

- [x] **T3.2 Board bar, rendering and the New chapter write in AnvilView** `[activity: frontend-ui]`

  1. Prime: ADR-12 and ADR-4; the Timeline bar's build in `onOpen`; `_syncToggle`; `_renderKanban`;
     `_writeCard`.
  2. Test (`test/anvil/AnvilView.boardGroupBy.test.ts`):
     - **The bar:**
       - it exists with the "Group by" label (`aria-labelledby`) and the five options in G1b order;
       - it is hidden on every other tab, and the Timeline bar is untouched (G1c).
     - **Changing the grouping:**
       - a select change calls `onGroupByChange(scopeKey, value)` and re-renders with that grouping's
         columns;
       - no `processFrontMatter` call happens.
     - **Scope switching:**
       - switching scope shows that scope's grouping;
       - a scope that was never grouped shows Status.
     - **`BoardContext`:** statuses come from the single `STATUS_VOCAB`; characters and locations come
       from `resolveEntityScope`.
     - **"New chapter":**
       - a drop opens `ChapterNameModal`;
       - Create writes `chapter` + `order` through `_writeCard` in one new undo group, and one ↶
         reverts it;
       - Cancel writes nothing.
     - **Wiring:**
       - `existing` passed to `promptNewChapter` / `ChapterNameModal` holds raw chapter values ("3",
         not "Chapter 3");
       - `deps.renumber` is passed to `renderKanban` (it is required).
  3. Implement:
     - The `sf-ws-kbbar` build and sync.
     - Pass `renumber` (required) and `promptNewChapter` in the `KanbanDeps`; `existing` is the raw
       chapter values.
     - `_renderKanban` through `boardModel` and `renderKanban(…, groupBy, …)`.
     - `promptNewChapter` → modal → `placeInColumn` → `_writeCard` with `openGroup`.
     - Remove `kanbanModel` and the duplicate `STATUS_VOCAB`.
  4. Validate: unit tests; `AnvilView.m6`, `AnvilView.undo` and `main.m6` stay green. Mutation-check:
     show the bar on Timeline; write on Cancel; omit the undo group.
  5. Success: the control works per scope and writes nothing by itself, and "New chapter" is one
     undoable step `[ref: PRD/F1 AC-1..4; PRD/F4 AC-2]`.

- [x] **T3.3 Styles: Board bar, New / none / over / unresolved columns, phone** `[activity: frontend-ui]`

  1. Prime: `mockups.html` G1, G3, G6–G9, G11 and G12; the UX section; the existing `.sf-ws-tlbar` and
     `.sf-kb-col--neutral` rules.
  2. Test:
     - stylelint passes;
     - a CSS test (`test/styles/`, as `kanbanCardTouchStyles`) asserts each class and its key
       declaration:
       - `.sf-kb-col--new`: dashed border, 120 px;
       - `.sf-kb-col--over`: accent outline;
       - `.sf-kb-col--neutral`: dashed when empty, with the hint style;
       - `.sf-kb-col-beat`: normal case, regular weight, faint colour (`mockups.html:89`);
       - `.sf-kb-col-hint`: the none-column empty hint and the new-column hint;
       - `.sf-kb-col--over .sf-kb-col-body`: the outline on the card area (G8a);
       - `.sf-kb-col--new.sf-kb-col--over`: the outline on the whole target;
       - `sf-chapter-modal`, `sf-chapter-input`, `sf-chapter-hint` (G5);
       - status header label capitalisation (labels are lowercase in the DOM);
       - `.sf-kb-col-label--unresolved`: muted, italic;
       - `.sf-ws-kbbar` and `--hidden`;
       - phone font sizes under `body.is-mobile`.
  3. Implement: rules in `styles.css` using Obsidian variables only, so the light theme follows (G12).
  4. Validate: `npm run lint`; the CSS test. Mutation-check: drop the outline rule.
  5. Success: the visuals match G1–G12 `[ref: mockups G1–G12; PRD/F2 AC-8]`.

- [x] **T3.4 Phase validation** `[activity: validate]`

  - Run `npm run build`, `npm test`, typecheck, typecheck:test and lint.
  - Check the DOM against the G1–G12 mockups, and raise any divergence (CON-3).

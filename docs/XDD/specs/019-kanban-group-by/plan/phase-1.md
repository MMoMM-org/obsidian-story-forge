---
title: "Phase 1: Board model, order and writer"
status: in_progress
version: "1.0"
phase: 1
---

# Phase 1: Board model, order and writer

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Interface Specifications; lines: 315-448]`: `BoardColumn`, `GROUPINGS`, `placeInColumn`,
  `resolveEntityScope`, `cardPeople`, and the `commitMany` change
- `[ref: SDD/Implementation Examples; lines: 449-514]`: the Group by Act trace, POV columns, and what a
  drop writes
- `[ref: SDD/Complex Logic; lines: 577-591]`: column order per grouping, natural order, chapter label
- `[ref: SDD/Architecture Decisions ADR-1, ADR-3, ADR-6, ADR-7, ADR-8; lines: 663-733]`
- `[ref: SDD/Implementation Gotchas; lines: 799-811]`
- Code:
  - `src/workspace/workspaceModel.ts`: `kanbanModel`, `insertOrder`, `actLabel`, `cardPeople`
  - `src/workspace/sceneMapper.ts`
  - `src/scoping/workspaceScope.ts`
  - `src/inspector/frontmatterWriter.ts`: `captureInto`, `slotOf`

**Key Decisions**:
- **ADR-1:**
  - `boardModel` is pure.
  - Status yields the six statuses in order, then "none" (always).
  - Each grouping's value, order and label come from `GROUPINGS` only.
- **ADR-3:** `value: undefined` deletes the key, and the capture records the slot after the delete.
- **ADR-6:** `resolvePlotlineScope` delegates to `resolveEntityScope("plotline")`, so Plotgrid does not
  change.
- **ADR-7:** `act: number | null` is unchanged. `actText` holds a non-empty string act, and `chapter` is
  a string.
- **ADR-8:**
  - `placeInColumn` is the only place that computes an order.
  - It uses `insertOrder` / `RENUMBER` (ADR-17), and on RENUMBER it returns sibling orders 10, 20, …

**Dependencies**:
- None.

---

## Tasks

This phase delivers the Board's pure model: which columns exist and where a moved card's order lands.
It also gives the writer the ability to remove a key.

- [x] **T1.1 SceneRow carries chapter and actText** `[activity: domain-modeling]`

  1. Prime: ADR-7 and the Data Models section `[ref: SDD/Application Data Models]`; `mapSceneRow`.
  2. Test: `mapSceneRow` sets:
     - `chapter` from a string (trimmed) or a finite number (`String(n)`), and "" otherwise;
     - `actText` from a non-empty string act ("II"), and "" for a number or when the act is absent;
     - `act` exactly as before, so the Timeline is unchanged.
  3. Implement:
     - Add `chapter` and `actText` to `SceneRow` (`workspaceModel.ts`) and to `sceneMapper.ts`.
     - Add `chapter: ""` and `actText: ""` to every `SceneRow` builder in tests
       (`rg -l "beatPath:" test`).
  4. Validate: `npm test`, `npm run typecheck`, `npm run typecheck:test`. Mutation-check each new test:
     read a number chapter as "", and treat `act: 0` as text.
  5. Success: non-numeric acts and chapters are available to the model
     `[ref: PRD/F2 AC-3, AC-4; PRD/Edge: act "II"]`.

- [ ] **T1.2 boardGrouping: GROUPINGS and boardModel** `[activity: domain-modeling]`

  1. Prime: the interface spec, the Act trace and the Complex Logic table
     `[ref: SDD/Interface Specifications; SDD/Implementation Examples; SDD/Complex Logic]`, and
     `research.md` §2.
  2. Test (`test/workspace/boardGrouping.test.ts`):
     - **Status:**
       - Parity with today: the same six columns, in the same order, with the same card order
         (re-point `workspaceModel.kanban.test.ts` at `boardModel(…, "status", …)`).
       - The "none" column is present even when empty, and an unknown status goes to "none".
     - **Act:**
       - The Act trace on the test vault rows: labels "Act 1 · The Failing Light" and
         "Act 2 · The Gathering Dark", then "new", then "none".
       - A text act gets its own column after the numbers.
       - `newColumnValue` is 3, or 1 when there are no acts.
     - **Chapter:**
       - Natural order `1, 1a, 2, 10, Prologue`.
       - The label is "Chapter 1" for a value starting with a digit, and "Prologue" as written.
       - Then "new", then "none".
     - **POV / location:**
       - One column per `ctx` entity, including empty ones.
       - A value outside `ctx` and an unresolved value get columns of their own, with `unresolved` set.
       - Sorted by name, then "none".
       - No "new" column.
     - **All groupings:**
       - A property test that every row lands in exactly one column.
       - Cards are ordered by `order`, then by title.
       - `groupField` / `toFrontmatter`: text → string, number → number, link → `[[name]]` (never the
         label).
  3. Implement:
     - `src/workspace/boardGrouping.ts` with `BoardGroupBy`, `BOARD_GROUP_BY`, `BOARD_GROUP_LABEL`,
       `ColumnValue`, `BoardColumn`, `BoardContext`, `GROUPINGS`, `boardModel`, `newColumnValue`,
       `groupField` and `toFrontmatter`.
     - Export a single `STATUS_VOCAB` from it, and remove the copies in `AnvilView.ts` and
       `renderKanban.ts` when Phase 2/3 switch over (leave a re-export until then).
     - Remove `kanbanModel` in Phase 3 (T3.2), once nothing calls it.
  4. Validate: unit tests, typecheck and lint. Mutation-check: drop "none" when it is empty; label an
     act without `actLabel`; sort chapters as plain strings; let a POV link write its label.
  5. Success: the columns for every grouping are correct `[ref: PRD/F2 AC-1..9; PRD/F4 AC-1, AC-3]`.

- [ ] **T1.3 placeInColumn: the single order decision** `[activity: domain-modeling]`

  1. Prime: ADR-8, CON-5 and `insertOrder` / `RENUMBER` `[ref: SDD/ADR-8; SDD/Constraints CON-5]`,
     plus the `bindCard` renumber path in `renderKanban.ts`, which is the logic being moved.
  2. Test (`test/workspace/placeInColumn.test.ts`):
     - insert before a card with a gap → the midpoint, no renumber;
     - at the end → last + 10;
     - into an empty column → 10;
     - no gap → renumber of the whole post-drop sequence 10, 20, …, with the moved card excluded from
       `renumber` but given its own order;
     - a move within its own column that does not move the card → its current order, with no renumber;
     - a moved card already in the column is not counted twice.
  3. Implement: `src/workspace/placeInColumn.ts` (pure, over `BoardColumn`).
  4. Validate: unit tests. Mutation-check: include the moved card in `renumber`; off-by-one on the
     index.
  5. Success: every Board order comes from one function `[ref: PRD/F3 AC-1, AC-4; SDD/ADR-8]`.

- [x] **T1.4 cardPeople({ omitPov })** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: ADR-9, spec 018's `cardPeople` and mockup K7a / G6.
  2. Test:
     - with `omitPov`, there is no `pov` in the result;
     - all three slots go to the other characters, and `+N` counts the rest;
     - a POV listed in `characters` is still not shown;
     - without the option, the result is identical to today.
  3. Implement: an optional third parameter on `cardPeople` in `workspaceModel.ts`.
  4. Validate: unit tests. Mutation-check: keep `room = cap - 1` under `omitPov`.
  5. Success: the K7a pill set `[ref: PRD/F5 AC-1]`.

- [x] **T1.5 resolveEntityScope(kind)** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: ADR-6; `resolvePlotlineScope`; spec 015's folder scope.
  2. Test:
     - characters and locations come from the folder scope and the entity tags, sorted by name;
     - notes outside the folder scope are excluded;
     - `resolvePlotlineScope` returns the same result as before (existing tests stay green).
  3. Implement: `resolveEntityScope` in `src/scoping/workspaceScope.ts`. `resolvePlotlineScope`
     delegates to it.
  4. Validate: unit tests. Mutation-check: drop the folder filter.
  5. Success: the empty entity columns have a source `[ref: PRD/F2 AC-5, AC-6]`.

- [x] **T1.6 commitMany removes a key** `[activity: backend-api]` `[parallel: true]`

  1. Prime: ADR-3 and the gotcha "Removal through `processFrontMatter`"; `captureInto`, `slotOf`,
     `makeRestore`; the mock's `processFrontMatter`.
  2. Test:
     - `commitMany` with `{ key: "pov", value: undefined }` leaves no `pov` key;
     - the capture is `{ before: present, after: absent }`;
     - an undo through the journal restores the old value;
     - `null` still writes `null`;
     - a mixed entry list (remove `pov` + set `order`) is one `processFrontMatter` call;
     - `commit` (the single-key path) behaves the same.
  3. Implement: in `captureInto`, `value === undefined` → `delete fm[key]`, including the
     journal-failure branch.
  4. Validate: unit tests, plus `test/undo/endToEnd.test.ts` stays green. Mutation-check: assign
     `undefined` instead of deleting.
  5. Success: "No …" removes the field and undo restores it `[ref: PRD/F3 AC-3, AC-5]`.

- [ ] **T1.7 Phase validation** `[activity: validate]`

  - Run all Phase 1 tests, `npm run typecheck`, `npm run typecheck:test` and `npm run lint`.
  - Check every new function against the SDD Interface Specifications.
  - List the mutation checks run.

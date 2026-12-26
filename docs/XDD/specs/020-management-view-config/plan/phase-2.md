---
title: "Phase 2: Board follows the stage list"
status: in_progress
version: "1.0"
phase: 2
---

# Phase 2: Board follows the stage list

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 535-579]` — `BoardColumn`, `GroupingSpec.field/isKnown/stageClass`,
  `groupField(groupBy, stages, value?)`, `KanbanDeps.stages`, `renderCard`/`cardStatus`
- `[ref: SDD/Implementation Examples; lines: 721-763]` — boardModel with values not in the list; the strategy
- `[ref: SDD/Complex Logic; lines: 874-884]` — column order under Status
- `[ref: SDD/User Interface & UX; lines: 942-1007]` — column not in the list, "No status" without dot, keyboard
- `[ref: SDD/Integration Points; lines: 656-684]` — AnvilView wiring, `scenePaths`
- `[ref: SDD/Architecture Decisions ADR-2, ADR-9; lines: 1054-1061, 1107-1121]`
- `[ref: SDD/Quality Requirements; lines: 1122-1149]` — tests that change on purpose
- Mockups M1b, M2, M3a, M3b, M4
- Code: `src/workspace/boardGrouping.ts`, `src/workspace/renderKanban.ts`,
  `src/workspace/interactionHandler.ts:428-436`, `src/anvil/AnvilView.ts:599,1249,1384-1395`,
  `_writeNewChapter` (`AnvilView.ts:1435`, `:1444`)

**Key Decisions**:
- **ADR-2**: only `GROUPINGS.status` declares `isKnown`/`stageClass`; nothing outside the table names Status.
- **ADR-9**: the role comes from the live DOM target (`data-sf-col-unknown`); the value is checked with
  `GROUPINGS[groupBy].isKnown?.(value, { ...ctx, statuses: deps.stages() })`; the written field's spec
  uses the same live list.
- **CON-5**: the order seam (`placeInColumn`, `renumberTracked`, `_writeCard`) is untouched.

**Dependencies**:
- Phase 1 (T1.2 `sceneStages`, T1.3 `statusText`, T1.4 `stageStyle`/`appendStatusBadge`).

---

## Tasks

This phase makes the Board draw the FileClass stages, keep values not in the list visible and safe, and
never write a value outside the list in force at drop time.

- [x] **T2.1 Board model with values not in the list** `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 535-568]`; `[ref: SDD/Implementation Examples; lines: 721-738]`.
  2. Test:
     - Status, stages `[todo, writing, done]`: list columns in order (empty included), then
       `status:draft`, `status:outline` as `role: "unknown"` in code-unit order, then `none`;
     - an unknown column only exists while occupied; `none` holds ""-status scenes;
     - `stageClass` on value and unknown columns, none on `none` or other groupings; no `color`;
     - every grouping places every row exactly once (property test over random lists and rows,
       including values not in the list);
     - `groupField(groupBy, stages, value?)`: status values from `stages`, other groupings ignore it;
     - re-point the existing tests that change on purpose (`boardGrouping.test.ts` unknown → own
       column, `color` → `stageClass`, `groupField` signature).
  3. Implement: `role: "unknown"`, `isKnown`, `stageClass`, `field(statuses)`, `columnColor` removed,
     `groupField` signature, `STATUS_VOCAB = FORGE_STAGES`; remove `STATUS_COLUMN_COLORS` /
     `statusColumnColor` from `renderShared.ts`. Minimal caller updates so the build stays green:
     `renderKanban.ts:180/:185` pass `STATUS_VOCAB` (replaced by `deps.stages()` in T2.2),
     `renderKanban.ts:323` reads `column.stageClass` for the dot, `AnvilView.ts:1444` passes `[]`.
  4. Validate: full suite green; mutation-check the unknown ordering and the exactly-once property;
     lint, typecheck and typecheck:test clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F1 list, F2 columns, F2 empty, F2 none, Rule 5 exactly once]`; `[ref: PRD/Feature 1, Feature 2]`

- [x] **T2.2 Board renderer and strategy** `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 569-579]`; `[ref: SDD/Implementation Examples; lines: 739-763]`;
     `[ref: SDD/User Interface & UX; lines: 942-1007]`; mockups M2, M3, M4.
  2. Test:
     - column not in the list: `sf-kb-col--unknown`, `data-sf-col-key="status:<v>"`,
       `data-sf-col-unknown`, no `data-sf-status`, header "· not in the list", dashed-ring dot, aria
       "<v>, not in the stage list, <n> scenes", no drop hint; "No status" keeps `data-sf-status=""` and
       has no dot;
     - cards: `data-sf-card-status` = raw value; aria "<v>, not in the stage list"; badge via
       `appendStatusBadge(…, stages)`;
     - drop into another column not in the list → `[]`; in its own → order only, status kept;
       on `none` → status removed (one undo step); on a list column → `[status, order]`;
     - mid-drag: render with `[todo, writing, done]`, `deps.stages` then returns `[todo, done]`, drop on
       `status:writing` → `[]`; under Act/Chapter/POV/Location the live check never refuses;
     - ←/→ skip every column not in the list (from a list column and from a card's own unknown column);
     - armed drag over a column not in the list: no `sf-kb-col--over`, `sf-kb-col--refuse` on the column;
     - re-point the changed tests (`renderKanban.test.ts`, `renderKanban.groupBy.test.ts`,
       `renderKanban.cardFields.test.ts`, `test/styles/kanbanCardTouchStyles.test.ts`), and give
       `KanbanDeps.stages` to every test that builds `KanbanDeps`: `test/workspace/makeBoardDraggable.test.ts`,
       `test/workspace/hiddenNamesList.test.ts`, `test/live-unit/kanban.test.ts`.
  3. Implement: `KanbanDeps.stages`; `renderCard`/`cardStatus` with stages; unknown column rendering;
     `neighbour()` skip loop; live check via `GROUPINGS[groupBy].isKnown`; `fieldEntry` builds its
     field from `deps.stages()`; `sf-kb-col--refuse` in `onDragOver`; CSS for `.sf-kb-col--unknown`,
     `.sf-kb-col--refuse` and the dot shapes.
  4. Validate: full suite green; mutation-check the live check (drop the `isKnown` call → the
     mid-drag test fails) and the skip loop; lint, typecheck and typecheck:test clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F1 keys, F2 own column, F2 refuse, F2 mid-drag, Edge: No status drop]`;
     `[ref: PRD/Feature 2; Business Rules Rule 3]`

- [ ] **T2.3 Anvil wires the stage list into the Board** `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/Integration Points; lines: 656-684]`; `AnvilView.ts` `_renderKanban` (:1384-1395),
     `_writeNewChapter` (its chapter `boardModel` at :1435 and `groupField` at :1444), inline
     `ScopingService` (:1249), `_reconcile`.
  2. Test: AnvilView with a custom `fc-scene` (mock FileClass source): Board shows the FileClass
     columns; editing the FileClass and firing the cache's subscriber redraws the Board with the new
     list, and in Timeline and Plotgrid mode redraws their badges with it; "New chapter" still works; a spy on `processFrontMatter` sees no write from
     opening, redrawing or a FileClass change.
  3. Implement: `sceneStages(fileClasses, entityTags().scene, scenePaths)` per render; lazily created
     `ScopingService` member for `scenePaths`; `BoardContext.statuses`; `KanbanDeps.stages` as a live
     getter; `_writeNewChapter` passes the stages to its `boardModel` and `[]` to `groupField`.
  4. Validate: AnvilView tests green; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F1 no restart (Anvil), F1 no write]`; `[ref: PRD/Feature 1]`

- [ ] **T2.4 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, build. Compare the Board against mockups M1b, M2, M3, M4 in
    jsdom snapshots of class names and texts. Report mutation results.

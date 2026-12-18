---
title: "Phase 4: Docs, integration and live validation"
status: in_progress
version: "1.0"
phase: 4
---

# Phase 4: Docs, integration and live validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Acceptance Criteria; lines: 753-780]`: the system criteria per PRD feature
- `[ref: SDD/Quality Requirements; lines: 734-752]`
- `[ref: SDD/Risks and Technical Debt; lines: 781-811]`
- `docs/live-testing.md`; `test/live/kanban.ts`, `test/live/kanbanCardFields.test.ts`
- The README decision log: the deviations from Storyline to record in the docs

**Key Decisions**:
- The live run uses the test vault's six scenes. It covers each grouping once and leaves the vault as
  it found it, through undo or fixture reset.
- The docs record every Storyline deviation (epic #24 rule) and the Longform seam (CON-5).

**Dependencies**:
- Phase 3.

---

## Tasks

This phase proves the feature end to end in tests and in real Obsidian, and documents it.

- [x] **T4.1 Integration tests: every grouping end to end** `[activity: validate]` `[parallel: true]`

  1. Prime: the SDD Acceptance Criteria; `test/integration/anvilKanbanDrag.test.ts`;
     `test/undo/endToEnd.test.ts`.
  2. Test (`test/integration/boardGroupBy.integration.test.ts`): for status, act, chapter, pov and
     location, through the real handler, writer and journal:
     - a drop into another column writes exactly the field + `order` (+ sibling orders);
     - a drop into "No …" removes the key;
     - one undo restores everything;
     - a click writes nothing.
     - Also:
       - "New act" writes max+1;
       - "New chapter" with confirm and with cancel;
       - status-board parity with the M6 scenarios;
       - the per-scope choice survives a re-created view.
  3. Implement: the test file and fixtures only. If a test fails, fix the production code in the task
     that owns it.
  4. Validate: `npm test`. Mutation-check: 6+ mutations across groupings, such as a wrong field, no
     removal, no undo group, or a write on click.
  5. Success: every SDD system criterion is covered by an integration test
     `[ref: SDD/Acceptance Criteria; PRD/F1–F4]`.

- [x] **T4.2 Docs** `[activity: documentation]` `[parallel: true]`

  1. Prime: README.md and `docs/README.md` (the Board's sections); `docs/getting-started.md`;
     `docs/undo.md`; `docs/storyline-analysis.md` (the Kanban row); `docs/gap-analysis.md` (G3, G12);
     `docs/DESIGN.md:140`; `docs/view-roadmap.md`.
  2. Test: the docs reader test (tcs-helper:doc-product). A new user finds how to group the Board, what
     a drop writes, that "No …" clears a field, and that undo reverts it.
  3. Implement:
     - **User docs:** the Group by control, the five groupings, "New act" / "New chapter", and the
       "No …" columns.
     - **`storyline-analysis.md`:** the Board row gets Group by, with these deviations:
       - default Status;
       - remembered per scope;
       - "No …" removes the key;
       - empty entity columns;
       - always-visible "No …";
       - K7 (card omits the grouped field);
       - no Prologue/Epilogue naming and no project acts list.
     - **`gap-analysis.md`:** close G12's grouping part, and note G3 progress (the grouping table).
     - **`DESIGN.md`:** the Board line.
     - **Undo doc:** a Board move in any grouping is one step.
     - **Developer note:** the Longform seam (`placeInColumn` + `renumber`), linked to #3.
  4. Validate: markdown lint (if configured); the links resolve.
  5. Success: the feature is documented, and every deviation is recorded `[ref: CLAUDE.md Storyline rule;
     README decisions]`.

- [ ] **T4.3 Live journey: Group by in real Obsidian** `[activity: validate]`

  1. Prime: `docs/live-testing.md`; `test/live/kanban.ts` helpers; spec 018's live test.
  2. Test (`test/live/boardGroupBy.test.ts`):
     - **Desktop:**
       - open the Board and check that Status is the default;
       - switch to Act and check the column labels against G3;
       - drag a scene to "New act", check `act` on disk, then undo;
       - switch to POV and check that empty columns exist and the cards have no POV pill;
       - drag to another character, check `pov` on disk, then undo;
       - switch to Location and drop into "No location", check the key is gone, then undo;
       - press → on a focused card, check the announcement text;
       - restart and check the grouping is restored per scope.
     - **Phone emulation:** check the bar layout (G11).
     - **Screenshots:** one per G state.
     - **Helpers:**
       - extend `KB` selectors with `data-sf-col-key`;
       - give `expectedCard` a `groupBy` parameter (K7);
       - mutation-check the helpers.
  3. Implement: the journey and the helper changes. It runs on the user's host if the container cannot.
  4. Validate: the journey is green on desktop and phone emulation; the vault is unchanged afterwards
     (`git status test/StoryForge`).
  5. Success: G1–G12 behave in real Obsidian `[ref: mockups G1–G12; PRD/F1–F5]`.

- [ ] **T4.4 Final gate** `[activity: validate]`

  - Run `npm run build`, `npm test`, `typecheck`, `typecheck:test`, `lint` and `schema:check`.
  - Run a spec drift check (tcs-workflow:validate) against requirements, solution and mockups.
  - Update the plan README's traceability table with test names, and add the list of mutation checks.

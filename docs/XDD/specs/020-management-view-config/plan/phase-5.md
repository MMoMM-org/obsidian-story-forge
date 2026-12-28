---
title: "Phase 5: Integration, live run and docs"
status: completed
version: "1.0"
phase: 5
---

# Phase 5: Integration, live run and docs

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Quality Requirements; lines: 1122-1149]` — correctness, parity, no writes, accessibility, contrast
- `[ref: SDD/Acceptance Criteria; lines: 1150-1188]`
- `[ref: SDD/Risks and Technical Debt; lines: 1189-1241]`
- `[ref: PRD/Success Metrics]` — five surfaces follow the list on the test vault; 0 drags erase a value
- Mockups M1–M10 (light and dark, desktop and phone)
- Code: `test/live/kanban.ts`, `docs/live-testing.md`, `docs/anvil.md`, `docs/workbench.md`,
  `docs/getting-started.md`

**Key Decisions**:
- Perf tests are not run (standards: noise here, never unannounced).
- The live run is on the host; it is prepared here and its result reported by the user's run.

**Dependencies**:
- Phases 1–4.

---

## Tasks

This phase proves the feature end to end on the test vault and documents it for writers.

- [x] **T5.1 Integration tests across views** `[activity: test-strategy]`

  1. Prime: `[ref: SDD/Quality Requirements; lines: 1122-1149]`; `[ref: SDD/Runtime View; lines: 798-831]`.
  2. Test:
     - the primary flow end to end in jsdom: switch `fc-scene` to three stages → Board, Timeline,
       Plotgrid and Navigator follow; drag a card out of `draft`; one undo restores it;
     - no-write spy over opening all views, redraws, a FileClass change and both setting changes;
     - default parity sweep with the shipped `fc-scene.md` (columns, order, cards unchanged except
       CON-4's listed changes);
     - drops across every column pair never produce a value outside the list, also with the list
       changed mid-drag.
  3. Implement: integration test file(s) only; fix any gap found against the SDD (deviation protocol).
  4. Validate: full suite green; mutation results reported.
  5. Success: `[ref: PRD/Success Metrics; Quality]`; `[ref: SDD/Quality Requirements]`

- [x] **T5.2 Live run on the test vault** `[activity: test-strategy]`

  1. Prime: `docs/live-testing.md`; `test/live/kanban.ts`; mockups M2, M3, M7, M9, M10.
  2. Test: add a three-stage FileClass case (shipped as `test/live/sceneStages.test.ts`, helpers in
     `test/live/kanban.ts` and `test/live/capture.ts`) (columns, a column not in the list
     via `data-sf-col-unknown`, a refused drop, a move out of it, undo); restore the shipped FileClass
     afterwards; screenshots light and dark, desktop and phone (one launch per device).
  3. Implement: live test changes; the run itself is done on the host (`npm run test:live`).
  4. Validate: the user's live run passes; screenshots compared with the mockups; light-theme contrast
     of badges checked by eye against M10.
  5. Success: `[ref: PRD/Success Metrics; Adoption]` — all five surfaces follow the shipped and the
     three-stage list.

- [x] **T5.3 Writer documentation** `[activity: documentation]` `[parallel: true]`

  1. Prime: `docs/getting-started.md:135`, `docs/anvil.md`, `docs/workbench.md:~133`, README.
  2. Test: docs name the scene FileClass as the source of the stages, the claim rule and the path order,
     values not in the list, the "Counts as written from" setting, the Scene stages group, and the
     remembered swimlane choice; no mention of the six fixed statuses as the only option remains.
  3. Implement: update the three docs and the README feature list; reference #15.
  4. Validate: markdown lint clean; English only.
  5. Success: docs match the shipped behaviour `[ref: SDD/Directory Map]`

- [x] **T5.4 Final Validation** `[activity: validate]`

  - `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` green. Every SDD acceptance
    criterion has a test (trace table in plan/README.md). Mutation results for every new test reported.
    Deviations recorded in the spec README. Spec ready for `/implement` finalisation (xdd-meta Finalize).

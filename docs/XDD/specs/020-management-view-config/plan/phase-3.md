---
title: "Phase 3: Timeline, Plotgrid and Navigator"
status: in_progress
version: "1.0"
phase: 3
---

# Phase 3: Timeline, Plotgrid and Navigator

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 580-615]` — `appendStatusBadge`, `NavigatorData`, `orderedTally`,
  `refreshNavigator`, `timeline` options
- `[ref: SDD/Implementation Examples; lines: 764-777]` — Navigator trace
- `[ref: SDD/Runtime View; lines: 843-849]` — swimlane key flow
- `[ref: SDD/User Interface & UX; lines: 942-1007]` — Plotgrid cell, Navigator
- `[ref: SDD/Architecture Decisions ADR-3, ADR-4, ADR-5, ADR-6; lines: 1062-1094]`
- Mockups M5b, M5c, M6a, M6b, M8
- Code: `src/workspace/renderTimeline.ts:76,225`, `src/workspace/renderPlotgrid.ts:186-191`,
  `src/workspace/renderNavigator.ts:24,59,133-142`, `src/views/SidebarView.ts:207,487,1683`,
  `src/anvil/AnvilView.ts:350,496,548,807,1359`, `src/main.ts:270-285`

**Key Decisions**:
- **ADR-3/P3**: Plotgrid cell status through `appendStatusBadge(…, "sf-pg-cell-status")`; plotline colour
  stays on the left border.
- **ADR-4**: `refreshNavigator()` redraws only the Navigator tab body, also with no subject note.
- **ADR-6**: `plotline` is the default and not stored; without `options.timeline` an in-memory map keeps
  today's behaviour.

**Dependencies**:
- Phase 1; Phase 2 T2.3 (AnvilView computes the stages per render).

---

## Tasks

This phase brings the stage list, colours and markings to the other status surfaces, and makes the
Timeline remember its swimlane grouping.

- [x] **T3.1 Timeline and Plotgrid badges** `[activity: frontend-ui]` `[parallel: true]`

  Parallel with T3.2 (different files); T3.3 follows it.

  1. Prime: `[ref: SDD/User Interface & UX; lines: 942-1007]`; mockups M5b, M5c.
  2. Test: Timeline rail and swimlane badges carry `sf-st` classes from the passed stages (re-point
     `renderTimeline.test.ts:120`, `renderTimeline.swimlane.test.ts:213`); Plotgrid cell status is a
     badge with `sf-pg-cell-status`, stage colour, "?" and aria "<value>, not in the stage list · <when>"
     for a value not in the list; plotline colour remains on the cell border.
  3. Implement: pass stages from AnvilView into `renderTimeline` / `renderPlotgrid`; Plotgrid uses
     `appendStatusBadge`; the `sf-pg-cell-status--*` modifier class goes; `.sf-pg-cell-status` colour
     comes from the stage; `statusSlug` (renderShared.ts:19) is removed with its last reader.
  4. Validate: Timeline/Plotgrid tests green; mutation-check the Plotgrid aria; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F2 badges, F3 same colour]`; `[ref: PRD/Feature 2, Feature 3]`

- [x] **T3.2 Navigator progress, tally order and refresh** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 595-608]`; `[ref: SDD/Implementation Examples; lines: 764-777]`;
     mockups M6a, M6b.
  2. Test:
     - `orderedTally`: list stages in list order (only those with scenes), then values not in the list
       in code-unit order, "" left out;
     - `renderNavigator` fills progress from `data.written` only (the old `{written: 1}` case no longer
       counts; re-point `renderNavigator.test.ts:103`); M6a 0 %, M6b 17 %;
     - `SidebarView.refreshNavigator()` redraws the selected Navigator tab with no subject note, and is a
       no-op on other tabs; `_onFileClassesChanged` calls it.
  3. Implement: `orderedTally`, `NavigatorData.written/stages`, `WRITTEN` removed; `_renderNavigatorTab`
     computes `sceneStages` + `writtenStages(stages, settings.writtenFrom)`; public `refreshNavigator()`.
  4. Validate: Navigator and SidebarView tests green; mutation-check the threshold use; lint and
     typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; M6 tally order, F2 badges (Navigator), F1 no restart (Navigator)]`;
     `[ref: PRD/Feature 4]`

- [x] **T3.3 Timeline swimlane key persisted per scope** `[activity: frontend-ui]`

  After T3.1: both edit `AnvilView._renderTimeline`.

  1. Prime: `[ref: SDD/Runtime View; lines: 843-849]`; ADR-6; `main.ts:270-285` board wiring.
  2. Test: choosing Location stores it for the scope and redraws; switching scope and back restores it;
     a fresh plugin load restores it; `plotline` deletes the entry; invalid stored value → plotline;
     `AnvilView.m6.test.ts` per-scope memory still passes without `options.timeline`; a failed save
     (for the swimlane key and for `boardGroupBy`) logs the warning once and keeps the in-memory value.
  3. Implement: `timeline.getSwimlaneBy/onSwimlaneByChange` option; `_swimKeyByScope` replaced (in-memory
     map only as the fallback when the option is absent); `main.ts` wiring with the save-failure warning
     (and the same handling for `boardGroupBy`).
  4. Validate: AnvilView and main wiring tests green; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F5 remembered, F5 default, F5 stale]`; `[ref: PRD/Feature 5]`

- [ ] **T3.4 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, build. Compare Timeline, Plotgrid and Navigator output with
    mockups M5b, M5c, M6. Report mutation results.

---
title: "Kanban Board: Group by (#4)"
status: draft
version: "1.0"
---

# Implementation Plan

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All `[NEEDS CLARIFICATION: ...]` markers have been addressed
- [x] All specification file paths are correct and exist
- [x] Each phase follows TDD: Prime → Test → Implement → Validate
- [x] Every task has verifiable success criteria
- [x] A developer could follow this plan independently

### QUALITY CHECKS (Should Pass)

- [x] Context priming section is complete
- [x] All implementation phases are defined with linked phase files
- [x] Dependencies between phases are clear (no circular dependencies)
- [x] Parallel work is properly tagged with `[parallel: true]`
- [x] Activity hints provided for specialist selection `[activity: type]`
- [x] Every phase references relevant SDD sections
- [x] Every test references PRD acceptance criteria
- [x] Integration & E2E tests defined in final phase
- [x] Project commands match actual project setup

---

## Output Schema

### PLAN Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | Spec identifier (NNN-name format) |
| title | string | Yes | Feature title |
| status | enum: `DRAFT`, `IN_REVIEW`, `COMPLETE` | Yes | Document readiness |
| phases | PhaseStatus[] | Yes | Status of each implementation phase |
| totalTasks | number | Yes | Total tasks across all phases |
| parallelTasks | number | Yes | Tasks marked `[parallel: true]` |
| specReferences | number | Yes | Count of `[ref: ...]` specification links |
| clarificationsRemaining | number | Yes | Count of `[NEEDS CLARIFICATION]` markers |

### PhaseStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| phase | number | Yes | Phase number |
| name | string | Yes | Phase name |
| status | enum: `COMPLETE`, `NEEDS_CLARIFICATION`, `IN_PROGRESS` | Yes | Current state |
| tasks | number | Yes | Task count in this phase |
| file | string | Yes | Path to phase file (phase-N.md) |
| detail | string | No | What needs clarification or what's in progress |

---

## Specification Compliance Guidelines

### How to Ensure Specification Adherence

1. **Before Each Phase**: Complete the Pre-Implementation Specification Gate
2. **During Implementation**: Reference specific SDD sections in each task
3. **After Each Task**: Run Specification Compliance checks
4. **Phase Completion**: Verify all specification requirements are met

### Deviation Protocol

When implementation requires changes from the specification:
1. Document the deviation with clear rationale
2. Obtain approval before proceeding
3. Update SDD when the deviation improves the design
4. Record all deviations in this plan for traceability

Mockups are a gate (CLAUDE.md): a visual divergence from the signed-off `mockups.html` is raised before
it is coded, never re-synced afterwards.

## Metadata Reference

- `[parallel: true]` - Tasks that can run concurrently
- `[component: component-name]` - For multi-component features
- `[ref: document/section; lines: 1, 2-3]` - Links to specifications, patterns, or interfaces and (if applicable) line(s)
- `[activity: type]` - Activity hint for specialist agent selection
- `[model: routine|hard|frontier]` - Overrides the spec's model tier for this task

### Success Criteria

**Validate** = Process verification ("did we follow TDD?")
**Success** = Outcome verification ("does it work correctly?")

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/019-kanban-group-by/requirements.md`: product requirements (F1–F4 Must, F5 Should = K7)
- `docs/XDD/specs/019-kanban-group-by/solution.md`: solution design (ADR-1..12, CON-1..6)
- `docs/XDD/specs/019-kanban-group-by/mockups.html`: signed-off states G1–G12 (P1–P7 as recommended)
- `docs/XDD/specs/019-kanban-group-by/research.md`: Storyline's Board and a map of our Board code
- `docs/XDD/specs/019-kanban-group-by/README.md`: decision log, including the Longform constraint
- `docs/XDD/specs/018-kanban-card-fields/solution.md`: the card that K7 changes

**Key Design Decisions**:

- **ADR-1**:
  - `GROUPINGS` + `boardModel(rows, groupBy, ctx)` replace `kanbanModel`.
  - Status is one row of the table and keeps exact parity, except that "No status" is always shown.
- **ADR-2**:
  - Columns carry `data-sf-col-key`, and the strategy resolves the target column from the model.
  - `data-sf-status` stays on status columns only.
- **ADR-3**:
  - `commitMany`: `value: undefined` → `delete fm[key]`, captured as an absent slot that undo restores.
  - `null` still writes `null`.
- **ADR-4**:
  - "New chapter" returns `[]` from the strategy and calls `promptNewChapter`.
  - The Anvil opens `ChapterNameModal` and writes on confirm in its own undo group.
  - "New act" writes max+1 inside the normal drop.
- **ADR-8**:
  - `placeInColumn` decides every order the Board writes, and `KanbanDeps.renumber` writes all sibling
    orders.
  - These are the only two seams that #3 (Longform) redirects.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest unit + integration
npm run test:live           # live journeys in real Obsidian (user's host if needed)

# Quality
npm run lint                # eslint + stylelint
npm run typecheck           # tsc --noEmit
npm run typecheck:test      # tests' tsconfig

# Full validation
npm run build && npm test && npm run schema:check
```

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [ ] [Phase 1: Board model, order and writer](phase-1.md)
- [ ] [Phase 2: Board rendering and interaction](phase-2.md)
- [ ] [Phase 3: Anvil wiring, persistence and styles](phase-3.md)
- [ ] [Phase 4: Docs, integration and live validation](phase-4.md)

**Order:** Phase 1 → 2 → 3 → 4.

- **Phase 1:**
  - T1.1 runs first, because `SceneRow` changes every row builder.
  - T1.2 comes next, then T1.3, since `placeInColumn` needs `BoardColumn`.
  - T1.4, T1.5 and T1.6 touch separate files and run in parallel after T1.1.
- **Phase 2:** T2.1 runs beside T2.4. T2.2 → T2.3 run in sequence, because both change
  `renderKanban.ts`.
- **Phase 3:** T3.1 → T3.2 → T3.3 run in sequence.
- **Phase 4:** T4.1 and T4.2 run in parallel. T4.3 runs after both, then T4.4.

---

## Acceptance criteria traceability

| PRD | Task(s) |
|---|---|
| F1 AC-1 control on the Board tab only, five options | T3.2, T4.3 |
| F1 AC-2 never-grouped scope → Status, today's board | T1.2 (parity), T3.1, T3.2 |
| F1 AC-3 choosing redraws, writes nothing | T3.2 |
| F1 AC-4 per scope, across restarts | T3.1, T3.2, T4.3 |
| F1 AC-5 stored grouping not offered → Status | T3.1 |
| F2 AC-1 exactly one column, header count | T1.2, T2.2 |
| F2 AC-2 status columns + "No status" | T1.2, T2.2 |
| F2 AC-3 act columns, Timeline label, New act, No act | T1.1, T1.2, T2.2 |
| F2 AC-4 chapter natural order, New chapter, No chapter | T1.1, T1.2, T2.2 |
| F2 AC-5 POV: every character in scope + others + No POV | T1.2, T1.5, T2.2 |
| F2 AC-6 Location likewise | T1.2, T1.5, T2.2 |
| F2 AC-7 unresolved value gets a muted column | T1.2, T2.2 |
| F2 AC-8 empty "No …" shown as drop target | T1.2, T2.2, T3.3 |
| F2 AC-9 cards by order, then title | T1.2 |
| F3 AC-1 drop sets the field + order, nothing else | T1.3, T2.3, T4.1 |
| F3 AC-2 POV/location written as a link | T1.2 (`toFrontmatter`), T2.3 |
| F3 AC-3 "No …" removes the field (status too) | T1.6, T2.3, T4.1 |
| F3 AC-4 own column → only order | T1.3, T2.3 |
| F3 AC-5 one undo step | T1.6, T2.3, T4.1 |
| F3 AC-6 clicks write nothing | T2.3, T4.1 |
| F3 AC-7 ←/→ to neighbouring column, write, announce | T2.1, T2.3 |
| F3 AC-8 ←/→ onto a "New …" target | T2.3 |
| F4 AC-1 "New act" = max+1 (1 when none) | T1.2 (`newColumnValue`), T2.3 |
| F4 AC-2 "New chapter" prompt, write on confirm only | T2.4, T3.2, T4.1 |
| F4 AC-3 no "New …" for status, POV, location | T1.2, T2.2 |
| F5 AC-1 POV grouping: no POV pill, 3 slots for others | T1.4, T2.2 |
| F5 AC-2 location grouping: no 📍 line | T2.2 |
| F5 AC-3 other groupings: spec 018 card | T2.2 |
| F5 AC-4 announcement keeps POV and location | T2.2 |
| Mockup P7 column outline while dragging | T2.1, T2.3, T3.3 |
| Mockup P6 readable key-move announcement | T2.1, T2.3 |
| CON-5 Longform seams | T1.3, T2.3 (no order maths outside `placeInColumn`) |

---

## Plan Verification

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ (31/31, table above) |
| All SDD components have implementation tasks | ✅ mapper T1.1, boardGrouping T1.2, placeInColumn T1.3, cardPeople T1.4, resolveEntityScope T1.5, commitMany T1.6, handler hooks T2.1, renderKanban T2.2/T2.3, ChapterNameModal T2.4, settings T3.1, AnvilView T3.2, CSS T3.3 |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ (T1.4–T1.6, T2.1/T2.4, T4.1/T4.2) |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ (package.json) |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

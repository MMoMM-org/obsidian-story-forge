---
title: "Management views follow the scene status vocabulary of the FileClass (#15)"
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

UI deviations follow the mockup gate (CLAUDE.md): build what `mockups.html` shows; raise any divergence
before coding it, never re-sync the mockup afterwards.

## Metadata Reference

- `[parallel: true]` - Tasks that can run concurrently
- `[component: component-name]` - For multi-component features
- `[ref: document/section; lines: 1, 2-3]` - Links to specifications, patterns, or interfaces and (if applicable) line(s)
- `[activity: type]` - Activity hint for specialist agent selection
- `[model: routine|hard|frontier]` - Overrides the spec's model tier for this task

### Success Criteria

**Validate** = Process verification ("did we follow TDD?")
**Success** = Outcome verification ("does it work correctly?")

```markdown
# Single-line format
- Success: [Criterion] `[ref: PRD/AC-X.Y]`

# Multi-line format
- Success:
  - [ ] [Criterion 1] `[ref: PRD/AC-X.Y]`
  - [ ] [Criterion 2] `[ref: SDD/Section]`
```

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/020-management-view-config/requirements.md` - Product Requirements (v1.1)
- `docs/XDD/specs/020-management-view-config/solution.md` - Solution Design (v1.3, approved)
- `docs/XDD/specs/020-management-view-config/mockups.html` - Signed-off visual contract M1–M10, M7e
- `docs/XDD/specs/020-management-view-config/README.md` - Decisions log
- `docs/XDD/specs/019-kanban-group-by/solution.md` - GROUPINGS, BoardColumn, the order seam this builds on

**Key Design Decisions**:

- **ADR-1**: The stage list is derived per render by `sceneStages` with the editor's rule: claimant by
  tag, else by folder, first by path; the first `status` declaration along the chain decides; never stored.
- **ADR-2**: Values not in the list are a Board column role (`"unknown"`) declared only by
  `GROUPINGS.status.isKnown`; refused as targets; ←/→ skip them.
- **ADR-3**: One stage colour system: `stageStyle` classes → `--sf-st-color` from theme variables;
  badges are a coloured dot plus muted text (P1).
- **ADR-5**: `writtenFrom` global setting; pure `writtenStages` with the fallback `revised`, else last.
- **ADR-9**: A drop is checked against the list in force when it ends (`KanbanDeps.stages` live getter,
  through `GROUPINGS[groupBy].isKnown`).

**Implementation Context**:

```bash
# Testing
npm test                    # vitest unit tests
npm run test:live           # live journey against the test vault (host only; docs/live-testing.md)

# Quality
npm run lint                # eslint (obsidianmd rules) + stylelint
npm run typecheck           # tsc --noEmit (src)
npm run typecheck:test      # tsc over test/ (vitest does not type-check; fakes of changed interfaces)
npm run typecheck:mock      # the Obsidian mock against obsidian.d.ts

# Full validation
npm run build               # tsc check + esbuild production build
```

Every new test is mutation-checked: run the mutation that should break it and report the result.
Every task ends with the build and the whole suite green (`npm test`, `typecheck`, `typecheck:test`):
a task that changes a signature or an output class updates its callers and the tests asserting it.
"Validate" in each task includes `typecheck:test`.

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: Stage list, values and styles](phase-1.md)
- [x] [Phase 2: Board follows the stage list](phase-2.md)
- [x] [Phase 3: Timeline, Plotgrid and Navigator](phase-3.md)
- [ ] [Phase 4: Scene stages settings](phase-4.md)
- [ ] [Phase 5: Integration, live run and docs](phase-5.md)

Dependencies: Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5, linear. Phase 3 needs Phase 1 and T2.3
(AnvilView computes the stages per render); Phase 4 needs Phase 1 and T3.2 (`refreshNavigator`).
Within Phase 1, T1.2 runs after T1.1, and T1.3, T1.4, T1.5 run after T1.2 in parallel. Within Phase 3,
T3.1 and T3.2 run in parallel; T3.3 runs after T3.1 (both edit `AnvilView._renderTimeline`).

---

## Plan Verification

Before this plan is ready for implementation, verify:

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ |
| All SDD components have implementation tasks | ✅ |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

### Acceptance-criteria trace (SDD Acceptance Criteria table → task)

| SDD criterion | Task |
|---|---|
| F1 which FileClass, F1 chain, F1 trim/dedupe, F1 fallback (list), F6 source data | T1.1, T1.2 |
| Rule 2 matching, Edge: values | T1.3 |
| F3 same colour, F3 neutral, F3 themes, F2 badges (class/title/aria) | T1.4 |
| F4 threshold, F4 default, F4 stale (rule), F4 one stage | T1.2 |
| F5 stale (normalizer), F4 no write (storage) | T1.5 |
| F1 list, F2 columns, F2 empty, F2 none, Rule 5 exactly once | T2.1 |
| F1 keys, F2 own column, F2 refuse, F2 mid-drag, Edge: No status drop | T2.2 |
| F1 no restart (Anvil), F1 no write | T2.3, T5.1 |
| F2 badges (Timeline, Plotgrid), F3 same colour (all surfaces) | T3.1 |
| M6 tally order, F2 badges (Navigator), F1 no restart (Navigator) | T3.2 |
| F5 remembered, F5 default | T3.3 |
| F4 setting, F4 stale (text), F4 no write (redraw), F6 source, F6 built-in | T4.1 |
| All, end to end; parity; mutation check | T5.1, T5.2 |

---
title: "Kanban card fields (#33)"
status: completed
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

- `docs/XDD/specs/018-kanban-card-fields/requirements.md` - Product Requirements (F1–F6; F7 moved to #4)
- `docs/XDD/specs/018-kanban-card-fields/solution.md` - Solution Design (ADR-1..5, name-click rule)
- `docs/XDD/specs/018-kanban-card-fields/mockups.html` - Signed-off states K1–K6, K8–K11, K4d
- `docs/XDD/specs/018-kanban-card-fields/research.md` - Storyline's card; corrected findings
- `docs/XDD/specs/018-kanban-card-fields/README.md` - Decision log

**Key Design Decisions**:

- **ADR-1**: `Link.label?` + `SceneRow.subtitle`; `Link.name` stays the grouping key; POV from a list.
- **ADR-2**: pure `cardPeople` (POV first, dedupe by note, cap 3, hidden rest) and `cardAnnouncement`.
- **ADR-3**: `fieldLink` shared in `renderShared` with `tabStop`; Kanban names are not Tab stops.
- **ADR-4**: touch by CSS only (`body.is-mobile`, `(hover: none)`): names inert, tap inspects.
- **ADR-5**: `+N` hover list in its own module, mounted `position: fixed` in the Anvil `contentEl`;
  clicks go through the existing router; a click on `+N` itself inspects (P5).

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

- [x] [Phase 1: Scene data and card model](phase-1.md)
- [x] [Phase 2: The card and the +N list](phase-2.md)
- [x] [Phase 3: Docs, integration and live validation](phase-3.md)

Order: Phase 1 → Phase 2 → Phase 3. Inside Phase 1, T1.1 first (types), then T1.2 → T1.3 (same file).
Inside Phase 2, T2.1 → T2.2 → T2.3 → T2.4 (shared `renderKanban.ts` / `styles.css`). In Phase 3, T3.1
runs beside T3.2; T3.3 after both.

---

## Acceptance criteria traceability

| PRD | Task(s) |
|---|---|
| F1 AC-1 subtitle shown | T1.1, T2.2 |
| F1 AC-2 two-line clamp, full text on hover | T2.2 (class + `title`), T3.3 (layout) |
| F1 AC-3 no subtitle → no line | T1.1, T2.2 |
| F2 AC-1 `POV:` first | T1.2, T2.2 |
| F2 AC-2 stored order, POV not repeated | T1.2, T2.2 |
| F2 AC-3 three pills + `+N` | T1.2, T2.2 |
| F2 AC-4 `+N` hover list | T2.3, T3.3 |
| F2 AC-5 no people → no row | T1.2, T2.2 |
| F2 AC-6 display name | T1.1, T2.2 |
| F3 AC-1 location shown | T2.2 |
| F3 AC-2 no location → nothing | T2.2 |
| F4 AC-1 click per `linkClickAction`, no write | T2.3 (list), T3.2 (card names) |
| F4 AC-2 unresolved muted, not clickable | T2.1, T2.2 |
| F4 AC-3 no drag from a name | T2.2 |
| F4 AC-4 touch plain text, tap = card | T2.4, T3.3 |
| F4 AC-5 names not Tab stops | T2.1, T2.2 |
| F5 AC-1 title, badge, day, words kept | T2.2 |
| F5 AC-2 drag, keyboard, clicks kept | T2.2, T3.2 |
| F5 AC-3 empty scene = today's card | T2.2 |
| F5 AC-4 rename/edit refreshes | T3.2 |
| F6 AC-1 accessible name complete | T1.3, T2.2 |
| F6 AC-2 missing parts left out | T1.3, T2.2 |

---

### Verification (2026-12-16)

Every row above passes: unit and integration tests in `test/workspace/` (`sceneMapper`,
`workspaceModel.cardPeople`, `workspaceModel.cardAnnouncement`, `renderShared.fieldLink`,
`renderKanban.cardFields`, `hiddenNamesList`), `test/anvil/AnvilView.hiddenNames.test.ts`,
`test/styles/kanbanCardTouchStyles.test.ts`, `test/integration/kanbanCardFields.integration.test.ts`; the
layout rows (F1 AC-2, F2 AC-4, F4 AC-4) also in the live journey `test/live/kanbanCardFields.test.ts`, green
on desktop and phone emulation (run 2026-12-16T16-34-47).

Final gate: build, `npm test` (324 files, 6502 tests), `typecheck`, `typecheck:test`, `lint`,
`schema:check` green.

### Mutation checks

Every new test was checked against a mutation that must break it, and each one failed as expected:
`displayText !== link` guard, `pov` only, `room` off by one, dedupe removed, resolved compared by name,
hidden people dropped from the announcement, trailing separator, Tab stop kept, marker on `+N`, list
opened for touch, grace timer, Esc, flip above, left clamp, `onClose` close, touch CSS rules, 12
integration mutations, 6 live-helper mutations, and for the live fix: no origin compensation, wrong
sign, placement-helper checks disabled.

## Plan Verification

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ (22/22, table above) |
| All SDD components have implementation tasks | ✅ mapper T1.1, cardPeople T1.2, cardAnnouncement T1.3, fieldLink T2.1, renderCard T2.2, hiddenNamesList T2.3, CSS T2.2–T2.4 |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ (T3.1) |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ (package.json) |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

---
title: "Codex sections as catalog views"
status: in_progress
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

Signed-off mockups are a gate: a UI divergence from `mockups.html` is raised before it is coded.

## Metadata Reference

- `[parallel: true]` - Tasks that can run concurrently
- `[component: component-name]` - For multi-component features
- `[ref: document/section; lines: 1, 2-3]` - Links to specifications, patterns, or interfaces and (if applicable) line(s)
- `[activity: type]` - Activity hint for specialist agent selection
- `[model: routine|hard|frontier]` - Overrides the spec's model tier for this task

### Success Criteria

**Validate** = Process verification ("did we follow TDD?")
**Success** = Outcome verification ("does it work correctly?")

Every new test is mutation-checked: run the change that should break it and confirm it fails.

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/016-catalog-sections/requirements.md` - Product Requirements (F1–F7)
- `docs/XDD/specs/016-catalog-sections/solution.md` - Solution Design (ADR-1..8)
- `docs/XDD/specs/016-catalog-sections/mockups.html` - Signed-off states C1–C8, P1–P6
- `docs/XDD/specs/016-catalog-sections/research.md` - Section mapping, DQL drafts, constraints

**Key Design Decisions**:

- **ADR-1**: Dataview computes, Story Forge draws — `dvApi.query` results drawn with panel components; no `execute`, no engine, no Component.
- **ADR-2**: Shipped sections are the fourth story-files set `section` (`catalog/sections/`, `00 Meta/Sections`), bound by `BUILT_IN_SECTIONS`.
- **ADR-3/4**: User sections are `ViewRecord` kind `"section"`; on/off and order live only in `settings.codexSections`.
- **ADR-5/6**: Renderers call a `kindSections` hook at the replaced position; async slots in plan order with the generation guard.
- **ADR-7/8**: Kinds generated from the schema; debounced subject redraw and redraw on Dataview ready.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest (unit + integration)
npm run typecheck:test      # test tsconfig

# Quality
npm run lint                # eslint (obsidianmd) + stylelint
npm run typecheck           # tsc --noEmit

# Schema and artifacts
npm run schema:gen          # regenerate vault artifacts and generated modules
npm run schema:check        # gate

# Full validation
npm run build               # catalog + artifacts + tsc + esbuild
```

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: Vocabulary, Dataview contract and stored state](phase-1.md)
- [x] [Phase 2: Shipped section views and the story-files set](phase-2.md)
- [x] [Phase 3: Section rendering in the Codex tab](phase-3.md)
- [x] [Phase 4: User sections, Library list and redraw triggers](phase-4.md)
- [ ] [Phase 5: Integration, documentation and live run](phase-5.md)

### Traceability

| PRD | Tasks |
|---|---|
| F1 Shipped views | T2.1, T2.2 (re-tag), T5.1 |
| F2 Install | T2.2, T2.3, T5.1 |
| F3 Sections from views / fallback | T3.1, T3.2, T3.3, T3.5, T4.3, T5.1 |
| F4 Count and empty | T3.4, T5.1 |
| F5 Links | T3.4, T3.5, T5.1 |
| F6 User sections | T1.4, T4.1, T3.5 (hint), T4.2 (hint link, P6), T5.1 |
| F7 Library | T1.3, T4.2, T4.3 (live redraw), T3.2, T5.1 |

| SDD component | Task |
|---|---|
| `generatedKinds.ts` | T1.1 |
| Dataview contract | T1.2 |
| Settings / `ViewRecord` | T1.3, T1.4 |
| `catalog/sections` + set `section` | T2.1, T2.2, T2.3, T5.4 (Settings folder field) |
| `BUILT_IN_SECTIONS` + native drawers | T3.1 |
| `sectionPlan` | T3.2 |
| `SectionQuery` | T3.3 |
| `drawViewSection` | T3.4 |
| `SectionSlots` | T3.5 |
| Importer | T4.1 |
| `SectionsList` | T4.2 |
| Redraw triggers | T4.3 |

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

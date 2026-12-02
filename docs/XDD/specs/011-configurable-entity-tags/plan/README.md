---
title: "Configurable entity tags"
status: complete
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

## Metadata Reference

- `[parallel: true]` - Tasks that can run concurrently
- `[component: component-name]` - For multi-component features
- `[ref: document/section; lines: 1, 2-3]` - Links to specifications, patterns, or interfaces and (if applicable) line(s)
- `[activity: type]` - Activity hint for specialist selection
- `[model: routine|hard|frontier]` - Overrides the spec's model tier for this task

PRD acceptance criteria are cited as `PRD/F<feature>-AC<n>`: the n-th criterion under Feature n in `requirements.md` (Feature Requirements). SDD acceptance criteria are cited as `SDD/AC F<n>`.

### Success Criteria

**Validate** = Process verification ("did we follow TDD?")
**Success** = Outcome verification ("does it work correctly?")

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/011-configurable-entity-tags/requirements.md` - Product Requirements
- `docs/XDD/specs/011-configurable-entity-tags/solution.md` - Solution Design (ADR-55–66)
- `docs/XDD/specs/011-configurable-entity-tags/mockups.html` - Signed-off UI states (created in Phase 1)
- `docs/XDD/specs/010-ship-vault-artifacts/solution.md` - Artifact pipeline (ADR-38, ADR-40)
- `docs/XDD/specs/009-undo-journal/solution.md` - Undo journal (ADR-45, ADR-46)
- `docs/schema-change-runbook.md` - Before touching `schema/*.json` or `scripts/schema-*.mjs`

**Key Design Decisions**:

- **ADR-55**: One `EntityTagRegistry` is the only tag source, injected into classification, scoping, cards and built-in collections; `TAG_KIND_MAP` is removed.
- **ADR-58/59**: `{{sf:tag.<kind>}}` placeholders in every shipped source; story files record the tags they were resolved with and get a `retag` action when an unedited file uses a changed tag.
- **ADR-61**: Rename edits only metadata-cache tag offsets, verified inside `vault.process`, back to front; frontmatter via `processFrontMatter`; managed files excluded.
- **ADR-63/64**: Undo journal v2 with kind-tagged entries; the rename is one explicit `skip-changed` step, not a timed group.
- **ADR-66**: Tag changes are serialised; on confirm the setting is saved first.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest (jsdom, hand-written obsidian mock)

# Quality
npm run lint                # eslint (obsidianmd) + stylelint
npm run typecheck && npm run typecheck:test && npm run typecheck:mock

# Schema / artifacts gates
npm run schema:gen && npm run schema:check

# Full validation
npm run build               # catalog:build, artifacts:build, tsc, esbuild
```

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

**Dependencies:** Phase 1 (mockups) gates Phase 8 only. Phase 2 precedes everything else. After Phase 2, Phases 3, 4, 6 and 7 are independent of each other; Phase 5 needs Phase 4's resolver. Phase 8 needs 1–7. Phase 9 closes.

- [x] [Phase 1: Mockups and sign-off](phase-1.md)
- [x] [Phase 2: Entity tag foundation](phase-2.md)
- [x] [Phase 3: Classification and membership](phase-3.md)
- [x] [Phase 4: Story files follow the tag](phase-4.md)
- [x] [Phase 5: Catalog collections follow the tag](phase-5.md)
- [x] [Phase 6: Undo journal v2](phase-6.md)
- [x] [Phase 7: Rename engine](phase-7.md)
- [x] [Phase 8: Tag change flow and settings UI](phase-8.md)
- [x] [Phase 9: Docs, handoff and end-to-end validation](phase-9.md)

---

## Plan Verification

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

### PRD acceptance criteria → tasks

| PRD AC | Task |
|---|---|
| F1-AC1 | T8.4 |
| F1-AC2 | T8.5 |
| F1-AC3 | T8.5 |
| F1-AC4, F1-AC5, F1-AC6, F1-AC7 | T2.2 (rules), T8.4 (inline refusal) |
| F1-AC8 | T2.1, T3.1 |
| F2-AC1, F2-AC4 | T3.1, T3.2 |
| F2-AC2 | T3.3 |
| F2-AC3 | T3.2 |
| F2-AC5 | T3.4 |
| F2-AC6 | T3.1, T8.2 |
| F3-AC1, F3-AC5, F3-AC6 | T8.1, T8.3 |
| F3-AC2 | T7.2, T7.3, T7.4 |
| F3-AC3 | T8.2, T8.4 |
| F3-AC4 | T8.2 |
| F3-AC7, F3-AC8 | T7.1, T7.2 |
| F3-AC9 | T8.2, T8.3 |
| F3-AC10 | T7.1 |
| F4-AC1, F4-AC5 | T4.1, T4.2 |
| F4-AC2 | T4.3, T8.2 |
| F4-AC3 | T4.4 |
| F4-AC4 | T4.3, T4.4, T8.3 |
| F5-AC1 | T5.1, T5.2 |
| F5-AC2, F5-AC3 | T5.3, T8.2 |
| F6-AC1, F6-AC3 | T6.1, T6.2, T8.2 |
| F6-AC2 | T6.2 |
| F7-AC1, F7-AC2 | T8.1, T8.3 |

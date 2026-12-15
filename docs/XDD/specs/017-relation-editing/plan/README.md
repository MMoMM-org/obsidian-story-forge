---
title: "Relation editing with kind-aware completion"
status: approved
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

A UI that would diverge from the signed-off `mockups.html` (K1–K9, P1–P4) is a deviation: raise it before
coding it (CLAUDE.md "Mockups are a gate").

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

- `docs/XDD/specs/017-relation-editing/requirements.md` - Product Requirements (F1–F7)
- `docs/XDD/specs/017-relation-editing/solution.md` - Solution Design (ADR-1..8)
- `docs/XDD/specs/017-relation-editing/mockups.html` - Signed-off UI states K1–K9, P1–P4
- `docs/XDD/specs/017-relation-editing/research.md` - Code map with line references
- `docs/schema-change-runbook.md`, `schema/README.md` - Schema change procedure (Phase 1)

**Key Design Decisions**:

- **ADR-1**: Relation targets are generated from `schema/*.json` into `src/editor/generatedRelationTargets.ts`
  (from `relation`, or the `{{sf:tag.<kind>}}` tokens of a `query`), keyed FileClass → field.
- **ADR-2**: One shared `chipEditor` reports the full list on every change; the Anvil commits immediately,
  the Workbench keeps a draft.
- **ADR-3/4/5**: `LinkCandidateSource` (scope + kind + not held, fuzzy on basename, cap 50) behind a seam;
  `AbstractInputSuggest` with the arrow-pick Enter rule shared with `TagSuggest`; picked links via
  `fileToLinktext(file, source, true)`.
- **ADR-6**: `src/links/wikilinkText.ts` is the only parser of stored link strings.
- **ADR-7/8**: Workbench chip fields are drafts saved by the existing Save; `plotlines` → `relation:
  plotline`, and a field with targets is a link field even if its FileClass says `Multi`.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest unit + integration (jsdom, obsidian mock)
npm run test:live           # live journeys in real Obsidian (manual)

# Quality
npm run lint                # eslint (obsidianmd) + stylelint
npm run typecheck           # tsc --noEmit
npm run typecheck:test      # vitest does not type-check

# Schema
npm run schema:gen          # regenerate artifacts + generated src files
npm run schema:check        # drift gate

# Full validation
npm run build               # tsc check + esbuild production build
```

Every new test is mutation-checked: remove or invert the guarded behaviour, confirm the test fails, report
it (memory: mutation-check every new test).

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: Link text, relation targets and the plotlines schema](phase-1.md)
- [ ] [Phase 2: Candidates and the suggestion popover](phase-2.md)
- [ ] [Phase 3: Shared chip editor and the Anvil](phase-3.md)
- [ ] [Phase 4: Workbench chip editing](phase-4.md)
- [ ] [Phase 5: Touch, docs and end-to-end validation](phase-5.md)

Dependencies: Phase 1 → 2 → 3 → 4 → 5. Within phases, tasks tagged `[parallel: true]` touch disjoint files.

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

### Traceability (PRD → task)

| PRD | Tasks |
|---|---|
| F1 Workbench editing | T4.1, T4.2, T5.3, T5.4 |
| F2 Suggestions by kind | T1.2, T1.4, T2.1, T2.2, T3.2, T4.3, T5.4 |
| F3 Free text / unresolved | T1.1, T2.2, T3.1 |
| F4 Alias / heading | T1.1, T3.1, T4.2 |
| F5 plotlines | T1.3, T1.4 |
| F6 Touch | T5.1, T5.4 |
| F7 Docs | T5.2 |

| SDD component | Tasks |
|---|---|
| C1 generator + generatedRelationTargets | T1.2 |
| C2 schema/scene.json | T1.3 |
| C3 fieldModel targets | T1.4 |
| C4 wikilinkText | T1.1 |
| C5 linkCandidates | T2.1 |
| C6 linkSuggest | T2.2 |
| C7 chipEditor | T3.1 |
| C8 fieldControls + Anvil | T3.2 |
| C9 inspector + Sidebar | T4.1, T4.2, T4.3 |
| C10 styles | T5.1 |
| C11 docs | T5.2 |

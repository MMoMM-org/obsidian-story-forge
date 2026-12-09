---
title: "Folder scope: Included folders and curated Bases that follow it"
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

UI deviates from `mockups.html` only after the owner approves it (repo rule: mockups are a gate).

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

- `docs/XDD/specs/015-folder-scope/requirements.md` - Product Requirements (F1–F5)
- `docs/XDD/specs/015-folder-scope/solution.md` - Solution Design (ADR-1..4)
- `docs/XDD/specs/015-folder-scope/mockups.html` - Signed-off UI states (F1–F3, L1–L4, N1–N5, S1)
- `docs/XDD/specs/011-configurable-entity-tags/` - Retag of catalog installs (ADR-60, ADR-64) being generalised
- `docs/XDD/adr/0003-generated-bases-two-checksums.md` - Stored-params origin

**Key Design Decisions**:

- **ADR-1**: One `FolderScope` module (`src/scoping/folderScope.ts`) owns type, normalisation, membership and Bases filter items; both old matchers are deleted.
- **ADR-2**: Whole-line `- {{sf:folderScope}}` placeholder inside an `and:` list, expanded to 0–2 items (`or:` included / `not:` excluded), single-quoted YAML scalars.
- **ADR-3**: Views update on input; curated Bases are re-resolved on field commit (DOM `change`, plus flush on `hide()`) in one `skip-changed` journal step labelled `rescope`, then one Notice; no dialog.
- **ADR-4**: No migration for pre-015 installs; Browse repo offers Update because the catalog checksum changes.

**Implementation Context**:

```bash
npm test                 # vitest (whole suite)
npx vitest run <path>    # one file while iterating
npm run lint             # eslint (obsidianmd) + stylelint
npm run typecheck        # tsc --noEmit
npm run build            # tsc + catalog:build + artifacts:build + esbuild (deploys to test/StoryForge)
```

Repo rules that apply to every task: TDD (`src/CLAUDE.md`); mutation-check every new test
(break the code it guards, see it fail, restore); the Obsidian mock must match `obsidian.d.ts`;
Conventional Commit per completed task on `feat/14-folder-scope`.

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: FolderScope core and settings](phase-1.md)
- [x] [Phase 2: Every scoped view honours FolderScope](phase-2.md)
- [ ] [Phase 3: Curated Bases follow the scope](phase-3.md)
- [ ] [Phase 4: Settings UI, Library copy, docs and validation](phase-4.md)

---

## Plan Verification

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ (see traceability in each phase's Success lines) |
| All SDD components have implementation tasks | ✅ |
| Dependencies are explicit with no circular references | ✅ (1 → 2 → 3 → 4; T2.3 parallel to T2.1/T2.2) |
| Parallel opportunities are marked with `[parallel: true]` | ✅ |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

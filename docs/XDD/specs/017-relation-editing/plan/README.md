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
- [x] [Phase 2: Candidates and the suggestion popover](phase-2.md)
- [x] [Phase 3: Shared chip editor and the Anvil](phase-3.md)
- [x] [Phase 4: Workbench chip editing](phase-4.md)
- [x] [Phase 5: Touch, docs and end-to-end validation](phase-5.md)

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

---

## Acceptance criteria traceability

Every PRD acceptance criterion (F1–F7, 36 in all) against the tests that cover it. Paths are under
`test/`; names are shortened. Kinds: **unit**, **integration** (jsdom, the Obsidian mock, the real
plugin wiring), **live** (`live/relationEditing.test.ts` in real Obsidian, green on the user's host
2026-12-15, `results-2026-12-15T15-44-47.log`, 13/13 steps), **review** (documentation, checked by
reading and `rg`, no automated test).

| AC | Test file(s) and test name (short) | Kind |
|---|---|---|
| F1 AC-1 chip per value, ×, add | `editor/chipEditor` "renders one chip per value, each with a ×"; `inspector/InspectorController.chips` "renders a chip editor for a chip field"; live "Scene 5 in edit mode shows characters as chips" | unit, live |
| F1 AC-2 free list = non-link chips | `inspector/inspectorFieldsFromModel` "gives a Multi free, unbounded chips"; `editor/chipEditor` "Enter adds the typed text in a free row"; `InspectorController.chips` "attaches suggestions to a link row's entry box, not to a free row's" | unit |
| F1 AC-3 single link: no add while filled | `editor/chipEditor` "max 1 hides add while filled"; `inspectorFieldsFromModel` "gives a File one linked chip at most"; `integration/workbenchChips` "pov (max 1) offers no + link while it holds a link" | unit, integration |
| F1 AC-4 draft: no write, marked, Save | `InspectorController.chips` "an add or a remove marks the field and shows Save under the chips, and writes nothing"; live "picking Tobias Ferro … nothing written (K3)" | unit, live |
| F1 AC-5 Save writes once, one undo step | `InspectorController.chips` "writes the whole list in one write and one undo step"; `undo/endToEnd` "Workbench chips write: one step, undo …"; live "Save writes the link; one undo reverts the whole change" | unit, integration, live |
| F1 AC-6 empty single link keeps the key | `InspectorController.chips` "a single link with no chip writes null and keeps the key" | unit |
| F1 AC-7 leave / edit off discards | `InspectorController.chips` "leaving the note discards the draft without writing"; `integration/workbenchChips` "turning edit mode off discards the chip draft" | unit, integration |
| F1 AC-8 undo refused while a draft is open | `InspectorController.chips` "the undo probe reports a draft while the field is dirty" + `undo/undoJournal.pending` "a probe reporting draft … refuses and changes nothing" (asserts "Save your edit first") | unit |
| F1 AC-9 failed save keeps chips, retry | `InspectorController.chips` "keeps the draft chips, says the edits are kept, and Retry writes them" | unit |
| F1 AC-10 non-text list / `type` read-only | `inspectorFieldsFromModel` "fixes type even when it holds a list", "makes a Multi or MultiFile holding numbers fixed", "gives a read-only relation or list no chips"; `InspectorController.chips` "a value chips cannot show without rewriting it stays read-only"; `editor/fieldModel.targets` "keeps a targets field holding a non-string list read-only" | unit |
| F1 AC-11 view mode: click only follows | `integration/workbenchChips` "a bare click inspects the linked note in place and writes nothing", "a Cmd/Ctrl-click opens the linked note and writes nothing" | integration |
| F2 AC-1 one target kind | `links/linkCandidates` "drops a note of another kind"; `editor/fieldModel.targets` "gives fc-scene's pov the kinds the schema declares"; `integration/workbenchChips` "pov on a reference scene suggests characters only" | unit, integration |
| F2 AC-2 several kinds, no others | `schema/generatedRelationTargets` "derives fc-lore.related from its query tokens"; `integration/workbenchChips` "related on lore offers its four kinds, each row labelled" | unit, integration |
| F2 AC-3 no target → all notes | `links/linkCandidates` "offers every in-scope note when targets is undefined"; `integration/fileclass-tiers` "the Anvil / the Workbench edits it as link chips suggesting every note"; `integration/degradationMatrix` "edits a relation field as chips …" (cells without metadata-menu's files) | unit, integration |
| F2 AC-4 folder scope | `links/linkCandidates` "drops a note out of folder scope even when kind and match fit"; `integration/workbenchChips` "a folder scope change applies to the next query" | unit, integration |
| F2 AC-5 held note not offered | `links/linkCandidates` "drops a held note", "counts alias and heading forms as held"; `integration/workbenchChips` "characters leaves out the characters the scene already links" | unit, integration |
| F2 AC-6 shortest `[[wikilink]]` | `links/linkCandidates` "wraps the shortest link text in brackets", "stores the path form Obsidian returns for an ambiguous name"; `links/linkSuggest` "↓ then Enter takes the suggestion as [[link]] from the source"; live "Anvil — owner via ↓ Enter writes [[Mara Stoneway]]" | unit, live |
| F2 AC-7 ↑/↓, Enter, Escape | `links/linkSuggest` "the Enter rule (ADR-4)", "keys through Obsidian's keymap, popover open", "Escape: popover first, then the box"; `ui/arrowPick` "sees ↑/↓ that the keymap stops before they reach the field"; live "Escape closes the open suggestion list first …", "picking Tobias Ferro (↓ Enter) adds exactly one … chip" | unit, live |
| F2 AC-8 Anvil: same suggestions, immediate, one step each | `integration/degradationMatrix` "edits a relation field as chips with note suggestions, in the Anvil and the Workbench"; `links/linkEditingSeams` "builds seams per note from one candidate source"; `undo/endToEnd` "Anvil chips write: one step …"; live "Anvil — × on the single owner writes at once", "Anvil — undo is one step per write" | unit, integration, live |
| F2 AC-9 settings apply without reload | `links/linkCandidates` "reads the folder scope on every call", **"reads the entity tags on every call: a renamed kind tag applies to the next query"** (new, T5.5); `integration/workbenchChips` "a folder scope change applies to the next query" | unit, integration |
| F3 AC-1 Enter adds typed text as link | `links/linkSuggest` "Enter on a merely highlighted suggestion adds the typed text", "Enter without ↑/↓ adds the typed text, once"; `editor/chipEditor` "Enter adds toWikilink(text) in a link row"; live "a typed name without a note … Enter adds one unresolved chip (K5)" | unit, live |
| F3 AC-2 unresolved: muted, not clickable | `editor/chipEditor` "a link that does not resolve gets the unresolved class, no link marker and the tooltip"; `InspectorController.chips` "draws a link the resolver rejects with the shared unresolved look"; `styles/chipStyleHooks` "an unresolved link chip carries the class styles.css dashes and mutes"; live K5 step | unit, live |
| F3 AC-3 resolves once the note exists | **`editor/chipEditor` "asks resolves again on the next draw: a note created since shows as a normal link"**; **`links/linkCandidates` "asks the vault on every call: a link to nothing resolves once its note exists"** (both new, T5.5) | unit |
| F3 AC-4 blank adds nothing | `editor/chipEditor` "ignores a blank entry"; `links/linkSuggest` "blank typed text adds nothing"; `editor/fieldControls` "ignores an empty entry rather than adding a blank chip" | unit |
| F4 AC-1 `[[T\|D]]` reads D, follows T | `links/wikilinkText` "shows the alias of an aliased link", "takes the target of an aliased link"; `editor/chipLinks` "an aliased link reads its alias and follows its target (F4 AC-1)"; `editor/chipEditor` "labels with wikilinkLabel and marks the link with wikilinkTarget (K6)"; `InspectorController.chips` "a list without chips shows an alias and resolves its target" | unit |
| F4 AC-2 `[[T#H]]` resolves to T | `links/wikilinkText` "drops a heading suffix", "drops heading and alias"; `links/linkCandidates` "counts alias and heading forms as held, matched by resolved path" | unit |
| F4 AC-3 untouched values written verbatim | `editor/chipEditor` "passes untouched items verbatim — an aliased link survives a remove of another item (F4)"; `integration/workbenchChips` "removing Elke from allies writes the remaining aliased link byte-identical" | unit, integration |
| F5 AC-1 plotlines: link chips, plotline suggestions | `schema/generatedRelationTargets` "targets fc-scene.plotlines at plotlines"; **`integration/workbenchChips` "plotlines through the shipped fc-scene … shows the stored plotlines as link chips, suggests plotlines, and Save writes a picked one as [[link]]"** (new, T5.5); stale-FileClass variant: "the Workbench / the Anvil still draws plotlines as link chips suggesting plotlines" | unit, integration |
| F5 AC-2 existing values display as links, no note changes | the new `workbenchChips` shipped-fc-scene test (stored values as link chips, unchanged seed vault); `editor/fieldModel.targets` "promotes a stale Multi with targets to MultiFile" | integration, unit |
| F5 AC-3 added plotline stored as `[[wikilink]]` | the new `workbenchChips` shipped-fc-scene test (Workbench Save); Anvil path: `degradationMatrix` / `endToEnd` "Anvil chips" store picks through the same `linkTo` | integration |
| F5 AC-4 FileClass and reference docs | `schema/artifactContent` "declare scene plotlines as plotline links (spec 017 T1.3, ADR-8)"; `schema/generatedRelationTargets` drift tests; `npm run schema:check` | unit |
| F6 AC-1 × and add visible without hover | `styles/chipTouchStyles` "no rule anywhere hides the ×", "… is at least 32px wide and tall" (per context), "no chip rule keys on body.is-phone"; live phone step (tap targets measured) | unit, live |
| F6 AC-2 taps do not overlap | `styles/chipTouchStyles` "… is not pulled over its neighbours by a negative margin"; `editor/chipEditor` "× reports the list minus that item"; live phone `tapTargetProblems(targets)` = [] | unit, live |
| F6 AC-3 tap to choose, not under the keyboard | `links/linkSuggest` "a click or tap always takes the suggestion", "taking the hint, by Enter or by tap, adds the typed text"; live phone "picking Tobias Ferro (tap)". **GAP (partial):** the popover above the on-screen keyboard is Obsidian's `AbstractInputSuggest` placement and is manual only (no emulated keyboard; see the live test header) | unit, live, GAP |
| F7 AC-1 guides describe relation editing | `docs/workbench.md`, `docs/anvil.md` (add, remove, suggestions by kind and folder, unresolved, Save vs immediate, undo) | review |
| F7 AC-2 G13 delivered, G14 closed, no add-on needed | `docs/gap-analysis.md` G13/G14; `docs/views-and-integration.md` table and Write-back note; `rg` finds no page naming metadata-menu or meta-bind as needed for relation editing (2026-12-15) | review |

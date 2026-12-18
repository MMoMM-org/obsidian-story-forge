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

- [x] [Phase 1: Board model, order and writer](phase-1.md)
- [x] [Phase 2: Board rendering and interaction](phase-2.md)
- [x] [Phase 3: Anvil wiring, persistence and styles](phase-3.md)
- [x] [Phase 4: Docs, integration and live validation](phase-4.md)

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

Each PRD criterion maps to its tasks and to the tests that cover it. Test names are the `it(...)` titles
(shortened with `…` where long); `[F… …]` entries are the integration ids. The unit suites:

| Tag | File |
|---|---|
| BG | `test/workspace/boardGrouping.test.ts` |
| KM | `test/workspace/workspaceModel.kanban.test.ts` (re-pointed at `boardModel`) |
| PC | `test/workspace/placeInColumn.test.ts` |
| MD | `test/workspace/makeBoardDraggable.test.ts` |
| RK | `test/workspace/renderKanban.groupBy.test.ts` |
| RC | `test/workspace/renderKanban.cardFields.test.ts` (spec 018 card, still green) |
| IH | `test/workspace/interactionHandler.hooks.test.ts` |
| CP | `test/workspace/workspaceModel.cardPeople.test.ts` |
| CM | `test/workspace/ChapterNameModal.test.ts` |
| SM | `test/workspace/sceneMapper.test.ts` ("spec 019 chapter and actText") |
| RT | `test/workspace/renumberTracked.test.ts` |
| FW | `test/inspector/frontmatterWriter.remove.test.ts` |
| WS | `test/scoping/workspaceScope.test.ts` (`resolveEntityScope`) |
| PS | `test/settings/pluginSettings.test.ts` ("normalizeSettings — boardGroupBy") |
| MB | `test/main.boardGroupBy.test.ts` |
| AB | `test/anvil/AnvilView.boardGroupBy.test.ts` |
| ST | `test/styles/boardGroupByStyles.test.ts` |
| INT | `test/integration/boardGroupBy.integration.test.ts` |
| LIVE | `test/live/boardGroupBy.test.ts` (G ids as in the test titles) |

### F1 The Group by control

| PRD | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| F1 AC-1 control on the Board tab only, five options | T3.2, T4.3 | AB "has the Group by label, named by aria-labelledby, and the five options in G1b order"; AB "on the %s tab: shown only on the Board, the Timeline bar only on the Timeline (G1c)"; AB "is a sibling of the Timeline bar"; BG "lists the groupings in G1b order with their labels"; ST "styles the Board bar like the Timeline bar, and hides it off the Board tab (G1)" | [F1 control] shows Group by with the five options in G1b order on the Board, hidden on every other tab | G1/G2 (a scope never grouped opens on Status; the bar is the Board's only); G11 (phone bar) |
| F1 AC-2 never-grouped scope → Status, today's board | T1.2 (parity), T3.1, T3.2 | BG "draws today's status board for a scope never grouped"; KM "boardModel — status grouping (kanban parity)"; MB "getGroupBy reads the stored grouping of a scope, and Status for a scope with none"; AB "shows each scope's grouping; a scope never grouped shows Status"; PS "boardGroupBy" defaults | [F1 default] a scope with no stored grouping renders the status board | G1/G2 |
| F1 AC-3 choosing redraws, writes nothing | T3.2 | AB "calls onGroupByChange with the scope key and re-renders with that grouping's columns, writing nothing"; AB "status columns come from the single STATUS_VOCAB" | [F1 choose] choosing %s stores it per scope, re-renders and writes no note (x5) | G3 (choosing writes nothing) |
| F1 AC-4 per scope, across restarts | T3.1, T3.2, T4.3 | MB "onGroupByChange stores a non-Status grouping for that scope only and saves"; MB "a reload restores the grouping, and a Status choice stays absent from data.json"; AB "shows each scope's grouping…"; PS "boardGroupBy" normaliser keeps valid entries | [F1 remembered] a re-created view and a reloaded plugin restore the book's grouping; another scope stays Status; [F1 choose] choosing Status deletes the scope's entry from data.json, and a reload shows Status | "per scope: each scope keeps its own grouping, data.json holds exactly the choices, the vault is as it was"; "restart: Obsidian launched again on the data.json left on disk opens each scope on its own grouping" |
| F1 AC-5 stored grouping not offered → Status | T3.1 | MB "a bad stored value falls back to Status after load"; MB "a scope key %s never reads a prototype member" (constructor, toString, __proto__); PS "boardGroupBy" drops invalid values | [F1 default] an invalid stored grouping falls back to Status | none (state not reachable from the UI) |

### F2 Columns for each grouping

| PRD | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| F2 AC-1 exactly one column, header count | T1.2, T2.2 | BG "places every row in exactly one column (property, 200 random boards)"; RK "draws today's status columns with dots, labels, counts and data-sf-status" | [F2 exactly once] grouped by %s (x5); [F2 count] grouped by %s (x5) | G1/G2, G3, G6 (column probes) |
| F2 AC-2 status columns + "No status" | T1.2, T2.2 | BG "emits the none column even when it is empty"; BG "puts an unknown or empty status in none"; BG "draws today's status board…"; KM "keeps the neutral column, empty, when all scenes have a valid status…"; RK "adds an empty No status column with the hint, after the status columns"; RK "a No status column with cards shows them and no hint" | [F2 status] the six statuses in order, then No status (holding S5); [F2 status] No status is drawn even when every scene has a valid status: count 0 and its hint | G1/G2 |
| F2 AC-3 act columns, Timeline label, New act, No act | T1.1, T1.2, T2.2 | BG "traces the test vault: Act 1, Act 2 with beat labels, then new, then none"; "labels an act whose scenes disagree on the beat as Act N alone"; "sorts numeric acts ascending"; "gives a text act its own column after the numbers, before new"; "puts a whole-number string act in the numeric column it names"; "keeps a non-integer string act as text (II, 2.5)"; SM "actText carries a non-numeric string act; act stays null"; RK "draws act columns with a column key and no dot, then New act, then No act (P4)"; RK "an act header draws its shared beat as its own span inside the label (G3)" | [F2 act] numeric acts ascending with their label, then text acts, then New act, then No act | G3 (labels as on the Timeline) |
| F2 AC-4 chapter natural order, New chapter, No chapter | T1.1, T1.2, T2.2 | BG "orders chapters naturally: 1, 1a, 2, 10, Prologue"; "puts values starting with a digit before the others"; "labels digit-led values Chapter N and others as written; then New chapter, No chapter"; SM "chapter is read from a string, trimmed" / "…from a finite number as String(n)"; RK "chapter headers read Chapter N for a leading digit and the bare value otherwise (P5)" | [F2 chapter] chapters in natural order with the P5 label, then New chapter, then No chapter | G4/G5a |
| F2 AC-5 POV: every character in scope + others + No POV | T1.2, T1.5, T2.2 | BG "draws one column per ctx character, empty ones included, sorted by name, then none; no new"; BG "gives a value outside ctx and an unresolved value columns of their own"; WS "resolveEntityScope returns the characters in the folder scope, by the entity tags, sorted by name"; WS "leaves out notes outside the folder scope" / "follows the configured entity tags"; AB "characters come from resolveEntityScope: Mara has a column though no scene names her"; RK "the POV none column hint names the POV, and empty character columns are drawn" | [F2 pov/location] one column per in-scope character by name, empty ones included, then No POV | G6/G10c (a column per character, the empty ones too) |
| F2 AC-6 Location likewise | T1.2, T1.5, T2.2 | BG "location groups by location over ctx.locations, with No location"; WS "returns the locations in the folder scope, sorted by name"; AB "locations come from resolveEntityScope: the Harbor has a column though no scene names it"; RK "the location none column hint names the location" | [F2 pov/location] locations by name plus an unresolved value, which is marked | G7/G8c |
| F2 AC-7 unresolved value gets a muted column | T1.2, T2.2 | BG "gives a value outside ctx and an unresolved value columns of their own"; RK "an unresolved location column has the muted label and the tooltip"; ST "draws an unresolved header faint and italic (G7)" | [F2 pov/location] locations by name plus an unresolved value, which is marked | none (screenshot G7a only) |
| F2 AC-8 empty "No …" shown as drop target | T1.2, T2.2, T3.3 | BG "emits the none column even when it is empty"; RK "adds an empty No status column with the hint…"; RK "the POV none column hint names the POV…"; RK "the location none column hint names the location"; RK "the none column reads No act with the act hint"; ST "draws the none column dashed and transparent (G2)"; ST "styles the column hint as the mockup's empty text (G2, G3)"; qualifier (empty scope): RK "under %s, no scene draws only the empty-state line, no columns" and "one scene draws every column, the empty ones and No … included" | [F2 status] No status is drawn even when every scene has a valid status: count 0 and its hint; [M6 empty] grouped by %s, no scenes in scope shows the empty-state message, never a blank board (status, pov); [F3 none] (the No column as a drop target) | G2, G7/G8c (drop into No location) |
| F2 AC-9 cards by order, then title | T1.2 | BG "orders cards by order (null last), then by title, in every grouping"; KM "sorts scenes within a column by order ascending", "tiebreaks scenes with equal order by title", "collects scenes with null order in a column…" | covered through every [F2 …] and [F3 …] column read | none |

### F3 A drop writes the grouped field

| PRD | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| F3 AC-1 drop sets the field + order, nothing else | T1.3, T2.3, T4.1 | MD "a drop into another value column writes the field as toFrontmatter(value) and the order"; MD "a drop into a text act column writes the string"; MD "resolves the target column by key, not by label (two columns both read Chapter 1)"; BG "returns the frontmatter key and field spec each grouping writes"; PC "placeInColumn — gap available" (5 tests) and "— no gap renumbers" (2 tests); PC "puts the moved card at the slot and keeps the others' sequence" | [F3 drop] a drop before S4 in another column writes the field and order in one step, and renumbers S4 (act, chapter, pov, location, status cases); [M6 T8.4] a drop at a column's end is ONE processFrontMatter call setting status and order; [M6] status columns keep data-sf-status, and a card dropped on a status column joins it | G9 (act 3 on disk), G8a/G8b (only pov and order) |
| F3 AC-2 POV/location written as a link | T1.2 (`toFrontmatter`), T2.3 | BG "link → [[name]], never the label"; BG "round-trips a POV column's value as the column's link name"; BG "keys and labels the column by Link.name, not the link's label" | [F3 drop] (pov and location cases) | G8a/G8b ("pov" on disk) |
| F3 AC-3 "No …" removes the field (status too) | T1.6, T2.3, T4.1 | FW "leaves no key behind", "captures before present and after absent", "null still writes null", "removes and sets in one processFrontMatter call", "removes the key when the journal capture fails"; MD "a drop into none removes the key (value undefined), not an empty value"; MD "under Status, a drop onto No status removes status rather than writing \"\""; MD "→ from the last value column walks into none and removes the field" | [F3 none] a drop into the No column removes the key and appends the card; [ADR-3] a drop on No status removes the key instead of writing status: "" | G7/G8c (No location removes the key) |
| F3 AC-4 own column → only order | T1.3, T2.3 | MD "a same-column move writes only order"; MD "a same-column drop that does not move the card writes nothing"; MD "a drop onto the card itself writes nothing"; PC "placeInColumn — same-column move" (8 tests) | [F3 same column] a drop in its own column writes only order; a drop where it already is writes nothing | none |
| F3 AC-5 one undo step | T1.6, T2.3, T4.1 | FW "undoing a removal through the journal: restores the old value, and redo removes it again"; MD "renumbers the siblings through deps.renumber inside the gesture's group"; AB "Create writes chapter and order (10 in the new, empty column), as one undo step" | [F3 undo] one undo restores the field, the order and the sibling order; [F4 new act] … as one undo step; [F4 new chapter] … as one undo step | G9, G8a/G8b, G7/G8c (one undo restores) |
| F3 AC-6 clicks write nothing | T2.3, T4.1 | MD "a click on a card, or a press and release on a header without arming, writes nothing"; MD "a drop outside every column writes nothing"; IH "does not call onDragEnd when the drag never armed" | [F3 click] a click on a card or a column header, and a press without a drag, write nothing | none |
| F3 AC-7 ←/→ to neighbouring column, write, announce | T2.1, T2.3 | MD "← moves to the previous column and appends after its cards"; "← from the first column does nothing"; "→ from the last column (none) does nothing"; MD "announces Moved <title> to <label>, position i of n"; MD "a removal announces Moved <title> to No POV"; MD "announces under Status too, never key=value text"; IH "announces the strategy's text after a successful key flush", "…announces nothing when the write fails", "…never announces a pointer drop"; RK "under status, a key move still writes the next status" | [F3 keys] %s moves S1 to the neighbouring column, writes as a drop and announces it (per grouping) | G10b (← in the first column does nothing; → moves into the next act and announces it) |
| F3 AC-8 ←/→ onto a "New …" target | T2.3 | MD "→ walks into New act and writes act max+1"; MD "← from none lands on New act"; MD "→ onto New chapter opens the prompt and writes nothing"; MD "names the new act's column by its value" | [F4 new act] → onto New act announces the new act's label | none (G10b covers the neighbouring act, not New) |

### F4 Opening a new act or chapter by drop

| PRD | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| F4 AC-1 "New act" = max+1 (1 when none) | T1.2 (`newColumnValue`), T2.3 | BG "newColumnValue is max numeric act + 1", "…is 1 when there are no numeric acts", "…counts a whole-number string act", "…is null for the other groupings"; MD "a drop into New act writes act = max numeric act + 1" | [F4 new act] a drop on New act writes act = max numeric act + 1 (text acts ignored), order 10, as one undo step; [F4 new act] with no numeric act (only the text act II), a drop on New act writes act: 1 | G9 (drag over New act names Act 3; the drop writes act 3 with no prompt; one undo restores) |
| F4 AC-2 "New chapter" prompt, write on confirm only | T2.4, T3.2, T4.1 | CM (all tests: G5a prefill, G5b blank refused, G5c existing, Cancel/Esc/✕ close without callback); MD "a drop into New chapter writes nothing and prompts with the next number and the existing chapters"; MD "New chapter suggests \"\" when a chapter is not a whole number"; MD "without promptNewChapter, a drop into New chapter does nothing"; AB "New chapter" (a drop opens the dialog prefilled with max + 1 and writes nothing yet; existing holds raw chapter values; Create writes chapter and order as one undo step; joining an existing chapter; a failed card write writes no siblings; placed by the vault at confirm time) | [F4 new chapter] a drop opens the prompt and writes nothing; Create writes chapter and order as one undo step; [F4 new chapter] Cancel writes nothing and adds no undo step | G4/G5a (New chapter prompts with 7 and Escape writes nothing) |
| F4 AC-3 no "New …" for status, POV, location | T1.2, T2.2 | BG "draws one column per ctx character … then none; no new"; BG "boardModel — status" (no new column); RK status and POV/location tests (no `new` column) | [F4 none] grouped by %s, there is no New column (status, pov, location) | none (G6 and G7 probe the POV and Location columns only) |

### F5 The card leaves out what its column already says (K7)

| PRD | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| F5 AC-1 POV grouping: no POV pill, 3 slots for others | T1.4, T2.2 | CP "cardPeople with omitPov" (4 tests: leaves the POV out; gives all three places to the others; a POV listed in characters is still not shown; identical without the option); RK "under pov, leave out the POV pill and show up to three others (K7a)"; RK "under pov, a card whose only character is the POV has no pills" | [F5 pov] grouped by pov, the card has no POV pill; [F5 pov] the POV's slot goes to the other characters, with no POV: key | G6/G10c (no POV pill; other-character pill, commit 2ba1dc0) |
| F5 AC-2 location grouping: no location line | T2.2 | RK "under location, leave out the location line and keep the POV pill (K7b)" | [F5 location] grouped by location, the card has no location line | G7/G8c (no 📍 line) |
| F5 AC-3 other groupings: spec 018 card | T2.2 | RC (the spec 018 card suite, unchanged); CP "without the option the result is identical to today" | [F5 others] grouped by %s, the spec 018 card has both (status, act, chapter) | G1/G2, G3 (K7-aware `expectedCard`) |
| F5 AC-4 announcement keeps POV and location | T2.2 | RC "aria-label is the card announcement" | [F5 announce] grouped by %s, the card's name keeps POV and location (x5) | G6/G10c (the card still announces its POV) |

### Mockup states and constraints

| Item | Task(s) | Unit | Integration | Live |
|---|---|---|---|---|
| Mockup P7 column outline while dragging | T2.1, T2.3, T3.3 | IH "calls onDragOver with the element under the pointer only once the drag is armed", "passes null …", "calls onDragEnd once on drop", "…once on cancel", "still writes the drop, clears the outline hook and swallows the click when onDragEnd throws"; MD "outlines the column under the pointer, moves with it, and clears on drop", "clears the outline when the drag is cancelled", "does not outline before the drag is armed"; MD "hovering New act shows the act the drop would create (G9a)" (+5 restore cases); ST "outlines only the card area of a hovered column (G8a)", "outlines the whole new target while hovered (G9a)" | none (class not asserted end to end) | G9 (drag over New act names Act 3); screenshots G8a, G9a, G9b |
| Mockup P6 readable key-move announcement | T2.1, T2.3 | IH "falls back to today's text when the hook returns null", "keeps a key move and announces the default text when describeKeyMove throws", "describeKeyMove text across coalesced moves" (3); MD "key-move announcement (P6)" (4) | [F3 keys]; [F4 new act] → onto New act announces the new act's label | G10b |
| CON-5 Longform seams | T1.3, T2.3 (no order maths outside `placeInColumn`) | PC (all tests incl. "puts the moved card at the slot and keeps the others' sequence", property over seeded columns); MD "renumbers the siblings through deps.renumber inside the gesture's group", "a rejected renumber is warned about and the dragged card's own write still happens", "KanbanDeps requires renumber, so no Board drop can skip the sibling renumber (ADR-8)"; RT (3 tests: tracked in the group; without a group; a failure is logged and resolves); AB "joining an existing chapter places the scene at its end through placeInColumn and renumber; one ↶ reverts all" | [F3 drop] renumbers S4; [F3 undo] restores the sibling order | none (no Longform code yet, #3) |

---

## Mutation checks

Mutation checks protect against green-but-empty tests. Only one batch is recorded with a count in the git
log; the others are the categories the phase plans required, reported by the implementers when each task
was accepted. The test files carry no record of them, so those rows are **per implementer report** and
were not re-run for this table.

| Phase / task | Mutations (category) | Source |
|---|---|---|
| T1.1 mapper | read a number chapter as ""; treat `act: 0` as text | per implementer report |
| T1.2 boardGrouping | drop "none" when it is empty; label an act without `actLabel`; sort chapters as plain strings; let a POV link write its label | per implementer report |
| T1.3 placeInColumn | include the moved card in `renumber`; off-by-one on the index; later review rounds added null, zero and fractional-order cases (commits 525bbf0, 6c448db) with a seeded property test | per implementer report; the property test is in the file |
| T1.4 cardPeople | keep `room = cap - 1` under `omitPov` | per implementer report |
| T1.5 resolveEntityScope | drop the folder filter | per implementer report |
| T1.6 commitMany | assign `undefined` instead of deleting | per implementer report |
| T2.1 handler hooks | announce on a failed write; call `onDragOver` before the drag is armed; later review made `onDragEnd` run in a `finally` (8f247a6) | per implementer report |
| T2.2 renderKanban | drop the K7 condition; remove the empty hint; omit `data-sf-status` on status columns | per implementer report |
| T2.3 makeBoardDraggable | write an empty value instead of `undefined`; resolve the target from the label; skip renumbering; announce key=value; leave the outline on after the drop | per implementer report |
| T2.4 ChapterNameModal | allow an empty name; call back on Esc | per implementer report |
| T3.1 settings | store "status"; skip the normalizer | per implementer report |
| T3.2 AnvilView | show the bar on the Timeline; write on Cancel; omit the undo group; commit eb2b504 tightened the Create tests so a group left open no longer passes (a weak-test finding) | per implementer report; eb2b504 from the git log |
| T3.3 styles | drop the outline rule | per implementer report |
| T4.1 integration | 6+ across groupings (wrong field, no removal, no undo group, a write on click); commit 31b5df0 closed coverage gaps found in review (Status deletes the persisted grouping, New act with only text acts, POV slot, No status count 0) | per implementer report; 31b5df0 from the git log |
| T4.3 live helpers | 16 of 16 mutations killed (the `KB` column selectors, the column probe, `expectedCard(facts, groupBy)`, the trusted CDP drag, the arrow keys, the frontmatter restore check) | git log, commit 84b2b86 |

## Live run

`test/live/boardGroupBy.test.ts` ran green on the user's macOS host on 2026-12-18 (0 failed, 0 unhandled):
desktop (10 tests), the restart test, and phone emulation (G11) all passed. Log:
`test/live/output/results-2026-12-18T11-47-45.log`. Screenshots (dark and light, one per G state):
`test/live/output/screenshots-019-2026-12-18T11-47-45/`.

- Scene 2 and Scene 6 in the temp vault had layout-only YAML rewrites logged (values and bodies
  restored).
- The seed vault (`test/StoryForge`) is unchanged: the journey works on a temp copy.
- Not covered live: F2 AC-7 (unresolved column, screenshot only), F3 AC-4 and AC-6 (same column, click),
  F3 AC-8 (→ onto New), and a real phone. These are covered by the unit and integration tests above.

---

## Plan Verification

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ (29 PRD criteria + P6, P7 = 31/31, each with its tests; tables above) |
| All SDD components have implementation tasks | ✅ mapper T1.1, boardGrouping T1.2, placeInColumn T1.3, cardPeople T1.4, resolveEntityScope T1.5, commitMany T1.6, handler hooks T2.1, renderKanban T2.2/T2.3, ChapterNameModal T2.4, settings T3.1, AnvilView T3.2, CSS T3.3 |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ (T1.4–T1.6, T2.1/T2.4, T4.1/T4.2) |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ (package.json) |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

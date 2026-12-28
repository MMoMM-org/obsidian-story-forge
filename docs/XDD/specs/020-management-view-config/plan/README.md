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
- [x] [Phase 4: Scene stages settings](phase-4.md)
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

## Acceptance criteria trace

Every row of the SDD "Acceptance Criteria" table (34 criteria) with the tests that pin it. Paths are
under `test/`. "Test name" is `describe > it`, shortened. Kind: **unit** (one module, jsdom), **integration**
(several modules wired, `test/integration/` or `main.ts` as composition root, and the `AnvilView` /
`SidebarView` / `main.*` view-level suites), **live** (real Obsidian, `npm run test:live`, host only).

| Criterion | Test file(s) | Test name (describe > it, short) | Kind |
|---|---|---|---|
| F1 list | `workspace/sceneStages.test.ts` | sceneStages claim and chain > Vault A: shipped fc-scene gives its six stages | unit |
| | `workspace/boardGrouping.test.ts` | boardModel status with values not in the stage list > draws the list in order, then values not in the list, then none; > draws every list stage even when empty | unit |
| | `anvil/AnvilView.sceneStages.test.ts` | the Board's columns > are the FileClass's stages, then the value outside them, then No status | integration |
| | `live/sceneStages.test.ts` | M2: three stages in fc-scene … then draft and outline as columns not in the list | live |
| F1 which FileClass | `fileclass/fileClassVault.claimants.test.ts` | claimants byTag > sorts claimants by path in code-unit order; nameFor > picks the first by path | unit |
| | `workspace/sceneStages.test.ts` | claim and chain > Vault D: first by path wins, the other is listed; > Vault E: a folder claim when nothing claims the tag; > a tag claim wins over a folder claim | unit |
| | `settings/sceneStagesRows.test.ts` | sourceText > more claimants: a second line lists them (M7e-2); renderStagesRow > draws one line per source text, the Also claimed by line included | unit |
| F1 chain | `workspace/sceneStages.test.ts` | claim and chain > Vault C: the base's declaration wins; > Vault C variant: first declaration decides even without values; > a Multi status counts as a stage list; fallback reasons > Vault G: first status declaration is Input / Select without values / unknown type → no-status-values | unit |
| F1 fallback | `workspace/sceneStages.test.ts` | fallback reasons > Vault F: nothing claims → no-fileclass; > a null source → no-fileclass; > Vault G; > Vault H (unreadable-values-source); > never throws on malformed frontmatter | unit |
| | `integration/sceneStages.integration.test.ts` | default parity with the shipped fc-scene.md (CON-4) > the Board has the forge columns in order…; > the %s draws the same with the shipped FileClass as with none (kanban, timeline, plotgrid); > the Navigator draws the same… | integration |
| | `integration/sceneStages.integration.test.ts` | primary flow > deleting fc-scene.md brings the Board and the Navigator back to the _forge stages | integration |
| F1 no restart | `anvil/AnvilView.sceneStages.test.ts` | a FileClass change > redraws the Board with the new list; > redraws the %s too; > draws the %s badges from the new list after the change | integration |
| | `views/SidebarView.navigator.test.ts` | stage list, threshold and refresh > a FileClass change redraws the selected Navigator tab with no subject note; > refreshNavigator redraws the selected Navigator tab with no subject note | integration |
| | `integration/sceneStages.integration.test.ts` | primary flow > Board, Timeline, Plotgrid and Navigator follow the edit, with no write | integration |
| | `live/sceneStages.test.ts` | M2 (Board follows the fc-scene switch without a restart); restore: the shipped fc-scene is back… the Board and Settings follow it again | live |
| F1 no write | `anvil/AnvilView.sceneStages.test.ts` | drawing > writes no frontmatter on open, redraw or a FileClass change, in any layout | integration |
| | `integration/sceneStages.integration.test.ts` | no frontmatter write over the views … (main.ts) > opening the Anvil in every layout and the Navigator, redrawing, editing fc-scene, setWrittenFrom and the swimlane key write nothing | integration |
| | `main.writtenFrom.test.ts` | setWrittenFrom saves the stage to data.json… (asserts `processFrontMatter` not called) | integration |
| | `live/sceneStages.test.ts` | M2 (vault diff after the switch is the FileClass only); M3b (drop writes nothing) | live |
| F1 keys | `workspace/makeBoardDraggable.test.ts` | columns not in the stage list > keys skip every column not in the list: → from a list column skips them and lands on No status; ← from No status … last list column; → from a card's own column … never enters another one; ← … leaves for the nearest list column | unit |
| | `workspace/makeBoardDraggable.test.ts` | the list changes during the drag > a key move onto such a column writes nothing either | unit |
| F1 trim/dedupe | `workspace/sceneStages.test.ts` | values > Vault B: trims, drops blanks and de-duplicates; > Vault B: a list of blanks only falls back with no-status-values | unit |
| F2 columns | `workspace/boardGrouping.test.ts` | status with values not in the stage list > draws the list in order, then values not in the list, then none; > orders unknown values by code unit, not by locale | unit |
| | `workspace/renderKanban.test.ts` | a custom stage list > marks a column not in the list; > heads it with the value, an italic "· not in the list"…; > announces it as "<value>, not in the stage list, <n> scenes" | unit |
| | `integration/sceneStages.integration.test.ts` | primary flow > Board, Timeline, Plotgrid and Navigator follow the edit (status:draft, status:outline after the list, then none) | integration |
| F2 empty | `workspace/boardGrouping.test.ts` | status with values not in the stage list > an unknown column exists only while a scene holds the value | unit |
| | `integration/sceneStages.integration.test.ts` | primary flow > when the last scene leaves a column not in the list, the column is gone | integration |
| F2 own column | `workspace/makeBoardDraggable.test.ts` | columns not in the stage list > drops > a drop inside its own column not in the list writes only order and keeps the status | unit |
| | `integration/sceneStages.integration.test.ts` | drops across every column pair > %s → %s never writes a status outside the list (the pairs include each unknown column onto itself) | integration |
| F2 refuse | `workspace/makeBoardDraggable.test.ts` | drops > a drop into another column not in the list writes nothing (P5); hover > a column not in the list gets sf-kb-col--refuse and no outline | unit |
| | `integration/sceneStages.integration.test.ts` | drops across every column pair > %s → %s never writes a status outside the list | integration |
| | `live/sceneStages.test.ts` | M3b: a drag over another column not in the list is refused; the drop writes nothing | live |
| F2 mid-drag | `workspace/makeBoardDraggable.test.ts` | the list changes during the drag > a drop on a column whose value has left the list writes nothing | unit |
| | `anvil/AnvilView.sceneStages.test.ts` | a FileClass change > is checked at drop time, before any redraw: a stage the FileClass dropped writes nothing | integration |
| | `integration/sceneStages.integration.test.ts` | drops across every column pair > %s → %s with writing dropped from the list mid-drag never writes a status outside the new list | integration |
| F2 none | `workspace/boardGrouping.test.ts` | boardModel status > puts an empty status in none, and a value not in the list in its own column | unit |
| | `workspace/sceneMapper.test.ts` | status as text > null / absent / empty string / blank string / empty list / object / NaN / Infinity / a list of nothing usable → "" (No status) | unit |
| F2 badges | `workspace/stageStyle.test.ts` | stageStyle > not in the list → neutral and unknown; appendStatusBadge > a value not in the list gets the ? mark, a title and an aria label | unit |
| | `workspace/renderKanban.test.ts` | a custom stage list > a card not in the list reports its raw value and is announced as not in the stage list (badge `sf-st--neutral sf-st--unknown`, title) | unit |
| | `workspace/renderTimeline.test.ts` | rail status badges follow the passed stages > a forge name the list does not hold is unknown: ?, title and aria | unit |
| | `workspace/renderTimeline.swimlane.test.ts` | swimlane > the mini-card badge follows the passed stages | unit |
| | `workspace/renderPlotgrid.test.ts` | cell status badge > a value not in the list: ?, title, badge aria and cell aria | unit |
| | `workspace/renderNavigator.test.ts` | progress follows the stage list > M6b: values not in the list listed after, not counted | unit |
| | `anvil/AnvilView.sceneStages.test.ts` | a FileClass change > draws the %s badges from the new list after the change (timeline, swimlane, plotgrid) | integration |
| M6 tally order | `workspace/renderNavigator.test.ts` | orderedTally > lists stages in list order, then values not in the list in code-unit order, without ""; > orders the values not in the list by code unit; progress follows the stage list > M6a, M6b, SDD trace | unit |
| | `views/SidebarView.navigator.test.ts` | stage list, threshold and refresh > takes the stage list from the FileClass: last stage counts, values not in the list are listed, not counted | integration |
| Rule 2 matching | `workspace/sceneMapper.test.ts` | status as text > a string trimmed (" draft " → draft); > case kept (Rule 2: exact match) | unit |
| | `workspace/stageStyle.test.ts` | stageStyle > matches the list exactly (case-sensitive) | unit |
| | `workspace/boardGrouping.test.ts` | status with values not in the stage list > orders unknown values by code unit (Draft and draft are distinct columns) | unit |
| | `integration/sceneStages.integration.test.ts` | default parity > the Board has the forge columns in order… (" draft " trimmed into draft) | integration |
| Rule 5 exactly once | `workspace/boardGrouping.test.ts` | boardModel all groupings > places every row in exactly one column (property, 200 random boards, random stage lists) | unit |
| F3 same colour | `workspace/stageStyle.test.ts` | stageStyle > in the list and a forge name → its forge class; appendStatusBadge > a stage in the list | unit |
| | `workspace/boardGrouping.test.ts` | boardModel status > value columns carry the stage classes of stageStyle | unit |
| | `workspace/renderKanban.test.ts` | renderKanban > colours each column dot through the stage modifier classes, never inline; a custom stage list > a card in the list keeps the plain announcement and a badge from the same list | unit |
| | `workspace/renderPlotgrid.test.ts` | cell status badge > a forge stage in the list: the same sf-st--<name> badge as every surface | unit |
| | `settings/sceneStagesRows.test.ts` | renderStagesRow > draws … the stages as badges in list order (done keeps sf-st--done) | unit |
| | `anvil/AnvilView.sceneStages.test.ts` | a FileClass change > draws the %s badges from the new list after the change (S3 → `sf-st--draft` on timeline, swimlane and plotgrid) | integration |
| F3 neutral | `workspace/stageStyle.test.ts` | stageStyle > in the list but not a forge name → neutral | unit |
| | `workspace/renderTimeline.test.ts` | rail … > a custom stage in the list is a neutral badge with no question mark | unit |
| | `workspace/renderPlotgrid.test.ts` | cell status badge > a custom stage in the list is neutral | unit |
| | `workspace/boardGrouping.test.ts` | boardModel status > value columns carry the stage classes (todo → `sf-st--neutral`) | unit |
| F3 themes | `styles/stageStyles.test.ts` | stage styles > keeps the badge text muted; the stage colour is only on the ::before dot; sf-st--%s sets --sf-st-color to %s | unit |
| | `live/sceneStages.test.ts` | M1b, M2a, M3a/b, M7a/d, M9a/b screenshots, dark and light (visual comparison by the person, no assertion on the theme) | live |
| F4 setting | `settings/sceneStagesRows.test.ts` | renderWrittenFromRow > offers the stages in list order, valued at the threshold, with the description; > with nothing stored, shows the default threshold | unit |
| | `settings/sceneStagesRows.test.ts` | the Scene stages group in the settings tab > the dropdown is valued at the stored stage | integration |
| | `live/sceneStages.test.ts` | M7d/M7a: Settings shows the three stages from fc-scene | live |
| F4 threshold | `workspace/sceneStages.test.ts` | writtenStages > forge list, done → done and final; > the chosen first stage counts every stage | unit |
| | `workspace/renderNavigator.test.ts` | progress follows the stage list > counts only data.written; > counts what data.written holds, even a stage the old constant did not know | unit |
| | `views/SidebarView.navigator.test.ts` | stage list, threshold and refresh > follows the stored threshold: written from done counts done only; > reads the threshold live on every draw | integration |
| F4 default | `workspace/sceneStages.test.ts` | writtenStages > forge list, null → revised and later, rule revised | unit |
| | `views/SidebarView.navigator.test.ts` | stage list, threshold and refresh > counts the forge default (revised and later) with no FileClass and nothing chosen | integration |
| | `integration/sceneStages.integration.test.ts` | default parity > the Navigator draws the same with the shipped FileClass as with none, and no longer counts `written` | integration |
| F4 stale | `workspace/sceneStages.test.ts` | writtenStages > forge list, stale 'written' → revised, fellBack; > three stages, stale 'revised' → the last stage, fellBack, rule last | unit |
| | `settings/sceneStagesRows.test.ts` | fallbackText > rule revised / rule last; renderWrittenFromRow > a stored stage no longer in the list: the fallback threshold and its note (M7d) | unit |
| | `live/sceneStages.test.ts` | M7d/M7a: the fallback note never stacks (at most one at any time, none once the stored stage is in the list) | live |
| F4 one stage | `workspace/sceneStages.test.ts` | writtenStages > one stage → that stage | unit |
| F4 no write | `main.writtenFrom.test.ts` | setWrittenFrom saves the stage to data.json and redraws every open Workbench's Navigator; > a failed save warns once, keeps the in-memory value and still redraws the Navigators | integration |
| | `settings/sceneStagesRows.test.ts` | the Scene stages group in the settings tab > the dropdown … a change goes to plugin.setWrittenFrom, writing no note (`processFrontMatter` and `vault.modify` not called) | integration |
| | `settings/pluginSettings.test.ts` | normalizeSettings — writtenFrom (spec 020 T1.5) > defaults to null; > keeps a stored stage name, trimmed | unit |
| | `live/sceneStages.test.ts` | M7d/M7a: `data.json` holds `writtenFrom: "done"` after the change; vault restored to the snapshot | live |
| F5 remembered | `anvil/AnvilView.swimlanePersist.test.ts` | the Timeline swimlane key per scope > choosing a key reports it for the scope and redraws the grid; > opens with the stored key of the scope; > a scope switch reads the other scope's key, and switching back restores the first | integration |
| | `main.swimlaneBy.test.ts` | the Timeline swimlane key wiring > onSwimlaneByChange stores a non-plotline key for that scope only and saves; > a reload restores the key | integration |
| | `integration/sceneStages.integration.test.ts` | no frontmatter write … (main.ts) > … the swimlane key (`timelineSwimlaneBy` holds `location`) | integration |
| F5 default | `anvil/AnvilView.swimlanePersist.test.ts` | a scope with no stored key groups by plotline | integration |
| | `main.swimlaneBy.test.ts` | getSwimlaneBy reads the stored key of a scope, and plotline for a scope with none; > onSwimlaneByChange to plotline deletes the scope's entry; > a reload restores the key, and a plotline choice stays absent from data.json | integration |
| F5 stale | `settings/pluginSettings.test.ts` | normalizeSettings — timelineSwimlaneBy > drops entries whose value is not a swimlane key; isSwimlaneKey / SWIMLANE_KEYS > accepts each swimlane key and nothing else | unit |
| | `main.swimlaneBy.test.ts` | getSwimlaneBy reads the live setting, and an invalid live value means plotline; > a bad stored value falls back to plotline after load; > a scope key %s never reads a prototype member | integration |
| F6 source | `settings/sceneStagesRows.test.ts` | renderStagesRow > draws the name, the description, the stages as badges in list order, and the source line; > Open FileClass opens the source path of a FileClass source; sourceText > FileClass by tag | unit |
| | `settings/sceneStagesRows.test.ts` | the Scene stages group in the settings tab > reads the stages from the plugin's FileClass cache; Open FileClass opens the file with openLinkText | integration |
| | `live/sceneStages.test.ts` | M1b: Settings shows the six stages from fc-scene (source line, Open FileClass button); M7d/M7a: the three stages | live |
| F6 built-in | `settings/sceneStagesRows.test.ts` | sourceText > no-fileclass / no-status-values / unreadable-values-source; renderStagesRow > draws the code and bold spans of a built-in reason; > has no Open FileClass button when no FileClass claims the scenes; > Open FileClass opens the file the %s reason names | unit |
| | `settings/sceneStagesRows.test.ts` | the Scene stages group in the settings tab > with no FileClass cache, draws the built-in stages and names the scene tag | integration |
| | `main.writtenFrom.test.ts` | the settings tab's Counts as written from row stores through setWrittenFrom; Open FileClass is absent without a claim | integration |
| Edge: values | `workspace/sceneMapper.test.ts` | status as text > a finite number as its text; true / false as text; a list: its first entry; its first usable entry; skips blank and non-finite entries; a boolean entry | unit |
| | `integration/sceneStages.integration.test.ts` | default parity > the Board has the forge columns in order… (a number is shown as text, in a column of its own) | integration |
| Edge: No status drop | `workspace/makeBoardDraggable.test.ts` | columns not in the stage list > drops > a drop on No status removes the status in one write, one undo group; drops > under Status, a drop onto "No status" removes status rather than writing "" | unit |
| | `integration/sceneStages.integration.test.ts` | drops across every column pair > %s → none never writes a status outside the list (status removed or kept) | integration |
| | `live/sceneStages.test.ts` | M2: the none column offers "Drop here to clear the status" (drop itself not driven live) | live |

No criterion is without a test: there is no `NO TEST` row. Two are covered only partly, and the
rows say so: **F3 themes** asserts the CSS (muted text, colour only on the dot, via theme variables)
but not the rendering in both themes (the live screenshots are compared by eye); **Edge: No status
drop** is asserted at the writer (one write, one undo group) and the integration sweep, not as a
live drag onto No status.

## Mutation checks

Phase files require each new test to be mutation-checked and the result reported. The commit messages
on this branch do not carry the results; they come from the implementer, fix and reviewer reports of
this spec's implementation. "Killed" = the mutation made at least one test fail and the source was
restored afterwards. Reviewer mutations (run in an isolated `git archive` copy) are marked
"reviewer". Reports gave test counts per mutation; they are kept where short.

| Task | Mutations run | Outcome |
|---|---|---|
| T1.1 | 10 (implementer): M1 no sort (4 fail); M2 sort by `localeCompare`; M3 `scenePaths()` called eagerly; M4 `byFolder` always computed; M5 no `stripHash` on `tagNames`; M6 prefix instead of equality; M7 `pathOf` direct path only; M8 folder match without trailing `/`; R1 `valuesSource` never set; R2 no string check on `sourceType`. Reviewer: no sort (4 fail), folder match without `/` (1 fail) | all killed |
| T1.2 | 14 (implementer): first status with values instead of first declaration (2); leaf first (2); values check before values-source check (1); values-source check removed (2); trim skipped (2); blank drop skipped (2); dedupe skipped (1); type check removed (1); `name` set to the claimant (2); `path` from the claimant only (2); `alsoClaimedBy` emptied (1); revised rule removed (2); `fellBack` true for null (3); `written` holding only the threshold (4). Plus folder-before-tag | 14 killed; folder-before-tag survived (the fake never returned both lists), then killed by a new "tag claim wins over a folder claim" test (1 fail) |
| T1.3 | 5: no trim (3); no number conversion (2); no boolean conversion (3); `list[0]` instead of the first usable entry (2); no `Number.isFinite` check (3) | all killed |
| T1.4 | 6 (implementer): a forge-named value not in the list keeps its forge class (2); no aria-label (1); no `aria-hidden` on "?" (1); no `::before` background colour (1); `.sf-st` text drawn in `--sf-st-color` (1); `extraCls` dropped (2). Reviewer: draft colour changed to `--color-red`; unknown ring `border-style` changed to `solid` (both failed the styles test; muted-text rule and mobile selectors not mutated) | all killed |
| T1.5 | 4: own-key read replaced by a `for…in` loop (1); `trim()` removed (2); non-strings coerced with `String(v ?? "")` (1); value guard replaced by `typeof === "string"` (1) | all killed |
| T2.1 | 13: unknown values sorted with `localeCompare`; unknown values in first-appearance order (looked like a survivor on a wrong `-t` pattern, killed on re-run); unknown columns before the list; rows with an unknown value dropped (exactly-once property test); rows placed twice; `isKnown` always true; `stageClass` ignoring `ctx.statuses`; `stageClass` on the none column; status field ignoring `stages`; field values not copied; `STATUS_VOCAB` made a copy; column dot keeping `sf-st`; dot on the none column | all 13 killed |
| T2.2 | Implementer (7 named rows and two grouped rows): drop the `isKnown` call (2 fail); no skip loop in `neighbour` (4); `groupField` with a fixed list (1 + 1 existing); no DOM refuse in `computeDrop` (2); no `sf-kb-col--refuse` (1); no own-key exception in `refuses()` (2); live check applied to every grouping (10); plus spoken label, card badge stages, plural, "not in the list" marker (1–2 each) and the CSS for the dashed dot and refused cursor (style tests). Reviewer, 8: `outline()` not removing `REFUSE_CLASS` (1); `fieldEntry` live `isKnown` removed (2); `neighbour()` not skipping unknown columns (3); `computeDrop` not calling `refuses()` (2); own-column exemption removed (2); `refuse` branch of `outline()` disabled (1); aria text without "not in the stage list" (1); `cardStatus` spoken text without it (1). Fix `c655549` (no announcement on a refused key move): the new assertion passed on the first run, so no red step and no mutation was possible | all killed; the fix assertion has no mutation |
| T2.3 | 5: static snapshot instead of the live getter (1); subscriber not redrawing (3); `STATUS_VOCAB` restored for `BoardContext.statuses` (4); `scenePaths` returning `[]` (1); `_writeNewChapter`'s `boardModel` given `[]` | 4 killed; the last survived (it groups by chapter, so the stages have no observable effect there) and was left in for consistency; the no-write and "New chapter still works" tests are regression guards with no mutant |
| T3.1 | 11: cell aria uses the raw status (1); cell aria never set (3); aria separator ` · ` → ` ` (2); AnvilView passes hard-coded `FORGE_STAGES` to the Plotgrid, the rail, the swimlane; Plotgrid emits its old `sf-pg-cell-status--<status>` class (5); rail renderer hard-codes the forge list (2); swimlane renderer hard-codes it (1); old `color: var(--sf-pg-col-color…)` CSS added back; badge given `--sf-pg-col-color` | all killed; the swimlane passthrough survived at first (the Anvil test covered only the rail), then killed by an added swimlane case. Follow-up `4a6a89d` (plotgrid badge ellipsis; task inferred): CSS test red before the fix, red again with `display: block` removed |
| T3.2 | 11 (implementer): constant written set in the renderer (4); in the view (3); threshold ignored, `writtenFrom` forced to null (2); forge stages instead of `sceneStages` (2); `orderedTally` with `localeCompare` (1); `orderedTally` in first-appearance order (1); listed stages in tally order (5); `""` kept in the label (3); `_onFileClassesChanged` without the refresh call (1); `refreshNavigator` on any tab (1); `refreshNavigator` doing nothing (3). Reviewer: `getWrittenFrom` replaced by `() => null` (2 fail); `_onFileClassesChanged` made non-exclusive | 11 killed; reviewer's second mutation survived, since no test pins the `else` exclusivity (advisory, not strengthened) |
| T3.3 | 9: isSwimlaneKey guard dropped in the main getter (1); plotline stored instead of deleted (2); warning swallowed (2); `boardGroupBy` back to `void this.saveSettings()` (1); `_syncToggle` not setting the select (7); `_renderTimeline` ignoring `getSwimlaneBy` (4); change handler not reporting the choice (7); in-memory fallback ignoring the scope (1); `hasOwnProperty` guard dropped in the main getter | 8 killed; the `hasOwnProperty` mutation survived: harmless, `isSwimlaneKey` already rejects prototype members, so the guard is belt-and-braces |
| T4.1 | 18 (implementer): `sourceText` giving no-status-values the unreadable text; folder claim read as a tag claim; claimant line dropped; "Also claimed by" line dropped; Open FileClass shown for no-fileclass; row not redrawn after a change; fallback rules revised and last swapped; fallback note never drawn; dropdown valued at the stored stage instead of the threshold; bold drawn as a span; `setWrittenFrom` not refreshing the Navigators; refreshing only the first leaf; save warning swallowed; `setWrittenFrom` not saving; main getter `() => null`; tab's `openFile` opening nothing; scene tag not passed to `sceneStages`; tab ignoring the FileClass cache. Fix `c396049`: rejection handler replaced by `.then(paint, undefined)` (1 fail, plus an unhandled rejection) | all killed. The review had found the rejection path untested (the suite stayed green without it); `c396049` added the test and it went red under the mutation |
| T5.1 | 9: drop the `isKnown` live check (5); hard-code `FORGE_STAGES` in `_stages()` (51); constant written set in the Navigator (1); undo not restoring `status` (1); write on FileClass change (3); Navigator ignoring a FileClass change (3); Anvil ignoring a FileClass change (1); write inside `setWrittenFrom` (1); FileClass stages reversed (44). Reviewer: `&& false` on the live `isKnown` check (5 fail, all in the mid-drag matrix) | all killed; M3 and M7 survived at first (a constant {revised, done, final} gave the same count as the threshold with three stages; for an edit the Anvil also redraws via the metadataCache `changed` listener) and were killed after the tests were changed (undo-flow Navigator uses written-from `writing`, 50%; a delete test) |
| T5.2 | 5 on the new jsdom live-unit tests (task inferred): unknown-role detection off; stages written in reverse; group heading lookup broken; fallback notes dropped from the probe; every badge forced unknown (one failing test each). The live Obsidian cases themselves are not mutation-checked | all killed |
| T5.3 | none (docs only) | none (docs only) |

The phase validation tasks (T1.6, T2.4, T3.4, T4.2) and T5.4 are not test-writing tasks and have no mutation record. Where a report said "killed" without
a count, the table gives none. Reviewer reports that read code without running a mutation are not
counted.

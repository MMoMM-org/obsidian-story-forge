---
title: "Choose which columns, lanes and groups the management views show, and in what order (#147)"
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

Current report: specId `021-visible-columns-lanes`; status `IN_REVIEW`; 6 phases, 29 tasks (23
deliverable tasks plus 6 phase validations), 12 marked `[parallel: true]`; 0 clarifications.

| Phase | Name | Tasks | File |
|---|---|---|---|
| 1 | Layout core | 4 | phase-1.md |
| 2 | Character lanes and view adapters | 4 | phase-2.md |
| 3 | Panel, header menu and drop announcement | 5 | phase-3.md |
| 4 | Renderers for the four views | 7 | phase-4.md |
| 5 | Wiring in the Anvil, main.ts and settings | 5 | phase-5.md |
| 6 | Integration, live run and docs | 4 | phase-6.md |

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

The mockups were corrected 2026-12-29 after the user's decisions (end rows not movable in T1a/P2;
the phone sheet returns focus to the bar button in C10b; F4-12 → F4-11); the plan builds the corrected
mockups and the PRD/SDD, which now agree.

Two signed-off additions the SDD does not spell out, built as signed off: **P5** a `title` tooltip on a
collapsed unknown-stage strip with the full "· not in the list" text (T4.1), and **P6** the header "…"
button shown on column hover and keyboard focus on desktop, always on touch (T4.1, T4.6). P4 (chip before
the fixed columns), P3 (fixed rows checked and disabled with the reason), P7 (no Hide on fixed columns),
P8 (no Rail reset), P9 (sheet max 70 % height, scrolls), P10 (inline confirm), P11 (note above lanes and
groups with a link) and P12 (muted label and count on unchecked rows) are built as recommended.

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

PRD acceptance criteria are cited as `F<n>-<m>`: the m-th AC of Feature n in `requirements.md`, the
numbering of the SDD's responsibility matrix (74 ACs).

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/021-visible-columns-lanes/requirements.md` - Product Requirements (v1.1, approved; F1–F12, 74 ACs)
- `docs/XDD/specs/021-visible-columns-lanes/solution.md` - Solution Design (approved; ADR-1–6, W1–W7)
- `docs/XDD/specs/021-visible-columns-lanes/mockups.html` - Signed-off visual contract C1–C10, T1a/b, P1, P2, P3a/b, L1, S1; open points P1–P12 as recommended
- `docs/XDD/specs/021-visible-columns-lanes/README.md` - Decisions log (binding)
- `docs/XDD/specs/021-visible-columns-lanes/research.md` - Seams with file:line, UX patterns
- `docs/XDD/specs/020-management-view-config/solution.md` - Unknown-stage columns (ADR-2), live drop check (ADR-9)
- `docs/XDD/specs/019-kanban-group-by/solution.md` - GROUPINGS, BoardColumn keys, the order seam
- `docs/XDD/adr/0004-longform-integration.md` - Column order is presentation; `order` writes only through `placeInColumn`
- `docs/live-testing.md` - Live journey conventions (trusted CDP keys, placement assertions, one launch per device)

**Key Design Decisions**:

- **ADR-1**: One pure `applyLayout` after each unchanged model builder; four adapters in `layoutViews.ts`.
  The Board keeps hidden columns in its array (flags), so "+ New act", the chapter prompt and the empty
  check see every column; Timeline, Plotgrid and Plotlines filter their lists.
- **ADR-2**: One record `PluginSettings.viewLayouts` (view → scope → grouping → `{order, hidden,
  collapsed}`), a fail-closed normaliser with a per-(view, grouping) field allow-list (`LAYOUT_FIELDS`;
  `board/status` has no `order`), defaults never stored.
- **ADR-3**: A plugin-owned non-modal panel (sheet on a phone), not `PopoverSuggest`, not `Menu`; only
  the Board header "…" uses `Menu`, with members present in both `obsidian.d.ts` and the mock.
- **ADR-4**: Layout keys are the model's keys; a Board column of role `unknown` is `unknown:<key>`
  (`boardKey()` everywhere); stale `hidden`/`collapsed` entries are kept, stale `order` entries dropped.
- **ADR-5**: The Anvil's Rail and Plotlines section collapse moves into the record (`timeline/rail`,
  `plotlines/groups`); `CollapseStore` stays for the Navigator only.
- **ADR-6**: A collapsed Board column is a card-less strip that keeps `data-sf-col-key` (and
  `data-sf-col-unknown`); `computeDrop` refuses hidden and unknown-role targets from the model; drops
  announce through the new optional `Draggable.describeDrop`, after the write succeeds.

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
npm run build               # catalog + artifacts build, tsc check, esbuild production build
```

Every task is TDD: the tests listed under **Test** are written first and seen failing (RED) before the
code. Every new test is mutation-checked: run the mutation that should break it, report the result in
the task's commit body (`Mutation check:` lines, killed or survived with the reason), restore the
source. Every task ends with the build and the whole suite green (`npm test`, `npm run lint`,
`npm run typecheck`, `npm run typecheck:test`; `typecheck:mock` whenever the mock or a `Menu` caller
changes): a task that changes a signature updates its callers and the tests asserting it. One commit
per task (Conventional Commits, `(#147)` in the subject), on `spec/021-visible-columns-lanes`; push at
least every 10 commits. The Obsidian mock may only gain members that exist in `obsidian.d.ts`.

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: Layout core](phase-1.md)
- [x] [Phase 2: Character lanes and view adapters](phase-2.md)
- [x] [Phase 3: Panel, header menu and drop announcement](phase-3.md)
- [x] [Phase 4: Renderers for the four views](phase-4.md)
- [x] [Phase 5: Wiring in the Anvil, main.ts and settings](phase-5.md)
- [x] [Phase 6: Integration, live run and docs](phase-6.md)

Dependencies: Phase 1 → 2 → 3 → 4 → 5 → 6, linear.

- Phase 1: T1.1 first; T1.2 and T1.3 then run in parallel (`viewLayout.ts` vs `types/index.ts`).
- Phase 2: T2.1 and T2.2 run in parallel (`workspaceModel.ts` vs `layoutViews.ts` + `boardGrouping.ts`);
  T2.3 runs after both (same file as T2.2; needs `SwimlaneLane.count` and the Character key from T2.1).
- Phase 3: T3.1, T3.3 and T3.4 run in parallel; T3.2 runs after T3.1 (imports `placeFixed`).
- Phase 4: T4.1 then T4.2 (both `renderKanban.ts`, so neither is tagged parallel); T4.3, T4.4 and
  T4.5 run after T4.1/T4.2, in parallel with each other (disjoint files); T4.6 (`styles.css`) runs
  after T4.1–T4.5, because it styles their class names.
- Phase 5: T5.1 then T5.2 (both `AnvilView.ts`); T5.3 runs in parallel with T5.1/T5.2; T5.4 runs after
  T5.2 and T5.3 (calls `refreshLayouts()` and wires the row into `SettingsTab`).
- Phase 6: T6.1 and T6.2 in sequence (the live run is prepared after the jsdom integration is green);
  T6.3 in parallel with both.

---

## Plan Verification

Before this plan is ready for implementation, verify:

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ (74 of 74, table below) |
| All SDD components have implementation tasks | ✅ (table below) |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ (checked against `package.json`) |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

### SDD component and file coverage

| SDD component / file (Directory Map) | Task |
|---|---|
| `src/workspace/viewLayout.ts` NEW (types, `LAYOUT_FIELDS`, `canReorder`, `applyLayout`, `isDefaultLayout`) | T1.1 |
| `src/workspace/viewLayout.ts` (mutations, `layoutOf`, `withLayout`, canonical form) | T1.2 |
| `src/types/index.ts` MOD (`viewLayouts`, default, `normalizeViewLayouts`, `normalizeSettings`) | T1.3 |
| `src/workspace/workspaceModel.ts` MOD (Character key, `SWIMLANE_KEYS`, `GroupKind`, neutral label, `SwimlaneLane.count`) | T2.1 |
| `src/workspace/boardGrouping.ts` MOD (`hidden?`, `collapsed?`) | T2.2 |
| `src/workspace/layoutViews.ts` NEW (Board adapter, `boardKey`, `PanelModel`, `columnCaps`, texts, `ANNOUNCE`) | T2.2 |
| `src/workspace/layoutViews.ts` (lane, Plotgrid, group adapters; distinct counts) | T2.3 |
| `src/workspace/placeFixed.ts` NEW, `src/workspace/hiddenNamesList.ts` MOD | T3.1 |
| `src/workspace/layoutPanel.ts` NEW (`openLayoutPanel`, `LayoutPanelHandle`, `renderLayoutNote`, button label) | T3.2 |
| `src/workspace/boardColumnMenu.ts` NEW | T3.3 |
| `src/workspace/interactionHandler.ts` MOD (`describeDrop`) | T3.4 |
| `src/workspace/renderKanban.ts` MOD (columns, strip, chevron, "…", chip, allHidden note) | T4.1 |
| `src/workspace/renderKanban.ts` MOD (`neighbour()` skip, `computeDrop` guards, `describeDrop`, `describeKeyMove`, new-act and chapter prompt over all columns) | T4.2 |
| `src/workspace/renderTimeline.ts` MOD | T4.3 |
| `src/workspace/renderPlotgrid.ts` MOD | T4.4 |
| `src/workspace/renderPlotlines.ts` MOD | T4.5 |
| `styles.css` MOD | T4.6 |
| `src/anvil/AnvilView.ts` MOD (opts, `_layoutAction`, panel lifecycle, Board) | T5.1 |
| `src/anvil/AnvilView.ts` MOD (bars, Lanes button, picker from `SWIMLANE_KEYS`, section collapse, `refreshLayouts`) | T5.2 |
| `src/settings/viewLayoutsRow.ts` NEW | T5.3 |
| `src/main.ts` MOD, `src/settings/SettingsTab.ts` MOD | T5.4 |
| `src/workspace/collapseStore.ts` (unchanged; Navigator keeps it) | T5.2 (asserted unchanged) |
| Tests NEW: `viewLayout`, `viewLayouts.normalize`, `workspaceModel.characterLanes`, `layoutViews`, `placeFixed` (added by this plan), `layoutPanel`, `boardColumnMenu`, `interactionHandler.describeDrop`, `renderKanban.layout`, `makeBoardDraggable.layout`, `renderTimeline.layout`, `renderPlotgrid.layout`, `renderPlotlines.layout`, `styles/layoutStyles`, `AnvilView.layout`, `viewLayoutsRow`, `main.viewLayouts` | T1.1, T1.3, T2.1, T2.2, T3.1, T3.2, T3.3, T3.4, T4.1, T4.2, T4.3, T4.4, T4.5, T4.6, T5.1, T5.3, T5.4 |
| Tests MOD: `pluginSettings`, `workspaceModel.swimlane`, `main.swimlaneBy`, `hiddenNamesList`, `AnvilView.m6`, `AnvilView.swimlanePersist`, `settingsGroups` | T1.3/T2.1, T2.1, T2.1, T3.1, T5.2, T5.2, T5.4 |
| Integration test (added by this plan): `test/integration/viewLayouts.integration.test.ts` | T6.1 |
| Live: `test/live/viewLayouts.test.ts` + helpers `test/live/layout.ts` (SDD's `test/live/layout.ts`, split by the repo's live convention), `test/live-unit/layout.test.ts`, `docs/live-testing.md` | T6.2 |
| Docs: `README.md`, `docs/anvil.md`, `docs/configuration.md`, `docs/gap-analysis.md` (G3), `docs/storyline-analysis.md` | T6.3 |
| `mockups.html` (already signed off; not edited) | n/a |

### Acceptance-criteria trace (PRD AC → tests)

All 74 ACs, each with the tests that pin it (the spec 020 format). Paths are under `test/`. "Test name" is
`describe > it`, shortened; `%s` and `${…}` are the parameterised titles as written. Kind: **unit** (one
module, jsdom or postcss), **integration** (several modules wired: `test/integration/`, `main.*` and the
`AnvilView.*` view-level suites), **live** (real Obsidian, `npm run test:live`, host run only). The task
that owns each test file is in the file table above.

| AC | Behaviour (short) | Test file(s) | Test name (describe > it, short) | Kind |
|---|---|---|---|---|
| F1-1 | One Columns / Lanes / Groups button per view, Group by position | `anvil/AnvilView.layout.test.ts` | the Columns button > is a native button right after Group by, labelled from buttonText; the Lanes button (F1-1, F1-9) > is drawn after the picker in Swimlane mode, and not at all in Rail mode (T1b); the Plotgrid and Plotlines bars > each tab shows its own bar only, by the --hidden class | integration |
| | | `workspace/layoutViews.test.ts` | texts > buttonText per view, with and without a hidden count | unit |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F10-1, F1-1: Enter opens Columns under its button …; F1-1, F1-2: Timeline lanes by Character, the Plotgrid and Plotlines bars with their buttons | live |
| F1-2 | Plotgrid and Plotlines get a bar, hidden on other tabs | `anvil/AnvilView.layout.test.ts` | the Plotgrid and Plotlines bars > each tab shows its own bar only, by the --hidden class | integration |
| | | `styles/layoutStyles.test.ts` | layout button and bars (F1-2, F10-5) > draws ${bar} like the Board bar and hides it with its --hidden class | unit |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F1-1, F1-2: Timeline lanes by Character, the Plotgrid and Plotlines bars … | live |
| F1-3 | Panel lists every item: checkbox, label, count; fixed rows not changeable with reason | `workspace/layoutViews.test.ts` | boardLayout panel > lists rows in display order with label, distinct count and shown state; > fixed rows: shown, no toggle with their reason, no move (F2-2) | unit |
| | | `workspace/layoutPanel.test.ts` | DOM per PanelModel > a row: native checkbox checked when shown, label, count …; > fixed rows are checked and disabled, with the reason line (P3); > draws the footer, Show all and Reset layout (F6-8, F1-3) | unit |
| F1-4 | Toggle redraws at once, no confirm, panel stays open, announced | `anvil/AnvilView.layout.test.ts` | panel actions > a checkbox change saves once, redraws without the column, keeps the panel and focus, announces | integration |
| | | `workspace/layoutPanel.test.ts` | actions > a checkbox change calls toggle(key, shown); focus > update after a toggle keeps focus on that checkbox | unit |
| F1-5 | Show all: present items shown, stale hidden keys kept, order and collapsed kept | `workspace/viewLayout.test.ts` | showAll and resetLayout > showAll clears the hidden keys of present items, keeps stale ones, order and collapsed (F1-5) | unit |
| | | `anvil/AnvilView.layout.test.ts` | panel actions > Show all clears the hidden columns, keeps collapse, announces | integration |
| F1-6 | Reset layout: this view, scope, grouping only | `workspace/viewLayout.test.ts` | showAll and resetLayout > resetLayout returns EMPTY_LAYOUT (F1-6); withLayout > Reset layout of board/status deletes only that entry (W6, F1-6) | unit |
| | | `anvil/AnvilView.layout.test.ts` | panel actions > Reset layout clears this grouping only and announces | integration |
| F1-7 | Reset on a default layout: nothing changes, "Nothing to reset" | `workspace/layoutPanel.test.ts` | DOM per PanelModel > a default layout: Reset layout disabled, 'Nothing to reset' shown and named (F1-7) | unit |
| | | `workspace/layoutViews.test.ts` | boardLayout panel > a model with no items: no rows, isDefault true (F1-7); > isDefault is false once anything is stored, stale entries included | unit |
| F1-8 | Last visible hideable item (tail counts): checkbox and menu Hide disabled, reason | `workspace/viewLayout.test.ts` | setHidden > refuses the last shown hideable item, a tail item counting (same object); > refuses from the layout passed in, not from a stale laid (F1-8) | unit |
| | | `workspace/layoutViews.test.ts` | boardLayout panel > the last shown value column cannot be toggled, with its reason (F1-8); columnCaps > last shown column: Hide disabled with the reason | unit |
| | | `workspace/boardColumnMenu.test.ts` | openColumnMenu items > the last shown column's Hide is disabled with the reason in its title (F1-8) | unit |
| | | `anvil/AnvilView.layout.test.ts` | the last-visible rule > refuses a hide when another writer hid every other column since the render | integration |
| F1-9 | Timeline Rail: no Lanes button; lane choices kept | `anvil/AnvilView.layout.test.ts` | the Lanes button (F1-1, F1-9) > is drawn after the picker in Swimlane mode, and not at all in Rail mode (T1b); > closes its panel when the mode goes to Rail; lane choices are kept > Rail → Swimlane → Rail → Swimlane keeps the key and its lanes, and the mode switch writes nothing | integration |
| F1-10 | Empty scope: panel opens, lists the items still there (Status stages with 0), "Nothing to show" | `workspace/layoutViews.test.ts` | boardLayout panel > an empty scope under Status lists every stage with count 0 (F1-10) | unit |
| | | `workspace/layoutPanel.test.ts` | DOM per PanelModel > no items: 'Nothing to show' and still the footer (F1-10); focus > with no items, open focuses Show all | unit |
| F2-1 | Hide a column in any grouping, empty or unknown; unknown stays hidden while unknown | `workspace/layoutViews.test.ts` | W5 unknown column keys (F2-1) > a stored status:outline hide does not hide the unknown status:outline column; > hiding the unknown column uses the unknown: key; > the list column of the same name is not hidden by the unknown: key | unit |
| | | `workspace/renderKanban.layout.test.ts` | hidden columns > omits a hidden column from the DOM; > keeps data-sf-col-unknown on a drawn unknown-stage column | unit |
| F2-2 | "No …" and "+ New …" fixed with reason, cannot be unchecked | `workspace/layoutViews.test.ts` | boardLayout panel > fixed rows: shown, no toggle with their reason, no move (F2-2) | unit |
| | | `workspace/layoutPanel.test.ts` | DOM per PanelModel > fixed rows are checked and disabled, with the reason line (P3); '+ New' keeps its label | unit |
| F2-3 | Hidden column: no drop target, skipped by ←/→, no focus stop; drop outside writes nothing | `workspace/makeBoardDraggable.layout.test.ts` | drops under a layout (W2) > a drop on the gap of a hidden column (pointer over the board) writes nothing; > a hidden model column is refused even when a stale DOM element carries its key; card writes under a layout > with any middle column hidden, no key move or drop ever targets it | unit |
| | | `workspace/renderKanban.layout.test.ts` | hidden columns > omits a hidden column from the DOM | unit |
| | | `integration/viewLayouts.integration.test.ts` | drops across every column pair under a layout > grouped by ${m.name} > %s → %s: never writes into a hidden column …; with the layout changed between arm and drop (Status) > %s → %s hidden while held: nothing is written | integration |
| F2-4 | "+ New act" numbers after the highest act, hidden or not | `workspace/makeBoardDraggable.layout.test.ts` | hidden columns stay in the strategy's array (F2-4) > '+ New act' with Act 3 hidden numbers after the highest act in scope; > the hovered '+ New act' hint names act 4 with Act 3 hidden | unit |
| F2-5 | Every scene in hidden columns: columns and chip drawn, no "No scenes in scope" | `workspace/renderKanban.layout.test.ts` | hidden columns > draws the visible and fixed columns and the chip when every scene sits in hidden columns (F2-5) | unit |
| F3-1 | Timeline: hide five of eight lanes, "Lanes · 5 hidden" | `workspace/layoutViews.test.ts` | laneLayout > eight POV lanes, five hidden: three lanes drawn, 'Lanes · 5 hidden' (F3-1) | unit |
| | | `workspace/renderTimeline.layout.test.ts` | renderTimeline swimlane with a view layout > draws three of eight lanes and sizes --sf-sw-cols from the shown lanes (F3-1) | unit |
| F3-2 | Neutral and unresolved lanes, columns, groups listed and hideable | `workspace/layoutViews.test.ts` | laneLayout > lists neutral and unresolved lanes; neutral is a tail item, last, hideable (F3-2, F6-6); plotgridLayout > keys an unresolved column unresolved:<name>, flagged, hideable, counted in hiddenCount; groupLayout > removes hidden groups, keeps unassigned as a tail item, last (F3-7, F6-6) | unit |
| F3-3 | A scene whose only lane is hidden is shown in no lane | `workspace/renderTimeline.layout.test.ts` | renderTimeline swimlane with a view layout > draws a scene whose only lane is hidden in no lane, and keeps its row (F3-3) | unit |
| F3-4 | Plotgrid: hide nine of twelve, rows kept, hidden cells not drawn | `workspace/renderPlotgrid.layout.test.ts` | renderPlotgrid — layout > draws three of twelve columns, every scene row, and no cell of a hidden plotline (F3-4) | unit |
| F3-5 | Plotgrid row with every plotline hidden kept with empty cells | `workspace/renderPlotgrid.layout.test.ts` | renderPlotgrid — layout > keeps a row whose plotlines are all hidden, with empty cells (F3-5) | unit |
| F3-6 | Unresolved Plotgrid column flagged, hideable, counted | `workspace/layoutViews.test.ts` | plotgridLayout > filters and orders columns, keeps every row (F3-6); > keys an unresolved column unresolved:<name>, flagged, hideable, counted in hiddenCount | unit |
| | | `workspace/renderPlotgrid.layout.test.ts` | renderPlotgrid — layout > draws a shown unresolved column flagged (F3-6); > hides an unresolved column by its unresolved: key | unit |
| F3-7 | Plotlines: hidden group not listed; scenes stay under other plotlines | `workspace/layoutViews.test.ts` | groupLayout > removes hidden groups, keeps unassigned as a tail item, last (F3-7, F6-6) | unit |
| | | `workspace/renderPlotlines.layout.test.ts` | hidden groups (F3-7) > a hidden group is not drawn; its scenes stay under their other groups | unit |
| F4-1 | Restart keeps hidden, order, collapsed for the scope | `main.viewLayouts.test.ts` | the layouts wiring > a reload restores every view and grouping, Rail and Plotlines collapse included (F4-1, F7-7) | integration |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F4-1 journey] hide two stages, collapse done, Act: reorder and hide Act 4; after a reload both groupings are as left, another book is natural | integration |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F4-1: after a restart on the same vault copy and its data.json, every layout is back | live |
| F4-2 | Another scope shows everything in natural order | `workspace/viewLayout.test.ts` | withLayout > leaves other scopes and views untouched (F4-2, F4-3, F4-4) | unit |
| | | `anvil/AnvilView.layout.test.ts` | scope and grouping > another scope shows the natural Board; switching back restores the first | integration |
| F4-3 | Kept per Board grouping and per swimlane key | `workspace/viewLayout.test.ts` | layoutOf > keeps the same key under two groupings or views apart (F4-9, F8-5); withLayout > leaves other scopes and views untouched (F4-2, F4-3, F4-4) | unit |
| | | `anvil/AnvilView.layout.test.ts` | scope and grouping > Status → Act → Status keeps each grouping's layout; lane choices are kept (F4-3, F8-5) > each swimlane key has its own layout | integration |
| F4-4 | Timeline plotline lanes, Plotgrid, Plotlines keep separate choices | `workspace/viewLayout.test.ts` | withLayout > leaves other scopes and views untouched (F4-2, F4-3, F4-4) | unit |
| | | `anvil/AnvilView.layout.test.ts` | the Plotgrid and Plotlines bars > hiding a plotline in the Timeline leaves the Plotgrid and Plotlines unchanged (F4-4) | integration |
| F4-5 | A default layout leaves no trace | `workspace/viewLayout.test.ts` | withLayout > prunes empty grouping, scope and view maps (F4-5); > stores an order equal to natural as absent | unit |
| | | `main.viewLayouts.test.ts` | the layouts wiring > a layout back to its default leaves no key in data.json (F4-5) | integration |
| F4-6 | Stale entry ignored without error; returns hidden | `workspace/viewLayout.test.ts` | applyLayout (rules) > matches nothing with stale or repeated order keys (F4-6); > hides nothing for a stale hidden key and never throws (F4-6) | unit |
| | | `workspace/layoutViews.test.ts` | W1 hidden counts, button and chip > does not count a stale hidden key | unit |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F4-6 W5] after a rename in fc-scene.md the old hidden entry is ignored and the unknown column shows; renaming back hides it again | integration |
| F4-7 | Unseen item after ordered items, natural order, before fixed | `workspace/viewLayout.test.ts` | applyLayout (SDD examples) > puts ordered items first, unseen ones after in natural order, fixed ones last; applyLayout (property) > puts ordered movable items first in layout order, unmentioned ones after in model order | unit |
| F4-8 | Old, newer, damaged data: readable parts load, no error | `settings/viewLayouts.normalize.test.ts` | old and newer data (F4-8) > loads old data without the key as {}; > loads the readable parts of newer data with unknown views, groupings and fields; properties > never throws on arbitrary JSON and always yields the canonical form (500 seeds) | unit |
| F4-9 | Items identified within their grouping; a renamed note is a new item | `workspace/viewLayout.test.ts` | layoutOf > keeps the same key under two groupings or views apart (F4-9, F8-5) | unit |
| | | `workspace/layoutViews.test.ts` | rename case across the plotline views and Character lanes (F4-9) > lanes …; > Plotgrid …; > Plotlines …; > Character lanes: character:Ada stored, the note renamed to Ada Lind | unit |
| F4-10 | Failed save: change stays, one notice, no note changes | `main.viewLayouts.test.ts` | a rejected layout save (F4-10) > warns, shows one Notice per run of failures, and keeps the in-memory layout; > a good save ends the run: the next failure shows a Notice again | integration |
| F4-11 | Rail and Plotlines section collapse persists per scope, not a hidden item | `anvil/AnvilView.layout.test.ts` | section collapse in the record > a Rail section toggle writes collapsed of timeline/rail for the scope, and survives a reopen; > a Rail collapse is not a hidden lane; > a Plotlines section toggle writes collapsed of plotlines/groups, survives a reopen, never counts as hidden; > collapse is per scope | integration |
| | | `workspace/layoutViews.test.ts` | groupLayout > a collapsed group is still listed and drawn, and counts in no hidden total (F4-11) | unit |
| | | `workspace/renderPlotlines.layout.test.ts` | collapse from the layout (F4-11, ADR-5) > draws a group collapsed from isCollapsed …; > a collapsed group is neither hidden nor counted by the note | unit |
| F5-1 | "· N hidden" as text and accessible name; none when nothing hidden | `workspace/layoutViews.test.ts` | texts > buttonText per view, with and without a hidden count | unit |
| | | `workspace/layoutPanel.test.ts` | labelLayoutButton > sets text and aria-label from buttonText, and aria-expanded | unit |
| | | `anvil/AnvilView.layout.test.ts` | the Columns button > counts hidden columns in its text and accessible name (C3) | integration |
| F5-2 | Board chip "N hidden columns, M scenes" (distinct), opens panel, absent at 0 scenes | `workspace/layoutViews.test.ts` | W1 hidden counts, button and chip (F5-1, F5-2) > counts scenes by distinct path, never appearances; texts > chipText singular, plural, and null with no scene | unit |
| | | `workspace/renderKanban.layout.test.ts` | chip > is a native button with chipText and Show…, calling openPanel; > is absent when the hidden columns hold no scene (F5-2); > is absent when nothing is hidden (C1) | unit |
| | | `anvil/AnvilView.layout.test.ts` | Board entry points > the chip counts the hidden scenes and opens the panel | integration |
| F5-3 | Timeline and Plotlines note: distinct scenes shown nowhere, no rerouting | `workspace/layoutViews.test.ts` | groupLayout > counts scenes whose groups are all hidden, distinct (F5-3); laneLayout > the Heist case: [[Heist]] + [[Heist\|H]] count once in the row and in the note | unit |
| | | `workspace/renderTimeline.layout.test.ts` | renderTimeline swimlane with a view layout > draws the note above the lanes; its link opens the panel (F5-3, P11); > draws no note when hidden lanes leave every scene in a shown lane | unit |
| | | `workspace/renderPlotlines.layout.test.ts` | the note (F5-3) > counts the distinct scenes whose groups are all hidden; > is absent when every scene of the hidden group sits under a shown group | unit |
| F5-4 | Plotgrid indicator counts hidden columns only | `workspace/layoutViews.test.ts` | plotgridLayout > does not compute hiddenScenes (rows are unaffected, F5-4) | unit |
| | | `anvil/AnvilView.layout.test.ts` | the Plotgrid and Plotlines bars > the Plotgrid's Columns button counts hidden columns only; its rows stay | integration |
| F5-5 | An outside edit into a hidden column updates counts without restart | `anvil/AnvilView.layout.test.ts` | an outside edit > moving a scene into a hidden column updates button and chip on the next redraw | integration |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F5-5] an outside edit that moves a scene into a hidden column updates the chip, the button and the panel count | integration |
| F6-1 | Move up/down redraws; focus stays on the moved item's button | `workspace/layoutPanel.test.ts` | actions > Up and Down call move(key, -1 / 1); focus > update keeps the panel open and focus on the same control of the same item (moved) | unit |
| | | `anvil/AnvilView.layout.test.ts` | panel actions > a move button reorders, announces the new position and keeps focus (Act grouping, C6) | integration |
| F6-2 | Alt+↑/↓ moves like the buttons, announced | `workspace/layoutPanel.test.ts` | actions > Alt+ArrowUp / Alt+ArrowDown on any row control move it, and stop there; > Alt+arrows do nothing past an end, on a fixed row, or without Alt | unit |
| | | `anvil/AnvilView.layout.test.ts` | panel actions > Alt+ArrowUp on a row moves like the button and keeps focus (F6-2) | integration |
| F6-3 | First Up and last movable Down disabled | `workspace/layoutViews.test.ts` | boardLayout panel > W4 Act: movable rows have positions; first Up and last movable Down are off (F6-3, F6-4) | unit |
| | | `workspace/layoutPanel.test.ts` | names and disabled states (F10-2, F6-3) > end Up/Down are aria-disabled, still focusable, and do nothing | unit |
| F6-4 | Board Act/Chapter/POV/Location reorder; "+ New …" and "No …" last | `workspace/layoutViews.test.ts` | boardLayout columns > orders Act columns by the layout, new before none last (W4); boardLayout panel > W4 Act: a move up gives the new order, new and none stay last | unit |
| | | `workspace/viewLayout.test.ts` | canReorder > is false for board/status and true for every other board grouping | unit |
| F6-5 | Status: no move buttons, FileClass note, FileClass order kept | `workspace/layoutViews.test.ts` | boardLayout panel > W4 Status: no position, no moves, the FileClass note (F6-5); boardLayout columns > ignores a stored order under Status | unit |
| | | `workspace/viewLayout.test.ts` | applyLayout (SDD examples) > ignores a stored order for a grouping that is not reorderable (Status); moveItem > refuses when the subject is not reorderable (Status) | unit |
| | | `settings/viewLayouts.normalize.test.ts` | shape rules > strips a hand-edited board/status order (F6-5) | unit |
| | | `workspace/boardColumnMenu.test.ts` | openColumnMenu items > Status value column: Hide, Collapse; no Move items (C5a) | unit |
| F6-6 | Timeline, Plotgrid, Plotlines reorder; neutral / Unassigned last | `workspace/viewLayout.test.ts` | applyLayout (rules) > keeps tail items after the movable ones in model order, never reordered, but hideable (F6-6) | unit |
| | | `workspace/layoutViews.test.ts` | laneLayout > lists neutral and unresolved lanes; neutral is a tail item, last, hideable (F3-2, F6-6); plotgridLayout > names the panel 'Plotgrid columns', reorderable, no collapse; groupLayout > removes hidden groups, keeps unassigned as a tail item, last (F3-7, F6-6) | unit |
| | | `workspace/renderPlotlines.layout.test.ts` | hidden groups (F3-7) > draws "Unassigned" last, after a reordered list (P2) | unit |
| F6-7 | Reordered Board never changes a scene's `order` | `workspace/makeBoardDraggable.layout.test.ts` | card writes under a layout (F6-7, F9-2) > a drop on reordered Act columns gives the same entries as on natural order; > no layout control writes a note or renumbers | unit |
| | | `integration/viewLayouts.integration.test.ts` | drops across every column pair under a layout > grouped by ${m.name} > %s → %s: … otherwise writes what the natural board writes | integration |
| F6-8 | "Display only. Your notes are not changed." | `workspace/layoutPanel.test.ts` | DOM per PanelModel > draws the footer, Show all and Reset layout (F6-8, F1-3) | unit |
| F7-1 | Chevron collapses to a strip: dot, vertical label, count; expanded state exposed | `workspace/renderKanban.layout.test.ts` | collapsed strip > is one native button with dot, label, count and aria-expanded false; header controls > the chevron is a native button, aria-expanded true, and calls toggleCollapsed | unit |
| | | `styles/layoutStyles.test.ts` | collapsed strip > is a 40 px strip, 44 px on the mobile app; > writes the label vertically, label and count in the muted text colour (L1) | unit |
| F7-2 | Activating the strip expands it | `workspace/renderKanban.layout.test.ts` | collapsed strip > calls toggleCollapsed with the column's layout key when activated | unit |
| | | `anvil/AnvilView.layout.test.ts` | Board entry points > the header chevron collapses a column into a strip, and the strip expands it | integration |
| F7-3 | Drop on a strip writes to that column; "Dropped in …, collapsed" after the write | `workspace/makeBoardDraggable.layout.test.ts` | drops under a layout (W2) > a drop on a collapsed known strip writes [done, 10], renumbers no sibling and announces it; > describeDrop names a collapsed target and returns null for a visible or the own column | unit |
| | | `workspace/interactionHandler.describeDrop.test.ts` | Draggable.describeDrop > reads the text before the write and speaks it only once the write resolves; > announces nothing when the write fails | unit |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F7-3: Done collapses; a drag onto the strip writes status and order, is announced, and one undo restores (real drag: host run) | live |
| F7-4 | Drag over a strip highlights it | `workspace/makeBoardDraggable.layout.test.ts` | drag over a strip (F7-4) > a collapsed known strip takes the over class; > a collapsed unknown strip takes the refuse class | unit |
| | | `styles/layoutStyles.test.ts` | collapsed strip > outlines a strip under an armed drag with the column accent (C4a, F7-4) | unit |
| F7-5 | ←/→ may land on a collapsed column; its cards are not Tab stops | `workspace/makeBoardDraggable.layout.test.ts` | ←/→ under a layout (W3) > lands on a collapsed column and announces it collapsed (C9) | unit |
| | | `workspace/renderKanban.layout.test.ts` | collapsed strip > draws no cards and no Tab stops inside the strip | unit |
| F7-6 | "No …" may collapse and still takes the clearing drop; "+ New …" cannot collapse | `workspace/layoutViews.test.ts` | boardLayout columns > collapses none but never new (F7-6) | unit |
| | | `workspace/makeBoardDraggable.layout.test.ts` | drops under a layout (W2) > a drop onto a collapsed 'No status' still clears the field (F7-6) | unit |
| | | `workspace/renderKanban.layout.test.ts` | header controls > '+ New act' has no chevron and no menu; 'No act' has both; collapsed strip > a collapsed 'No status' strip keeps its key | unit |
| F7-7 | Collapsed columns persist per scope and grouping | `main.viewLayouts.test.ts` | the layouts wiring > a reload restores every view and grouping, Rail and Plotlines collapse included (F4-1, F7-7) | integration |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F4-1 journey] … collapse done … after a reload both groupings are as left, another book is natural | integration |
| F7-8 | Hidden and collapsed returns collapsed | `workspace/viewLayout.test.ts` | applyLayout (rules) > marks an item both hidden and collapsed, so it returns collapsed (F7-8) | unit |
| F7-9 | Board collapse does not touch Rail or Plotlines collapse | `workspace/viewLayout.test.ts` | withLayout > keeps board/act and timeline/rail collapse of act:2 as separate entries (F7-9) | unit |
| | | `anvil/AnvilView.layout.test.ts` | section collapse in the record > Board act:2 and Rail act:2 collapse independently (F7-9) | integration |
| F8-1 | Swimlane picker lists POV, Location, Plotline, Character | `anvil/AnvilView.layout.test.ts` | the swimlane picker (F8-1) > lists POV, Location, Plotline and Character, in SWIMLANE_KEYS order; > choosing Character stores it for the scope and draws Character lanes | integration |
| | | `anvil/AnvilView.m6.test.ts`, `anvil/AnvilView.swimlanePersist.test.ts` | Timeline toolbar > has a group-by &lt;select&gt; dropdown with POV / Location / Plotline / Character options; the Timeline swimlane key per scope > Character is stored per scope like the other keys … | integration |
| | | `settings/pluginSettings.test.ts` | lists the four swimlane keys, Character last (spec 021 F8-1) | unit |
| F8-2 | A scene in each listed character's lane, once per distinct character | `workspace/workspaceModel.characterLanes.test.ts` | swimlaneModel — character (W7) > puts a scene listing [[Ada]] and [[Ada\|A]] in the Ada lane once (F8-2); > fans a scene with 12 characters into 12 lanes | unit |
| F8-3 | No characters → "No characters" lane; unresolved link → flagged lane | `workspace/workspaceModel.characterLanes.test.ts` | swimlaneModel — character (W7) > collects a scene without characters in No characters, and an unresolved one in its flagged lane (F8-3) | unit |
| F8-4 | The POV is not added | `workspace/workspaceModel.characterLanes.test.ts` | swimlaneModel — character (W7) > never adds the POV to the character lanes (F8-4) | unit |
| F8-5 | Character lanes hide and reorder separately | `workspace/layoutViews.test.ts` | laneLayout > Character lanes use their own grouping key and are reorderable (F8-5) | unit |
| | | `workspace/viewLayout.test.ts` | layoutOf > keeps the same key under two groupings or views apart (F4-9, F8-5) | unit |
| | | `anvil/AnvilView.layout.test.ts` | lane choices are kept (F4-3, F8-5) > each swimlane key has its own layout | integration |
| F9-1 | No layout action writes a note, `order`, `longform.scenes`, FileClass or journal | `main.viewLayouts.test.ts` | layout actions are display only (F9-1) > hide, show, move, collapse, expand, Show all, Reset layout and Reset all write no note and leave undo alone | integration |
| | | `anvil/AnvilView.layout.test.ts` | panel actions > writes no note and leaves the undo journal alone (F9-1); section collapse in the record > writes no note (F9-1) | integration |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F9-1 F12-3] every layout action in all four views, Reset all included, writes no note and no journal entry; data.json changes only in viewLayouts … | integration |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > every case: the F9-1 vault diff after each step (only data.json written) | live |
| F9-2 | Drag and ←/→ write exactly as before, only into visible or collapsed columns | `workspace/makeBoardDraggable.layout.test.ts` | drops under a layout (W2) > a drop on a visible column writes [status, order] as before, with no drop announcement; card writes under a layout (F6-7, F9-2) > with any middle column hidden, no key move or drop ever targets it | unit |
| | | `integration/viewLayouts.integration.test.ts` | drops across every column pair under a layout > grouped by ${m.name} > %s → %s: never writes into a hidden column; otherwise writes what the natural board writes; > %s → %s collapsed while held: writes what an append to the natural column writes | integration |
| F10-1 | Panel Tab order, Esc closes and focuses the button | `workspace/layoutPanel.test.ts` | keys and closing > Tab order: rows (checkbox, Up, Down), then Show all, Reset layout; not trapped; > Esc closes, calls onClosed, focuses the bar button and stops propagation; placement and sheet > Esc on the sheet returns focus to the bar button (F10-1) | unit |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F10-1, F1-1: Enter opens Columns under its button, Tab and Space hide outline, Esc returns to the button (C2a, C3) | live |
| F10-2 | Row announces item, count, shown state; disabled control gives reason | `workspace/layoutPanel.test.ts` | names and disabled states (F10-2, F6-3) > names a checkbox by label, count and state; > gives the disabled reason as aria-describedby text; > the last visible checkbox is a real disabled input with its reason (C7a) | unit |
| F10-3 | Collapsed column is one button; its cards not in the accessibility tree | `workspace/renderKanban.layout.test.ts` | collapsed strip > is one native button with dot, label, count and aria-expanded false; > draws no cards and no Tab stops inside the strip | unit |
| F10-4 | Mobile sheet, 44 px targets, chevron always visible | `styles/layoutStyles.test.ts` | layout panel and phone sheet > makes rows, Up/Down and the panel buttons at least 44 px on the mobile app; > pins the sheet to the bottom …; column header tools > never hides the chevron, in any context; > gives each tool a 44 px hit area on the mobile app | unit |
| | | `workspace/layoutPanel.test.ts` | placement and sheet > is-mobile: a sheet with a scrim, not measured; > a scrim tap closes the sheet without moving focus (P9) | unit |
| | | `live/viewLayouts.test.ts` | view layouts (phone emulation) > F10-4, F10-5: the bar wraps, the tools show without hover, the panel is a bottom sheet with 44 px controls | live |
| F10-5 | The bar wraps on a phone | `styles/layoutStyles.test.ts` | layout button and bars (F1-2, F10-5) > wraps ${bar} on the mobile app | unit |
| | | `anvil/AnvilView.layout.test.ts` | the Plotgrid and Plotlines bars > bars wrap at phone width (F10-5) | integration |
| | | `live/viewLayouts.test.ts` | view layouts (phone emulation) > F10-4, F10-5: the bar wraps … | live |
| F10-6 | Contrast in both themes, no meaning by colour alone | `styles/layoutStyles.test.ts` | hidden chip and layout note (F5, F10-6) > takes every colour from a theme variable, never a hex or rgb/hsl literal; > draws the note in the muted text colour; layout panel and phone sheet > mutes the label and count of a hidden row, without a strikethrough (P12) | unit |
| | | `live/viewLayouts.test.ts` | screenshots, contrast compared by eye (host run; manual check in `docs/live-testing.md`) | live |
| F10-7 | Reduced motion: no collapse animation | `styles/layoutStyles.test.ts` | reduced motion (F10-7) > turns off every collapse and reveal transition under prefers-reduced-motion; > puts each reduced-motion override after the rule it overrides | unit |
| F11-1 | Header "…": Hide, Collapse, Move left/right; absent where not allowed | `workspace/boardColumnMenu.test.ts` | openColumnMenu items > Status value column: Hide, Collapse; no Move items (C5a); > Act column: Hide, Collapse, Move left, Move right (C5b); > fixed 'No status': Collapse only, no Hide (C5c, P7); > a column that cannot collapse gets no Collapse item | unit |
| | | `workspace/layoutViews.test.ts` | columnCaps > Status column: Hide and Collapse, no Move; > fixed column: no Hide (no reason), no Move …; > Act: Move left/right skip hidden neighbours and stop at the shown ends | unit |
| | | `workspace/renderKanban.layout.test.ts` | header controls > the '…' button opens the column menu with caps(key) and wires its actions | unit |
| | | `anvil/AnvilView.layout.test.ts` | Board entry points > the header menu's Hide hides the column; > the header menu's Move right skips a hidden neighbour | integration |
| F11-2 | "…" always visible on touch | `styles/layoutStyles.test.ts` | column header tools (F11-2, P6) > always shows the … button on touch | unit |
| | | `workspace/renderKanban.layout.test.ts` | header controls > both buttons carry the tool class the touch rule keeps visible (F11-2) | unit |
| F12-1 | Reset all + confirm clears every layout, keeps group-by and swimlane | `settings/viewLayoutsRow.test.ts` | renderResetLayoutsRow (S1) > Reset… replaces the row content inline with the confirm step (P10), calling nothing yet; > Reset all calls resetViewLayouts once and returns to the first state when it settles (F12-1) | unit |
| | | `main.viewLayouts.test.ts` | resetViewLayouts (F12) > empties the record, saves, refreshes every open Anvil, keeps the grouping choices | integration |
| | | `live/viewLayouts.test.ts` | view layouts (desktop) > F12: Settings › View layouts › Reset all empties every layout and keeps Group by and the swimlane key (S1) | live |
| F12-2 | Cancel changes nothing | `settings/viewLayoutsRow.test.ts` | renderResetLayoutsRow (S1) > Cancel returns to the first state and calls nothing (F12-2) | unit |
| F12-3 | After reset every view natural; no note written | `main.viewLayouts.test.ts` | resetViewLayouts (F12) > empties the record, saves, refreshes every open Anvil …; layout actions are display only (F9-1) > … Reset all write no note and leave undo alone | integration |
| | | `anvil/AnvilView.layout.test.ts` | lane choices are kept > Reset all (refreshLayouts on an emptied record) keeps the swimlane key and the Board grouping | integration |
| | | `integration/viewLayouts.integration.test.ts` | through the plugin (main.ts) > [F9-1 F12-3] every layout action in all four views, Reset all included, writes no note … (asserts every view's DOM equals its natural DOM after Reset all) | integration |

Every AC has at least one test. F10-6 (contrast) is asserted by the CSS rules (theme variables, muted text) and
compared by eye in the live screenshots; it has no automated contrast measurement. F7-3's real pointer drag
is proven only by the live run on the host; the unit tests drive the strategy and the handler directly.

## Mutation checks

Each task names the mutations its new tests must kill (in its **Validate** step). The implementer runs
each one on its own, reports it in the commit body, and restores the source; a survivor is either
killed by a strengthened test or recorded here with the reason. The SDD's named mutations
(Quality Requirements, W2) are bound to tasks as follows. Outcomes are taken from the commit
bodies ("M1", "N3" … are the commit's own mutation ids; "killed" without a count where the body gives none).

| Task | Required mutations | Outcome |
|---|---|---|
| T1.1 | `applyLayout` honours `order` when `reorderable` is false; unmentioned items appended in layout order instead of model order; a fixed item can be hidden; `allHidden` true when one hideable is shown; `lastShownKey` set at two shown; `collapsible` ignored | order honoured when not reorderable → red: killed (M1); unmentioned appended out of model order → red: killed (M2 reverse model order, M3 sorted by key); fixed item hidden → red: killed (M4); `allHidden` true at one shown → red: killed (M5); `lastShownKey` at two shown → red: killed (M6); `collapsible` ignored → red: killed (M7); +17 more, all killed (`viewLayout.test.ts`) — 90808f6 |
| T1.2 | stored keys compared by label instead of key (rename case: the old hide would hit the renamed item); `setHidden` no longer refuses the last shown item (test from a fresh layout, not a prior render); `moveItem` accepts Status (`reorderable` check removed); `showAll` clears stale keys; `withLayout` keeps an all-empty entry (no prune); `order` equal to natural stored instead of `[]`; `skipHidden` ignored | rename case (keys matched by prefix, not by label) → red: killed (N1); `setHidden` no last-shown refusal → red: killed (N2; N3 counted from laid, killed); `moveItem` accepts Status → red: killed (N8); `showAll` clears stale keys → red: killed (N19); `withLayout` keeps an all-empty entry → red: killed (N24); order equal to natural stored → red: killed (N9, N27); `skipHidden` ignored → red: killed (N10); +21 more, all killed — 6f69d24; `layoutOf` aliasing, `neighbourIndex` hidden filter → red: killed (P1–P3) — f42345a |
| T1.3 | own-key read replaced by `for…in`; `board/status` allow-list lets `order` through; de-duplication removed; scope map built by assignment instead of `Object.fromEntries` (`__proto__` case); non-string entries kept | own-key read → `for…in`/`in` → red: 1–3 tests each (M1a–M1e); `board/status` lets `order` through → red: 2 (M2); de-duplication removed → red: 3 (M3); scope map by assignment (`__proto__`) → red: 2 (M4); non-string entries kept → red: 4 (M5); +13 more, all killed — 4f0177a |
| T2.1 | Character keys not de-duplicated (`[[Ada]]` + `[[Ada|A]]` twice); POV added to the character lanes; `SwimlaneLane.count` = `scenes.length` instead of distinct paths | Character keys not de-duplicated → red: 3 (M1); POV added → red: 4 (M2); `count` = `scenes.length` → red: 1 (M3); +15 more, all killed — 54c2dd9 |
| T2.2 | `boardKey` without the `unknown:` prefix (W5); hidden-scene count over appearances instead of distinct paths; `chipText` non-null at 0 scenes; `canToggle` not derived from `setHidden`; tail row given move buttons | `boardKey` without `unknown:` → red: killed (Q1); hidden-scene count over appearances → red: killed (Q2); `chipText` non-null at 0 → red: killed (Q4); `canToggle` not from `setHidden` → red: killed (Q5, Q6); tail row given move buttons → not reported (nearest: Q7 fixed rows, Q8 Status rows given a position, killed); +31 more, all killed — 7d67a17; columnCaps follow-up R1–R9 all killed — a18c629 |
| T2.3 | the renamed plotline or character key inherits the old key's hide or order (keys matched by position or prefix); `[[Heist]]` + `[[Heist|H]]` counted twice in the lane count and the note; a scene still shown in another lane counted; Plotgrid `hiddenScenes` computed; a collapsed Plotlines section counted as hidden | renamed key inherits hide/order (prefix or position match) → red: killed (U1 lanes, U2 groups, U3 Plotgrid); Heist twice in lane count → red: killed (U5); scene still shown elsewhere counted → red: killed (U7); Plotgrid `hiddenScenes` computed → red: killed (U9); collapsed Plotlines section counted as hidden → survived, killed after a stronger test (U10); U8 survived, unreachable guard deleted; +16 more, all killed — 8211565 |
| T3.1 | break the containing-block origin correction in `placeFixed` (place relative to the viewport instead of the leaf): the new `placeFixed` test and the existing `hiddenNamesList` placement tests must fail | containing-block origin correction dropped → red: the new `placeFixed` test and 3 `hiddenNamesList` containing-block tests — 4876b7f |
| T3.2 | `update` does not restore focus; Esc without `stopPropagation`; Alt+↑ not handled; aria-disabled end button made `disabled` (focus lost); "Nothing to reset" not shown on a default layout | `update` does not restore focus → red: 7 (M1); Esc without `stopPropagation` → red: 1 (M2); Alt+arrow not handled → red: 1 (M3); end button made `disabled` → red: 3 (M4); "Nothing to reset" not shown → red: 1 (M5); +33 more, all killed — 0a1a192; "+ New" count N1–N6 → red: 1–3 each — dd9146e |
| T3.3 | Hide offered on a fixed column; Move offered on Status; disabled Hide without the reason in its title | Hide offered on a fixed column → red: killed (V1); Move offered on Status → red: killed (V2); disabled Hide without reason in title → red: killed (V3); +13 more, all killed — d1171e0; V3–V6, V13 rechecked, killed — ff8a4f6 |
| T3.4 | announcement spoken before the write; spoken on a failed write; spoken when `describeDrop` returns null | spoken before the write → red: 3 (M1); spoken on a failed write → red: 1 (M2); spoken when `describeDrop` returns null → red: 4 (M3); +6 more, all killed — b273756; empty text kept (`?? null`) → red: 1 each (N1, N2) — b352087 |
| T4.1 | chip drawn at 0 hidden scenes; chip after the fixed columns (P4); strip without `data-sf-col-key`; strip renders its cards; hidden column drawn with `display: none` instead of omitted; empty-state check over drawn columns only (F2-5) | chip at 0 hidden scenes → red: 2 (M1); chip after the fixed columns → red: 3 (M2); strip without `data-sf-col-key` → red: 5 (M3); strip renders its cards → red: 1 (M4); hidden column `display: none` → red: 4 (M5); empty-state over drawn columns only → red: 1 (M6); +19 more, all killed — c6c9960 |
| T4.2 | `neighbour()` without the `hidden` skip; "+ New act" from the visible columns; **"a card dropped on a collapsed unknown-stage strip writes nothing"**: (a) strip drawn without `data-sf-col-unknown` *and* the model-side `role === "unknown"` refusal removed, (b) only the model-side refusal removed while the strip is drawn without the attribute — each run on its own; model-side `target.hidden` refusal removed; `describeKeyMove` without ", collapsed" | `neighbour()` without hidden skip → red: 3 (N1); "+ New act" from visible columns → red: 2 (N2); named test, (a) no attribute and no model refusal → red: 2 incl. the named test (N3a); (b) model refusal only removed → red: 1, the named test (N3b); model-side `target.hidden` refusal removed → red: 3 (N4); `describeKeyMove` without ", collapsed" → red: 2 (N5); +10 more, all killed — aa09db1; `outline()`/`columnOf` O1–O2 killed — daab408 |
| T4.3 | `--sf-sw-cols` from the unfiltered lane count; the "No scenes to place." test on the filtered grid hides rows; note shown at 0 | `--sf-sw-cols` from the unfiltered count → red: killed (M1); empty test on the filtered lanes only → red: killed (M2, M3); note at 0 → red: killed (M4); +6 more, all killed (`renderTimeline.layout.test.ts`) — 7dc9b83; shared separator → red: 5 — df7698e |
| T4.4 | a row with every plotline hidden dropped; hidden cells drawn | row with every plotline hidden dropped → red: 3 (M1); hidden cells drawn → red: 4 (M2); +6 more, all killed — da2cac1; allHidden note before the empty-scope check → red: 1 — 3210b8b |
| T4.5 | `isCollapsed` read from the old store; note counts a scene still under another group | `isCollapsed` read from the old store → not run here (not reachable from the renderer; the T5.2 wiring mutation "section toggle calls `CollapseStore.toggle`" covers it, 7 red); note counts a scene still under another group → red: 2 (M10); +11 more, all killed — 067d822; rechecked after the test split, killed — b51c3fc |
| T4.6 | reduced-motion rule removed; 44 px rule removed from the mobile panel; chevron hidden on touch | reduced-motion rule removed → red: killed (M1); 44 px removed from mobile panel rows → red: killed (M2, M2b); chevron hidden on touch → red: killed (M3); +14 more, all killed (`layoutStyles.test.ts`) — 8eead98; specificity guard S1–S10 killed — 11b8c6e |
| T5.1 | **last-visible from fresh state**: `_layoutAction` uses the last render's `Laid` instead of re-reading `layouts.get()` (test: another writer hides the other items between render and action); panel not closed when the `(view, scope, grouping)` id changes; announcement text not from `ANNOUNCE` | `_layoutAction` uses the last render's Laid → red: "refuses a hide when another writer hid every other column since the render"; panel not closed on id change → red: 3 (grouping changes, scope changes, Status → Act → Status); text not from `ANNOUNCE` → red: 3 — 709c1a8; `onClose` without panel close → red: "the panel closes > on onClose" — 16cae7d |
| T5.2 | section toggle still calls `CollapseStore.toggle`; Lanes button drawn in Rail mode; picker list hard-coded (Character missing); Rail and Board `act:N` collapse share one set | section toggle calls `CollapseStore.toggle` → red: 7; Lanes button in Rail mode → red: 1; picker hard-coded without Character → red: 10; Rail collapse shares the Board's `act` set → red: 2; `refreshLayouts` without closing the panel → red: 1 — 98126d4; label dropped → red: 3, dim toggle dropped → red: 1 — 021fcf5 |
| T5.3 | confirm step skipped; Cancel calls the reset | confirm step skipped → red: 5, incl. "Reset… replaces the row content inline …"; Cancel calls the reset → red: "Cancel returns to the first state …", "the row can go round more than once"; +2 more, red — e8867d0; focus on Cancel, `setCta` → red: 1 each — 1cf3462 |
| T5.4 | a Notice per failed save instead of one per run of failures; flag not reset after a good save; `resetViewLayouts` not refreshing every Anvil leaf; reset also clears `boardGroupBy` | a Notice per failed save → red: "warns, shows one Notice per run of failures"; flag not reset after a good save → red: "a good save ends the run"; reset refreshes only the first Anvil leaf → red: "empties the record … refreshes every open Anvil"; reset clears `boardGroupBy` → red: the F9-1 test and the resetViewLayouts test; +4 more, red — 265767e; `layouts.set` not saving → red: 6, the reload test included; collapse / Show all / Reset layout no-ops → red: F9-1 test — 1669128 |
| T6.1 | a layout action calls `processFrontMatter`; the integration drop matrix with a hidden middle column writes into it | a layout action calls `processFrontMatter` → red: 37 (sweep + held-hide); hidden middle column drawn and model refusal removed → red: 54, every matrix pair into it; drawn only → red: 49; refusal only → red: 5; +3 more, red — 584f8cd; unknown-stage refusal removed → red: 6, both refusals removed → red: 18; two text mutations red — 29a1fc7 |
| T6.2 | live cases are not mutation-checked; pure helpers in `test/live-unit/layout.test.ts` are (one mutation per helper) | live cases not mutation-checked; helpers: `layoutKeyEvents` Space without text, `panelPlacementProblems` no clamp, `sheetPlacementProblems` 70 % cap removed, `touchSizeProblems` `&&` for `\|\|`, `layoutOnlyProblems` any plugin file, `storedLayout` grouping skipped, `snapshotPluginDir` vault root, `chipProbe` neighbours swapped → red: each killed (`live-unit/layout.test.ts`) — e7b6831; sheet bottom vs window → red: 5; left/width vs window, 70 % cap vs leaf, `settingsRowProbe` without heading → red: killed — a8e7720 |
| T6.3 | none (docs only) | none |

The phase validation tasks (T1.4, T2.4, T3.5, T4.7, T5.5, T6.4) are not test-writing tasks and have no
mutation record.

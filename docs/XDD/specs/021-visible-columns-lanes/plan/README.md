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
- [ ] [Phase 3: Panel, header menu and drop announcement](phase-3.md)
- [ ] [Phase 4: Renderers for the four views](phase-4.md)
- [ ] [Phase 5: Wiring in the Anvil, main.ts and settings](phase-5.md)
- [ ] [Phase 6: Integration, live run and docs](phase-6.md)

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

### Acceptance-criteria trace (PRD AC → task)

All 74 ACs. "Primary" is the task whose tests pin the rule (the SDD matrix owner); "also" are tasks that
add a test at another layer.

| AC | Behaviour (short) | Primary | Also |
|---|---|---|---|
| F1-1 | One Columns / Lanes / Groups button per view, Group by position | T5.1 (Board), T5.2 (other views) | T2.2 (`buttonText`), T6.2 |
| F1-2 | Plotgrid and Plotlines get a bar, hidden on other tabs | T5.2 | T4.6, T6.2 |
| F1-3 | Panel lists every item: checkbox, label, count; fixed rows not changeable with reason | T2.2, T2.3 (PanelModel) | T3.2 (DOM, P3) |
| F1-4 | Toggle redraws at once, no confirm, panel stays open, announced | T5.1 | T3.2 |
| F1-5 | Show all: present items shown, stale hidden keys kept, order and collapsed kept | T1.2 | T5.1 |
| F1-6 | Reset layout: this view, scope, grouping only | T1.2 | T5.1 |
| F1-7 | Reset on a default layout: nothing changes, "Nothing to reset" | T3.2 | T2.2 (`isDefault`) |
| F1-8 | Last visible hideable item (tail counts): checkbox and menu Hide disabled, reason | T1.2 (`setHidden` refusal), T2.2 (`canToggle`, caps) | T3.3, T5.1 (fresh-state re-check) |
| F1-9 | Timeline Rail: no Lanes button; lane choices kept | T5.2 | |
| F1-10 | Empty scope: panel opens, lists the items still there (Status stages with 0), "Nothing to show" | T2.2, T3.2 | |
| F2-1 | Hide a column in any grouping, empty or unknown; unknown stays hidden while unknown | T1.1, T2.2 (`boardKey`) | T4.1 |
| F2-2 | "No …" and "+ New …" fixed with reason, cannot be unchecked | T2.2 | T3.2 |
| F2-3 | Hidden column: no drop target, skipped by ←/→, no focus stop; drop outside writes nothing | T4.2 | T4.1 (not in DOM), T6.1 |
| F2-4 | "+ New act" numbers after the highest act, hidden or not | T4.2 | |
| F2-5 | Every scene in hidden columns: columns and chip drawn, no "No scenes in scope" | T4.1 | |
| F3-1 | Timeline: hide five of eight lanes, "Lanes · 5 hidden" | T2.3 | T4.3 |
| F3-2 | Neutral and unresolved lanes, columns, groups listed and hideable | T2.3 | |
| F3-3 | A scene whose only lane is hidden is shown in no lane | T4.3 | |
| F3-4 | Plotgrid: hide nine of twelve, rows kept, hidden cells not drawn | T4.4 | |
| F3-5 | Plotgrid row with every plotline hidden kept with empty cells | T4.4 | |
| F3-6 | Unresolved Plotgrid column flagged, hideable, counted | T2.3 | T4.4 |
| F3-7 | Plotlines: hidden group not listed; scenes stay under other plotlines | T2.3 | T4.5 |
| F4-1 | Restart keeps hidden, order, collapsed for the scope | T5.4 | T6.1, T6.2 |
| F4-2 | Another scope shows everything in natural order | T1.2 | T5.1 |
| F4-3 | Kept per Board grouping and per swimlane key | T1.2 | T5.1, T5.2 |
| F4-4 | Timeline plotline lanes, Plotgrid, Plotlines keep separate choices | T1.2 | T5.2 |
| F4-5 | A default layout leaves no trace | T1.2 (`withLayout` prune) | T5.4 |
| F4-6 | Stale entry ignored without error; returns hidden | T1.1 | T2.2 (W5), T6.1 |
| F4-7 | Unseen item after ordered items, natural order, before fixed | T1.1 | |
| F4-8 | Old, newer, damaged data: readable parts load, no error | T1.3 | |
| F4-9 | Items identified within their grouping; a renamed note is a new item | T1.2 | T2.2, T2.3 |
| F4-10 | Failed save: change stays, one notice, no note changes | T5.4 | |
| F4-11 | Rail and Plotlines section collapse persists per scope, not a hidden item | T5.2 | T2.3 (not counted), T4.5 |
| F5-1 | "· N hidden" as text and accessible name; none when nothing hidden | T2.2 | T3.2 (button DOM), T5.1 |
| F5-2 | Board chip "N hidden columns, M scenes" (distinct), opens panel, absent at 0 scenes | T2.2 (`chipText`, counts) | T4.1 |
| F5-3 | Timeline and Plotlines note: distinct scenes shown nowhere, no rerouting | T2.3 | T4.3, T4.5 |
| F5-4 | Plotgrid indicator counts hidden columns only | T2.3 | T5.2 |
| F5-5 | An outside edit into a hidden column updates counts without restart | T5.1 | T6.1 |
| F6-1 | Move up/down redraws; focus stays on the moved item's button | T3.2 | T5.1 |
| F6-2 | Alt+↑/↓ moves like the buttons, announced | T3.2 | T5.1 |
| F6-3 | First Up and last movable Down disabled | T2.2 | T3.2 |
| F6-4 | Board Act/Chapter/POV/Location reorder; "+ New …" and "No …" last | T1.2 | T2.2 |
| F6-5 | Status: no move buttons, FileClass note, FileClass order kept | T1.1, T1.3, T2.2 | T3.2, T3.3 |
| F6-6 | Timeline, Plotgrid, Plotlines reorder; neutral / Unassigned last | T1.1 (tail) | T2.3 |
| F6-7 | Reordered Board never changes a scene's `order` | T4.2 | T6.1 |
| F6-8 | "Display only. Your notes are not changed." | T3.2 | |
| F7-1 | Chevron collapses to a strip: dot, vertical label, count; expanded state exposed | T4.1 | T4.6 |
| F7-2 | Activating the strip expands it | T4.1 | T5.1 |
| F7-3 | Drop on a strip writes to that column; "Dropped in …, collapsed" after the write | T3.4, T4.2 | T6.2 |
| F7-4 | Drag over a strip highlights it | T4.2 | |
| F7-5 | ←/→ may land on a collapsed column; its cards are not Tab stops | T4.2 | T4.1 |
| F7-6 | "No …" may collapse and still takes the clearing drop; "+ New …" cannot collapse | T2.2 (collapsible) | T4.1, T4.2 |
| F7-7 | Collapsed columns persist per scope and grouping | T1.2 | T5.4 |
| F7-8 | Hidden and collapsed returns collapsed | T1.1 | |
| F7-9 | Board collapse does not touch Rail or Plotlines collapse | T1.2 | T5.2 |
| F8-1 | Swimlane picker lists POV, Location, Plotline, Character | T5.2 | T2.1 (`SWIMLANE_KEYS`) |
| F8-2 | A scene in each listed character's lane, once per distinct character | T2.1 | |
| F8-3 | No characters → "No characters" lane; unresolved link → flagged lane | T2.1 | |
| F8-4 | The POV is not added | T2.1 | |
| F8-5 | Character lanes hide and reorder separately | T1.2 | T2.3, T5.2 |
| F9-1 | No layout action writes a note, `order`, `longform.scenes`, FileClass or journal | T5.4 | T6.1, T6.2 |
| F9-2 | Drag and ←/→ write exactly as before, only into visible or collapsed columns | T4.2 | T6.1 |
| F10-1 | Panel Tab order, Esc closes and focuses the button | T3.2 | T6.2 |
| F10-2 | Row announces item, count, shown state; disabled control gives reason | T3.2 | |
| F10-3 | Collapsed column is one button; its cards not in the accessibility tree | T4.1 | |
| F10-4 | Mobile sheet, 44 px targets, chevron always visible | T4.6 | T3.2 (sheet class), T6.2 |
| F10-5 | The bar wraps on a phone | T5.2 | T4.6, T6.2 |
| F10-6 | Contrast in both themes, no meaning by colour alone | T4.6 | T6.2 (screenshots by eye) |
| F10-7 | Reduced motion: no collapse animation | T4.6 | |
| F11-1 | Header "…": Hide, Collapse/Expand, Move left/right; absent where not allowed | T3.3 | T2.2 (`columnCaps`), T4.1 |
| F11-2 | "…" always visible on touch | T4.1 | T4.6 |
| F12-1 | Reset all + confirm clears every layout, keeps group-by and swimlane | T5.3 | T5.4 |
| F12-2 | Cancel changes nothing | T5.3 | |
| F12-3 | After reset every view natural; no note written | T5.4 | T6.1 |

No AC is without a task. F10-6 (contrast) is asserted by the CSS rules (theme variables, muted text) and
compared by eye in the live screenshots; it has no automated contrast measurement.

## Mutation checks

Each task names the mutations its new tests must kill (in its **Validate** step). The implementer runs
each one on its own, reports it in the commit body, and restores the source; a survivor is either
killed by a strengthened test or recorded here with the reason. The SDD's named mutations
(Quality Requirements, W2) are bound to tasks as follows. Outcomes are filled in from the commit
bodies when each task lands.

| Task | Required mutations | Outcome |
|---|---|---|
| T1.1 | `applyLayout` honours `order` when `reorderable` is false; unmentioned items appended in layout order instead of model order; a fixed item can be hidden; `allHidden` true when one hideable is shown; `lastShownKey` set at two shown; `collapsible` ignored | pending |
| T1.2 | stored keys compared by label instead of key (rename case: the old hide would hit the renamed item); `setHidden` no longer refuses the last shown item (test from a fresh layout, not a prior render); `moveItem` accepts Status (`reorderable` check removed); `showAll` clears stale keys; `withLayout` keeps an all-empty entry (no prune); `order` equal to natural stored instead of `[]`; `skipHidden` ignored | pending |
| T1.3 | own-key read replaced by `for…in`; `board/status` allow-list lets `order` through; de-duplication removed; scope map built by assignment instead of `Object.fromEntries` (`__proto__` case); non-string entries kept | pending |
| T2.1 | Character keys not de-duplicated (`[[Ada]]` + `[[Ada|A]]` twice); POV added to the character lanes; `SwimlaneLane.count` = `scenes.length` instead of distinct paths | pending |
| T2.2 | `boardKey` without the `unknown:` prefix (W5); hidden-scene count over appearances instead of distinct paths; `chipText` non-null at 0 scenes; `canToggle` not derived from `setHidden`; tail row given move buttons | pending |
| T2.3 | the renamed plotline or character key inherits the old key's hide or order (keys matched by position or prefix); `[[Heist]]` + `[[Heist|H]]` counted twice in the lane count and the note; a scene still shown in another lane counted; Plotgrid `hiddenScenes` computed; a collapsed Plotlines section counted as hidden | pending |
| T3.1 | break the containing-block origin correction in `placeFixed` (place relative to the viewport instead of the leaf): the new `placeFixed` test and the existing `hiddenNamesList` placement tests must fail | pending |
| T3.2 | `update` does not restore focus; Esc without `stopPropagation`; Alt+↑ not handled; aria-disabled end button made `disabled` (focus lost); "Nothing to reset" not shown on a default layout | pending |
| T3.3 | Hide offered on a fixed column; Move offered on Status; disabled Hide without the reason in its title | pending |
| T3.4 | announcement spoken before the write; spoken on a failed write; spoken when `describeDrop` returns null | pending |
| T4.1 | chip drawn at 0 hidden scenes; chip after the fixed columns (P4); strip without `data-sf-col-key`; strip renders its cards; hidden column drawn with `display: none` instead of omitted; empty-state check over drawn columns only (F2-5) | pending |
| T4.2 | `neighbour()` without the `hidden` skip; "+ New act" from the visible columns; **"a card dropped on a collapsed unknown-stage strip writes nothing"**: (a) strip drawn without `data-sf-col-unknown` *and* the model-side `role === "unknown"` refusal removed, (b) only the model-side refusal removed while the strip is drawn without the attribute — each run on its own; model-side `target.hidden` refusal removed; `describeKeyMove` without ", collapsed" | pending |
| T4.3 | `--sf-sw-cols` from the unfiltered lane count; the "No scenes to place." test on the filtered grid hides rows; note shown at 0 | pending |
| T4.4 | a row with every plotline hidden dropped; hidden cells drawn | pending |
| T4.5 | `isCollapsed` read from the old store; note counts a scene still under another group | pending |
| T4.6 | reduced-motion rule removed; 44 px rule removed from the mobile panel; chevron hidden on touch | pending |
| T5.1 | **last-visible from fresh state**: `_layoutAction` uses the last render's `Laid` instead of re-reading `layouts.get()` (test: another writer hides the other items between render and action); panel not closed when the `(view, scope, grouping)` id changes; announcement text not from `ANNOUNCE` | pending |
| T5.2 | section toggle still calls `CollapseStore.toggle`; Lanes button drawn in Rail mode; picker list hard-coded (Character missing); Rail and Board `act:N` collapse share one set | pending |
| T5.3 | confirm step skipped; Cancel calls the reset | pending |
| T5.4 | a Notice per failed save instead of one per run of failures; flag not reset after a good save; `resetViewLayouts` not refreshing every Anvil leaf; reset also clears `boardGroupBy` | pending |
| T6.1 | a layout action calls `processFrontMatter`; the integration drop matrix with a hidden middle column writes into it | pending |
| T6.2 | live cases are not mutation-checked; pure helpers in `test/live-unit/layout.test.ts` are (one mutation per helper) | pending |
| T6.3 | none (docs only) | none |

The phase validation tasks (T1.4, T2.4, T3.5, T4.7, T5.5, T6.4) are not test-writing tasks and have no
mutation record.

---
title: "Choose which columns, lanes and groups the management views show, and in what order (#147)"
status: draft
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user** (ADR-1 to ADR-6 confirmed 2026-12-29)
- [x] Every interface has specification

### QUALITY CHECKS (Should Pass)

- [x] All context sources are listed with relevance ratings
- [x] Project commands are discovered from actual project files
- [x] Constraints → Strategy → Design → Implementation path is logical
- [x] Every component in diagram has directory mapping
- [x] Error handling covers all error types
- [x] Quality requirements are specific and measurable
- [x] Component names consistent across diagrams
- [x] A developer could implement from this design
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files (N/A: no database; keys checked against `schema/scene.json`, `PluginSettings`, `boardGrouping.ts`, `workspaceModel.ts` and the current renderers)
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Output Schema

### SDD Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | 021-visible-columns-lanes |
| architecture | ArchitectureSummary | Yes | One shared pure layout step between each view's model and its renderer; one settings record; a plugin-owned panel |
| sections | SectionStatus[] | Yes | All sections `COMPLETE` |
| adrs | ADRStatus[] | Yes | ADR-1 to ADR-6 `CONFIRMED` (2026-12-29) |
| validationPassed | number | Yes | 10 of 10 |
| validationPending | number | Yes | 1 |
| nextSteps | string[] | Yes | Author `mockups.html` and get sign-off (gate before code); then plan |

### ArchitectureSummary

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| pattern | string | Yes | Pure post-model transform ("layout step") plus per-view adapters; operational state in plugin data |
| keyComponents | string[] | Yes | `viewLayout`, `layoutViews`, `layoutPanel`, `boardColumnMenu`, `normalizeViewLayouts`, AnvilView host, `renderKanban` |
| externalIntegrations | string[] | No | Obsidian `Menu` (Board header menu only), `Notice`, `Plugin.saveData` via `dataFile.update` |

### SectionStatus

| Name | Status |
|------|--------|
| Constraints, Implementation Context, Solution Strategy | `COMPLETE` |
| Building Block View, Interfaces, Examples | `COMPLETE` |
| Runtime View (six traced walkthroughs), Error Handling, Complex Logic | `COMPLETE` |
| Architecture Decisions | `COMPLETE` (ADR-1 to ADR-6 confirmed) |

### ADRStatus

| id | name | status |
|----|------|--------|
| ADR-1 | One shared layout step after each model | CONFIRMED |
| ADR-2 | One settings record for all views | CONFIRMED |
| ADR-3 | Plugin-owned panel; Obsidian `Menu` only for the Board header menu | CONFIRMED |
| ADR-4 | Layout keys: the model's keys, role-qualified for unknown columns, under a grouping level | CONFIRMED |
| ADR-5 | The Anvil's section collapse moves to the layout record; `CollapseStore` stays for the Navigator | CONFIRMED |
| ADR-6 | A collapsed Board column is a strip without cards that stays a drop target; drops announce through a new optional hook | CONFIRMED |

---

## Constraints

- **CON-1 Platform.** Obsidian plugin, TypeScript strict; DOM through `createDiv` / `createSpan` /
  `createEl`, no `innerHTML`; popout-safe (`ownerDocument`, `instanceOf`, `activeDocument`); desktop and
  the mobile app. Tests: vitest + jsdom against `test/__mocks__/obsidian.ts`, which must match
  `obsidian.d.ts` (three typecheck gates: `typecheck`, `typecheck:test`, `typecheck:mock`).
- **CON-2 Invariants.** Story data lives in frontmatter only. A layout is operational state in plugin
  data (CLAUDE.md invariant 2, as `boardGroupBy` and `timelineSwimlaneBy`). No layout action writes a
  note, `order`, `longform.scenes`, a FileClass file or the undo journal (PRD F9). The stage list and
  its order stay in the FileClass; the plugin keeps no second order (spec 020).
- **CON-3 Clicks must not mutate.** Only an existing card drag, ←/→ move or confirmed prompt writes a
  note, exactly as before. Hide, collapse, reorder, Show all and Reset layout write `data.json` only.
- **CON-4 Mockups are a gate.** `mockups.html` of this spec is not authored yet. The control and its
  panel, the hidden chip, a collapsed strip, the header menu, the Timeline and Plotlines notes, the new
  Plotgrid and Plotlines bars, the Character lane, the settings row, phone, keyboard notes and both
  themes are signed off before code. Where the signed-off mockup and this design disagree, raise it
  before coding (CLAUDE.md). State names used below follow `research.md` (C1-C10, T1, P1-P3, L1) plus
  the three this design adds: C11 (all items hidden by a stale layout), T2 (Character lane) and S1
  (settings row).
- **CON-5 Longform (ADR-0004).** Column, lane and group order is presentation. `placeInColumn` +
  `renumberTracked` + `_writeCard` stay the only order write path and are not edited.
- **CON-6 Default parity.** With an empty record every view draws exactly as today, except these
  deliberate, tested additions that are visible without any stored layout: the Layout button in each
  bar (and the two new bars), the Board column header's collapse chevron and "…" button, the
  "Character" option in the swimlane picker, and the visible "Group swimlanes by" label before that
  picker (mockups T1a/T1b; added in T5.2).
- **CON-7 Reference model.** Hide, collapse and reorder are extensions; Storyline documents none of
  them (decision log 2026-12-29). Character lanes reproduce a Storyline lane option.
- **CON-8 No schema change.** `schema/*.json` is untouched. The Character lane reads the existing
  `characters` list of `schema/scene.json`.

## Implementation Context

### Required Context Sources

#### Documentation Context

```yaml
- doc: docs/XDD/specs/021-visible-columns-lanes/requirements.md
  relevance: CRITICAL
  why: "F1-F12, 74 acceptance criteria, business rules 1-9, edge cases; the responsibility matrix traces every AC"
- doc: docs/XDD/specs/021-visible-columns-lanes/README.md
  relevance: CRITICAL
  why: "Decisions Log 2026-12-28/29, binding (scope, fixed items, per-view plotline choices, deviations)"
- doc: docs/XDD/specs/021-visible-columns-lanes/research.md
  relevance: HIGH
  why: "Seams with file:line (technical), control and accessibility patterns (UX), Storyline facts (integration)"
- doc: docs/XDD/specs/020-management-view-config/solution.md
  relevance: HIGH
  why: "House style; unknown-stage columns (ADR-2), live drop check (ADR-9), per-scope settings (ADR-6), the FileClass owns the stage order"
- doc: docs/XDD/specs/019-kanban-group-by/solution.md
  relevance: HIGH
  why: "GROUPINGS table, BoardColumn keys (ADR-2), 'none' always drawn, order seam placeInColumn (ADR-8), per-scope boardGroupBy (ADR-5)"
- doc: docs/XDD/adr/0004-longform-integration.md
  relevance: MEDIUM
  why: "CON-5: order writes only through the existing seam"
- doc: docs/gap-analysis.md
  relevance: MEDIUM
  why: "G3: 'visible columns/lanes' is the part of #15 this spec closes"
- doc: docs/storyline-analysis.md
  relevance: LOW
  why: "Lane options table gains 'character' (update the row)"
- doc: docs/live-testing.md
  relevance: MEDIUM
  why: "Live journeys (trusted CDP keys, placement assertions) for the panel and the Board strip"
```

#### Code Context

```yaml
- file: src/workspace/boardGrouping.ts
  relevance: HIGH
  why: "BoardColumn (:46-72), GROUPINGS, boardModel :208, newColumnValue :259; column order values, unknown, 'new', then 'none'"
- file: src/workspace/renderKanban.ts
  relevance: HIGH
  why: "makeBoardDraggable :159 (neighbour() :196-203 skips 'unknown'; fieldEntry :213-214 checks isKnown only for role 'value'; refuses() reads data-sf-col-unknown; promptChapter reads all columns), renderKanban :330, renderColumn/renderColumnHead, renderNewColumn"
- file: src/workspace/workspaceModel.ts
  relevance: HIGH
  why: "SwimlaneKey :469, swimlaneModel :501, laneKeysFor :610, SwimlaneGrid/swimlaneGrid :658-688, plotlineModel :167, plotgridModelFromScope :421, SceneRow.characters :43"
- file: src/workspace/renderTimeline.ts, src/workspace/renderPlotgrid.ts, src/workspace/renderPlotlines.ts
  relevance: HIGH
  why: "renderSwimlane (lanes, --sf-sw-cols), renderPlotgrid (model.plotlines, has()), renderPlotlines (groups, isCollapsed)"
- file: src/anvil/AnvilView.ts
  relevance: CRITICAL
  why: "opts board/timeline :302-326, inMemorySwimlaneBy :352, _collapse :373, bars in onOpen :560-601, _syncToggle :821, _scopeKey :1146, _render switch :1184-1207, _renderTimeline :1403, _renderKanban :1429, section toggle :1758, delegated click/keydown routers :645-669, _announce :1619, _stages"
- file: src/workspace/collapseStore.ts
  relevance: MEDIUM
  why: "Transient store; the Anvil stops using it (ADR-5); SidebarView keeps it (:313, :1122, :1749)"
- file: src/workspace/interactionHandler.ts
  relevance: HIGH
  why: "Draggable hooks (describeKeyMove :88), per-file announce flag and text (:161-168, :502-603); pointer drop sets no announcement"
- file: src/workspace/hiddenNamesList.ts
  relevance: MEDIUM
  why: "place()/fixedOrigin(): the fixed-position origin fix (spec 018), to extract and reuse for the panel"
- file: src/navigation/keyboardRouting.ts
  relevance: HIGH
  why: "isFormControl: INPUT/SELECT/TEXTAREA/BUTTON are left alone by the Anvil's Enter/Space router, so panel controls and strip buttons work natively"
- file: src/types/index.ts
  relevance: CRITICAL
  why: "PluginSettings :59-96, DEFAULT_SETTINGS :209-213, normalizeBoardGroupBy/TimelineSwimlaneBy :363-390, normalizeSettings :485-513 (compile-time guard)"
- file: src/main.ts
  relevance: CRITICAL
  why: "board/timeline opts wiring :270-304, _saveOperational :682, saveSettings :700, setWrittenFrom :693 (refresh pattern)"
- file: src/settings/SettingsTab.ts
  relevance: MEDIUM
  why: "Declarative groups with `render` rows (:372-375 Scene stages, :424 Clear undo history)"
- file: src/undo/undoNotice.ts
  relevance: LOW
  why: "Notice wording conventions"
- file: styles.css
  relevance: HIGH
  why: ".sf-ws-tlbar :3086, .sf-ws-kbbar :3128, mobile rules :3150, .sf-kb-col*, reduced-motion block :459"
- file: test/__mocks__/obsidian.ts
  relevance: HIGH
  why: "Menu/MenuItem mock (:1768-1860): has setTitle, setIcon, setDisabled, onClick, addItem, addSeparator; NO setChecked, setSection or setSubmenu"
- file: test/anvil/AnvilView.swimlanePersist.test.ts, test/anvil/AnvilView.boardGroupBy.test.ts, test/main.swimlaneBy.test.ts
  relevance: HIGH
  why: "Persistence test patterns to copy"
```

#### External APIs

```yaml
- service: Obsidian plugin API (obsidian.d.ts)
  doc: node_modules/obsidian/obsidian.d.ts
  relevance: MEDIUM
  why: "Menu.addItem/addSeparator/showAtMouseEvent/showAtPosition, MenuItem.setTitle/setIcon/setDisabled/onClick (the only members the header menu uses); Notice; Plugin.saveData through dataFile"
```

### Implementation Boundaries

- **Must preserve:**
  - every Board key (`status:<v>`, `act:N`, `act:t:<text>`, `chapter:<v>`, `pov:<name>`, `location:<name>`, `new`, `none`),
    `data-sf-col-key`, `data-sf-status`, `data-sf-col-unknown`, `data-sf-card-col` and the model order
    `values, unknown, new, none` (spec 019/020 tests and live helpers read them);
  - the drag, ←/→, undo-group and `placeInColumn` behaviour byte for byte (PRD F9-2);
  - the swimlane lane keys (`pov:<n>`, `location:<n>`, `plotline:<basename>`, `unresolved:<t>`, `neutral`);
  - the Navigator's and Workbench's transient `CollapseStore` use (`SidebarView`);
  - the delegated click/keydown routers of the Anvil (panel controls and strip buttons are native buttons
    and inputs, which the Enter/Space router already ignores);
  - `PluginSettings` fields and their normalisers (one field added, none changed).
- **Can modify:** `BoardColumn` (two optional flags), `KanbanDeps` (one optional member), `Draggable`
  (one optional hook), `SwimlaneKey`, `SWIMLANE_KEYS`, `GroupKind`, `SwimlaneLane` (a count),
  `AnvilViewOpts` (one optional member), the three renderers, `AnvilView` bars and render switch,
  `hiddenNamesList.ts` (extraction only), `SettingsTab` (one group), `styles.css`.
- **Must not touch:** `schema/*.json`, any FileClass file, `placeInColumn.ts`, `frontmatterWriter.ts`,
  the undo journal, `SidebarView`'s Plotlines list and Navigator, `sceneStages.ts`.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
  Writer((Writer)) -->|checkbox, move, collapse, header menu| AV[AnvilView]
  Writer -->|Reset all view layouts| ST[SettingsTab row]
  AV -->|get / set viewLayouts| MN[main.ts layouts opts]
  ST -->|resetViewLayouts| MN
  MN -->|_saveLayouts → dataFile.update| Data[(data.json: settings.viewLayouts)]
  MN -->|Notice on a failed save| Obs[Obsidian Notice]
  AV -->|read only| Vault[(Scene notes via metadataCache)]
  AV -->|card drag / key move, unchanged| Notes[(Scene frontmatter via commitMany)]
  FC[(Scene FileClass)] -->|sceneStages| AV
```

Nothing new reaches the vault: the layout path ends in `data.json`.

#### Interface Specifications

```yaml
inbound:
  - name: "Layout button (4 bars)"
    type: native <button> in .sf-ws-kbbar / .sf-ws-tlbar / new .sf-ws-pgbar / .sf-ws-plbar
    data_flow: "click or Enter/Space → AnvilView opens the panel for (view, scope, grouping)"
  - name: "Layout panel"
    type: plugin-owned non-modal dialog, native checkboxes and buttons
    data_flow: "toggle(key) | move(key, ±1) | showAll | reset → AnvilView._layoutAction → record → save → redraw"
  - name: "Board column header: chevron and '…' button"
    type: native <button>s drawn by renderKanban; '…' opens an Obsidian Menu (boardColumnMenu)
    data_flow: "toggleCollapsed(key) | hide(key) | move(key, ±1) → the same _layoutAction"
  - name: "Section header toggle (Timeline Rail, Plotlines)"
    type: existing [data-sf-section-toggle][data-sf-group-key] via the delegated router
    data_flow: "_onClick → _layoutAction(toggle collapsed) instead of CollapseStore.toggle"
  - name: "Settings: Reset all view layouts"
    type: drawn row with an inline two-step confirm
    data_flow: "plugin.resetViewLayouts() → record {} → save → refresh every open Anvil"
outbound:
  - name: "data.json"
    type: Plugin.saveData through dataFile.update (existing queue)
    data_flow: "settings.viewLayouts (whole record replaced, immutable update)"
  - name: "Notice"
    type: obsidian Notice
    data_flow: "'Couldn't save the view layout. It shows now and is lost when Obsidian restarts.' once per run of rejected saves"
  - name: "aria-live region (.sf-ws-live)"
    type: AnvilView._announce
    data_flow: "hide/show/move/collapse/drop texts"
data: []   # no scene note, FileClass or journal interface is added
```

### Cross-Component Boundaries (if applicable)

- `viewLayout.ts` and `layoutViews.ts` are pure: no DOM, no `App`, no `obsidian` import. They are
  unit-tested without a mock.
- `layoutPanel.ts` and `boardColumnMenu.ts` get everything through plain data (`PanelModel`) and
  callbacks (`PanelActions`); they never read settings or the vault.
- Only `AnvilView` knows the scope key and the current (view, grouping). Only `main.ts` knows `PluginSettings`.
- `InteractionHandler` stays view-agnostic: it gains one optional `Draggable` hook, symmetrical to
  `describeKeyMove`.
- The Workbench (`SidebarView`) is not a consumer of layouts (PRD Won't).

### Project Commands

```bash
npm run build           # catalog:build + artifacts:build + tsc -noEmit + esbuild production
npm test                # vitest run
npm run lint            # eslint . && stylelint styles.css
npm run typecheck       # tsc --noEmit
npm run typecheck:test  # tsc --noEmit -p tsconfig.test.json (obsidian mocked)
npm run typecheck:mock  # mock members checked against the real obsidian.d.ts
npm run test:live       # live journey against the test vault (host only; docs/live-testing.md)
npm run dev             # esbuild watch into test/StoryForge/
```

## Solution Strategy

- **Architecture pattern: a pure post-model transform with per-view adapters (ADR-1, confirmed).** Each
  view's model builder (`boardModel`, `swimlaneGrid`, `plotgridModelFromScope`, `plotlineModel`) stays as
  it is and builds every item. One pure function, `applyLayout`, takes the model's items and the saved
  layout and returns the same items in display order with `hidden` and `collapsed` marks. Four small
  adapters in `layoutViews.ts` call it and hand each renderer the shape it needs:
  - Board: all columns stay in the array, reordered, with `hidden` and `collapsed` flags (so "+ New act"
    numbers from every act, the New chapter prompt sees every chapter, and the empty-state check counts
    hidden scenes);
  - Timeline: `grid.lanes` filtered and reordered after `swimlaneGrid`;
  - Plotgrid: `model.plotlines` filtered and reordered;
  - Plotlines: the groups filtered and reordered.
- **Integration approach.** The data flow is one loop, the same for every view and every entry point:

  ```mermaid
  flowchart LR
    S[(settings.viewLayouts)] -->|get| M[main.ts layouts opts]
    M -->|AnvilViewOpts.layouts| A[AnvilView _render]
    A -->|layoutOf view,scope,grouping| L[viewLayout.applyLayout]
    A -->|model builder| B[boardModel / swimlaneGrid / plotgridModel / plotlineModel]
    B --> V[layoutViews adapter]
    L --> V
    V -->|columns / lanes / plotlines / groups + indicator + PanelModel| R[renderers]
    V -->|PanelModel| P[layoutPanel]
    P -->|PanelActions| X[AnvilView._layoutAction]
    H[Board header, chevron, strip, chip, section toggle] --> X
    X -->|withLayout| N[new record]
    N -->|set| M
    M -->|_saveLayouts → dataFile.update, Notice on failure| S
    X -->|_render + announce| A
  ```

- **Storage (ADR-2, confirmed).** One record, `viewLayouts`: view → scope key → grouping key → layout
  `{ order, hidden, collapsed }`, with a per-(view, grouping) allow-list of fields so a hand-edited
  `data.json` cannot reorder Status. One fail-closed normaliser lives in `src/types/index.ts` beside
  `normalizeBoardGroupBy`. Defaults are never stored. Stale keys are tolerated: they match nothing and
  are kept.
- **Control (ADR-3, confirmed).** A plugin-owned panel (checkboxes, Up/Down buttons, Show all, Reset
  layout) anchored under the bar button, a bottom sheet on a phone, with its own focus handling and Esc.
  It is not a `PopoverSuggest` (the Obsidian keymap swallows ↑/↓/Enter/Esc there) and not a `Menu`. Only
  the Board header "…" (F11) uses `Menu`, and only members that exist in both `obsidian.d.ts` and the
  repo mock.
- **Justification.** The models already return every item; hiding is a view of that list, so it belongs
  after the model, not inside four builders. One pure step makes "hidden, order, collapsed, stale,
  unseen, last visible" one tested rule instead of four. The record shape copies the two existing
  per-scope settings, so persistence, restart, damaged-data and notice behaviour have a precedent.
- **Key decisions:** ADR-1 to ADR-6 below.

## Building Block View

### Components

```mermaid
graph TD
  AV[AnvilView: bars, scope, render, _layoutAction, panel lifecycle] --> VL[viewLayout.ts: applyLayout, mutations, record helpers]
  AV --> LV[layoutViews.ts: adapters, PanelModel, texts, counts]
  LV --> VL
  AV --> LP[layoutPanel.ts: panel, button label, note]
  AV --> RK[renderKanban.ts: columns, strip, chip, key skip]
  RK --> BM[boardColumnMenu.ts: header Menu]
  AV --> RT[renderTimeline.ts]
  AV --> RG[renderPlotgrid.ts]
  AV --> RP[renderPlotlines.ts]
  AV --> WM[workspaceModel.ts: Character lanes, lane counts]
  RK --> IH[interactionHandler.ts: describeDrop]
  LP --> PF[placeFixed.ts]
  AV -->|AnvilViewOpts.layouts| MN[main.ts]
  MN --> TY[types/index.ts: viewLayouts, normalizeViewLayouts]
  MN --> SR[settings/viewLayoutsRow.ts + SettingsTab]
  TY --> VL
  LV --> WM
```

**Responsibility matrix, by component** (each PRD feature has one owner per rule; the AC-level trace is
the next table):

| Component | Owns |
|---|---|
| `viewLayout.ts` | Item kinds; `applyLayout` (order, hidden, collapsed, stale, unseen, last visible, all hidden); the pure mutations (`setHidden`, `moveItem`, `toggleCollapsed`, `showAll`, `reset`); the record helpers (`layoutOf`, `withLayout`, canonical form, the field allow-list) |
| `layoutViews.ts` | The four adapters; which items exist and which kind each is; the panel's rows, counts, reasons and flags (reusing `setHidden`/`moveItem` for `canToggle`/`canUp`/`canDown`); `columnCaps` for the header menu; counts of hidden items and of scenes shown nowhere; every user-visible layout text, announcements included (`ANNOUNCE`, the one owner of texts) |
| `layoutPanel.ts` | Drawing and focus of the panel and the sheet; the Esc / Tab / Alt+arrow keys and focus preservation across `update`; the bar button's DOM; the hidden note's DOM |
| `boardColumnMenu.ts` | Drawing the header "…" menu from the caps `layoutViews.columnCaps` produces |
| `renderKanban.ts` (+ `boardGrouping.ts` flags) | Drawing hidden (omitted), collapsed (strip) and normal columns; chevron and "…" buttons; the chip; ←/→ skip of hidden; drop refusal of hidden; `newColumnValue` and the chapter prompt over all columns |
| `renderTimeline.ts`, `renderPlotgrid.ts`, `renderPlotlines.ts` | Drawing the filtered lists; scene rows kept; the note and the "Show all" fallback |
| `workspaceModel.ts` | The Character lane key; the lane counts; the fan-out and its de-duplication |
| `interactionHandler.ts` | Emitting a drop's announcement after the write succeeded, when the strategy supplies text (the text is `ANNOUNCE.dropped`) |
| `styles.css` | The sheet and 44 px targets, theme-variable contrast, the reduced-motion rule, the always-visible chevron and "…" on touch |
| `types/index.ts` | The record's type, default and fail-closed normaliser |
| `main.ts` | `layouts` opts, the save path with a Notice, Reset all, redraw of open Anvils |
| `AnvilView.ts` | Bars and buttons, current (view, grouping), the one `_layoutAction`, panel lifecycle, section-collapse routing, emitting layout announcements through `_announce` (texts from `ANNOUNCE`), redraw |
| `viewLayoutsRow.ts` | The settings row and its two-step confirm |

**Responsibility matrix, by acceptance criterion** (all 74 PRD ACs, one owner each; `Fn-m` is the m-th
AC of Feature n in `requirements.md`):

| AC | Behaviour (short) | Owner |
|---|---|---|
| F1-1 | A "Columns"/"Lanes"/"Groups" button in each view's bar, in the Group by / lane control position | AnvilView |
| F1-2 | Plotgrid and Plotlines get a bar like the others, hidden on other tabs | AnvilView |
| F1-3 | Panel lists every item of scope and grouping with checkbox, label, scene count; fixed items listed as not changeable with the reason | layoutViews |
| F1-4 | Check or uncheck redraws at once, no confirm, panel stays open, change announced | AnvilView |
| F1-5 | Show all: every present item shown (stale hidden keys kept), order and collapsed kept | viewLayout |
| F1-6 | Reset layout: hidden, order, collapsed of this view, scope, grouping to default; others untouched | viewLayout |
| F1-7 | Reset layout on a default view changes nothing and the panel says so | layoutPanel |
| F1-8 | Exactly one visible item that can be hidden (a neutral lane or "Unassigned" counts): its checkbox and the menu Hide are disabled with "At least one stays visible" (one producer: `layoutViews`, which also feeds the menu's caps) | layoutViews |
| F1-9 | Timeline in Rail mode: no Lanes button; lane choices kept | AnvilView |
| F1-10 | Scope with no scenes: panel opens without error and lists the items the view still has (Status stage columns with 0), "Nothing to show" when it has none | layoutPanel |
| F2-1 | Hiding a column (any grouping, empty, unknown) draws the rest; unknown stays hidden while the value stays unknown | viewLayout |
| F2-2 | "No …" and "+ New …" listed as fixed with a reason, cannot be unchecked | layoutViews |
| F2-3 | A hidden column is no drop target, is skipped by ←/→, holds no focus stop; a drop outside a visible column writes nothing | renderKanban |
| F2-4 | "+ New act" numbers after the highest act, hidden or not | renderKanban |
| F2-5 | Every scene in hidden columns: fixed and visible columns drawn, no "No scenes in scope" | renderKanban |
| F3-1 | Timeline lanes: hide five of eight; three drawn; "Lanes · 5 hidden" | layoutViews |
| F3-2 | Neutral and unresolved lanes, columns and groups are listed and hideable | layoutViews |
| F3-3 | A scene whose only lane is hidden is shown in no lane (its row stays) | renderTimeline |
| F3-4 | Plotgrid: hide nine of twelve; rows stay; hidden cells not drawn | renderPlotgrid |
| F3-5 | Plotgrid scene with every plotline hidden keeps its row with empty cells | renderPlotgrid |
| F3-6 | Unresolved Plotgrid column listed with the flag, hideable, flagged while shown, counted when hidden | layoutViews |
| F3-7 | Plotlines: a hidden group is not listed; its scenes stay under their other plotlines | layoutViews |
| F4-1 | Choices survive a restart for the same scope | main.ts |
| F4-2 | Another scope shows every item in natural order | viewLayout |
| F4-3 | Layouts are kept per grouping (Board) and per swimlane key (Timeline) | viewLayout |
| F4-4 | Timeline plotline lanes, Plotgrid columns and Plotlines groups keep separate choices | viewLayout |
| F4-5 | A layout equal to the default leaves no trace | viewLayout |
| F4-6 | A saved entry naming a missing item is ignored without error; the item returns hidden again | viewLayout |
| F4-7 | An unseen item is shown, after the ordered items, in natural order, before the fixed items | viewLayout |
| F4-8 | Old, newer or damaged saved layouts: readable parts load, the rest is ignored, no error | types/index.ts |
| F4-9 | Items are identified within their grouping; a renamed note is a new item | viewLayout |
| F4-10 | A failed save: change stays on screen, a notice says so, no note changes | main.ts |
| F4-11 | Rail and Plotlines section collapse persists per scope and is not a hidden item | AnvilView |
| F5-1 | Button shows "· N hidden" as text and in its accessible name; nothing when none hidden | layoutViews |
| F5-2 | Board chip "N hidden columns, M scenes" (distinct), opens the control, absent when the hidden columns hold no scene | renderKanban |
| F5-3 | Timeline and Plotlines note counts distinct scenes shown nowhere; no rerouting | layoutViews |
| F5-4 | Plotgrid indicator counts hidden columns only | layoutViews |
| F5-5 | An outside edit moving a scene into a hidden column updates the counts without restart | AnvilView |
| F6-1 | Move up/down buttons redraw; focus stays on the moved item's button (an end button is `aria-disabled`, still focusable) | layoutPanel |
| F6-2 | Alt+↑/↓ on a row moves it like the buttons (the announcement is the one `_layoutAction` emits for any move) | layoutPanel |
| F6-3 | First item's Up and last movable item's Down are disabled | layoutViews |
| F6-4 | Board Act, Chapter, POV, Location reorder; "No …" and "+ New …" stay last | viewLayout |
| F6-5 | Status: no move buttons, panel says the order follows the FileClass, columns stay in FileClass order | layoutViews |
| F6-6 | Timeline, Plotgrid, Plotlines reorder; the neutral or Unassigned item stays last | viewLayout |
| F6-7 | A reordered Board never changes any scene's `order`; a card's place depends on column and neighbours | renderKanban |
| F6-8 | The panel states "Display only. Your notes are not changed." | layoutPanel |
| F7-1 | Chevron collapses a column to a strip (dot, vertical label, count); expanded state to assistive tech | renderKanban |
| F7-2 | Activating the strip expands it | renderKanban |
| F7-3 | A drop on a collapsed strip writes to that column; the announcement "Dropped in Draft, collapsed" is emitted after the write succeeds | interactionHandler |
| F7-4 | A drag over a collapsed strip highlights it as a target | renderKanban |
| F7-5 | ←/→ may land on a collapsed column; its cards are not Tab stops | renderKanban |
| F7-6 | "No …" may be collapsed and still takes the clearing drop; "+ New …" cannot be collapsed | layoutViews |
| F7-7 | Collapsed columns persist per scope and grouping | viewLayout |
| F7-8 | A column both hidden and collapsed returns collapsed | viewLayout |
| F7-9 | Board collapse does not touch Timeline Rail or Plotlines collapse | viewLayout |
| F8-1 | The swimlane picker lists POV, Location, Plotline, Character | AnvilView |
| F8-2 | A scene appears in the lane of each listed character, once per distinct character | workspaceModel |
| F8-3 | No `characters`: "No characters" lane; an unresolved link gets a flagged lane | workspaceModel |
| F8-4 | The POV is not added to the character lanes | workspaceModel |
| F8-5 | Character lanes hide and reorder separately from POV, Location, Plotline | viewLayout |
| F9-1 | No layout action writes a note, `order`, `longform.scenes`, a FileClass or the journal; ↶ ↷ unaffected | main.ts |
| F9-2 | Card drag and ←/→ write exactly what they wrote before, only into a visible or collapsed column | renderKanban |
| F10-1 | Tab and Esc behaviour of the panel; Esc returns focus to the button | layoutPanel |
| F10-2 | Row announces item, scene count and shown state; a disabled control gives its reason | layoutPanel |
| F10-3 | A collapsed column is one button with the full label; its cards are not in the accessibility tree | renderKanban |
| F10-4 | On mobile the panel is a sheet; 44 px targets; the chevron is always visible | styles.css |
| F10-5 | The bar wraps on a phone instead of overflowing | AnvilView |
| F10-6 | Contrast in both themes; no meaning by colour alone | styles.css |
| F10-7 | Reduced motion: no animation when a column collapses | styles.css |
| F11-1 | Header "…" menu: Hide, Collapse or Expand, Move left, Move right (skipping hidden neighbours), absent where not allowed | boardColumnMenu |
| F11-2 | The "…" button is always visible on touch | renderKanban |
| F12-1 | "Reset all view layouts" + confirm removes every hide, order, collapse; keeps group-by and swimlane | viewLayoutsRow |
| F12-2 | Cancel changes nothing | viewLayoutsRow |
| F12-3 | After the reset every view shows every item in natural order; no note is written | main.ts |

(Counts per feature: F1 10, F2 5, F3 7, F4 11, F5 5, F6 8, F7 9, F8 5, F9 2, F10 7, F11 2, F12 3 = 74.)

### Directory Map

```
src/
├── workspace/
│   ├── viewLayout.ts          NEW  ItemKind, ViewLayout, ViewLayouts, LAYOUT_VIEWS, LAYOUT_FIELDS, applyLayout(),
│   │                               setHidden/moveItem/toggleCollapsed/showAll/resetLayout, layoutOf/withLayout, canonical()  (~280)
│   ├── layoutViews.ts         NEW  boardLayout/laneLayout/plotgridLayout/groupLayout adapters; PanelModel/PanelItem;
│   │                               buttonText, chipText, noteText, ANNOUNCE, columnCaps; distinct-scene counts  (~260)
│   ├── layoutPanel.ts         NEW  openLayoutPanel(), LayoutPanelHandle, PanelActions; button label; renderLayoutNote()  (~340)
│   ├── boardColumnMenu.ts     NEW  openColumnMenu(anchor, column, caps, actions) on Obsidian Menu  (~70)
│   ├── placeFixed.ts          NEW  placeFixed(el, anchor, win): the extracted place()/fixedOrigin()  (~40)
│   ├── hiddenNamesList.ts     MOD  imports placeFixed (extraction, no behaviour change)  (-30)
│   ├── boardGrouping.ts       MOD  BoardColumn.hidden?, BoardColumn.collapsed? (optional flags, set by the layout step)  (+8)
│   ├── renderKanban.ts        MOD  KanbanDeps.layout?, hidden omitted, collapsed strip, chevron, "…", chip, neighbour() skip,
│   │                               computeDrop guard, describeDrop, allHidden note  (+190)
│   ├── renderTimeline.ts      MOD  swimlane: hidden-scenes note and allHidden fallback; lane count unused here  (+35)
│   ├── renderPlotgrid.ts      MOD  allHidden fallback  (+30)
│   ├── renderPlotlines.ts     MOD  hidden-scenes note and allHidden fallback  (+25)
│   ├── workspaceModel.ts      MOD  SwimlaneKey += "character", SWIMLANE_KEYS, GroupKind += "character", NEUTRAL_LANE,
│   │                               swimlaneModel + laneKeysFor character branch, SwimlaneLane.count  (+60)
│   ├── interactionHandler.ts  MOD  Draggable.describeDrop?, pointer drop announces when it returns text  (+25)
│   └── collapseStore.ts       --   unchanged (SidebarView keeps it)
├── anvil/AnvilView.ts         MOD  opts.layouts + inMemoryLayouts, bars (Layout buttons, .sf-ws-pgbar, .sf-ws-plbar),
│                                   _syncToggle, _layoutTarget(), _layoutAction(), panel lifecycle, section collapse via layout,
│                                   swimlane picker from SWIMLANE_KEYS, refreshLayouts(), render switch calls the adapters  (+240 / -25)
├── types/index.ts             MOD  PluginSettings.viewLayouts, DEFAULT_SETTINGS.viewLayouts, normalizeViewLayouts, normalizeSettings line  (+95)
├── main.ts                    MOD  layouts opts, _saveLayouts (one Notice until the next good save), resetViewLayouts, refresh Anvils  (+60)
└── settings/
    ├── viewLayoutsRow.ts      NEW  renderResetLayoutsRow(setting, deps): two-step confirm  (~70)
    └── SettingsTab.ts         MOD  group "View layouts" with one drawn row after "Scene stages"  (+12)
styles.css                     MOD  .sf-ws-layout-btn, .sf-ws-pgbar/.sf-ws-plbar, .sf-lp* panel and sheet, .sf-kb-col--collapsed strip,
                                    .sf-kb-col-tools, .sf-kb-hidden-chip, .sf-lp-note, mobile and reduced-motion rules  (+280)

test/workspace/viewLayout.test.ts                     NEW  applyLayout table + property tests, mutations, canonical form, record helpers
test/workspace/layoutViews.test.ts                    NEW  adapters, counts (distinct scenes), texts, PanelModel flags
test/workspace/layoutPanel.test.ts                    NEW  DOM, focus, Esc, Alt+arrows, Tab order, announcements, sheet class
test/workspace/boardColumnMenu.test.ts                NEW  items and enabled state against the Menu mock; typecheck:mock
test/workspace/renderKanban.layout.test.ts            NEW  hidden omitted, strip, chip, chevron, allHidden, attributes kept
test/workspace/makeBoardDraggable.layout.test.ts      NEW  neighbour skip, hidden drop refused, collapsed target, collapsed unknown strip refused, newColumnValue, chapter prompt
test/workspace/renderTimeline.layout.test.ts          NEW  lanes filtered, rows kept, note, fallback, --sf-sw-cols
test/workspace/renderPlotgrid.layout.test.ts          NEW  columns filtered, rows kept, fallback
test/workspace/renderPlotlines.layout.test.ts         NEW  groups filtered, note, fallback, collapse from layout
test/workspace/workspaceModel.characterLanes.test.ts  NEW  fan-out, dedupe, unresolved, neutral, POV not added
test/workspace/interactionHandler.describeDrop.test.ts NEW announce after success only, none on failure
test/settings/viewLayouts.normalize.test.ts           NEW  damaged/old/newer data, field allow-list, idempotence, own keys
test/settings/viewLayoutsRow.test.ts                  NEW  confirm, cancel, reset call
test/anvil/AnvilView.layout.test.ts                   NEW  buttons per view, panel open/close, actions, scope and grouping switch, section collapse, fallback
test/main.viewLayouts.test.ts                         NEW  persistence round trip, failed save notice, reset all, no note write (spies)
test/styles/layoutStyles.test.ts                      NEW  44 px, reduced motion, [hidden] guards, mobile sheet rules
test/live/layout.ts                                   NEW  live journey: panel keys (trusted CDP), placement, strip drop, restart round trip
test/anvil/AnvilView.m6.test.ts, AnvilView.swimlanePersist.test.ts, test/main.swimlaneBy.test.ts,
  test/settings/pluginSettings.test.ts, test/settings/settingsGroups.test.ts,
  test/workspace/workspaceModel.swimlane.test.ts, test/workspace/hiddenNamesList.test.ts   MOD  four keys, new default, new group, import path
docs/XDD/specs/021-visible-columns-lanes/mockups.html NEW  the signed-off visual contract (CON-4)
docs/anvil.md, docs/configuration.md, docs/gap-analysis.md (G3), docs/storyline-analysis.md   MOD
```

Totals: 19 source and style files (6 new, 12 modified source, `styles.css`), 24 test files (17 new, 7
modified), 5 documentation and mockup files: 48 files. Test file names follow the existing `test/`
layout; the plan may split them differently.

### Interface Specifications

#### Interface Documentation References

```yaml
- name: boardModel / GROUPINGS / makeBoardDraggable / KanbanDeps
  location: src/workspace/boardGrouping.ts, src/workspace/renderKanban.ts (specs 019, 020)
- name: swimlaneGrid / plotlineModel / plotgridModelFromScope
  location: src/workspace/workspaceModel.ts (specs 006, 007)
- name: InteractionHandler / Draggable
  location: src/workspace/interactionHandler.ts (spec 007 ADR-15), one optional hook added
- name: AnvilViewOpts.board / .timeline
  location: src/anvil/AnvilView.ts :302-326 (the shape `layouts` copies)
- name: normalizeBoardGroupBy / normalizeTimelineSwimlaneBy / normalizeSettings
  location: src/types/index.ts :363-390, :485 (the discipline `normalizeViewLayouts` copies)
```

#### Data Storage Changes

```yaml
data.json (PluginSettings):
  viewLayouts:
    type: ViewLayouts = { [view in "board"|"timeline"|"plotgrid"|"plotlines"]?:
            { [scopeKey: string]: { [grouping: string]: StoredLayout } } }
          StoredLayout = { order?: string[]; hidden?: string[]; collapsed?: string[] }
    default: {}                         # absent anywhere = default layout = everything shown, natural order, nothing collapsed
    scopeKey: AnvilView._scopeKey       # "none" | "book:<path>" | "plotline:<path>" (as boardGroupBy)
    grouping per view:
      board:     the BoardGroupBy value  "status" | "act" | "chapter" | "pov" | "location"
      timeline:  the SwimlaneKey value   "pov" | "location" | "plotline" | "character"   (lanes: hidden, order)
                 or "rail"                                                               (Rail sections: collapsed)
      plotgrid:  "plotlines"                                                             (columns: hidden, order)
      plotlines: "groups"                                                                (groups: hidden, order, collapsed)
    item keys: the model's own keys, see ADR-4
    allowed fields (LAYOUT_FIELDS):
      board/status                  hidden, collapsed          # never `order` (spec 020; also ignored by applyLayout)
      board/act|chapter|pov|location hidden, order, collapsed
      timeline/pov|location|plotline|character  hidden, order
      timeline/rail                 collapsed
      plotgrid/plotlines            hidden, order
      plotlines/groups              hidden, order, collapsed
    normalize: see "normalizeViewLayouts" below; always a fresh object
    write rule: a layout equal to the default deletes its entry and prunes empty parents (canonical())
    read rule: own keys only (hasOwnProperty.call), as boardGroupBy
```

No note, FileClass, schema or journal change. An older plugin version ignores the key (its
`normalizeSettings` builds from declared fields only), so a downgrade loses the layouts and nothing else.
`data.json` stays small: a few strings per scope and grouping, and `hidden`/`collapsed` entries kept for
items that left the scope (ADR-4, "Stale entries").

#### Internal API Changes

```ts
// workspace/viewLayout.ts — pure; imports types only from boardGrouping and workspaceModel
export type LayoutView = "board" | "timeline" | "plotgrid" | "plotlines";
export const LAYOUT_VIEWS: readonly LayoutView[] = ["board", "timeline", "plotgrid", "plotlines"];

/** The in-memory form: arrays always present. The stored form omits empty ones. */
export interface ViewLayout {
	readonly order: readonly string[];
	readonly hidden: readonly string[];
	readonly collapsed: readonly string[];
}
export const EMPTY_LAYOUT: ViewLayout;                       // frozen, shared
export type StoredLayout = { order?: string[]; hidden?: string[]; collapsed?: string[] };
export type ViewLayouts = { [V in LayoutView]?: Record<string, Record<string, StoredLayout>> };

/** movable: hide + reorder. tail: hide only, pinned after the movable ones (neutral lane, "Unassigned").
 *  fixed: neither (Board "No …" and "+ New …"). */
export type ItemKind = "movable" | "tail" | "fixed";

export interface LayoutSubject<T> {
	items: readonly T[];                         // the model's own order
	keyOf(item: T): string;                      // the layout key (ADR-4)
	kindOf(item: T): ItemKind;
	reorderable: boolean;                        // false: Status; the stored order is ignored
	collapsible?(item: T): boolean;              // default true
}
export interface LaidItem<T> { item: T; key: string; kind: ItemKind; hidden: boolean; collapsed: boolean }
export interface Laid<T> {
	items: LaidItem<T>[];                        // display order: movable (ordered), tail, fixed; hidden ones included
	natural: string[];                           // keys of the movable items in the model's order
	hideable: number;                            // movable + tail
	shownHideable: number;
	lastShownKey: string | null;                 // the one shown hideable item when shownHideable === 1
	allHidden: boolean;                          // hideable > 0 && shownHideable === 0 (a stale layout)
	reorderable: boolean;
}
export function applyLayout<T>(subject: LayoutSubject<T>, layout: ViewLayout): Laid<T>;

// mutations: each returns a ViewLayout; a refused change returns the SAME object, so callers (the panel flags, the
// menu caps, _layoutAction) test `next !== layout` instead of repeating the bounds logic
export function setHidden<T>(layout: ViewLayout, laid: Laid<T>, key: string, hidden: boolean): ViewLayout; // refuses the last shown, a fixed key
export function moveItem<T>(layout: ViewLayout, laid: Laid<T>, key: string, delta: -1 | 1,
	skipHidden?: boolean): ViewLayout;   // movable only, only when reorderable; skipHidden (header menu): swap past hidden neighbours
export function canReorder(view: LayoutView, grouping: string): boolean;   // LAYOUT_FIELDS[view][grouping] includes "order": the one source
export const LAYOUT_FIELDS: Readonly<Record<LayoutView, Readonly<Record<string, readonly ("order" | "hidden" | "collapsed")[]>>>>;
// Grouping ids are written as literals here and a test pins them to BOARD_GROUP_BY and SWIMLANE_KEYS, so this module
// imports only `import type` from boardGrouping and workspaceModel and types/index.ts -> viewLayout stays acyclic.
export function toggleCollapsed<T>(layout: ViewLayout, laid: Laid<T>, key: string): ViewLayout;           // refuses a non-collapsible item
export function showAll<T>(layout: ViewLayout, laid: Laid<T>): ViewLayout;                                // drops the hidden keys of items present now; stale keys stay (PRD Rule 1)
export function resetLayout(): ViewLayout;                                                                // EMPTY_LAYOUT
export function isDefaultLayout(layout: ViewLayout): boolean;

// record helpers (immutable)
export function layoutOf(record: ViewLayouts, view: LayoutView, scope: string, grouping: string): ViewLayout;
export function withLayout(record: ViewLayouts, view: LayoutView, scope: string, grouping: string,
	layout: ViewLayout, naturalOrder: readonly string[]): ViewLayouts;
```

```ts
// workspace/layoutViews.ts — pure adapters
export interface LayoutSummary {
	hiddenCount: number;           // hidden items that exist now
	hiddenScenes: number;          // distinct scenes shown nowhere because of the hiding (see Complex Logic)
	allHidden: boolean;
}
export interface PanelItem {
	key: string; label: string; count: number; kind: ItemKind; shown: boolean;
	flag?: "unresolved" | "not in the list";
	canToggle: boolean; whyNot?: string;                 // "At least one stays visible" | fixed reason; = setHidden(...) !== layout
	canUp: boolean; canDown: boolean; position: number; of: number;   // = moveItem(...) !== layout; position among movable items
}
export interface PanelModel {
	id: string;                                          // `${view}|${scope}|${grouping}`
	title: string;                                       // "Board columns" | "Timeline lanes" | "Plotgrid columns" | "Plotlines groups"
	noun: { one: string; many: string };                 // column(s) | lane(s) | plotline column(s) | group(s)
	items: PanelItem[];
	orderNote: string | null;                            // Status only: "The order follows the scene FileClass."
	isDefault: boolean;
	summary: LayoutSummary;
}
export interface LaidBoard { columns: BoardColumn[]; panel: PanelModel; summary: LayoutSummary }
export function boardLayout(columns: BoardColumn[], groupBy: BoardGroupBy, layout: ViewLayout, scope: string): LaidBoard;
export interface LaidLanes { grid: SwimlaneGrid; panel: PanelModel; summary: LayoutSummary }
export function laneLayout(grid: SwimlaneGrid, key: SwimlaneKey, layout: ViewLayout, scope: string): LaidLanes;
export interface LaidPlotgrid { model: PlotgridModel; panel: PanelModel; summary: LayoutSummary }
export function plotgridLayout(model: PlotgridModel, layout: ViewLayout, scope: string): LaidPlotgrid;
export interface LaidGroups { groups: Group[]; panel: PanelModel; summary: LayoutSummary }
export function groupLayout(groups: Group[], layout: ViewLayout, scope: string): LaidGroups;

export function columnCaps(laid: Laid<BoardColumn>, key: string, groupBy: BoardGroupBy, layout: ViewLayout): ColumnMenuCaps;
// canHide/whyNotHide from setHidden's refusal; canMoveLeft/Right from moveItem(..., skipHidden = true); showMove = canReorder

export function buttonText(view: LayoutView, hiddenCount: number): { text: string; label: string };
export function chipText(hiddenCount: number, hiddenScenes: number): string | null;   // null when hiddenScenes === 0
export function noteText(view: "timeline" | "plotlines", scenes: number): string | null;
export const ANNOUNCE: { hidden(...), shown(...), moved(label, pos, of), allShown(noun), reset(), collapsed(...), expanded(...), dropped(label) };  // the one owner of texts; emitters: AnvilView._announce, the handler
```

```ts
// workspace/layoutPanel.ts
export interface PanelActions {
	toggle(key: string, shown: boolean): void;
	move(key: string, delta: -1 | 1): void;
	showAll(): void;
	reset(): void;
}
export interface LayoutPanelHandle {
	readonly id: string;
	/** Redraws in place. It reads `activeElement` before redrawing (item key + control: check, up or down) and restores it
	 *  afterwards; if that item left the list, focus goes to the same control of the next row, else the previous row,
	 *  else the bar button. The caller passes no focus hint. */
	update(model: PanelModel): void;
	close(returnFocus: boolean): void;
}
export function openLayoutPanel(host: HTMLElement, anchor: HTMLElement, model: PanelModel,
	actions: PanelActions, onClosed: () => void): LayoutPanelHandle;
export function renderLayoutNote(host: HTMLElement, text: string, actionLabel: string, onAction: () => void): HTMLElement;

// workspace/boardColumnMenu.ts — only addItem, addSeparator, setTitle, setIcon, setDisabled, onClick, showAtPosition (all in the mock)
export interface ColumnMenuCaps { canHide: boolean; whyNotHide?: string; canCollapse: boolean; collapsed: boolean;
	canMoveLeft: boolean; canMoveRight: boolean; showMove: boolean }
export function openColumnMenu(anchor: HTMLElement, caps: ColumnMenuCaps,
	actions: { hide(): void; toggleCollapsed(): void; move(delta: -1 | 1): void }): void;

// workspace/boardGrouping.ts — BoardColumn gains two optional flags (never set by boardModel)
export interface BoardColumn { /* … */ hidden?: boolean; collapsed?: boolean }

// workspace/renderKanban.ts — KanbanDeps gains one optional member (absent in every existing test and caller)
export interface KanbanLayoutDeps {
	toggleCollapsed(key: string): void;
	hide(key: string): void;
	move(key: string, delta: -1 | 1): void;             // from the header menu: moveItem(..., skipHidden = true)
	openPanel(): void;                                   // the chip and the allHidden note
	showAll(): void;
	caps(key: string): ColumnMenuCaps;
	summary: LayoutSummary;
}
// KanbanDeps.layout?: KanbanLayoutDeps

// workspace/interactionHandler.ts — Draggable gains
describeDrop?(card: HTMLElement, dropTarget: Element | null): string | null;   // called with computeDrop; announced after the write succeeds

// anvil/AnvilView.ts
interface AnvilViewOpts {
	/** The saved layouts (spec 021, ADR-2). Absent: an in-memory record that lives as long as the view. */
	layouts?: {
		get: () => ViewLayouts;
		/** Replace the record. Write-through to settings only, never to a note. A failed save is the host's to report. */
		set: (next: ViewLayouts) => void;
	};
}
// AnvilView.refreshLayouts(): void   — closes an open panel, redraws (Reset all)
```

```ts
// types/index.ts
export function normalizeViewLayouts(v: unknown): ViewLayouts;   // fail closed; fresh object; never throws
```

`normalizeViewLayouts` rules (each is a test): a non-object → `{}`. For each own key of `v` that is in
`LAYOUT_VIEWS`: a non-object scope map is dropped; for each own scope key (any string, including
`"constructor"` and `"__proto__"`, built with `Object.fromEntries` so they are data properties): a
non-object grouping map is dropped; for each own grouping key that has an entry in `LAYOUT_FIELDS[view]`:
keep only the allowed fields, each only when it is an array, filtered to non-empty strings, de-duplicated
(first occurrence wins); drop an empty field, an empty layout, an empty scope and an empty view. It is
idempotent: `normalize(normalize(x))` equals `normalize(x)`.

#### Application Data Models

```
ENTITY: ViewLayout (NEW, per view x scope x grouping)
  order:     string[]   keys of movable items, display order; [] = natural. Written only when it differs from natural.
  hidden:    string[]   keys of hideable items (movable or tail) not drawn; stale keys kept
  collapsed: string[]   Board columns; Timeline Rail sections; Plotlines sections; stale keys kept

ENTITY: BoardColumn (MODIFIED)   + hidden?: boolean, collapsed?: boolean     (layout step output only)
ENTITY: SwimlaneLane (MODIFIED)  + count: number                             (scenes in the lane; panel row)
ENTITY: SwimlaneKey (MODIFIED)   "pov" | "location" | "plotline" | "character"
ENTITY: GroupKind (MODIFIED)     + "character"
ENTITY: PluginSettings (MODIFIED) + viewLayouts: ViewLayouts

KEYS (ADR-4)
  board     status:<v> | act:<n> | act:t:<text> | chapter:<v> | pov:<name> | location:<name>   (BoardColumn.key)
            unknown-role columns: "unknown:" + BoardColumn.key        (Status only)
            fixed: "new", "none"  ("none" may be collapsed; "new" never)
  timeline  pov:<name> | location:<name> | plotline:<basename> | character:<name> | unresolved:<text> | neutral   (SwimlaneLane.key)
            rail: the act group key, e.g. act:2, as renderRail already writes in data-sf-group-key
  plotgrid  plotline:<Link.name> | unresolved:<Link.name>    (path === "" → unresolved)
  plotlines Group.key: plotline:<basename> | unresolved:<text> | unassigned
```

#### Integration Points

```yaml
- from: AnvilView
  to: main.ts
    - protocol: AnvilViewOpts.layouts { get, set } (copy of board / timeline opts)
    - data_flow: "get() each render; set(next) on each layout action"
- from: main.ts
  to: data.json
    - protocol: _saveLayouts → dataFile.update (existing queue; read-modify-write; not saveSettings, see Error Handling)
    - data_flow: "settings.viewLayouts"
- from: renderKanban strategy
  to: InteractionHandler
    - protocol: Draggable.describeDrop (new optional hook), computeKey/describeKeyMove (existing)
    - data_flow: "announcement text, read before the write, spoken after it succeeded"
- from: SettingsTab row
  to: main.ts
    - protocol: plugin.resetViewLayouts(): Promise<void>
    - data_flow: "record {} → save → AnvilView.refreshLayouts() on every open Anvil leaf"
```

### Implementation Examples

#### Example: `applyLayout`, the shared step

**Why this example**: it is the whole ordering rule (PRD Business Rules 1, 2, 6, 7) in one place, and the
reason a stale or unseen item never needs special handling.

```ts
export function applyLayout<T>(subject: LayoutSubject<T>, layout: ViewLayout): Laid<T> {
	const hiddenKeys = new Set(layout.hidden);
	const collapsedKeys = new Set(layout.collapsed);
	const entries = subject.items.map((item) => ({ item, key: subject.keyOf(item), kind: subject.kindOf(item) }));
	const movable = entries.filter((e) => e.kind === "movable");
	const tail = entries.filter((e) => e.kind === "tail");
	const fixed = entries.filter((e) => e.kind === "fixed");

	// Items the layout mentions, in the layout's order; a stale or repeated key matches nothing.
	const pending = new Map(movable.map((e) => [e.key, e]));
	const ordered: typeof movable = [];
	if (subject.reorderable) {
		for (const key of layout.order) {
			const e = pending.get(key);
			if (e !== undefined) { ordered.push(e); pending.delete(key); }
		}
	}
	// Items it does not mention: natural order, after the ordered ones (Rule 7).
	const unmentioned = movable.filter((e) => pending.has(e.key));

	const items = [...ordered, ...unmentioned, ...tail, ...fixed].map((e): LaidItem<T> => ({
		...e,
		hidden: e.kind !== "fixed" && hiddenKeys.has(e.key),
		collapsed: (subject.collapsible?.(e.item) ?? true) && collapsedKeys.has(e.key),
	}));
	const hideable = items.filter((i) => i.kind !== "fixed");
	const shown = hideable.filter((i) => !i.hidden);
	return {
		items,
		natural: movable.map((e) => e.key),
		hideable: hideable.length,
		shownHideable: shown.length,
		lastShownKey: shown.length === 1 ? shown[0]!.key : null,
		allHidden: hideable.length > 0 && shown.length === 0,
		reorderable: subject.reorderable,
	};
}
```

When `reorderable` is false (Status) `pending` still holds every movable item, so `unmentioned` is the
model order: the stored `order` cannot matter even if it is present.

#### Example: `moveItem` and the canonical form

**Why this example**: "a layout equal to the default leaves no trace" (F4-5) must hold after a move and
the move back, and `order` must be rewritten from what is on screen.

```ts
export function moveItem<T>(layout: ViewLayout, laid: Laid<T>, key: string, delta: -1 | 1): ViewLayout {
	if (!laid.reorderable) return layout;
	const movable = laid.items.filter((i) => i.kind === "movable").map((i) => i.key);   // display order, hidden included
	const from = movable.indexOf(key);
	const to = from + delta;
	if (from < 0 || to < 0 || to >= movable.length) return layout;
	[movable[from], movable[to]] = [movable[to]!, movable[from]!];
	// Stale order entries are dropped; stale hidden and collapsed entries are kept (ADR-4).
	return { ...layout, order: sameKeys(movable, laid.natural) ? [] : movable };
}
```

The panel's rows move by one position among all movable items, hidden ones included (the panel lists
them). With `skipHidden = true` (the Board header menu) the item swaps with the nearest *shown* movable
neighbour in that direction, so "Move left" never lands behind a column the writer cannot see; if no shown
neighbour exists in that direction `columnCaps` reports `canMoveLeft`/`canMoveRight` false and the menu
item is disabled.

`withLayout(record, view, scope, grouping, layout, naturalOrder)` applies the same test once more
(`order` equal to natural → `[]`) and deletes the entry when all three arrays are empty, then removes an
empty grouping, scope and view map. That is the only place a stored record is built.

#### Example: the Board adapter

**Why this example**: it fixes how flags, kinds and keys meet, including the role-qualified key (ADR-4).

```ts
const boardKey = (c: BoardColumn): string => (c.role === "unknown" ? `unknown:${c.key}` : c.key);

export function boardLayout(columns: BoardColumn[], groupBy: BoardGroupBy, layout: ViewLayout, scope: string): LaidBoard {
	const laid = applyLayout<BoardColumn>({
		items: columns,
		keyOf: boardKey,
		kindOf: (c) => (c.role === "none" || c.role === "new" ? "fixed" : "movable"),
		reorderable: canReorder("board", groupBy),     // LAYOUT_FIELDS is the single source; Status has no "order"
		collapsible: (c) => c.role !== "new",
	}, layout);
	return {
		columns: laid.items.map((i) => ({ ...i.item, hidden: i.hidden, collapsed: i.collapsed })),
		panel: boardPanel(laid, groupBy, scope),
		summary: summarise(laid, (i) => i.item.scenes),     // distinct scenes in hidden columns
	};
}
```

`laid.items` puts the movable columns first (ordered), then the fixed ones in the model's order, which is
`new` before `none` (spec 019 order, kept; the PRD now says the same).

#### Example: `describeDrop`

**Why this example**: it is the one change to a shared contract.

```ts
// renderKanban: in makeBoardDraggable's returned strategy
describeDrop(card, dropTarget): string | null {
	const colEl = dropTarget?.closest("[data-sf-col-key]");
	const target = colEl ? columns.find((c) => c.key === colEl.getAttribute("data-sf-col-key")) : undefined;
	if (!target || target.hidden || !target.collapsed || target === own) return null;
	return `Dropped in ${target.label}, collapsed`;
}
// interactionHandler pointer drop: after computeDrop returned entries, the handler asks describeDrop once and
// stores the text in the per-file map ADR-10 introduced; _flush announces it on success, never on failure.
```

#### Test Examples as Interface Documentation

```ts
describe("applyLayout", () => {
	const cols = ["status:idea", "status:outline", "status:draft", "none"]
		.map((key) => ({ key, role: key === "none" ? "none" : "value" }) as BoardColumn);
	const subject = (reorderable: boolean) => ({
		items: cols, keyOf: (c: BoardColumn) => c.key,
		kindOf: (c: BoardColumn) => (c.role === "none" ? "fixed" as const : "movable" as const), reorderable,
	});

	it("puts ordered items first, unseen ones after in natural order, fixed ones last", () => {
		const laid = applyLayout(subject(true), { order: ["status:draft", "status:gone"], hidden: [], collapsed: [] });
		expect(laid.items.map((i) => i.key)).toEqual(["status:draft", "status:idea", "status:outline", "none"]);
	});

	it("ignores a stored order for a grouping that is not reorderable (Status)", () => {
		const laid = applyLayout(subject(false), { order: ["status:draft"], hidden: [], collapsed: [] });
		expect(laid.items.map((i) => i.key)).toEqual(["status:idea", "status:outline", "status:draft", "none"]);
	});

	it("reports allHidden and no lastShownKey for a stale layout that hides every item", () => {
		const laid = applyLayout(subject(true), { order: [], hidden: ["status:idea", "status:outline", "status:draft", "none"], collapsed: [] });
		expect(laid.allHidden).toBe(true);        // "none" is fixed: its stored hide is ignored
		expect(laid.items.find((i) => i.key === "none")!.hidden).toBe(false);
	});
});
```

## Runtime View

### Primary Flow

#### Primary Flow: the writer hides two Board stages, then brings one back

1. The writer opens the Board in scope `book:20 Planning/Wardens of Moonharbor.md`, grouped by Status.
   `_renderKanban` builds `boardModel(...)` (seven columns), reads `layoutOf(record, "board", scope,
   "status")` (empty), and calls `boardLayout`. The bar button reads "Columns", no chip.
2. The writer activates "Columns". `_openLayoutPanel` builds the `PanelModel` from the last render and
   calls `openLayoutPanel(contentEl, button, model, actions, onClosed)`. Focus moves to the first row's
   checkbox.
3. The writer unchecks "outline" and "final". Each change is `actions.toggle(key, false)` →
   `AnvilView._layoutAction({ kind: "toggle", key })` → `setHidden` → `withLayout` → `layouts.set(next)`
   (main.ts replaces `settings.viewLayouts` and starts the save) → `_render()`. The render passes the new
   `PanelModel` to `panel.update(model)`, which restores focus on the same checkbox itself. The aria-live region says "Column outline hidden, 2 scenes stay in it".
4. The Board redraws without the two columns. The button reads "Columns · 2 hidden" (accessible name
   "Columns, 2 hidden"); a chip at the end of the board reads "2 hidden columns, 3 scenes".
5. The writer ticks "final": `setHidden(…, false)`. Chip: "1 hidden column, 2 scenes".

```mermaid
sequenceDiagram
  actor W as Writer
  participant P as layoutPanel
  participant AV as AnvilView
  participant VL as viewLayout
  participant LV as layoutViews
  participant MN as main.ts
  participant D as data.json
  W->>P: uncheck "outline"
  P->>AV: actions.toggle(status:outline, false)
  AV->>VL: setHidden(layout, laid, key, true)
  VL-->>AV: layout'
  AV->>VL: withLayout(record, board, scope, status, layout', natural)
  AV->>MN: layouts.set(record')
  MN->>D: _saveLayouts → dataFile.update (async; Notice on failure)
  AV->>AV: _render()
  AV->>LV: boardLayout(columns, status, layout', scope)
  LV-->>AV: columns (hidden flags), PanelModel, summary
  AV->>P: update(PanelModel) (panel restores focus)
  AV->>AV: _announce("Column outline hidden, 2 scenes stay in it")
```

#### Secondary flow: Timeline lanes by Character

1. The writer picks "Character" in the swimlane select. `onSwimlaneByChange(scope, "character")` stores it
   (existing path; `character` is now a valid `SwimlaneKey`), then `_render()`.
2. `_renderTimeline` builds `swimlaneGrid(rows, "character", resolve)`: lanes `character:Ada`,
   `character:Bo`, `unresolved:Ghost`, `neutral` ("No characters"), each with a `count`.
3. `laneLayout(grid, "character", layoutOf(…, "timeline", scope, "character"), scope)` filters and orders
   the lanes. `renderTimeline` draws `laid.grid`; hidden lanes make `--sf-sw-cols` smaller because it is
   computed from `lanes.length` after the filter.

#### Secondary flow: section collapse, Timeline Rail and Plotlines

The delegated router finds `data-sf-section-toggle` and `data-sf-group-key`. `_onClick` calls
`_layoutAction({ kind: "collapse", key })` for the current (view, grouping): `("timeline", "rail")` on the
Rail, `("plotlines", "groups")` on Plotlines. It writes `collapsed` of that layout, saves and redraws, in
place of `CollapseStore.toggle` (ADR-5). `isCollapsed` passed to the renderers reads the layout's
`collapsed` set.

### Traced walkthroughs

Common data. Scope `book:B` (a Wardens book). FileClass stages `[idea, outline, draft, revised, done,
final]`. Scenes: S1 idea, S2 outline, S3 outline, S4 draft, S5 final, S6 no status. Model columns
(Status, in order): `status:idea(S1)`, `status:outline(S2,S3)`, `status:draft(S4)`, `status:revised()`,
`status:done()`, `status:final(S5)`, `none(S6)`. No "new" column under Status.

**W1. Hide a Board column with scenes → chip count.**

| Step | Stored `board[B].status` | `applyLayout` result (display order) | Button | Chip |
|---|---|---|---|---|
| 0 | absent | idea, outline, draft, revised, done, final, none | Columns | none |
| 1 hide outline | `hidden: [status:outline]` | outline `hidden`; others shown | Columns · 1 hidden | 1 hidden column, 2 scenes (S2, S3) |
| 2 hide final | `hidden: [status:outline, status:final]` | outline, final `hidden` | Columns · 2 hidden | 2 hidden columns, 3 scenes (S2, S3, S5) |
| 3 show final | `hidden: [status:outline]` | final shown | Columns · 1 hidden | 1 hidden column, 2 scenes |
| 4 hide revised (empty) | `hidden: [status:outline, status:revised]` | revised `hidden` | Columns · 2 hidden | 2 hidden columns, 2 scenes (outline holds S2, S3; the empty revised adds none) |
| 5 show outline, show revised | record entry deleted, `board` pruned | natural | Columns | none (`chipText` returns null when `hiddenScenes === 0`) |

`summary.hiddenScenes` is the size of the set of `scene.file.path` over hidden columns' `scenes`, so it is
distinct by construction. The `renderKanban` empty-state test (`columns.every(c => c.scenes.length === 0)`)
runs over the full array, so a scope whose only scenes sit in hidden columns draws the visible and fixed
columns and the chip, never "No scenes in scope" (F2-5).

**W2. Drag while a column is hidden or collapsed.** Layout: `hidden: [status:outline]`, `collapsed:
[status:done]`. Drawn: idea, draft (S4), revised, done (strip, count 0), final (S5), none. The writer drags
S4.

- Pointer over the revised column: `outline()` adds `sf-kb-col--over`; drop → `computeDrop` →
  `moveTo(revised)` → `fieldEntry` (role `value`, known) → `[status = revised, order]`. Unchanged.
- Pointer over the done strip: `elementFromPoint` → `closest("[data-sf-col-key]")` finds
  `status:done` (the strip keeps the attribute; `done` is role `value`, known) → not refused → highlighted → drop →
  `moveTo(done, beforePath = null)`; `placeInColumn(done, S4, null)` reads `done.scenes` from the model
  (empty), so `order` is 10 (`placeInColumn` STEP for an empty column) and no sibling is renumbered. Entries `[status = done, order = 10]`. The
  handler's flush announces `describeDrop` → "Dropped in done, collapsed" after the write succeeds.
- Pointer over the gap where outline would be: that column is not in the DOM, so the element under the
  pointer is the board; `closest` returns null → `computeDrop` returns `[]` → nothing is written.
- A collapsed strip of an **unknown-stage** column (role `unknown`, e.g. `status:outline` after a rename)
  must stay a refused target. `fieldEntry` (renderKanban.ts:213-214) checks `isKnown` only for role
  `value`, and today the refusal is only the DOM attribute read by `refuses()`. So the strip is drawn with
  `data-sf-col-unknown` like the full column, and `computeDrop` additionally refuses from the model:
  `target.role === "unknown" && target !== own` returns `[]` (the same rule the attribute encodes, no longer
  dependent on the DOM). The same model-side test returns `[]` for `target.hidden`. Both are guards on the
  strategy's own `columns`, which are frozen at render: a layout change made after a card's strategy was
  bound shows in the DOM at once (the panel redraws) and in a held card's strategy only at its next arm.
  During a held drag the strategy may lag the DOM; the lag can only refuse a drop (a column shown while the
  card is held stays refused), never write into a hidden or refused column. The guards protect against a
  wrong or missing attribute, not against a second window.
- Mutation test (named): `makeBoardDraggable.layout.test.ts` "a card dropped on a collapsed unknown-stage
  strip writes nothing". It must fail when (a) the strip stops carrying `data-sf-col-unknown` and the
  model-side refusal is removed, and when (b) only the model-side refusal is removed while the strip is
  drawn without the attribute (each mutation is run on its own).

**W3. Keyboard move skipping hidden.** `neighbour()` becomes
`while (columns[j] !== undefined && (columns[j].role === "unknown" || columns[j].hidden === true)) j += step;`
over the full array, which still contains the hidden columns.

| Focus | Key | Walk | Target | Announcement |
|---|---|---|---|---|
| S1 in idea | → | j = outline (hidden) → skip → draft | draft | "Moved S1 to draft, position 2 of 2" |
| S4 in draft | ← | j = outline (hidden) → skip → idea | idea | "Moved S4 to idea, position 2 of 2" |
| S4 in draft | → | revised | revised | "Moved S4 to revised, position 1 of 1" |
| S4 in revised | → | done (collapsed, not hidden) | done | "Moved S4 to done, collapsed, position 1 of 1" |
| S5 in final | → | none | none | "Moved S5 to No status" |

A move into a collapsed column removes the card from the drawn board; the announcement is the only
feedback, which is why it says "collapsed".

**W4. Reorder on a Status grouping: refused, not offered.** `boardLayout` is called with
`reorderable: canReorder("board", groupBy)` (derived from `LAYOUT_FIELDS`, where `board/status` has no
`order`), so for Status: the `PanelModel` rows carry `canUp = canDown = false` (`moveItem` returns the same layout)
and no `position`, `orderNote` = "The order follows the scene FileClass.", `layoutPanel` draws no move
buttons; `boardColumnMenu` gets `showMove: false`; `moveItem` returns the same layout; `LAYOUT_FIELDS`
for `board/status` has no `order`, so `normalizeViewLayouts` strips it from a hand-edited `data.json`; and
`applyLayout` ignores `layout.order` when `reorderable` is false. Four independent guards; the stage order
stays in the FileClass. By contrast, grouping Act with columns `act:1, act:2, act:3, act:4, new, none`:
"Move up" on `act:3` gives `order: [act:1, act:3, act:2, act:4]` → drawn `act:1, act:3, act:2, act:4,
new, none`; `new` and `none` stay last; "+ New act" still writes `4 + 1 = 5` because `newColumnValue` reads
the full array.

**W5. A stage is renamed in the FileClass.** Stored `board[B].status.hidden = [status:outline]`. The writer
renames `outline` to `plan` in the FileClass.

1. FileClass cache notifies → `_reconcile` → `_render`. `sceneStages` → `[idea, plan, draft, revised,
   done, final]`.
2. `boardModel`: `status:plan` (empty, role `value`), and S2, S3 still hold `outline`, which is outside the
   list: column `status:outline` with role `unknown`.
3. `boardKey` gives the unknown column the layout key `unknown:status:outline`, which is not in
   `hidden` (that has `status:outline`). Result: `plan` shown, the unknown column shown with its
   "· not in the list" marker, nothing hidden, no error: the PRD edge case ("the old entry is ignored; the
   new stage shows; scenes still holding the old value appear in an unknown-stage column, visible").
4. The stored entry is untouched (stale entries are kept). If the writer renames `plan` back to
   `outline`, the list column `status:outline` matches it again and is hidden again.
5. If the writer hides the unknown column, the stored key is `unknown:status:outline`; when its last scene
   is edited away the column disappears, the entry stays, and the column is hidden again if the value
   returns while it is still outside the list.

**W6. Reset layout versus Reset all.** Record before:

```json
"viewLayouts": {
  "board": { "book:B": {
    "status": { "hidden": ["status:outline", "status:final"], "collapsed": ["status:done"] },
    "act":    { "order": ["act:3", "act:2", "act:1"], "hidden": ["act:4"] } } },
  "timeline": { "book:B": { "rail": { "collapsed": ["act:2"] }, "pov": { "hidden": ["pov:Bo"] } } },
  "plotlines": { "book:B": { "groups": { "hidden": ["unassigned"], "collapsed": ["plotline:Heist"] } } }
}
```

| Action | Result |
|---|---|
| Board, Status, panel "Reset layout" | `withLayout(…, board, B, status, EMPTY)` deletes `board.B.status`; `board.B.act` stays. Status columns all shown, none collapsed. Everything else unchanged. Announcement "Layout reset". |
| Board, Status, nothing customised, "Reset layout" | `isDefault` is true: the button is disabled and the panel shows "Nothing to reset"; no write (F1-7). |
| Timeline Rail mode | No Lanes button, so no "Reset layout"; `rail.collapsed: [act:2]` stays until Reset all (PRD assumption). |
| Settings "Reset all view layouts", confirm | `resetViewLayouts()` sets `viewLayouts = {}`, saves, calls `refreshLayouts()` on each open Anvil: every view natural, nothing collapsed. `boardGroupBy`, `timelineSwimlaneBy`, `writtenFrom` untouched. No note written. |
| Settings, Cancel | The row returns to its first state; no call (F12-2). |

**W7. Timeline "scenes only in hidden lanes", and Character fan-out.** Swimlane Plotline. Scenes: P1
plotlines `[Heist, Romance]`, P2 `[Heist]`, P3 `[]`. Lanes: `plotline:Heist (P1, P2)`,
`plotline:Romance (P1)`, `neutral "Unassigned" (P3)`.

| Hidden set | Shown lanes | `laneOf` ⊆ hidden? | Note |
|---|---|---|---|
| `{plotline:Heist}` | Romance, Unassigned | P2 yes; P1 no (Romance shown); P3 no | "1 scene only in a hidden lane" |
| `{plotline:Heist, plotline:Romance}` | Unassigned | P1 yes (both), P2 yes, P3 no | "2 scenes only in hidden lanes" (P1 counted once) |
| `{Heist, Romance, neutral}` | none | refused: `setHidden` would hide the last shown item | n/a |

Character key: scenes C1 `characters: [[Ada]], [[Bo]], [[Ada|A]]`, C2 `[]`, C3 `[[Ghost]]` (unresolved),
C4 pov `Ada`, characters `[[Bo]]`. `laneKeysFor(C1, "character")` = `[character:Ada, character:Bo]` (the
repeat of Ada collapses in a `Set`); C2 → `[neutral]` ("No characters"); C3 → `[unresolved:Ghost]`
(flagged lane); C4 → `[character:Bo]`: Ada is not added from `pov` (F8-4).

### Error Handling

- **Save rejected** (`dataFile.update` fails): `main.ts _saveLayouts` calls `this.dataFile.update((data) =>
  { data.settings = this.settings; })` itself instead of `saveSettings()`: `saveSettings` runs
  `sectionSources.settingsSaved()` in a `finally`, which redraws settings panels and is pointless for a
  layout-only change on every toggle. On a rejection it logs `console.warn("[StoryForge] Couldn't save
  the view layout.", err)` and shows `new Notice("Couldn't save the view layout. It shows now and is lost
  when Obsidian restarts.")` only when `layoutSaveFailed` was false, then sets it true; a successful save
  sets it back to false. One Notice per run of failures, not one per toggle. The in-memory record has
  already changed, so the screen state stays (F4-10). No note is touched. This differs from
  `_saveOperational`, which logs only.
- **Damaged, old or newer `data.json`:** `normalizeViewLayouts` drops what it cannot read and never throws;
  the rest loads; nothing is shown to the writer (F4-8).
- **Stale entries** (renamed stage, removed plotline, deleted book): match nothing; no error; kept (ADR-4).
- **Every hideable item hidden by a stale layout** (`laid.allHidden`): the renderer draws a note "No
  columns shown." (or lanes, plotline columns, groups) with a "Show all" button above the fixed columns or
  in place of the list. Activating it runs Show all (the present items' hidden keys). Never a blank view (C11).
- **A hide that would leave none:** the last-visible rule is enforced from fresh state, not from the last
  render's `Laid`. `_layoutAction` re-reads `layouts.get()` and `layoutOf(...)` (another window, a
  scope change or a Reset all may have changed the record since the panel was drawn), applies the mutation
  to a `Laid` rebuilt with `applyLayout` over the last render's subject items and that fresh layout, then
  re-runs `applyLayout` on the mutated layout. If the result has `allHidden` (and the fresh one did not),
  the action is refused: no `set`, no write, no redraw, and an announcement "At least one stays visible".
  The disabled checkbox is the first guard, `setHidden` the second, this re-check the third.
- **A layout action for a key that no longer exists** (the scope changed under an open panel):
  `setHidden`/`moveItem` find no such item and return the same layout; no write.
- **`Menu` unavailable or throwing:** not expected; `boardColumnMenu` is only called from a click.
- **Panel anchor gone** (the bar was re-synced, the tab switched): `_render` closes a panel whose `id`
  differs from the current `(view, scope, grouping)`; `onClose` closes it.
- **Drop onto a column not drawn, a hidden model column, or a collapsed unknown-stage strip:** `[]`,
  nothing written (W2). The strategy's `columns` are frozen at arm; during a held drag they may lag the DOM, which can only refuse
  a drop, never write into a hidden or refused column.
- **Two Anvil windows:** both read `layouts.get()` from the one in-memory settings object at their next
  render; no live sync is needed or built.

### Complex Logic (if applicable)

**Item kinds and where they apply**

| View | movable | tail | fixed |
|---|---|---|---|
| Board, Status | list columns, unknown columns (not reorderable) | none | `none` |
| Board, Act / Chapter | value columns | none | `new`, `none` |
| Board, POV / Location | value columns | none | `none` |
| Timeline lanes | named and unresolved lanes | `neutral` | none |
| Plotgrid | resolved and unresolved plotline columns | none | none |
| Plotlines | plotline and unresolved groups | `unassigned` | none |

`tail` items can be hidden but not reordered, and stay after the movable ones (F6-6). `fixed` items can be
neither hidden nor reordered. Only `fixed` items are outside the last-visible rule (F1-8).

**Display order** = ordered movable items (those named in `order`, in that order) + unmentioned movable
items (model order) + `tail` (model order) + `fixed` (model order).

**Hidden counts and scenes shown nowhere** (`layoutViews`)

| View | `hiddenCount` | `hiddenScenes` | Surface |
|---|---|---|---|
| Board | hidden columns that exist | distinct `scene.file.path` over hidden columns | chip (only when > 0) |
| Timeline lanes | hidden lanes that exist | distinct scenes whose `laneOf(scene)` is a non-empty subset of the hidden lane keys | note "N scenes only in hidden lanes" |
| Plotgrid | hidden columns that exist | not computed (rows are unaffected) | button only (F5-4) |
| Plotlines | hidden groups that exist | distinct scenes whose groups are all hidden | note "N scenes only in hidden groups" |

A stale hidden key that matches no item is not counted. The scene counts use the sets, so a scene in two
hidden lanes counts once (Rule 9). **Distinct by path, everywhere a count is shown:** `swimlaneModel` and
`plotlineModel` push a scene once per raw link (workspaceModel.ts:541-585), so a scene with `[[Heist]]` and
`[[Heist|H]]` sits twice in `Group.scenes` of lane `plotline:Heist` (the grid still draws one mini-card,
because `laneOf` is a set). `SwimlaneLane.count`, the Plotlines group count in the panel, and every hidden
total therefore count `new Set(scenes.map(s => s.file.path)).size`, never `scenes.length`. The new Character
branch of `swimlaneModel` does not repeat the defect: it pushes a scene into a lane at most once, and
`laneKeysFor` returns de-duplicated keys. The existing plotline branch is left as it is (parity); its
double push is only neutralised in the counts. Tests: `workspaceModel.characterLanes.test.ts` (a scene
listing `[[Ada]]` and `[[Ada|A]]` is in the lane once, count 1) and `layoutViews.test.ts` (the Heist case:
count 1, one scene in the note total).

**Texts** (sentence case, English): button "Columns" / "Lanes" / "Groups", plus " · N hidden", accessible
name "Columns, N hidden"; chip `${n} hidden ${n === 1 ? "column" : "columns"}, ${m} ${m === 1 ? "scene" :
"scenes"}`; note `${m} ${m === 1 ? "scene" : "scenes"} only in ${m === 1 ? "a hidden lane" : "hidden lanes"}`
(groups likewise); panel footer "Display only. Your notes are not changed."; disabled reason "At least one
stays visible"; fixed reasons: "Keeps clearing a field by drag" ("No …") and "Keeps creating a group
reachable" ("+ New …").

## Deployment View

No change to build, release or distribution: one Obsidian plugin bundle (`main.js`, `manifest.json`,
`styles.css`). `feat` → minor release by semantic-release on merge. Desktop and mobile run the same code;
the phone sheet is CSS (`body.is-mobile`). `minAppVersion` is unchanged: `Menu` and `Notice` are used with
members that exist in the supported API. Rollback is a revert: the `viewLayouts` key stays in `data.json`
as an unread field until the next save by the older version drops it.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
- pattern: per-scope operational setting through AnvilViewOpts (board, timeline)
  relevance: CRITICAL
  why: "layouts opts, main.ts wiring, fail-closed normaliser, default not stored, own keys only"
- pattern: pure model + adapter + renderer (spec 019 boardModel, spec 020 stageStyle)
  relevance: HIGH
  why: "viewLayout and layoutViews are pure and unit-tested without a mock"
- pattern: live getter read at drop time (spec 020 ADR-9)
  relevance: HIGH
  why: "A hidden model column is refused at drop time as well as by the DOM"
- pattern: fixed-position popover origin fix (spec 018, hiddenNamesList)
  relevance: MEDIUM
  why: "The panel is positioned relative to the containing block; extracted to placeFixed"
- pattern: native controls inside the delegated routers (keyboardRouting.isFormControl)
  relevance: HIGH
  why: "Panel inputs and buttons and the strip/chevron buttons need no router changes"
- pattern: layout record + layout step (NEW, this spec; to be described in docs/anvil.md)
  relevance: MEDIUM
  why: "Any later view that wants hide/order/collapse adds one adapter and one LAYOUT_FIELDS row"
```

### User Interface & UX (if applicable)

**Information architecture.** One button per view, in the bar, next to Group by or the lane picker. One
panel layout for all four views. Board-only extras: a collapse chevron and a "…" menu on each column
header, and a chip at the end of the board. Timeline Rail and Plotlines sections keep their existing
header toggle. Settings gets one row.

**Design system.** Obsidian theme variables only (`--background-primary`, `--text-muted`,
`--interactive-accent`, `--background-modifier-border`); the button reuses the 26 px bar control height
(32 px on mobile, as the Group by select); the panel and chip follow the `sf-kb-more-list` visual weight.
The hidden count is text in the button, not colour. The collapsed strip is 40 px wide.

**Interaction design.**

- State: the layout record is the single source; panel, buttons, chip, note and strip are derived on every
  render. The panel has no state of its own beyond focus and the open flag.
- Feedback: immediate redraw, aria-live announcements (`_announce`), a Notice only for a failed save.
- Accessibility: see the keyboard table below; native `<input type="checkbox">` and `<button>`; no
  `PopoverSuggest`; focus management is explicit.

**Keyboard and focus (panel)**

| Key / event | Behaviour |
|---|---|
| Enter or Space on the bar button | Opens the panel (native button click); `aria-expanded` true; focus moves to the first row's checkbox |
| Tab / Shift+Tab | Row by row: checkbox, Up, Down, then Show all, Reset layout. At the ends Up/Down are `aria-disabled="true"` (named reason, still focusable, activation does nothing), so focus can stay on the button that was just used; a disabled checkbox (last visible) is a real `disabled` input. Not trapped (non-modal) |
| Space on a checkbox | Toggles; panel stays open; focus stays |
| Alt+↑ / Alt+↓ on a focused row control | `move(key, ∓1)`; focus stays on the same control |
| Esc | Closes, returns focus to the bar button (`close(true)`); handled on the panel root, `stopPropagation` |
| Click outside, tab switch, scope change, `onClose` | Closes without moving focus |

`aria-label` on rows and buttons as in F10-2: a checkbox named "Draft, 3 scenes, shown"; "Move Draft up";
the disabled reason as `aria-describedby` text. Live tests use trusted CDP key events (the Obsidian keymap
note); jsdom tests assert roles, labels and handlers.

#### UI Visualization Guide

**Entry points**

```
Board    [Board] ... Group by [Status v]  [Columns · 2 hidden]                       <- .sf-ws-kbbar
Timeline [Rail|Swimlane] Group swimlanes by [Character v]  [Lanes · 5 hidden]       <- .sf-ws-tlbar (swimlane mode only)
Plotgrid [Columns · 9 hidden]                                                       <- NEW .sf-ws-pgbar
Plotlines [Groups · 1 hidden]                                                       <- NEW .sf-ws-plbar
```

**Panel (desktop), Board, Act grouping**

```
+--------------------------------------------+
| Board columns                              |
| [x] Act 2 · The Failing Light    9  [^][v] |
| [ ] Act 3                        4  [^][v] |   hidden: unchecked, dimmed, still movable
| [x] Act 1                        6  [^][v] |
| [x] + New act     keeps creating a group   |   fixed: checked, disabled, reason, no move buttons
| [x] No act        keeps clearing a field   |
|--------------------------------------------|
| Display only. Your notes are not changed.  |
| [Show all]                [Reset layout]   |
+--------------------------------------------+
```

**Collapsed strip and header controls (Board)**

```
 Draft  3  [v][...]    | D |   Revised  2  [v][...]
                       | r |
 expanded column       | a |   <- strip: dot, vertical label, count; a single button, aria-expanded=false
                       | f |
                       | t |
                       | 3 |
```

**Screen flow**

```mermaid
flowchart LR
  B[Bar button] -->|open| P[Panel]
  P -->|toggle / move| R[Redraw + announce]
  P -->|Show all / Reset layout| R
  P -->|Esc| B
  C[Board chip / allHidden note] -->|open| P
  H[Column header ...] -->|Hide / Collapse / Move| R
  S[Section header, strip, chevron] -->|click| R
  R --> P
```

**Component states (panel row)**

```mermaid
stateDiagram-v2
  [*] --> Shown
  Shown --> Hidden: uncheck (if more than one shown)
  Hidden --> Shown: check
  Shown --> LastShown: all others hidden
  LastShown --> Shown: another shown
  state LastShown {
    [*] --> Disabled: checkbox disabled, "At least one stays visible"
  }
```

### System-Wide Patterns

- **Security:** no new input surface. Stored values are strings used as map keys and compared by equality;
  rendered only through `createEl`/`setText`/`setAttribute` (labels come from the model, as today). Keys
  like `"__proto__"` and `"constructor"` are handled by own-key reads and `Object.fromEntries`.
- **Error handling:** see Error Handling. Fail closed on load, fail soft on draw, notify on save failure.
- **Performance:** one extra pass over a view's items per render (n is 3-15 by the PRD assumption); no
  extra vault scan; hidden columns are still built by the model (needed for counts and for the
  new-act number). Plotgrid DOM shrinks with hidden columns. No evidence calls for memoisation, so none.
- **i18n:** English only; texts are constants in `layoutViews.ts` so a later translation has one place.
- **Logging and observability:** the plugin has no telemetry. Failure signals are `console.warn` with the
  `[StoryForge]` prefix plus one Notice per failed save; the layout record is human-readable in
  `data.json` for support; the live journey (`test/live/layout.ts`) asserts the user-visible results and
  placement. No performance test is added (repo rule: perf tests are noise here).

### Multi-Component Patterns (if applicable)

- **Communication:** synchronous function calls; the only asynchrony is the fire-and-forget save.
- **Data consistency:** the in-memory settings object is the truth for every open Anvil; the file is its
  asynchronous copy. A failed save loses the file copy only.
- **Shared code:** `viewLayout` (generic), `layoutViews` (per view) and `placeFixed`; no copy of the
  ordering rule exists outside `applyLayout`.
- **Circuit breakers:** n/a (no network or external service).

## Architecture Decisions

- [x] **ADR-1 One shared layout step after each view's model.** Each model builder stays unchanged and
  builds every item; one pure `applyLayout` applies order, hidden and collapsed after the model and
  before rendering; four adapters in `layoutViews.ts` give each renderer its shape. Board: all columns
  stay in the array with `hidden`/`collapsed` flags (so "+ New act" = highest act + 1 and the New chapter
  prompt see every value, `neighbour()` skips hidden like unknown columns, and the empty-state check
  counts hidden scenes). Timeline: lanes filtered after `swimlaneGrid`. Plotgrid: `model.plotlines`
  filtered. Plotlines: groups filtered.
  - Rationale: the models already return every item; the layout is a view of that list. One rule is
    tested once.
  - Trade-offs: the Board carries a flag the other views do not need; models still build hidden items
    (cost: n is small). Rejected: filtering inside each model builder (four copies, and the Board would
    lose the hidden act numbers); filtering the array handed to `makeBoardDraggable` (reuses a hidden
    act number).
  - Status: **Confirmed 2026-12-29**

- [x] **ADR-2 One settings record for all views.** `PluginSettings.viewLayouts`: view → scope key →
  grouping key → `{ order, hidden, collapsed }`, one fail-closed normaliser in `src/types/index.ts` with a
  per-(view, grouping) field allow-list, defaults never stored, stale keys tolerated, persisted through
  the existing operational save path (replaced by a Notice-on-failure variant, see Error Handling).
  - Rationale: one place to normalise, one place to Reset all, one precedent (`boardGroupBy`,
    `timelineSwimlaneBy`); the allow-list keeps Status unorderable even in a hand-edited file.
  - Trade-offs: a nested record is a little more code to prune than two flat maps; a renamed book loses its
    layouts like it loses Group by. Rejected: one setting per view (four normalisers, four Reset all
    paths).
  - Status: **Confirmed 2026-12-29**

- [x] **ADR-3 A plugin-owned panel for the control; Obsidian `Menu` only for the Board header menu.** The
  panel is anchored to the bar button, a sheet on a phone, with its own focus management and Esc, native
  checkboxes and buttons. It is not a `PopoverSuggest` (the keymap swallows ↑/↓/Enter/Esc for it) and not
  a `Menu`. The Board header "…" (F11) is a `Menu` limited to members present in `obsidian.d.ts` and the
  mock (no `setChecked`).
  - Rationale: a checklist with reorder and focus return needs persistent, keyboard-complete UI that a
    menu cannot hold; the header menu is a short action list, which `Menu` does well and accessibly.
  - Trade-offs: the panel's focus, Esc, outside-click, sheet and placement code is ours to maintain and to
    test live. Rejected: `PopoverSuggest`; a `Modal` (blocks the view the writer is shaping, and a sheet is
    cheaper on mobile).
  - Status: **Confirmed 2026-12-29**

- [x] **ADR-4 Layout keys are the model's own keys, role-qualified for unknown columns, under a grouping
  level; stale entries are kept.** No translation layer: Board keys are `BoardColumn.key`, lanes
  `SwimlaneLane.key`, Plotgrid `plotline:`/`unresolved:` + `Link.name`, Plotlines `Group.key`. The
  Timeline needs the swimlane key as the extra level because `neutral` and `unresolved:<t>` are not
  namespaced (`neutral` under POV and under Location are different items); the Rail uses the grouping
  `"rail"`. A Board column of role `unknown` is stored as `unknown:<key>` (`status:outline` as a list stage
  and as a stray value are two items, which is what makes "the old entry is ignored; the stray value shows"
  true after a rename, W5). `hidden` and `collapsed` keep entries for items that left the scope, so an
  item that returns is hidden again; `order` is rewritten from what is on screen on every move, so stale
  order entries are dropped. Show all clears the `hidden` keys of items present now and keeps stale ones, as PRD Rule 1 says.
  - Rationale: the strings already exist and are stable; a prefix is cheaper and more readable in
    `data.json` than a second identity scheme; the PRD edge cases (rename, return, same name in two
    views) follow without special code.
  - Trade-offs: keys follow note basenames and raw link text, so renaming a note resets its entries
    (PRD Rule 4, accepted); `data.json` can keep a few stale strings (Reset all clears them). Rejected:
    path-based keys (a rename would still break them, and POV/location columns key by name today).
  - Status: **Confirmed 2026-12-29**

- [x] **ADR-5 The Anvil's section collapse moves to the layout record; `CollapseStore` stays for the
  Navigator.** `AnvilView` stops using `CollapseStore` (`_collapse` and its three `isCollapsed("main", …)`
  calls). The Timeline Rail uses `collapsed` of `("timeline", scope, "rail")` and Plotlines uses
  `("plotlines", scope, "groups")`; Board collapse is its own `collapsed` set under `("board", scope,
  groupBy)`, so the `act:N` collision between Rail sections and Board act columns cannot occur. The
  Workbench keeps the transient store (`SidebarView` uses surface `"navigator"`; PRD Won't).
  - Rationale: a replacement, not an adapter: an adapter would keep two stores for one fact and still
    need the view and grouping the store does not know. The class is 34 lines and has one remaining user.
  - Trade-offs: `CollapseStore` and its test remain for the Navigator, so the repo keeps two collapse
    mechanisms until the Navigator is given one (outside this spec). A `data-sf-section-toggle` click now
    saves `data.json`. Rejected: an adapter class implementing `CollapseStore`'s interface over the
    record.
  - Status: **Confirmed 2026-12-29**

- [x] **ADR-6 A collapsed Board column is a strip without cards that stays a drop target; drops announce
  through a new optional `Draggable.describeDrop`.** The strip keeps `data-sf-col-key`, so the existing
  `elementFromPoint` → `closest` → column lookup and `moveTo` need no change; an unknown-stage strip also
  carries `data-sf-col-unknown`, and `computeDrop` refuses `role === "unknown"` from the model, so a
  collapsed unknown column never becomes a drop target (W2); its cards are
  not rendered (not in the accessibility tree, no Tab stops); its count comes from `column.scenes`. A
  pointer drop announces nothing today, so the strategy supplies text through `describeDrop`, which the
  handler reads before the write and speaks after it succeeds (the ADR-10 rule `describeKeyMove` follows).
  `describeKeyMove` adds ", collapsed" for a collapsed target. Hidden columns are omitted from the DOM,
  not `display: none`.
  - Rationale: F7 needs the drop and an announcement; the only contract change is one optional hook, no
    behaviour change for any existing strategy.
  - Trade-offs: after a move into a collapsed column the card disappears and focus falls to the board
    (as after any redraw today); the announcement is the feedback. Rejected: auto-expanding on drag-over
    (layout jumps under the pointer), refusing drops on strips (breaks the PRD).
  - Status: **Confirmed 2026-12-29**

## Quality Requirements

- **Correctness**
  - `applyLayout`, property test over random models and layouts: the output holds exactly the input items
    (none lost, none duplicated); fixed items are never hidden; `order` never changes a non-reorderable
    view; unmentioned items follow ordered ones in model order; `allHidden` and `lastShownKey` agree
    with the marks.
  - `normalizeViewLayouts`: never throws on arbitrary JSON; output is idempotent; every output field is
    in `LAYOUT_FIELDS`; no key survives that a prototype read could confuse (`__proto__`, `constructor`).
  - Hidden counts use distinct scenes (W1, W7 as unit cases).
  - A hidden or refused column is never written to: asserted on `CommitEntry[]` for every column pair,
    with a hidden column in the middle, and with the layout changed between arm and drop.
- **No writes (PRD F9):** a spy on `processFrontMatter`, `vault.modify` and the journal over the full
  action set (hide, show, move, collapse, expand, Show all, Reset layout, Reset all) records zero calls,
  and `data.json` differs only in `settings.viewLayouts`. ↶ ↷ state is unchanged.
- **Parity (CON-6):** with an empty record every existing renderer, model and Anvil test stays green;
  the changed ones are listed under test MOD in the Directory Map, and change on purpose.
- **Accessibility:** every control is a native input or button with a name; the checklist row announces
  "Draft, 3 scenes, shown"; the strip is one button with `aria-expanded`; no meaning by colour alone;
  panel controls and the chevron are at least 44 px high and wide under `body.is-mobile`; collapse
  animation is off under `prefers-reduced-motion` (CSS guard test).
- **Contrast:** chip, note, panel text and strip label use `--text-normal` or `--text-muted` on theme
  backgrounds (4.5:1 or more, both default themes; checked in the L1 mockup pass).
- **Persistence:** a round trip (set → serialise → `normalizeSettings` → get) is identical for every
  view and grouping, including Rail and Plotlines collapse; a failed save shows one Notice and leaves
  the on-screen change.
- **Mutation check:** each new test is shown to fail against the mutation it guards (CLAUDE memory rule),
  for example: remove the `hidden` skip in `neighbour()`; derive `new act` from the visible columns; count
  scenes instead of distinct scenes; drop the `unknown:` prefix; let `moveItem` accept Status; drop `data-sf-col-unknown` from the collapsed strip; drop the model-side
  `role === "unknown"` refusal in `computeDrop`; `showAll` clearing stale keys; a count of scene appearances
  instead of distinct paths (`[[Heist]]` plus `[[Heist|H]]`).
- **Test count:** about 24 test files (17 new); no performance test.

## Acceptance Criteria

| PRD | System criterion |
|---|---|
| F1 button | THE SYSTEM SHALL draw one layout button in the Board, Timeline (swimlane mode), Plotgrid and Plotlines bars, and none in Timeline Rail mode |
| F1 bars | THE SYSTEM SHALL draw a control bar on the Plotgrid and Plotlines tabs and hide it on the other tabs |
| F1 list | WHEN the button is activated, THE SYSTEM SHALL open a panel listing every item of the current scope and grouping with a checkbox, label and scene count, fixed items disabled with a reason |
| F1 live | WHEN a checkbox changes, THE SYSTEM SHALL redraw the view at once, keep the panel open and announce the change |
| F1 last | WHILE exactly one hideable item is shown, THE SYSTEM SHALL disable its checkbox and the menu's Hide with "At least one stays visible" |
| F1 reset | WHEN Reset layout is chosen, THE SYSTEM SHALL return hidden, order and collapsed of that view, scope and grouping to default and touch nothing else; IF the layout is already default, THEN it SHALL change nothing and say so |
| F1 show all | WHEN Show all is chosen, THE SYSTEM SHALL clear the `hidden` keys of items present now, keep stale hidden keys, `order` and `collapsed` |
| F2 hide | WHEN a Board column is hidden, THE SYSTEM SHALL omit it from the DOM, keep it in the model array, and neither accept a drop on it nor land a ←/→ move on it |
| F2 fixed | THE SYSTEM SHALL never hide or reorder the `none` and `new` columns |
| F2 new act | WHEN "+ New act" is used with an act hidden, THE SYSTEM SHALL number the new act after the highest act in the model, hidden or not |
| F2 empty | IF every scene sits in hidden columns, THEN THE SYSTEM SHALL draw the visible and fixed columns and the chip, not "No scenes in scope" |
| F3 lanes | WHEN lanes, plotline columns or groups are hidden, THE SYSTEM SHALL not draw them and SHALL keep every scene row; a scene only in hidden lanes is drawn in none |
| F4 store | THE SYSTEM SHALL store a non-default layout under view, scope key and grouping, and delete the entry when the layout equals the default |
| F4 stale | IF a stored key matches no item, THEN THE SYSTEM SHALL ignore it without error and keep it, so the item is hidden again if it returns |
| F4 unseen | WHEN an item is not named by the layout, THE SYSTEM SHALL show it after the ordered items in natural order and before the fixed items |
| F4 damaged | IF stored layouts are old, newer or damaged, THEN THE SYSTEM SHALL load the readable parts and ignore the rest without an error |
| F4 save | IF saving a layout fails, THEN THE SYSTEM SHALL keep the change on screen and show a notice |
| F4 sections | WHEN a Rail or Plotlines section is collapsed, THE SYSTEM SHALL store it per scope, and SHALL not count it as hidden |
| F5 count | WHEN items are hidden, THE SYSTEM SHALL show "· N hidden" in the button text and accessible name; WHEN none are hidden, it SHALL show no count |
| F5 chip | WHEN hidden Board columns hold scenes, THE SYSTEM SHALL show a chip with the hidden column count and the distinct scene count, opening the panel; IF they hold none, THEN no chip |
| F5 note | WHEN hidden lanes or groups leave scenes shown nowhere, THE SYSTEM SHALL show a note with the distinct scene count and SHALL not move the scenes |
| F5 live | WHEN an outside edit moves a scene into a hidden column, THE SYSTEM SHALL update the counts at the next redraw |
| F6 order | WHEN an item is moved, THE SYSTEM SHALL redraw in the new order, keep focus on the moved control and announce "<item> moved to position n of m" |
| F6 status | WHILE the Board is grouped by Status, THE SYSTEM SHALL offer no move control and SHALL keep the FileClass order, even for a stored `order` |
| F6 tail | THE SYSTEM SHALL keep the neutral lane or "Unassigned" group after the movable items |
| F6 write | THE SYSTEM SHALL change no scene's `order` when columns are reordered |
| F7 strip | WHEN a column is collapsed, THE SYSTEM SHALL draw one button with dot, vertical label and count, `aria-expanded="false"`, and no cards |
| F7 drop | WHEN a card is dropped on a collapsed column, THE SYSTEM SHALL write as for any column and, after the write succeeds, announce "Dropped in <label>, collapsed" |
| F7 fixed | THE SYSTEM SHALL allow `none` to collapse and SHALL not allow `new` to collapse |
| F7 both | WHEN a column is both hidden and collapsed and is shown again, THE SYSTEM SHALL draw it collapsed |
| F8 lanes | WHEN swimlanes are grouped by Character, THE SYSTEM SHALL draw a lane for each distinct `characters` link, once per scene per character, "No characters" last, an unresolved link as a flagged lane, and SHALL not add the POV |
| F9 | WHEN any layout action runs, THE SYSTEM SHALL write no note, `order`, `longform.scenes`, FileClass or journal entry |
| F10 keys | WHEN the panel is open, THE SYSTEM SHALL move focus in, visit rows then Show all and Reset layout by Tab, and on Esc close and focus the button |
| F10 phone | WHERE the app is mobile, THE SYSTEM SHALL draw the panel as a sheet with 44 px targets and always show the collapse chevron and "…" button |
| F10 motion | WHERE reduced motion is set, THE SYSTEM SHALL not animate a collapse |
| F11 menu | WHEN a Board column's "…" is opened, THE SYSTEM SHALL offer Hide, Collapse or Expand, Move left and Move right, without Move for Status or fixed columns and without Hide for fixed columns |
| F12 reset all | WHEN "Reset all view layouts" is confirmed, THE SYSTEM SHALL clear every `viewLayouts` entry, keep group-by and swimlane choices, redraw open Anvils and write no note; WHEN cancelled, nothing changes |

## Risks and Technical Debt

### Known Technical Issues

- `_saveOperational` only logs a failed save. Layouts need a Notice, so they get their own save path
  (`_saveLayouts`); the other operational settings keep their behaviour (no scope creep).
- `swimlaneGrid`'s lane list is built from scenes only, so a lane with no scene never exists, and a
  Plotgrid column for a plotline note with no scenes does (it comes from `resolvePlotlineScope`). The
  panel therefore lists empty plotline columns with count 0 but never an empty lane. Both are as today.
- Obsidian Sync may or may not carry `data.json` between devices (unverified, spec 009 OQ-2): layouts may
  follow or not; tolerated stale keys make both safe.

### Technical Debt

- `AnvilView.ts` is 1892 lines and gains about 240. The panel, the adapters and the record logic live in
  new modules precisely so the host grows by wiring only; a later spec could move the bar construction out.
- Two collapse mechanisms remain: the layout record (Anvil) and the transient `CollapseStore`
  (Navigator). Giving the Navigator persistence is outside this spec.
- The swimlane picker's option list is hand-written in `AnvilView.onOpen`; this spec builds it from
  `SWIMLANE_KEYS` plus a label table, which removes one duplicate list.
- `hiddenNamesList.ts` and the panel share `placeFixed`; the Board `…` menu uses the real `Menu`, the panel
  does not, a deliberate split (ADR-3).

### Implementation Gotchas

- **Unknown columns and keys.** A column of role `unknown` shares its `BoardColumn.key` with the list
  column of the same name. Layout keys must use `boardKey()` everywhere (adapter, panel model, menu caps,
  actions), never `column.key`, or W5 breaks. One helper, one test.
- **Hidden columns must stay in the array handed to `makeBoardDraggable`**, and `neighbour()` must test
  `hidden`; `newColumnValue`, `promptChapter` and the empty-state check read the full array.
- **`ownIdx`** in the strategy is the card's own column, which is never hidden (its cards are drawn); a
  collapsed own column has no drawn cards, so no drag starts from it.
- **Native controls and the Anvil's routers.** `isActivationKey` skips `INPUT`, `SELECT`, `TEXTAREA` and
  `BUTTON`; the panel, chevron, strip and "…" buttons are native, so Space and Enter work. The panel must
  not use `role="button"` divs. Section headers (role button divs) still go through the marker router.
- **Fixed positioning.** A `position: fixed` element inside a workspace leaf is relative to the leaf, not
  the viewport (spec 018 lesson): use `placeFixed`, and assert placement in the live journey, not only
  content. On mobile the sheet is `position: fixed` to the bottom with CSS only, no measurement.
- **`hidden` attribute.** Do not use `el.hidden` on a class that sets `display` (troubleshooting
  2026-12-02). The new bars toggle a `--hidden` class like the existing two; the strip and chip are
  created or not created, never hidden.
- **`Menu` mock.** The repo mock has `setTitle`, `setIcon`, `setDisabled`, `onClick`, `addItem`,
  `addSeparator`; the real `MenuItem` also has `setChecked` and more. `boardColumnMenu` uses only the
  shared members, and `typecheck:mock` guards it. A disabled item cannot carry a reason line, so the reason
  is in the title: "Hide (at least one stays visible)".
- **Own-key reads.** `Object.hasOwn` is outside the build's ES2020 lib; use
  `Object.prototype.hasOwnProperty.call`.
- **Swimlane grid.** `--sf-sw-cols` is computed from `lanes.length`, so the filtered grid adapts; the
  early "No scenes to place." test (`actRows.length === 0 && lanes.length === 0`) must run on the filtered
  grid only for the allHidden fallback, never to hide the rows of a view whose lanes are all hidden.
- **Section toggles and the scope.** The Rail and Plotlines share the `data-sf-section-toggle` marker; the
  grouping for the write is `"rail"` or `"groups"` from the current tab, not from the element.
- **`GroupKind` consumers.** Adding `"character"` must be checked in `dotColor`, `renderSwimlane`'s lane
  class mapping and any `switch` over `GroupKind` (exhaustiveness under `typecheck`).
- **Reset all and open Anvils.** `resetViewLayouts` must call `refreshLayouts()` on every Anvil leaf, as
  `setWrittenFrom` does for the Navigator; an open panel is closed first.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Item | A Board column, a Timeline lane, a Plotgrid plotline column or a Plotlines group | PRD Terms |
| Hidden | Not drawn, not a drop target, not reached by ←/→; its scenes stay in scope and unchanged | F2, F3 |
| Collapsed | A Board column drawn as a strip (still a drop target); a Rail or Plotlines section drawn closed | F7, F4-11 |
| Fixed item | A Board "No …" or "+ New …" column: neither hidden nor reordered | F2 |
| Layout | One view's hidden set, order and collapsed set for one scope and one grouping | ADR-2 |
| Natural order | The order the model builds: FileClass order for Status, numeric acts, natural chapters, names for POV, location and lanes | Rule 6 |
| Scenes shown nowhere | Distinct scenes all of whose lanes or groups are hidden | F5-3 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| layout step | `applyLayout`: the one pure transform from a model's items and a layout to display order and marks | ADR-1 |
| adapter | A function in `layoutViews.ts` that calls `applyLayout` for one view and returns its renderer's input, a `PanelModel` and a `LayoutSummary` | ADR-1 |
| movable / tail / fixed | The three item kinds | Complex Logic |
| `boardKey` | The layout key of a Board column; `unknown:` + key for role `unknown` | ADR-4 |
| `allHidden` | Every hideable item is hidden by a stale layout; the view shows "Show all" | Error Handling |
| `describeDrop` | Optional `Draggable` hook: the text announced after a drop's write succeeds | ADR-6 |
| `placeFixed` | The fixed-position placement with the leaf-origin correction, extracted from `hiddenNamesList` | Panel |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `AnvilViewOpts.layouts` | `{ get, set }` over `PluginSettings.viewLayouts` | Integration Points |
| `viewLayouts` | The settings record: view → scope key → grouping key → `{ order, hidden, collapsed }` | Data Storage Changes |
| `LAYOUT_FIELDS` | Per (view, grouping) list of allowed fields; the normaliser's and `applyLayout`'s guard against a stored Status order | ADR-2 |
| `PanelModel` / `PanelActions` | The data the panel draws and the callbacks it calls | `layoutPanel.ts` |
| `_layoutAction` | The one `AnvilView` entry for toggle, move, collapse, Show all and Reset layout | Primary Flow |

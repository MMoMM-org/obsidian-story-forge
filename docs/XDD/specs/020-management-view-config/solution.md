---
title: "Management views follow the scene status vocabulary of the FileClass (#15)"
status: approved
version: "1.3"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user**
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
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files (N/A: no database; keys checked against schema/scene.json, PluginSettings and the current code)
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Output Schema

### SDD Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | Spec identifier (NNN-name format) |
| architecture | ArchitectureSummary | Yes | Architecture overview |
| sections | SectionStatus[] | Yes | Status of each SDD section |
| adrs | ADRStatus[] | Yes | Architecture decision statuses |
| validationPassed | number | Yes | Validation items passed |
| validationPending | number | Yes | Validation items pending |
| nextSteps | string[] | Yes | Recommended next actions |

### ArchitectureSummary

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| pattern | string | Yes | Selected architecture pattern |
| keyComponents | string[] | Yes | Main system components |
| externalIntegrations | string[] | No | External services integrated |

### SectionStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | string | Yes | Section name |
| status | enum: `COMPLETE`, `NEEDS_DECISION`, `IN_PROGRESS` | Yes | Current state |
| detail | string | No | What decision is needed or what's in progress |

### ADRStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string | Yes | ADR identifier (e.g., ADR-1) |
| name | string | Yes | Decision name |
| status | enum: `CONFIRMED`, `PENDING` | Yes | Confirmation state |

---

## Constraints

- **CON-1 Platform.** Obsidian plugin, TypeScript strict; DOM through `createDiv` / `createSpan`, no
  `innerHTML`; popout-safe (`ownerDocument`). Tests: vitest + jsdom against
  `test/__mocks__/obsidian.ts`, which must match `obsidian.d.ts`. Desktop and mobile.
- **CON-2 Invariants.** Story data lives in frontmatter only. The stage list lives in the scene
  FileClass only: the plugin reads it and never writes it, and keeps no copy in `data.json`.
  `writtenFrom` and `timelineSwimlaneBy` are operational state in plugin data. Opening, drawing or a
  list change writes no note; only a drag, a ←/→ move or a confirmed prompt writes (clicks never
  mutate).
- **CON-3 Signed-off mockups.** `mockups.html` M1–M10 was signed off on 2026-12-26 with P1–P6 as
  recommended, and is the visual contract:
  - P1: badge B, a coloured dot plus `--text-muted` text;
  - P2: columns not in the list are dashed and carry "· not in the list"; their badges have a dashed
    ring and an italic "?";
  - P3: Plotgrid cells take the stage colour;
  - P4: `idea` is a filled grey dot, custom stages a hollow ring;
  - P5: no outline and a not-allowed cursor over a column not in the list;
  - P6: its own "Scene stages" group after Vault folders.

  Also signed off with it: the Navigator tally in list order (M6). M7e (the source texts for a folder
  claim, several claimants and a values source Story Forge cannot read) and the amended M7c text were
  added after the validation and acknowledged on 2026-12-26. Any divergence is raised before coding.
- **CON-4 Default parity, with deliberate changes.** With the shipped `fc-scene.md`, or with no scene
  FileClass, the views keep their columns, order, cards and behaviour. These changes are deliberate,
  and their tests change on purpose:
  - one colour system: the `done` dot and badge match, and the outline, draft and revised hues shift
    (ADR-3);
  - badges are a coloured dot plus muted text instead of coloured text (P1);
  - the Plotgrid cell's status takes the stage colour instead of the plotline colour (P3);
  - the "No status" column draws no dot (M2);
  - the Navigator no longer counts the stray `written`, and its tally reads in list order (ADR-5, M6);
  - scene `status` values are trimmed, and numbers and booleans are shown as text (ADR-8). A scene
    whose value had stray spaces or was a number moves from "No status" into a column.
- **CON-5 Longform (ADR-0004).** Stages and the swimlane choice are not Longform's. Order writes stay
  in spec 019's `placeInColumn` + `renumberTracked` + `_writeCard` seam, unchanged.
- **CON-6 No schema change.** `schema/scene.json` keeps its six stages; they remain the generated
  `fc-scene.md` values and the fallback list.

## Implementation Context

### Required Context Sources

#### Documentation Context

```yaml
- doc: docs/XDD/specs/020-management-view-config/requirements.md
  relevance: HIGH
  why: "F1–F6, business rules, edge cases this design traces to"
- doc: docs/XDD/specs/020-management-view-config/mockups.html
  relevance: HIGH
  why: "Signed-off visual contract M1–M10, P1–P6 (CON-3)"
- doc: docs/XDD/specs/020-management-view-config/research.md
  relevance: HIGH
  why: "Where the vocabulary is encoded today (§2), unknown-status behaviour (§3), Storyline (§8)"
- doc: docs/XDD/specs/019-kanban-group-by/solution.md
  relevance: HIGH
  why: "GROUPINGS / boardModel / BoardColumn, ADR-2 keys, ADR-3 removal, ADR-5 per-scope settings, ADR-8 order seam"
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: MEDIUM
  why: "FileClass cache (generation, subscribe), ADR-31 firewall around FileClass parsing"
- doc: docs/XDD/specs/013-declarative-settings/solution.md
  relevance: MEDIUM
  why: "Declarative SettingsTab; drawn rows (`render`) for anything not a flat scalar"
- doc: docs/XDD/adr/0004-longform-integration.md
  relevance: LOW
  why: "CON-5: no interaction, order seam untouched"
```

#### Code Context

```yaml
- file: src/fileclass/fileClassVault.ts
  relevance: HIGH
  why: "FileClassSource/FileClassCache: lookup, nameFor, subscribe; classesIn, claimedName, classFile, listOf, stripHash to reuse"
- file: src/fileclass/fileClassReader.ts, src/fileclass/fileClassTypes.ts
  relevance: HIGH
  why: "resolveFileClassChain (base first); parseValues reads options.valuesList only, no trim, keeps ''"
- file: src/editor/fieldModel.ts
  relevance: MEDIUM
  why: "Chain rule (line 192): the first declaration of a field name wins, base first, values or not"
- file: src/workspace/boardGrouping.ts
  relevance: HIGH
  why: "STATUS_VOCAB :35, BoardColumn.color :60, GROUPINGS.status :141-150, groupField :271"
- file: src/workspace/renderKanban.ts
  relevance: HIGH
  why: "makeBoardDraggable :143, neighbour() :170, fieldEntry groupField calls :180/:185, renderKanban :308, column dot :323, cardStatus :363, badge :400"
- file: src/workspace/interactionHandler.ts
  relevance: HIGH
  why: "An armed drag keeps the strategy bound at render time (:428-436); the handler outlives renders (AnvilView :599)"
- file: src/workspace/renderShared.ts
  relevance: HIGH
  why: "statusSlug, appendStatusBadge :38, STATUS_COLUMN_COLORS / statusColumnColor :51-62 (removed)"
- file: src/workspace/renderTimeline.ts, src/workspace/renderPlotgrid.ts
  relevance: HIGH
  why: "Badge calls :76, :225; Plotgrid cell status :186-191 (modifier class without CSS; colour from --sf-pg-col-color)"
- file: src/workspace/renderNavigator.ts, src/views/SidebarView.ts
  relevance: HIGH
  why: "WRITTEN :59, progress and tally label :133-142; _onFileClassesChanged :487 → _onSubjectChanged; _renderNavigatorTab :1683"
- file: src/workspace/sceneMapper.ts
  relevance: MEDIUM
  why: "fmString :22 — no trim, list/number/boolean → ''; status at :90"
- file: src/workspace/workspaceModel.ts
  relevance: MEDIUM
  why: "cardAnnouncement :321, statusTally :225, SwimlaneKey type :469"
- file: src/anvil/AnvilView.ts
  relevance: HIGH
  why: "isSwimlaneKey :335 (private), _swimKeyByScope :350, board opts :496, tlkey change :548, _syncToggle :807, _renderTimeline :1359, BoardContext :1390, chapter board :1435 and groupField :1444, fileClasses.subscribe → _reconcile :675"
- file: src/types/index.ts, src/main.ts
  relevance: HIGH
  why: "PluginSettings, normalizers, boardGroupBy wiring main.ts:270-285 (the pattern to copy), saveSettings :659"
- file: src/settings/SettingsTab.ts
  relevance: HIGH
  why: "getSettingDefinitions groups (Vault folders :339); drawn rows; LibraryDeps.fileClasses is FileClassSource (:84)"
- file: styles.css
  relevance: HIGH
  why: ".sf-tl-st and its --draft/--outline/--written/--final/--revised rules :2862-2880, mobile .sf-tl-st :3546/:3597, .sf-pg-cell-status :3815, .sf-kb-col-dot"
- file: test/workspace/*.test.ts, test/anvil/AnvilView.m6.test.ts
  relevance: MEDIUM
  why: "Tests that change on purpose (see Quality Requirements, Parity)"
```

### Implementation Boundaries

- **Must preserve:**
  - spec 019's Board under every grouping, its keys (`status:<value>`, `none`), `data-sf-status` on
    list columns and `data-sf-status=""` on "No status" (asserted in `renderKanban.test.ts` and
    `renderKanban.groupBy.test.ts:135`), and the
    drag/undo behaviour (one commit and one undo step per move);
  - the editor pane's own handling of status values (`fieldControls.ts` "(not in list)");
  - the order seam (CON-5);
  - the interaction handler's contract (the Board strategy gains a live check, not a new hook);
  - the Plotlines tab's plain status trail (`renderPlotlines.ts:64`), which is not one of the PRD's
    five surfaces.
- **Can modify:** `STATUS_VOCAB`'s role (fallback only), `GROUPINGS.status`, `BoardColumn`,
  `BoardContext`, `KanbanDeps`, `renderCard`, `renderShared` status helpers, the badge and dot CSS,
  `NavigatorData`, `PluginSettings`, `FileClassSource` (two new methods), `FileClassField` (one new
  optional member), the Anvil Timeline bar wiring, `SidebarView`, `mapSceneRow` status mapping.
- **Must not touch:** any FileClass file, `schema/*.json`, the vault helper scripts
  (`infra/Scripts/scene-status-*.js`), Longform keys.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
  Writer((Writer)) -->|edits status values| FC[(Scene FileClass<br/>fc-*.md)]
  FC -->|metadataCache| Cache[FileClassCache]
  Cache -->|subscribe| AV[AnvilView]
  Cache -->|subscribe| SV[SidebarView / Navigator]
  Cache --> ST[SettingsTab: Scene stages]
  AV -->|sceneStages| SS[sceneStages]
  SV -->|sceneStages| SS
  ST -->|sceneStages| SS
  Writer -->|drag / ←→| AV
  AV -->|commitMany| Notes[(Scene notes)]
  ST -->|writtenFrom| Data[(data.json)]
  ST -->|Open FileClass| WS[workspace.openLinkText]
  AV -->|timelineSwimlaneBy| Data
  SV -->|writtenFrom read| Data
```

#### Interface Specifications

```yaml
inbound:
  - name: "Scene FileClass"
    type: vault file, read through FileClassCache (metadataCache frontmatter)
    data_flow: "first status declaration → options.valuesList → ordered stage list; change → subscribe callback"
  - name: "Board drag / ←→"
    type: InteractionHandler (spec 007 ADR-15), unchanged contract
    data_flow: "card + target column → CommitEntry[]; [] for a target not in the current list"
  - name: "Settings: Counts as written from"
    type: dropdown in a drawn settings row
    data_flow: "stage name → settings.writtenFrom → saveSettings → refreshNavigator"
  - name: "Timeline: Group swimlanes by"
    type: select.dropdown.sf-ws-tlkey-select (exists)
    data_flow: "SwimlaneKey per scope → settings.timelineSwimlaneBy → saveSettings"
outbound:
  - name: "Scene frontmatter"
    type: processFrontMatter via commitMany (unchanged)
    data_flow: "status (a value of the current list only) or removal, plus order"
  - name: "Open FileClass"
    type: app.workspace.openLinkText(path, "", false)
    data_flow: "the path of the FileClass that supplied the status field"
data:
  - name: "Plugin data"
    type: data.json (Plugin.saveData)
    data_flow: "writtenFrom: string | null; timelineSwimlaneBy: Record<scopeKey, SwimlaneKey>"
```

### Cross-Component Boundaries (if applicable)

- `sceneStages` is the only place that interprets FileClass content for stages. It goes through
  `resolveFileClassChain`, `FileClassField` and `FileClassSource`, so the ADR-31 firewall holds: raw
  FileClass shapes stay in `src/fileclass/`.
- `boardGrouping`, `stageStyle`, `writtenStages` and `orderedTally` stay pure: no DOM, no `App`.
- The interaction handler stays view-agnostic. Refusing targets is the Board strategy's job, done by
  returning `[]`.

### Project Commands

```bash
npm run build         # tsc check + esbuild production build
npm test              # vitest unit tests
npm run lint          # eslint (obsidianmd rules) + stylelint
npm run typecheck     # tsc --noEmit
npm run test:live     # live journey against the test vault (host only; docs/live-testing.md)
```

## Solution Strategy

- **Architecture pattern: one derived value, read on every render.** The stage list is not state. It
  is a pure function of the FileClass source, the scene tag and the scene notes,
  `sceneStages(…)`, which every consumer calls when it draws:
  - the Anvil (Board, Timeline, Plotgrid);
  - the Workbench Navigator;
  - the settings group.

  Change notification already exists: the FileClass cache's `subscribe`, plus a redraw. There is no
  store, no copy and no sync, so the list cannot drift (one fact, one place).
- **The same rule as the editor.** The scene FileClass is found by tag, then by folder, as the editor
  finds a note's FileClass, with the same exact tag match. The first `status` declaration along its
  chain decides, as in the editor. `classesIn` is sorted by path, so the editor's `claimedName` and
  `claimants` see the same order. The editor and the views therefore agree, except for a scene note
  that declares its own `fileClass:` key (ADR-1 trade-off).
- **Presentation from one helper.** `stageStyle(status, stages)` decides, in one place, how any
  surface marks a stage: its colour class, and whether it is in the list. CSS turns the class into one
  custom property, `--sf-st-color`, built from theme variables. The hex map and the per-surface badge
  colour rules go away.
- **The Board learns "not in the list" through the grouping table.** An optional `GroupingSpec` hook
  classifies a value as outside the fixed list, and only Status declares it. `boardModel` emits
  those values as `role: "unknown"` columns. The drag strategy refuses them as targets and checks
  every target against the list current at drop time. Nothing outside the table checks for Status by
  name (spec 019 ADR-1 kept).
- **Operational settings follow spec 019's pattern.** `timelineSwimlaneBy` copies `boardGroupBy`.
  `writtenFrom` is one nullable string with a pure fallback rule.
- **Justification:** the editor already follows the FileClass. Feeding the views the editor's own
  rule closes the disagreement with the fewest moving parts, and keeps every PRD rule in a pure,
  testable function.
- **Key decisions:** ADR-1 to ADR-9 below, confirmed 2026-12-21, amended on 2026-12-26 after the
  validation.

## Building Block View

### Components

```mermaid
graph TD
  FCC[FileClassSource: claimants, pathOf<br/>fileClassVault.ts] --> SS[sceneStages<br/>sceneStages.ts]
  FCR[FileClassField.valuesSource<br/>fileClassReader.ts] --> SS
  ET[scene tag<br/>EntityTagRegistry, unchanged input] --> SS
  SS --> AV[AnvilView]
  SS --> SV[SidebarView.refreshNavigator]
  SS --> STR[SettingsTab: Scene stages group]
  AV --> BM[boardModel / GROUPINGS.status<br/>boardGrouping.ts]
  AV --> RK[renderKanban + makeBoardDraggable]
  AV --> RT[renderTimeline]
  AV --> RP[renderPlotgrid]
  RK --> STY[stageStyle / appendStatusBadge<br/>renderShared.ts]
  RT --> STY
  RP --> STY
  SV --> WS[writtenStages<br/>sceneStages.ts]
  STR --> WS
  SV --> RN[renderNavigator + orderedTally]
  AV --> SET[(settings.timelineSwimlaneBy)]
  STR --> SET2[(settings.writtenFrom)]
  SM[mapSceneRow: status as text] --> AV
  SM --> SV
```

Responsibility matrix (each PRD requirement → exactly one owner):

| Component | Owns | PRD |
|---|---|---|
| `FileClassSource.claimants` / `pathOf` | Which FileClasses claim the scenes (by tag, then by folder), sorted by path; a FileClass's path by name | F1 (which list), F6 (source path) |
| `sceneStages` | The rule over the claimants and the chain; the trimmed, non-empty, de-duplicated stage list; its source and reason | F1 (list, fallback, trim/dedupe), F6 (source) |
| `GROUPINGS.status` + `boardModel` | Board columns under Status: list columns (empty ones too), columns not in the list by name, then "No status"; every scene exactly once | F1 (columns), F2 (columns, disappear when empty, No status), Rule 5, Rule 6 |
| `makeBoardDraggable` (renderKanban) | Refusing a drop or key move into a column not in the current list; same-column reorder; ←/→ order; the live check at drop time | F1 (←/→ order), F2 (drops), Rule 3, edge case mid-drag |
| `stageStyle` + `appendStatusBadge` + `styles.css` stage tokens | The colour class of a stage on every surface; the "not in the stage list" marking (class, "?", title, accessible text) | F2 (badge marking), F3 |
| `mapSceneRow` | A scene's `status` as text: trimmed; number and boolean as text; a list's first usable entry | Rule 2 (trim), PRD edge case (list value) |
| `writtenStages` | The set of stages that count as written, with the fallback rule and its reason | F4 (threshold, default, fallback) |
| `renderNavigator` (+ `orderedTally`) | Drawing progress from a given written set; the tally including values not in the list, in list order then by name (M6) | F2 (Navigator), F4 (progress) |
| SettingsTab "Scene stages" group (`sceneStagesRows.ts`) | The "Stages" row (list, source line, Open FileClass) and the "Counts as written from" row (dropdown, fallback note) | F4 (setting), F6 |
| `PluginSettings.writtenFrom` / `timelineSwimlaneBy` + normalizers + `main.ts` wiring | Storing the two choices | F4 (stored), F5 (stored) |
| AnvilView Timeline bar | Reading and writing the per-scope swimlane key | F5 |
| AnvilView `_reconcile` (exists) | Redrawing the Board, Timeline and Plotgrid when the FileClass changes | F1 (no restart, Anvil) |
| SidebarView `refreshNavigator()` | Redrawing the Navigator when the FileClass or the threshold changes, also with no subject note | F1 (no restart, Navigator), F4 (follows the setting) |
| `commitMany` (unchanged) and the view redraws | Writing nothing outside a drag, a key move or a prompt | F1 (no write), F4 (no write), Rule 4 |

### Directory Map

```
src/
├── fileclass/
│   ├── fileClassVault.ts     MOD  FileClassSource + claimants(sceneTag, scenePaths) and pathOf(name) (ADR-1);
│   │                              classesIn sorted by path (the editor's claimedName gets the same order)
│   ├── fileClassTypes.ts     MOD  FileClassField.valuesSource?: string (options.sourceType)
│   └── fileClassReader.ts    MOD  read options.sourceType into valuesSource
├── workspace/
│   ├── sceneStages.ts        NEW  sceneStages(), SceneStages, StageSource, StageFileClasses, writtenStages(),
│   │                              WrittenStages, FORGE_STAGES
│   ├── boardGrouping.ts      MOD  STATUS_VOCAB = FORGE_STAGES (fallback only); BoardColumn.role += "unknown";
│   │                              color → stageClass; GroupingSpec.isKnown?; groupField(groupBy, stages, value?)
│   ├── renderKanban.ts       MOD  KanbanDeps.stages (live getter); cardStatus/renderCard take stages; unknown column
│   │                              header + attrs; no dot on "none"; neighbour() skips unknown columns; live check
│   ├── renderShared.ts       MOD  FORGE_STAGE_TONES, stageStyle(), appendStatusBadge(parent, status, stages, extraCls?);
│   │                              STATUS_COLUMN_COLORS / statusColumnColor removed
│   ├── renderTimeline.ts     MOD  pass stages to appendStatusBadge (2 call sites)
│   ├── renderPlotgrid.ts     MOD  cell status through appendStatusBadge(…, "sf-pg-cell-status"); cell aria
│   ├── renderNavigator.ts    MOD  WRITTEN removed; NavigatorData.written + stages; orderedTally() (M6)
│   ├── sceneMapper.ts        MOD  statusText(): trim; number/boolean as text; first usable list entry
│   └── workspaceModel.ts     MOD  SWIMLANE_KEYS + isSwimlaneKey moved here from AnvilView.ts
├── anvil/AnvilView.ts        MOD  sceneStages per render; BoardContext; stages to Board/Timeline/Plotgrid;
│                                  swimlane key via options.timeline (persisted; in-memory map when absent)
├── views/SidebarView.ts      MOD  Navigator: stages + writtenStages + orderedTally; public refreshNavigator()
├── settings/SettingsTab.ts   MOD  "Scene stages" group after Vault folders, two drawn rows
├── settings/sceneStagesRows.ts NEW renderStagesRow(), renderWrittenFromRow(), source and fallback texts
├── types/index.ts            MOD  PluginSettings.writtenFrom, timelineSwimlaneBy + normalizers + defaults
└── main.ts                   MOD  timeline wiring; setWrittenFrom → saveSettings → refreshNavigator on each Workbench
styles.css                    MOD  .sf-st, .sf-st--<name>, .sf-st--neutral, .sf-st--unknown, .sf-st-q, --sf-st-color;
                                   .sf-kb-col--unknown, .sf-kb-col--refuse; .sf-pg-cell-status colour from the stage;
                                   .sf-tl-st--draft/--outline/--written/--final/--revised removed (.sf-tl-st kept as base)
test/workspace/sceneStages.test.ts               NEW
test/workspace/stageStyle.test.ts                NEW
test/workspace/orderedTally.test.ts              NEW
test/fileclass/fileClassVault.claimants.test.ts  NEW
test/settings/sceneStagesRows.test.ts            NEW
test/workspace/boardGrouping.test.ts, renderKanban*.test.ts, renderNavigator.test.ts, renderTimeline*.test.ts,
  test/styles/kanbanCardTouchStyles.test.ts, test/anvil/AnvilView.m6.test.ts,
  test/settings/pluginSettings.test.ts, test/settings/settingsGroups.test.ts   MOD  (Quality, Parity)
test/live/kanban.ts           MOD  a three-stage FileClass case; unknown column selectors (data-sf-col-unknown)
docs/anvil.md, docs/workbench.md, docs/getting-started.md  MOD  stages come from the scene FileClass; threshold
```

Unit test file names follow the existing `test/` layout; the plan may split them differently.
`sceneStages.ts` lives in `src/workspace/` beside the other pure view models. It touches FileClass
content only through `resolveFileClassChain`, `FileClassField` and `FileClassSource` (ADR-31).

### Interface Specifications

#### Interface Documentation References

```yaml
- name: FileClassSource / FileClassCache / resolveFileClassChain
  location: src/fileclass/fileClassVault.ts, src/fileclass/fileClassReader.ts (spec 008)
- name: GROUPINGS / boardModel / Draggable strategy
  location: src/workspace/boardGrouping.ts, src/workspace/renderKanban.ts (spec 019)
- name: InteractionHandler
  location: src/workspace/interactionHandler.ts (spec 007 ADR-15) — unchanged
- name: commitMany
  location: src/inspector/frontmatterWriter.ts (spec 007 ADR-14, spec 019 ADR-3) — unchanged
```

#### Data Storage Changes

```yaml
data.json (PluginSettings):
  writtenFrom:
    type: string | null
    default: null                      # null → default rule (revised if present, else last stage)
    normalize: non-empty trimmed string, else null
    write rule: a change in the dropdown stores the chosen stage name. A select fires no change for the
      option already shown, so the displayed fallback cannot be pinned by re-choosing it; accepted
      (choose another stage and back to pin it).
    read rule: writtenStages() decides; a stored name not in the list falls back (ADR-5)
  timelineSwimlaneBy:
    type: Record<string, SwimlaneKey>  # key = AnvilView._scopeKey ("none" | "book:<path>" | "plotline:<path>")
    default: {}                        # absent → "plotline" (today's default, PRD F5 corrected)
    normalize: drop entries whose value is not isSwimlaneKey; drop non-object
    write rule: choosing "plotline" deletes the scope's entry (the default is not stored)
    read rule: own keys only (hasOwnProperty.call), as boardGroupBy
```

No note, FileClass or schema changes. Older plugin versions ignore the two keys.

#### Internal API Changes

```ts
// fileclass/fileClassTypes.ts — ADR-1
export interface FileClassField {
  id: string; name: string; type: FieldType; values?: string[];
  /** options.sourceType as written (e.g. "ValuesList", "ValuesListNotePath", "ValuesFromDVQuery"); absent when none. */
  valuesSource?: string;
}

// fileclass/fileClassVault.ts — ADR-1 (on FileClassSource, so the settings tab, which holds a
// FileClassSource (LibraryDeps.fileClasses), can call them; FileClassCache extends it)
export interface Claim { name: string; path: string }
export interface Claimants {
  /** FileClasses whose tagNames contain the tag exactly (listOf + stripHash, case-sensitive, no child
   *  tags: the editor's claimedName match), sorted by path (code-unit order). */
  byTag: readonly Claim[];
  /** Only when byTag is empty: FileClasses whose filesPaths contain the folder of a scene note
   *  (`path.startsWith(folder + "/")`, as claimedName), sorted by path. */
  byFolder: readonly Claim[];
}
export interface FileClassSource {
  readonly lookup: FileClassLookup;
  nameFor(file: TFile): string | undefined;
  /** `scenePaths` is read only when no FileClass claims the tag. */
  claimants(sceneTag: string, scenePaths: () => readonly string[]): Claimants;
  /** The path of the FileClass called `name` (classFile rule), or undefined. */
  pathOf(name: string): string | undefined;
}

// workspace/sceneStages.ts (NEW) — ADR-1, ADR-5
/** The six `_forge` stages, in order: the fallback list (schema/scene.json). */
export const FORGE_STAGES: readonly string[]; // ["idea","outline","draft","revised","done","final"]

export type StageSource =
  | { kind: "fileclass"; name: string; path: string;       // the chain link that declares `status`
      claimedBy: "tag" | "folder"; claimant: string;       // the claiming FileClass (the chain's start)
      alsoClaimedBy: readonly string[];                    // other claimants of the same kind, by path
      sceneTag: string }                                   // the tag looked up (the claimant source line names it)
  | { kind: "builtin"; reason: "no-fileclass"; sceneTag: string }
  | { kind: "builtin"; reason: "no-status-values"; name: string; path: string }
  | { kind: "builtin"; reason: "unreadable-values-source"; name: string; path: string; valuesSource: string };

export interface SceneStages {
  /** Ordered, trimmed, empty entries dropped, de-duplicated (first occurrence wins); never empty. */
  stages: readonly string[];
  source: StageSource;
}

export type StageFileClasses = Pick<FileClassSource, "lookup" | "claimants" | "pathOf">;

/**
 * The scene stage list (ADR-1):
 * 1. claimant = claimants(sceneTag, scenePaths).byTag[0] ?? .byFolder[0]; none → FORGE_STAGES, no-fileclass.
 * 2. chain = resolveFileClassChain(claimant.name); the first field named "status", base first, decides
 *    (the editor's first-declaration rule, fieldModel.ts:192).
 * 3. In this order: valuesSource present and not "ValuesList" → FORGE_STAGES, unreadable-values-source;
 *    no status declaration, not Select / Cycle / Multi, or no values → FORGE_STAGES, no-status-values
 *    (name/path of the declaring link, or of the claimant when no link declares status).
 * 4. Values: trim, drop "", dedupe; nothing left → FORGE_STAGES, no-status-values.
 * Never throws.
 */
export function sceneStages(
  fileClasses: StageFileClasses | null,
  sceneTag: string,
  scenePaths: () => readonly string[],
): SceneStages;

export interface WrittenStages {
  threshold: string;
  written: ReadonlySet<string>;
  /** writtenFrom !== null && !stages.includes(writtenFrom). Never true for null. */
  fellBack: boolean;
  /** Which default rule picked the threshold when writtenFrom did not: "revised" or "last". */
  rule: "chosen" | "revised" | "last";
}
/**
 * The stages that count as written (ADR-5): the threshold and every later stage in `stages`.
 * Threshold = `writtenFrom` when it is in `stages`; else "revised" when present; else the last stage.
 */
export function writtenStages(stages: readonly string[], writtenFrom: string | null): WrittenStages;

// workspace/workspaceModel.ts — ADR-6 (moved from AnvilView.ts:335)
export const SWIMLANE_KEYS: readonly SwimlaneKey[]; // ["pov", "location", "plotline"]
export function isSwimlaneKey(v: unknown): v is SwimlaneKey;

// workspace/boardGrouping.ts — ADR-2
export const STATUS_VOCAB = FORGE_STAGES;        // kept as an alias for the fallback; no other reader
export interface BoardColumn {
  key: string; label: string; labelParts?: { head: string; beat: string };
  role: "value" | "unknown" | "none" | "new";    // + "unknown": a value outside the fixed list
  value: ColumnValue | null; scenes: SceneRow[]; unresolved?: boolean;
  /** Status "value" and "unknown" columns: the stage's classes from stageStyle; replaces `color`.
   *  Absent on "none" (no dot, M2) and on every other grouping (no dot, spec 019 P4). */
  stageClass?: string;
  // key for unknown: "status:<value>" (same scheme; values are disjoint from the list by construction)
}
export interface BoardContext { statuses: readonly string[]; characters: readonly Link[]; locations: readonly Link[]; }
interface GroupingSpec {
  // existing members unchanged (valueOf, fixedValues, compare, label, noneLabel, newLabel, …), except:
  // columnColor (boardGrouping.ts:93) is removed with BoardColumn.color; stageClass replaces it
  field: (statuses: readonly string[]) => FieldSpec;       // was a constant (boardGrouping.ts:75); status needs the list
  /** A value outside the fixed list → role "unknown". Absent → every value is known. Status only. */
  isKnown?: (v: ColumnValue, ctx: BoardContext) => boolean;
  /** Status only: the stage classes for a "value" or "unknown" column (stageStyle(text, ctx.statuses).cls);
   *  "none" gets none (no dot, M2). */
  stageClass?: (v: ColumnValue, ctx: BoardContext) => string;
}
// GROUPINGS.status:
//   valueOf(row)       → row.status !== "" ? {kind:"text", text: row.status} : null   (no longer filters)
//   fixedValues(ctx)   → ctx.statuses (all drawn, empty included)
//   isKnown(v, ctx)    → ctx.statuses.includes(textOf(v))
//   field(statuses)    → { name: "status", type: "select", values: [...statuses] }; every other grouping ignores it
// boardModel: unknown values sort after the list by `a < b ? -1 : a > b ? 1 : 0` (code-unit order,
//   deterministic across locales; "Draft" before "draft").
export function groupField(groupBy: BoardGroupBy, stages: readonly string[], value?: ColumnValue):
  { key: string; field: FieldSpec };
// callers: renderKanban.ts fieldEntry (:180, :185; passes deps.stages()), AnvilView._writeNewChapter (:1444;
//   passes [] — only Status reads the list), boardGrouping tests

// workspace/renderKanban.ts — ADR-2, ADR-9
export interface KanbanDeps {
  // existing: app, renumber, popoverHost?, promptNewChapter?
  /** The stage list in force NOW (sceneStages on call), read at drop / key time (ADR-9). */
  stages: () => readonly string[];
}
export function renderKanban(host: HTMLElement, columns: BoardColumn[], groupBy: BoardGroupBy,
  deps: KanbanDeps, handler: InteractionHandler): void;       // signature unchanged; deps carries stages
// internal: makeBoardDraggable(row, columns, groupBy, deps); renderCard(parent, scene, columnKey, groupBy,
//   stages, popoverHost); cardStatus(scene, stages) → scene.status (any non-empty value is reported)

// workspace/renderShared.ts — ADR-3
/** The forge names with their own colour; anything else is neutral. */
export const FORGE_STAGE_TONES: ReadonlySet<string>; // = new Set(FORGE_STAGES)
export interface StageStyle { cls: string; known: boolean }
// cls: "sf-st sf-st--draft" | "sf-st sf-st--neutral" | "sf-st sf-st--neutral sf-st--unknown"
export function stageStyle(status: string, stages: readonly string[]): StageStyle;
/** `span.sf-tl-st.sf-st…[.extraCls]` with the name as text (`sf-tl-st` stays the badge base class, so the
 *  mobile rules at styles.css:3546/3597 and their test keep working); not in the list → + `span.sf-st-q`
 *  "?" (aria-hidden), title "Not in the stage list", aria-label "<value>, not in the stage list".
 *  Returns null for "". The Plotgrid passes extraCls "sf-pg-cell-status", whose 9 px uppercase rule is
 *  more specific than `.sf-tl-st` (`.sf-pg-cell-inner .sf-pg-cell-status`). */
export function appendStatusBadge(parent: HTMLElement, status: string, stages: readonly string[],
  extraCls?: string): HTMLElement | null;
// removed: STATUS_COLUMN_COLORS, statusColumnColor

// workspace/renderNavigator.ts — ADR-5
export interface NavigatorData {
  actGroups: Group[]; plotlineGroups: Group[]; tally: Record<string, number>;
  written: ReadonlySet<string>;               // NEW: writtenStages().written; replaces the WRITTEN constant
  stages: readonly string[];                  // NEW: for orderedTally
}
/** Tally label order (M6): list stages in list order (only those with scenes), then values not in the
 *  list in code-unit order; "" (no status) left out of the label, as today. Pure. */
export function orderedTally(tally: Record<string, number>, stages: readonly string[]): [string, number][];

// views/SidebarView.ts — ADR-4
/** Redraw the Navigator tab body if it is the selected tab; no-op otherwise. Never touches the editor. */
refreshNavigator(): void;

// anvil/AnvilView options — ADR-6 (copy of `board`)
timeline?: {
  getSwimlaneBy: (scopeKey: string) => SwimlaneKey;
  onSwimlaneByChange: (scopeKey: string, key: SwimlaneKey) => void;
};
// absent (tests, test/anvil/AnvilView.m6.test.ts): an in-memory per-scope map, today's behaviour

// types/index.ts — ADR-5, ADR-6
writtenFrom: string | null;
timelineSwimlaneBy: Record<string, SwimlaneKey>;
export function normalizeWrittenFrom(v: unknown): string | null;
export function normalizeTimelineSwimlaneBy(v: unknown): Record<string, SwimlaneKey>;

// main.ts — ADR-4, ADR-5
/** settings.writtenFrom = stage; await saveSettings (a failure is logged, the in-memory value stays);
 *  then refreshNavigator() on every open Workbench leaf (getLeavesOfType). */
setWrittenFrom(stage: string): Promise<void>;

// settings/sceneStagesRows.ts (NEW) — ADR-7
export interface SceneStagesDeps {
  current: () => SceneStages;                       // sceneStages(fileClasses, entityTags().scene, scenePaths)
  getWrittenFrom: () => string | null;
  setWrittenFrom: (stage: string) => Promise<void>; // main.ts setWrittenFrom
  openFile: (path: string) => void;                 // app.workspace.openLinkText(path, "", false)
}
/** Row "Stages": description, the stages (badges), the source line(s), the Open FileClass button. */
export function renderStagesRow(setting: Setting, deps: SceneStagesDeps): void;
/** Row "Counts as written from": dropdown of the stages; the fallback note. Redraws itself after a change. */
export function renderWrittenFromRow(setting: Setting, deps: SceneStagesDeps): void;
/** The source line texts (M7a, M7c, M7e) and the fallback note (M7d). Pure, tested. */
export function sourceText(source: StageSource): string[];
export function fallbackText(writtenFrom: string, w: WrittenStages): string;
```

#### Application Data Models

```pseudocode
ENTITY: SceneStages (NEW, derived, never stored) — stages + StageSource
ENTITY: WrittenStages (NEW, derived) — threshold, written, fellBack, rule
ENTITY: Claimants (NEW, derived) — byTag, byFolder
ENTITY: FileClassField (MODIFIED) — + valuesSource?
ENTITY: BoardColumn (MODIFIED) — role + "unknown"; color → stageClass
ENTITY: NavigatorData (MODIFIED) — + written, + stages
ENTITY: PluginSettings (MODIFIED) — + writtenFrom, + timelineSwimlaneBy
ENTITY: SceneRow (UNCHANGED shape) — status: string; mapper converts as ADR-8
```

#### Integration Points

```yaml
- from: FileClassCache.subscribe
  to: AnvilView._reconcile (exists, redraws Board/Timeline/Plotgrid) and SidebarView._onFileClassesChanged
      (exists; now also calls refreshNavigator(), which covers the no-subject case)
  data: "change signal; consumers call sceneStages() again on redraw"
- from: entity tag change (scene tag)
  to: AnvilView _onLibraryChange → _takeEntityTags → _reconcile; SidebarView _redrawRetagged (both exist)
  data: "the tag sceneStages looks up"
- from: AnvilView._renderKanban
  to: boardModel + renderKanban
  data: "BoardContext.statuses = stages; KanbanDeps.stages = () => sceneStages(…).stages (live)"
- from: AnvilView._renderTimeline / _renderPlotgrid
  to: renderTimeline / renderPlotgrid
  data: "stages (for appendStatusBadge)"
- from: SidebarView._renderNavigatorTab
  to: renderNavigator
  data: "written = writtenStages(stages, settings.writtenFrom).written; stages"
- from: SettingsTab "Scene stages" group
  to: main.ts setWrittenFrom → saveSettings → SidebarView.refreshNavigator() on each open Workbench
- scenePaths for the folder claim: AnvilView and SidebarView pass
  () => app.vault.getMarkdownFiles().filter(f => scoping.classify(f) === "scene").map(f => f.path);
  SidebarView has its ScopingService member (SidebarView.ts:207); AnvilView builds one today only
  inline (AnvilView.ts:1249) and gains a lazily created member for this;
  the settings tab passes the same through its deps. Read only when no FileClass claims the tag.
- External: none. Metadata Menu not required; Longform untouched.
```

### Implementation Examples

#### Example: sceneStages, traced

**Why this example:** the rule has a claim step, a chain and four outcomes.

```
Vault A (shipped): fc-scene.md tagNames [manuscript/scene], status Select, sourceType ValuesList {1:idea … 6:final}
  claimants → byTag [{fc-scene, 00 Meta/FileClasses/fc-scene.md}]
  chain [fc-scene]; first "status" declaration: Select with values idea…final
  → stages [idea,outline,draft,revised,done,final]
    source {fileclass, name fc-scene, path …, claimedBy tag, claimant fc-scene, alsoClaimedBy []}

Vault B (three stages): valuesList {1:" todo", 2:"writing", 3:"", 4:"done", 5:"writing"}
  trim, drop "", dedupe → [todo, writing, done]

Vault C: fc-scene-mine extends fc-scene; fc-scene-mine claims the tag and redeclares status [a,b]
  chain base first = [fc-scene, fc-scene-mine]; first "status" declaration is fc-scene's
  → the six forge stages, as the editor shows; source name "fc-scene" (pathOf), claimant "fc-scene-mine"

Vault D: fc-scene and fc-scene-alt both claim manuscript/scene
  byTag in code-unit path order: ".../fc-scene-alt.md" < ".../fc-scene.md" ("-" 0x2D < "." 0x2E)
  → fc-scene-alt wins; alsoClaimedBy [fc-scene]
  → the settings row says so (M7e); the writer removes the tag from the one they do not use.

Vault E: no tag claim; fc-manuscript has filesPaths ["10 Manuscript"]; scenes live in "10 Manuscript/…"
  byFolder [fc-manuscript] → its status values; claimedBy folder

Vault F: nothing claims                                        → FORGE_STAGES, {builtin, no-fileclass, sceneTag}
Vault G: first status declaration is Input, or Select without values → FORGE_STAGES, {builtin, no-status-values, fc-scene}
Vault H: status Select with sourceType ValuesListNotePath      → FORGE_STAGES, {builtin, unreadable-values-source}
```

`source.name` is the chain link that declares `status`, not necessarily the claimant. That is the file
the writer must edit, so the Open FileClass button opens `source.path`.

#### Example: boardModel under Status with values not in the list

```
stages = [todo, writing, done]
rows: S1 todo, S2 writing, S3 draft, S4 outline, S5 draft, S6 "", S7 done
valueOf: S6 → null → none
isKnown: draft, outline → false
columns:
  status:todo    value   [S1]
  status:writing value   [S2]
  status:done    value   [S7]
  status:draft   unknown [S3,S5]     ← code-unit order: draft, outline
  status:outline unknown [S4]
  none           none    [S6]        "No status", no dot
Every row exactly once (Rule 5). A column not in the list only exists from values found, so moving its
last card out removes it on the next render.
```

#### Example: what the Board strategy does (ADR-2, ADR-9)

```
neighbour(key) from own column index i, direction d:
  j = i + d; while columns[j] exists and columns[j].role === "unknown": j += d
  → the first list / none / new column in that direction. A card leaves its own column not in the
    list and never enters one.
target(card, element) — at drop or key time:
  C = the column element under the pointer (or the neighbour); live = deps.stages()
  C has data-sf-col-unknown and C.key !== own key   → return []        // refused (P5), no write
  C.key === own key                                  → spec 019 same-column path: only order (status kept)
  spec = GROUPINGS[groupBy]
  C.role === "value" and spec.isKnown?.(C.value, { ...ctx, statuses: live }) === false
                                                     → return []        // list changed during the drag
                                                       (Status only: no other grouping declares isKnown)
  C.role === "value"                                 → [field = value, order], field = groupField(groupBy, live, C.value)
  C.role === "none"                                  → [field removed, order]   // deliberate, undoable
```

The interaction handler binds the strategy at render time and keeps it while a drag is armed
(`interactionHandler.ts:428-436`), so the strategy's `columns` can be stale after a re-render. Two things
make the drop safe anyway: the role comes from the live DOM element under the pointer
(`data-sf-col-unknown`), and the value is checked against `deps.stages()`, which reads the FileClass
now. A drop can therefore never write a value outside the list in force when it ends (PRD edge case).

#### Example: writtenStages, traced

```
stages [idea,outline,draft,revised,done,final], writtenFrom null       → revised, rule revised → {revised,done,final}
same, writtenFrom "done"                                               → {done,final}, rule chosen
same, writtenFrom "written" (stale)                                    → revised, fellBack, rule revised
[todo,writing,done], writtenFrom null                                  → done, rule last → {done}; fellBack false
[todo,writing,done], writtenFrom "revised" (stale)                     → done, fellBack, rule last (M7d)
[only], null                                                           → {only}
Navigator, forge list: tally {draft 2, revised 1, final 1, plan 1, "" 1}; written {revised,done,final}
  → 2 of 6 = 33 %; label "draft 2 · revised 1 · final 1 · plan 1"
    (orderedTally: list order draft, revised, final; then "plan", which is not in the list; listed, not counted)
```

#### Test Examples as Interface Documentation

```ts
it("uses the first status declaration of the claiming FileClass, trimmed, blanks dropped, de-duplicated", () => {
  // claimants → byTag [fc-scene]; valuesList {1:" todo",2:"writing",3:"",4:"done",5:"writing"}
  // expect(sceneStages(src, "manuscript/scene", () => []).stages).toEqual(["todo","writing","done"])
});
it("refuses a drop whose target left the list during the drag", () => {
  // render with [todo,writing,done]; deps.stages now returns [todo,done]; drop on status:writing
  // expect(strategy.computeDrop(card, writingBody, ctx)).toEqual([])
});
it("never offers a column not in the list to ←/→", () => {
  // columns todo, writing, done, draft(unknown), none; card in done; → lands in none
});
```

## Runtime View

### Primary Flow

#### Primary Flow: the writer switches to three stages and moves an old scene

1. The writer edits `fc-scene.md`: `status` values become `todo`, `writing`, `done`.
2. `FileClassCache` drops its generation and notifies once per burst (debounced). The Anvil's
   `_reconcile` redraws, and the Workbench's `_onFileClassesChanged` calls `refreshNavigator()`.
3. `_renderKanban` calls `sceneStages(…)` and builds `BoardContext { statuses: [todo, writing, done] }`.
   `boardModel` emits the list columns, then `draft` and `outline` as columns not in the list, then
   "No status". Nothing is written.
4. The writer drags S3 from `draft` to `writing`. The strategy reads `deps.stages()`, finds `writing`
   in it, and returns `[status = "writing", order]`. The handler flushes one `commitMany`, one undo
   step.
5. The next render has one card fewer in `draft`. When the last one leaves, the column is gone.

```mermaid
sequenceDiagram
  actor W as Writer
  participant FC as FileClassCache
  participant AV as AnvilView
  participant SS as sceneStages
  participant BM as boardModel
  participant IH as InteractionHandler
  participant FW as commitMany
  W->>FC: edit fc-scene status values
  FC-->>AV: subscribe → _reconcile
  AV->>SS: sceneStages(source, sceneTag, scenePaths)
  SS-->>AV: [todo, writing, done]
  AV->>BM: boardModel(rows, "status", ctx)
  BM-->>AV: list cols + unknown(draft, outline) + none
  W->>IH: drag S3 → writing
  IH->>AV: computeDrop (live check) → [status writing, order]
  IH->>FW: onWrite(S3, entries, group)
  FW-->>AV: re-render
```

#### Secondary flow: "Counts as written from"

1. The writer opens Settings › Story Forge. After Vault folders, the "Scene stages" group draws two
   rows from `sceneStages(…)` (M7a): "Stages" with the badges, the source line(s) and Open FileClass;
   "Counts as written from" with the dropdown.
2. The dropdown's options are the stages in order, and its value is `writtenStages(...).threshold`.
   When `fellBack` is true, the row shows `fallbackText` (M7d).
3. On change, `deps.setWrittenFrom(stage)` runs `main.ts setWrittenFrom`: settings saved, then
   `refreshNavigator()` on every open Workbench. The row redraws itself, so the fallback note goes.
   No note is written.

#### Secondary flow: swimlane key

1. The writer picks "Location" in the Timeline bar. `timeline.onSwimlaneByChange(scopeKey,
   "location")` stores it (`plotline` deletes the entry), then `_render()`.
2. On open or after a scope change, `_syncToggle` sets the select from `getSwimlaneBy(scopeKey)`. A
   stale or missing value means `plotline`.

### Error Handling

- **FileClass unreadable, malformed or a cycle:** `resolveFileClassChain` never throws and skips bad
  links; `sceneStages` falls back to `FORGE_STAGES` with a reason the settings row names. No notice,
  no console noise beyond the reader's existing `warnOnce`.
- **No usable `status`** (missing, wrong type, no values, only blanks, or values from a note or a
  query): `FORGE_STAGES` with `no-status-values` or `unreadable-values-source`; the row says which
  file and why (M7c, M7e).
- **Several claimants:** the first by path is used; the row lists the others (M7e). Deterministic
  across sessions.
- **No FileClass source** (not wired, e.g. in some tests): `sceneStages(null, …)` gives the built-in
  list with reason `no-fileclass`.
- **Refused drop or key move** (a column not in the list, or a value that left the list during the
  drag): `[]`. The handler writes nothing and the card snaps back on re-render. No error.
- **Write rejected:** spec 019's existing `onError` → `_surfaceWriteError` path, unchanged.
- **Settings save fails** (`setWrittenFrom`, `onSwimlaneByChange`): the in-memory value stays, so the
  views follow it this session; `console.warn("[StoryForge] Couldn't save the settings.", err)` once
  per failure. `boardGroupBy` gets the same handling (today it is `void this.saveSettings()`).
- **Stored `writtenFrom` stale or invalid:** normalised to a string or null; `writtenStages` falls
  back and the row shows it.
- **Stored swimlane key invalid:** the normalizer drops it; the Timeline uses `plotline`.
- **Open FileClass fails** (the file was deleted between draw and click): `openLinkText` opens
  nothing. The row redraws on the next settings draw.

### Complex Logic (if applicable)

Board column order under Status:

| Part | Content | Order |
|---|---|---|
| list | every stage in `ctx.statuses`, empty ones included | FileClass order |
| not in the list | each non-empty `status` value not in the list, only when held by a scene in scope | code-unit order |
| none | scenes with no or empty `status` | always drawn, last, no dot |

Scene `status` → text (`mapSceneRow`, ADR-8):

| Frontmatter | `SceneRow.status` |
|---|---|
| `"draft"` / `" draft "` | `draft` (trimmed) |
| `"Draft"` | `Draft`: not `draft` (exact case, Rule 2) |
| `3` (finite number) | `3` |
| `true` / `false` | `true` / `false` |
| `["draft", "done"]` | `draft` (first usable entry: string, finite number or boolean, non-empty after conversion) |
| `[null, 2]` | `2` |
| `null`, absent, `""`, `"  "`, `[]`, object | `""` → "No status" |

A drop always writes a string from the list. For a scene that held a number or a list, it replaces
that value (deliberate, undoable).

`stageStyle(status, stages)`:

| In the list | Forge name | Class |
|---|---|---|
| yes | yes | `sf-st sf-st--<name>` |
| yes | no | `sf-st sf-st--neutral` |
| no | either | `sf-st sf-st--neutral sf-st--unknown` |

A value not in the list is always neutral, even when it is named like a `_forge` stage (for example
`draft` after the writer switched to three stages). F2 ("neutral style and marks it as not in the
list") decides here. F3's forge colour applies only to stages in the list.

## Deployment View

### Single Application Deployment

- Ships in `main.js` and `styles.css` with the next release (`feat` → minor).
- `data.json` gains `writtenFrom` and `timelineSwimlaneBy`. Normalizers tolerate their absence.
  No migration.
- No change to shipped vault artifacts: `fc-scene.md` and the templates are unchanged.

### Multi-Component Coordination (if applicable)

None. The order seam for #3 is unchanged (CON-5).

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
# Existing patterns used
- pattern: FileClass cache + subscribe (spec 008)
- pattern: Grouping table, grouping-agnostic renderer and strategy (spec 019 ADR-1)
- pattern: Per-scope operational setting with get/onChange wiring (spec 019 ADR-5, editorDock)
- pattern: Drawn rows in the declarative settings tab (spec 013)
- pattern: Data-driven style through a CSS class, not inline colour (#49)

# New patterns
- pattern: Derived vocabulary — read from the FileClass on every render, never stored (ADR-1)
- pattern: One stage style helper for all surfaces (ADR-3)
- pattern: Live check at drop time for a strategy that outlives its render (ADR-9)
```

### User Interface & UX (if applicable)

Visual details are bound to the signed-off `mockups.html` (CON-3). The design commits to:

- **Column not in the list:** `div.sf-kb-col.sf-kb-col--unknown`, with `data-sf-col-key="status:<v>"`
  and `data-sf-col-unknown`, and no `data-sf-status` (that attribute stays reserved for list
  columns). Its header shows the value, then "· not in the list" in italic, then the count, with a
  dashed-ring dot (M2, P2). Its aria label is "<value>, not in the stage list, <n> scenes". The
  column border and the header rule are dashed. The body has no drop hint, because the column is not a
  target. While an armed drag hovers it, the column gets no `sf-kb-col--over` outline; it gets
  `sf-kb-col--refuse` on the column element, which sets `cursor: not-allowed` (P5, M3b).
- **"No status" column:** as spec 019, without a dot (M2).
- **Card in a column not in the list:** `data-sf-card-status` holds the raw value. The aria label is
  `cardAnnouncement(scene, "<value>, not in the stage list")`.
- **Badges** (card, Timeline, Plotgrid; P1 option B): the text is the stage name in `--text-muted`.
  A `::before` dot (7 px) carries `--sf-st-color`:
  - `sf-st--neutral` draws a hollow ring;
  - `sf-st--unknown` draws a dashed ring and appends an italic "?" (`span.sf-st-q`, `aria-hidden`).

  Badges not in the list also get `title="Not in the stage list"` and the aria label "<value>, not
  in the stage list". The Plotgrid draws its cell status through `appendStatusBadge` with the extra
  class `sf-pg-cell-status`, which keeps the uppercase 9 px text; the cell's aria label is
  "<status> · <when>" or "<value>, not in the stage list · <when>" (M5c); an empty half is left out,
  and a cell with neither gets no label. The cell badge is `display: block` with an inline-block dot,
  so a long stage name ends in "…" (`.sf-st` is inline-flex, which ignores `text-overflow`). The
  plotline colour stays on the cell's left border (P3).
- **Wording:** visible text says "not in the list" (short, beside a stage); title and aria text say
  "not in the stage list" (heard without context). Both mean the same (Glossary).
- **Colours** (signed off, M1b): `styles.css` sets `--sf-st-color` per class from theme variables:
  - `idea` → `--text-muted` (filled)
  - `outline` → `--color-cyan`
  - `draft` → `--color-orange`
  - `revised` → `--color-blue`
  - `done` → `--color-green`
  - `final` → `--color-purple`
  - `neutral` → `--text-muted`, drawn as a ring (P4)

  The Board column dot uses the same classes and shapes, through a class, not `setCssProps`.
- **Keyboard:** ←/→ walk list columns, "New …" and "No status" in model order; every column not in
  the list is skipped (M4). Announcements use spec 019's `describeKeyMove` (spec 019 P6).
- **Settings** (M7, P6): the group "Scene stages" after Vault folders, with two drawn rows, texts as
  in M7a–M7e:
  - **"Stages"**: description "The stages of a scene's status, used by the Board, Timeline, Plotgrid
    and Navigator. Change them in the scene FileClass."; the stages as badges; `sourceText(source)`;
    the button "Open FileClass" (FileClass sources and the `no-status-values` /
    `unreadable-values-source` reasons, which name a file);
  - **"Counts as written from"**: description "Scenes at this stage or a later one count as written
    in the Navigator's progress."; the dropdown; `fallbackText` when `fellBack`:
    - rule revised: "“<stored>” is no longer a stage, so revised is used."
    - rule last: "“<stored>” is no longer a stage, so the last stage, <stage>, is used." (M7d)

  Sentence case. On a phone the rows stack (Obsidian's `Setting` layout); the texts are the same
  strings (M9b shortens them only for the drawing).
- **Source line texts** (`sourceText`):
  - FileClass by tag: "From **<name>** · <path>" (M7a);
  - FileClass by folder: "From **<name>** · <path> — it claims the folder of your scenes." (M7e);
  - when the declaring link is not the claimant (Vault C): "From **<name>** · <path>, the base of
    <claimant>, which claims the tag **<tag>**" (or "… which claims the folder of your scenes"). This
    line is not drawn in the mockup; it extends M7a/M7e-1 with the claimant's name;
  - more claimants: a second line "Also claimed by <a>, <b>. The first by path is used." (M7e);
  - `no-fileclass`: "Built-in `_forge` stages: no FileClass claims the tag **<tag>** or the folder of
    a scene." (M7c, as amended in M7e);
  - `no-status-values`: "Built-in `_forge` stages: the `status` field of <name> has no values." (M7c);
  - `unreadable-values-source`: "Built-in `_forge` stages: the `status` field of <name> takes its
    values from a note or a query, which Story Forge can't read." (M7e)
- **Navigator:** unchanged layout; the progress fill uses the threshold set; the tally label is in
  `orderedTally` order (M6).

#### UI Visualization Guide

`mockups.html` M1–M10, signed off on 2026-12-26 (M7e acknowledged the same day), is the contract (CON-3).
The state inventory and the contrast table are in the file.

### System-Wide Patterns

- **Security:** no new user input reaches the vault. Stage names and FileClass names are rendered as
  text (`createSpan` `text`). `statusSlug` is used only on forge names, so class names are bounded.
- **Error handling:** fallbacks, never throws (above).
- **Performance:** `sceneStages` runs per render and per drop or key move. With a tag claim (the
  shipped vault) it costs one `claimants` call over the cache's folder scan and one chain walk:
  O(FileClasses + chain length). Without one (no FileClass, or a folder claim) it also reads
  `scenePaths`, which classifies every markdown file from the metadata cache: O(vault notes) per call,
  no file reads. `boardModel` stays O(rows + stages).
  No performance target is set; perf tests are noise here and are never run unannounced.
- **Logging:** the save-failure warning above; otherwise the reader's existing `warnOnce`.
- **i18n:** English only.

### Multi-Component Patterns (if applicable)

None beyond the integration points above.

## Architecture Decisions

Confirmed by the user on 2026-12-21; ADR-1, -2, -3, -4, -7 and -8 amended and ADR-9 added on
2026-12-26 after the validation (re-check fixes in v1.3: ADR-9 through the grouping table, editor order) (user decisions on the mid-drag rule, the claim rule, the chain rule
and non-string values).

- [x] **ADR-1 The stage list is derived per render by `sceneStages`, with the editor's rule.** The
  scene FileClass is the first by path of the FileClasses whose `tagNames` contain the scene tag; if
  there is none, the first by path of those whose `filesPaths` contain a scene note's folder. Along its
  `extends` chain, base first, the first `status` declaration decides. It must be a Select, Cycle or
  Multi with `valuesList` values; its values are trimmed, blanks dropped and duplicates removed. Any
  other outcome gives `FORGE_STAGES` with a reason. The list is never stored. `FileClassSource` gains
  `claimants` and `pathOf`, and `FileClassField` gains `valuesSource`. `classesIn` is sorted by path, so
  the editor's `claimedName` picks the same claimant (today it follows the vault's file order).
  - Rationale: one fact, one place. Tag, then folder, then the first declaration is how the editor
    resolves a scene note, so the editor and the views agree. The path order makes the choice
    deterministic across sessions.
  - Trade-off: a scene that declares its own `fileClass:` key is not looked at (the list is per
    vault, not per note); values from a note or a query are not read (a recorded limitation with its
    own reason text). The settings row shows the source, so both are visible. Alternatives rejected:
    falling back to a FileClass named `fc-scene`; always reading `fc-scene`; tag only; "the first
    `status` with values".
  - User confirmed: Yes (2026-12-21; claim and chain rules amended 2026-12-26).
- [x] **ADR-2 Values not in the list are a Board column role, declared through the grouping table.**
  `BoardColumn.role` gains `"unknown"`. `GroupingSpec.isKnown?` is declared by Status only. Columns
  not in the list come after the list columns, in code-unit order, and only when occupied. A drop into
  one from elsewhere returns `[]`, and ←/→ skip all of them.
  - Rationale: F2. It prevents the value loss of 019 ADR-3, and keeps 019's "no grouping branch
    outside the table".
  - Trade-off: the strategy gains one refusal path and the key walk one skip loop.
  - User confirmed: Yes (2026-12-21; ←/→ wording and sort order fixed 2026-12-26).
- [x] **ADR-3 One stage colour system.** `stageStyle(status, stages)` gives `sf-st` +
  `sf-st--<forge name>` for a forge name in the list, and `sf-st--neutral` otherwise; a value not in
  the list adds `sf-st--unknown`. `styles.css` maps each class to `--sf-st-color` from theme variables.
  The hex map, `statusColumnColor` and the `.sf-tl-st--*` colour rules are removed. Badges are a
  coloured dot plus muted text (P1), and the Plotgrid cell takes the stage colour (P3).
  - Rationale: F3. It removes the `done` dot/badge mismatch, keeps badge text readable in both
    themes, and lets a theme restyle stages.
  - Trade-off: the outline, draft and revised hues change, and badges change style (CON-4). The
    mockup shows before and after (M1, M10).
  - User confirmed: Yes (2026-12-21; amended by the mockup sign-off P1/P3, 2026-12-26).
- [x] **ADR-4 The Navigator follows FileClass and threshold changes.** `SidebarView.refreshNavigator()`
  redraws the Navigator tab when it is selected. `_onFileClassesChanged` calls it (today the Navigator
  only redraws there through the subject note, so not without one), and `main.ts setWrittenFrom` calls
  it on every open Workbench.
  - Rationale: F1 "without a restart", F4.
  - Trade-off: one extra render per FileClass burst (debounced) or setting change.
  - User confirmed: Yes (2026-12-21; scope restated 2026-12-26).
- [x] **ADR-5 "Counts as written from" is one global setting, `writtenFrom: string | null`, with a
  pure `writtenStages`.** The threshold and every later stage count as written. The fallback is
  `revised` if present, else the last stage, and is shown in the setting. The `WRITTEN` constant is
  removed.
  - Rationale: F4. The order comes from the FileClass, so no per-stage flag is needed (a recorded
    Storyline deviation).
  - Trade-off: one threshold, not an arbitrary set.
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-6 The swimlane key is persisted per scope in `timelineSwimlaneBy`**, copying
  `boardGroupBy`: the default `plotline` is not stored, and stale values fall back. The PRD's F5
  default is corrected from POV to Plotline, today's actual default. `isSwimlaneKey` moves to
  `workspaceModel.ts`.
  - Rationale: F5. The in-memory `_swimKeyByScope` and its false "persisted" comment go.
  - Trade-off: keys are paths, so renaming a book or plotline resets its choice to Plotline, and the
    old entry lingers as a few bytes (both as with `boardGroupBy`).
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-7 A drawn "Scene stages" settings group.** Two rows: "Stages" (list, source, Open
  FileClass) and "Counts as written from" (dropdown, fallback note), in their own group after Vault
  folders.
  - Rationale: F4 + F6. The declarative controls cannot take dynamic options or a source line.
  - Trade-off: two more drawn rows to test by hand in the live run.
  - User confirmed: Yes (2026-12-21; two rows as in the signed-off M7, 2026-12-26).
- [x] **ADR-8 `mapSceneRow` reads `status` as text.** It trims strings, turns finite numbers and
  booleans into their text, and takes a list's first usable entry.
  - Rationale: the PRD value "no stage a scene holds is hidden" and its list edge case. A `3` or a
    `true` shows in its own column instead of disappearing into "No status".
  - Trade-off: a drop writes a string and replaces a number or a list (deliberate, undoable).
  - User confirmed: Yes (2026-12-21; numbers and booleans added 2026-12-26).
- [x] **ADR-9 A drop is checked against the list in force when it ends.** `KanbanDeps.stages` is a
  live getter. The strategy takes a target's role from the DOM element under the pointer
  (`data-sf-col-unknown`) and asks the grouping table: `GROUPINGS[groupBy].isKnown?.(value,
  { ...ctx, statuses: deps.stages() }) === false` → `[]`. Only Status declares `isKnown`, so every
  other grouping is unaffected and no Status branch appears outside the table (spec 019 ADR-1). The
  written field's spec is built from the same live list, so `commitMany` sees a valid value. Drags
  keep working across re-renders.
  - Rationale: the PRD edge case "the drop uses the list in force when it ends". The interaction
    handler keeps the strategy from the render the drag started in, so a check on the strategy's own
    columns would pass a stale value.
  - Trade-off: one `sceneStages` call per drop or key move; O(vault notes) when no FileClass claims the
    tag (System-Wide Patterns, Performance). Rejected: cancelling a drag on
    every re-render, which would abort gestures on unrelated vault changes.
  - User confirmed: Yes (2026-12-26).

## Quality Requirements

- **Correctness:**
  - every in-scope scene is in exactly one Board column for any stage list (property test over
    random lists and rows, including values not in the list, numbers and lists);
  - no drop or key move ever produces a `status` value outside the list in force at drop time
    (asserted on `CommitEntry[]` across all column pairs, and with `deps.stages` changed mid-drag).
- **Parity:** with `FORGE_STAGES`, the existing Board, Timeline, Plotgrid and Navigator tests stay
  green, except these, which change on purpose (CON-4):
  - `boardGrouping.test.ts`: unknown status in "none" → its own column; `color`/`statusColumnColor`
    → `stageClass`; the `groupField` signature;
  - `renderKanban.test.ts`, `renderKanban.groupBy.test.ts`: `data-sf-card-status` of an unknown
    status; `--sf-dot-color` on `sf-kb-col-dot` → stage classes; no dot on "none";
  - `renderKanban.cardFields.test.ts`, `renderTimeline.test.ts`, `renderTimeline.swimlane.test.ts`,
    `kanbanCardTouchStyles.test.ts`: `sf-tl-st--*` classes → `sf-st` classes;
  - `renderNavigator.test.ts`: the `{written: 1}` tally no longer counts; tally label order;
  - `AnvilView.m6.test.ts`: per-scope swimlane memory keeps working without `options.timeline`.
- **No writes:** opening the views, redrawing, changing the FileClass and changing either setting
  call no frontmatter writer (spy on `processFrontMatter`).
- **Accessibility:**
  - markers for values not in the list are text, not colour only;
  - columns, cards and badges not in the list are announced with "not in the stage list";
  - ←/→ never land on a refused target.
- **Contrast:** badge text is `--text-muted`, which reaches 4.5:1 or more in both default themes
  (6.69:1 light, 7.95:1 dark; mockup M10). The stage colour is decorative, since the stage name is
  always written (WCAG 1.4.1).
- **Mutation check:** each new test is shown to fail against the mutation it guards.

## Acceptance Criteria

| PRD | System criterion |
|---|---|
| F1 list | WHEN grouped by Status and the scene FileClass's first `status` declaration has values, THE SYSTEM SHALL emit one `status:<v>` value column per stage in FileClass order, empty ones included, then `none` |
| F1 which FileClass | THE SYSTEM SHALL take the first by path of the FileClasses claiming the scene tag, else the first by path of those claiming a scene note's folder, and SHALL name the others in the settings row |
| F1 chain | THE SYSTEM SHALL use the first `status` declaration along the chain, base first, and fall back to `FORGE_STAGES` when it is not a Select, Cycle or Multi with `valuesList` values |
| F1 fallback | IF no FileClass claims the scenes or its `status` gives no stage, THEN THE SYSTEM SHALL use `FORGE_STAGES`, and every view SHALL draw as CON-4 states |
| F1 no restart | WHEN the FileClass changes, THE SYSTEM SHALL redraw the Anvil (`_reconcile`) and the selected Navigator tab (`refreshNavigator`) with the new list, with or without a subject note |
| F1 no write | WHEN the list changes or a view draws, THE SYSTEM SHALL call no frontmatter writer |
| F1 keys | WHEN ←/→ is pressed on a focused card, THE SYSTEM SHALL move it to the nearest list, "New …" or `none` column in model order, skipping every column not in the list |
| F1 trim/dedupe | THE SYSTEM SHALL trim stage values, drop empty ones and keep only the first of duplicates |
| F2 columns | WHEN scenes hold values outside the list, THE SYSTEM SHALL emit one `unknown` column per value, in code-unit order, after the list and before `none`, with "· not in the list" in the header and "not in the stage list" in its aria label |
| F2 empty | WHEN a column not in the list has no scene, THE SYSTEM SHALL not draw it |
| F2 own column | WHEN a card is dropped in its own column not in the list, THE SYSTEM SHALL write only `order` and keep `status` |
| F2 refuse | WHEN a card is dropped into another column not in the list, THE SYSTEM SHALL return no entries and write nothing |
| F2 mid-drag | WHEN the list changes during a drag and the target's value is no longer in it, THE SYSTEM SHALL write nothing |
| F2 none | WHEN a scene has no or an empty `status`, THE SYSTEM SHALL place it in `none` |
| F2 badges | WHEN a value not in the list is shown on a card, Timeline or Plotgrid, THE SYSTEM SHALL use `sf-st--neutral sf-st--unknown` with "?", title and aria "not in the stage list"; the Navigator SHALL list it in the tally and not count it as written |
| M6 tally order | THE SYSTEM SHALL order the Navigator tally label by list order, then values not in the list in code-unit order |
| Rule 2 matching | THE SYSTEM SHALL match a trimmed `status` exactly: ` draft ` is `draft`, `Draft` is not |
| Rule 5 exactly once | THE SYSTEM SHALL place every in-scope scene in exactly one Board column for every stage list |
| F3 same colour | THE SYSTEM SHALL give a forge-named stage in the list the same `sf-st--<name>` class on column dot, card badge, Timeline badge and Plotgrid cell |
| F3 neutral | THE SYSTEM SHALL give any other stage `sf-st--neutral` |
| F3 themes | THE SYSTEM SHALL draw badge text in `--text-muted` and carry the stage colour only in the dot, in light and dark (P1) |
| F4 setting | WHEN the settings open, THE SYSTEM SHALL offer the stages in order in "Counts as written from", valued at `writtenStages().threshold` |
| F4 threshold | THE SYSTEM SHALL count the threshold and every later stage as written, and no other |
| F4 default | WHEN `writtenFrom` is null with the forge list, THE SYSTEM SHALL count revised, done and final |
| F4 stale | IF `writtenFrom` is not in the list, THEN THE SYSTEM SHALL use `revised` if present, else the last stage, and the row SHALL show `fallbackText` |
| F4 one stage | WHEN the list has one stage, THE SYSTEM SHALL use it as the threshold |
| F4 no write | WHEN the setting changes, THE SYSTEM SHALL write `data.json` only and redraw open Navigators |
| F5 remembered | WHEN a scope's swimlane key was chosen, THE SYSTEM SHALL restore it after a scope switch or restart |
| F5 default | WHEN a scope has no stored key, THE SYSTEM SHALL group swimlanes by plotline (PRD corrected, ADR-6) |
| F5 stale | IF a stored key is not a `SwimlaneKey`, THEN THE SYSTEM SHALL use plotline |
| F6 source | WHEN the source is a FileClass, THE SYSTEM SHALL show the stages in order, `sourceText(source)` and an "Open FileClass" button that opens `source.path` |
| F6 built-in | WHEN the source is built-in, THE SYSTEM SHALL show the reason text for `no-fileclass`, `no-status-values` or `unreadable-values-source` |
| Edge: values | WHEN `status` is a number, a boolean or a list, THE SYSTEM SHALL show it as text per the Complex Logic table |
| Edge: No status drop | WHEN a card not in the list is dropped on `none`, THE SYSTEM SHALL remove `status` in one undoable step |

## Risks and Technical Debt

### Known Technical Issues

- `_swimKeyByScope`'s comment claims persistence that does not exist (`AnvilView.ts:350`); ADR-6
  fixes it.
- `renderNavigator`'s `WRITTEN` holds `written`, which is not a stage. ADR-5 removes it.
- Today a card with an unknown status reports `data-sf-card-status=""` and is announced as "no
  status", although its badge shows the value. ADR-2 fixes it.
- `mapSceneRow` does not trim `status` and drops numbers, booleans and lists. ADR-8 changes this,
  which can move scenes from "No status" into a column (CON-4).
- Changing the FileClasses folder setting does not notify the cache's subscribers
  (`fileClassVault.ts:153-167` watches files only). Open views pick up the new folder's list on their
  next redraw. Out of scope; the same is true for the editor today.
- An open settings tab does not redraw when the scene tag or the FileClass changes; it reads on
  display.

### Technical Debt

- The vault helper scripts (`scene-status-set.js`, `scene-status-advance.js`) keep their own list
  (PRD Won't). A later spec could point them at the FileClass.
- The Plotlines tab's status trail stays unstyled (out of the five surfaces).
- `sceneStages` is computed per render and per drop, not memoised; without a tag claim each call
  classifies the vault's notes. If profiling ever shows cost, memoise per cache generation and
  metadata change.
- Values from a Metadata Menu values note or query are not read (ADR-1 trade-off).

### Implementation Gotchas

- **Chain order:** `resolveFileClassChain` returns base first, and the editor takes the first
  declaration. A leaf that redeclares `status` does not override the base. `source.name` is the
  declaring link, so the Open button opens the file to edit.
- **`valuesList` order:** keys `"1"…"n"` are integer-like, so `Object.values` returns them in
  numeric order, which is Metadata Menu's order. Non-integer keys keep insertion order. Test both.
- **`parseValues` keeps `""` and does not trim** (`fileClassReader.ts:192-196`); `sceneStages` does
  both, so the editor's own list is unchanged.
- **`tagNames` holding `[null]`:** reuse `listOf` / `stripHash` in `claimants`; never re-implement
  them (see the comment in `fileClassVault.ts`).
- **Path order:** code-unit order puts `fc-scene-alt.md` before `fc-scene.md`. Test it, and say it in
  the docs.
- **`data-sf-status`:** asserted in `renderKanban.test.ts` and `renderKanban.groupBy.test.ts`, not in
  `test/live` (which uses `data-sf-col-key`). Keep it on list columns and as `""` on "No status"; columns
  not in the list never get it.
- **`groupField` callers:** `renderKanban.ts:180` and `:185`, `AnvilView.ts:1444`, and the
  boardGrouping tests. `AnvilView.ts:1435` also builds its own `STATUS_VOCAB` context for the chapter
  board; it passes the stages too.
- **CSS:** there are no `.sf-pg-cell-status--*` rules; `renderPlotgrid.ts:190` emits the modifier class
  with no CSS. The cell's colour comes from `--sf-pg-col-color` on `.sf-pg-cell-status`, which P3
  replaces. `.sf-tl-st` stays as the base class, so the mobile rules at `styles.css:3546/3597` keep
  working; only its `--draft/--outline/--written/--final/--revised` modifiers go.
- **Mock:** `getAllTags` and `openLinkText` exist in `test/__mocks__/obsidian.ts`; `claimants` reads
  FileClass `tagNames`, not note tags.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Stage | One value of a scene's `status`: its progress step | Board columns, badges, Navigator |
| Stage list | The ordered stages from the scene FileClass, or the `_forge` six | ADR-1 |
| Not in the list / not in the stage list | A `status` value that is not in the stage list; the short form is shown beside a stage, the long form in titles and aria text | ADR-2, F2 |
| Threshold | The stage from which scenes count as written | ADR-5, F4 |
| Scene FileClass | The first by path of the FileClasses claiming the scene tag, else the scenes' folder | ADR-1 |
| Claimant | A FileClass that claims the scenes, by tag or by folder | ADR-1 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| `sceneStages` | Pure resolver of the stage list and its source | `src/workspace/sceneStages.ts` |
| `stageStyle` | Class decision for any stage on any surface | `renderShared.ts` |
| `writtenStages` | Threshold → written set, with fallback rule | `sceneStages.ts` |
| `orderedTally` | Navigator tally label order | `renderNavigator.ts` |
| `--sf-st-color` | CSS custom property per stage class | `styles.css` |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `role: "unknown"` | Board column for a value not in the list; never a drop target from elsewhere | `BoardColumn` |
| `claimants` / `pathOf` | FileClassSource lookups: who claims the scenes; a FileClass's path | `fileClassVault.ts` |
| `KanbanDeps.stages` | Live getter for the list in force at drop time | ADR-9 |
| `timelineSwimlaneBy` | Per-scope swimlane key in plugin data | `PluginSettings` |

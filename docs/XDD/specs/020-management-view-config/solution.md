---
title: "Management views follow the scene status vocabulary of the FileClass (#15)"
status: draft
version: "1.1"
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
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files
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

  Also signed off with it: the Navigator tally in list order (M6). Any divergence is raised before
  coding.
- **CON-4 Default parity.** With the shipped `fc-scene.md`, or with no scene FileClass, every view
  draws as today, except two things the PRD asks for: the `done` badge and dot share one colour, and
  the Navigator no longer counts the stray `written`.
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
  why: "FileClassCache: lookup, nameFor, subscribe; classesIn/claimedName tag rule to reuse"
- file: src/fileclass/fileClassReader.ts, src/fileclass/fileClassTypes.ts
  relevance: HIGH
  why: "resolveFileClassChain (base first), FileClassField.values from options.valuesList"
- file: src/editor/fieldModel.ts
  relevance: MEDIUM
  why: "Chain rule: first declaration wins, base first — the stage resolver follows it"
- file: src/workspace/boardGrouping.ts
  relevance: HIGH
  why: "STATUS_VOCAB, GROUPINGS.status, boardModel, BoardColumn, BoardContext"
- file: src/workspace/renderKanban.ts
  relevance: HIGH
  why: "cardStatus, renderCard, neighbour()/computeDrop/computeKey, column header dot"
- file: src/workspace/renderShared.ts
  relevance: HIGH
  why: "statusSlug, appendStatusBadge, STATUS_COLUMN_COLORS / statusColumnColor (replaced)"
- file: src/workspace/renderTimeline.ts, src/workspace/renderPlotgrid.ts
  relevance: HIGH
  why: "Status badge (lines 76, 225) and Plotgrid cell status (line 188)"
- file: src/workspace/renderNavigator.ts, src/views/SidebarView.ts
  relevance: HIGH
  why: "WRITTEN set, progress bar, NavigatorData; _renderNavigatorTab, _onFileClassesChanged"
- file: src/workspace/sceneMapper.ts
  relevance: MEDIUM
  why: "status: fmString — list values dropped today"
- file: src/workspace/workspaceModel.ts
  relevance: MEDIUM
  why: "cardAnnouncement(scene, statusLabel), statusTally, SwimlaneKey/isSwimlaneKey"
- file: src/anvil/AnvilView.ts
  relevance: HIGH
  why: "_swimKeyByScope (in memory), tlBar select, _syncToggle, _renderKanban BoardContext, fileClasses.subscribe → _reconcile"
- file: src/types/index.ts, src/main.ts
  relevance: HIGH
  why: "PluginSettings, normalizers, boardGroupBy wiring to copy"
- file: src/settings/SettingsTab.ts
  relevance: HIGH
  why: "getSettingDefinitions groups; drawn rows; LibraryDeps.fileClasses"
- file: styles.css
  relevance: HIGH
  why: ".sf-tl-st--*, .sf-pg-cell-status--*, .sf-kb-col-dot — replaced by one stage colour system"
- file: test/live/kanban.ts
  relevance: MEDIUM
  why: "Selects on data-sf-status / data-sf-card-status"
```

### Implementation Boundaries

- **Must preserve:**
  - spec 019's Board under every grouping, its keys (`status:<value>`, `none`), `data-sf-status` on
    list columns, and the drag/undo behaviour (one commit and one undo step per move);
  - the editor pane's own handling of status values (`fieldControls.ts` "(not in list)");
  - the order seam (CON-5);
  - the Plotlines tab's plain status trail (`renderPlotlines.ts:64`), which is not one of the PRD's
    five surfaces.
- **Can modify:** `STATUS_VOCAB`'s role (fallback only), `GROUPINGS.status`, `BoardColumn.role`,
  `BoardContext`, `renderShared` status helpers, the badge and dot CSS, `NavigatorData`,
  `PluginSettings`, the Anvil Timeline bar wiring, `SidebarView._onFileClassesChanged`, `mapSceneRow`
  status mapping, `cardAnnouncement`'s caller text.
- **Must not touch:** any FileClass file, `schema/*.json`, the vault helper scripts
  (`infra/Scripts/scene-status-*.js`), Longform keys, the interaction handler's contract.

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
  AV -->|timelineSwimlaneBy| Data
  SV -->|writtenFrom read| Data
```

#### Interface Specifications

```yaml
inbound:
  - name: "Scene FileClass"
    type: vault file, read through FileClassCache (metadataCache frontmatter)
    data_flow: "status field options.valuesList → ordered stage list; change → subscribe callback"
  - name: "Board drag / ←→"
    type: InteractionHandler (spec 007 ADR-15), unchanged contract
    data_flow: "card + target column → CommitEntry[]; [] for an unknown-stage target"
  - name: "Settings: Counts as written from"
    type: dropdown in a drawn settings row
    data_flow: "stage name → settings.writtenFrom → saveSettings"
  - name: "Timeline: Group swimlanes by"
    type: select.dropdown.sf-ws-tlkey-select (exists)
    data_flow: "SwimlaneKey per scope → settings.timelineSwimlaneBy → saveSettings"
outbound:
  - name: "Scene frontmatter"
    type: processFrontMatter via commitMany (unchanged)
    data_flow: "status (list value only) or removal, plus order"
data:
  - name: "Plugin data"
    type: data.json (Plugin.saveData)
    data_flow: "writtenFrom: string | null; timelineSwimlaneBy: Record<scopeKey, SwimlaneKey>"
```

### Cross-Component Boundaries (if applicable)

- `sceneStages` is the only place that interprets FileClass content for stages. It goes through
  `resolveFileClassChain` and `FileClassField`, so the ADR-31 firewall holds: raw FileClass shapes
  stay in `src/fileclass/`.
- `boardGrouping`, `stageStyle` and `writtenStages` stay pure: no DOM, no `App`.
- The interaction handler stays view-agnostic. Refusing unknown targets is the Board strategy's
  job, done by returning `[]`.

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
  is a pure function of the FileClass cache and the scene tag, `sceneStages(…)`, which every
  consumer calls when it draws:
  - the Anvil (Board, Timeline, Plotgrid);
  - the Workbench Navigator;
  - the settings row.

  Change notification already exists: the FileClass cache's `subscribe`, plus a redraw. There is no
  store, no copy and no sync, so the list cannot drift (one fact, one place).
- **Presentation from one helper.** `stageStyle(status, stages)` decides, in one place, how any
  surface marks a stage: its colour class, and whether it is unknown. CSS turns the class into one
  custom property, `--sf-st-color`, built from theme variables. The hex map and the three per-surface
  colour rules go away.
- **The Board learns "unknown" through the grouping table.** An optional `GroupingSpec` hook
  classifies a value as outside the fixed list, and only Status declares it. `boardModel` emits
  those values as `role: "unknown"` columns. The drag strategy refuses them as targets, and nothing
  outside the table checks for Status by name (spec 019 ADR-1 kept).
- **Operational settings follow spec 019's pattern.** `timelineSwimlaneBy` copies `boardGroupBy`.
  `writtenFrom` is one nullable string with a pure fallback rule.
- **Justification:** the editor already follows the FileClass. Feeding the same chain rule to the
  views closes the disagreement with the fewest moving parts, and keeps every PRD rule in a pure,
  testable function.
- **Key decisions:** ADR-1 to ADR-8 below, confirmed 2026-12-21.

## Building Block View

### Components

```mermaid
graph TD
  FCC[FileClassCache<br/>fileClassVault.ts] --> SS[sceneStages<br/>sceneStages.ts]
  ET[entity tags: scene] --> SS
  SS --> AV[AnvilView]
  SS --> SV[SidebarView._renderNavigatorTab]
  SS --> STR[SettingsTab: Scene stages row]
  AV --> BM[boardModel / GROUPINGS.status<br/>boardGrouping.ts]
  AV --> RK[renderKanban]
  AV --> RT[renderTimeline]
  AV --> RP[renderPlotgrid]
  RK --> STY[stageStyle / appendStatusBadge<br/>renderShared.ts]
  RT --> STY
  RP --> STY
  SV --> WS[writtenStages<br/>sceneStages.ts]
  STR --> WS
  SV --> RN[renderNavigator]
  AV --> SET[(settings.timelineSwimlaneBy)]
  STR --> SET2[(settings.writtenFrom)]
  SM[mapSceneRow: status first entry] --> AV
  SM --> SV
```

Responsibility matrix (each PRD requirement → exactly one owner):

| Component | Owns | PRD |
|---|---|---|
| `sceneStages` | Which FileClass is the scene FileClass; the ordered, trimmed, de-duplicated stage list; its source (FileClass name and path, or built-in with a reason) | F1 (list, fallback, trim/dedupe), F6 (source) |
| `GROUPINGS.status` + `boardModel` | Board columns under Status: list columns (empty ones too), unknown-stage columns by name, then "No status"; every scene exactly once | F1 (columns), F2 (unknown columns, disappear when empty, No status) |
| `makeBoardDraggable` (renderKanban) | Refusing a drop or key move into another column's unknown stage; same-column reorder; ←/→ order | F1 (←/→ order), F2 (drops) |
| `stageStyle` + `appendStatusBadge` + `styles.css` stage tokens | The colour class of a stage on every surface; the unknown marking (class, title, accessible text) | F2 (badge marking), F3 |
| `writtenStages` | The set of stages that count as written, with the fallback rule | F4 (threshold, default, fallback) |
| `renderNavigator` (+ `orderedTally`) | Drawing progress from a given written set; the tally including values not in the list, in list order then by name (M6) | F2 (Navigator), F4 (progress) |
| SettingsTab "Scene stages" row | Showing the list and its source, opening the FileClass, the "Counts as written from" dropdown, showing a fallback | F4 (setting), F6 |
| `PluginSettings.writtenFrom` / `timelineSwimlaneBy` + normalizers + `main.ts` wiring | Storing the two choices | F4 (stored), F5 (stored) |
| AnvilView Timeline bar | Reading and writing the per-scope swimlane key | F5 |
| SidebarView `refreshNavigator()` (called by `_onFileClassesChanged` and `setWrittenFrom`) | Redrawing the Navigator when the FileClass or the threshold changes | F1 (no restart), F4 (follows the setting) |
| `mapSceneRow` | A list `status` → its first string entry | PRD edge case (list value) |

### Directory Map

```
src/
├── workspace/
│   ├── sceneStages.ts        NEW  sceneStages(), SceneStages, writtenStages(), FORGE_STAGES
│   ├── boardGrouping.ts      MOD  STATUS_VOCAB → re-export of FORGE_STAGES (fallback only);
│   │                              BoardColumn.role += "unknown"; BoardContext.statuses = list;
│   │                              GroupingSpec.isKnown?; status field values from ctx (groupField(groupBy, ctx))
│   ├── renderKanban.ts       MOD  cardStatus via list; unknown column header + attrs; neighbour() skips
│   │                              foreign unknown columns; computeDrop refuses unknown targets
│   ├── renderShared.ts       MOD  stageStyle(); appendStatusBadge(parent, status, stages);
│   │                              STATUS_COLUMN_COLORS / statusColumnColor removed
│   ├── renderTimeline.ts     MOD  pass stages to appendStatusBadge (2 call sites)
│   ├── renderPlotgrid.ts     MOD  cell status uses stageStyle
│   ├── renderNavigator.ts    MOD  WRITTEN removed; NavigatorData.written + stages; orderedTally() (M6)
│   ├── sceneMapper.ts        MOD  status: first string of a list
│   └── workspaceModel.ts     MOD  (none beyond callers; cardAnnouncement signature unchanged)
├── anvil/AnvilView.ts        MOD  sceneStages per render; BoardContext; stages to Timeline/Plotgrid;
│                                  swimlane key via options.timeline.get/onChange (persisted)
├── views/SidebarView.ts      MOD  Navigator: stages + writtenStages; refreshNavigator() used by _onFileClassesChanged and setWrittenFrom
├── settings/SettingsTab.ts   MOD  "Scene stages" group, one drawn row
├── settings/sceneStagesRow.ts NEW drawn row: list, source line, Open button, "Counts as written from"
├── types/index.ts            MOD  PluginSettings.writtenFrom, timelineSwimlaneBy + normalizers + defaults
└── main.ts                   MOD  timeline: { getSwimlaneBy, onSwimlaneByChange } wiring; sceneStages deps to views/tab
styles.css                    MOD  one stage colour system (.sf-st, .sf-st--<name>, --sf-st-color), unknown marking,
                                   .sf-kb-col--unknown; old .sf-tl-st--* / .sf-pg-cell-status--* colour rules removed
test/live/kanban.ts           MOD  a three-stage FileClass case; unknown column selectors
docs/anvil.md, docs/workbench.md, docs/getting-started.md  MOD  stages come from the scene FileClass; threshold
```

`sceneStages.ts` lives in `src/workspace/` beside the other pure view models. It touches FileClass
content only through `resolveFileClassChain` / `FileClassField` (ADR-31).

### Interface Specifications

#### Interface Documentation References

```yaml
- name: FileClassCache / resolveFileClassChain
  location: src/fileclass/fileClassVault.ts, src/fileclass/fileClassReader.ts (spec 008)
- name: GROUPINGS / boardModel / Draggable strategy
  location: src/workspace/boardGrouping.ts, src/workspace/renderKanban.ts (spec 019)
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
    write rule: the dropdown stores the chosen stage name. Choosing the entry that equals the current
      default still stores the name (an explicit choice survives a later list change).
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
// workspace/sceneStages.ts (NEW) — ADR-1, ADR-5
/** The six `_forge` stages, in order: the fallback list (schema/scene.json). */
export const FORGE_STAGES: readonly string[]; // ["idea","outline","draft","revised","done","final"]

export type StageSource =
  | { kind: "fileclass"; name: string; path: string }      // the FileClass whose status field gave the list
  | { kind: "builtin"; reason: "no-fileclass" | "no-status-values" };

export interface SceneStages {
  /** Ordered, trimmed, de-duplicated (first occurrence wins); never empty. */
  stages: readonly string[];
  source: StageSource;
}

/** Only what sceneStages needs from the cache: the lookup and the folder's classes by tag. */
export interface StageFileClasses {
  readonly lookup: FileClassLookup;
  /** The FileClass claiming `tag` in its tagNames (the same tag rule as nameFor), with its path. */
  claimingTag(tag: string): { name: string; path: string } | undefined;
}

/**
 * The scene stage list (ADR-1): the FileClass claiming `sceneTag`; along its extends chain, base
 * first, the first field named "status" that has values (the editor's first-declaration rule).
 * No such FileClass → FORGE_STAGES / "no-fileclass"; no values → FORGE_STAGES / "no-status-values".
 * Never throws.
 */
export function sceneStages(fileClasses: StageFileClasses | null, sceneTag: string): SceneStages;

/**
 * The stages that count as written (ADR-5): the threshold and every later stage in `stages`.
 * Threshold = `writtenFrom` when it is in `stages`; else "revised" when present; else the last stage.
 */
export function writtenStages(stages: readonly string[], writtenFrom: string | null):
  { threshold: string; written: ReadonlySet<string>; fellBack: boolean };

// fileclass/fileClassVault.ts — FileClassCache gains (ADR-1)
claimingTag(tag: string): { name: string; path: string } | undefined; // classesIn + tagNames rule, stripHash

// workspace/boardGrouping.ts — ADR-2
export const STATUS_VOCAB = FORGE_STAGES;        // kept as an alias for the fallback; no other reader
export interface BoardColumn {
  role: "value" | "unknown" | "none" | "new";    // + "unknown": a value outside the fixed list
  /** Status columns ("value" and "unknown"): the stage's CSS class from stageStyle; replaces `color`. */
  stageClass?: string;
  // key for unknown: "status:<value>" (same scheme as list columns; values are disjoint from the list)
}
export interface BoardContext { statuses: readonly string[]; characters: readonly Link[]; locations: readonly Link[]; }
// statuses = sceneStages(...).stages; GROUPINGS.status:
//   valueOf(row)        → row.status !== "" ? {text, row.status} : null       (no longer filters)
//   fixedValues(ctx)    → ctx.statuses (all drawn, empty included)
//   isKnown?(v, ctx)    → ctx.statuses.includes(text)                         (NEW optional hook)
//   field(ctx)          → { name:"status", type:"select", values:[...ctx.statuses] }
export function groupField(groupBy: BoardGroupBy, ctx: BoardContext, value?: ColumnValue):
  { key: string; field: FieldSpec };           // ctx added: the status field's values come from it

// workspace/renderShared.ts — ADR-3
/** The forge names with their own colour; anything else is neutral. */
export const FORGE_STAGE_TONES: ReadonlySet<string>; // = new Set(FORGE_STAGES)
export interface StageStyle { cls: string; known: boolean } // cls: "sf-st sf-st--draft" | "sf-st sf-st--neutral [sf-st--unknown]"
export function stageStyle(status: string, stages: readonly string[]): StageStyle;
/** Badge with stageStyle classes; an unknown stage gets title + aria-label "<value>, not in the stage list". */
export function appendStatusBadge(parent: HTMLElement, status: string, stages: readonly string[]): HTMLElement | null;
// removed: STATUS_COLUMN_COLORS, statusColumnColor

// workspace/renderNavigator.ts — ADR-5
export interface NavigatorData {
  actGroups: Group[]; plotlineGroups: Group[]; tally: Record<string, number>;
  written: ReadonlySet<string>;               // NEW: from writtenStages(); replaces the WRITTEN constant
  stages: readonly string[];                  // NEW: for the tally order (orderedTally)
}
/** Tally label order (M6): list stages in list order (only those with scenes), then values not in the
 *  list by localeCompare; "" (no status) is left out of the label, as today. Pure. */
export function orderedTally(tally: Record<string, number>, stages: readonly string[]): [string, number][];

// anvil/AnvilView options — ADR-6 (copy of `board`)
timeline?: {
  getSwimlaneBy: (scopeKey: string) => SwimlaneKey;
  onSwimlaneByChange: (scopeKey: string, key: SwimlaneKey) => void;
};

// types/index.ts — ADR-5, ADR-6
writtenFrom: string | null;
timelineSwimlaneBy: Record<string, SwimlaneKey>;
export function normalizeWrittenFrom(v: unknown): string | null;
export function normalizeTimelineSwimlaneBy(v: unknown): Record<string, SwimlaneKey>;

// settings/sceneStagesRow.ts (NEW) — ADR-7
export interface SceneStagesRowDeps {
  current: () => SceneStages;                       // sceneStages(cache, entityTags().scene)
  getWrittenFrom: () => string | null;
  setWrittenFrom: (stage: string) => Promise<void>; // settings.writtenFrom = stage; saveSettings
  openFile: (path: string) => void;                 // app.workspace.openLinkText(path, "", false)
}
export function renderSceneStagesRow(setting: Setting, deps: SceneStagesRowDeps): void;
```

#### Application Data Models

```pseudocode
ENTITY: SceneStages (NEW, derived, never stored) — stages + source
ENTITY: BoardColumn (MODIFIED) — role + "unknown"; color → stageClass
ENTITY: NavigatorData (MODIFIED) — + written
ENTITY: PluginSettings (MODIFIED) — + writtenFrom, + timelineSwimlaneBy
ENTITY: SceneRow (UNCHANGED shape) — status: string; mapper now takes a list's first string entry
```

#### Integration Points

```yaml
- from: FileClassCache.subscribe
  to: AnvilView._reconcile (exists) and SidebarView._onFileClassesChanged (extended to redraw the Navigator tab)
  data: "change signal; consumers call sceneStages() again on redraw"
- from: entity tag change (scene tag)
  to: views redraw (existing entityTags onChange path)
  data: "the tag sceneStages looks up"
- from: AnvilView._renderKanban
  to: boardModel + renderKanban
  data: "BoardContext.statuses = stages; stages for badges"
- from: AnvilView._renderTimeline / _renderPlotgrid
  to: renderTimeline / renderPlotgrid
  data: "stages (for stageStyle)"
- from: SidebarView._renderNavigatorTab
  to: renderNavigator
  data: "written = writtenStages(stages, settings.writtenFrom).written"
- from: SettingsTab "Scene stages" row
  to: main.ts setWrittenFrom → saveSettings → SidebarView.refreshNavigator() on each open Workbench
- External: none. Metadata Menu not required; Longform untouched.
```

### Implementation Examples

#### Example: sceneStages, traced

**Why this example:** the FileClass rule has a chain, a tag lookup and two fallbacks.

```
Vault A (shipped): fc-scene.md tagNames [manuscript/scene], status valuesList {1:idea … 6:final}
  claimingTag("manuscript/scene") → {name "fc-scene", path "00 Meta/FileClasses/fc-scene.md"}
  resolveFileClassChain("fc-scene") → [fc-scene]; first field "status" with values → idea…final
  → { stages [idea,outline,draft,revised,done,final], source {fileclass, fc-scene, …} }

Vault B (three stages): status valuesList {1:" todo", 2:"writing", 3:"done", 4:"writing"}
  trim + dedupe (first wins) → [todo, writing, done]

Vault C: fc-scene-mine extends fc-scene; fc-scene-mine claims the tag and redeclares status [a,b]
  chain base first = [fc-scene, fc-scene-mine]; first "status" with values is fc-scene's
  → the six forge stages (the editor shows the same list: first declaration wins, fieldModel.ts)
  source = {fileclass, name "fc-scene", …}: the settings row names the file to edit.

Vault D: no FileClass claims manuscript/scene        → FORGE_STAGES, {builtin, "no-fileclass"}
Vault E: fc-scene's status is Input or has no values → FORGE_STAGES, {builtin, "no-status-values"}
```

`source.name` is the chain link that supplied the field, not necessarily the claiming leaf. That is
the file the writer must edit.

#### Example: boardModel under Status with unknown values

```
stages = [todo, writing, done]
rows: S1 todo, S2 writing, S3 draft, S4 outline, S5 draft, S6 "", S7 done
valueOf: S1 todo … S6 null → none
isKnown: draft, outline → false
columns:
  status:todo    value   [S1]
  status:writing value   [S2]
  status:done    value   [S7]
  status:draft   unknown [S3,S5]     ← unknown columns by name (localeCompare): draft, outline
  status:outline unknown [S4]
  none           none    [S6]        "No status"
Every row exactly once (Rule 5). An unknown column with no scenes is never produced (it only exists
from values found), so moving its last card out removes it on the next render.
```

#### Example: what the Board strategy does with unknown columns

```
neighbour(key) from own column index i, direction d:
  j = i + d; while columns[j] exists and columns[j].role === "unknown" and j !== i: j += d
  → the first list / none / new column in that direction (own unknown column never a target of ←/→)
computeDrop(card S3 in status:draft, target column C):
  C.role === "unknown" and C.key !== own key → return []            // refused, card snaps back, no write
  C.key === own key → spec 019 same-column path: only order (status kept)
  C.role === "value" → re-check: C.value.text ∈ current ctx.statuses, else return []
                     → [status = text, order]
  C.role === "none"  → [status removed, order]   // deliberate, undoable (PRD edge case)
```

The drop re-check uses `ctx.statuses` captured at the render the drag started in. A FileClass edit
during a drag fires `_reconcile`, and the re-render replaces the board and the handler's targets. A
drop that still lands on a stale column is refused by the check, because the strategy's `ctx` is
rebuilt on the re-render.

#### Example: writtenStages, traced

```
stages [idea,outline,draft,revised,done,final], writtenFrom null      → threshold revised → {revised,done,final}
same, writtenFrom "done"                                              → {done,final}
same, writtenFrom "written" (stale)                                   → revised, fellBack true
[todo,writing,done], writtenFrom null                                 → no revised → last: {done}
[todo,writing,done], writtenFrom "writing"                            → {writing,done}
[only], null                                                          → {only}
Navigator: tally {draft 2, revised 1, final 1, outline 1 (unknown), "" 1}; written {revised,done,final}
  → done = 2 of 6 = 33 %; label "draft 2 · revised 1 · final 1 · outline 1" (orderedTally: list order
    draft, revised, final; then outline, which is not in the list; listed, not counted)
```

#### Test Examples as Interface Documentation

```ts
it("uses the claiming FileClass's status values in order, trimmed and de-duplicated", () => {
  // claimingTag → fc-scene with valuesList {1:" todo",2:"writing",3:"done",4:"writing"}
  // expect(sceneStages(cache, "manuscript/scene").stages).toEqual(["todo","writing","done"])
});
it("refuses a drop into another column's unknown stage and writes nothing", () => {
  // stages [todo,writing,done]; S1 in status:todo; target body of status:draft (unknown)
  // expect(strategy.computeDrop(cardS1, draftBody, ctx)).toEqual([])
});
it("never offers an unknown column to ←/→", () => {
  // columns todo, writing, done, draft(unknown), none; card in done; → lands in none
});
```

## Runtime View

### Primary Flow

#### Primary Flow: the writer switches to three stages and moves an old scene

1. The writer edits `fc-scene.md`: `status` values become `todo`, `writing`, `done`.
2. `FileClassCache` drops its generation and notifies once per burst (debounced). The Anvil's
   `_reconcile` redraws, and the Workbench's `_onFileClassesChanged` redraws the Navigator if it is
   the active tab.
3. `_renderKanban` calls `sceneStages(cache, entityTags().scene)` and builds
   `BoardContext { statuses: [todo, writing, done] }`. `boardModel` emits the list columns, then
   `draft` and `outline` as unknown columns, then "No status". Nothing is written.
4. The writer drags S3 from `draft` to `writing`. The strategy returns
   `[status = "writing", order]`, and the handler flushes one `commitMany`, one undo step.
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
  AV->>SS: sceneStages(cache, sceneTag)
  SS-->>AV: [todo, writing, done]
  AV->>BM: boardModel(rows, "status", ctx)
  BM-->>AV: list cols + unknown(draft, outline) + none
  W->>IH: drag S3 → writing
  IH->>AV: computeDrop → [status writing, order]
  IH->>FW: onWrite(S3, entries, group)
  FW-->>AV: re-render
```

#### Secondary flow: "Counts as written from"

1. The writer opens Settings › Story Forge › Scene stages. The row reads `sceneStages(…)` and shows
   the stages, the source line ("From fc-scene" with an Open button, or "Built-in _forge stages")
   and the dropdown.
2. The dropdown's options are the stages in order. Its value is `writtenStages(...).threshold`, and
   when `fellBack` is true a note says the stored stage is no longer in the list.
3. On change, `settings.writtenFrom = stage` and the settings are saved. `saveSettings` notifies only
   `sectionSources` today (`main.ts:659`), so `setWrittenFrom` (wired in `main.ts`) also asks each open
   Workbench to redraw its Navigator tab (`SidebarView.refreshNavigator()`, the same redraw ADR-4 uses).
   No note is written.

#### Secondary flow: swimlane key

1. The writer picks "Location" in the Timeline bar. `timeline.onSwimlaneByChange(scopeKey,
   "location")` stores it (`plotline` deletes the entry), then `_render()`.
2. On open or after a scope change, `_syncToggle` sets the select from `getSwimlaneBy(scopeKey)`. A
   stale or missing value means `plotline`.

### Error Handling

- **FileClass unreadable, malformed, a cycle, or no `status` values:** `resolveFileClassChain` never
  throws and skips bad links; `sceneStages` falls back to `FORGE_STAGES` with a reason, which the
  settings row shows. No notice, no console noise beyond the reader's existing `warnOnce`.
- **No FileClass cache** (the cache is not wired, e.g. in some tests): `sceneStages(null, …)` gives
  the built-in list with reason `no-fileclass`.
- **Refused drop into an unknown column:** returns `[]`. The handler writes nothing and the card
  snaps back on re-render. No error.
- **Stale target (the list changed during a drag):** refused by the re-check against `ctx.statuses`.
  Nothing is written.
- **Write rejected:** spec 019's existing `onError` → `_surfaceWriteError` path, unchanged.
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
| unknown | each non-empty `status` value not in the list, only when held by a scene in scope | `localeCompare` by value |
| none | scenes with no or empty `status` | always drawn, last |

Value matching is exact after trimming (Rule 2). `mapSceneRow` trims `status` (today it does not):
`" draft "` is a match for `draft`, `Draft` is not. A list `status` → its first string entry,
trimmed.

`stageStyle(status, stages)`:

| In the list | Forge name | Class |
|---|---|---|
| yes | yes | `sf-st sf-st--<name>` |
| yes | no | `sf-st sf-st--neutral` |
| no | either | `sf-st sf-st--neutral sf-st--unknown` |

An unknown value is always neutral, even when it is named like a `_forge` stage (for example `draft`
after the writer switched to three stages). F2 ("neutral style and marks it as not in the list")
decides here. F3's forge colour applies only to stages in the list.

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
- pattern: Drawn row in the declarative settings tab (spec 013)
- pattern: Data-driven style through a CSS custom property, not inline colour (#49, appendDot)

# New patterns
- pattern: Derived vocabulary — read from the FileClass on every render, never stored (ADR-1)
- pattern: One stage style helper for all surfaces (ADR-3)
```

### User Interface & UX (if applicable)

Visual details are bound to the signed-off `mockups.html` (CON-3). The design commits to:

- **Unknown-stage column:** `div.sf-kb-col.sf-kb-col--unknown`, with `data-sf-col-key="status:<v>"`
  and `data-sf-col-unknown`, and no `data-sf-status` (that attribute stays reserved for list columns,
  for the live tests). Its header shows the value, then "· not in the list" in italic, then the count; a dashed ring dot
  (M2, P2). The column border and the header rule are dashed. The body has no drop hint, because the
  column is not a target. While an armed drag hovers it, the column gets no `sf-kb-col--over` outline,
  and the body gets `cursor: not-allowed` (`sf-kb-col--refuse`, P5, M3b).
- **Card in an unknown column:** `data-sf-card-status` holds the raw value. The aria label is
  `cardAnnouncement(scene, "<value>, not in the stage list")`, so a screen reader hears it.
- **Badges** (card, Timeline, Plotgrid; P1 option B): the text is the stage name in `--text-muted`.
  A `::before` dot (7 px) carries `--sf-st-color`:
  - `sf-st--neutral` draws a hollow ring;
  - `sf-st--unknown` draws a dashed ring and appends an italic "?" (a span `sf-st-q`, `aria-hidden`).

  Unknown badges also get `title="Not in the stage list"` and the aria text "<value>, not in the stage
  list". The Plotgrid keeps its uppercase 9 px cell text. Its status text takes the stage dot instead
  of the plotline colour, and the plotline colour stays on the cell's left border (P3, M5c).
- **Colours** (signed off, M1b): `styles.css` sets `--sf-st-color` per class from theme variables:
  - `idea` → `--text-muted` (filled)
  - `outline` → `--color-cyan`
  - `draft` → `--color-orange`
  - `revised` → `--color-blue`
  - `done` → `--color-green`
  - `final` → `--color-purple`
  - `neutral` → `--text-muted`, drawn as a ring (P4)

  The Board column dot uses the same class and the same ring/dashed-ring shapes, through a class, not
  `setCssProps`.
- **Keyboard:** ←/→ walk list columns, "No status" and the card's own unknown column; foreign
  unknown columns are skipped. Announcements use spec 019's `describeKeyMove`.
- **Settings** (M7, P6): the "Scene stages" group after Vault folders, with one drawn row:
  - name "Scene stages";
  - the stages as an inline list;
  - the source line, with an "Open FileClass" button when the source is a FileClass;
  - the "Counts as written from" dropdown;
  - the fallback note, worded "“<stored>” is no longer a stage, so <rule> is used.".

  Texts as in M7a–M7d. Sentence case. On a phone the row stacks, which is Obsidian's default `Setting` behaviour.
- **Navigator:** unchanged layout; the progress fill uses the threshold set; the tally label is in `orderedTally` order (M6).

#### UI Visualization Guide

`mockups.html` M1–M10, signed off on 2026-12-26, is the contract (CON-3). The state inventory and the
contrast table are in the file.

### System-Wide Patterns

- **Security:** no new user input reaches the vault. Stage names are rendered as text
  (`createSpan` `text`). `statusSlug` is used only on forge names, so class names are bounded.
- **Error handling:** fallbacks, never throws (above).
- **Performance:** `sceneStages` runs per render. It does one `claimingTag` (the folder scan is
  already held by the cache generation) and one chain walk over cached frontmatter: O(FileClasses +
  chain length). `boardModel` stays O(rows + stages).
- **Logging:** none new; the reader's existing `warnOnce`.
- **i18n:** English only.

### Multi-Component Patterns (if applicable)

None beyond the integration points above.

## Architecture Decisions

All confirmed by the user on 2026-12-21.

- [x] **ADR-1 The stage list is derived per render by `sceneStages`, from the FileClass that claims
  the scene tag.** The rule: the FileClass whose `tagNames` contains the scene entity tag; along its
  `extends` chain, base first, the first `status` field with values; trimmed and de-duplicated. No
  such FileClass, or no values, gives `FORGE_STAGES` with a reason. The list is never stored.
  `FileClassCache` gains `claimingTag(tag)`.
  - Rationale: one fact, one place. It reuses the editor's chain rule, and the cache already
    notifies on change.
  - Trade-off: a vault whose scenes declare their own `fileClass:` key without a claiming tag gets
    the built-in list. The settings row shows the source, so this is visible. Alternatives rejected:
    falling back to a FileClass named `fc-scene`, and always reading `fc-scene`.
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-2 Unknown stages are a Board column role, declared through the grouping table.**
  `BoardColumn.role` gains `"unknown"`. `GroupingSpec.isKnown?` is declared by Status only.
  Unknown-stage columns come after the list columns, by name, and only when occupied. A drop into
  another column's unknown stage returns `[]`, and ←/→ skip foreign unknown columns. A drop onto a
  list column re-checks its value against the current list.
  - Rationale: F2. It prevents the value loss of 019 ADR-3, and keeps 019's "no grouping branch
    outside the table".
  - Trade-off: the strategy gains one refusal path and the key walk one skip loop.
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-3 One stage colour system.** `stageStyle(status, stages)` gives `sf-st` +
  `sf-st--<forge name>` for a forge name in the list, and `sf-st--neutral` otherwise; an unknown
  value adds `sf-st--unknown`. `styles.css` maps each class to `--sf-st-color` from theme variables.
  The hex map, `statusColumnColor`, and the per-surface `.sf-tl-st--*` / `.sf-pg-cell-status--*`
  colour rules are removed.
  - Rationale: F3. It removes the `done` dot/badge mismatch, and a theme can restyle stages.
  - Trade-off: the outline, draft and revised hues change slightly, and badges move from coloured text
    to a dot plus muted text (P1, for contrast). The mockup shows before and after (M1, M10).
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-4 The Navigator redraws on a FileClass change.** `SidebarView._onFileClassesChanged`
  also redraws the Navigator tab when it is active.
  - Rationale: F1 "without a restart".
  - Trade-off: one extra render per FileClass burst (debounced).
  - User confirmed: Yes (2026-12-21).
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
  default is corrected from POV to Plotline, today's actual default.
  - Rationale: F5. The in-memory `_swimKeyByScope` and its false "persisted" comment go.
  - Trade-off: entries for renamed scopes linger as a few bytes, as with `boardGroupBy`.
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-7 A drawn "Scene stages" settings row.** It shows the list, the source with an "Open
  FileClass" button, the "Counts as written from" dropdown, and a fallback note, in its own group,
  "Scene stages".
  - Rationale: F4 + F6 in one place. The declarative controls cannot take dynamic options or a
    source line.
  - Trade-off: one more drawn row to test by hand in the live run.
  - User confirmed: Yes (2026-12-21).
- [x] **ADR-8 `mapSceneRow` takes a list `status`'s first string entry, trimmed.**
  - Rationale: the PRD edge case, matching other single-value fields in spec 019.
  - Trade-off: a drop then writes a single value, replacing the list (deliberate, undoable).
  - User confirmed: Yes (2026-12-21).

## Quality Requirements

- **Correctness:**
  - every in-scope scene is in exactly one Board column for any stage list (property test over
    random lists and rows, including unknown values);
  - no drop or key move ever produces a `status` value outside the current list (asserted on
    `CommitEntry[]` across all column pairs).
- **Parity:** with `FORGE_STAGES`, the existing Board, Timeline, Plotgrid and Navigator tests stay
  green, except the asserted colour classes and the removed `written`, which are updated on purpose.
- **No writes:** opening the views, redrawing, changing the FileClass and changing either setting
  call no frontmatter writer (spy on `processFrontMatter`).
- **Accessibility:**
  - unknown markers are text, not colour only;
  - unknown columns and cards are announced as "not in the stage list";
  - ←/→ never land on a refused target.
- **Contrast:** badge text is `--text-muted`, which reaches 4.5:1 or more in both default themes
  (6.69:1 light, 7.95:1 dark; mockup M10). The stage colour is decorative, since the stage name is
  always written (WCAG 1.4.1).
- **Performance:** a render with 200 scenes and 10 stages stays within today's Board render budget.
  Not gated; perf tests are noise here.
- **Mutation check:** each new test is shown to fail against the mutation it guards.

## Acceptance Criteria

| PRD | System criterion |
|---|---|
| F1 list | WHEN grouped by Status and the claiming FileClass's `status` has values, THE SYSTEM SHALL emit one `status:<v>` value column per stage in FileClass order, empty ones included, then `none` |
| F1 fallback | IF no FileClass claims the scene tag or its `status` has no values, THEN THE SYSTEM SHALL use `FORGE_STAGES` and every view SHALL draw as before (CON-4) |
| F1 no restart | WHEN the FileClass changes, THE SYSTEM SHALL redraw the Anvil and the active Navigator with the new list |
| F1 no write | WHEN the list changes or a view draws, THE SYSTEM SHALL call no frontmatter writer |
| F1 keys | WHEN ←/→ is pressed on a focused card, THE SYSTEM SHALL move it to the next list, `none` or own column in model order |
| F1 trim/dedupe | THE SYSTEM SHALL trim stage values and keep only the first of duplicates |
| F2 columns | WHEN scenes hold values outside the list, THE SYSTEM SHALL emit one `unknown` column per value, by name, after the list and before `none`, with a "not in the list" text marker |
| F2 empty | WHEN an unknown column has no scene, THE SYSTEM SHALL not draw it |
| F2 own column | WHEN a card is dropped in its own unknown column, THE SYSTEM SHALL write only `order` and keep `status` |
| F2 refuse | WHEN a card is dropped into another column's unknown stage, THE SYSTEM SHALL return no entries and write nothing |
| F2 none | WHEN a scene has no or an empty `status`, THE SYSTEM SHALL place it in `none` |
| F2 badges | WHEN an unknown value is shown on a card, Timeline or Plotgrid, THE SYSTEM SHALL use `sf-st--neutral sf-st--unknown` with title and aria "not in the stage list"; the Navigator SHALL list it in the tally and not count it as written |
| M6 tally order | THE SYSTEM SHALL order the Navigator tally label by list order, then values not in the list by name |
| F3 same colour | THE SYSTEM SHALL give a forge-named stage in the list the same `sf-st--<name>` class on column dot, card badge, Timeline badge and Plotgrid cell |
| F3 neutral | THE SYSTEM SHALL give any other stage `sf-st--neutral` |
| F3 themes | THE SYSTEM SHALL draw badge text in `--text-muted` and carry the stage colour only in the dot, in light and dark (P1) |
| F4 setting | WHEN the settings open, THE SYSTEM SHALL offer the stages in order in "Counts as written from", valued at `writtenStages().threshold` |
| F4 threshold | THE SYSTEM SHALL count the threshold and every later stage as written, and no other |
| F4 default | WHEN `writtenFrom` is null with the forge list, THE SYSTEM SHALL count revised, done and final |
| F4 stale | IF `writtenFrom` is not in the list, THEN THE SYSTEM SHALL use `revised` if present, else the last stage, and the row SHALL say it fell back |
| F4 no write | WHEN the setting changes, THE SYSTEM SHALL write `data.json` only |
| F5 remembered | WHEN a scope's swimlane key was chosen, THE SYSTEM SHALL restore it after a scope switch or restart |
| F5 default | WHEN a scope has no stored key, THE SYSTEM SHALL group swimlanes by plotline (PRD corrected, ADR-6) |
| F5 stale | IF a stored key is not a `SwimlaneKey`, THEN THE SYSTEM SHALL use plotline |
| F6 source | WHEN the source is a FileClass, THE SYSTEM SHALL show the stages in order, the FileClass name and an "Open FileClass" button that opens its path |
| F6 built-in | WHEN the source is built-in, THE SYSTEM SHALL say the built-in `_forge` stages are in use |
| Edge: list value | WHEN `status` is a list, THE SYSTEM SHALL use its first string entry, trimmed |

## Risks and Technical Debt

### Known Technical Issues

- `_swimKeyByScope`'s comment claims persistence that does not exist (`AnvilView.ts:350`); ADR-6
  fixes it.
- `renderNavigator`'s `WRITTEN` holds `written`, which is not a stage. ADR-5 removes it.
- Today a card with an unknown status reports `data-sf-card-status=""` and is announced as "no
  status", although its badge shows the value. ADR-2 fixes it.
- `mapSceneRow` does not trim `status`. This spec trims it (Complex Logic), which can move a scene
  whose value has stray spaces from "No status" into its list column. That is intended.

### Technical Debt

- The vault helper scripts (`scene-status-set.js`, `scene-status-advance.js`) keep their own list
  (PRD Won't). A later spec could point them at the FileClass.
- The Plotlines tab's status trail stays unstyled (out of the five surfaces).
- `sceneStages` is computed per render, not memoised. If profiling ever shows cost, memoise per
  cache generation.

### Implementation Gotchas

- **Chain order:** `resolveFileClassChain` returns base first, and the editor takes the first
  declaration. A leaf that redeclares `status` does not override the base. The settings row's
  source names the link that supplied the field, so the writer edits the right file.
- **`valuesList` order:** keys `"1"…"n"` are integer-like, so `Object.values` returns them in
  numeric order, which is Metadata Menu's order. Non-integer keys keep insertion order. Test both.
- **`tagNames` holding `[null]`:** reuse `listOf` / `stripHash` in `claimingTag`; never re-implement
  them (see the comment in `fileClassVault.ts`).
- **Live tests:** `test/live/kanban.ts` uses `data-sf-status` on columns. Keep it on list columns
  only; unknown columns use `data-sf-col-unknown`.
- **Field values for the status write:** `groupField` now needs `ctx`. Every caller, including
  `AnvilView` line 1435 (the chapter board), must pass it.
- **CSS removal:** stylelint flags unused selectors only by convention. Search `styles.css` and
  `src/` for `sf-tl-st--` and `sf-pg-cell-status--` before deleting.
- **Mock:** `createFileClassCache` tests must give `getFileCache` with `frontmatter.tagNames`;
  check that `test/__mocks__/obsidian.ts` `getAllTags` covers it.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Stage | One value of a scene's `status`: its progress step | Board columns, badges, Navigator |
| Stage list | The ordered stages from the scene FileClass, or the `_forge` six | ADR-1 |
| Unknown stage | A `status` value not in the stage list | ADR-2, F2 |
| Threshold | The stage from which scenes count as written | ADR-5, F4 |
| Scene FileClass | The FileClass whose `tagNames` claims the scene entity tag | ADR-1 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| `sceneStages` | Pure resolver of the stage list and its source | `src/workspace/sceneStages.ts` |
| `stageStyle` | Class decision for any stage on any surface | `renderShared.ts` |
| `writtenStages` | Threshold → written set, with fallback | `sceneStages.ts` |
| `--sf-st-color` | CSS custom property per stage class | `styles.css` |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `role: "unknown"` | Board column for a value outside the list; never a drop target from elsewhere | `BoardColumn` |
| `claimingTag` | FileClassCache lookup: the class whose `tagNames` contains a tag | `fileClassVault.ts` |
| `timelineSwimlaneBy` | Per-scope swimlane key in plugin data | `PluginSettings` |

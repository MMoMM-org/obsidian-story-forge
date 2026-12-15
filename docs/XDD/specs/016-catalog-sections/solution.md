---
title: "Codex sections as catalog views"
status: approved
version: "1.0"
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

- **CON-1 Story data stays in frontmatter.** Sections are read-only; section settings (order, on/off)
  are operational state in `data.json` (repo invariant, CLAUDE.md).
- **CON-2 No write on load.** Section view notes are written only by a confirmed *Set up story files*
  (`test/integration/noWriteOnLoad.test.ts`, spec 010 CON-4).
- **CON-3 Additive contracts.** `NoteContext`/`ResolvedEntity` change additively only;
  `QueryEngine.render`/`teardown` signatures stay frozen (spec 004 CON-3). This design adds no engine.
- **CON-4 Mobile.** DQL works on mobile; nothing here uses Node/Electron APIs.
- **CON-5 Kinds are not hardcoded in new code.** The kind vocabulary for user sections and the Library
  groups comes from `schema/*.json` via a generated module.
- **CON-6 Signed-off mockups.** `mockups.html` C1–C8 with P1–P6 are the target; deviations are raised
  before coding.
- **CON-7 Obsidian mock matches the real API.** New Dataview API usage (`query`, `value`) is added to
  `src/types/dataview.d.ts` and the mock exactly as in Dataview's `plugin-api.ts`.
- **CON-8 No inline styles** (`test/noInlineStyles.test.ts`); new styles go to `styles.css`.

## Implementation Context

### Required Context Sources

#### Documentation Context

```yaml
- doc: docs/XDD/specs/016-catalog-sections/requirements.md
  relevance: HIGH
  why: "F1–F7 and their acceptance criteria"
- doc: docs/XDD/specs/016-catalog-sections/mockups.html
  relevance: HIGH
  why: "Signed-off target states C1–C8, P1–P6"
- doc: docs/XDD/specs/016-catalog-sections/research.md
  relevance: HIGH
  why: "Section mapping, DQL drafts, constraints R1–R11"
- doc: docs/XDD/specs/010-ship-vault-artifacts/solution.md
  relevance: HIGH
  why: "Story-files sets, planner actions, records, folder placeholders (ADR-38, ADR-43)"
- doc: docs/XDD/specs/011-configurable-entity-tags/solution.md
  relevance: MEDIUM
  why: "Tag placeholders and re-tag of story files (ADR-58, ADR-59)"
- doc: docs/XDD/specs/004-contextual-panel/solution.md
  relevance: MEDIUM
  why: "Panel renderers (ADR-2), drill nav (ADR-4), CON-3/CON-5"
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: MEDIUM
  why: "Library rows, collection sections (P6), ADR-28 markers, ADR-29 record kinds"
```

#### Code Context

```yaml
- file: src/panel/renderPanel.ts
  relevance: HIGH
  why: "Per-kind dispatch and PanelDeps — gains the kind-sections hook"
- file: src/panel/renderers/{character,location,object,lore,scene,plotline,book,shared}.ts
  relevance: HIGH
  why: "The seven native sections become exported drawers"
- file: src/panel/components.ts
  relevance: HIGH
  why: "section(), linkRow(), emptyLine(), stampLinkEl() reused by the view drawer"
- file: src/views/SidebarView.ts
  relevance: HIGH
  why: "Render pipeline, _renderGen guard, redraw triggers (416-420, 348-352), _onBodyActivate"
- file: src/engines/NativeScopingEngine.ts
  relevance: HIGH
  why: "Builds PanelDeps for renderPanel — wires the section planner and slots"
- file: src/engines/EngineRegistry.ts
  relevance: MEDIUM
  why: "getDataviewApi() (uncached, version-gated) reused by SectionQuery"
- file: src/import/fencedBlock.ts, src/import/queryBlocks.ts
  relevance: MEDIUM
  why: "Reading the DQL block of a view note"
- file: src/import/ViewImporter.ts, src/import/ViewDefinition.ts, src/import/importMessages.ts
  relevance: HIGH
  why: "Parsing and refusing view notes — gains sf-placement/sf-kinds/sf-empty"
- file: src/store/types.ts
  relevance: HIGH
  why: "ViewRecord kind union and applyDefaults"
- file: src/types/index.ts
  relevance: HIGH
  why: "PluginSettings, normalizeSettings, artifact folder settings"
- file: src/artifacts/{artifactTypes,planSetup,executePlan,StoryFilesModal,storyFilesWiring}.ts
  relevance: HIGH
  why: "Story-files sets and the setup dialog — gain the sections set"
- file: scripts/{schema-artifacts,build-artifacts,schema-gen,schema-check,schema-ui-hints}.mjs
  relevance: HIGH
  why: "Artifact index build, dev-vault generation, generated-module pattern"
- file: src/settings/LibrarySection.ts, src/settings/SettingsTab.ts, src/library/collectionStore.ts
  relevance: HIGH
  why: "Library page — SettingsTab.renderLibrary mounts the Sections list; LibrarySection supplies the row pattern only"
- file: src/tags/entityTags.ts
  relevance: MEDIUM
  why: "KIND_ORDER, DEFAULT_ENTITY_TAGS (drift test target)"
- file: test/__mocks__/obsidian.ts (createMockDataviewApi ~2066-2117)
  relevance: HIGH
  why: "Dataview mock gains query()/value"
```

#### External APIs

```yaml
- service: Dataview plugin API (blacksmithgu/obsidian-dataview, src/api/plugin-api.ts)
  doc: https://github.com/blacksmithgu/obsidian-dataview/blob/master/src/api/plugin-api.ts
  relevance: HIGH
  why: "query(source, originFile) → Result<QueryResult,string>; value.isLink / value.toString;
        metadataCache events 'dataview:api-ready', 'dataview:index-ready'"
```

### Implementation Boundaries

- **Must Preserve:** the panel frame (tile, Facts, Fantasy, Reading order, Within), collection sections
  (`collectionSections.ts`), Inspector edit mode, drill navigation, every existing native section's output
  when no view is used, all S11–S17 states of view tabs, the story-files planner rules for the three
  existing sets.
- **Can Modify:** per-kind renderers (extract the seven sections into exported drawers), `PanelDeps`
  (additive), `ViewRecord.kind` (additive), `PluginSettings` (additive), the artifact pipeline (a fourth
  set), SidebarView redraw triggers, the Library page.
- **Must Not Touch:** `QueryEngine` interface, consent gate decisions for existing records, story notes.

### External Interfaces

#### System Context Diagram

```mermaid
graph TB
    Writer[Writer] --> Setup[Set up story files dialog]
    Writer --> Library[Library › Sections]
    Writer --> Codex[Workbench Codex tab]
    Setup -->|writes| Vault[(Vault: 00 Meta/Sections/*.md)]
    Codex -->|reads view note| Vault
    Codex -->|query| DV[Dataview plugin API]
    DV -->|reads| Index[(Dataview index of story notes)]
    Library -->|order, on/off| Data[(data.json settings)]
    Codex -->|reads| Data
```

#### Interface Specifications

```yaml
inbound:
  - name: "Set up story files"
    type: Obsidian command + modal (existing)
    data_flow: "Writer confirms the 'Codex sections' set → files written, records stored"
  - name: "Import from vault"
    type: Obsidian modal (existing)
    data_flow: "A view note with sf-placement: section → ViewRecord kind 'section' or a refusal"
  - name: "Library › Sections"
    type: Settings sub-page list (new)
    data_flow: "Order and on/off per kind → settings.codexSections"

outbound:
  - name: Dataview API
    type: in-process plugin API
    format: "dvApi.query(source, originFile) → Result<QueryResult, string>"
    criticality: MEDIUM (native fallback when absent)

data:
  - name: data.json
    type: Obsidian plugin data
    data_flow: "settings.codexSections, settings.sectionsFolder, artifacts['section/<name>'], views[id] kind 'section'"
  - name: Vault view notes
    type: Markdown with frontmatter + one ```dataview block
    data_flow: "read per section render"
```

### Cross-Component Boundaries

Single plugin; no service boundaries. The boundary that matters is **Dataview computes, Story Forge
draws** (ADR-1): only `SectionQuery` talks to Dataview; everything after it works on plain data.

### Project Commands

```bash
npm run build         # catalog:build + artifacts build + tsc + esbuild
npm test              # vitest
npm run lint          # eslint (obsidianmd) + stylelint
npm run typecheck     # tsc --noEmit
npm run schema:gen    # regenerate vault artifacts + generated TS modules from schema/*.json
npm run schema:check  # gate: generated artifacts and modules in sync
```

## Solution Strategy

- **Architecture pattern:** a per-kind **section plan** (pure) feeds **section slots** in the existing
  native panel. Each slot is filled either by the **native drawer** (today's code, extracted) or by a
  **view drawer** that draws rows from a Dataview query *result* (`dvApi.query`), not Dataview's DOM.
- **Integration approach:** shipped views are a fourth story-files set (`section`), installed by the
  existing planner and tracked by the existing artifact records. User sections are imported view notes
  stored as `ViewRecord` with `kind: "section"`. Order and on/off live in `settings.codexSections`.
- **Justification:** drawing from query data removes the four structural risks found in research at once
  — Component leaks (R2/R10), link routing (R3), count/empty/look parity (R4) — and needs no new engine
  or consent state (DQL only). Reusing story files satisfies CON-2 and gives update/re-tag/keep-edited
  for free.
- **Key decisions:** ADR-1 … ADR-8 below.

## Building Block View

### Components

```mermaid
graph LR
    subgraph Build
      SRC[catalog/sections/*.md] --> ART[schema-artifacts.mjs: set 'section']
      SCH[schema/*.json] --> GK[generatedKinds.ts]
    end
    subgraph Runtime
      SV[SidebarView] --> NSE[NativeScopingEngine]
      NSE --> RP[renderPanel + per-kind renderers]
      RP -->|kindSections hook| SS[SectionSlots]
      SS --> SP[sectionPlan]
      SP --> REG[BUILT_IN_SECTIONS registry]
      SP --> REC[artifact records + ViewRecords + settings.codexSections]
      SS --> SQ[SectionQuery → dvApi.query]
      SS --> VD[drawViewSection]
      SS --> ND[native drawers in renderers]
      LIB[Library › Sections list] --> SP
      IMP[ViewImporter] --> GK
    end
```

| Component | Single responsibility | Owns PRD |
|---|---|---|
| `catalog/sections/*.md` + artifact set `section` | Ship the seven view notes and install them through story files | F1, F2 |
| `BUILT_IN_SECTIONS` registry | Bind each shipped section to kind, label, artifact id, native drawer, native empty text | F1, F3 |
| `sectionPlan` (pure) | Compute the ordered list of sections for a kind and how each is drawn | F3, F6, F7 |
| `SectionSlots` | Reserve slots in order, fill them async through an injected `SectionRunner`, drop stale results, add the Dataview hint | F3 |
| `sectionSources` | Keep a synchronous snapshot of the view records for the planner, refreshed on every view-store write (newest read wins) | F3, F6 |
| `SectionQuery` | Read a view note's DQL, run `dvApi.query`, return rows or an error | F3 |
| `drawViewSection` | Draw a query result as a section: header, count, view label, rows with drill links, empty behaviour | F4, F5 |
| Importer (section placement) | Parse `sf-placement`/`sf-kinds`/`sf-empty`, validate, store `kind: "section"` | F6 |
| `generatedKinds.ts` | The schema's kind vocabulary for validation and grouping | F6, F7 |
| Library `SectionsList` | Per-kind rows: on/off, order, source, remove; mounted in `SettingsTab.renderLibrary` | F7 |
| SidebarView redraw triggers | Codex tab redraws on Dataview ready/index ready and on a section snapshot refresh or settings save; debounce subject metadata changes | F3, F7 |

### Directory Map

```
catalog/
└── sections/                         # NEW: seven shipped DQL view notes (unresolved, {{sf:tag.*}})
    ├── appears-in.md
    ├── scenes-here.md
    ├── object-appears-in.md
    ├── referenced-by.md
    ├── plotline-scenes.md
    ├── book-scenes.md
    └── scene-plotlines.md
scripts/
├── schema-artifacts.mjs              # MODIFY: emit set 'section' from catalog/sections/
├── build-artifacts.mjs               # MODIFY: ID_PREFIX section → "section"
├── schema-gen.mjs                    # MODIFY: write src/schema/generatedKinds.ts; dev vault 00 Meta/Sections
└── schema-check.mjs                  # MODIFY: verify generatedKinds.ts and the section set
src/
├── schema/
│   └── generatedKinds.ts             # NEW (generated): SCHEMA_KINDS
├── sections/                         # NEW
│   ├── builtinSections.ts            # BUILT_IN_SECTIONS registry
│   ├── sectionPlan.ts                # pure planner
│   ├── SectionQuery.ts               # dvApi.query wrapper
│   ├── drawViewSection.ts            # result → DOM
│   ├── SectionSlots.ts               # slot controller (SectionRunner injected)
│   └── sectionSources.ts             # view-record snapshot for the synchronous planner
├── panel/
│   ├── renderPanel.ts                # MODIFY: PanelDeps.kindSections (additive)
│   └── renderers/*.ts                # MODIFY: export the seven native drawers; call the hook
├── engines/NativeScopingEngine.ts    # MODIFY: wire SectionSlots into deps; own render generation ANDed with isCurrent
├── engines/QueryEngine.ts            # MODIFY: EngineRenderOptions.isCurrent (additive, other engines ignore it)
├── engines/rewriteThisLink.ts        # NEW: shared [[this]] rewrite (DQL engine + SectionQuery)
├── views/SidebarView.ts              # MODIFY: passes { isCurrent } from _renderGen; redraw triggers (T4.3)
├── import/{ViewImporter,ViewDefinition,importMessages}.ts  # MODIFY: section placement
├── store/types.ts                    # MODIFY: kind "section", sectionKinds, sectionEmpty
├── types/index.ts                    # MODIFY: codexSections, sectionsFolder
├── types/dataview.d.ts               # MODIFY: query(), value
├── artifacts/{artifactTypes,StoryFilesModal}.ts            # MODIFY: set + folder placeholder + description
└── settings/
    ├── SettingsTab.ts                # MODIFY: mount SectionsList (renderLibrary); Sections folder field (T5.4)
    └── SectionsList.ts               # NEW (LibrarySection.ts supplies the row pattern, unchanged)
styles.css                            # MODIFY: .sf-sec-view, .sf-vtable, .sf-skel, .sf-sec-err, .sf-dv-hint
test/StoryForge/00 Meta/Sections/     # GENERATED by schema:gen (dev vault)
```

### Interface Specifications

#### Interface Documentation References

```yaml
interfaces:
  - name: "Dataview plugin API"
    doc: https://github.com/blacksmithgu/obsidian-dataview/blob/master/src/api/plugin-api.ts
    relevance: HIGH
    sections: [query, value, execute]
```

#### Data Storage Changes

`data.json` (operational state only):

```yaml
settings:
  sectionsFolder: string            # NEW, default "00 Meta/Sections" (folder placeholder sectionsFolder);
                                    # editable in the setup dialog and in Settings next to the other folders
                                    # (T5.4); an install record written before this key existed reads it
                                    # as the default
  codexSections:                    # NEW, default {}
    <kind>:                         # a SchemaKind (SCHEMA_KINDS member)
      order: string[]               # section ids in display order; unknown ids dropped,
                                    # missing ids appended in default order
      off: string[]                 # section ids not drawn in any form
artifacts:
  "section/<name>": ArtifactRecord  # existing record shape (spec 010), new id prefix
views:
  <id>: ViewRecord                  # existing; kind may now be "section"
    sectionKinds: SchemaKind[]      # NEW (kind "section" only), ⊆ SCHEMA_KINDS
    sectionEmpty: "native" | "hide" | { text: string }   # NEW (kind "section" only), default "native";
                                                         # a blank text reads as "native"; built-ins
                                                         # read sf-empty from their installed note at
                                                         # plan time (C4a/C4b), never from data.json
```

Section ids: built-ins `"<kind>.<slug>"` (`character.appears-in`, `location.scenes-here`,
`object.appears-in`, `lore.referenced-by`, `plotline.scenes`, `book.scenes`, `scene.plotlines`); user
sections use their `ViewRecord` id.

#### Internal API Changes

```ts
// src/sections/builtinSections.ts
export interface BuiltInSection {
  id: string;                    // "location.scenes-here"
  kind: SchemaKind;              // from src/schema/generatedKinds.ts
  label: string;                 // "Scenes here"
  artifactId: string;            // "section/scenes-here"
  nativeEmpty: string;           // "No scenes here yet."
  drawNative: (el: HTMLElement, ctx: NoteContext, deps: PanelDeps) => void;
}
export const BUILT_IN_SECTIONS: readonly BuiltInSection[];

// src/sections/sectionPlan.ts (pure)
export type SectionSource =
  | { type: "view"; path: string }            // installed/imported note, Dataview ready
  | { type: "native" }                        // built-in, no usable view
  | { type: "hidden-needs-dataview" };        // user section, Dataview absent
export interface PlannedSection {
  id: string; label: string; source: SectionSource;
  empty: "native" | "hide" | { text: string }; nativeEmpty?: string;
  builtIn?: BuiltInSection;
}
export function planSections(kind: SchemaKind, inputs: {
  settings: Pick<PluginSettings, "codexSections">; views: Record<string, ViewRecord>;
  artifacts: ArtifactRecords; fileExists: (path: string) => boolean;
  viewEmpty: (path: string) => SectionEmpty;   // a view note's sf-empty (built-ins, C4a/C4b)
  dataviewReady: boolean;
}): PlannedSection[];

// src/sections/SectionQuery.ts
export type SectionResult =
  | { ok: true; type: "list"; rows: unknown[] }      // Dataview Literal values
  | { ok: true; type: "table"; headers: string[]; rows: unknown[][] }
  | { ok: false; error: string };
export async function runSectionQuery(app: App, viewPath: string, subjectPath: string): Promise<SectionResult>;

// src/sections/drawViewSection.ts
export function drawViewSection(el: HTMLElement, s: PlannedSection, r: SectionResult, dv: DataviewApi["value"]): void;
export function drawLoadingSection(el: HTMLElement, s: PlannedSection): HTMLElement;

// src/sections/SectionSlots.ts
export interface SectionRunner {          // injected: PanelDeps has no app
  query: (viewPath: string, subjectPath: string) => Promise<SectionResult>;
  dv: DataviewApi["value"] | undefined;
  openSections?: () => void;              // hint link "Sections in the Library…"; absent: no link
}
export function fillKindSections(el: HTMLElement, ctx: NoteContext, deps: PanelDeps,
  plan: PlannedSection[], isCurrent: () => boolean, runner: SectionRunner): void;

// src/panel/renderPanel.ts (additive)
interface PanelDeps { /* … */ kindSections?: (el: HTMLElement, ctx: NoteContext) => void; }

// src/sections/sectionSources.ts
export interface SectionViewsFeed {       // what SidebarView plans and redraws from
  views(): Record<string, ViewRecord>;
  settings(): Pick<PluginSettings, "codexSections">;
  onRefreshed(listener: () => void): () => void;   // returns the unsubscribe
}
export interface SectionSourcesWiring {   // returned by wireSectionSources
  sources: SectionSources; feed: SectionViewsFeed;
  ready: Promise<void>;                   // first view-record read landed, failed or 1 s passed (bounded)
  settingsSaved(): void;                  // plugin saved its settings: runs the feed's listeners
  dispose(): void;
}
```

New optional constructor parameters (omitted: behave as before spec 016): `SidebarView`
`sectionViews?: SectionViewsFeed`; `NativeScopingEngine` `sections?: SectionSources` and
`openSections?: () => void`; `ViewImporter` `installed: () => ArtifactRecords` (defaults to none).
`ViewDefinition` gains `kinds?: SchemaKind[]` (validated kinds, not raw strings).

Validation helpers, shared so the importer and the renderers agree: `isSchemaKind`, `parseSectionKinds`,
`parseSectionEmpty` (`src/store/types.ts`), `normalizeCodexSections`, `normalizeSectionsFolder`
(`src/types/index.ts`) and `dqlQueryKeyword` (`src/import/queryBlocks.ts`, used by the importer and
`SectionQuery`).

#### Application Data Models

```pseudocode
ENTITY: ViewRecord (MODIFIED)
  kind: "view" | "collection" | "card" | "section"      + "section"
  sectionKinds?: SchemaKind[]                             NEW
  sectionEmpty?: "native" | "hide" | { text }             NEW
  BEHAVIORS: a "section" record never gets a Workbench tab, Anvil pill or command

ENTITY: ViewDefinition (MODIFIED, parsed from frontmatter)
  placement?: "section"              ← sf-placement
  kinds?: string[]                   ← sf-kinds (string or list)
  empty?: "native" | "hide" | { text } ← sf-empty ("hide", "native", any other string = text)
```

#### Integration Points

```yaml
inter_component:
  - from: renderers → SectionSlots
    protocol: deps.kindSections(el, ctx) at the replaced section's position
  - from: SectionSlots → sectionPlan → SectionQuery → drawViewSection
    protocol: function calls, async only at SectionQuery
  - from: SidebarView._onBodyActivate
    protocol: unchanged — view rows carry data-sf-link (ADR-28 marker), so drill/open works as for native rows

external:
  dataview:
    integration_type: in-process API (dvApi.query, dvApi.value)
    critical_data: [query results as Literal values, Link.path]
```

### Implementation Examples

#### Example: Shipped view note `catalog/sections/scenes-here.md`

```markdown
---
sf-view: true
sf-version: 1
sf-name: Scenes here
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [location]
sf-description: Scenes whose location is the open note, in story order.
---

Scenes whose `location` names the open note, sorted by story day. Edit the query to change what the
location panel lists; delete this note to get the built-in list back.

```dataview
TABLE WITHOUT ID file.link AS Scene, storyDay AS Day, status AS Status
FROM #{{sf:tag.scene}}
WHERE contains(location, this.file.link)
SORT storyDay ASC, file.name ASC
```
```

Character *Appears in* uses
`choice(contains(pov, this.file.link), "pov", "") AS " "` as a marker column; object *Appears in* uses
`FROM [[]] AND #{{sf:tag.scene}}`; lore *Referenced by* uses `FROM [[]]` with a `choice()` kind column that tests
`econtains(file.etags, "#{{sf:tag.<kind>}}")` (Dataview's `contains` substring-matches list items and
`file.tags` holds parent tags, so `contains(file.tags, …)` would misclassify prefix-sharing and child tags);
scene *Plotlines* is `LIST WITHOUT ID p FLATTEN this.plotlines AS p WHERE file.path = this.file.path`.
Drafts for all seven are in `research.md` §2 and are verified against `schema/*.json` by the existing
catalog field check (`test/catalog/catalogDataview.test.ts:198`), extended to `catalog/sections/`.

#### Example: Planning a location panel (traced)

Inputs: kind `location`; settings `codexSections.location = { order: ["v-events","location.scenes-here"], off: [] }`;
artifact record `section/scenes-here → 00 Meta/Sections/scenes-here.md` (file exists); ViewRecord `v-events`
`{ kind: "section", sectionKinds: ["location"], source: "Notes/Views/events-here.md" }`.

| Step | Dataview ready | Result |
|---|---|---|
| 1. Candidates for `location` | — | built-in `location.scenes-here`; user `v-events` |
| 2. Apply order | — | `[v-events, location.scenes-here]` (missing ids would be appended) |
| 3. Drop `off` | — | none dropped |
| 4a. Source of `location.scenes-here` | yes | record path exists → `view` (`00 Meta/Sections/scenes-here.md`) |
| 4b. Source of `v-events` | yes | `view` (`Notes/Views/events-here.md`) |
| 4a'. same | **no** | → `native` |
| 4b'. same | **no** | → `hidden-needs-dataview` (counted for the hint) |

Note the mockups C1/C7 show the default order (built-in first); this trace shows a reordered list.

#### Example: Drawing a TABLE result

`dvApi.query` returns `{ type: "table", headers: ["Scene","Day","Status"], values: [[Link(Night Watch), 2, "draft"], …] }`.
`drawViewSection` → `section(el, "Scenes here", { count: 4 })`, adds the view label (P1, `title` = note
path), then a `table.sf-vtable`: each `Link` cell becomes `stampLinkEl(display, link.path)` (carries
`data-sf-link`), arrays are joined with ", " (links inside stay links), every other value is
`dv.value.toString(v)`. Zero rows → `empty` rule: `hide` (no section), `{text}` (that text), `native`
(the built-in's `nativeEmpty`, or "Nothing yet." for a user section).

#### Test Examples as Interface Documentation

```ts
it("falls back to the native drawer per section when Dataview is absent", () => {
  const plan = planSections("location", { ...inputs, dataviewReady: false });
  expect(plan.map((s) => [s.id, s.source.type])).toEqual([
    ["location.scenes-here", "native"],
    ["v-events", "hidden-needs-dataview"],
  ]);
});

it("draws view rows as drill links", () => {
  drawViewSection(el, planned, { ok: true, type: "list", rows: [link("Scenes/Night Watch.md")] }, dvValue);
  expect(el.querySelector("[data-sf-link]")?.getAttribute("data-sf-link")).toBe("Scenes/Night Watch.md");
});
```

## Runtime View

### Primary Flow

#### Primary Flow: Writer opens a location note (Dataview ready, sections installed)

1. SidebarView resolves the subject (debounced 200 ms) → `NativeScopingEngine.render` → `renderLocation`.
2. The renderer draws tile, Facts, Within, collection sections (sync, unchanged).
3. At the old *Scenes here* position it calls `deps.kindSections(el, ctx)`.
4. `fillKindSections` asks `planSections("location", …)`, then for each planned section in order:
   - `native` → `builtIn.drawNative(el, ctx, deps)` synchronously;
   - `view` → `drawLoadingSection` (header + skeleton, P3) into a slot, then async
     `runSectionQuery(app, path, ctx.activeFile.path)`; on return, if `isCurrent()` the slot is replaced
     by `drawViewSection`, else the result is dropped;
   - `hidden-needs-dataview` → counted; after the loop, one `.sf-dv-hint` if the count > 0.
5. The renderer continues with the remaining native sections (Locations children).

```mermaid
sequenceDiagram
    participant SV as SidebarView
    participant R as renderLocation
    participant SS as SectionSlots
    participant SQ as SectionQuery
    participant DV as Dataview
    SV->>R: render(ctx) [gen = n]
    R->>SS: kindSections(el, ctx)
    SS->>SS: planSections("location")
    SS->>SS: slot + skeleton
    SS->>SQ: runSectionQuery(path, subject)
    SQ->>DV: query(body, subject)
    DV-->>SQ: Result<table>
    SQ-->>SS: SectionResult
    SS->>SS: isCurrent()? drawViewSection : drop
```

### Error Handling

| Error | Where | Behaviour |
|---|---|---|
| Dataview absent/disabled/too old | `planSections` (`getDataviewApi` undefined) | built-ins native, user sections hidden + hint (C2) |
| Dataview index not ready | `NativeScopingEngine` (reads `dvApi.index.initialized`, passes `dataviewReady` to the pure `planSections`) | treated as not ready; redraw on `dataview:index-ready` (ADR-8, T4.3) |
| Built-in view note missing (deleted/moved) | `planSections` (`fileExists` false) | native |
| User view note missing (deleted/moved) | `SectionQuery` (read fails) | section shows "Dataview: The view note <path> is missing." (the error slot of C5b) |
| View note has no/two DQL blocks | `SectionQuery` | `{ok:false, error:"The view note has no single dataview block."}` → C5b box |
| Query parse/execution error | `dvApi.query` → `successful:false` | `Dataview: <error>` inside that section only (C5b) |
| Query type TASK/CALENDAR (edited later) | `SectionQuery` | `{ok:false, error:"Sections support TABLE and LIST queries."}` |
| Stale result after note switch | `SectionSlots` | dropped via `isCurrent()` |
| Unknown kind in stored settings | `normalizeSettings` | entry ignored (kept on disk until the next save) |

### Complex Logic

**`planSections(kind)`** — see the traced example above. Rules: candidates = built-ins with that kind +
`ViewRecord`s of kind `section` whose `sectionKinds` include it (`character-fantasy` never appears as a
kind; those notes classify as `character`); order by `codexSections[kind].order`, unknown ids dropped,
missing ids appended (built-ins in registry order, then user sections by name); drop ids in `off`;
source per section as in the error table.

## Deployment View

Single plugin; ships in `main.js`. The artifact index (with the new set) is inlined at build as today.
No migration: existing installs see the new set as `create` items the next time they open
*Set up story files*; nothing changes for them until they confirm. `minAppVersion` unchanged.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
existing:
  - pattern: story-files artifact sets + planner (spec 010/011)
    relevance: HIGH
  - pattern: generated TS module checked by schema:check (generatedUiHints.ts)
    relevance: HIGH
  - pattern: data-sf-link marker + delegated body handler (spec 004 ADR-4, spec 008 ADR-28)
    relevance: HIGH
  - pattern: render generation guard (SidebarView._renderGen)
    relevance: MEDIUM
new:
  - pattern: "Dataview computes, Story Forge draws" (query result → own DOM)
    relevance: HIGH
```

### User Interface & UX

Target states are `mockups.html` C1–C8. Mapping to code:

| Mockup | Code |
|---|---|
| C1 view section, count, view label with path (P1), table (P2) | `drawViewSection` |
| C2 native fallback + hint (P6) | `planSections` + `fillKindSections` |
| C3 scene Plotlines as list | `scene-plotlines.md` (LIST) |
| C4 empty: hide / text / native | `sectionEmpty` (user), the installed note's `sf-empty` (built-in, `SectionPlanInputs.viewEmpty`) + `drawViewSection` |
| C5a skeleton (P3), C5b error | `drawLoadingSection`, error branch |
| C6 fourth set, folder `00 Meta/Sections` (P4), description | artifact set `section`, `StoryFilesModal` |
| C7 Library › Sections (P5) | `SectionsList` |
| C8 import refusals | `ViewImporter` + `importMessages` |

Accessibility: view rows use `stampLinkEl` (role=link, keyboard as native); table has `<th scope="col">`;
skeleton has `aria-busy="true"` on the section body; hint is `role="status"`; Library controls carry
row and kind in their accessible names (C7 note).

### System-Wide Patterns

- **Security:** DQL only (no code execution); refuse `dataviewjs`/`bases` placement at import.
- **Error handling:** per section, never per panel.
- **Performance:** one `dvApi.query` per view section per render; no live Dataview refresh; subject
  metadata changes debounced (ADR-8).
- **Logging:** none beyond existing `console.debug` conventions.

## Architecture Decisions

- [x] ADR-1 **Dataview computes, Story Forge draws.** Sections call `dvApi.query(source, subjectPath)` and
  draw the result with the panel's own components; they do not use `dvApi.execute` or a `QueryEngine`.
  - Rationale: removes Component leaks and live-refresh cost (R2/R10), keeps drill links and the
    link-click setting (R3, F5) by stamping `data-sf-link`, gives the count and empty behaviour (F4)
    from the row count, and matches the native look (C1).
  - Trade-offs: only TABLE and LIST are supported; Dataview's own value formatting is replaced by
    `value.toString` (dates/durations print as Dataview's plain text, not its rich widgets); sections do
    not live-refresh between our own redraws.
  - User confirmed: 2026-12-14

- [x] ADR-2 **Shipped sections are a fourth story-files set `section`**, sourced from
  `catalog/sections/*.md`, folder placeholder `{{sf:sectionsFolder}}` (default `00 Meta/Sections`),
  artifact ids `section/<name>`. A static `BUILT_IN_SECTIONS` registry binds each id to kind, label,
  native drawer and native empty text; the installed note is found through its artifact record.
  - Rationale: user's decision (install with story files); reuses create/update/re-tag/keep-edited and
    CON-2; the registry is the one place a shipped section meets its native code.
  - Trade-offs: the registry names seven kinds in code — acceptable because each entry is tied to a
    native drawer that is itself per-kind code; the registry has a drift test against `SCHEMA_KINDS`.
  - User confirmed: 2026-12-14

- [x] ADR-3 **User sections are `ViewRecord`s with `kind: "section"`** plus `sectionKinds` and
  `sectionEmpty`, created by *Import from vault* from `sf-placement: section`, `sf-kinds`, `sf-empty`.
  Import accepts only TABLE and LIST DQL queries (an allowlist, so TASK, CALENDAR and anything else is
  refused), refuses non-DQL engines and kinds outside `SCHEMA_KINDS` (C8), and the vault scan leaves out
  notes held by artifact records (story-files notes), so a shipped section is never imported twice.
  - Rationale: one record model for everything the Library lists; spec 008 ADR-29 already uses `kind`
    as the discriminant.
  - Trade-offs: every consumer that switches on `kind` must ignore `"section"` (tabs, pills, commands);
    covered by tests on `workbenchTabs`/`anvilPills`/command registration.
  - User confirmed: 2026-12-14

- [x] ADR-4 **One switch per section: `settings.codexSections[kind].off`**, plus `order`. `ViewRecord.enabled`
  is not used for sections; *remove* deletes the record and drops its id from every kind's `order` and
  `off` (the vault note stays, C7).
  - Rationale: a single source of truth for "is this section drawn"; built-ins have no record to hold
    an `enabled` flag anyway.
  - Trade-offs: sections differ from collections, whose checkbox is `ViewRecord.enabled`.
  - User confirmed: 2026-12-14

- [x] ADR-5 **Renderers export the seven native drawers and call `deps.kindSections` at the replaced
  section's position.** Without the hook (tests, no wiring) renderers draw the native section inline as
  today.
  - Rationale: keeps each panel's layout (C1/C3: kind sections where the old section was), keeps the
    panel characterization snapshots valid when no view is used.
  - Trade-offs: all of a kind's sections render as one contiguous group at that position.
  - User confirmed: 2026-12-14

- [x] ADR-6 **Async slots with the existing generation guard, no engine instances.** Slots are created in
  plan order with a skeleton; each fills when its query returns if `isCurrent()`; stale results are
  dropped.
  - Rationale: fixed order (F3), no layout jump (P3), nothing to tear down because no Component exists.
  - Trade-offs: a slow query leaves a skeleton until it returns.
  - User confirmed: 2026-12-14

- [x] ADR-7 **Kind vocabulary generated from `schema/*.json`** into `src/schema/generatedKinds.ts`
  (`SCHEMA_KINDS` = entities with a non-empty `tag`, in schema file order — sorted `schema/*.json` file
  names), written by `schema:gen` and verified by `schema:check`; a test pins `SCHEMA_KINDS` as a set equal
  to `KIND_ORDER`. `SCHEMA_KINDS` is the vocabulary, not a display order: anything shown in kind order
  (Library groups) uses `KIND_ORDER` filtered to `SCHEMA_KINDS` (drift check phase 1, 2026-12-14).
  - Rationale: CON-5 without widening `EntityKind`; follows the `generatedUiHints` pattern.
  - Trade-offs: `KIND_ORDER` stays hand-written; the drift test makes divergence fail loudly.
  - User confirmed: 2026-12-14

- [x] ADR-8 **Redraw triggers:** subject `metadataCache "changed"` re-render is debounced (200 ms,
  trailing, `DEBOUNCE_MS`); the Codex tab re-renders on `dataview:api-ready` and `dataview:index-ready`;
  and when the section snapshot refreshes (a view-store write) or the settings are saved
  (`saveSettings` calls `settingsSaved()` in a `finally`, so also after a failed write, because panels
  read the in-memory settings). The third trigger is keyed by a signature of the section records plus
  `codexSections`, redraws the Codex tab only, and goes through `_onSubjectChanged` so protected fields
  owe the redraw too. Only the subject `changed` redraw is debounced; the editor absorbs changes
  immediately.
  - Rationale: avoids N queries per keystroke (research §6); fixes empty sections at startup (F3 AC-4).
  - Trade-offs: native Facts update up to 200 ms later while typing in frontmatter.
  - User confirmed: 2026-12-14

## Quality Requirements

- **Correctness:** with no view in use, panel characterization snapshots are unchanged.
- **Parity:** for the reference vault, each shipped view lists the same notes as its native section,
  except the two recorded deviations (story-day sort; lore body links from any note).
- **Performance:** a note switch issues at most one `dvApi.query` per view section; no query runs on
  keystrokes within the 200 ms debounce. Measured in the live run only, never as a gate.
- **No writes:** `noWriteOnLoad` stays green; no section code path calls a vault write.
- **Mobile:** sections render with DQL on mobile (no desktop-only API).

## Acceptance Criteria

**F1 Shipped views**
- [ ] WHEN the `section` set is installed AND Dataview is ready, THE SYSTEM SHALL draw *Scenes here* for a location from `scenes-here.md`, sorted by `storyDay` then name.
- [ ] WHEN a character note is open, THE SYSTEM SHALL list each scene once with a `pov` marker where the character is the point of view.
- [ ] WHEN an object note is open, THE SYSTEM SHALL include scenes linking to it only in their text; WHEN a lore note is open, THE SYSTEM SHALL include notes of any kind linking to it only in their text.
- [ ] WHEN an entity tag changes, THE SYSTEM SHALL re-tag unedited section notes through the story-files planner.

**F2 Install**
- [ ] WHEN the setup dialog opens without installed sections, THE SYSTEM SHALL list a *Codex sections* set with 7 files in `00 Meta/Sections`, included by default.
- [ ] IF the set is unticked, THEN THE SYSTEM SHALL write no section note.
- [ ] IF a section note was edited, THEN THE SYSTEM SHALL keep it (`skip-edited`).
- [ ] WHILE the plugin loads, THE SYSTEM SHALL write no section note.

**F3 Slots and fallback**
- [ ] WHEN a section's view is installed, on and Dataview is ready, THE SYSTEM SHALL draw it from the view.
- [ ] IF the view is missing, off or Dataview is not ready, THEN THE SYSTEM SHALL draw that section natively, leaving others unchanged.
- [ ] WHEN results arrive after a note switch, THE SYSTEM SHALL discard them and keep the configured order.
- [ ] WHEN Dataview fires `api-ready` or `index-ready`, THE SYSTEM SHALL redraw the Codex tab.
- [ ] WHILE in edit mode, THE SYSTEM SHALL behave as before.
- [ ] THE SYSTEM SHALL draw tile, Facts, Fantasy, Reading order, Within and collection sections unchanged.

**F4 Count and empty**
- [ ] WHEN a view section has N rows, THE SYSTEM SHALL show N in its header.
- [ ] IF a view with `sf-empty: hide` has no rows, THEN THE SYSTEM SHALL omit the section.
- [ ] IF a view with an empty text has no rows, THEN THE SYSTEM SHALL show that text.
- [ ] IF a view with no `sf-empty` has no rows, THEN THE SYSTEM SHALL show the native empty text.

**F5 Links**
- [ ] WHEN a link in a view section is clicked, THE SYSTEM SHALL act as for a native row (drill or open per setting, Cmd/Ctrl inverts).
- [ ] THE SYSTEM SHALL not write to any note from a view section.

**F6 User sections**
- [ ] WHEN a DQL note with `sf-placement: section`, `sf-kinds: [location]` is imported, THE SYSTEM SHALL list it under Locations and draw it for location notes.
- [ ] WHEN it declares two kinds, THE SYSTEM SHALL list and draw it for both.
- [ ] IF its engine is DataviewJS or Bases, THEN THE SYSTEM SHALL refuse with the C8 message.
- [ ] IF a kind is unknown, THEN THE SYSTEM SHALL refuse naming it and the known kinds.
- [ ] IF Dataview is absent, THEN THE SYSTEM SHALL hide user sections and show one hint with their count.

**F7 Library**
- [ ] THE SYSTEM SHALL list sections grouped by kind with name, provenance and current source ("view", "built-in list" or, for a user section while Dataview is off, "needs Dataview").
- [ ] WHEN a section is turned off, THE SYSTEM SHALL draw it in neither form.
- [ ] WHEN a section is moved, THE SYSTEM SHALL draw the kind's sections in the new order.
- [ ] WHEN an imported section is removed, THE SYSTEM SHALL drop its record and its id from every kind's `order` and `off`, and keep its note.
- [ ] THE SYSTEM SHALL keep order and on/off across restarts.

## Risks and Technical Debt

### Known Technical Issues

- Native backlinks and DQL differ on child tags and `type:`-only classification (research §7).

### Technical Debt

- `KIND_ORDER` remains hand-written next to `SCHEMA_KINDS` (pinned by test).
- The seven native drawers stay as code; they are the fallback by design.

### Implementation Gotchas

- `dvApi.query` returns `Result` objects: check `successful` before `value`.
- A TABLE without `WITHOUT ID` puts the id `Link` in column 0 with a header from Dataview settings
  ("File"); draw it like any link cell.
- `Link.path` is a vault path; pass it to `data-sf-link` unchanged — the body handler resolves it.
- Dataview's `[[]]` / `this` need `originFile` = the subject path (as the DQL engine already does); the
  `[[this]]` rewrite in `DataviewDqlEngine` applies to sections too (shared helper).
- `dvApi.index.initialized` is the ready flag; `getDataviewApi` alone is not enough at startup.
- `sf-kinds` may be a string or a list in frontmatter; normalise to a list.
- Mock: add `query` and `value` to `createMockDataviewApi` with Dataview's exact shapes (CON-7).

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Codex tab | The Workbench sidebar's first tab, following the open note | Where sections appear |
| Section | One titled list in the Codex panel (e.g. *Scenes here*) | Unit this spec makes data-driven |
| Kind section | A section bound to a kind that a view can replace (7 shipped + user) | Excludes frame and collection sections |
| Frame | Tile, Facts, Fantasy, Reading order, Within | Stays native |
| Story files | Notes Story Forge sets up in the vault (FileClasses, Templates, Schema, now Sections) | Install path |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| DQL | Dataview Query Language | Only engine allowed for sections |
| Native drawer | The extracted TypeScript function drawing a section without Dataview | Fallback |
| Slot | A placeholder element reserved for one section in plan order | Async filling |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `dvApi.query` | Dataview API returning query results as data | ADR-1 |
| `Literal` / `Link` | Dataview value types in a query result | Drawn by `drawViewSection` |
| `data-sf-link` | Marker attribute routed by the Workbench body handler | Drill links (F5) |

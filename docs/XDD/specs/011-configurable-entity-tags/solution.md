---
title: "Configurable entity tags"
status: draft
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] All context sources are listed with relevance ratings
- [x] Project commands are discovered from actual project files
- [x] Constraints → Strategy → Design → Implementation path is logical
- [x] Every component in diagram has directory mapping
- [x] Error handling covers all error types
- [x] Quality requirements are specific and measurable
- [x] Every quality requirement has test coverage
- [x] **All architecture decisions confirmed by user**
- [x] Component names consistent across diagrams
- [x] A developer could implement from this design
- [x] Implementation examples use actual schema column names (not pseudonyms), verified against migration files
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

### QUALITY CHECKS (Should Pass)

- [x] Architecture pattern is clearly stated with rationale
- [x] Every interface has specification
- [x] Integration points with external systems are documented
- [x] Cross-cutting concerns are addressed
- [x] Risks are identified with mitigations
- [x] Glossary defines domain terms

---

## Constraints

- CON-1 **Obsidian community-plugin rules.** Public `obsidian` API only (no `metadataCache.getTags()` / `getCachedFiles()`); vault writes through `vault.process` / `fileManager.processFrontMatter`; no disabled lint rules; works on mobile; `activeDocument` / `instanceOf` for popouts.
- CON-2 **Story data stays in the notes.** The plugin keeps no index of which note is which type; classification is computed from tags (and `type`) on read. The entity-tag setting is operational state in `data.json`.
- CON-3 **Nothing writes unasked.** Notes, story files and catalog files change only after the tag change dialog is confirmed.
- CON-4 **One schema source.** Shipped story files and catalog sources stay generated from `schema/*.json` and `catalog/`; `schema:check` and the build gates keep passing; the dev vault is the shipped sources resolved with defaults.
- CON-5 **Frontmatter through `processFrontMatter`, except a rename's tag values.** Tag values in frontmatter are written with `processFrontMatter` like every other Story Forge field write (user decision 2026-11-21). Accepted consequence: Obsidian re-serialises the note's YAML block, as every Anvil field edit already does. **Amended 2026-12-01 (live run):** a vault-wide rename re-serialised every renamed note (flow lists became block lists, comments such as `# cm` were lost) and undo could not restore the bytes. A rename now replaces the tag values in the YAML block as text (`frontmatterTagTokens`, ADR-61); only a form the scanner does not edit as text falls back to `processFrontMatter`.
- CON-6 **Undo journal privacy.** The journal stores no note text beyond what Story Forge changed: for a rename, the tag tokens and content hashes, never whole bodies (user decision 2026-11-21; extends spec 009 CON-5).
- CON-7 **Mockups are a gate.** The Entity tags group, the configure-panel change and the tag change dialog are mocked up in `mockups.html` and signed off before UI code.

## Implementation Context

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/011-configurable-entity-tags/requirements.md
  relevance: HIGH
  why: "The PRD this design satisfies (Features 1–7, Rules 1–8)"
- doc: docs/XDD/specs/009-undo-journal/solution.md
  relevance: HIGH
  why: "Journal model, groups (ADR-38), conflict policy (ADR-46), size caps (ADR-48), CON-2/3/5 that this spec amends"
- doc: docs/XDD/specs/010-ship-vault-artifacts/solution.md
  relevance: HIGH
  why: "Artifact index, placeholders (ADR-38), drift gate (ADR-39), records (ADR-40), decision table, Primary Flow step 5"
- doc: docs/XDD/adr/0003-generated-bases-two-checksums.md
  relevance: HIGH
  why: "Params-changed → regenerate row, deferred 2026-11-13; built here for story files and catalog"
- doc: docs/XDD/specs/008-codex-surface/mockups-library.html
  relevance: MEDIUM
  why: "P10 / L3a configure panel that the Tag field change extends"
- doc: docs/XDD/specs/010-ship-vault-artifacts/mockups.html
  relevance: MEDIUM
  why: "S1 Scope tab Story files group, the neighbour of the new Entity tags group; S2/S3 dialog patterns"
- doc: docs/handoff-to-forge.md
  relevance: MEDIUM
  why: "How schema text changes are reported to _forge"
- url: https://github.com/pjeby/tag-wrangler
  relevance: MEDIUM
  why: "Reference rename behaviour (src/renaming.js, src/File.js, src/Tag.js): cached offsets, back-to-front edits, skip on mismatch, child-tag prefix, case-insensitive match"
- url: https://obsidian.md/help/tags
  relevance: MEDIUM
  why: "Tag grammar: allowed characters, not-only-digits, case-insensitive, nested"
```

#### Code Context
```yaml
- file: src/scoping/NoteContext.ts
  relevance: HIGH
  why: "TAG_KIND_MAP, classifyEntityKind, TRACKED_ENTITY_KINDS, EntityKind"
- file: src/scoping/ScopingService.ts
  relevance: HIGH
  why: "classify(file); constructed with app only (SidebarView, workspaceScope)"
- file: src/codex/cards/shared.ts
  relevance: HIGH
  why: "entryKind() for Cards; ADR-30 keeps settings out of Cards"
- file: src/codex/cardRegistry.ts
  relevance: HIGH
  why: "CardRenderDeps — the host-injected seam Cards use"
- file: src/codex/cardTileField.ts
  relevance: MEDIUM
  why: "createCardTileField / nativeTileField call entryKind"
- file: src/codex/builtinCollections.ts
  relevance: HIGH
  why: "Four built-in collections with default tags"
- file: src/library/collectionStore.ts
  relevance: HIGH
  why: "builtInRow (tag = override ?? default), configureBuiltInNow, notify/subscribe"
- file: src/library/wireLibrary.ts
  relevance: HIGH
  why: "LibraryWiring snapshot + onChange — the existing refresh signal"
- file: src/codex/collectionResolver.ts
  relevance: MEDIUM
  why: "Exact tag match for Codex membership"
- file: src/panel/collectionSections.ts
  relevance: MEDIUM
  why: "Workbench Codex sections, membership by row tag"
- file: src/types/index.ts
  relevance: HIGH
  why: "PluginSettings, BuiltInCollectionOverride.tag, normalizeSettings"
- file: src/settings/SettingsTab.ts
  relevance: HIGH
  why: "Scope tab groups (Vault folders, Story files); where Entity tags goes"
- file: src/settings/libraryPanels.ts
  relevance: HIGH
  why: "Built-in configure panel Tag field and count line"
- file: src/anvil/anvilCodexOpts.ts
  relevance: MEDIUM
  why: "onChangeTag — the Codex Change tag deep link"
- file: src/artifacts/artifactTypes.ts
  relevance: HIGH
  why: "ARTIFACT_PLACEHOLDERS, ArtifactFolders, ArtifactRecord, PlanAction"
- file: src/artifacts/resolvePlaceholders.ts
  relevance: HIGH
  why: "{{sf:…}} resolver (folders only today)"
- file: src/artifacts/ArtifactStore.ts
  relevance: HIGH
  why: "parseParams requires exactly the folder keys"
- file: src/artifacts/planSetup.ts
  relevance: HIGH
  why: "Per-entry decision order; no params comparison today"
- file: src/artifacts/executePlan.ts
  relevance: HIGH
  why: "update/missing re-render with record.params"
- file: src/artifacts/storyFilesStatus.ts
  relevance: MEDIUM
  why: "Scope status line + Library hint counts"
- file: src/artifacts/StoryFilesModal.ts
  relevance: MEDIUM
  why: "Dialog actions/chips; update reason lines"
- file: scripts/schema-artifacts.mjs
  relevance: HIGH
  why: "RELATION_TAG map, tagNames, template tags line, lore query"
- file: scripts/schema-gen.mjs
  relevance: HIGH
  why: "Resolves the dev vault with defaults"
- file: scripts/schema-check.mjs
  relevance: HIGH
  why: "ADR-39 gate: byte equality with defaults, BANNED list"
- file: scripts/build-artifacts.mjs
  relevance: MEDIUM
  why: "Validates placeholder names"
- file: scripts/build-catalog.mjs
  relevance: HIGH
  why: "Catalog index build; no placeholder validation today"
- file: src/catalog/CatalogService.ts
  relevance: HIGH
  why: "Verify → materialise verbatim → persist; _findInstalled; edited refusal"
- file: src/store/types.ts
  relevance: HIGH
  why: "ViewRecord (okayed, installedSourceChecksum, catalogId), applyDefaults"
- file: src/consent/ConsentGate.ts
  relevance: MEDIUM
  why: "Bases/DQL always consented; DataviewJS checksum drift"
- file: src/undo/journalTypes.ts
  relevance: HIGH
  why: "Slot, FieldChange, FileChanges, Step, JournalGroup"
- file: src/undo/undoJournal.ts
  relevance: HIGH
  why: "apply, applyFile, refusal, collect, caps, groups, path upkeep"
- file: src/undo/journalStore.ts
  relevance: HIGH
  why: "FILE_VERSION 1 parser/serialiser, 1 MiB cap"
- file: src/undo/stepLabel.ts
  relevance: MEDIUM
  why: "Step labels and outcome wording"
- file: src/undo/wireUndoJournal.ts
  relevance: MEDIUM
  why: "Capabilities (restore), commands, key handler"
- file: src/inspector/frontmatterWriter.ts
  relevance: HIGH
  why: "The one processFrontMatter seam; commitMany, recorder, restore capability"
- file: src/vault/managedFileWriter.ts
  relevance: MEDIUM
  why: "write()/undo() for managed files, previous-text capture"
- file: src/main.ts
  relevance: HIGH
  why: "Wiring of SidebarView, AnvilView, NativeScopingEngine, library, journal, settings save"
- file: "@package.json"
  relevance: LOW
  why: "Scripts: build, test, lint, typecheck, schema:gen, schema:check"
```

#### External APIs
```yaml
- service: Obsidian API (obsidian.d.ts 1.14.4)
  doc: node_modules/obsidian/obsidian.d.ts
  relevance: HIGH
  why: "CachedMetadata.tags (TagCache.position offsets), getAllTags, parseFrontMatterTags, Vault.process, FileManager.processFrontMatter, metadataCache 'changed'/'resolved'"
- service: Dataview
  doc: https://blacksmithgu.github.io/obsidian-dataview/reference/sources/
  relevance: LOW
  why: "Source syntax '#a or #b' used by relation queries and lore.related"
- service: Bases
  doc: node_modules/obsidian/obsidian.d.ts (BasesConfigFileFilter)
  relevance: LOW
  why: "or: filter lists; file.hasTag(...)"
```

### Implementation Boundaries

- **Must Preserve:**
  - Default behaviour with default tags: every view, artifact and catalog collection is byte-identical to today when no tag is changed.
  - The `type` fallback for classification.
  - Spec 009 behaviour for ordinary field undo (ADR-46 overwrite-and-offer-redo), its caps and wording.
  - Spec 010 rules: edited story files are never overwritten; a record's path wins over the current folder setting.
  - Consent behaviour for imported/curated collections.
- **Can Modify:**
  - `classifyEntityKind` signature, `ScopingService` constructor, `CardRenderDeps`, `builtInRow`, artifact placeholders and records, catalog records, journal model and file format (v2), Scope tab layout, configure panel.
- **Must Not Touch:**
  - Notes that do not carry the old tag; non-Markdown files; the writer's own imported collections (only pointed out, Feature 7); `infra/` dev-vault files beyond what `schema:check` requires.

### External Interfaces

#### System Context Diagram

```mermaid
graph TB
    Writer[Writer] -->|sets tags, confirms dialog, undo| SF[Story Forge plugin]
    SF -->|reads tags/frontmatter, TagCache offsets| MC[Obsidian metadata cache]
    SF -->|vault.process / processFrontMatter| Vault[(Vault notes)]
    SF -->|writes resolved files| Managed[(Story files + catalog files in vault)]
    SF -->|data.json: settings, artifact + view records| DataJson[(Plugin data.json)]
    SF -->|undo-journal.json| Journal[(Undo journal file)]
    Managed -->|tagNames| MM[Metadata Menu]
    Managed -->|dv.pages / FROM| DV[Dataview]
    Managed -->|hasTag filters| Bases[Obsidian Bases]
```

#### Interface Specifications

```yaml
inbound:
  - name: "Settings UI"
    type: Obsidian PluginSettingTab
    format: DOM events
    data_flow: "Entity tags fields; configure panel Tag field; Codex Change tag deep link"
  - name: "Undo / Redo"
    type: Obsidian commands + key handler + notice button
    data_flow: "Applies the top journal step"

outbound:
  - name: "Note writes"
    type: Obsidian Vault / FileManager API
    format: Markdown text, YAML frontmatter
    data_flow: "Inline tag token edits (vault.process), tags property (processFrontMatter)"
    criticality: HIGH
  - name: "Managed file writes"
    type: managedFileWriter (vault.process / create)
    data_flow: "Story files and catalog collections re-rendered with current tags"
    criticality: HIGH

data:
  - name: "data.json"
    type: Plugin data (DataFile queue)
    connection: "loadData/saveData through the shared queue"
    data_flow: "settings.entityTags; artifacts[*].tags; views[*].installedParams"
  - name: "undo-journal.json"
    type: Adapter file in the plugin folder
    data_flow: "Journal file version 2 with kind-tagged entries"
```

### Cross-Component Boundaries

- **API Contracts:** `EntityTags` (the value type) is the only contract between settings and every consumer; consumers never read `settings.entityTags` directly.
- **Team Ownership:** single maintainer.
- **Shared Resources:** `data.json` writes go through the existing DataFile queue (settings, ArtifactStore, ViewStore share it).
- **Breaking Change Policy:** `data.json` gains `entityTags` (the removed `builtInCollections[id].tag` is ignored, not migrated); `undo-journal.json` v1 is read and upgraded on load, never rejected. An older plugin build reading a v2 journal discards it (journal is history, not data — accepted).

### Project Commands

```bash
# From package.json
Install: npm ci
Dev:     npm run dev          # esbuild watch → test/StoryForge vault
Test:    npm test             # vitest
Lint:    npm run lint         # eslint (obsidianmd) + stylelint
Types:   npm run typecheck && npm run typecheck:test && npm run typecheck:mock
Build:   npm run build        # catalog:build, artifacts:build, tsc, esbuild
Schema:  npm run schema:gen && npm run schema:check
```

## Solution Strategy

- **Architecture pattern:** a single source of truth (`EntityTags`, held by `EntityTagRegistry`) injected into every place that today hardcodes or copies a tag, plus one orchestrator (`TagChangeService`) that turns a tag change into a planned, confirmed, undoable step.
- **Integration approach:**
  - Classification takes the tag map as an argument (pure function stays pure); hosts pass the registry's current value.
  - Built-in collections derive their tag from the registry; the Library override disappears.
  - Shipped story files and catalog sources carry `{{sf:tag.<kind>}}` placeholders, resolved at write time with the current tags; records store the tags they were written with, so a tag change is detectable (ADR-0003's params row, finally built).
  - The rename edits only real tag tokens: inline tags at the metadata cache's offsets, verified inside `vault.process`; frontmatter tags through `processFrontMatter`.
  - The undo journal gains kind-tagged entries (field, tag-token text edit, setting, managed file) with a per-step conflict policy.
- **Justification:** every divergence in #43 comes from a copied tag; removing the copies is the only way to make "never diverge" structural rather than disciplined. The orchestrator keeps the many writes behind one confirmation and one undo step, as the PRD requires.
- **Key decisions:** ADR-55 … ADR-66 below.

## Building Block View

### Components

```mermaid
graph LR
    Settings[(settings.entityTags)] --> Registry[EntityTagRegistry]
    Registry -->|current(), onChange| Classify[classifyEntityKind]
    Registry --> Scoping[ScopingService]
    Registry --> CardHosts[Card hosts: AnvilView, CardBasesView, cardPreview]
    Registry --> Library[collectionStore.builtInRow]
    Registry --> Views[SidebarView / AnvilView refresh]
    UI[EntityTagsSection + configure Tag field + Change tag] --> TagChange[TagChangeService]
    TagChange --> Validate[validateEntityTag]
    TagChange --> Planner[planTagChange]
    Planner --> RenamePlan[findTagOccurrences]
    Planner --> ArtifactPlan[planSetup with tags]
    Planner --> CatalogPlan[CatalogService.planRetag]
    TagChange --> Dialog[TagChangeModal]
    TagChange --> Apply[applyTagChange]
    Apply --> Registry
    Apply --> Exec[executePlan]
    Apply --> CatalogApply[CatalogService.retag]
    Apply --> Rename[tagRenamer]
    Rename --> FMW[frontmatterWriter.renameTags]
    Rename --> Body[bodyTagEditor]
    Apply --> Journal[UndoJournal v2]
```

| Component | Responsibility (one each) |
|---|---|
| `EntityTagRegistry` | Holds the effective `EntityTags` (settings over defaults); `current()`, `onChange(listener)`, `set(next)` (save + notify) |
| `entityTags` module | `EntityTags` type, `DEFAULT_ENTITY_TAGS`, `normalizeEntityTags`, case-insensitive `kindOfTag` lookup |
| `validateEntityTag` | Grammar, not-only-digits, uniqueness and no-ancestor checks; returns a refusal reason or the normalised tag |
| `classifyEntityKind` | Pure: tags + `type` + `EntityTags` → `EntityKind` |
| `TagChangeService` | Serialises tag changes; runs validate → plan → dialog → apply; owns the progress/notice |
| `planTagChange` | Builds the `TagChangePlan` snapshot (counts, occurrences, artifact and catalog items, own collections that name the old tag) |
| `findTagOccurrences` | From the metadata cache: notes carrying the old tag or a child, with inline offsets and frontmatter presence; excludes managed files |
| `tagRenamer` | Applies the rename to one note (body tokens, then frontmatter) and returns the journal entries |
| `bodyTagEditor` | Inside `vault.process`: verify and replace inline tag tokens back to front; return token edits + hashes |
| `frontmatterWriter.renameTags` | The `processFrontMatter` seam's new operation: rename/merge/dedupe `tags` values |
| `TagChangeModal` | The dialog (consequences, choices, cancel) — UI only |
| `EntityTagsSection` | Scope tab group with seven fields — UI only |
| Artifact pipeline (`resolvePlaceholders`, `ArtifactStore`, `planSetup`, `executePlan`) | Extended with tag placeholders, stored tags and the `retag` decision |
| Catalog pipeline (`build-catalog`, `CatalogService`, `ViewStore` types) | Extended with tag placeholders, installed params and `planRetag`/`retag` |
| Undo journal v2 | Kind-tagged entries, per-step policy, new capabilities |

### Directory Map

**Component**: plugin (single package)
```
src/
├── tags/                               # NEW
│   ├── entityTags.ts                   # NEW: EntityTags, DEFAULT_ENTITY_TAGS, normalizeEntityTags, kindOfTag, tagMatches
│   ├── validateEntityTag.ts            # NEW: grammar + uniqueness + ancestor checks
│   ├── EntityTagRegistry.ts            # NEW: current/onChange/set
│   ├── findTagOccurrences.ts           # NEW: metadata-cache scan
│   ├── bodyTagEditor.ts                # NEW: verified back-to-front token edits
│   ├── tagRenamer.ts                   # NEW: per-note rename → journal entries
│   ├── planTagChange.ts                # NEW: TagChangePlan
│   ├── TagChangeService.ts             # NEW: orchestrator, serial queue
│   └── TagChangeModal.ts               # NEW: dialog
├── scoping/
│   ├── NoteContext.ts                  # MODIFY: TAG_KIND_MAP removed; classifyEntityKind(tags, type, entityTags)
│   └── ScopingService.ts               # MODIFY: constructor(app, tags: () => EntityTags)
├── scoping/workspaceScope.ts           # MODIFY: pass tags getter through
├── codex/
│   ├── builtinCollections.ts           # MODIFY: tag derived from EntityTags (kind per collection)
│   ├── cards/shared.ts                 # MODIFY: entryKind uses deps.kindOf
│   ├── cardRegistry.ts                 # MODIFY: CardRenderDeps.kindOf(entry)
│   ├── cardTileField.ts                # MODIFY: takes kindOf
│   └── collectionResolver.ts           # MODIFY: case-insensitive tag match
├── library/collectionStore.ts          # MODIFY: builtInRow tag from registry; configureBuiltIn tag → TagChangeService
├── types/index.ts                      # MODIFY: PluginSettings.entityTags; drop BuiltInCollectionOverride.tag (no migration, ADR-56)
├── settings/
│   ├── SettingsTab.ts                  # MODIFY: Scope tab hosts EntityTagsSection; openTab deep link to a kind
│   ├── EntityTagsSection.ts            # NEW
│   └── libraryPanels.ts                # MODIFY: Tag field edits the entity tag; count line from registry
├── anvil/anvilCodexOpts.ts             # MODIFY: Change tag → entity tag field
├── anvil/AnvilView.ts                  # MODIFY: re-render all layouts on registry change; kindOf for cards
├── views/SidebarView.ts                # MODIFY: ScopingService with tags; recompute ctx on registry change
├── bases/CardBasesView.ts              # MODIFY: kindOf for cards
├── settings/cardPreview.ts             # MODIFY: kindOf for cards
├── artifacts/
│   ├── artifactTypes.ts                # MODIFY: tag placeholders, ArtifactRecord.tags, PlanAction "retag"
│   ├── resolvePlaceholders.ts          # MODIFY: resolve folder and tag placeholders with their own normalisers
│   ├── ArtifactStore.ts                # MODIFY: parse old records (fill default tags)
│   ├── planSetup.ts                    # MODIFY: retag decision
│   ├── executePlan.ts                  # MODIFY: folders from record, tags from current
│   ├── storyFilesStatus.ts             # MODIFY: count retag as update
│   └── StoryFilesModal.ts              # MODIFY: retag reason line
├── catalog/CatalogService.ts           # MODIFY: verify unresolved, materialise resolved, planRetag/retag
├── store/types.ts                      # MODIFY: ViewRecord.installedParams, catalogChecksum; applyDefaults
├── inspector/frontmatterWriter.ts      # MODIFY: renameTags operation + recorder
├── undo/                               # MODIFY: journalTypes, undoJournal, journalStore (v2), stepLabel, wireUndoJournal, undoNotice
└── main.ts                             # MODIFY: build registry first; pass to all hosts; wire TagChangeService
scripts/
├── schema-artifacts.mjs                # MODIFY: tags as {{sf:tag.<kind>}}; RELATION_TAG removed; lore.related disjunction
├── schema-gen.mjs                      # MODIFY: resolve with default folders + default tags
├── schema-check.mjs                    # MODIFY: resolve with defaults; ban tag literals in shipped sources
├── build-artifacts.mjs                 # MODIFY: accept tag placeholder names
└── build-catalog.mjs                   # MODIFY: validate placeholders; refuse tag placeholders in DataviewJS
schema/*.json                           # MODIFY: description prose uses {{sf:tag.<kind>}}
catalog/characters-by-role.base         # MODIFY: hasTag("{{sf:tag.character}}")
catalog/scenes-with-this-note.md        # MODIFY: FROM #{{sf:tag.scene}}
docs/                                   # MODIFY: getting-started, library, configuration, troubleshooting, workbench, undo, glossary, PRIVACY.md
docs/handoff-to-forge.md                # MODIFY: note for _forge
```

### Interface Specifications

#### Data Storage Changes

`data.json` (plugin data; no database):

```yaml
settings:
  entityTags:                 # NEW, partial: only overridden kinds are stored
    character?: string        # no leading '#', normalised, valid (validateEntityTag)
    location?: string
    object?: string
    lore?: string
    scene?: string
    plotline?: string
    book?: string
  builtInCollections:
    <id>:
      tag: REMOVED            # no longer read; no migration (ADR-56)
      # enabled, anvil, workbench, excludedFolders unchanged

artifacts:                    # ArtifactStore records (spec 010 ADR-40)
  <artifactId>:
    path, sourceChecksum, instanceChecksum, pluginVersion   # unchanged
    params: { fileClassesFolder, templatesFolder, schemaFolder }   # unchanged: folders only
    tags: EntityTags          # NEW: full map the instance was resolved with; absent on old records → DEFAULT_ENTITY_TAGS

views:                        # ViewStore records (catalog installs)
  <viewId>:
    okayed, installedSourceChecksum, catalogId, ...         # existing
    installedSourceChecksum   # MEANING CHANGES: checksum of the resolved text on disk (was equal to source checksum because installs were verbatim)
    catalogChecksum?: string  # NEW: checksum of the unresolved catalog source that was installed (catalog version); absent → okayed-based legacy comparison
    installedParams?: { tags: EntityTags }   # NEW: tags the file was resolved with; absent → DEFAULT_ENTITY_TAGS
```

`undo-journal.json` version 2 (ADR-63):

```yaml
version: 2
undo/redo: Step[]
Step:
  id, at, persist
  policy: "overwrite" | "skip-changed"   # NEW; v1 steps load as "overwrite"
  label?: { kind: "retag", entityKind: TaggedEntityKind, from: string, to: string }   # NEW for labels
  entries: Entry[]                       # replaces files[]; v1 files[] load as field entries
Entry (tagged union):
  - kind: "field",   path, changes: FieldChange[], afterHash?         # spec 009 shape; afterHash (tag renames): SHA-256 of the whole note after the rename
  - kind: "tokens",  path, beforeHash, afterHash, edits: TokenEdit[]  # inline tag edits
  - kind: "setting", key: "entityTags", before: EntityTags, after: EntityTags
  - kind: "managed", path, store: "artifacts" | "views", id,
                     text: { before: string | null, after: string },  # Story Forge's own generated text
                     record: { before: unknown | null, after: unknown }
TokenEdit: { offset: number, before: string, after: string }   # offset in the AFTER text for undo, BEFORE text for redo (see Complex Logic)
```

#### Internal API Changes

```yaml
EntityTagRegistry:
  current(): EntityTags                      # effective map, always 7 keys
  onChange(listener: (next, prev) => void): () => void
  set(next: EntityTags): Promise<void>       # normalise, save settings, notify (used only by applyTagChange and undo)

classifyEntityKind(tags: readonly string[], type: unknown, entityTags: EntityTags): EntityKind
  # first kind whose tag equals (case-insensitive) one of the note's tags; then type fallback; else "unknown"

ScopingService: constructor(app: App, tags: () => EntityTags)

CardRenderDeps:
  kindOf(entry: CardEntry): EntityKind       # NEW; host closes over registry.current()

validateEntityTag(raw: string, kind: EntityKind, current: EntityTags):
  { ok: true, tag: string } | { ok: false, reason: string }

TagChangeService:
  request(kind: EntityKind, raw: string, source: "entity-tags" | "configure" | "change-tag"): Promise<TagChangeResult>
  # serial; resolves after cancel or completion

planTagChange(app, kind, from, to, deps): Promise<TagChangePlan>
TagChangePlan:
  kind, from, to
  notes: { path, inline: InlineTagOccurrence[], inFrontmatter: boolean, child: boolean }[]   # T7.1 shape
  noteCount, childCount, mergeCount
  storyFiles: { id, path, action: "retag" | "skip-edited", item: PlanItem }[]
  catalog:    { viewId, path, action: "retag" | "skip-edited" }[]
  ownCollections: { viewId, name, path, engine }[]   # Should: imported collections whose source names `from` (whole tag or child, case-insensitive)

applyTagChange(plan, choice: "rename" | "setting-only", deps, progress): Promise<TagChangeOutcome>
TagChangeOutcome: { renamed: string[], skipped: { path, reason }[], storyFiles: {...}, catalog: {...}, stepId }

frontmatterWriter.renameTags(app, file, from, to): Promise<readonly FieldChange[] | null>   # recorded through the journal recorder

bodyTagEditor.edit(text, occurrences, from, to): { text, edits: TokenEdit[] } | { mismatch: true }

resolvePlaceholders(text, values: { folders: ArtifactFolders, tags: EntityTags }): string
  # {{sf:<folder>}} → normalizeFolder; {{sf:tag.<kind>}} → tag as stored (already normalised)

planSetup: PlanAction += "retag"   # source unchanged, instance unchanged, record.tags ≠ current tags for a tag the source uses
executePlan(update|missing|retag): params = { folders: record.params, tags: current tags }

CatalogService:
  planRetag(tags: EntityTags): Promise<{ viewId, path, action }[]>
  retag(items, tags, journalSink): Promise<...>
```

#### Application Data Models

```pseudocode
ENTITY: EntityTags (NEW)
  FIELDS: character, location, object, lore, scene, plotline, book : string
  BEHAVIORS:
    kindOfTag(tag, entityTags): EntityKind | null   # case-insensitive equality; map passed explicitly (pure module)
    tagMatches(noteTag, entityTag): "exact" | "child" | null   # child = noteTag starts with entityTag + "/" (case-insensitive)

ENTITY: ArtifactRecord (MODIFIED)
  FIELDS: path, sourceChecksum, instanceChecksum, params (folders), pluginVersion
        + tags: EntityTags

ENTITY: ViewRecord (MODIFIED, catalog installs)
  FIELDS: ... + catalogChecksum?, installedParams?.tags
  installedSourceChecksum now = checksum of resolved file text

ENTITY: Step (MODIFIED, journal v2)
  FIELDS: id, at, persist, + policy, + label?, entries (tagged union)
```

### Implementation Examples

#### Example: classification with the registry (traced)

**Why this example**: removing `TAG_KIND_MAP` changes the order and case rules; the trace shows equivalence with defaults.

```typescript
// src/scoping/NoteContext.ts
const KIND_ORDER: readonly EntityKind[] = ["character", "location", "object", "lore", "scene", "plotline", "book"];

export function classifyEntityKind(tags: readonly string[], type: unknown, entityTags: EntityTags): EntityKind {
	const lowered = tags.map((t) => t.toLowerCase());
	for (const kind of KIND_ORDER) {
		if (lowered.includes(entityTags[kind].toLowerCase())) return kind;
	}
	return isEntityKind(type) ? type : "unknown";
}
```

Trace with `entityTags.character = "people"`, note tags `["People", "planning/beat"]`, `type: undefined`:
- `lowered = ["people", "planning/beat"]`; kind `character` → `"people"` is included → returns `"character"`.

Trace with defaults, note tags `["canon/character/villain"]`: no exact match for any kind (child tags do not classify, PRD Won't) → `type` undefined → `"unknown"` — same as today.

Order matters only if two kinds share a tag; `validateEntityTag` forbids that, so the order is a tie-breaker that never fires (it mirrors today's `TAG_KIND_MAP` order).

#### Example: tag validation (traced)

```typescript
// src/tags/validateEntityTag.ts
const TAG_BODY = /^[^\s!"#$%&'()*+,.:;<=>?@[\\\]^`{|}~ -⁯⸀-⹿]+$/u; // Obsidian/Tag Wrangler character class

export function validateEntityTag(raw: string, kind: EntityKind, current: EntityTags) {
	const tag = raw.trim().replace(/^#+/, "").replace(/\/+$/, "");
	if (tag === "") return { ok: true, tag: DEFAULT_ENTITY_TAGS[kind] } as const;          // clear → default
	if (!TAG_BODY.test(tag) || tag.split("/").some((s) => s === "")) return refuse("not a valid tag");
	if (/^\d+$/.test(tag.replace(/\//g, ""))) return refuse("a tag needs at least one letter");
	for (const other of KIND_ORDER) {
		if (other === kind) continue;
		const t = current[other].toLowerCase(), n = tag.toLowerCase();
		if (t === n) return refuse(`already the ${other} tag`);
		if (n.startsWith(t + "/") || t.startsWith(n + "/")) return refuse(`overlaps the ${other} tag ${current[other]}`);
	}
	return { ok: true, tag } as const;
}
```

Trace: kind `lore`, raw `"#canon"`, current defaults → tag `"canon"`; grammar ok; `"canon/character".startsWith("canon/")` → refused "overlaps the character tag canon/character". Matches PRD Feature 1 AC 6.

#### Example: inline token edit inside `vault.process` (traced)

**Why this example**: the rename's correctness rests on editing only verified tag tokens.

```typescript
// src/tags/bodyTagEditor.ts
export function editBody(text: string, inline: readonly TagCache[], from: string, to: string) {
	const edits: TokenEdit[] = [];
	let out = text;
	for (const t of [...inline].sort((a, b) => b.position.start.offset - a.position.start.offset)) {
		const s = t.position.start.offset, e = t.position.end.offset;
		const found = out.slice(s, e);                          // e.g. "#Canon/Character/villain"
		if (found.toLowerCase() !== t.tag.toLowerCase()) return { mismatch: true } as const;
		const body = found.slice(1);                            // drop '#'
		const match = tagMatches(body, from);
		if (match === null) continue;                           // e.g. "canon/characters" — not ours
		const replaced = "#" + to + body.slice(from.length);    // keeps the child suffix as written
		out = out.slice(0, s) + replaced + out.slice(e);
		edits.push({ offset: s, before: found, after: replaced });
	}
	return { text: out, edits: edits.reverse() } as const;       // ascending offsets
}
```

Trace: text `"Meet #canon/character and #Canon/Character/villain.\n"`, cache tags at offsets 5–21 (`#canon/character`) and 26–49 (`#Canon/Character/villain`), from `canon/character`, to `cast`:
1. Last first: offset 26, found `#Canon/Character/villain` equals cache tag → child match → `#cast/villain`.
2. Offset 5: `#canon/character` → exact → `#cast`.
3. Result `"Meet #cast and #cast/villain.\n"`; edits ascending `[{5,"#canon/character","#cast"},{26,...}]`. The trailing `.` is untouched because the cache position ends before it.

Code blocks, inline code, links and URLs never appear in `cache.tags`, so they are never edited (Obsidian does not index them).

## Runtime View

### Primary Flow

#### Primary Flow: change a tag with rename

1. The writer commits a tag field (Entity tags group, configure panel Tag field, or after **Change tag**). The field calls `TagChangeService.request(kind, raw, source)`; the field keeps the typed text while the dialog is open and shows the tag in force once the request settles (it does not save itself; user decision 2026-11-23).
2. `TagChangeService` queues the request behind any running one (PRD edge case: serialised).
3. `validateEntityTag` → refusal shown inline under the field (no dialog) or the normalised tag. Unchanged tag → done, nothing happens.
4. `planTagChange` builds the snapshot: `findTagOccurrences` over `vault.getMarkdownFiles()` + `getFileCache` (excluding paths of artifact and catalog records); `planSetup` with the new tags (story files: `retag` / `skip-edited`); `CatalogService.planRetag`; imported collections whose source text names the old tag.
5. `TagChangeModal` shows the plan. Cancel/Escape/✕ → done, nothing written. If the plan is empty (no notes, story files or collections), the modal is skipped and step 6 runs as "setting-only".
6. On confirm, `applyTagChange`:
   1. Start a journal step (`policy: "skip-changed"`, built explicitly, not a timed group — ADR-64).
   2. `registry.set(next)` → settings saved, `onChange` fires → every view re-classifies (setting entry recorded).
   3. Story files: `executePlan` for the `retag` items (folders from record, current tags) → managed entries recorded.
   4. Catalog: `CatalogService.retag` for unedited installs → managed entries recorded.
   5. If "rename": for each planned note, `tagRenamer` (body via `bodyTagEditor` in `vault.process`, then `frontmatterWriter.renameTags`), with progress; per-note failure or mismatch → skipped list.
   6. Close the step (one undo group), persist.
7. Notice (no timeout; closed by the writer): counts renamed/skipped, story files/catalog updated/skipped, with an **Undo** button bound to the step id.

```mermaid
sequenceDiagram
    actor Writer
    participant Field as Tag field
    participant TCS as TagChangeService
    participant Plan as planTagChange
    participant Modal as TagChangeModal
    participant Reg as EntityTagRegistry
    participant Exec as executePlan / CatalogService
    participant Ren as tagRenamer
    participant J as UndoJournal
    Writer->>Field: commit "cast"
    Field->>TCS: request(character, "cast")
    TCS->>TCS: validateEntityTag
    TCS->>Plan: plan(from, to)
    Plan-->>TCS: TagChangePlan
    TCS->>Modal: open(plan)
    Writer->>Modal: Rename in 30 notes
    TCS->>J: beginStep(skip-changed)
    TCS->>Reg: set(next)
    Reg-->>Writer: views re-render
    TCS->>Exec: retag story files + catalog
    loop each note
        TCS->>Ren: rename(note)
        Ren-->>J: tokens + field entries
    end
    TCS->>J: commitStep
    TCS-->>Writer: Notice with Undo
```

### Error Handling

- **Invalid or taken tag:** inline refusal under the field; no plan, no dialog, setting unchanged.
- **Note changed between plan and write (offset mismatch):** `vault.process` returns the text unchanged; the note goes to `skipped` with "changed while renaming"; frontmatter for that note is not written either (one note is all-or-nothing for its body; frontmatter is attempted only after a successful body pass).
- **Malformed frontmatter (`YAMLParseError`):** caught per note; body edits for that note are reverted inside the same run by writing the recorded edits back; note skipped and named.
- **Write failure (locked file, sync):** note skipped and named; the step keeps the notes that succeeded.
- **Story file / catalog write failure:** item stays a pending update (`retag` shows in the status line and Library hint, PRD Feature 4 AC 3); the step continues.
- **Interruption (Obsidian closes mid-rename):** the setting is already saved (step 6.2); renamed notes stay; the journal step is not committed (no partial undo entry); notes still carrying the old tag show in the "no longer tracked" count. This is the PRD's accepted behaviour.
- **Undo of a rename:** per entry; `tokens` entries whose current hash ≠ `afterHash` are skipped and named; `field` entries in a `skip-changed` step are skipped if the current value ≠ `after`, and, when they carry `afterHash` (every renamed note), the note is skipped and named if its whole text no longer hashes to it (PRD F6-AC2: any change since the rename, a body edit in a frontmatter-only note included; redo checks the text after its writes and puts the note back on a mismatch); `managed` entries are skipped if the file's checksum ≠ the record's current `instanceChecksum`; the setting entry is restored if current = `after`, else skipped and named. Skipped entries leave the step (no retry stack), and the notice names them.

### Complex Logic

#### Planner decision for story files (`planSetup` with tags)

```
for each index entry with a record:
  file absent                                         → missing   (re-render: record folders + CURRENT tags)
  entry.checksum ≠ record.sourceChecksum:
      checksum(file) = record.instanceChecksum         → update    (same re-render)
      else                                            → skip-edited
  entry.checksum = record.sourceChecksum:
      usesChangedTag(entry, record.tags, currentTags):
          checksum(file) = record.instanceChecksum     → retag     (same re-render)
          else                                        → skip-edited (dialog: "still uses <old tag>")
      else                                            → up-to-date
usesChangedTag = some kind k in entry.placeholders(tag.*) with record.tags[k] ≠ currentTags[k] (case-sensitive: a case change is a change)
```

Traced example: `fc-scene` uses `tag.scene`, `tag.character`, `tag.location`, `tag.book`; record.tags = defaults; current.character = `cast`; file unedited → `retag`. `template/entity-lore` uses only `tag.lore` → `up-to-date`.

#### Undo/redo of a `tokens` entry

```
undo (current text C):
  if sha256(C) ≠ afterHash → skip (changed since)
  apply edits in DESCENDING offset order, each: offsets refer to the AFTER text;
     because edits are applied back to front, earlier offsets stay valid
     C = C[0:o] + before + C[o+len(after):]
  assert sha256(C) = beforeHash  (else: abort this entry, leave file unchanged, report)
redo: symmetric with offsets converted: offsets are stored for the AFTER text;
  redo maps each to the BEFORE text by subtracting the cumulative length delta of earlier edits.
```

Because the rename changes body first and frontmatter after, the body offsets in the AFTER text are shifted by the frontmatter rewrite. Therefore `afterHash` and the offsets are captured **after both writes** of that note, by re-reading the text at the end of the note's rename (inside a final `vault.process` that returns the text unchanged): edits are recorded relative to the final text using the frontmatter length delta (`fmDelta = finalBodyStart − bodyStartAfterBodyPass`). On undo the frontmatter `field` entry is applied **after** the `tokens` entry for the same note, which keeps offsets valid; on redo, `field` first, then `tokens`. Consequently `beforeHash` is the hash of the **intermediate** text — the final text with the token edits reversed but the new frontmatter still in place — not of the note before the rename: that is the text undo reaches after the `tokens` entry (before the `field` entry runs) and the text redo starts from after its `field` entry. `tagRenamer` (T7.4) computes it that way.

## Deployment View

### Single Application Deployment

- **Environment:** Obsidian desktop and mobile; shipped as `main.js`, `manifest.json`, `styles.css`.
- **Configuration:** `settings.entityTags` in `data.json`; no new external configuration.
- **Dependencies:** none new (no YAML library: CON-5).
- **Performance:** planning scans only the metadata cache; writes are per note with progress (see Quality Requirements).

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
- pattern: Host-injected seams (ADR-30)
  relevance: HIGH
  why: "Cards get kindOf through CardRenderDeps instead of reading settings"
- pattern: Two checksums + stored params (ADR-0003, spec 010 ADR-40)
  relevance: HIGH
  why: "Retag detection for story files and catalog files"
- pattern: Capture inside the write callback (spec 009 ADR-45)
  relevance: HIGH
  why: "Token edits and hashes are taken inside vault.process"
- pattern: Library change signal (wireLibrary onChange)
  relevance: MEDIUM
  why: "Built-in collection rows re-derive their tag; registry onChange triggers it"
```

### User Interface & UX

**Information architecture:**
- Settings › Scope: new group **Entity tags**, first in the tab above **Vault folders** (seven rows: name, field showing the tag in use, a **Restore the default tag** icon on overridden rows, inline refusal / "N notes still carry <old tag>" line with a **Rename them…** link that opens the dialog for old → current tag).
- Settings › Library › configure (built-ins): the Tag field shows and edits the entity tag; its description says "This is the {kind} tag Story Forge uses everywhere."
- Codex empty state: **Change tag** opens Scope › Entity tags with that kind focused.
- New modal **Change the {kind} tag**.

**Design system:** Obsidian `Setting` rows and `Modal` (`setTitle`), existing `sf-` classes; no new colours.

**Interaction design:**
- Fields commit on change (blur/Enter) like the folder fields; committing opens the dialog; the field reverts to the saved value on cancel. Clearing a field or the reset icon requests the default.
- When nothing follows (no note carries the old tag, no story file or collection uses it), the change is saved without the dialog and the notice with Undo appears.
- The dialog shows counts first, then lists (story files, catalog, own collections) collapsed with "Show files".
- Primary button: **Rename in N notes** (or **Change the tag** when no note carries it); secondary: **Only change the setting**; **Cancel**.
- Progress inside the dialog during apply, with no Cancel; the dialog closes on completion and the notice appears.
- The completion notice has no timeout; it stays until the writer closes it.

**Accessibility:** the inline refusal uses the polite live region pattern of the Story files status; dialog title via `setTitle` (`aria-labelledby`); keyboard: Enter on the primary only when focused, Escape cancels.

**Mockup states (signed off 2026-11-22, CON-7):** E1 Entity tags group (defaults; one overridden; refusal; "still carry" line), E2 configure panel Tag field, E3 dialog (rename with child tags; merge; no notes; edited story file; own collections), E4 progress, E5 notice with Undo, E6 undo notice with skipped notes, at 400 px and dark.

### System-Wide Patterns

- **Security:** no network; consent unchanged for Bases/DQL; DataviewJS catalog sources may not contain tag placeholders (build refuses) so code consent is never bypassed (ADR-62).
- **Error handling:** per-item skip-and-report; never abort the whole step for one note.
- **Performance:** scan from cache only; one `vault.process` + one `processFrontMatter` per affected note; UI yields between notes.
- **Logging:** `console.debug` lines for plan counts and per-note skips.

## Architecture Decisions

- [x] **ADR-55 One registry, injected everywhere.**
  - Choice: `settings.entityTags` (partial overrides) → `EntityTagRegistry.current()` (full map) is the only tag source; `TAG_KIND_MAP` and the built-in collection tag literals are removed; `classifyEntityKind` takes the map; `ScopingService` takes a getter; Cards get `kindOf` through `CardRenderDeps`.
  - Rationale: copies are what diverged in #43; a single injected value makes divergence impossible by construction while keeping the pure functions pure and the ADR-30 card seam intact.
  - Trade-offs: signature changes ripple through ~60 test files (fixtures pass the default map).
  - User confirmed: Yes (2026-11-21, "one tag per entity type drives everything")

- [x] **ADR-56 Built-in collections derive their tag; the per-collection override is removed without migration.**
  - Choice: `builtInRow` reads `registry.current()[kind]`; `BuiltInCollectionOverride.tag` is deleted from the type and no longer read. A stale `tag` key left in `data.json` is ignored. No load-time migration code.
  - Rationale: one fact, one place; the Library Tag field edits the entity tag (user decision 2026-11-21). The only vault with an override is the dev test vault, and its single override (`character: canon/character`) equals the default; it was removed from that vault's `data.json` by hand.
  - Trade-offs: a user vault that had changed a Library tag before this release would fall back to the default tag; none exists.
  - User confirmed: Yes (2026-11-21, "aktuell existiert nur der test vault … sparen uns code in plugin")

- [x] **ADR-57 Case-insensitive matching everywhere Story Forge matches tags.**
  - Choice: classification, Codex/Workbench membership (`resolveCollection`, `claims`), the count line and the rename compare lowercase; written tags keep the writer's casing.
  - Rationale: Obsidian treats tags case-insensitively; today's `includes` is case-sensitive, so `#People` would miss.
  - Trade-offs: a behaviour change for collections that relied on case (none known).
  - User confirmed: Yes (2026-11-21, PRD rule approved)

- [x] **ADR-58 Tag placeholders in shipped sources, resolved with current tags.**
  - Choice: `{{sf:tag.<kind>}}` joins the closed placeholder list; the generator emits it for `tagNames`, template `tags`, relation queries (`RELATION_TAG` removed) and description prose; `lore.related` becomes `dv.pages("#{{sf:tag.character}} or #{{sf:tag.location}} or #{{sf:tag.object}} or #{{sf:tag.lore}}")`; the dev vault and `schema:check` resolve with default folders and default tags; `schema:check` bans the seven default tag literals in shipped sources.
  - Rationale: same mechanism as folders (spec 010 ADR-38); the ban keeps a new literal from slipping in.
  - Trade-offs: `schema/*.json` prose gets placeholders; `_forge`'s copies differ in prose and get a handoff note.
  - User confirmed: Yes (2026-11-21, story files follow the tag)

- [x] **ADR-59 Records store the tags they were written with; a tag change is a `retag` update.**
  - Choice: `ArtifactRecord.tags` (absent → defaults, so old records stay valid; `parseParams` no longer requires an exact key count for tags); `planSetup` adds `retag` (unchanged source, unchanged instance, a used tag differs); `update`/`missing`/`retag` re-render with **record folders and current tags**; status line and Library hint count `retag` as an update, with tag-specific wording and a dismissal id that includes the tags.
  - Rationale: builds ADR-0003's deferred params row; folders keep spec 010's "record path wins" rule while tags must follow the setting.
  - Trade-offs: one more plan action through the dialog code (labels, chips, notice).
  - User confirmed: Yes (2026-11-21, offer unedited story files as updates; rewrite on confirm)

- [x] **ADR-60 Catalog: verify unresolved, install resolved, store params.**
  - Choice: index checksums stay over the unresolved source; `_materialise` writes the resolved text; `installedSourceChecksum` becomes the resolved instance checksum; new `catalogChecksum` (unresolved, catalog version) and `installedParams.tags`; `planRetag`/`retag` mirror ADR-59; `applyDefaults` parses the new fields; legacy records (no `catalogChecksum`) fall back to today's comparison.
  - Rationale: separates "which catalog version" from "what is on disk" so a resolved file is neither "edited" nor "update available forever".
  - Trade-offs: the catalog update path grows a second trigger outside the browse modal.
  - User confirmed: Yes (2026-11-21, placeholders at install; update on tag change)

- [x] **ADR-61 Rename edits only cached tag tokens and the `tags` property.**
  - Choice: occurrences from `getFileCache().tags` (inline, with offsets) and `parseFrontMatterTags` (frontmatter); body edits inside `vault.process`, verified per token, applied back to front, the note skipped on any mismatch; then `frontmatterWriter.renameTags` (`processFrontMatter`: rename exact and child values, keep the writer's suffix casing, dedupe after merge, skip non-string values, handle list and legacy string, and the legacy `tag` key); managed files (artifact/catalog records) excluded.
  - Rationale: the cache only indexes real tags, so code, links and URLs are never touched (Tag Wrangler's proven approach), and the verify-inside-process closes Tag Wrangler's read/write race.
  - Trade-offs: `processFrontMatter` re-serialises YAML (CON-5, accepted); a note whose cache is stale is skipped, not fixed.
  - User confirmed: Yes (2026-11-21, frontmatter via processFrontMatter; frontmatter + inline + child tags)
  - **Amended 2026-12-01 (live run, user decision):** the frontmatter tag values are renamed as text in the same `vault.process` pass as the inline tokens (`editNoteTags`): `scanFrontmatterTags` finds the values of the top-level `tags`/`tag` keys in a one-line flow list, a block list or a plain/quoted scalar, and only the value is replaced (quotes, `#`, comments, line endings and every other key stay as written). One `tokens` entry per note covers both, so undo and redo are byte-identical. A form the scanner does not edit (multi-line flow, `|`/`>`, anchors, aliases, type tags, flow mappings, escapes, multi-word block items) is renamed through `renameTags` as before (`field` entry with `afterHash`). No dedupe on the text path: a note that already carried the new tag ends with it twice (`[cast, cast]`), since removing an item is a structural YAML edit; Obsidian indexes the tag once. A note whose cache is stale is now renamed from its live text instead of skipped.

- [x] **ADR-62 No tag placeholders in DataviewJS catalog sources.**
  - Choice: `build-catalog` fails when a `dataviewjs` entry contains `{{sf:tag.…}}`; Bases and DQL may.
  - Rationale: substituting into consented code would need fresh consent or self-approval; no such entry exists today.
  - Trade-offs: the first DataviewJS catalog entry that needs a tag reopens this.
  - User confirmed: Yes (2026-11-21)

- [x] **ADR-63 Undo journal v2: kind-tagged entries.**
  - Choice: `Entry = field | tokens | setting | managed`; `tokens` stores offset/before/after token strings plus before/after SHA-256 of the note text (no note text); `managed` stores Story Forge's own generated text and record before/after; file format version 2 with a v1 reader (v1 `files` → `field` entries, policy `overwrite`); path upkeep (`rename`/`delete`/`pruneUnresolvable`) applies to path entries only; the `setting` entry is applied through an injected `setEntityTags` capability.
  - Rationale: smallest extension of spec 009's model that covers the four write kinds; keeps the journal free of note bodies (user decision) and keeps the 16 KB / 1 MiB caps meaningful.
  - Trade-offs: an older build discards a v2 journal file (history only); spec 009 CON-3 ("undo never changes a body") is amended for `tokens` entries.
  - User confirmed: Yes (2026-11-21, tag replacements + hash)

- [x] **ADR-64 Per-step conflict policy; the rename step skips changed notes.**
  - Choice: `Step.policy`; ordinary steps keep `overwrite` (ADR-46); rename steps are `skip-changed`: an entry whose current state ≠ its recorded `after` is skipped and named, the rest apply. The rename step is assembled by `applyTagChange` and pushed once (not a timed group), so the 10 s group timeout does not split it.
  - Rationale: PRD Rule 7; a vault-wide undo must not clobber later writing.
  - Trade-offs: two policies in one journal; outcome wording grows a "left as it is" sentence.
  - User confirmed: Yes (2026-11-21, skip and name)

- [x] **ADR-65 Undo trigger for a rename: notice button guarded by step id, plus the existing commands.**
  - Choice: the completion notice has an **Undo** button that calls `journal.undo({ expectTop: stepId })`; if another step is on top it refuses with "Undo the later change first"; the palette commands and the Anvil/Workbench keys work as for any step.
  - Rationale: the settings tab is where the change starts, and Mod+Z does not reach Story Forge there.
  - Trade-offs: `peek()` gains the step id.
  - User confirmed: Yes (2026-11-21, undoable as one group)

- [x] **ADR-66 Tag changes are serialised and applied setting-first.**
  - Choice: `TagChangeService` runs one request at a time; `applyTagChange` saves the setting before rewriting files.
  - Rationale: PRD edge cases (two changes in a row; interruption keeps classification consistent with the setting).
  - Trade-offs: during a long rename, views show the new classification while some notes still carry the old tag (they appear as "no longer tracked" until renamed).
  - User confirmed: Yes (2026-11-21, PRD rules approved)

## Quality Requirements

- **Performance:** planning a change over a 2,000-note vault completes in under 1 s (cache-only scan); the rename processes at least 50 notes/s on desktop with progress updated at least every 10 notes; views re-render once per registry change, not once per note.
- **Usability:** every refusal names the reason and the other kind; the dialog states every consequence before writing; the notice names every skipped note (first 5 by name, then "and N more").
- **Security/Privacy:** the journal holds no note body text (only tag tokens and hashes); PRIVACY.md, the undo setting text and `docs/undo.md` updated accordingly.
- **Reliability:** with default tags, all shipped artifacts and catalog files are byte-identical to the previous release (drift gate); a rename followed by undo leaves every untouched-since note byte-identical (hash-verified); no step leaves a record claiming a file is edited when Story Forge wrote it.

## Acceptance Criteria

**Feature 1 — one tag per type [PRD F1]**
- [ ] THE SYSTEM SHALL derive every entity tag from `EntityTagRegistry.current()`; no other tag literal for an entity kind exists in `src/` (enforced by a test that scans `src/` for the seven default tags outside `entityTags.ts`).
- [ ] WHEN the configure panel Tag field or **Change tag** commits a value, THE SYSTEM SHALL route it through `TagChangeService.request` exactly like the Entity tags field.
- [ ] IF a value fails `validateEntityTag`, THEN THE SYSTEM SHALL show the reason inline and leave settings, notes and files unchanged.
- [ ] WHEN `data.json` still holds a `builtInCollections[id].tag`, THE SYSTEM SHALL ignore it and use `entityTags[kind]` or the default.

**Feature 2 — classification [PRD F2]**
- [ ] THE SYSTEM SHALL classify with `classifyEntityKind(tags, type, registry.current())` in ScopingService, Cards (via `kindOf`) and workspace scope.
- [ ] WHEN the registry changes, THE SYSTEM SHALL re-render the Workbench and every Anvil layout once, without reload.
- [ ] THE SYSTEM SHALL match tags case-insensitively for classification and collection membership.

**Feature 3 — dialog and rename [PRD F3]**
- [ ] WHEN a valid, different tag is requested, THE SYSTEM SHALL open the dialog with counts from `planTagChange` (notes, child-tag notes, merge count, story files, catalog, own collections).
- [ ] WHEN the writer confirms "rename", THE SYSTEM SHALL edit inline tokens at cached offsets inside `vault.process` and the `tags` property via `processFrontMatter`, for exact and child tags, and SHALL NOT edit text that is not in `cache.tags`.
- [ ] IF any cached offset no longer holds the expected token, THEN THE SYSTEM SHALL leave that note unchanged and report it.
- [ ] WHEN the writer cancels, THE SYSTEM SHALL write nothing and revert the field.
- [ ] THE SYSTEM SHALL exclude files that have an artifact or catalog record from the note rename.

**Feature 4 — story files [PRD F4]**
- [ ] THE SYSTEM SHALL resolve `{{sf:tag.<kind>}}` with current tags on create and with current tags plus record folders on update/missing/retag.
- [ ] WHEN a tag change is confirmed, THE SYSTEM SHALL rewrite `retag` story files and record their tags; edited ones SHALL be listed as keeping the old tag.
- [ ] IF a `retag` write fails, THEN THE SYSTEM SHALL count it as an update in the status line and Library hint.

**Feature 5 — catalog [PRD F5]**
- [ ] WHEN a catalog collection is installed, THE SYSTEM SHALL verify the unresolved checksum, write the resolved text, and store `catalogChecksum`, `installedParams.tags` and the resolved `installedSourceChecksum`.
- [ ] WHEN a tag change is confirmed, THE SYSTEM SHALL rewrite unedited installed catalog files that use the changed tag and skip edited ones.

**Feature 6 — undo [PRD F6]**
- [ ] THE SYSTEM SHALL push one `skip-changed` step per confirmed tag change containing the setting, managed and per-note entries.
- [ ] WHEN that step is undone, THE SYSTEM SHALL skip and name entries whose current state differs from their recorded `after`, and restore the rest.
- [ ] WHEN a v1 journal file is loaded, THE SYSTEM SHALL read it as `overwrite` steps of `field` entries.

**Feature 7 — own collections [PRD F7, Should]**
- [ ] WHEN the dialog opens, THE SYSTEM SHALL list imported collections whose source text contains the old tag (case-insensitive) as "still selects the old tag".

**Drift and build**
- [ ] THE SYSTEM SHALL fail `schema:check` if a shipped source contains a default entity tag literal, and `build-catalog` if a DataviewJS entry contains a tag placeholder.

## Risks and Technical Debt

### Known Technical Issues

- The metadata cache can lag a just-modified file; occurrences from a stale cache cause a skip (reported), not a wrong edit.
- `processFrontMatter` reformats YAML (accepted, CON-5).
- Bases and Dataview include child tags in `hasTag`/`#tag` sources, while Story Forge classification uses exact tags (pre-existing difference, unchanged).

### Technical Debt

- `src/library/baseGenerator.ts` (`classify`, legacy `generated` records) stays for pre-T7.3 records; its `params.tag` is not driven by entity tags.
- `infra/` dev-vault bases keep literal default tags (dev-only, not shipped).

### Implementation Gotchas

- Body offsets shift when `processFrontMatter` rewrites the YAML block: capture `tokens` entries relative to the final text (Complex Logic).
- `parseFrontMatterTags` adds `#`; strip it before comparing; never write `#` into YAML (`tags: #x` is a comment).
- Non-string `tags` entries (numbers, null) must be skipped (Tag Wrangler issues #51/#60/#68).
- `ArtifactStore.parseParams` must stop requiring an exact key count, or every record is dropped.
- The updates hint dismissal id is per version; include a tags fingerprint or a retag hint never reappears after dismissal.
- `journalStore` validation is strict; the v2 reader must accept v1 and the new kinds.
- Undo order per note: `tokens` before `field` on undo; `field` before `tokens` on redo.
- `normalizeBuiltInCollections` drops unknown ids — `entityTags` must be normalised separately and keep all seven kinds.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Entity type (kind) | One of character, location, object, lore, scene, plotline, book | Classification, Workbench, Anvil |
| Entity tag | The tag that marks notes of one entity type | Set in Entity tags; drives everything |
| Child tag | A nested tag below an entity tag, e.g. `canon/character/villain` | Renamed with its parent; does not classify |
| Story files | FileClasses, templates and schema notes Story Forge writes on request | Spec 010 |
| Catalog collection | A collection installed from the bundled repo catalog | Collections from the repo |
| Retag | Rewriting a Story Forge-written file because a tag it uses changed | Story files, catalog |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| TagCache | Obsidian's cached inline tag with `position.start/end.offset` | Rename occurrences |
| Placeholder | `{{sf:<name>}}` resolved at write time | Artifacts, catalog |
| Instance checksum | SHA-256 of the file text Story Forge wrote | Edited detection |
| Step policy | How undo treats entries whose state changed since: `overwrite` or `skip-changed` | Journal v2 |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `EntityTags` | Map from each entity kind to its tag | Registry, records, journal |
| `TagChangePlan` | Snapshot of a tag change's consequences | Dialog, apply |
| `processFrontMatter` | Obsidian's atomic frontmatter read-modify-write | Frontmatter tags |
| `vault.process` | Obsidian's atomic text read-modify-write | Inline tags, managed files |

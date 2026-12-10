---
title: "Folder scope: Included folders and curated Bases that follow it"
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

CON-1 **Obsidian plugin, TypeScript strict, no `any`;** desktop and mobile; `minAppVersion` 1.13.0
(Bases nested `and`/`or`/`not` filters exist since 1.10). No new runtime dependency.

CON-2 **Story data → frontmatter only; operational state → plugin settings.** The folder lists are
operational state in `data.json`. No note is ever written by this feature; only curated `.base`
files Story Forge itself installed.

CON-3 **CON-7 (spec 008), amended:** notes are *selected* by tag; folders may include and exclude
but only *narrow* that selection, and no feature may require a folder layout. Empty Included
folders must reproduce today's membership exactly.

CON-4 **Mockups are a gate:** the Included folders field, the Library folder line for a curated
Base and the rewrite notice are signed off in `mockups.html` before coding.

CON-5 **A file the writer edited is never overwritten** (ADR-60 / spec 011): rewrite only when the
file on disk still hashes to `installedSourceChecksum`.

CON-6 **Write-backs are undoable** (epic #16, spec 009): a rewrite runs inside one journal step.

## Implementation Context

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/015-folder-scope/requirements.md
  relevance: CRITICAL
  why: "The PRD this design satisfies (Features 1–5)"
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: HIGH
  why: "CON-7 (lines 67-68, 550) — amended by this spec; built-in collection folder override"
- doc: docs/XDD/adr/0003-generated-bases-two-checksums.md
  relevance: HIGH
  why: "Stored-params idea for Bases; its amendment deferred settings-driven regeneration — this spec delivers it for curated Bases"
- doc: docs/XDD/specs/011-configurable-entity-tags/
  relevance: HIGH
  why: "ADR-60 retag of catalog installs, ADR-64 skip-changed steps — the mechanism reused here"
- doc: docs/XDD/specs/013-declarative-settings/
  relevance: HIGH
  why: "Vault folders group; Excluded folders is a render row with the list folder suggester"
- doc: docs/configuration.md
  relevance: MEDIUM
  why: "'How excluded folders work' — to extend with Included folders"
- doc: docs/gap-analysis.md
  relevance: MEDIUM
  why: "G4 — closed by this spec"
```

#### Code Context
```yaml
- file: src/scoping/workspaceScope.ts
  relevance: CRITICAL
  why: "isExcluded (:50), resolvePlotlineScope (:77), resolveWorkspaceScope (:97) — Navigator and Anvil membership"
- file: src/codex/collectionResolver.ts
  relevance: CRITICAL
  why: "Second copy of the matcher (isUnderExcludedFolder :63); Codex collection membership"
- file: src/types/index.ts
  relevance: HIGH
  why: "PluginSettings.excludedFolders (:43), DEFAULT_EXCLUDED_FOLDERS (:135), normalizeExcludedFolders (:197), BuiltInCollectionOverride (:110)"
- file: src/library/collectionStore.ts
  relevance: HIGH
  why: "builtInRow/recordRow (:95-135) effective folders and sameAsScope; setScopeNow (:329)"
- file: src/catalog/CatalogService.ts
  relevance: CRITICAL
  why: "_installBasesEntry (~502-563), usesChangedTag (:255), planRetag/retag (:352-400), _installedVersions (:687)"
- file: src/artifacts/resolvePlaceholders.ts
  relevance: HIGH
  why: "resolveTagPlaceholders (:95) — catalog sources resolve tags only today"
- file: scripts/build-catalog.mjs
  relevance: HIGH
  why: "checkPlaceholders (:152) — closed placeholder list for catalog sources"
- file: src/store/types.ts
  relevance: HIGH
  why: "ViewRecord.installedParams (:58), parseInstalledParams (:216)"
- file: src/undo/journalTypes.ts
  relevance: HIGH
  why: "SettingEntry (:58, entityTags only), StepLabel (:96, retag only)"
- file: src/tags/applyTagChange.ts
  relevance: MEDIUM
  why: "Reference for a step: beginStep(skip-changed) → setting entry → catalog.retag → commitStep"
- file: src/settings/SettingsTab.ts
  relevance: HIGH
  why: "renderExcludedFolders (:407), Vault folders group (:303-322)"
- file: src/settings/libraryPanels.ts
  relevance: MEDIUM
  why: "countLine (:108), renderFolders (:123), renderBases/renderParams (:200-215) — copy that says 'folders only ever exclude'"
- file: src/artifacts/StoryFilesModal.ts
  relevance: MEDIUM
  why: "Excluded-folder warning (:384) and 'Add to excluded folders' (:426-448)"
- file: src/main.ts
  relevance: MEDIUM
  why: "Getters wired into SidebarView (:201) and AnvilView (:230)"
- file: catalog/characters-by-role.base
  relevance: HIGH
  why: "The one curated Base; hard-coded not file.inFolder(\"00 Meta\")"
```

#### External APIs
```yaml
- service: Obsidian Bases file format
  doc: node_modules/obsidian/obsidian.d.ts (BasesConfigFileFilter, :1526-1544)
  relevance: HIGH
  why: "Filter = string | {and: []} | {or: []} | {not: []}; file.inFolder(path) takes one folder"
```

### Implementation Boundaries

- **Must Preserve:** membership with empty Included folders (every existing scope test stays
  green unchanged); per-built-in Excluded folders override semantics (replaces, not unions);
  "emptied Excluded folders = exclude nothing"; retag behaviour for tags; Bases and Dataview
  collections imported from the vault are never patched (ADR-34).
- **Can Modify:** the two folder matchers (merged), the getters passed into SidebarView /
  AnvilView / Codex callers, `installedParams`, `SettingEntry`/`StepLabel` unions, the catalog
  placeholder gate, Library copy about folders.
- **Must Not Touch:** frontmatter of any note; the tag change flow's behaviour; legacy
  `generated` records (shown read-only as today).

### External Interfaces

#### System Context Diagram

```mermaid
graph TB
    Writer[Writer] -->|Settings: Included / Excluded folders| Plugin[Story Forge]
    Writer -->|Browse repo: install / update| Plugin
    Plugin -->|reads| Vault[(Vault notes + metadata cache)]
    Plugin -->|writes curated .base| BaseFiles[(00 Meta/Bases/*.base)]
    Plugin -->|persists| Data[(data.json settings + view records + journal)]
    Bases[Obsidian Bases core plugin] -->|renders| BaseFiles
```

#### Interface Specifications

```yaml
inbound:
  - name: "Settings tab — Vault folders group"
    type: Obsidian Setting rows
    data_flow: "Included / Excluded folders text (comma-separated); live save on input, rescope on commit"
  - name: "Browse repo (BrowseOfficialModal)"
    type: Obsidian Modal
    data_flow: "Install / update a curated catalog entry"
outbound:
  - name: "Vault adapter (app.vault)"
    type: Obsidian API
    data_flow: "Create / modify curated .base files (process on existing files)"
    criticality: HIGH
data:
  - name: "Plugin data (data.json)"
    type: Obsidian loadData/saveData
    data_flow: "includedFolders, excludedFolders, view records' installedParams, undo journal"
```

### Cross-Component Boundaries

- **API Contracts:** the catalog source format (`catalog/*.base`) is an internal contract between
  `build-catalog.mjs` and `CatalogService`; `{{sf:folderScope}}` joins it.
- **Team Ownership:** single maintainer.
- **Shared Resources:** `data.json` (settings, store, journal) — written through existing
  services only.
- **Breaking Change Policy:** `installedParams` and journal entries gain optional members;
  older `data.json` parses unchanged (fail-closed parsers).

### Project Commands

```bash
Install: npm install
Dev:     npm run dev          # esbuild watch → test/StoryForge vault
Test:    npm test             # vitest
Lint:    npm run lint         # eslint (obsidianmd) + stylelint
Types:   npm run typecheck
Build:   npm run build        # tsc + catalog:build + artifacts:build + esbuild
```

## Solution Strategy

- **Architecture Pattern:** keep the existing layered plugin structure (settings → store/services
  → resolvers → views). Introduce one pure value type, **`FolderScope`**, owned by one module,
  and route every folder decision through it.
- **Integration Approach:**
  1. Settings gain `includedFolders`. Getters that today hand views `excludedFolders` hand them a
     `FolderScope` instead.
  2. Curated Bases: the catalog source gains a whole-line placeholder `{{sf:folderScope}}`,
     resolved at install from the effective `FolderScope`, recorded in `installedParams.folders`.
     The spec 011 retag path is generalised from "tags changed" to "install params changed", so
     a folder change re-resolves unedited installs inside one undoable journal step.
- **Justification:** one matcher removes the drift risk the PRD names; reusing the retag path
  gives "skip edited files", journaling and notices for free; no new subsystem.
- **Key Decisions:** ADR-1 … ADR-4 below.

## Building Block View

### Components

```mermaid
graph LR
    Settings[SettingsTab: Included/Excluded folders] -->|live save| Store[CollectionStore.setScope]
    Settings -->|on commit| Rescope[applyFolderScopeChange]
    Store --> PS[(PluginSettings)]
    PS -->|folderScope()| FS[folderScope.ts]
    FS --> WS[workspaceScope: Navigator / Anvil]
    FS --> CR[collectionResolver: Codex]
    FS --> SF[StoryFilesModal warning]
    FS --> LP[libraryPanels count line]
    Rescope --> Cat[CatalogService.planReresolve / reresolve]
    Cat --> RP[resolvePlaceholders: folderScope expansion]
    Cat --> Base[(curated .base files)]
    Rescope --> J[UndoJournal step]
    BC[build-catalog.mjs gate] --> Idx[(catalog-index.json)]
    Idx --> Cat
```

| Component | Single responsibility | PRD |
|-----------|----------------------|-----|
| `folderScope.ts` (NEW) | The `FolderScope` type, normalising entries, deciding membership, building the Bases filter items | F2, F4, F3 (filter text) |
| `types/index.ts` settings | Persist + normalise `includedFolders` | F1 |
| `SettingsTab` Vault folders rows | Edit both lists; fire a rescope on commit | F1, F3 trigger |
| `collectionStore` | Effective `FolderScope` per collection row; honest folder line for curated rows | F2, F3 (Library line) |
| `workspaceScope.ts` | Navigator / Anvil membership via `FolderScope` | F2 |
| `collectionResolver.ts` | Codex membership via `FolderScope` | F2 |
| `CatalogService` | Install with resolved folders; plan + apply re-resolve on param change | F3 |
| `resolvePlaceholders.ts` | Expand `{{sf:folderScope}}` lines | F3 |
| `build-catalog.mjs` | Allow `{{sf:folderScope}}` only as a whole `and:` list item in `.base` sources | F3 |
| `applyFolderScopeChange.ts` (NEW) | One journal step: setting entry + catalog re-resolve; notice | F3, CON-6 |
| `StoryFilesModal` | Warn only when a story-file folder is in `FolderScope` | F5 |

### Directory Map

```
.
├── catalog/
│   └── characters-by-role.base          # MODIFY: `- {{sf:folderScope}}` replaces the hard-coded not-clause
├── scripts/
│   └── build-catalog.mjs                # MODIFY: placeholder gate allows folderScope (whole-line, .base only)
├── src/
│   ├── scoping/
│   │   ├── folderScope.ts               # NEW: FolderScope, normalizeFolderList, inFolderScope, folderScopeFilterItems
│   │   └── workspaceScope.ts            # MODIFY: take FolderScope; drop isExcluded (re-export removed after callers move)
│   ├── codex/collectionResolver.ts      # MODIFY: settings.folderScope; drop isUnderExcludedFolder
│   ├── types/index.ts                   # MODIFY: includedFolders + normaliser; excludedFolders normalised via normalizeFolderList
│   ├── library/collectionStore.ts       # MODIFY: rows carry FolderScope; setScope({included?, excluded?}); curated row folders from installedParams
│   ├── catalog/CatalogService.ts        # MODIFY: install records folders; planRetag/retag → planReresolve/reresolve(params)
│   ├── artifacts/resolvePlaceholders.ts # MODIFY: resolveCatalogPlaceholders(text, {tags, folders})
│   ├── store/types.ts                   # MODIFY: installedParams.folders?; parser
│   ├── undo/journalTypes.ts             # MODIFY: SettingEntry key "folderScope"; StepLabel "rescope"
│   ├── undo/{journalStore,undoJournal,stepLabel}.ts # MODIFY: persist/undo/label the new entry and label
│   ├── scoping/applyFolderScopeChange.ts # NEW: step orchestration (mirrors applyTagChange, no notes)
│   ├── tags/planTagChange.ts, applyTagChange.ts # MODIFY: call the renamed catalog API with {tags, folders}
│   ├── settings/SettingsTab.ts          # MODIFY: Included folders row; commit listener on both fields
│   ├── settings/libraryPanels.ts        # MODIFY: count line + copy ("inside … , outside …"); curated Base folder line
│   ├── artifacts/StoryFilesModal.ts     # MODIFY: warning uses inFolderScope
│   └── main.ts                          # MODIFY: getters return FolderScope
├── test/…                               # NEW/MODIFY: see Acceptance Criteria
└── docs/configuration.md, getting-started.md, troubleshooting.md, glossary.md, gap-analysis.md, library.md  # MODIFY
```

### Interface Specifications

#### Interface Documentation References

```yaml
interfaces:
  - name: "Catalog source placeholders"
    doc: schema/README.md and docs/library.md (catalog section)
    relevance: HIGH
    why: "Document {{sf:folderScope}} next to {{sf:tag.<kind>}}"
  - name: "Undo journal entries"
    doc: docs/XDD/specs/009-undo-journal/solution.md
    relevance: MEDIUM
    why: "New SettingEntry key and StepLabel kind follow its persistence rules"
```

#### Data Storage Changes

```yaml
PluginSettings (data.json):
  ADD: includedFolders: string[]        # default []; [] = whole vault
  MODIFY: excludedFolders: string[]     # now normalised with normalizeFolderList on load and save

ViewRecord.installedParams:
  MODIFY: { tags: EntityTags, folders?: FolderScope }   # folders absent = installed before spec 015

Journal SettingEntry:
  MODIFY: key "entityTags" | "folderScope"; before/after typed per key

Journal StepLabel:
  ADD: { kind: "rescope", from: FolderScope, to: FolderScope }
```
No migration: absent members parse as today (`includedFolders` → `[]`, `folders` → absent).

#### Internal API Changes

```yaml
folderScope.ts:
  type FolderScope = { readonly included: readonly string[]; readonly excluded: readonly string[] }
  normalizeFolderList(raw: readonly string[]): string[]     # trim, strip leading/trailing "/", drop empty, dedupe, keep order
  inFolderScope(path: string, scope: FolderScope): boolean  # (included empty || under some included) && not under any excluded
  folderScopeFilterItems(scope: FolderScope): string[]      # YAML lines (without indent) for the and-list; [] when both empty
  sameFolderScope(a, b): boolean                            # order-sensitive list equality after normalisation
  globalFolderScope(settings): FolderScope                  # normalised global lists from PluginSettings (impl. T1.2/T2.1)
  DEFAULT_FOLDER_SCOPE (workspaceScope.ts)                  # { included: [], excluded: DEFAULT_EXCLUDED_FOLDERS }

CollectionStore:
  setScope(patch: { included?: readonly string[]; excluded?: readonly string[] }): Promise<Outcome>   # CHANGED signature
  folderScopeOf(collectionId): Promise<FolderScope>         # global included + own-or-global excluded (async like every store read, T2.2)

CatalogService:
  planReresolve(params: InstallParams): Promise<CatalogRetagItem[]>          # RENAMED from planRetag(tags)
  reresolve(items, params: InstallParams, sink): Promise<CatalogRetagResult> # RENAMED from retag(items, tags, sink)
  type InstallParams = { tags: EntityTags; folders: FolderScope }

resolvePlaceholders.ts:
  resolveCatalogPlaceholders(text, params: InstallParams): string            # REPLACES resolveTagPlaceholders for catalog use

applyFolderScopeChange.ts:
  applyFolderScopeChange(from: FolderScope, to: FolderScope, deps): Promise<{ rewritten: string[]; skipped: {path, reason}[]; stepId: string | null }>
```

#### Application Data Models

```pseudocode
ENTITY: FolderScope (NEW, value type)
  FIELDS: included: string[] (normalised), excluded: string[] (normalised)
  BEHAVIORS: inFolderScope(path), folderScopeFilterItems(), sameFolderScope(other)

ENTITY: LibraryCollection (MODIFIED)
  FIELDS:
    excludedFolders: string[]          (unchanged meaning: effective exclusions)
    sameAsScope: boolean               (CHANGED for curated rows: true only when installedParams.folders equals the current scope)
    + includedFolders: string[]        (NEW: global included, for the count line)
```

#### Integration Points

```yaml
- from: SettingsTab
  to: CollectionStore
  data_flow: "every input event → setScope(patch) → change signal → views re-render"
- from: SettingsTab
  to: applyFolderScopeChange
  data_flow: "DOM 'change' (Enter / blur) → (scope at focus, scope now) → step"
- from: applyFolderScopeChange
  to: CatalogService + UndoJournal
  data_flow: "planReresolve → reresolve with journal sink → commitStep → Notice"
- from: CatalogService (install)
  to: CollectionStore
  data_flow: "folderScopeOf(record id) at install → installedParams.folders"
```

### Implementation Examples

#### Example: Membership rule

**Why this example**: the rule replaces two matchers and must keep the segment boundary.

```typescript
export function inFolderScope(path: string, scope: FolderScope): boolean {
	const under = (dir: string): boolean => path === dir || path.startsWith(`${dir}/`);
	const included = scope.included.length === 0 || scope.included.some(under);
	return included && !scope.excluded.some(under);
}
```

Traced walkthrough (included = `["Novels/Ashfall"]`, excluded = `["Novels/Ashfall/Drafts"]`):

| path | included? | excluded? | result |
|------|-----------|-----------|--------|
| `Novels/Ashfall/Cast/Ada.md` | yes (prefix + `/`) | no | **in** |
| `Novels/Ashfall/Drafts/s1.md` | yes | yes | out (excluded wins) |
| `Novels/Ashfallen/x.md` | no (`Novels/Ashfall/` is not a prefix) | — | out |
| `Journal/Ada.md` | no | — | out |
| any path, included = `[]`, excluded = `["00 Meta"]` | yes (empty = whole vault) | iff under `00 Meta` | today's behaviour |

#### Example: `{{sf:folderScope}}` expansion

**Why this example**: YAML safety and the "empty → no clause" rule are the risky part.

Source line (whole line, inside an `and:` list): `    - {{sf:folderScope}}`.
The resolver captures the line's indent + `- `, and replaces the line with the items from
`folderScopeFilterItems`, re-indented. Each `file.inFolder(...)` expression is written as a YAML
**single-quoted** scalar (`'` doubled) around a JSON-escaped string literal (`"`/`\` escaped), so
`:`, `#`, quotes and spaces in folder names are safe.

| included | excluded | lines emitted at the item's indent |
|----------|----------|-----------------------------------|
| `[]` | `[]` | *(line removed)* |
| `[]` | `["00 Meta"]` | `- not:` / `    - 'file.inFolder("00 Meta")'` |
| `["Novels"]` | `["00 Meta"]` | `- or:` / `    - 'file.inFolder("Novels")'` / `- not:` / `    - 'file.inFolder("00 Meta")'` |
| `["It's: #1"]` | `[]` | `- or:` / `    - 'file.inFolder("It''s: #1")'` |

`not:` over several items drops a note in **any** of them (Bases `not` = none match).
Tests parse the result with `parseYaml` and assert the structure.

#### Test Examples as Interface Documentation

```typescript
it("empty Included folders keeps today's membership", () => {
	const scope = { included: [], excluded: ["00 Meta"] };
	expect(inFolderScope("00 Metadata/x.md", scope)).toBe(true);
	expect(inFolderScope("00 Meta/x.md", scope)).toBe(false);
});
it("a stray slash names the same folder", () => {
	expect(normalizeFolderList(["/Novels/", " ", "Novels"])).toEqual(["Novels"]);
});
```

## Runtime View

### Primary Flow

#### Primary Flow: Writer sets Included folders

1. Writer focuses Included folders → the tab snapshots `scopeAtFocus`.
2. Each input event → `collections.setScope({ included })` → settings saved → change signal →
   Navigator, Anvil, Codex re-render with the new `FolderScope` (no file writes).
3. Enter or leaving the field (DOM `change`) → if `!sameFolderScope(scopeAtFocus, now)`:
   `applyFolderScopeChange(scopeAtFocus, now)`.
4. The step: `beginStep({policy:"skip-changed", label:{kind:"rescope",from,to}})` → record
   `SettingEntry{key:"folderScope"}` → `catalog.planReresolve({tags, folders: now})` →
   `catalog.reresolve(items, …, sink)` → `commitStep()`.
5. Notice: exactly the signed-off mockups N1–N4 and N6–N8 (`mockups.html`); no notice when nothing was planned (N3), and then the step is discarded. The step is committed only when a file was rewritten.

```mermaid
sequenceDiagram
    actor Writer
    participant Tab as SettingsTab
    participant Store as CollectionStore
    participant Step as applyFolderScopeChange
    participant Cat as CatalogService
    participant J as UndoJournal
    Writer->>Tab: type "Novels"
    Tab->>Store: setScope({included})
    Store-->>Tab: change signal (views re-render)
    Writer->>Tab: Enter / blur
    Tab->>Step: (scopeAtFocus, now)
    Step->>J: beginStep(rescope)
    Step->>Cat: planReresolve({tags, folders})
    Cat-->>Step: items (retag | skip-edited)
    Step->>Cat: reresolve(items, sink→J)
    Step->>J: commitStep()
    Step-->>Writer: Notice
```

Install flow: `_installBasesEntry` resolves with `{tags, folders: <global FolderScope>}` (equal to the curated collection's scope, see Decisions Log) and
writes `installedParams: {tags, folders}`.

Re-resolve candidacy (generalised `_retagTarget`): entry exists, not DataviewJS, record's
`catalogChecksum` equals the entry's, `installedSourceChecksum` present, and the entry **uses a
changed param**: a `tag.<kind>` whose tag differs, or `folderScope` whose recorded folders differ
from the current ones (absent recorded folders ⇒ not a candidate — a pre-015 install has a
different `catalogChecksum` anyway and is offered Update in Browse repo, ADR-4).

### Error Handling

- **Malformed settings value** (not a string array): normaliser falls back — `includedFolders` to
  `[]`, `excludedFolders` to the default — as today.
- **Included folder does not exist:** no error; membership is empty for it (PRD F2).
- **Base file missing** at re-resolve: item dropped from the plan (as retag does today).
- **Base file edited:** `skip-edited`; listed in the notice; never written.
- **Write fails mid-step:** handled exactly as `applyTagChange`: `discardStep()`, rethrow, and
  the tab shows a Notice naming the failure. The setting itself is already saved (live save), so
  views stay consistent with it; the next commit retries the re-resolve.
- **Unknown or misplaced placeholder in a catalog source:** `build-catalog` fails the build,
  naming the file — it never reaches users.

### Complex Logic

```
ALGORITHM: expand {{sf:folderScope}}
INPUT: source text, FolderScope
0. Resolve {{sf:tag.<kind>}} first (T3.1: a folder name spelt like a tag placeholder is never substituted)
1. For each line matching ^(\s*)- \{\{sf:folderScope\}\}\s*$ :
     items = folderScopeFilterItems(scope)          # [] | ["not:", "  - '…'"] | …
     replace the line with items, each prefixed by the captured indent ("- " on item heads,
     "    " continuation for nested list lines)
2. Any other occurrence of {{sf:folderScope}} → throw (gate also rejects at build time)
3. (tags were resolved in step 0)
```

## Deployment View

No change. Ships in `main.js`; the catalog index is rebuilt by `npm run build`. Settings load is
backward compatible (absent members default). semantic-release cuts a minor version (`feat`).

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
- pattern: spec 011 ADR-60 (retag catalog installs; installedParams; skip-edited)
  relevance: CRITICAL
  why: "Generalised to any install param, folders included"
- pattern: spec 009 / ADR-64 (journal step, skip-changed policy)
  relevance: HIGH
  why: "The rescope step is one undoable unit"
- pattern: spec 013 render rows + attachFolderSuggest({list:true})
  relevance: HIGH
  why: "Included folders reuses the Excluded folders control exactly"
```

### User Interface & UX

**Information Architecture:** Settings → Story Forge → Vault folders group:

```
┌ Vault folders ───────────────────────────────────────────────┐
│ FileClasses folder      [00 Meta/FileClasses            ]   │
│ …                                                            │
│ Included folders  ← NEW                                      │
│   Comma-separated folders your story lives in. Leave empty   │
│   for the whole vault.            [Novels/Ashfall         ]  │
│ Excluded folders                                             │
│   Comma-separated vault folders left out … Default: 00 Meta. │
│                                   [00 Meta                ]  │
└──────────────────────────────────────────────────────────────┘
```

Library panel count line: "12 notes match: tagged character, inside Novels/Ashfall, outside 00
Meta." Panel note becomes "Selection is by tag; folders narrow it." Curated Base row shows its
real folders (from `installedParams.folders`), "Same as Scope" only when equal.

Exact copy and states are authored in `mockups.html` (CON-4) before coding.

**Interaction Design:** live save on input (as today); file rewrites only on commit; feedback
by Notice; undo via the existing Undo control/command.

### System-Wide Patterns

- Security: YAML/expression escaping of folder names (single-quoted scalar + JSON string).
- Error Handling: fail-closed parsers; build-time gate for catalog sources.
- Performance: membership is O(notes × folders) string prefix checks — same order as today.
- i18n: English only.
- Logging: `console.debug` only (community rules).

## Architecture Decisions

- [x] ADR-1 **One `FolderScope` module**: `src/scoping/folderScope.ts` owns the type,
  normalisation, membership and Bases filter items; both existing matchers are deleted.
  - Rationale: two copies of the matcher already exist; an include list doubles the drift risk.
  - Trade-offs: touches every consumer's getter signature once.
  - User confirmed: 2026-12-09 (stated without alternative; no objection)

- [x] ADR-2 **Whole-line placeholder** `- {{sf:folderScope}}` inside an `and:` filter list,
  expanded to 0–2 items (`or:` for included, `not:` for excluded), each expression a single-quoted
  YAML scalar.
  - Rationale: empty scope removes the clause entirely; no reliance on a literal `true`
    expression; YAML-safe for any folder name.
  - Trade-offs: line-based substitution; the gate restricts its position.
  - User confirmed: 2026-12-09

- [x] ADR-3 **Rewrite on commit, with notice and Undo**: views update live on input; curated
  Base files are re-resolved on the field's DOM `change` (Enter/blur) in one `skip-changed`
  journal step labelled `rescope`; no confirmation dialog.
  - Rationale: no partial folder names in files, one undo entry per edit, same safety as the tag
    flow without its dialog (only Base files are written, never notes).
  - Trade-offs: closing settings without blur relies on the browser firing `change` on blur —
    the tab's `hide()` also flushes a pending commit.
  - User confirmed: 2026-12-09

- [x] ADR-4 **No migration for pre-015 installs**: they keep their file; Browse repo offers Update
  because their `catalogChecksum` differs from the new catalog entry.
  - Rationale: installs are only possible via Browse repo (0.2.x–0.4.3), plugin not yet in the
    community directory; the existing Update path costs nothing.
  - Trade-offs: an old install keeps `00 Meta` until updated; the Library shows its real folders.
  - User confirmed: 2026-12-09 (after checking whether old installs can exist)

## Quality Requirements

- **Performance:** no measurable change in view render time (same complexity); no perf test
  gates (repo standard).
- **Usability:** empty Included folders = today; stray slashes tolerated; every rewrite/skip
  reported in one Notice; undo restores files and the setting in one step.
- **Security:** no folder name can break the `.base` YAML or inject a filter expression.
- **Reliability:** an edited `.base` is never written (checksum-gated); all parsers fail closed.

## Acceptance Criteria

**PRD F1 — Included folders setting**
- [ ] THE SYSTEM SHALL persist `includedFolders` (default `[]`) and show it in the Vault folders group before Excluded folders, with the list folder suggester.
- [ ] WHEN the stored `includedFolders` is malformed, THE SYSTEM SHALL load `[]`.

**PRD F2 — Every scoped view honours it**
- [ ] THE SYSTEM SHALL decide membership for Navigator, Anvil (Timeline, Board, Plotgrid, Plotlines), Codex built-ins, Workbench Codex sections and the Library count via `inFolderScope` only.
- [ ] WHILE `includedFolders` is empty, THE SYSTEM SHALL produce the same membership as before (existing scope tests unchanged).
- [ ] IF a path is under an included and an excluded folder, THEN THE SYSTEM SHALL leave it out.
- [ ] THE SYSTEM SHALL match whole path segments (`Novels/Ash` ≠ `Novels/Ashfall`).
- [ ] WHEN the scope is a book or plotline, THE SYSTEM SHALL drop backlinked scenes outside the FolderScope.
- [ ] WHERE a built-in has its own Excluded folders, THE SYSTEM SHALL combine them with the global Included folders.

**PRD F3 — Curated Bases follow the scope**
- [ ] WHEN a curated Base is installed, THE SYSTEM SHALL expand `{{sf:folderScope}}` from the collection's FolderScope and record it in `installedParams.folders`.
- [ ] IF both lists are empty, THEN THE SYSTEM SHALL emit no folder clause.
- [ ] WHEN Included or Excluded folders are committed with a changed value, THE SYSTEM SHALL re-resolve every unedited curated install that uses `folderScope`, inside one `rescope` journal step, and report rewritten and skipped files in one Notice.
- [ ] IF the file on disk differs from `installedSourceChecksum`, THEN THE SYSTEM SHALL not write it and SHALL list it as skipped (edited).
- [ ] WHEN the rescope step is undone, THE SYSTEM SHALL restore the files and the previous FolderScope setting.
- [ ] THE SYSTEM SHALL never modify a `.base` or Dataview file imported from the vault.
- [ ] THE SYSTEM SHALL show a curated row as "Same as Scope" only when its recorded folders equal the current scope; otherwise its recorded folders (or, for pre-015 installs, "as written in the file").
- [ ] IF a catalog source uses `{{sf:folderScope}}` anywhere but as a whole `and:` list item of a `.base`, THEN `build-catalog` SHALL fail naming the file.
- [ ] THE SYSTEM SHALL produce valid YAML for folder names containing spaces, `:`, `#`, `'` and `"` (parsed back in tests).

**PRD F4 — Forgiving entries**
- [ ] WHEN folder lists are saved or loaded, THE SYSTEM SHALL trim entries, strip leading/trailing `/`, and drop empty entries.

**PRD F5 — Story files warning**
- [ ] THE SYSTEM SHALL warn that a story-file folder is in scope only when `inFolderScope(folder, scope)` is true.

## Risks and Technical Debt

### Known Technical Issues
- Folder renames do not update the lists (PRD Won't); a renamed included folder empties views.
- The Library's built-in panel copy says "folders only ever exclude" (`libraryPanels.ts:175`) —
  must change with CON-7.

### Technical Debt
- `workspaceScope.ts` re-exports `DEFAULT_EXCLUDED_FOLDERS`; callers move to `folderScope.ts`.
- `planRetag`/`retag` names are tag-specific; renamed to `planReresolve`/`reresolve` with a
  single param object (callers in `src/tags/` updated).
- ADR-0003's `baseGenerator.ts` `CollectionParams` stays legacy-only (unchanged).

### Implementation Gotchas
- Obsidian `TextComponent.onChange` fires per keystroke; the commit trigger must listen to the
  input element's DOM `change` event and flush on `SettingsTab.hide()`.
- `scopeAtFocus` must be taken on `focus`, not at render — a re-render between edits would
  otherwise lose the "from" value for the journal label.
- `SettingEntry` is keyed `entityTags` only today; persisting and undoing a new key touches
  `journalStore` parse (`:196`, `:323`), `undoJournal` (`:640`) and `stepLabel` (`:154`, `:186`).
- `build-catalog.mjs` checksums the **unresolved** source — changing `characters-by-role.base`
  changes its catalog checksum, which is exactly what makes ADR-4's Update appear.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Scope | The set of notes Story Forge views may show: tagged notes inside Included folders (or anywhere if empty) and outside Excluded folders | Settings, every view |
| Curated Base | A `.base` collection shipped in the plugin's catalog and installed via Browse repo | `catalog/*.base` |
| Imported Base | A `.base` the writer brought in from their vault; never patched | ADR-34 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| FolderScope | `{ included, excluded }` normalised folder lists | `src/scoping/folderScope.ts` |
| Re-resolve | Rewriting an unedited curated install with new install params | `CatalogService.reresolve` |
| Rescope step | The journal step that records a folder change and its re-resolves | spec 009 journal |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `{{sf:folderScope}}` | Catalog placeholder expanded to the folder filter items | catalog `.base` sources |
| `installedParams` | The params a catalog install was resolved with: `{tags, folders?}` | `ViewRecord` |

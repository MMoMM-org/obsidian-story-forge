# Spec 016 — Research synthesis

Three research passes (2026-12-14): technical architecture, section-to-query mapping,
consent/performance. Findings are deduplicated and grouped; file:line references are as of
`main` edcd2bb.

## 1. What the Codex tab actually shows today

- `main.ts:163` always wires a Library into `NativeScopingEngine`, so **the live path is the
  collection-grouped path** (`src/panel/collectionSections.ts`, spec 008 T7.1d3 / P6).
  `claimLinks` pulls character relation fields, owns, inhabited-in, lore, scene
  pov/characters/location, location inhabitants/children, object owner and lore related/backlinks
  out of the per-kind sections and redraws them as one section per Workbench-on built-in
  collection (**Characters / Locations / Objects / Lore**): one row per note, relation keys joined
  on the right, count, omitted when empty.
- The per-kind "Relationships / Owns / Related / Inhabitants / Owner / Locations" sections only
  show **unclaimed** links (unresolved, or outside every collection/scope), "quiet" when empty.
- Sections that are **not** claimed and are drawn per kind: scene **Plotlines**, scene **Reading
  order**, character **Appears in**, location **Scenes here**, location **Within**, object
  **Appears in**, lore **Referenced by**, plotline/book **Scenes** (`renderers/shared.ts:297-321`).
- `section()` (`src/panel/components.ts:67-111`) has **no ids**; collapse is DOM-only
  (`SidebarView._toggleSection` 1110-1121), lost on re-render.

## 2. Section mapping

Class: **F** = native frame (stays native), **R** = relation section (view candidate),
**R\*** = relation section where DQL loses fidelity. `S` = `#{{sf:tag.scene}}`, `T(x)` = `#{{sf:tag.x}}`.

| Kind | Section | Class | Draft DQL | Loss |
|---|---|---|---|---|
| scene | Subtitle, Facts (+book) | F | — | — |
| scene | Plotlines | R | `LIST WITHOUT ID p FLATTEN this.plotlines AS p WHERE file.path = this.file.path` | count |
| scene | Reading order | F | — | labelled prev/next trail |
| scene | pov / characters / location (unclaimed) | R | `FLATTEN this.<field>` pattern | count, unresolved styling |
| character | Profile, Facts, Fantasy | F | — | — |
| character | Appears in | R | `TABLE WITHOUT ID file.link AS Scene, choice(contains(pov,this.file.link),"pov","char") AS Role FROM S WHERE contains(pov,this.file.link) OR contains(characters,this.file.link) SORT storyDay, file.name` | count |
| character | Relationships / Owns / Related (unclaimed) | R\* | FLATTEN over relation fields; `FROM T(object) WHERE contains(owner,this.file.link)` | chips → table; collapsed-when-empty |
| location | Tile, Facts | F | — | — |
| location | Within | F | — | DQL cannot walk the `world` chain |
| location | Scenes here | R | `… FROM S WHERE contains(location,this.file.link)` | count |
| location | Inhabitants / Locations (unclaimed) | R | `FLATTEN this.inhabitants`; `FROM T(location) WHERE contains(world,this.file.link)` | omit-when-empty |
| object | Tile, Facts | F | — | — |
| object | Appears in | R | `LIST FROM [[]] AND S` | count (matches fuzzy behaviour) |
| object | Owner (unclaimed) | R | `LIST WITHOUT ID this.owner …` | "Unowned." text |
| lore | Facts | F | — | — |
| lore | Related | R\* | FLATTEN `this.related` + `choice()` chain for kind | kind tag, no `type:` fallback |
| lore | Referenced by | R\* | `FROM [[]] AND (S OR T(character) OR …)` | over-reports body links from non-scene notes |
| plotline/book | Facts | F | — | — |
| plotline/book | Scenes | R | `… FROM S WHERE contains(plotlines,this.file.link) SORT storyDay, file.name` (swap `book`) | count; sort changes (better) |
| any | Collection sections (Characters/Locations/Objects/Lore) | R\* | one view per collection per kind with hardcoded keys | Library order, per-collection Workbench switch, collection folder scope, merged keys |
| unknown | flat fallback list | F | — | — |

These are drafts. The shipped forms are in `solution.md` (Implementation Examples) and `catalog/sections/*.md`:
lore *Referenced by* is plain `FROM [[]]` with an `econtains(file.etags, …)` kind column, and character
*Appears in* uses a pov marker column instead of a Role column.

No section relies on a field missing from `schema/*.json`. Schema drift the other way (fields the
native Facts/Fantasy ignore) is out of scope. `plotlines`, lore `related`, `beat`,
`first_appearance` have no `"relation"` key in the schema — bindings must not rely on it.

## 3. Draft views in `test/StoryForge/sf-views/` are not catalog-grade

- `characters-in-scene.md` is **wrong**: `FROM [[this]]` lists notes linking *to* the scene, not
  its characters; substring tag match on `"canon/character"`.
- `appears-in`, `owns`, `scenes-here`, `plotline-scenes`, `book-scenes` hardcode folders
  (`"10 Manuscript"`, `"30 Canon/33 Objects"`) instead of `{{sf:tag.*}}`.
- `inhabitants.md` has no `FROM` (vault-wide scan), hides unresolved links.
- None carry a kind binding; several sort by `order` (spec 008 phase 7 chose `storyDay`).
- `catalog/scenes-with-this-note.md` is the model for token usage.

## 4. Architecture constraints

- **R1 — catalog views exist only as installed vault notes.** `DataviewDqlEngine` reads
  `view.source` from the vault (`readFencedBlock`, `src/import/fencedBlock.ts:44`, `vault.read`);
  `{{sf:…}}` tokens are resolved only at install (`src/artifacts/resolvePlaceholders.ts:109-130`,
  `CatalogService.ts:613-687`). Built-in sections without an install step need an in-memory source
  path from `dist/catalog-index.json` (inlined via `main.ts:40-45`). Auto-installing on load would
  break `test/integration/noWriteOnLoad.test.ts` (spec 010 CON-4).
- **R2 — single-instance engine state.** `DataviewDqlEngine` holds one `component` (:20, :50);
  `SidebarView.currentEngine` is one slot; `_prepareBody` (1704-1708) tears down one engine. N
  sections through the shared engine leak N-1 Components and their Dataview refresh listeners.
  Precedent for per-host instances: `createEngineFor` (`EngineRegistry.ts:84-97`) used by
  `src/anvil/collectionEmbed.ts`. `QueryEngine.render`/`teardown` signatures are frozen (spec 004 CON-3).
- **R3 — link routing.** Dataview emits `a.internal-link`, not `data-sf-link`; `_onBodyActivate`
  (SidebarView 1057) only reacts to `SIDEBAR_MARKERS` (`src/navigation/markerVocabulary.ts:112-118`).
  Without interception, clicks open the note instead of drilling in and ignore `linkClickAction`.
- **R4 — visual parity.** DQL output lacks count badges, chips, relation tags, breadcrumb,
  prev/next slots, unresolved styling and native empty texts ("No results to show" instead).
- **R5 — async in a sync panel.** Fixed placeholder hosts per section so order does not depend on
  completion; per-section generation guard (`_renderGen` 269/1720).
- **R6 — P6 collection sections** overlap; `_sectionsSignature` (1395-1398) would need the section config.
- **R8 — kinds are hardcoded.** `EntityKind` union (`src/scoping/NoteContext.ts:17-37`),
  `KIND_ORDER` (`src/tags/entityTags.ts:28-48`), `RENDERERS`, `KIND_FIELD_MAP`,
  `BUILT_IN_COLLECTIONS`. `src/` cannot read `schema/` at runtime; the patterns are a generated
  module (`generatedUiHints.ts`) or a drift test (`generatedFileClasses.ts`). `character-fantasy`
  is a schema entity, not a kind (classifies as `character`, spec 004 ADR-9).
- **R9 — edit mode.** The Inspector replaces the whole body (1735-1738).
- **R10 — Dataview live refresh.** Each loaded Component re-renders on index changes.

## 5. Consent and security

- `ConsentGate.evaluate` (`src/consent/ConsentGate.ts:122-217`): **DQL is always consented** when
  enabled and the engine is wired (4c, :159-161; user decision 2026-11-17). Only DataviewJS and
  legacy bases records reach not-consented/drift. DVJS and Bases are blocked on mobile (:130-135).
- All S11–S17 states are whole-panel; none has a per-section form.
- Native relation sections are read-only; writes exist only in the Inspector (undo journal).
- **Recommendation: sections are DQL-only** — no per-section consent modals, no arbitrary code per
  note switch × N, mobile-safe, no write affordances (memory rule "clicks must not mutate").
  Validate at build/import and refuse `dataviewjs`/`bases` for section placement.

## 6. Performance and lifecycle

- Per section per render: `getDataviewApi` (uncached), `vault.read` of the source, query parse +
  execute, new Component. Suggest caching the query body (mtime-keyed) or using the bundled source.
- `metadataCache "changed"` on the subject is **not debounced** (SidebarView 416-420) → every
  keystroke-driven cache update would re-run all N queries; `active-leaf-change` is debounced 200 ms.
- Every re-render rebuilds the body (`sf-engine-host`, :1572) → flicker unless sections are keyed.
- Startup: registry filled at `onLayoutReady` and on `dataview:api-ready` (`main.ts:162, 415-433`),
  but the Workbench does not re-render then; `dataview:index-ready` is not handled → empty results.
- Empty detection: `dvApi.execute` returns DOM only; a count or hide-when-empty needs `dvApi.query`
  or counting rendered rows.

## 7. Semantic differences DQL vs native

- `FROM #tag` matches child tags (native: exact); DQL never sees notes classified only via `type:`.
- `[[]]` includes body links from any note; native counts text links from scenes only. Object *Appears in*
  keeps parity with `FROM [[]] AND #scene`; lore *Referenced by* keeps the difference (recorded deviation).
- `contains(list, x)` substring-matches list items, so a tag test must be `econtains(file.etags, "#tag")`
  (`file.tags` also holds parent tags).
- Native backlinks are not folder-scoped; DQL has no folder-scope token (`{{sf:folderScope}}` is
  Bases-only, spec 015).
- Native sort is link/vault/basename order; DQL views sort by `storyDay` — better, but a change.

## 8. Requirements context

- storyline-analysis §5/§7: Characters-in-scene, Locations-in-scene, Scene-details are ②
  (declarative); Inspector layout (sections/pills/portrait) is the template → supports native frame.
- view-roadmap V1/V2 want richer content (facts per linked character, world chain) than parity.
- spec 004 F7 (requirements.md 328-344) already asked for these `sf-view` notes with native fallback.
- gap-analysis G2: declarative views are an *additional* route, native stays; G20: user
  categories arrive via user views.

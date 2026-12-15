# Research — 017 relation editing (#18, G13)

Synthesis of two research passes (codebase seams; documented intent and reference) on 2026-12-15.

## 1. Where relations can be edited today

| Surface | Relations / lists | Mechanism |
|---|---|---|
| Anvil editor pane (spec 008, #21) | **Editable** chips | `src/editor/fieldControls.ts` `buildControl` (l.161-194): `MultiFile` → `chipControl({link:true})`, `File` → `singleLinkControl` (`max:1`, scalar), `Multi` → free chips. "+ link" reveals a plain `<input>`; Enter wraps the text with `toWikilink` (l.607) — no completion, no resolution, no kind check (deliberate in 008: "a value a human could have typed", CON-3). Each add/remove commits immediately via `FieldCommitter` (`fieldCommit.ts:187-224`), no undo group → one undo step each; failure restores the snapshot. |
| Workbench Inspector (edit mode ✎) | **Read-only** | `src/inspector/editableFields.ts:36-46` `isScalarEditable` = text/number/boolean/select; `InspectorController._renderReadOnlyField` (l.497-515) → `_renderRelationChip` / `_renderListChips`. Draft + Save state machine per field (`clean/dirty/saving/saved/error`, l.57-84); failure keeps the draft. 005 F8: lists/relations "shown read-only … clearly not editable". |
| Plotgrid, panel renderers | read-only by rule | G9: a bare click must not mutate. |

The 017 README's original "cannot be edited from any surface" was wrong; corrected.

## 2. Write and undo seams (reusable as-is)

- `src/inspector/frontmatterWriter.ts`: `commit(app, file, key, value, field, {group?})` → `commitMany` (l.214-263). `validateField` (l.138-151) already accepts string or array for `list`/`relation`; member shape is not checked. One `processFrontMatter` per call.
- Undo (spec 009): a write without a group = one step; `openGroup()`/`group(fn)` merge per file+key (`undoJournal.ts:495-582`). Labels already render lists (`stepLabel.ts` `listText`). `MAX_VALUE_CHARS = 16_384`. Undo probes: Anvil `AnvilView.ts:1326`, Workbench `SidebarView.ts:528`; a Workbench draft blocks undo (009 F8/U8).
- Removing the last chip of a `File` writes `null` (key kept, empty).

## 3. Field definitions and target kind

- Runtime chain: FileClass (`fileClassReader.ts` `parseField` l.168-181 keeps `id/name/type/values` only) → `buildFieldModel` (`src/editor/fieldModel.ts:137`) → `inspectorFieldsFromModel.ts`.
- **No target kind reaches `src/` at runtime.** `schema/*.json` declares it (`"relation": "character"`); `scripts/schema-artifacts.mjs:64-69,111-119` turns it into FileClass `File`/`MultiFile` with `options.dvQueryString`, which the reader ignores and `docs/optional-plugins.md` promises the editor does not use.
- Generated precedent: `src/editor/generatedUiHints.ts`, `src/schema/generatedKinds.ts` (ADR-32: hints live in our schema, compiled into `src/`, never in the fc file).

Relation fields by kind (schema):

| Kind | Field | Cardinality | Target |
|---|---|---|---|
| scene | `book` | one | book |
| scene | `pov` | one | character |
| scene | `location` | one | location |
| scene | `characters` | many | character |
| scene | `prev`, `next` | many | scene |
| scene | `plotlines` | many | **none declared** (`list` → `Multi`; prose says "`[[plotline]]` links") |
| character | `significant_other`, `family`, `friends`, `allies`, `enemies` | many | character |
| location | `world` | one | location |
| location | `inhabitants` | many | character |
| object | `owner` | one | character |
| lore | `related` | many | character, location, object, lore (explicit `query`, no `relation` key) |
| book, plotline | — | — | — |

Inverse/computed relations (character *Appears in*, *Owns*; location *Scenes here*, children; lore *Referenced by*; plotline/book *Scenes*) are reverse queries, not fields. Editing them would write other notes → out of scope, stay read-only.

## 4. Kind, scope, completion building blocks

- Kind: `classifyEntityKind` (`src/scoping/NoteContext.ts:68-77`), via `ScopingService.classify(file)`; configurable tags (spec 011, `EntityTagRegistry`). Single source of truth (`docs/ai/memory/domain.md`).
- Scope: `inFolderScope` / `globalFolderScope` (`src/scoping/folderScope.ts`, spec 015). Precedent: `workspaceScope.ts:79` (kind + scope filter).
- Index: `src/codex/noteIndex.ts` `createNoteIndex` (lazy, metadataCache-driven).
- Suggesters: `src/settings/suggesters.ts` (`AbstractInputSuggest` subclasses; `TagSuggest`: Enter only takes an arrow-picked suggestion — spec 011 E1c). `mediaPicker.ts` `FuzzySuggestModal` (stores full path for Meta Bind). No `EditorSuggest`.

## 5. Link storage and parsing

- Seed vault stores quoted basenames: `pov: "[[Mara Stoneway]]"`, lists of `"[[…]]"`; empty single `""`, empty list `[]`. No aliases in the seed data.
- Helpers: `src/panel/assetResolver.ts` `WIKILINK_RE`, `stripLinkSuffix`, `wikilinkTarget`; local `linkLabel`/`toWikilink`/`asList` in `fieldControls.ts`; `WIKILINK` in `fieldModel.ts:251`.
- **Defects:** `linkLabel` shows `[[X|alias]]` as `X|alias`; the Inspector's `/^\[\[(.+?)\]\]$/` passes `X|alias` to `getFirstLinkpathDest` and fails to resolve.

## 6. Mobile

`isDesktopOnly: false`. No mobile branch in `src/editor/*` or `src/inspector/*`; chip remove/add cues are hover-only (`.sf-ed-chip-x:hover`). 008 CON-9 and live row M1 ("the editor opens and commits") apply.

## 7. Constraints carried from earlier work

- Frontmatter only, via `processFrontMatter`; plain Properties a human could have typed (CLAUDE.md invariants; 008 F5).
- Add-ons never required (gap-analysis §1.4, ADR-0002, `optional-plugins.md`): chips are ours.
- A bare click must not mutate (G9; memory `clicks-must-not-mutate`): edit mode counts as a deliberate affordance.
- Mockups are a gate (G23): HTML states in `mockups.html`, sign-off before code. Newest model: `016-catalog-sections/mockups.html` (tokens, P-list, state inventory, per-spec letter prefix). Prefixes in use: S, M, L, U, R, E, N, D, W, F, C, P.
- Storyline fidelity (G21): the repo has no description of Storyline's concrete relation-editing widget; `storyline-analysis.md` §6 adopts the Inspector layout and `cleanWikilink()` alias handling, drops its edit ownership.

## 8. Stale documents found (fix alongside)

- `docs/gap-analysis.md:446-449` — G14 still marked open (closed by #19 / spec 010).
- `docs/views-and-integration.md:55-56, 85` — editing delegated to metadata-menu/meta-bind (contradicts §1.4); `:62-64` vault artifacts "only in test/StoryForge" (resolved by 010).
- Issue #18 — cites deleted `inspectorFields.ts`; "decide together with #19" is settled.

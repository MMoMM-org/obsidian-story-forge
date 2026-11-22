# Specification: 011-configurable-entity-tags

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-11-21 |
| **Current Phase** | PLAN |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-11-22 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | 6 Must, 1 Should, 37 ACs; approved 2026-11-21 |
| solution.md | completed | ADR-55–66 confirmed; validation checklist passed |
| plan/ | completed | 9 phases, 40 tasks; Phase 1 = mockup sign-off gate for Phase 8 |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-11-21 | Spec created for issue #43 | Changing a built-in collection's tag changed the Codex but not what the Workbench and Anvil classify as that entity |
| 2026-11-21 | Variant 2: one tag per entity type drives everything | User decision: tags must never diverge between Codex, Workbench/Anvil and generated artifacts. Rejected: Library tag as a Codex-only filter (keeps the divergence), locking the built-in tags (removes the need for user tag vocabularies) |
| 2026-11-21 | No migration of existing notes | Only the development test vault exists; no user vault carries the old tags |
| 2026-11-21 | Research: Standard mode, three perspectives (technical, integration, UX) | Findings: three membership mechanisms today (`TAG_KIND_MAP`, Library tag in `resolveCollection`, Workbench sections); tags reach artifacts as FileClass `tagNames`, relation `dv.pages("#…")` queries (separate `RELATION_TAG` map) and template `tags`; `lore.related` queries the `#canon` family; artifact params are folders only and never trigger an update (ADR-0003 row 2 deferred); catalog installs verbatim; user docs state the old Codex-only behaviour |
| 2026-11-21 | Tags are set in a new "Entity tags" group (Scope tab); the built-in collections' Library Tag field edits the same value | One fact, one place; "Change tag" in the Codex keeps working |
| 2026-11-21 | A tag change offers unedited story files as updates (build ADR-0003's params-changed row) | FileClass `tagNames` must follow the tag or the editor loses its fields; edited files are never overwritten |
| 2026-11-21 | Catalog sources get tag placeholders resolved at install; a tag change offers installed, unedited catalog collections as updates | Same rule as story files |
| 2026-11-21 | A tag change opens a dialog: rename the tag across the vault (primary) or only change the setting | User request, modelled on Tag Wrangler (pjeby/tag-wrangler); covers both "rename my tag" and "point at the tag I already use" (merge is announced) |
| 2026-11-21 | Rename covers frontmatter `tags`, inline `#tags` in note text, and nested child tags | Inline tags are documented as valid; first time Story Forge edits note text, limited to the tag token and never inside code |
| 2026-11-21 | The rename is undoable as one group through Story Forge's undo | The undo journal must learn text edits, not only frontmatter fields |
| 2026-11-21 | SDD research: undo journal, artifact/catalog params, tag grammar + Tag Wrangler | Journal is frontmatter-only with overwrite policy, 10 s group timeout, 16 KB/1 MiB caps; executePlan reuses record params; catalog okayed checksum doubles as version; Tag Wrangler edits cached offsets back to front, no undo, ignores Bases filters |
| 2026-11-21 | Undo stores tag-token edits + hashes; frontmatter via processFrontMatter; rename undo skips changed notes; no tag placeholders in DataviewJS catalog sources | User decisions on the four open design alternatives |
| 2026-11-21 | PRD approved | Includes self-set rules: case-insensitive matching (written as typed), setting saved first on confirm, tag changes serialised |
| 2026-11-21 | ADR-55–66 confirmed; ADR-56 without migration | User: only the test vault exists, so fix it there once instead of shipping migration code. Its only override (`character: canon/character`) equalled the default and was removed from its `data.json` |
| 2026-11-21 | Decomposition tier: Incremental | Classifier recommended Incremental (6 Must features, 37 ACs, ~10 new components). Accepted. |
| 2026-11-21 | Model tier: hard | Classifier recommended hard (adr_count=12; high_risks=1; no new pattern). Accepted. |
| 2026-11-21 | Plan: 9 phases (mockups → foundation → classification, story files, catalog, undo v2, rename engine → flow + UI → docs/E2E) | Phases 3, 4, 6, 7 independent after Phase 2; Phase 5 needs T4.1; mockups gate Phase 8 only |
| 2026-11-22 | Mockups E1–E6 signed off | D1 changed: fields always show the tag in use, with a reset icon on overridden rows (not the default as placeholder). D5 changed: completion notice has no timeout, the writer closes it. D2 ("Rename them…" link, small added scope), D3, D4, D6, D7 (group first in Scope, SDD updated), D8 (no dialog when nothing follows) accepted as drawn |
| 2026-11-22 | Phase 2 done (T2.1–T2.4) | entityTags, validateEntityTag, settings `entityTags` + EntityTagRegistry; suite 4490/4490, lint 0 errors, three typechecks clean. All tasks on the opus rung, no escalations |
| 2026-11-22 | Interim: Library Tag field read-only until T8.5 | Removing `BuiltInCollectionOverride.tag` (ADR-56) leaves the field nothing to write; read-only shows the default instead of a silent no-op. T8.5 rewires it to the entity tag |
| 2026-11-22 | Two refusal strings not in mockup E1c | "<tag> is a child of the <Kind> tag. Choose a tag that is not a parent or child of another type's tag." and "A tag cannot contain an empty level (//)." Same family as the signed-off strings; to confirm when T8.4 renders them |
| 2026-11-22 | Clearing a field validates the default too | Code review found a cleared field could restore a default another kind already uses; the default now passes the same overlap check and is refused with the usual reason |
| 2026-11-22 | T3.4: one signal path for live re-render (deviates from plan wording) | Plan said "subscribe views to registry.onChange". Built instead: `wireLibrary` subscribes once, rebuilds the library snapshot (built-ins re-derive), then fires `library.onChange`; Workbench and Anvil detect the tag change and re-render once. Subscribing views too would double-fire and draw with stale built-in tags. Card views in user `.base` files pick up new tags on Obsidian's next data update (not in F2-AC5 scope) |
| 2026-11-22 | Phase 3 done (T3.1–T3.6) | Classification, scoping, cards, collections and built-ins follow the registry live; no default tag literal left outside `src/tags/entityTags.ts` (scan test). Suite 4564/4564, lint 0 errors, typechecks and build clean. Open: Sidebar/Anvil/registerCodexView still default a missing getter to the shipped tags (wired in main.ts, covered by main.test.ts) |
| 2026-11-22 | T4.1: default-tag output not fully byte-identical | Exception to the plan's "git diff empty": `fc-lore.md` (lore.related becomes the four-tag disjunction, ADR-58), `Schema/lore.md` (its description) and the seven raw `Schema/*.json` copies (must equal `schema/*.json`, which now carry placeholders). Every other FileClass, template and schema note is byte-identical |
| 2026-11-22 | T4.4: Story files strings not in any mockup, to confirm at T9.3 | No signed-off mockup covers the Set up story files dialog or the Library hint for retags. Built in the existing Story files style, aligned with E3d/E5 wording: retag reason line "The character tag changed to #cast." (several: "The character and location tags changed to #cast and #places."); edited file kept by a tag change: existing `editedRefusal` + " It keeps #canon/character." (row, result notice, skip reason); Library hint when every update is a retag: "Your entity tags changed, and these files still use the old tags."; Scope status line stays "N updates available."; chip "tag update". |
| 2026-11-22 | T4.4: updates-hint dismissal id fingerprints the pending tag changes, not the current tags | Spec review FAIL on the first build: an id from the current tags alone reused the dismissed spec-010 id after defaults → custom → defaults, hiding a pending retag. Now: no retag pending → spec-010 id `story-files-updates-<version>` (old dismissals hold); retags pending → id + FNV-1a of current tags and the sorted distinct kind/from/to of pending retags (fix 7dbd9e8). Side effect accepted: a dismissal made while only plain updates were pending does not hide a hint once retags are pending. |
| 2026-11-22 | T4.3 extra: `skip-exists` compares against the resolved shipped copy | A file Story Forge has no record for is compared with the shipped source resolved with current folders and tags; otherwise a placeholder-bearing source never reads as "same content". Affects only the reason line; the file is never claimed. Found by the Phase 4 drift check. |
| 2026-11-22 | Phase 4 done (T4.1–T4.5) | Shipped story files carry `{{sf:tag.<kind>}}`, records store their tags, `retag` is planned and executed, status line, Library hint and dialog count and explain it. Gate: 4643/4643 tests, schema:check 0/0, schema:gen leaves no diff, build OK, typechecks clean, lint 0 errors. Drift check: no blocking drift; open note: the Set up story files dialog snapshots tags at open (executePlan header says "at confirm"). |
| 2026-11-22 | T5.2: CatalogService takes an optional tags getter (open item) | Same pattern as the Phase 3 open item (Sidebar, Anvil, registerCodexView): an absent getter falls back to the shipped tags. main.ts is the only construction site and passes `entityTags.current()`; make it required in a later cleanup. Also: `okayed` for catalog installs is now the checksum of the resolved file/query block, because ConsentGate compares against what is on disk; `catalogChecksum` carries the unresolved catalog version (ADR-60). |
| 2026-11-22 | T5.3: what catalog retag excludes | `planRetag` lists only installs whose catalog version is unchanged (`catalogChecksum` = index checksum; a moved-on version is an Update). Never retagged: legacy records without `catalogChecksum` (no version anchor, no recorded tags; they already show Update, which writes current tags), DataviewJS installs (would change consented code; ADR-62), and files that are gone (not recreated). An unreadable file plans as `skip-edited`. A write or record-save failure restores the file, so the item stays a pending retag (Error Handling). `ManagedEntry` is local to CatalogService until T6.1. |
| 2026-11-22 | Phase 5 drift notes accepted | (1) `retag` re-checks each item just before writing (target, bundled source, resolution, file checksum; a concurrent edit is restored and reported) — stricter than Error Handling requires, kept. (2) The new `resolve failed` install refusal has no wording of its own (shows "Not installed." plus the raw reason); only reachable with an empty tag or a malformed placeholder, which the registry and build-catalog prevent — accepted, revisit if a user can reach it. |
| 2026-11-22 | Phase 5 done (T5.1–T5.4) | Catalog sources carry `{{sf:tag.<kind>}}`; build-catalog refuses unknown/folder placeholders and tag placeholders in DataviewJS (ADR-62, mutation-checked); schema:check bans default tag literals in catalog/; installs verify unresolved, write resolved, record `catalogChecksum`, `installedParams.tags`, resolved `installedSourceChecksum` (ADR-60); `planRetag`/`retag` with a managed-entry sink (wired in Phase 8). Gate: 4711/4711 tests, schema:check 0/0, build OK, typechecks clean, lint 0 errors. Drift check: ADR-60 and ADR-62 fully implemented, no blocking drift. |
| 2026-11-22 | T6.1: journal v2 decisions | (1) Step label field `kind_` is named `entityKind` (`kind` is already `"retag"`; `kind_` is an awkward persisted key); SDD data model updated. (2) A `managed.text` side over the 16 KB value cap sets `persist: false` (step kept for the session, never written), the spec 009 rule for field values; it also counts toward the 1 MiB file cap. (3) Interim until T6.2: undo/redo apply `field` entries only; other kinds stay on the stack. (4) For Phase 8: `undo()` does not wait for an open explicit step, so an undo pressed during a rename acts on the step below; `TagChangeService` should block undo while a step is open. |
| 2026-11-22 | `tokens.beforeHash` is the intermediate text's hash (SDD precision) | Complex Logic asserted `sha256(C) = beforeHash` right after the token edits are reversed, but undo reverses `tokens` before `field`, so the note still has the new frontmatter there; hashing the pre-rename note would make every undo fail. `beforeHash` = hash of the final text with token edits reversed (new frontmatter kept); redo starts from that text after its `field` entry. SDD Complex Logic amended; T6.2 verifies it, T7.4 must capture it. |

## Context

Today an entity type's tag lives in three places: `schema/<type>.json` `tag` (drives the generated FileClasses, templates and schema notes), `TAG_KIND_MAP` in `src/scoping/NoteContext.ts` (classification for Workbench, Anvil and scene views; frontmatter `type` is the fallback), and the built-in Codex collections' editable Library tag (`src/codex/builtinCollections.ts`). Only the last is configurable, and only four of the seven types (character, location, object, lore) have a built-in collection. `character-fantasy` extends `character` and has no tag of its own. Generated artifacts already resolve `{{sf:…}}` folder placeholders at write time (spec 010, ADR-38); catalog collections such as `catalog/characters-by-role.base` hardcode tags.

---
*This file is managed by the xdd-meta skill.*

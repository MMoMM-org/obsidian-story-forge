# Specification: 015-folder-scope

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-09 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-10 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-09 |
| solution.md | completed | Approved 2026-12-09 (ADR-1..4) |
| plan/ | completed | Incremental tier, 4 phases, 13 tasks |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-09 | Spec created for the remaining scope of #14 (gap G4) | Excluded folders already shipped (0.3.0); open: include list, and shipped `.base` files hardcode `not file.inFolder("00 Meta")` |
| 2026-12-09 | Amend CON-7: optional **Included folders** list, empty by default (= whole vault, today's behaviour) | Tags still select; folders only narrow (included minus excluded). No folder layout is required, so CON-7's intent holds; only its "folders may only exclude" wording changes |
| 2026-12-09 | Curated `.base` files follow scope via a placeholder resolved at install, stored in `installedParams`, re-resolved on scope change (unchanged files rewritten, edited ones skipped and reported) | Reuses the existing tag re-resolve path (`CatalogService` `_retagTarget`); revives the ADR-0003 params idea that spec 008 T7.3 deferred |
| 2026-12-09 | Included folders is global only — no per-collection include list | YAGNI; per-collection Excluded folders keeps its override semantics |
| 2026-12-09 | ADR-1 one FolderScope module replaces both folder matchers | Drift risk doubles with an include list |
| 2026-12-09 | ADR-2 whole-line `- {{sf:folderScope}}` placeholder, expanded to or:/not: items | Empty scope removes the clause; YAML-safe for any folder name |
| 2026-12-09 | ADR-3 rewrite curated Bases on field commit, one undoable `rescope` step, Notice, no dialog | Live save per keystroke must not write files; same safety as tag flow |
| 2026-12-09 | ADR-4 no migration for pre-015 installs; Browse repo offers Update | Installs only possible via Browse repo since 0.2.x, plugin not yet in the community directory |
| 2026-12-09 | Mockups signed off (F1–F3, L1–L4, N1–N5, S1) incl. the three recommendations | Included before Excluded; new description text; "Selection is by tag; folders narrow it." |
| 2026-12-09 | Decomposition tier: Incremental | Classifier recommended Incremental (3 must-have features, 2 new components: folderScope.ts, applyFolderScopeChange.ts; 22 ACs; no parallel markers). Accepted. |
| 2026-12-09 | Model tier: hard | Classifier recommended hard (adr_count=4 ≥ 3; high_risks=2; novel_pattern=false). Accepted. |
| 2026-12-09 | Rename global helper `folderScopeOf(settings)` → `globalFolderScope`, guard `isExcludedFolders` → `isFolderList` (T2.1) | Phase-1 drift check: name clashed with `CollectionStore.folderScopeOf(id)`; guard now validates both lists |
| 2026-12-09 | `CollectionStore.folderScopeOf(id)` is async (T2.2) | Every store read is async (LibraryPort); same semantics as the SDD |
| 2026-12-09 | T2.2 spec review FAIL overruled → PASS | Reviewer read "segment case kept" as folder-name letter case; it means the path-segment boundary (`Novels/Ash` vs `Novels/Ashfall`), which is tested. Case-insensitive matching is a PRD Won't. The stale-ref header it named belongs to spec 008, not the two headers in the brief |
| 2026-12-09 | Phase 2 drift WARN acknowledged: `codexTab.activeFolderScope` kept beside `collectionFolderScope` | It takes a plain `CodexCollection` (optional own list, no Included field), not a Library row; same result today (T2.2 code review) |
| 2026-12-09 | Catalog resolve order: tags first, then `{{sf:folderScope}}` (T3.1) | A folder named like `{{sf:tag.scene}}` must not be substituted; output otherwise identical. Build validates `.base` YAML with the placeholder rendered; checksum stays over the unresolved source |
| 2026-12-09 | Internal names `CatalogRetagItem`, `RETAG_SKIP`, action `"retag"` kept (T3.2) | UI matches the action value; renaming churns the tag modal and notices for no behaviour change |
| 2026-12-09 | A tag change also re-resolves catalog installs pending only from folder drift (T3.2 review) | Harmless: every write is checksum-gated and re-validated at apply; documented in `planTagChange` |
| 2026-12-09 | Mockup N5 revised before coding: undo notice uses the spec 011 E6 builder verbatim ("the setting and 1 collection restored"); new lines "The story folders were changed again since, so they stay as they are." and "… changed since the folder change: …" | The signed-off mockup claimed E6 layout but spelled a different sentence; user chose E6 consistency (2026-12-09) |
| 2026-12-09 | Blocked/busy undo notices name the step type: rescope → "…undo the folder change…" / "A folder change is still running."; tag-change text unchanged (done in T3.4) | Existing notices were tag-change-only; user chose per-type wording |
| 2026-12-09 | Folder-change edge cases signed off as mockups N6–N8 (T3.4): only skips ⇒ no step, Kept lines without Undo; a failed file next to a rewritten one ⇒ step and Undo kept, N4 heading; planning failure ⇒ "The collection files could not be checked. Commit the field again to retry." | `reresolve` reports per-file failures instead of throwing; discarding would make rewritten files un-undoable |
| 2026-12-09 | Catalog installs resolve with the global FolderScope (`deps.folders`), not `CollectionStore.folderScopeOf(id)` (T3.1/T3.2, phase-3 drift) | Curated collections have no own Excluded list, so both are equal; revisit if a per-curated Excluded override is ever added |
| 2026-12-09 | Moved/deleted curated Base gets its own notice line (mockup N9): "X.base: the file was moved or deleted." without the retry hint; done in T4.1 | Retrying cannot help; matches tag-change notice wording |
| 2026-12-09 | Retry after a failed folder change: Enter in either folder field commits even when the value is unchanged, and closing the settings retries a failed commit (T4.1) | DOM `change` does not fire for an unchanged value, so "Commit the field again to retry" would do nothing; owner chose Enter + on close |
| 2026-12-09 | Curated Base Folders line for "recorded folders differ from Scope, file unedited": "Recorded at install: inside …, outside …" (mockup L5, T4.2) | Signed off by owner; SDD allows showing the recorded folders when they differ |
| 2026-12-09 | Fix the stale "Settings › Scope › Excluded folders" text in the Set up story files dialog → "Settings › Story Forge › Vault folders" (T4.3) | Scope tab removed in spec 013; owner approved |
| 2026-12-09 | Library panel sentence split: repo Bases say "Story Forge updates it when your tags or folders change, until you edit it."; imported Bases keep "reads it and never changes it." (T4.3 follow-up) | The old sentence was false for repo Bases since spec 011 retag; owner approved |
| 2026-12-09 | Research mode: Standard (3 parallel agents: scope code, `.base` shipping, settings UX) | Small scope |
| 2026-12-10 | T4.4 manual check in the reference vault passed (owner) | Found and fixed: after an Undo with the settings open, the folder fields kept the old text (ab649d5). A Base Bases had re-saved lost the quotes, so Bases reads the quoted filter items |
| 2026-12-10 | Implementation complete | Branch feat/14-folder-scope, PR closes #14; 4 phases, 13 tasks, 5750 tests green |

## Context

Issue #14 remaining scope:

1. An **include-folders** list in Settings › Scope. Today scope is the whole vault minus Excluded folders. It must be honoured by the Workbench, the Anvil and the Codex collections.
2. Shipped curated `.base` files (e.g. `catalog/characters-by-role.base`) must follow the Included/Excluded folders settings instead of hardcoding `not file.inFolder("00 Meta")`.

Already on main: Excluded folders (default `00 Meta`), per-collection lists, configurable FileClasses/Templates/Schema folders, configurable entity tags (spec 011), declarative settings (spec 013).

---
*This file is managed by the xdd-meta skill.*

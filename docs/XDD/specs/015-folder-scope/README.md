# Specification: 015-folder-scope

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-09 |
| **Current Phase** | SDD |
| **Decomposition tier** | {{DECOMPOSITION_TIER}} |
| **Model tier** | {{MODEL_TIER}} |
| **Last Updated** | 2026-12-09 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-09 |
| solution.md | completed | Approved 2026-12-09 (ADR-1..4) |
| plan/ | pending | |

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
| 2026-12-09 | Research mode: Standard (3 parallel agents: scope code, `.base` shipping, settings UX) | Small scope |

## Context

Issue #14 remaining scope:

1. An **include-folders** list in Settings › Scope. Today scope is the whole vault minus Excluded folders. It must be honoured by the Workbench, the Anvil and the Codex collections.
2. Shipped curated `.base` files (e.g. `catalog/characters-by-role.base`) must follow the Included/Excluded folders settings instead of hardcoding `not file.inFolder("00 Meta")`.

Already on main: Excluded folders (default `00 Meta`), per-collection lists, configurable FileClasses/Templates/Schema folders, configurable entity tags (spec 011), declarative settings (spec 013).

---
*This file is managed by the xdd-meta skill.*

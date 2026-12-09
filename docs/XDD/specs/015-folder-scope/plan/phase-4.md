---
title: "Phase 4: Settings UI, Library copy, docs and validation"
status: in_progress
version: "1.0"
phase: 4
---

# Phase 4: Settings UI, Library copy, docs and validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `docs/XDD/specs/015-folder-scope/mockups.html` — F1–F3, L1–L4, S1 (signed off 2026-12-09)
- `[ref: SDD/User Interface & UX; lines: 573-598]`
- `[ref: SDD/Implementation Gotchas; lines: 692-701]`
- `[ref: SDD/Risks and Technical Debt/Known Technical Issues; lines: 681-685]`

**Key Decisions**:
- ADR-3: `onChange` saves live; the rescope fires on the input's DOM `change` and on `SettingsTab.hide()`; `scopeAtFocus` is taken on `focus`.
- Mockup sign-off: Included before Excluded; the signed-off descriptions; "Selection is by tag; folders narrow it."

**Dependencies**:
- Phases 1–3 complete.

---

## Tasks

Exposes Included folders in settings, makes the Library tell the truth about folders, and documents the change.

- [x] **T4.1 Included folders row and commit trigger** `[activity: frontend-ui]`

  1. Prime: `SettingsTab.ts:108-116, 300-345, 400-425`; `suggesters.ts:113`; mockups F1–F3 `[ref: SDD/User Interface & UX]`
  2. Test: `test/settings/*` — Vault folders group order is FileClasses · Included · Excluded; Included row name/description/placeholder exactly as F1; typing calls `setScope({included})` per input; DOM `change` with a changed value calls `applyFolderScopeChange(scopeAtFocus, now)` once; unchanged value ⇒ no call; `hide()` with a pending edit flushes once; after a failed or partial re-resolve (N4/N7/N8) the baseline `from` stays at the last scope the installs were resolved for, so committing again retries instead of being a no-op (T3.4 review); Excluded folders gets the same commit trigger and its new description sentence; Library entry aliases include "Included folders"; folder suggester attached in list mode.
  3. Implement: `INCLUDED_FOLDERS` copy constant; `renderIncludedFolders`; shared commit wiring for both rows; flush in `hide()`.
  4. Validate: tests pass; mutation-check (fire on `input` instead of `change` → test fails); lint; typecheck.
  5. Success: setting visible, live, committed as one step `[ref: PRD/F1 AC 1,3]`, `[ref: PRD/F3 AC 3]`, mockups F1–F3

- [x] **T4.2 Library folder lines** `[activity: frontend-ui]`

  1. Prime: `libraryPanels.ts:100-215`; `collectionStore.ts:120-135`; mockups L1–L4
  2. Test: `test/settings/libraryTab.test.ts` (or the panel test file) — built-in count line "N notes match: tagged X, inside A, outside B." (each part omitted when its list is empty); panel sentence "Selection is by tag; folders narrow it. …"; curated row: Folders line "Same as Scope: inside …, outside …" when recorded folders equal the scope (L2), "As written in the file. Update it from Browse repo… to follow Scope." without recorded folders (L3), "Edited since install: kept as you left it. Scope changes no longer reach this file." when the file's checksum differs (L4); `sameAsScope` for a curated row is true only in the L2 case.
  3. Implement: per mockups; `recordRow` derives `sameAsScope` from `installedParams.folders`.
  4. Validate: tests pass; mutation-check; lint; typecheck.
  5. Success: Library states the real folders `[ref: PRD/F3 AC 7]`, mockups L1–L4

- [x] **T4.3 Documentation** `[activity: documentation]` `[parallel: true]`

  1. Prime: `docs/configuration.md:40-121`, `docs/getting-started.md:237`, `docs/troubleshooting.md:137`, `docs/glossary.md:112`, `docs/library.md:59-64`, `docs/anvil.md:29`, `docs/gap-analysis.md` (G4), `schema/README.md` or catalog docs for placeholders; spec 008 `solution.md:67-68` (CON-7)
  2. Test: n/a (docs) — check every "Settings → Story Forge → Scope" reference is gone (`rg -n "→ Scope|› Scope" docs README.md`).
  3. Implement: "How included and excluded folders work" section; fix stale Scope-tab paths (including the user-visible "Change them in Settings › Scope › Excluded folders." in src/artifacts/StoryFilesModal.ts → "Change them in Settings › Story Forge › Vault folders.", owner-approved); glossary "scope"; mark G4 closed with a pointer to spec 015; CON-7 amendment note in spec 008 solution.md; document `{{sf:folderScope}}`; README mention if settings are listed there.
  4. Validate: links resolve; English only.
  5. Success: docs match shipped behaviour `[ref: PRD/Risks — docs point to removed Scope tab]`

- [ ] **T4.4 Final validation** `[activity: validate]`

  - `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` all green.
  - Reference vault (`test/StoryForge`, deployed by build): set Included folders to one story subfolder; Navigator, Anvil views and Codex show only notes inside it; install `characters-by-role` via Browse repo and confirm its filter; change Excluded folders, commit, see N1; edit the Base, change again, see N2; Undo restores files and setting (N5). Clear Included folders → everything as before.
  - Every PRD acceptance criterion ticked against a test or the manual check above.
  - Spec README: phase checklist ticked; Finalize via xdd-meta after merge; issue #14 referenced in the PR.

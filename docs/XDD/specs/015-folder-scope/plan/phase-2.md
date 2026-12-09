---
title: "Phase 2: Every scoped view honours FolderScope"
status: in_progress
version: "1.0"
phase: 2
---

# Phase 2: Every scoped view honours FolderScope

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Building Block View/Components; lines: 267-300]`
- `[ref: SDD/Directory Map; lines: 301-330]`
- `[ref: SDD/Integration Points; lines: 405-421]`
- `[ref: SDD/Acceptance Criteria F2, F5; lines: 648-678]`

**Key Decisions**:
- ADR-1: every consumer decides membership via `inFolderScope`; `isExcluded` and `isUnderExcludedFolder` are deleted.
- A built-in's own Excluded folders replace the global exclusions (unchanged); Included folders are global only.

**Dependencies**:
- Phase 1 complete.

---

## Tasks

Makes the Navigator, the Anvil, the Codex collections, the Library count and the story files warning use one `FolderScope`.

- [ ] **T2.1 Navigator and Anvil scope** `[activity: frontend-ui]`

  1. Prime: `resolveWorkspaceScope`, `resolvePlotlineScope` (`workspaceScope.ts:77-140`); getters in `main.ts:201,230`; `SidebarView.ts:1590`; `AnvilView.ts:1042,1094` `[ref: SDD/Directory Map; lines: 301-330]`
  2. Test: `test/scoping/workspaceScope.test.ts` — existing cases unchanged with `{included: [], excluded}`; new: included folder limits whole-vault scenes; book scope drops a backlinked scene outside included; plotline scope likewise; Plotgrid columns exclude plotlines outside included. `test/anvil/AnvilView.excludedFolders.test.ts` and `test/views/SidebarView.excludedFolders.test.ts`: getters now deliver a `FolderScope` that reaches the resolvers (rename files only if the repo convention calls for it).
  3. Implement: resolvers take `FolderScope` (default: `{included: [], excluded: DEFAULT_EXCLUDED_FOLDERS}`); delete `isExcluded`; `main.ts` getters return `globalFolderScope(this.settings)` (renamed from `folderScopeOf`, phase-1 drift check; type guard `isExcludedFolders` → `isFolderList`); `isExcluded` stays until T2.3 removes its last caller (StoryFilesModal); move the `DEFAULT_EXCLUDED_FOLDERS` re-export callers to `types/index.ts` or `folderScope.ts`.
  4. Validate: tests pass; mutation-check (ignore `included` in the resolver → new tests fail); lint; typecheck.
  5. Success: Navigator and Anvil honour Included folders `[ref: PRD/F2 AC 1,5]`; empty included = old membership `[ref: PRD/F1 AC 2]`

- [ ] **T2.2 Codex collections, Library rows and counts** `[activity: frontend-ui]`

  1. Prime: `collectionResolver.ts:50-130`; `collectionStore.ts:95-140, 310-335`; callers `codexTab.ts:392`, `AnvilView.ts:1219`, `panel/collectionSections.ts:46`, `settings/libraryPanels.ts:110`, `settings/cardPreview.ts:63` `[ref: SDD/Internal API Changes; lines: 365-390]`
  2. Test: `test/codex/collectionResolver.test.ts` — included limits members; own excluded + global included combine; segment case kept. `test/library/collectionStore.test.ts` — `folderScopeOf(id)` for a built-in with and without its own list; `setScope({included})` and `setScope({excluded})` each persist only their list and fire one change signal. `test/panel/collectionSections.membership.test.ts` — Workbench Codex section honours included.
  3. Implement: `CollectionResolverSettings` carries `folderScope`; delete `isUnderExcludedFolder`; `LibraryCollection` gains `includedFolders`; `CollectionStore.setScope(patch)` and `folderScopeOf(id)`; update every caller listed. `SettingsTab` keeps calling `setScope({excluded})` (UI for included is T4.1).
  4. Validate: tests pass; mutation-check; lint; typecheck.
  5. Success: Codex built-ins and Workbench sections honour Included folders `[ref: PRD/F2 AC 1,6]`

- [ ] **T2.3 Story files warning uses FolderScope** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `StoryFilesModal.ts:384-385, 426-448`; `storyFilesWiring.ts:111-114` `[ref: SDD/Acceptance Criteria F5]`
  2. Test: `test/artifacts/StoryFilesModal.test.ts` — included = `Novels`, FileClasses folder `00 Meta/FileClasses` ⇒ no in-scope warning; included empty and folder not excluded ⇒ warning as today; "Add to excluded folders" still appends to the excluded list.
  3. Implement: the modal receives the `FolderScope` and warns when `inFolderScope(folder, scope)`.
  4. Validate: tests pass; mutation-check; lint; typecheck.
  5. Success: warning only when the folder is in scope `[ref: PRD/F5]`, mockup S1

- [ ] **T2.4 Phase Validation** `[activity: validate]`

  - Whole suite green; `rg "isExcluded|isUnderExcludedFolder" src` returns nothing; lint and typecheck pass.

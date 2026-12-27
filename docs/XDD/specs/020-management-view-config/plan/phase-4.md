---
title: "Phase 4: Scene stages settings"
status: in_progress
version: "1.0"
phase: 4
---

# Phase 4: Scene stages settings

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 622-642]` — `main.ts setWrittenFrom`, `SceneStagesDeps`,
  `renderStagesRow`, `renderWrittenFromRow`, `sourceText`, `fallbackText`
- `[ref: SDD/Runtime View; lines: 832-842]` — "Counts as written from" flow
- `[ref: SDD/User Interface & UX; lines: 942-1007]` — settings rows and every source text
- `[ref: SDD/Error Handling; lines: 850-873]` — save failure, Open FileClass failure
- `[ref: SDD/Architecture Decisions ADR-4, ADR-5, ADR-7; lines: 1072-1086, 1095-1100]`
- Mockups M7a–M7e, M9b
- Code: `src/settings/SettingsTab.ts:84,280-400,428-451,708`, `src/main.ts:598` (`getLeavesOfType`), `:659`

**Key Decisions**:
- **ADR-7**: group "Scene stages" after Vault folders; two drawn rows; texts verbatim from M7a–M7e.
- **ADR-5**: the dropdown's value is the threshold; `fallbackText` only when `fellBack`.
- **ADR-4**: `setWrittenFrom` refreshes every open Workbench's Navigator.

**Dependencies**:
- Phase 1 (T1.2, T1.5); Phase 3 T3.2 (`refreshNavigator`).

---

## Tasks

This phase shows the writer which stage list the views use and where it comes from, and lets them choose
from which stage on a scene counts as written.

- [ ] **T4.1 Scene stages group** `[activity: frontend-ui]`

  1. Prime: `[ref: SDD/User Interface & UX; lines: 942-1007]`; mockups M7a–M7e; `SettingsTab.ts`
     drawn rows (`renderStoryFilesRow`, the Undo history row).
  2. Test:
     - `sourceText` for every `StageSource` variant (tag, folder, declaring link ≠ claimant, also claimed
       by, no-fileclass with tag, no-status-values, unreadable-values-source), verbatim to M7a/M7c/M7e;
     - `fallbackText` for rule revised and rule last (M7d);
     - "Stages" row: badges in list order, source lines, "Open FileClass" calls `openFile(source.path)`
       for FileClass and file-naming reasons, absent for `no-fileclass`;
     - "Counts as written from" row: options in list order, value = threshold, change calls
       `setWrittenFrom` and redraws the row (fallback note disappears), no frontmatter write;
     - `main.ts setWrittenFrom`: saves, logs a warning on failure keeping the in-memory value, calls
       `refreshNavigator()` on each open Workbench leaf;
     - the group sits after Vault folders; re-point `test/settings/settingsGroups.test.ts:50-52` (group
       order Vault folders → Scene stages → Story files → Undo history); `LibraryDeps.fileClasses`
       absent → `sceneStages(null, …)`.
  3. Implement: `src/settings/sceneStagesRows.ts`; group in `SettingsTab.getSettingDefinitions`; deps
     from `main.ts` (fileClasses, entity tags, scenePaths, setWrittenFrom, openLinkText).
  4. Validate: settings tests green; mutation-check the text selection by variant; lint (sentence case,
     obsidianmd rules) and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F4 setting, F4 stale, F4 no write, F6 source, F6 built-in]`;
     `[ref: PRD/Feature 4, Feature 6]`

- [ ] **T4.2 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, build. Compare the settings group's texts and order with
    M7a–M7e. Report mutation results.

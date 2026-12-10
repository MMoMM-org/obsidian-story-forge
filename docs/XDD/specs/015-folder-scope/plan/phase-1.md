---
title: "Phase 1: FolderScope core and settings"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: FolderScope core and settings

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Building Block View/Components; lines: 267-300]`
- `[ref: SDD/Internal API Changes; lines: 365-390]`
- `[ref: SDD/Implementation Examples/Membership rule; lines: 424-445]`
- `[ref: SDD/Data Storage Changes; lines: 347-364]`
- `src/types/index.ts` (`excludedFolders` :43, `DEFAULT_EXCLUDED_FOLDERS` :135, `normalizeExcludedFolders` :197)

**Key Decisions**:
- ADR-1: one module; membership = `(included empty || under some included) && not under any excluded`, whole-segment match.
- ADR-2 (partial): `folderScopeFilterItems` lives here; YAML quoting is its responsibility.

**Dependencies**:
- None.

---

## Tasks

Establishes the `FolderScope` value type and the persisted `includedFolders` setting, without changing any view yet.

- [x] **T1.1 FolderScope module** `[activity: domain-modeling]`

  1. Prime: SDD membership example and traced walkthrough; the two existing matchers (`workspaceScope.ts:50`, `collectionResolver.ts:63`) `[ref: SDD/Implementation Examples; lines: 424-465]`
  2. Test: `test/scoping/folderScope.test.ts` —
     `inFolderScope`: every row of the SDD walkthrough table; empty included = whole vault; excluded wins; `Novels/Ash` ≠ `Novels/Ashfall`; `00 Meta` ≠ `00 Metadata`; non-existent folder ⇒ nothing in.
     `normalizeFolderList`: trims, strips leading/trailing `/`, drops blanks, dedupes keeping first order.
     `sameFolderScope`: equal after normalisation; order-sensitive.
     `folderScopeFilterItems`: the four SDD expansion rows; output re-indented and parsed with `parseYaml` (test helper) yields `{or:[…]}` / `{not:[…]}`; names with space, `:`, `#`, `'`, `"`, `\` round-trip exactly.
  3. Implement: `src/scoping/folderScope.ts` exporting `FolderScope`, `normalizeFolderList`, `inFolderScope`, `sameFolderScope`, `folderScopeFilterItems`.
  4. Validate: unit tests pass; mutation-check (drop the `/` boundary, swap excluded-wins, skip the `'` doubling — each must fail a test); lint; typecheck.
  5. Success: membership rule as specified `[ref: PRD/F2 AC 2-4,7]`; slashes/blanks tolerated `[ref: PRD/F4]`; YAML-safe filter items `[ref: SDD/Acceptance Criteria F3 last item]`

- [x] **T1.2 `includedFolders` setting and normalised folder lists** `[activity: domain-modeling]`

  1. Prime: `PluginSettings`, `DEFAULT_SETTINGS`, `normalizeExcludedFolders`, settings load (`types/index.ts:309,361`) `[ref: SDD/Data Storage Changes; lines: 347-364]`
  2. Test: `test/settings/pluginSettings.test.ts` additions — missing `includedFolders` loads `[]`; malformed (non-array, non-string item) loads `[]`; `excludedFolders` `["/00 Meta/", ""]` loads `["00 Meta"]`; explicit empty `excludedFolders` stays `[]`; default `excludedFolders` unchanged; returned arrays are fresh copies.
  3. Implement: `includedFolders: string[]` on `PluginSettings` (doc comment states CON-7 as amended), default `[]`, `normalizeIncludedFolders`; `normalizeExcludedFolders` routes valid arrays through `normalizeFolderList`; a `folderScopeOf(settings)` helper (renamed `globalFolderScope` in T2.1) (or equivalent in `folderScope.ts`) building the global `FolderScope`. Update the `excludedFolders` doc comment ("never an include list" → amended CON-7).
  4. Validate: unit tests pass; mutation-check the fallback; lint; typecheck; full `npm test` still green (no consumer changed yet).
  5. Success: setting persists with default `[]` `[ref: PRD/F1 AC 1,4]`; malformed value fails closed `[ref: SDD/Acceptance Criteria F1]`

- [x] **T1.3 Phase Validation** `[activity: validate]`

  - Run Phase 1 tests and the whole suite; lint and typecheck pass. Confirm no view behaviour changed (existing scope tests untouched and green).

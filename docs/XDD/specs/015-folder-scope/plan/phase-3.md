---
title: "Phase 3: Curated Bases follow the scope"
status: in_progress
version: "1.0"
phase: 3
---

# Phase 3: Curated Bases follow the scope

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Implementation Examples/folderScope expansion; lines: 446-465]`
- `[ref: SDD/Runtime View; lines: 479-551]`
- `[ref: SDD/Data Storage Changes; lines: 347-364]`
- `[ref: SDD/Implementation Gotchas; lines: 692-701]`
- Spec 011 ADR-60 / ADR-64; `src/tags/applyTagChange.ts` as the step reference

**Key Decisions**:
- ADR-2: placeholder only as a whole `and:` list item in `.base` catalog sources; build fails otherwise.
- ADR-3: one `rescope` step; `skip-changed`; edited files are skipped and named.
- ADR-4: no migration; pre-015 installs have no `installedParams.folders` and a different `catalogChecksum`.

**Dependencies**:
- Phase 1 complete (T1.1 filter items). T3.2 needs T2.2 (`folderScopeOf(id)`).

---

## Tasks

Makes curated `.base` installs carry the folder scope and re-resolves them when it changes, undoably.

- [x] **T3.1 `{{sf:folderScope}}` placeholder in catalog sources** `[activity: backend-api]`

  1. Prime: `resolvePlaceholders.ts:80-110`; `build-catalog.mjs:145-170`; `catalog/characters-by-role.base` `[ref: SDD/Complex Logic; lines: 539-551]`
  2. Test: `test/artifacts/resolvePlaceholders.test.ts` — `resolveCatalogPlaceholders` expands the line for each SDD row and resolves tags; misplaced `{{sf:folderScope}}` (inline, or in a Dataview source) throws; unknown placeholder still throws. `test/catalog/buildCatalog.test.ts`: a `.base` with the placeholder as a whole `and:` item passes; elsewhere fails naming the file; the shipped `characters-by-role.base` source uses it and its rendered output parses as YAML.
  3. Implement: `resolveCatalogPlaceholders(text, {tags, folders})` (replaces catalog use of `resolveTagPlaceholders`); gate in `build-catalog.mjs`; replace the hard-coded `not: - file.inFolder("00 Meta")` in `catalog/characters-by-role.base` with `- {{sf:folderScope}}`; rebuild `dist/catalog-index.json`.
  4. Validate: tests pass; mutation-check; `npm run build` succeeds; lint; typecheck.
  5. Success: empty scope ⇒ no clause; YAML-safe names; gate enforces position `[ref: PRD/F3 AC 1,2]`, `[ref: SDD/Acceptance Criteria F3 items 2,8,9]`

- [x] **T3.2 Install records folders; re-resolve on any changed param** `[activity: backend-api]`

  1. Prime: `CatalogService.ts` `_installBasesEntry` (~502-563), `usesChangedTag` (:255), `_retagTarget`/`_retagAction` (:380-400), `planRetag`/`retag` (:352-375), `_installedVersions` (:687); `store/types.ts:58,216`; `src/tags/planTagChange.ts`, `applyTagChange.ts` callers `[ref: SDD/Runtime View, re-resolve candidacy; lines: 515-525]`
  2. Test: `test/catalog/catalogRetag.test.ts`, `catalogResolvedInstall.test.ts`, `curatedBase.test.ts` — install writes the file resolved with the collection's FolderScope and records `installedParams.folders`; `planReresolve({tags, folders})` lists an unedited install whose recorded folders differ (`retag` action) and an edited one (`skip-edited`); an install without recorded folders is not a candidate for a folder change; a tag-only change still behaves exactly as before (existing retag tests pass with the renamed API); a Dataview or imported record is never a candidate. `test/store/*` — `parseInstalledParams` keeps valid `folders`, drops malformed ones.
  3. Implement: `InstallParams`; rename `planRetag`/`retag` → `planReresolve`/`reresolve`; generalise `usesChangedTag` → uses a changed tag or changed folders; `_installedVersions` records folders; update tag-flow callers to pass `{tags, folders: current}`.
  4. Validate: tests pass; mutation-check (compare tags only → folder test fails); lint; typecheck.
  5. Success: install follows scope; unedited installs re-resolve; edited ones skipped; imported never touched `[ref: PRD/F3 AC 1,3,4,6]`

- [x] **T3.3 Journal: `folderScope` setting entry and `rescope` label** `[activity: backend-api]`

  1. Prime: `undo/journalTypes.ts:58-100`; `journalStore.ts:196,311-325`; `undoJournal.ts:640`; `stepLabel.ts:60,154,186` `[ref: SDD/Implementation Gotchas; lines: 692-701]`
  2. Test: journal store round-trips a `{kind:"setting", key:"folderScope"}` entry and a `rescope` label; malformed ones are dropped as today; undo of a setting entry with key `folderScope` restores both lists through the store; `stepLabel` renders "change the story folders" and the restored line "the setting and 1 collection restored" (mockup N5 as revised 2026-12-09), the skipped-setting line "The story folders were changed again since, so they stay as they are." and "changed since the folder change".
  3. Implement: widen `SettingEntry` to a keyed union; `StepLabel` union gains `RescopeLabel`; persistence, undo/redo and label code handle both.
  4. Validate: tests pass; mutation-check; lint; typecheck.
  5. Success: rescope is undoable and labelled `[ref: SDD/Acceptance Criteria F3 item 5]`, mockup N5

- [ ] **T3.4 `applyFolderScopeChange` step and notices** `[activity: backend-api]`

  1. Prime: `src/tags/applyTagChange.ts:100-150`; `tags/tagChangeNotice.ts`; mockups N1–N4 `[ref: SDD/Primary Flow; lines: 483-525]`
  2. Test: `test/scoping/applyFolderScopeChange.test.ts` — equal from/to ⇒ no step, no notice; nothing planned ⇒ step discarded, no notice (N3); one rewrite ⇒ one committed step with setting + managed entries, notice N1 with Undo; rewrite + skip ⇒ notice N2 naming the skipped file; a write failure ⇒ `discardStep`, notice N4, error not swallowed. Blocked/busy undo notices for a rescope step read "…undo the folder change…" and "A folder change is still running." (tag-change text unchanged; decision 2026-12-09).
  3. Implement: `src/scoping/applyFolderScopeChange.ts` per SDD interface; notice text exactly as mockups N1–N4.
  4. Validate: tests pass; mutation-check; lint; typecheck.
  5. Success: one undoable step per commit with the signed-off notices `[ref: PRD/F3 AC 3,4]`, `[ref: SDD/Acceptance Criteria F3 item 3]`

- [ ] **T3.5 Phase Validation** `[activity: validate]`

  - Whole suite green; `npm run build` regenerates `dist/catalog-index.json` with the new `characters-by-role` checksum; lint and typecheck pass.

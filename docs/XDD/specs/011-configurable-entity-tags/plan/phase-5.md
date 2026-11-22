---
title: "Phase 5: Catalog collections follow the tag"
status: in_progress
version: "1.0"
phase: 5
---

# Phase 5: Catalog collections follow the tag

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Data Storage Changes; lines: 446-452]` (ViewRecord `catalogChecksum`, `installedParams.tags`, meaning of `installedSourceChecksum`)
- `[ref: SDD/Internal API Changes; lines: 506-510]` (`CatalogService.planRetag` / `retag`)
- `[ref: SDD/ADR-60, ADR-62]`

**Key Decisions**:
- ADR-60: verify the unresolved catalog source, install the resolved text, store `catalogChecksum`, `installedParams.tags` and the resolved file's checksum, so nothing sticks as "edited" or "update available".
- ADR-62: DataviewJS catalog entries may not contain tag placeholders; `build-catalog` refuses them.

**Dependencies**:
- Phase 2; T4.1 (resolver with tag placeholders).

---

## Tasks

Makes catalog collections install with the configured tags and follow a change.

- [x] **T5.1 Catalog sources and build gate** `[activity: build-tooling]`

  1. Prime: `scripts/build-catalog.mjs`, `catalog/characters-by-role.base`, `catalog/scenes-with-this-note.md`
  2. Test: `build-catalog` validates placeholder names, refuses a tag placeholder in a DataviewJS entry (fixture), and accepts Bases/DQL entries with placeholders; no catalog source contains a default tag literal
  3. Implement: Replace literals with `{{sf:tag.<kind>}}` in catalog sources; add the checks
  4. Validate: `npm run build` passes; mutation-check the DataviewJS refusal
  5. Success: `[ref: SDD/AC Drift and build]`; `[ref: SDD/ADR-62]`

- [ ] **T5.2 Install resolved, record params** `[activity: backend-api]`

  1. Prime: `src/catalog/CatalogService.ts`, `src/store/types.ts` (`ViewRecord`, `applyDefaults`)
  2. Test: Install with character = `people` writes a `.base` selecting `people`; record has `catalogChecksum` = unresolved checksum, `installedParams.tags`, `installedSourceChecksum` = resolved text checksum; a freshly installed file is neither "edited" nor "update available"; legacy records without the new fields compare as before
  3. Implement: Verify unresolved → resolve with `registry.current()` → write → record
  4. Validate: Unit tests pass; existing catalog tests unchanged
  5. Success: `[ref: PRD/F5-AC1]`; `[ref: SDD/AC F5, item 1]`

- [ ] **T5.3 `planRetag` / `retag`** `[activity: backend-api]`

  1. Prime: ADR-60; Runtime step 6.4 `[ref: SDD/Primary Flow; lines: 630-645]`
  2. Test: An unedited install using the changed tag → `retag`, rewritten with the new tag and its record updated; an edited install → `skip-edited`; an install not using the changed tag → untouched; `retag` emits `managed` journal entries through a sink (sink is a plain callback here; wired in Phase 8)
  3. Implement: `planRetag(tags)`, `retag(items, tags, journalSink)`
  4. Validate: Unit tests pass
  5. Success: `[ref: PRD/F5-AC2]`, `[ref: PRD/F5-AC3]`; `[ref: SDD/AC F5, item 2]`

- [ ] **T5.4 Phase Validation** `[activity: validate]`

  - Run full suite and `npm run build`. Verify ADR-60/62.

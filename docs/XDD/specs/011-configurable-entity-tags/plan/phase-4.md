---
title: "Phase 4: Story files follow the tag"
status: in_progress
version: "1.0"
phase: 4
---

# Phase 4: Story files follow the tag

## Phase Context

**GATE**: Read all referenced files before starting this phase. Read `docs/schema-change-runbook.md` before touching `schema/` or `scripts/schema-*.mjs`.

**Specification References**:
- `[ref: SDD/Data Storage Changes; lines: 424-445]` (`ArtifactRecord.tags`)
- `[ref: SDD/Internal API Changes; lines: 491-505]` (`resolvePlaceholders`, `planSetup`, `executePlan`)
- `[ref: SDD/Complex Logic/Planner decision for story files; lines: 690-705]`
- `[ref: SDD/ADR-58, ADR-59]`
- `[ref: SDD/Implementation Gotchas; lines: 912-922]` (`parseParams` key count, hint dismissal id)
- `docs/XDD/specs/010-ship-vault-artifacts/solution.md` (ADR-38, ADR-40)

**Key Decisions**:
- ADR-58: `{{sf:tag.<kind>}}` in every shipped source; `RELATION_TAG` removed; `lore.related` becomes the disjunction of the four canon tags; `schema:check` bans default tag literals in shipped sources.
- ADR-59: records store the tags they were resolved with; `retag` = source unchanged, file unedited, a used tag changed; re-render takes folders from the record and tags from current settings.
- Reliability: with default tags, every generated artifact is byte-identical to the previous release.

**Dependencies**:
- Phase 2. Independent of Phases 3, 6, 7.

---

## Tasks

Makes FileClasses, templates and schema notes carry the configured tags and follow a change.

- [x] **T4.1 Tag placeholders in the resolver and build scripts** `[activity: build-tooling]` `[parallel: true]`

  1. Prime: `src/artifacts/resolvePlaceholders.ts`, `artifactTypes.ts`, `scripts/schema-artifacts.mjs`, `schema-gen.mjs`, `schema-check.mjs`, `build-artifacts.mjs`
  2. Test: `resolvePlaceholders(text, { folders, tags })` resolves `{{sf:tag.character}}` and folder placeholders with their own normalisers; unknown `tag.*` names fail the build; `schema:check` fails when a shipped source contains a default tag literal
  3. Implement: Extend the resolver and placeholder name list; emit `{{sf:tag.<kind>}}` from `schema-artifacts.mjs` for FileClass `tagNames`, template `tags`, relation `dv.pages("#…")` queries; drop `RELATION_TAG`; `lore.related` → `#a or #b or #c or #d`; schema descriptions use the placeholder
  4. Validate: `npm run schema:gen && npm run schema:check`; generated vault artifacts under `test/StoryForge/00 Meta/` byte-identical with default tags (git diff empty)
  5. Success: `[ref: PRD/F4-AC1]`, `[ref: PRD/F4-AC5]`; drift gate `[ref: SDD/AC Drift and build]`

- [x] **T4.2 `ArtifactRecord.tags` and setup with current tags** `[activity: backend-api]`

  1. Prime: `src/artifacts/ArtifactStore.ts`, `storyFilesWiring.ts`
  2. Test: Old records without `tags` parse with `DEFAULT_ENTITY_TAGS`; `parseParams` no longer requires an exact key count; a fresh setup with character = `people` writes FileClasses whose `tagNames` and relation pickers use `people` and records the full tag map
  3. Implement: Add `tags` to the record type and parser; pass `registry.current()` into setup
  4. Validate: Unit tests pass; mutation-check the default fill
  5. Success: `[ref: PRD/F4-AC1]`; `[ref: SDD/AC F4, item 1]`

- [x] **T4.3 `retag` planning and execution** `[activity: backend-api]`

  1. Prime: `src/artifacts/planSetup.ts`, `executePlan.ts`; traced example in Complex Logic
  2. Test: `fc-scene` with record defaults, current character = `cast`, file unedited → `retag`; same but edited → `skip-edited` with "still uses <old tag>"; `template/entity-lore` → `up-to-date`; a case-only change is a change; `update`/`missing`/`retag` render with record folders + current tags and record the new tags
  3. Implement: Add `"retag"` to `PlanAction`; `usesChangedTag`; executePlan params `{ folders: record.params, tags: current }`
  4. Validate: Unit tests pass; existing spec-010 planner tests unchanged
  5. Success: `[ref: PRD/F4-AC2]`, `[ref: PRD/F4-AC4]`; `[ref: SDD/AC F4, item 2]`

- [ ] **T4.4 Status line, Library hint and Story files dialog** `[activity: frontend-ui]`

  1. Prime: `src/artifacts/storyFilesStatus.ts`, `StoryFilesModal.ts`, `storyFilesNotice.ts`; gotcha on the hint dismissal id
  2. Test: A pending `retag` counts as an update in the Scope status line and the Library hint; the hint reappears after a tag change even if the previous version's hint was dismissed (dismissal id includes a tags fingerprint); Set up story files lists `retag` items with a reason line and `skip-edited` ones as keeping the old tag
  3. Implement: Count `retag`; reason line; fingerprinted dismissal id
  4. Validate: Unit tests pass; strings match existing Story files style
  5. Success: `[ref: PRD/F4-AC3]`, `[ref: PRD/F4-AC4]`; `[ref: SDD/AC F4, item 3]`

- [ ] **T4.5 Phase Validation** `[activity: validate]`

  - Run full suite, `schema:check`, `npm run build`. Confirm byte-identical default output and ADR-58/59.

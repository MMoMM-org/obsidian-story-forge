---
title: "Phase 2: Entity tag foundation"
status: in_progress
version: "1.0"
phase: 2
---

# Phase 2: Entity tag foundation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Building Block View/Components; lines: 340-358]`
- `[ref: SDD/Interface Specifications/Data Storage Changes; lines: 424-445]`
- `[ref: SDD/Internal API Changes; lines: 474-490]`
- `[ref: SDD/Implementation Examples; lines: 548-627]` (validateEntityTag regex, kindOfTag)
- `[ref: SDD/ADR-55, ADR-56, ADR-57]`

**Key Decisions**:
- ADR-55: `settings.entityTags` (partial) → `EntityTagRegistry.current()` (full, seven keys) is the only source.
- ADR-56: `BuiltInCollectionOverride.tag` is removed from the type and ignored in `data.json`; no migration.
- ADR-57: matching is case-insensitive; written tags keep the writer's casing.

**Dependencies**:
- None.

---

## Tasks

Establishes the single tag source every later phase reads.

- [x] **T2.1 `entityTags` module** `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Application Data Models; lines: 520-546]`; current `EntityKind` in `src/scoping/NoteContext.ts`
  2. Test: `DEFAULT_ENTITY_TAGS` has the seven PRD defaults; `normalizeEntityTags` fills missing kinds from defaults, drops unknown keys, strips a leading `#`, ignores non-strings; `kindOfTag` is case-insensitive and never returns `character-fantasy`; `tagMatches` returns `exact`, `child` (`canon/character/villain`) or `null` (`canon/characters`)
  3. Implement: Create `src/tags/entityTags.ts`
  4. Validate: Unit tests pass; mutation-check each test (flip case handling, prefix without `/`)
  5. Success: Fantasy characters resolve through the character tag `[ref: PRD/F1-AC8]`; prefix-only tags never match `[ref: PRD/F3-AC8]`

- [ ] **T2.2 `validateEntityTag`** `[activity: domain-modeling]`

  1. Prime: Regex and rules in `[ref: SDD/Implementation Examples]`; Obsidian tag grammar notes in the README Decisions Log
  2. Test: Leading `#` stripped; empty after trim → default restored (returns the default tag); spaces/punctuation refused; only digits refused; same tag as another kind refused naming that kind (case-insensitive); ancestor (`canon` while Lore is `canon/lore`) and descendant refused naming the other kind; unchanged value returns ok with the same tag
  3. Implement: Create `src/tags/validateEntityTag.ts` returning `{ ok, tag } | { ok: false, reason }`
  4. Validate: Unit tests pass; reasons are sentence case and name the other type
  5. Success: `[ref: PRD/F1-AC4]`, `[ref: PRD/F1-AC5]`, `[ref: PRD/F1-AC6]`, `[ref: PRD/F1-AC7]`

- [ ] **T2.3 Settings type and `EntityTagRegistry`** `[activity: backend-api]`

  1. Prime: `src/types/index.ts` (`PluginSettings`, `BuiltInCollectionOverride`, `normalizeSettings`); `[ref: SDD/Implementation Gotchas; lines: 912-922]` (normalise `entityTags` separately)
  2. Test: `normalizeSettings` keeps `entityTags` overrides, drops a stale `builtInCollections[id].tag` without error, and never invents overrides for defaults; registry `current()` always has seven keys; `set()` normalises, saves once and notifies listeners with `(next, prev)`; unsubscribe works; a no-op `set` does not notify
  3. Implement: Add `entityTags` to `PluginSettings`, remove `BuiltInCollectionOverride.tag`; create `src/tags/EntityTagRegistry.ts`; construct the registry first in `src/main.ts` and expose it to hosts
  4. Validate: `npm run typecheck && npm run typecheck:test`; unit tests pass
  5. Success: A stale override is ignored `[ref: SDD/AC F1, item 4]`; one registry instance per plugin load `[ref: SDD/ADR-55]`

- [ ] **T2.4 Phase Validation** `[activity: validate]`

  - Run all Phase 2 tests, lint and the three typechecks. Verify against ADR-55–57.

---
title: "Phase 1: Vocabulary, Dataview contract and stored state"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Vocabulary, Dataview contract and stored state

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Data Storage Changes; lines: 361-384]`
- `[ref: SDD/Application Data Models; lines: 433-447]`
- `[ref: SDD/Architecture Decisions ADR-3, ADR-4, ADR-7; lines: 650-715]`
- `[ref: SDD/Implementation Gotchas; lines: 783-794]`
- `scripts/schema-ui-hints.mjs`, `src/editor/generatedUiHints.ts` (generated-module pattern)
- `src/types/dataview.d.ts`, `test/__mocks__/obsidian.ts` (~2066-2117)
- Dataview `src/api/plugin-api.ts` (`query`, `value`), `src/data-index/index.ts` (`initialized`, `dataview:index-ready`)

**Key Decisions**:
- ADR-7: `SCHEMA_KINDS` is generated from `schema/*.json` (entities with a non-empty `tag`), checked by `schema:check`, pinned to `KIND_ORDER` as a set.
- ADR-3: `ViewRecord.kind` gains `"section"` with `sectionKinds` and `sectionEmpty`; no tab, pill or command for it.
- ADR-4: `settings.codexSections[kind] = { order, off }` is the only on/off switch for sections.
- CON-7: the Dataview mock gains exactly the shapes Dataview ships.

**Dependencies**:
- None.

---

## Tasks

Establishes the kind vocabulary, the Dataview query contract and every piece of persisted state the later phases read, without changing any visible behaviour.

- [x] **T1.1 Generated kind vocabulary** `[activity: build-tooling]` `[parallel: true]`

  1. Prime: generated-module contract in `schema-ui-hints.mjs` / `schema-gen.mjs` / `schema-check.mjs`; `KIND_ORDER` in `src/tags/entityTags.ts` `[ref: SDD/ADR-7]`
  2. Test: `test/schema/generatedKinds.test.ts` — `SCHEMA_KINDS` equals `KIND_ORDER` as a set; excludes `character-fantasy`; frozen. `schema:check` fails when `generatedKinds.ts` is edited by hand or a schema type with a tag is added without regenerating (scripted fixture, as for ui hints).
  3. Implement: `collectKinds(schemas)` in a script module; `schema-gen` writes `src/schema/generatedKinds.ts` (`SCHEMA_KINDS`, schema file order); `schema-check` verifies it.
  4. Validate: `npm run schema:gen && npm run schema:check` clean; mutation-check (include `character-fantasy`; drop one kind — each must fail a test); lint; typecheck.
  5. Success: kinds come from the schema, not a hand list `[ref: PRD/Constraints]`; `[ref: SDD/ADR-7]`

- [x] **T1.2 Dataview query contract and mock** `[activity: integration]` `[parallel: true]`

  1. Prime: Dataview `plugin-api.ts` `query()` result union, `Values.isLink`/`toString`, `FullIndex.initialized` `[ref: SDD/External APIs; lines: 171-180]`
  2. Test: `test/engines/dataviewApiTypes.test.ts` — the mock's `query` returns `{successful:true,value:{type:"table",headers,values}}` / `{type:"list",values}` / `{successful:false,error}`; `value.isLink` recognises mock links; `index.initialized` toggles and `metadataCache.trigger("dataview:index-ready")` reaches listeners.
  3. Implement: extend `src/types/dataview.d.ts` (`query`, `value: {isLink,toString}`, `index: {initialized}`); extend `createMockDataviewApi` with those members and a `link(path, display?)` helper; no fictional members.
  4. Validate: types compile against usage; `npm run typecheck:test`; lint.
  5. Success: mock matches Dataview's real shapes `[ref: SDD/CON-7]`

- [x] **T1.3 Section settings** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: `PluginSettings`, `DEFAULT_SETTINGS`, `normalizeSettings` in `src/types/index.ts`; artifact folder settings `[ref: SDD/Data Storage Changes; lines: 361-384]`
  2. Test: `test/settings/codexSections.test.ts` — missing `codexSections` loads `{}`; unknown kind key ignored; non-array `order`/`off` load `[]`; non-string ids dropped; duplicates removed keeping first; `sectionsFolder` default `00 Meta/Sections`, normalised like the other artifact folders; values are fresh copies.
  3. Implement: `codexSections` and `sectionsFolder` on `PluginSettings` with defaults and `normalizeCodexSections` (keys checked against `SCHEMA_KINDS`).
  4. Validate: unit tests; mutation-check (accept an unknown kind; keep duplicates); lint; typecheck.
  5. Success: order and on/off survive restart `[ref: PRD/F7 AC-5]`; folder default `[ref: mockups P4]`

- [x] **T1.4 `ViewRecord` kind `"section"`** `[activity: domain-modeling]`

  1. Prime: `ViewRecord`, `applyDefaults`, `isKind` in `src/store/types.ts`; `workbenchTabs`, `anvilPills`, `addableCollections`, `buildCollections`, `buildCards` in `src/library/collectionStore.ts`; command registration for views `[ref: SDD/Application Data Models; lines: 433-447]`
  2. Test: `test/store/sectionRecord.test.ts` — `applyDefaults` keeps `kind:"section"`, normalises `sectionKinds` (string → list, unknown kinds dropped) and `sectionEmpty` (`"native"` default, `"hide"`, `{text}`); a section record never appears in `workbenchTabs`, `anvilPills`, `buildCollections`, `buildCards`, and registers no command.
  3. Implement: extend the union and defaults; guard every `kind` consumer.
  4. Validate: unit tests; existing library/store tests green; mutation-check (let a section through `workbenchTabs`); lint; typecheck.
  5. Success: user sections have a record model `[ref: SDD/ADR-3]`; no tab/pill/command `[ref: SDD/Application Data Models]`

- [x] **T1.5 Phase Validation** `[activity: validate]`

  - Run all Phase 1 tests, `npm test`, `npm run lint`, `npm run typecheck`, `npm run schema:check`. No visible behaviour changed: panel characterization snapshots and `noWriteOnLoad` unchanged.

---
title: "Phase 1: Link text, relation targets and the plotlines schema"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Link text, relation targets and the plotlines schema

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 371-445]`
- `[ref: SDD/Data Storage Changes; lines: 358-370]`
- `[ref: SDD/ADR-1, ADR-6, ADR-8; lines: 707-717, 755-780]`
- `[ref: SDD/Known Technical Issues; lines: 850-857]`
- `scripts/schema-ui-hints.mjs`, `scripts/schema-gen.mjs`, `scripts/schema-check.mjs`, `scripts/schema-artifacts.mjs` (`queryOf`, l.64-69)
- `src/panel/assetResolver.ts` (`WIKILINK_RE`, `stripLinkSuffix`, `wikilinkTarget`), `src/editor/fieldControls.ts` (`linkLabel`, `toWikilink`)
- `docs/schema-change-runbook.md`

**Key Decisions**:
- ADR-6: one module parses stored link strings; callers stop carrying local regexes.
- ADR-1: targets are compiled from the schema, keyed like `GENERATED_UI_HINTS`; a `query` field takes the kinds of its `{{sf:tag.<kind>}}` tokens.
- ADR-8: `plotlines` → `relation: plotline`; a field with targets is a link field regardless of a stale `Multi`.

**Dependencies**:
- None.

---

## Tasks

Establishes link parsing, the generated target-kind map and the `plotlines` schema fix, and attaches targets to the field model. No visible UI change.

- [x] **T1.1 `wikilinkText` module** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: current parsers in `assetResolver.ts`, `fieldControls.ts` (`linkLabel`, `toWikilink`), `InspectorController.ts` (`/^\[\[(.+?)\]\]$/`) `[ref: SDD/ADR-6; lines: 755-762]`
  2. Test: `test/links/wikilinkText.test.ts` — `wikilinkLabel("[[A|b]]")="b"`, `("[[A]]")="A"`, `("[[A#h]]")="A"`, plain text unchanged; `wikilinkTarget("[[A|b]]")="A"`, `("[[A#h|b]]")="A"`, `("![[img.png]]")="img.png"`, non-link → `null`; `isWikilink` trims; `toWikilink("A")="[[A]]"`, `("[[A]]")` not double-wrapped, whitespace trimmed. Existing `assetResolver` tests stay green.
  3. Implement: `src/links/wikilinkText.ts`; move `wikilinkTarget`/`stripLinkSuffix` there (assetResolver imports them); `fieldControls` uses `wikilinkLabel`/`toWikilink` from it. Inspector migration happens in T4.2.
  4. Validate: unit tests; mutation-check (drop alias split → label test fails; drop `#` split → target test fails); lint; typecheck; typecheck:test.
  5. Success: `[[X|alias]]` labels as `alias` in the Anvil chip row `[ref: PRD/F4 AC-1]`; `[ref: SDD/ADR-6]`

- [x] **T1.2 Generated relation targets** `[activity: build-tooling]` `[parallel: true]`

  1. Prime: generated-module contract (`schema-ui-hints.mjs`, `schema-gen.mjs:96`, `schema-check.mjs:30`); schema `relation`/`query` fields `[ref: SDD/ADR-1; lines: 707-717]`
  2. Test: `test/schema/generatedRelationTargets.test.ts` — every `relation` field of every `schema/*.json` appears under its `fc-<type>` with `[relation]`; `fc-lore.related` = `["character","location","object","lore"]` (from tokens); fields without relation/query are absent; a FileClass with no relation fields is absent; `schema:check` fails when the generated file drifts (scripted fixture, as for ui hints).
  3. Implement: `scripts/schema-relation-targets.mjs` (`collectRelationTargets`, `renderRelationTargetsModule`, `RELATION_TARGETS_FILE`); wire into `schema-gen.mjs` and `schema-check.mjs`; add `RelationTargetsByFileClass` type to `fieldModel.ts`; generate `src/editor/generatedRelationTargets.ts`.
  4. Validate: `npm run schema:gen && npm run schema:check` clean; mutation-check (ignore `query` tokens → lore test fails; key by type not `fc-` → test fails); lint; typecheck.
  5. Success: target kinds come from the schema, never a hand list `[ref: PRD/Constraints]`; `[ref: SDD/ADR-1]`

- [x] **T1.3 `plotlines` becomes a plotline relation** `[activity: schema]`

  1. Prime: `docs/schema-change-runbook.md` (change type), `schema/scene.json:35`, `schema/README.md:68-71` `[ref: SDD/ADR-8; lines: 771-780]`
  2. Test: drift/generation tests assert `fc-scene` declares `plotlines` as `MultiFile` with a `#{{sf:tag.plotline}}` query (shipped artifact) / resolved tag (dev vault), and `GENERATED_RELATION_TARGETS["fc-scene"].plotlines` = `["plotline"]`; reference vault scenes' `plotlines` values unchanged (git diff of `test/StoryForge/10 Manuscript` empty).
  3. Implement: add `"relation": "plotline"` to `plotlines` in `schema/scene.json` (description kept); `npm run schema:gen`; follow the runbook's ripple list (Schema reference, templates, catalog/bundled artifacts, docs mentioning `plotlines` as free list).
  4. Validate: `schema:check` clean; full `npm test` (fileclass tier and drift tests); lint.
  5. Success: shipped schema declares plotlines as plotline links; no note changes `[ref: PRD/F5 AC-1, AC-2, AC-4]`

- [x] **T1.4 `FieldDef.targets` and the link-field rule** `[activity: domain-modeling]`

  1. Prime: `buildFieldModel`/`buildChainSection`/`toFieldDef` in `src/editor/fieldModel.ts`; SDD data model `[ref: SDD/Application Data Models; lines: 446-465]`; `[ref: SDD/Known Technical Issues; lines: 850-857]`
  2. Test: `test/editor/fieldModel.targets.test.ts` — chain field `pov` in `fc-scene` gets `targets:["character"]`; a user FileClass declaring a field of the same name gets none; tier-2/3 fields get none; a `Multi` field with targets (stale `fc-scene` `plotlines`) becomes `MultiFile`; a field with targets holding a non-string list stays `readOnly` with no type change; `buildFieldModel` without the new argument behaves exactly as before (existing suite green).
  3. Implement: 4th parameter `relationTargets` (default `{}`), attach `targets` per FileClass section, promote `Multi`→`MultiFile` when targets exist.
  4. Validate: unit tests; mutation-check (drop the promotion → stale-`Multi` test fails; key by field name only → user-FileClass test fails); lint; typecheck.
  5. Success: targets reach the model for every shipped relation field `[ref: PRD/F2 AC-1, AC-2, AC-3]`; stale vaults still get link chips `[ref: SDD/ADR-8]`

- [x] **T1.5 Phase Validation** `[activity: validate]`

  - Run all Phase 1 tests, `npm test`, `schema:check`, lint, typecheck, typecheck:test. Verify against SDD ADR-1/6/8 and PRD F4/F5. Report each mutation check.

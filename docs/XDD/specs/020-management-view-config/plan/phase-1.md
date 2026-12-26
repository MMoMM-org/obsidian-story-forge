---
title: "Phase 1: Stage list, values and styles"
status: in_progress
version: "1.0"
phase: 1
---

# Phase 1: Stage list, values and styles

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 450-642]` — `FileClassField.valuesSource`, `Claimants`,
  `FileClassSource.claimants/pathOf`, `sceneStages`, `StageSource`, `writtenStages`, `stageStyle`,
  `appendStatusBadge`, `SWIMLANE_KEYS`, settings normalizers
- `[ref: SDD/Implementation Examples; lines: 687-777]` — sceneStages Vaults A–H, writtenStages traces
- `[ref: SDD/Complex Logic; lines: 884-910]` — scene `status` → text table (884-897), `stageStyle` table (899-910)
- `[ref: SDD/Data Storage Changes; lines: 428-449]`
- `[ref: SDD/User Interface & UX; lines: 942-1007]` — badge markup and colours (P1, P4)
- `[ref: SDD/Architecture Decisions ADR-1, ADR-3, ADR-5, ADR-6, ADR-8; lines: 1037-1106]`
- `[ref: SDD/Implementation Gotchas; lines: 1216-1241]`
- Code: `src/fileclass/fileClassVault.ts`, `fileClassReader.ts`, `fileClassTypes.ts`,
  `src/editor/fieldModel.ts:192`, `src/workspace/sceneMapper.ts:22-24,90`,
  `src/workspace/renderShared.ts`, `src/types/index.ts`, `src/anvil/AnvilView.ts:335`, `styles.css:2862-2880`

**Key Decisions**:
- **ADR-1**: claimant = first by path of `byTag`, else of `byFolder`; first `status` declaration decides;
  precedence: unreadable values source → no-status-values; trim, drop "", dedupe; never throws.
  `classesIn` is sorted by path so the editor's `claimedName` picks the same claimant.
- **ADR-3**: `stageStyle` is the only class decision; `appendStatusBadge` keeps `sf-tl-st` as base class.
- **ADR-5**: `fellBack` is never true for `writtenFrom === null`; `rule` names the fallback used.
- **ADR-8**: strings trimmed; finite numbers and booleans as text; a list's first usable entry.

**Dependencies**:
- None. Everything in this phase is pure or additive; no view changes behaviour yet.

---

## Tasks

This phase delivers every pure building block the views will read: the stage list and its source, the
written set, scene status as text, the stage style, and the two stored settings.

- [x] **T1.1 FileClass claimants, paths and values source** `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 453-478]`; `fileClassVault.ts` `classesIn`,
     `claimedName`, `classFile`, `listOf`, `stripHash`; `fileClassReader.ts` `parseValues`.
  2. Test:
     - `claimants(tag, scenePaths)`: `byTag` matches `tagNames` exactly (with/without `#`, `[null]`
       entries ignored, case-sensitive, no child tags) and is sorted by path in code-unit order
       (`fc-scene-alt.md` before `fc-scene.md`);
     - `byFolder` is filled only when `byTag` is empty, from `filesPaths` covering a scene path's
       folder; `scenePaths` is not called when `byTag` is non-empty;
     - `pathOf(name)` returns the direct path, a subfolder path, or undefined;
     - the hand-built `FileClassCache` fake in `test/codex/cardTileField.hosts.test.ts:349-357` and any
       other fake of `FileClassSource` gains the two methods (`typecheck:test` green);
     - `classesIn` order is by path, so `nameFor` (`claimedName`) picks the first by path when two
       FileClasses claim a note's tag (editor regression test);
     - `FileClassField.valuesSource` carries `options.sourceType` when present, absent otherwise;
       `values` parsing unchanged.
  3. Implement: `Claim`, `Claimants`, `FileClassSource.claimants/pathOf` in `fileClassVault.ts`
     (FileClassCache inherits them); sort `classesIn`; `valuesSource` in `fileClassTypes.ts` +
     `fileClassReader.ts`.
  4. Validate: unit tests pass; mutation-check the sort and the "scenePaths not read" guard; lint,
     typecheck and typecheck:test clean.
  5. Success: deterministic claimant order for views and editor `[ref: SDD/Acceptance Criteria; F1 which FileClass]`;
     source path available for any chain link `[ref: SDD/ADR-1]`

- [x] **T1.2 sceneStages and writtenStages** `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 480-530]`; `[ref: SDD/Implementation Examples; lines: 687-720, 764-777]`;
     `resolveFileClassChain`; `fieldModel.ts:192` first-declaration rule.
  2. Test (one case per Vault A–H, plus):
     - Vault B: `" todo"`, `""`, duplicates → `[todo, writing, done]`; all-blank list → `no-status-values`;
     - Vault C: base declaration wins; `source.name` is the declaring link, `claimant` the leaf,
       `source.path` from `pathOf`;
     - Vault D: two tag claimants → first by path, `alsoClaimedBy` lists the other;
     - Vault E: folder claim → `claimedBy: "folder"`;
     - Vault F/G/H reasons, with `sceneTag`, `name`, `path`, `valuesSource`; a `ValuesListNotePath`
       field without `valuesList` → `unreadable-values-source` (precedence);
     - `sceneStages(null, …)` → `no-fileclass`; never throws on malformed frontmatter;
     - `writtenStages`: every trace row; `fellBack` false for null; `rule` chosen/revised/last; one stage.
  3. Implement: `src/workspace/sceneStages.ts` with `FORGE_STAGES`, types, `sceneStages`, `writtenStages`.
  4. Validate: unit tests pass; mutation-check the chain rule (first vs first-with-values), the
     precedence and the trim/blank drop; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F1 list, F1 chain, F1 fallback, F1 trim/dedupe, F4 threshold, F4 default, F4 stale, F4 one stage]`;
     `[ref: PRD/Feature 1, Feature 4]`

- [ ] **T1.3 Scene status as text** `[activity: domain-modeling]` `[parallel: true]`

  After T1.2; parallel with T1.4 and T1.5 (different files).

  1. Prime: `[ref: SDD/Complex Logic; lines: 884-897]`; ADR-8; `sceneMapper.ts:22-24,90`.
  2. Test: every row of the status → text table (trim, `Draft` kept, `3`, `true`/`false`, list first
     usable entry, `[null, 2]`, null/absent/""/"  "/[]/object → "").
  3. Implement: `statusText()` in `sceneMapper.ts`, used for `SceneRow.status`; other fields unchanged.
  4. Validate: existing `sceneMapper` tests green; new tests mutation-checked; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; Rule 2 matching, Edge: values]`; `[ref: PRD/Business Rules; Rule 2]`

- [ ] **T1.4 Stage style and badge** `[activity: frontend-ui]` `[parallel: true]`

  After T1.2 (needs `FORGE_STAGES`); parallel with T1.3 and T1.5.

  1. Prime: `[ref: SDD/Internal API Changes; lines: 580-594]`; `[ref: SDD/Complex Logic; lines: 899-910]`;
     `[ref: SDD/User Interface & UX; lines: 942-1007]`; mockups M1b, M5, M10.
  2. Test:
     - `stageStyle`: the three table rows; a forge name not in the list is neutral + unknown;
     - `appendStatusBadge(parent, status, stages, extraCls?)`: classes `sf-tl-st sf-st sf-st--…`,
       `extraCls` appended; not in the list → `span.sf-st-q` "?" `aria-hidden`, `title`, aria-label
       "<value>, not in the stage list"; "" → null;
     - styles test: `.sf-st--<forge name>` set `--sf-st-color` from the signed-off theme variables;
       `.sf-st` text is `color: var(--text-muted)` and the stage colour appears only on the `::before`
       dot; `.sf-st--neutral` ring, `.sf-st--unknown` dashed ring; the old `.sf-tl-st--*` modifiers are
       gone and `.sf-tl-st` mobile rules (styles.css:3546/3597) remain;
     - re-point, in this task, the tests that assert the old badge classes:
       `test/workspace/renderTimeline.test.ts:120`, `test/workspace/renderTimeline.swimlane.test.ts:213`,
       `test/workspace/renderKanban.cardFields.test.ts:76`.
  3. Implement: `FORGE_STAGE_TONES`, `stageStyle`, the new `appendStatusBadge(parent, status, stages,
     extraCls?)` in `renderShared.ts`; its three callers (renderTimeline.ts:76/:225, renderKanban.ts:400)
     pass `FORGE_STAGES` until Phase 2/3 passes the real list; CSS stage tokens in `styles.css`.
     `STATUS_COLUMN_COLORS` / `statusColumnColor` are removed in T2.1 with their last reader.
  4. Validate: unit and styles tests pass; stylelint clean; mutation-check the "unknown is always
     neutral" rule.
  5. Success: `[ref: SDD/Acceptance Criteria; F3 same colour, F3 neutral, F3 themes, F2 badges]`; `[ref: PRD/Feature 3]`

- [ ] **T1.5 Stored settings and swimlane key guard** `[activity: domain-modeling]` `[parallel: true]`

  After T1.2; parallel with T1.3 and T1.4.

  1. Prime: `[ref: SDD/Data Storage Changes; lines: 428-449]`; `[ref: SDD/Internal API Changes; lines: 531-534, 616-621]`;
     `types/index.ts` `normalizeBoardGroupBy` (the pattern).
  2. Test (in `test/settings/pluginSettings.test.ts`): `normalizeWrittenFrom` (trimmed non-empty string, else null); `normalizeTimelineSwimlaneBy`
     (drops invalid values and non-objects; own keys only); defaults; `isSwimlaneKey` /
     `SWIMLANE_KEYS` from `workspaceModel.ts`.
  3. Implement: `PluginSettings.writtenFrom`, `timelineSwimlaneBy`, normalizers, defaults; move
     `isSwimlaneKey` from `AnvilView.ts:335` to `workspaceModel.ts` (AnvilView imports it).
  4. Validate: settings tests green; mutation-check the own-key read; lint and typecheck clean.
  5. Success: `[ref: SDD/Acceptance Criteria; F5 stale, F4 no write]`; `[ref: PRD/Business Rules; Rule 7]`

- [ ] **T1.6 Phase Validation** `[activity: validate]`

  - Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run typecheck:test`, `npm run build`. Only the
    badge classes changed visibly (their three tests re-pointed in T1.4); the rest of the suite is
    unchanged and green. Report each new test's mutation result.

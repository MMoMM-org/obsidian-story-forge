---
title: "Phase 2: Character lanes and view adapters"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Character lanes and view adapters

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 648-686, 714-716]` — `layoutViews.ts` adapters, `PanelModel`, `PanelItem`, `LayoutSummary`, `columnCaps`, texts, `ANNOUNCE`; `BoardColumn` flags
- `[ref: SDD/Application Data Models; lines: 757-779]` — keys per view, `SwimlaneLane.count`, `SwimlaneKey`, `GroupKind`
- `[ref: SDD/Implementation Examples; lines: 880-904]` — the Board adapter, `boardKey`
- `[ref: SDD/Runtime View W1, W4, W5, W7; lines: 1019-1033, 1077-1104, 1126-1139]`
- `[ref: SDD/Complex Logic; lines: 1194-1220]` — hidden counts, distinct by path, texts
- `[ref: SDD/Implementation Gotchas; lines: 1567-1597]` — unknown keys, `GroupKind` consumers
- `[ref: PRD/Feature 8; Character swimlanes business rules 1-4]`
- Mockups C2a, C2b, C3, C5a–c, C6, C7a, C8a/b, T1a, P1, P2 (texts, row flags, reasons)
- Code: `src/workspace/workspaceModel.ts` (`SwimlaneKey` :469, `swimlaneModel` :501, `laneKeysFor` :610,
  `swimlaneGrid` :658-688, `plotlineModel` :167, `plotgridModelFromScope` :421, `SceneRow.characters` :43),
  `src/workspace/boardGrouping.ts` (`BoardColumn` :46-72), `src/workspace/renderTimeline.ts` lane class
  mapping (:168), `src/workspace/renderPlotlines.ts` and `renderNavigator.ts` `dotColor`

**Key Decisions**:
- **ADR-1**: adapters only call `applyLayout` and reshape; models stay unchanged except the Character
  branch and the lane count.
- **ADR-4**: `boardKey()` is the only way to get a Board column's layout key (`unknown:` prefix for role
  `unknown`); Timeline keys are `SwimlaneLane.key` under the swimlane key; Plotgrid
  `plotline:`/`unresolved:` + `Link.name`; Plotlines `Group.key`.
- Every count shown is `new Set(scenes.map(s => s.file.path)).size`, never `scenes.length`.
- `PanelItem.canToggle`/`canUp`/`canDown` and `columnCaps` come from `setHidden`/`moveItem` returning a
  different object; no bounds logic is repeated.
- Tail rows ("No characters", "No POV", "Unassigned") have a checkbox but no move buttons (PRD F6-6;
  mockups T1a and P2 corrected 2026-12-29).

**Notes from phase 1 (drift check, 2026-12-29)** — API traps the adapters must avoid:
- Compute each subject's `reorderable` as `canReorder(view, grouping)`; test it per adapter (a Status subject that claims `reorderable: true` would make `moveItem` return a changed layout that `withLayout` then drops).
- Timeline lane subjects pass `collapsible: () => false` (`LAYOUT_FIELDS` stores no `collapsed` there), so `toggleCollapsed` refuses instead of returning a change that never persists.
- Callers of `withLayout` pass `laid.natural` as `naturalOrder`, never the display order.
- `LaidItem.collapsible` exists (T1.2 decision); `layoutOf` returns copies.

**Dependencies**:
- Phase 1 (T1.1 `applyLayout`, `canReorder`, `LAYOUT_FIELDS`; T1.2 `setHidden`, `moveItem`).

---

## Tasks

This phase adds the Character swimlane key to the Timeline model and the four pure adapters that turn a
model plus a layout into the renderer's input, the panel's rows and the hidden-count summary.

- [x] **T2.1 Character swimlanes in the model** `[ref: SDD/Secondary flow: Timeline lanes by Character; lines: 994-1002; PRD F8-1, F8-2, F8-3, F8-4]` `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: `[ref: SDD/Runtime View W7; lines: 1136-1139]`; `[ref: SDD/Complex Logic; lines: 1203-1213]`;
     `workspaceModel.ts` `swimlaneModel`, `laneKeysFor`, `NEUTRAL_LANE`; `schema/scene.json` `characters`.
  2. Test (RED, `test/workspace/workspaceModel.characterLanes.test.ts` NEW; MOD
     `test/workspace/workspaceModel.swimlane.test.ts`, `test/main.swimlaneBy.test.ts`,
     `test/settings/pluginSettings.test.ts`):
     - W7 Character fixture: C1 `[[Ada]], [[Bo]], [[Ada|A]]` → `character:Ada`, `character:Bo`, in the
       Ada lane once with count 1 (F8-2); `[[Ada#Intro]]` resolves to Ada; C2 `[]` and a missing field →
       `neutral` labelled "No characters", last (F8-3); C3 `[[Ghost]]` → `unresolved:Ghost`, kind
       `unresolved` (F8-3); C4 pov Ada, characters `[[Bo]]` → only `character:Bo` (F8-4);
     - lanes ordered by name, neutral last; a scene with 12 characters is in 12 lanes;
     - `SwimlaneLane.count` is the distinct-path count for every key, including the existing plotline
       branch with `[[Heist]]` + `[[Heist|H]]` (count 1; the double push in `Group.scenes` stays, parity);
     - `SWIMLANE_KEYS` is `pov, location, plotline, character`; `isSwimlaneKey("character")`;
       `normalizeTimelineSwimlaneBy` keeps a stored `character` and still drops unknown values
       (`pluginSettings`, `main.swimlaneBy`); an older stored value still opens;
     - pin `LAYOUT_FIELDS.timeline` grouping ids to `SWIMLANE_KEYS` plus `"rail"`;
     - `GroupKind` `"character"` reaches every consumer: Plotlines/Navigator `dotColor` (neutral dot,
       no change expected), the swimlane lane class mapping in `renderTimeline.ts` (a named lane).
  3. Implement: `SwimlaneKey += "character"`, `SWIMLANE_KEYS`, `GroupKind += "character"`, the neutral
     label, the Character branch of `swimlaneModel` and `laneKeysFor` (de-duplicated keys, one push per
     lane per scene), `SwimlaneLane.count`. Touch `renderTimeline.ts`/renderers only if the class
     mapping needs a case (record it in the commit body).
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T2.1 row).
  5. Success:
     - [ ] A scene appears once in the lane of each distinct listed character; the POV is not added `[ref: PRD F8-2, F8-4]`
     - [ ] "No characters" and unresolved lanes behave as for POV and plotline `[ref: PRD F8-3]`

- [x] **T2.2 Board adapter, panel model and layout texts** `[ref: SDD/Internal API Changes; lines: 648-686; PRD F1-3, F1-7, F1-8, F1-10, F2-1, F2-2, F5-1, F5-2, F6-3, F6-4, F6-5, F7-6, F11-1]` `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: `[ref: SDD/Implementation Examples; lines: 880-904]`; `[ref: SDD/Runtime View W1, W4, W5]`;
     `[ref: SDD/Complex Logic; lines: 1179-1189, 1215-1220]`; mockups C2a, C2b, C3, C5a–c, C6, C7a, C8a/b.
  2. Test (RED, `test/workspace/layoutViews.test.ts` NEW):
     - `boardKey`: role `unknown` → `unknown:<key>`; others → `key`;
     - `boardLayout` keeps every column (hidden ones flagged, not removed), order per `applyLayout`,
       `new` before `none` last; `none` collapsible, `new` not (F7-6);
     - W1 table step by step: button text, `hiddenCount`, `hiddenScenes` distinct (S2, S3, S5), chip
       text and its absence when the hidden columns hold no scene (F5-1, F5-2);
     - W4: Status rows have no `position`, `canUp = canDown = false`, `orderNote` "The order follows the
       scene FileClass."; Act rows move, `new`/`none` stay last (F6-4, F6-5); first Up and last movable
       Down false (F6-3);
     - W5: a stored `status:outline` hide does not hide the unknown `status:outline` column; hiding the
       unknown one stores `unknown:status:outline` (F2-1);
     - fixed rows: shown, `canToggle` false, `whyNot` "Keeps clearing a field by drag" / "Keeps creating
       a group reachable", no move (F2-2, P3); last shown value column: `canToggle` false, `whyNot`
       "At least one stays visible" (F1-8); flag "not in the list" on unknown rows;
     - empty scope under Status: rows for every stage with count 0; a model with no items: empty rows,
       `isDefault` true (F1-10, F1-7);
     - `columnCaps`: Hide absent for fixed, disabled with the reason in the title for the last shown;
       Move absent (`showMove` false) for Status and fixed; Move left/right from
       `moveItem(..., skipHidden = true)`; Collapse/Expand per `collapsible` (F11-1, P7);
     - texts: `buttonText` "Columns · 2 hidden" / label "Columns, 2 hidden", no count at 0; `chipText`
       singular and plural; `noteText` lanes and groups singular and plural; every `ANNOUNCE` entry
       (hidden, shown, moved "Act 2 moved to position 1 of 4", all shown, reset, collapsed, expanded,
       dropped "Dropped in Draft, collapsed").
  3. Implement: `BoardColumn.hidden?`/`collapsed?` in `src/workspace/boardGrouping.ts` (never set by
     `boardModel`); create `src/workspace/layoutViews.ts` with `boardKey`, `boardLayout`, the panel
     builder, `summarise`, `columnCaps`, `ColumnMenuCaps` (type imported by T3.3), `buttonText`,
     `chipText`, `noteText`, `ANNOUNCE`.
  4. Validate: suite green; existing `boardGrouping` tests unchanged (parity); lint, typecheck,
     typecheck:test clean; mutation-check per the README table (T2.2 row).
  5. Success:
     - [ ] One producer for row flags and menu caps, both derived from the Phase 1 mutations `[ref: SDD/Responsibility matrix F1-8]`
     - [ ] Every user-visible layout text lives in `layoutViews.ts` `[ref: SDD/System-Wide Patterns; i18n]`

- [x] **T2.3 Lane, Plotgrid and group adapters with distinct counts** `[ref: SDD/Internal API Changes; lines: 672-677; PRD F3-1, F3-2, F3-6, F3-7, F4-9, F4-11, F5-3, F5-4, F6-6, F8-5]` `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Runtime View W7; lines: 1126-1135]`; `[ref: SDD/Complex Logic; lines: 1194-1213]`;
     mockups T1a, P1, P2.
  2. Test (RED, `test/workspace/layoutViews.test.ts`, new `describe` blocks):
     - `laneLayout`: eight POV lanes, five hidden → three lanes in `grid`, "Lanes · 5 hidden" (F3-1);
       `neutral` and `unresolved:` lanes listed and hideable, `neutral` a tail item, last (F3-2, F6-6);
       W7 table: "1 scene only in a hidden lane", then "2 scenes only in hidden lanes" with P1 counted
       once; a scene still shown in another lane not counted (F5-3); hiding the last shown lane refused;
       Character lanes use their own grouping key (F8-5);
     - the Heist case: `[[Heist]]` + `[[Heist|H]]` → row count 1, note total 1;
     - `plotgridLayout`: columns filtered and ordered, rows untouched; unresolved column (`path === ""`)
       keyed `unresolved:<name>`, flagged, hideable, counted in `hiddenCount` (F3-6); `hiddenScenes` not
       computed (F5-4); empty plotline column listed with count 0;
     - `groupLayout`: hidden groups removed, `unassigned` tail and last; "N scenes only in hidden groups"
       counts scenes whose groups are all hidden (F3-7, F5-3); a collapsed group is still listed and
       counts in no hidden total (F4-11);
     - rename case (F4-9): a stored hide of `plotline:Heist` (lanes, Plotgrid, Plotlines) and of
       `character:Ada` (Character lanes); after the note is renamed, the model yields the new key: the
       renamed item is shown, unhidden, in natural order among the unmentioned items, the stale entry
       is not counted in `hiddenCount`, and no error is raised;
     - tail rows (`neutral`, `unassigned`) have no `position` and `canUp = canDown = false`;
     - panel titles and nouns per view ("Timeline lanes", "Plotgrid columns", "Plotlines groups").
  3. Implement: `laneLayout`, `plotgridLayout`, `groupLayout` and the distinct-scene summaries in
     `src/workspace/layoutViews.ts`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T2.3 row).
  5. Success:
     - [ ] Every hidden total counts distinct scenes `[ref: PRD Business Rule 9]`
     - [ ] Each plotline view keeps its own keys and choices `[ref: PRD F4-4]`

- [x] **T2.4 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, typecheck:test, build. Compare panel texts, reasons and counts
    against mockups C2a, C2b, C3, C6, C7a, C8a/b, T1a, P1, P2 (string level). Check every T2.x mutation result is in its commit body.

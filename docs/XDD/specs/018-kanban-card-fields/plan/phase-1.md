---
title: "Phase 1: Scene data and card model"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Scene data and card model

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 274-378]`
- `[ref: SDD/Implementation Examples; lines: 379-443]` (cardPeople trace, mapper additions, cardAnnouncement)
- `[ref: SDD/Architecture Decisions ADR-1, ADR-2; lines: 552-604]`
- `[ref: SDD/Implementation Gotchas; lines: 647-656]`
- `src/workspace/sceneMapper.ts`, `src/workspace/workspaceModel.ts` (l.24-55, `laneKeysFor` l.585-600)
- `test/__mocks__/obsidian.ts` (frontmatterLinks with `displayText`, l.2750)

**Key Decisions**:
- ADR-1: `Link.name` stays the basename (grouping/lane key). New optional `Link.label` holds the link's
  display text only when it differs from the link text. `SceneRow.subtitle` is a trimmed string, "" when absent.
- ADR-1: `pov` comes from `pov` or `pov.N` keys: the first that resolves, else the first entry, else null.
- ADR-2: `cardPeople` and `cardAnnouncement` are pure, DOM-free functions in `workspaceModel.ts`.

**Dependencies**:
- None.

---

## Tasks

Gives every scene row what the card needs (subtitle, display labels, POV from a list) and decides, in
pure functions, who a card shows and what it announces.

- [x] **T1.1 SceneRow carries subtitle, link labels and a POV from a list** `[activity: domain-modeling]`

  1. Prime: SDD mapper example and ADR-1 `[ref: SDD/Implementation Examples; lines: 379-443]`; `mapSceneRow`
  2. Test: `mapSceneRow` — `subtitle` read and trimmed, "" for missing/non-string; `[[Mara Stoneway|Mara]]`
     gives `name "Mara Stoneway"`, `label "Mara"`; `[[Mara Stoneway]]` gives no `label`; `label` works for
     `pov`, `location` and each `characters` entry; `pov` as a list (`pov.0`, `pov.1`) takes the first
     resolvable entry, falls back to the first unresolved one; grouping keys unchanged (`laneKeysFor` with a
     labelled POV still yields `pov:Mara Stoneway`).
  3. Implement: `Link.label?`, `SceneRow.subtitle` in `workspaceModel.ts`; mapper changes in
     `sceneMapper.ts`; add `subtitle: ""` to every `SceneRow` builder in tests (`rg -l "beatPath:" test`).
  4. Validate: `npm test`, `npm run typecheck`, `npm run typecheck:test`; mutation-check each new test
     (e.g. drop the `displayText !== link` guard; read only key `pov`).
  5. Success: display names and list POVs available to the card `[ref: PRD/F2 AC-6]`, `[ref: PRD/F2 Edge: pov list]`;
     subtitle available `[ref: PRD/F1 AC-1, AC-3]`; lanes unchanged `[ref: SDD/ADR-1]`

- [x] **T1.2 cardPeople and linkText** `[activity: domain-modeling]`

  1. Prime: SDD cardPeople trace (K4a) `[ref: SDD/Implementation Examples; lines: 379-443]`
  2. Test: POV first; others in stored order; POV in `characters` (same path, other label) not repeated;
     duplicate character shown once; unresolved compared by name; cap 3 with POV → 2 others shown, rest
     hidden; cap 3 without POV → 3 shown; no POV and no characters → empty; `linkText` = label ?? name;
     the K4a trace yields shown `[Jonas, Elke]`, hidden `[Tomas, Captain Vell]`.
  3. Implement: `cardPeople`, `CardPeople`, `linkText` in `workspaceModel.ts`.
  4. Validate: unit tests; mutation-check (off-by-one in `room`, drop dedupe, compare by name for resolved).
  5. Success: `[ref: PRD/F2 AC-1, AC-2, AC-3, AC-5]`; `[ref: PRD/F2 Rules 1-4, 6]`

- [x] **T1.3 cardAnnouncement** `[activity: domain-modeling]`

  1. Prime: SDD cardAnnouncement example and mockup K8 `[ref: SDD/Implementation Examples]`
  2. Test: full card equals the K8 string exactly; no POV → "… — draft. With Jonas Kell. …"; hidden people
     are included; labels used; each missing part left out with no empty label; nothing set → today's
     label (`"Interlude — idea"`), no status → `"… — no status"`.
  3. Implement: `cardAnnouncement(scene, statusLabel)` in `workspaceModel.ts` using `cardPeople` + `linkText`.
  4. Validate: unit tests; mutation-check (drop hidden people; leave a trailing separator).
  5. Success: `[ref: PRD/F6 AC-1, AC-2]`

- [x] **T1.4 Phase Validation** `[activity: validate]`

  - Run all Phase 1 tests and the full suite. Typecheck (`typecheck`, `typecheck:test`), lint. Verify
    `Link.name` untouched for grouping (swimlane and plotgrid suites green without edits beyond builders).

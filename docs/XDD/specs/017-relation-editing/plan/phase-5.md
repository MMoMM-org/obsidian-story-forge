---
title: "Phase 5: Touch, docs and end-to-end validation"
status: in_progress
version: "1.0"
phase: 5
---

# Phase 5: Touch, docs and end-to-end validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/User Interface & UX; lines: 660-692]`
- `[ref: SDD/Quality Requirements; lines: 781-793]`
- `[ref: SDD/Acceptance Criteria F6, F7; lines: 794-847]`
- `styles.css` (`.sf-ed-chip*` l.4533-4580, `.sf-inspector-chip*` l.2428-2460)
- `docs/anvil.md`, `docs/workbench.md`, `docs/undo.md`, `docs/gap-analysis.md` (G13 l.405-424, G14 l.426-449), `docs/views-and-integration.md` (l.55-56, 62-64, 85)
- `docs/live-testing.md`, `test/live/flows.ts` (`editorFieldNames`, `editField`), `test/live/*.test.ts`
- `mockups.html` K8

**Key Decisions**:
- F6 is Should: touch rules apply on `body.is-phone` / `(hover: none)`; × and add ≥ 32 px, non-overlapping.
- Docs describe behaviour per surface (Anvil immediate, Workbench Save); stale add-on statements are corrected, not deleted silently.

**Dependencies**:
- Phases 1–4.

---

## Tasks

Makes chips usable by touch, documents the feature, and proves the journeys end to end.

- [x] **T5.1 Chip styles: touch, unresolved, Workbench row** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: mockups K3 (Save under chips), K5 (unresolved), K8 (phone), K9 (kind label) `[ref: SDD/User Interface & UX]`
  2. Test: stylelint passes; a jsdom test asserts the classes the CSS targets are emitted (unresolved, kind label, chip row in the Inspector); visual check in the live run (T5.4).
  3. Implement: `styles.css` — unresolved chip (dashed, muted), suggestion kind label, Inspector chip row and Save placement, `.is-phone`/`@media (hover: none)` sizes (≥ 32 px tap targets, no overlap), Obsidian CSS variables only.
  4. Validate: `npm run lint` (stylelint); build.
  5. Success: × and add visible and tappable without hover `[ref: PRD/F6 AC-1, AC-2]`; `[ref: mockups K5, K8]`

- [x] **T5.2 User docs and stale-doc fixes** `[activity: documentation]` `[parallel: true]`

  1. Prime: PRD F7; `research.md` §8 stale list
  2. Test: doc review against the PRD: each guide names add, remove, suggestions (kind + folders), unresolved links, Save (Workbench) vs immediate (Anvil), undo; `rg` finds no remaining "metadata-menu/meta-bind" as the editing path and no "G14 … still open".
  3. Implement: update `docs/workbench.md`, `docs/anvil.md`, `docs/undo.md` (Workbench chip saves are one step); mark G13 delivered and G14 closed in `docs/gap-analysis.md`; correct `docs/views-and-integration.md` l.55-56, 62-64, 85; README feature list; reference #18.
  4. Validate: links resolve; English only; lint (markdown where configured).
  5. Success: docs match behaviour `[ref: PRD/F7 AC-1, AC-2]`

- [x] **T5.3 Integration coverage** `[activity: testing]`

  1. Prime: `test/integration/degradationMatrix.test.ts`, `fileclass-tiers.test.ts`, `test/undo/endToEnd.test.ts`
  2. Test: chip editing on mobile cells of the degradation matrix (Platform mutable in the mock) — editor opens, chips edit, suggestions attach; tier 2/3 notes: list fields editable with all-notes suggestions; undo end-to-end: Workbench chip Save undone/redone in one step, Anvil add undone in one step; stale `fc-scene` (`plotlines: Multi`) still yields link chips with plotline suggestions.
  3. Implement: test additions only (fix defects found under the deviation protocol).
  4. Validate: full `npm test`; mutation-check each new integration test.
  5. Success: no regression; F1/F2/F5 hold across tiers and platforms `[ref: SDD/Quality Requirements]`

- [x] **T5.4 Live journey (desktop + emulated mobile)** `[activity: testing]`

  1. Prime: `docs/live-testing.md`; existing journeys `test/live/codexSections.test.ts`, `tagChange.test.ts`; `flows.ts`
  2. Test: `test/live/relationEditing.test.ts` on a copy of `test/StoryForge` — Workbench: Scene 5 edit mode, add Tobias Ferro to `characters` via suggestion (↓ Enter), Save, file holds the link, undo reverts in one step; free text "Captain Vell" → unresolved chip; Anvil: object `owner` via suggestion writes immediately; check that Escape closes an open suggestion list first and a second Escape drops the entry box (T3.1 tracks "listing" without a public open state); check that a ↓+Enter pick adds exactly one chip (no second free-text add — T2.2 guards the double add by keyboard-event identity, unverified live); repeat the Workbench part with `emulateMobile(true)` (one launch per device), screenshots for K3, K5, K8.
  3. Implement: journey + flows helpers (`chipNames`, `addChipViaSuggestion`, `saveField`).
  4. Validate: `npm run test:live` green on the user's machine; screenshots compared against mockups K3/K5/K7/K8.
  5. Success: journeys from the PRD work in real Obsidian `[ref: PRD/Tracking Requirements: Live journey]`

- [ ] **T5.5 Final Validation** `[activity: validate]`

  - `npm run build`, `npm test`, `typecheck`, `typecheck:test`, `lint`, `schema:check` green. Every PRD acceptance criterion traced to a passing test (traceability table in `plan/README.md`). Mutation-check summary reported. Spec README finalized; issue #18 referenced in the PR.

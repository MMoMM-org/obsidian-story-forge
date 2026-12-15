---
title: "Phase 5: Touch, docs and end-to-end validation"
status: completed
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

- [x] **T5.5 Final Validation** `[activity: validate]`

  - `npm run build`, `npm test`, `typecheck`, `typecheck:test`, `lint`, `schema:check` green. Every PRD acceptance criterion traced to a passing test (traceability table in `plan/README.md`). Mutation-check summary reported. Spec README finalized; issue #18 referenced in the PR.

## Validation record (2026-12-15)

- Suite gate (T5.5): `npm test` 315 files, 6382 passed; `npm run build`, `typecheck`, `typecheck:test`,
  `lint` (eslint + stylelint), `schema:check` (0 errors, 0 warnings) all green.
- Traceability: 36 PRD acceptance criteria (F1–F7) in `plan/README.md` › Acceptance criteria traceability.
  34 are covered by passing tests. F7 AC-1/AC-2 are documentation, checked by review and `rg`.
  F6 AC-3 is partly covered: tap selection is tested, but the popover above the on-screen keyboard is
  manual only (GAP).
- Mutation checks, T5.1 touch CSS: a negative margin on the ×, dropping the 32 px minimum sizes, and
  re-keying the touch rules on `body.is-phone` each fail `test/styles/chipTouchStyles.test.ts`.
- Mutation checks, T5.3 integration: each new integration test was mutation-checked against the behaviour
  it guards. These are the chip test in every degradation-matrix cell (mobile included), the tier-2/3 link
  list in the Anvil and the Workbench (`fileclass-tiers`), the `endToEnd` "Anvil chips" and "Workbench
  chips" cells, and the stale `fc-scene` (`plotlines: Multi`) in the Workbench and the Anvil.
- T5.4 live journey (`test/live/relationEditing.test.ts`). The first run with trusted CDP keys found three
  real defects, each fixed with a mutation-checked unit test:
  - Obsidian's keymap swallowed ↑/↓ for an open popover, so ↓ Enter added the typed text
    (`ArrowPick` now listens in capture on the field's window, 4ecc394).
  - The Escape that drops the entry box was not default-prevented, so the workspace stole focus and
    the phone drawer closed (ee7b74e).
  - The touch layer did not apply under desktop mobile emulation, which sets `is-mobile`/`is-tablet`
    but not `is-phone` (6f0c2ba).

  The second and third runs narrowed the remaining helper issues (chip `data-sf-link` is the link text,
  761150d). The final run is 13/13 on desktop and phone (`results-2026-12-15T15-44-47.log`).
- New tests in T5.5, each mutation-checked (mutation applied, test fails, restored):
  - `linkCandidates` "reads the entity tags on every call" (F2 AC-9): `ScopingService` snapshots the
    tags at construction → fails.
  - `chipEditor` "asks resolves again on the next draw" and `linkCandidates` "asks the vault on every
    call" (F3 AC-3): memoising `resolves` per value in either → the matching test fails.
  - `workbenchChips` "plotlines through the shipped fc-scene" (F5 AC-1..AC-3): retargeting `plotlines` to
    `character` in `generatedRelationTargets.ts` → the suggestions fail. Storing a pick without brackets
    → the written value fails.
- Follow-up: the K8a/K5a phone screenshots frame the top of the Workbench, so the characters row is below
  the fold. The tap-target sizes are verified by measurement in the live log (`tapTargets`,
  `tapTargetProblems` = []), not by the screenshot. Scrolling the row into view before capture is open.

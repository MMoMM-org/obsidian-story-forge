---
title: "Phase 4: Workbench chip editing"
status: completed
version: "1.0"
phase: 4
---

# Phase 4: Workbench chip editing

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Application Data Models; lines: 446-465]` (`InspectorField`, `ChipSpec`, `FieldState` semantics)
- `[ref: SDD/Complex Logic: Inspector chip draft; lines: 609-626]`
- `[ref: SDD/Error Handling; lines: 597-608]`
- `[ref: SDD/ADR-7; lines: 763-770]`
- `src/inspector/InspectorController.ts` (state machine l.57-84, `_buildRow` l.401-417, read-only chips l.497-604, affordances l.607-660, listeners l.673-727, `_commitField` l.733-788, `isBusy` l.294-299, refresh l.319-360)
- `src/inspector/inspectorFieldsFromModel.ts`, `src/inspector/editableFields.ts`, `src/views/SidebarView.ts` (l.381, 528, 1945-1962)
- `mockups.html` K1–K6, K9 (P3: Save under the chip row)

**Key Decisions**:
- ADR-7: chip changes set the field's draft; Save writes once; Retry, undo probe, outside-change protection and discard-on-leave are the existing machinery.
- Single link drafts `values[0] ?? null`; `""`/missing normalise to `null` for the clean check.
- Read-only rule unchanged: non-string lists, maps, `type`.

**Dependencies**:
- Phase 3 (T3.1 `chipEditor`), Phase 2 (T2.1 source).

---

## Tasks

Enables relation and list editing in the Workbench edit mode with the draft + Save model.

- [x] **T4.1 Workbench field specs carry chips** `[activity: domain-modeling]`

  1. Prime: `inspectorSpec`, `specFor`, `isScalarEditable` `[ref: SDD/Application Data Models; lines: 446-465]`
  2. Test: `test/inspector/inspectorFieldsFromModel.test.ts` additions — `File` → `chips {link:true,max:1,targets}`; `MultiFile` → `{link:true}`; `Multi` → `{link:false}`; `readOnly` → `fixed`, no chips; `Media` stays text, no chips; `isChipEditable` true exactly when `chips` is set; writer spec types unchanged (`relation`/`list`).
  3. Implement: `ChipSpec`, `InspectorField`, `isChipEditable`; `inspectorFieldsFromModel` returns `InspectorField[]`.
  4. Validate: unit tests; mutation-check (give `Media` chips → test fails; drop `max` → test fails); lint; typecheck.
  5. Success: every relation/list field of every shipped kind is marked chip-editable `[ref: PRD/F1 AC-1, AC-2, AC-3, AC-10]`

- [x] **T4.2 Inspector chip draft** `[activity: frontend-ui]`

  1. Prime: algorithm and traced example `[ref: SDD/Complex Logic; lines: 609-626]`; error table `[ref: SDD/Error Handling; lines: 597-608]`; mockups K3/K4 (P3)
  2. Test: `test/inspector/InspectorController.chips.test.ts` — edit mode renders `chipEditor` for chip fields; add/remove marks the field dirty, label marker + Save under the chips, **zero** `processFrontMatter` calls; restoring the original list returns to clean; Save → one `commit` with the full list (single: scalar / `null`), status saved, one undo step; `owner: ""` + add + remove → clean (traced example); write failure keeps the draft chips, shows "Your edits are kept." and Retry, Retry writes; `isBusy` returns `draft` while dirty (undo refused); outside change while dirty leaves the draft (ADR-42), while clean redraws with the new chips; re-render / note switch / edit mode off discards the draft without writing; a non-edit-mode read-only list renders aliases and headings via `wikilinkText` (`[[A|b]]` shows `b`, resolves `A`); unresolved chips use the shared unresolved look.
  3. Implement: `_buildRow` routes `isChipEditable` fields to a new `_renderChipField` using `renderChipEditor`, setting `draftValue`/status through `draftMatches` and `_updateFieldAffordances` (Save placed under the chip row); replace the local link regex in `_renderRelationChip`/`_renderListChips` with `wikilinkText`; `render(..., seams?)` accepts `LinkEditingSeams`.
  4. Validate: unit tests; mutation-check (commit on every chip change → zero-writes test fails; skip normalisation → traced clean test fails; drop draft protection → outside-change test fails); lint; typecheck; typecheck:test.
  5. Success: draft + Save, one write, one step, discard on leave, Retry on failure `[ref: PRD/F1 AC-4..AC-9, AC-11]`; alias fix in the Workbench `[ref: PRD/F4 AC-1, AC-2]`; `[ref: mockups K3, K4, K6]`

- [x] **T4.3 Sidebar wiring** `[activity: frontend-ui]`

  1. Prime: `SidebarView` inspector model/render (l.1945-1962), probe registration (l.528) `[ref: SDD/Runtime View; lines: 556-596]`
  2. Test: `test/integration/write-back-fan-out.test.ts` (or a new `workbenchChips.integration.test.ts`) — on a reference-vault scene in edit mode: `pov` suggestions are characters only, `characters` excludes already linked, `related` on lore offers four kinds with labels; folder scope change applies to the next query; Save writes and the Anvil/Codex panels pick up the change.
  3. Implement: `SidebarView` builds the model with `GENERATED_RELATION_TARGETS` and passes the `LinkEditingSeams` from a shared `LinkCandidateSource` (same construction as the Anvil — one factory, no duplicated wiring).
  4. Validate: integration tests; mutation-check (omit seams → suggestion test fails); lint; typecheck.
  5. Success: Workbench suggestions match the Anvil's `[ref: PRD/F2 AC-1..AC-5, AC-9]`; `[ref: mockups K2, K9]`

- [x] **T4.4 Phase Validation** `[activity: validate]`

  - Run all Phase 4 tests and the full suite (inspector, undo, integration). Verify against SDD ADR-7 and mockups K1–K6, K9. Lint, typecheck, typecheck:test. Report mutation checks.

## Validation record (2026-12-15)

- Suite gate: 312 files, 6312 passed, 1 skipped — no new failures vs. baseline 9df29aa; typecheck, typecheck:test, lint clean.
- Mutation checks (implementer reports + one reviewer run in an isolated copy, each restored): T4.1 Media chips / drop max / drop targets / link always true / ignore readOnly / isChipEditable always true; T4.2 write on every chip change, skip normalisation, drop draft protection, no label marker, Save not under chips, suggestions on free rows, no resolves, basename instead of alias, old regex, single link drafting a list, no row lookup, read-only guard removed; K3 pending always false/true, occurrence 0, no refresh after commit / outside change; T4.3 omit seams (5/5 integration tests fail, confirmed by reviewer), omit targets, frozen scope; coverage follow-up: toggleEditMode keeps/saves draft, max gate removed, verbatim save broken, view-mode click writes, view-mode heading regex.
- Drift: PASS (WARNs 1–3, 5, 7 closed by 75b5ffa, 3e931e9; finding 8 `isReadOnly` naming left as-is, unused in src).
- Behaviour change noted: a field declared `Input` holding a list of strings is now editable free chips in the Workbench (was read-only text chips), consistent with the Anvil (drift finding 6).

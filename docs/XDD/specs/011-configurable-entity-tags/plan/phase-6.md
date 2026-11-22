---
title: "Phase 6: Undo journal v2"
status: in_progress
version: "1.0"
phase: 6
---

# Phase 6: Undo journal v2

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Data Storage Changes/undo-journal.json v2; lines: 454-472]`
- `[ref: SDD/Complex Logic/Undo/redo of a tokens entry; lines: 707-722]`
- `[ref: SDD/Error Handling; lines: 678-687]` (undo of a rename)
- `[ref: SDD/ADR-63, ADR-64, ADR-65]`
- `docs/XDD/specs/009-undo-journal/solution.md` (ADR-45 capture inside the write callback, ADR-46 overwrite policy)

**Key Decisions**:
- ADR-63: kind-tagged entries `field | tokens | setting | managed`; v1 files load as `overwrite` steps of `field` entries; an older build reading v2 discards history (accepted).
- ADR-64: per-step `policy`; the rename step is built explicitly and is not cut by the 10 s group timeout.
- ADR-65: the completion notice's Undo button is bound to the step id; if a newer step is on top it says "Undo the later change first".
- CON-6: the journal holds tag tokens and hashes, never note bodies.

**Dependencies**:
- Phase 2. Independent of Phases 3, 4, 5, 7.

---

## Tasks

Lets the journal record and reverse token edits, setting changes and managed files as one step.

- [x] **T6.1 Journal types and store v2** `[activity: data-architecture]` `[parallel: true]`

  1. Prime: `src/undo/journalTypes.ts`, `journalStore.ts`, `undoJournal.ts`; gotcha "journalStore validation is strict"
  2. Test: v1 file loads as `overwrite` steps of `field` entries and is saved back as v2; v2 round-trips all four entry kinds; malformed entries are dropped per entry, not per file; caps (16 KB/value, 1 MiB/file) still apply and `managed.text` counts toward them; `beginStep({ policy, label })` / `commitStep()` build one explicit step that the group timeout does not split; an uncommitted step is not persisted
  3. Implement: Tagged union, `FILE_VERSION 2`, v1 reader, explicit step API
  4. Validate: Unit tests pass; mutation-check the v1 upgrade
  5. Success: `[ref: SDD/AC F6, item 3]`; `[ref: SDD/ADR-63, ADR-64]`

- [x] **T6.2 Applying entries with `skip-changed`** `[activity: backend-api]`

  1. Prime: Complex Logic tokens algorithm; Error Handling undo rules
  2. Test: `tokens` undo applies edits back to front and verifies `beforeHash`; current hash ≠ `afterHash` → skipped and named; redo maps offsets to the BEFORE text; per note, undo applies `tokens` before `field`, redo `field` before `tokens`; `field` in a `skip-changed` step skipped if current ≠ `after`; `managed` skipped if file checksum ≠ the record's current `instanceChecksum`, otherwise text and record restored; `setting` restored via `registry.set` only if current = `after`; skipped entries leave the step; `overwrite` steps behave as in spec 009
  3. Implement: Entry appliers in `undoJournal.ts`; registry and stores injected
  4. Validate: Unit tests pass; a rename-then-undo fixture leaves untouched notes byte-identical (hash-verified)
  5. Success: `[ref: PRD/F6-AC1]`, `[ref: PRD/F6-AC2]`, `[ref: PRD/F6-AC3]`; `[ref: SDD/Quality Requirements]` (reliability)

- [x] **T6.3 Step label and notice Undo button** `[activity: frontend-ui]`

  1. Prime: `src/undo/stepLabel.ts`, `undoNotice.ts`, `undoControls.ts`, `wireUndoJournal.ts`; mockups E5/E6 (labels only; layout waits for Phase 1 sign-off)
  2. Test: `retag` label renders "Change the character tag to cast"; the notice's Undo undoes exactly its step id; with a newer step on top it shows "Undo the later change first" and changes nothing; the undo notice names the first five skipped notes then "and N more"; existing commands and hotkeys still undo the step
  3. Implement: Label kind, step-bound Undo action, skipped-names notice
  4. Validate: Unit tests pass; strings match signed-off mockups
  5. Success: `[ref: PRD/F6-AC2]`; `[ref: SDD/ADR-65]`

- [ ] **T6.4 Phase Validation** `[activity: validate]`

  - Run full suite and typechecks. Verify ADR-63–65 and CON-6 (no body text in any entry).

---
title: "Phase 1: Mockups and sign-off"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Mockups and sign-off

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/User Interface & UX; lines: 751-770]`
- `[ref: SDD/Constraints CON-7]`
- `[ref: PRD/Detailed Feature Specifications; lines: 176-211]`
- Previous mockup files for house style: `docs/XDD/specs/010-ship-vault-artifacts/mockups.html`, `docs/XDD/specs/009-undo-journal/mockups.html`

**Key Decisions**:
- Mockups are a gate, not a record (CLAUDE.md rule): no UI code in Phase 8 before sign-off.
- Dialog choices: **Rename in N notes** (primary), **Only change the setting**, **Cancel** (PRD F3).
- Undo is offered from the completion notice, bound to the step id (ADR-65).

**Dependencies**:
- None. Can run alongside Phase 2. Phase 8 waits for this sign-off.

---

## Tasks

Produces the signed-off HTML states every UI task in Phase 8 builds to.

- [x] **T1.1 Mockup states E1–E6** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: Read the UI section and PRD Feature 3 detailed spec `[ref: SDD/User Interface & UX; lines: 751-770]`; copy the look of `010-ship-vault-artifacts/mockups.html` (Obsidian variables, 400 px pane, light + dark)
  2. Test: Every state named in the SDD is present: E1 Entity tags group (defaults; one overridden; refusal naming the other type; "N notes still carry <old tag>" line), E2 configure panel Tag field with its "used everywhere" description, E3 dialog (rename with child tags; merge into an existing tag; no note carries the old tag; edited story file; own collections), E4 progress, E5 notice with Undo, E6 undo notice naming skipped notes; each at 400 px and in dark mode
  3. Implement: Create `docs/XDD/specs/011-configurable-entity-tags/mockups.html` with one section per state and the exact UI strings
  4. Validate: Open the file in a browser; check sentence case, no "settings" in headings, strings match PRD wording
  5. Success: All six states render in light and dark at 400 px `[ref: SDD/User Interface & UX]`; strings match PRD F3 `[ref: PRD/F3-AC1..AC9]`

- [x] **T1.2 Sign-off** `[activity: validate]`

  - Present the mockups to the user; apply requested changes; record "Mockups E1–E6 signed off" with the date in the spec README Decisions Log. Any change that alters the SDD (new state, different choice) is written back to `solution.md` before Phase 8 starts.

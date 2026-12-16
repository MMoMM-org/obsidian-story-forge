---
title: "Phase 3: Docs, integration and live validation"
status: in_progress
version: "1.0"
phase: 3
---

# Phase 3: Docs, integration and live validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Quality Requirements; lines: 604-613]`
- `[ref: SDD/Acceptance Criteria; lines: 614-634]`
- `[ref: SDD/Known Technical Issues; lines: 637-641]` (layout and clamp only verifiable live)
- `docs/anvil.md` (`## Board`, l.104), `README.md` feature list, `docs/gap-analysis.md` / `docs/storyline-analysis.md` where the Board card is described
- `docs/live-testing.md`, `test/live/flows.ts`, `test/live/relationEditing.test.ts` (pattern)
- `mockups.html` K1, K3, K4a/K4d, K5, K9, K10

**Key Decisions**:
- Docs describe the card and record the Storyline deviations (location, links, `+N` list).
- Live run: one launch per device (desktop, `emulateMobile(true)`), screenshots against the mockups.

**Dependencies**:
- Phases 1 and 2.

---

## Tasks

Documents the card, proves it with the real metadata cache and in real Obsidian, and closes the spec.

- [x] **T3.1 User docs** `[activity: documentation]` `[parallel: true]`

  1. Prime: PRD F1–F6; README decision log (deviations)
  2. Test: doc review — `docs/anvil.md` Board section names subtitle, character pills (POV first, 3, `+N`
     with hover list, click inspects), location, name clicks per `linkClickAction`, touch plain text;
     `rg` finds no doc claiming the card shows only title/status/day/words.
  3. Implement: `docs/anvil.md`, README feature list if it describes the Board; reference #33; note #4 for grouping.
  4. Validate: English only; links resolve.
  5. Success: docs match behaviour `[ref: SDD/Directory Map]`

- [x] **T3.2 Integration coverage** `[activity: testing]`

  1. Prime: `test/integration/degradationMatrix.test.ts`, AnvilView Kanban tests
  2. Test: AnvilView with the mock metadata cache and the test-vault scenes: cards show subtitle, POV,
     characters, location from real frontmatter (aliases, list POV, unresolved names); rename a referenced
     note / edit a scene → the re-rendered board shows the new name `[ref: PRD/F5 AC-4]`; a name click
     drills by default and opens with Cmd/Ctrl, no file written `[ref: PRD/F4 AC-1]`; keyboard move and
     drag still write status/order `[ref: PRD/F5 AC-2]`.
  3. Implement: tests only (defects found go through the deviation protocol).
  4. Validate: full `npm test`; mutation-check each new integration test.
  5. Success: no regression; F4/F5 hold end to end `[ref: SDD/Quality Requirements]`

- [ ] **T3.3 Live run (desktop + emulated mobile)** `[activity: testing]`

  1. Prime: `docs/live-testing.md`; existing live journeys and `flows.ts`
  2. Test: `test/live/kanbanCardFields.test.ts` on a copy of `test/StoryForge` — open the Board; every scene
     card shows the fields its scene has (6 of 6, PRD KPI); hover `+N` on a 4+ character scene opens the list,
     a name click drills/opens, nothing written; subtitle clamp at 2 lines; repeat with `emulateMobile(true)`:
     names are not links, a tap inspects; screenshots K1, K4a/K4d, K5, K9 (dark and light, K10).
  3. Implement: journey + flow helpers; test-vault scene frontmatter only if a needed case is missing
     (subtitle, 4+ characters, an unresolved name) — via the schema runbook if a template changes.
  4. Validate: `npm run test:live` green (on the user's host if the container cannot launch Obsidian);
     screenshots compared with the mockups.
  5. Success: the PRD journeys work in real Obsidian `[ref: PRD/Success Metrics]`

- [ ] **T3.4 Final Validation** `[activity: validate]`

  - `npm run build`, `npm test`, `typecheck`, `typecheck:test`, `lint`, `schema:check` green. Every PRD
    acceptance criterion traced to a passing test (traceability table in `plan/README.md`). Mutation-check
    summary recorded. Spec README finalized; PR references #33 and notes #4 for grouping.

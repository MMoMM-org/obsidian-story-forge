---
title: "Phase 9: Docs, handoff and end-to-end validation"
status: in_progress
version: "1.0"
phase: 9
---

# Phase 9: Docs, handoff and end-to-end validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Directory Map; lines: 413-420]` (docs, PRIVACY.md, handoff)
- `[ref: SDD/Quality Requirements; lines: 852-858]`
- `[ref: SDD/Acceptance Criteria; lines: 859-898]`
- `[ref: SDD/ADR-58]` (handoff to `_forge`)
- `.claude/skills/tcs-obsidian-plugin/reference/live-testing.md` (live harness)

**Key Decisions**:
- Spec 009's "undo never changes note text" is lifted for tag tokens; docs and PRIVACY say so.
- `_forge` is told about the placeholders; Story Forge does not patch `_forge`.

**Dependencies**:
- Phases 2–8.

---

## Tasks

Brings docs in line with the new behaviour and proves the feature end to end.

- [ ] **T9.1 User docs and privacy** `[activity: documentation]` `[parallel: true]`

  1. Prime: `docs/` pages named in the Directory Map; `PRIVACY.md`; undo setting text
  2. Test: No page still says the Library tag is Codex-only; undo pages say the journal may hold tag tokens and hashes (no note text); troubleshooting covers "notes still carry the old tag" and skipped notes
  3. Implement: Update getting-started, library, configuration, troubleshooting, workbench, undo, glossary, PRIVACY.md
  4. Validate: Reader test against PRD journeys
  5. Success: `[ref: SDD/Quality Requirements]` (security/privacy)

- [ ] **T9.2 Handoff to `_forge`** `[activity: documentation]` `[parallel: true]`

  - Update `docs/handoff-to-forge.md` with the `{{sf:tag.<kind>}}` placeholders, the `lore.related` disjunction and unchanged defaults. Success: `_forge` can mirror the change without reading Story Forge code `[ref: SDD/ADR-58]`.

- [ ] **T9.3 End-to-end in the test vault** `[activity: validate]`

  1. Prime: live-testing reference; `npm run test:live`
  2. Test: In `test/StoryForge`: change Character to `cast` with rename → Workbench, Anvil and Codex show characters, FileClass fields still appear in the editor, "Characters by role" lists them, notes and child tags renamed, code blocks untouched; undo → vault byte-identical except notes edited in between (named); redo; setting-only change → "still carry" count; invalid and taken tags refused
  3. Implement: Live test(s) and a screenshot per mockup state
  4. Validate: Screenshots match signed-off mockups
  5. Success: Every SDD acceptance criterion checked off `[ref: SDD/Acceptance Criteria]`

- [ ] **T9.4 Final validation** `[activity: validate]`

  - `npm test`, `npm run lint`, all typechecks, `npm run schema:check`, `npm run build`. Check every PRD AC in the plan README's mapping table. Update the spec README phase and log completion.

---
title: "Phase 4: User sections, Library list and redraw triggers"
status: completed
version: "1.0"
phase: 4
---

# Phase 4: User sections, Library list and redraw triggers

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/ADR-3, ADR-4, ADR-8; lines: 650-715]`
- `[ref: SDD/Application Data Models; lines: 433-447]`
- `src/import/{ViewImporter,ViewDefinition,importMessages,ImportPickerModal}.ts`
- `src/settings/LibrarySection.ts`, `src/library/*`, spec 008 `mockups-library.html` L2 (row pattern)
- `src/views/SidebarView.ts` (348-352, 405-437), `src/main.ts` (405-436), `src/pluginConstants.ts` (`DEBOUNCE_MS`)
- `mockups.html` C7, C8

**Key Decisions**:
- ADR-3: import accepts `sf-placement: section` only for DQL TABLE/LIST and kinds in `SCHEMA_KINDS`.
- ADR-4: Library checkbox writes `codexSections[kind].off`; *remove* deletes the record, never the note.
- ADR-8: debounce subject metadata re-render (200 ms trailing); re-render Codex on `dataview:api-ready` / `dataview:index-ready`.

**Dependencies**:
- Phase 1 (T1.3, T1.4), Phase 3 (planner and slots).

---

## Tasks

Lets writers add their own sections, manage all sections per kind, and keeps the panel correct across Dataview start-up and typing.

- [x] **T4.1 Import with section placement** `[activity: backend-api]` `[parallel: true]`

  1. Prime: importer parse order and `ImportError` messages; C8 `[ref: mockups C8]`
  2. Test: `test/import/sectionImport.test.ts` — `sf-placement: section` + `sf-kinds: location` (string) or `[location, lore]` → record `kind:"section"`, `sectionKinds`; `sf-empty` `hide` / `native` / any text; refusals with the C8 wording for DataviewJS, Bases, TASK/CALENDAR queries, unknown kind (lists known kinds from `SCHEMA_KINDS`), missing `sf-kinds`; a note without `sf-placement` imports as before.
  3. Implement: `ViewDefinition` fields; `ViewImporter` validation; `importMessages` texts; record creation.
  4. Validate: import tests and existing import suite; mutation-check (accept DataviewJS placement); lint (sentence case); typecheck.
  5. Success: `[ref: PRD/F6 AC-1..4]`

- [x] **T4.2 Library › Sections list** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `LibrarySection` row building, C7 `[ref: mockups C7]`
  2. Test: `test/settings/SectionsList.test.ts` — after Collections and Cards; one group per kind in `KIND_ORDER` order filtered to `SCHEMA_KINDS` (only kinds with sections; matches C7); row = checkbox, name, provenance, source (`view` with path in `title` / `built-in list`), ↑/↓, *remove* for imported only; ↑ disabled on first, ↓ on last; toggling writes `off` and saves; the Codex hint "N sections need Dataview." (C2, P6) gains its link to this list; moving writes `order`; remove asks inline, deletes the record, keeps the note; accessible names carry row and kind.
  3. Implement: `src/settings/SectionsList.ts`; mount from `SettingsTab.renderLibrary`; source computed with `planSections`.
  4. Validate: tests; lint; stylelint; typecheck.
  5. Success: `[ref: PRD/F7 AC-1..4]`; C7 look; C2 hint link (P6, not a PRD criterion)

- [x] **T4.3 Redraw triggers** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: SidebarView subject `changed` handler (416-420), leaf-change debounce, `dataview:api-ready` wiring in `main.ts` `[ref: SDD/ADR-8]`
  2. Test: `test/views/sectionRedraw.test.ts` — five `changed` events within 200 ms cause one re-render; `dataview:index-ready` on the Codex tab re-renders and draws view sections where native ones were; on another tab it does not; `api-ready` likewise; listeners unregistered on close (`_runCleanup`); a view-store change re-renders only after the section view-record snapshot (`sectionSources`) has refreshed, so the panel never plans from the previous records.
  3. Implement: trailing debounce for the subject re-render; register both Dataview events on the view with `registerEvent`.
  4. Validate: tests; existing SidebarView tests green (adjust only timing helpers); mutation-check (leading-edge debounce; missing index-ready listener); lint; typecheck.
  5. Success: start-up redraw `[ref: PRD/F3 AC-4]`; `[ref: SDD/ADR-8]`

- [x] **T4.4 Phase Validation** `[activity: validate]`

  - Full suite, lint, typecheck, build. Compare Library and import states with `mockups.html` C7, C8.

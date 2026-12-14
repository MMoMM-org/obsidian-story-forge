---
title: "Phase 5: Integration, documentation and live run"
status: in_progress
version: "1.0"
phase: 5
---

# Phase 5: Integration, documentation and live run

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Acceptance Criteria; lines: 726-771]`
- `[ref: SDD/Quality Requirements; lines: 716-725]`
- `[ref: PRD/Success Metrics]`
- `docs/live-testing.md`, `README.md`, `docs/views-and-integration.md`, `docs/gap-analysis.md` (G2), `docs/DESIGN.md` §3
- `test/StoryForge/sf-views/` (drafts superseded by `catalog/sections/`)

**Key Decisions**:
- Live runs are manual and never gate the build; performance is observed, not measured as a gate.

**Dependencies**:
- Phases 1–4.

---

## Tasks

Proves the feature end to end, documents it, and prepares #11 for closing.

- [ ] **T5.1 End-to-end integration suite** `[activity: testing]`

  1. Prime: SDD acceptance criteria F1–F7; existing `test/integration/*` patterns `[ref: SDD/Acceptance Criteria]`
  2. Test: `test/integration/codex-sections-e2e.test.ts` — fresh vault: load (no write) → setup with sections → Codex for location/character/scene/plotline draws views; Dataview removed → same notes natively; user section imported → appears in Library and panel, then hidden with hint without Dataview; section turned off → gone in both forms; reordered → new order; tag renamed → section notes re-tagged and still match; edited section note kept on update; Import from vault does not list story-files section notes; a Library toggle or move redraws the open Codex live; cold start with the Dataview index not ready, then `dataview:index-ready` redraws the view sections.
  3. Implement: the suite and any missing glue found by it (deviations raised first).
  4. Validate: full `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run schema:check`.
  5. Success: every SDD acceptance criterion F1–F7 covered by at least one passing test `[ref: SDD/Acceptance Criteria]`

- [ ] **T5.2 Documentation** `[activity: documentation]` `[parallel: true]`

  1. Prime: README feature list, `views-and-integration.md` view list, `gap-analysis.md` G2 row, `DESIGN.md` §3
  2. Test: docs build/lint where applicable; links resolve.
  3. Implement: README (Codex sections, how to edit a section, how to add your own with `sf-placement`/`sf-kinds`/`sf-empty`, Dataview optional); `views-and-integration.md` (sections as views, the two deviations); `gap-analysis.md` G2 marked resolved by spec 016; remove the superseded drafts from `test/StoryForge/sf-views/` (or replace them with the user-section example `events-here.md`); `docs/live-testing.md` checklist for C1–C8; Library › Sections list; import rules (`sf-placement`, `sf-kinds`, `sf-empty`, TABLE and LIST only, notes installed by story files are skipped); the picker's "Shows on …" line; the hint link opens the Library (#75: Library entry, no Sections anchor).
  4. Validate: review against PRD wording; no stale references to the drafts.
  5. Success: a writer can edit and add sections from the README alone `[ref: PRD/Value Proposition]`

- [x] **T5.4 Sections folder in Settings** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `SettingsTab.ts` `FOLDER_KEYS` and the three artifact folder controls; `docs/configuration.md` folder rows `[ref: SDD/Data Storage Changes]`
  2. Test: settings test — a fourth folder field "Sections folder" next to the other three, showing `00 Meta/Sections` by default; editing it normalises like the others and saves `sectionsFolder`; the story-files status and the setup dialog plan into the new folder.
  3. Implement: add `sectionsFolder` to the folder keys and controls; `docs/configuration.md` row.
  4. Validate: settings tests; lint (sentence case); typecheck; mutation-check (field bound to another key).
  5. Success: the sections folder is configured where the other story-files folders are (decided at the phase-2 drift check)

- [ ] **T5.3 Live run in Obsidian** `[activity: validate]`

  - With the user: run `docs/live-testing.md` C1–C8 in the dev vault with Dataview on, off, and on mobile emulation; record findings in the spec README. Check that real `dvApi.query` cells holding lists keep their links (DataArray vs plain array, T3.4 review). Also check: a Library toggle redraws the open Codex live; the Dataview-ready redraw at cold start; typing in frontmatter debounces without flicker; the hint link opens the Library; the "needs Dataview" label with Dataview off; the first view-record read is bounded (1 s). Any divergence from the signed-off mockups is raised, not silently fixed.

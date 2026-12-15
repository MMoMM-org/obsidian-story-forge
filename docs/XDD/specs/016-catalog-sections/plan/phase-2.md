---
title: "Phase 2: Shipped section views and the story-files set"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Shipped section views and the story-files set

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Implementation Examples — shipped view note; lines: 467-497]`
- `[ref: SDD/ADR-2; lines: 650-715]`
- `[ref: SDD/Directory Map; lines: 306-348]`
- `research.md` §2 (draft DQL per section), §3 (draft bugs)
- spec 010 `solution.md` (sets, planner, ADR-38 placeholders, ADR-43), spec 011 ADR-58/59 (tags)
- `scripts/schema-artifacts.mjs`, `scripts/build-artifacts.mjs`, `scripts/schema-gen.mjs`, `scripts/schema-check.mjs`
- `src/artifacts/{artifactTypes,planSetup,StoryFilesModal}.ts`
- `mockups.html` C6

**Key Decisions**:
- ADR-2: fourth set `section`, sources `catalog/sections/*.md`, placeholder `{{sf:sectionsFolder}}`, ids `section/<name>`.
- Shipped views sort scenes by `storyDay`, then name (recorded deviation); lore includes body links from any note (recorded deviation); object lists scenes only, like native.
- Only `{{sf:tag.*}}` tokens; no folder-scope token in DQL.

**Dependencies**:
- Phase 1 (T1.1 kinds, T1.3 `sectionsFolder`).

---

## Tasks

Ships the seven view notes and installs them through *Set up story files*, with update, re-tag and keep-edited behaviour inherited from spec 010/011.

- [x] **T2.1 Seven shipped section views** `[activity: content]`

  1. Prime: research §2 drafts; `catalog/scenes-with-this-note.md` as token model; schema field names in `schema/*.json` `[ref: SDD/Implementation Examples; lines: 467-497]`
  2. Test: extend the catalog field check (`test/catalog/catalogDataview.test.ts`) to `catalog/sections/`: each note has `sf-placement: section`, exactly one `sf-kinds` entry matching its file's built-in kind, engine `dataview-dql`, one TABLE or LIST block, only schema fields of the queried tag, only `{{sf:tag.*}}` tokens, no hardcoded folder or tag literal. A parity test runs each query against the reference-vault fixture through the Dataview mock's recorded results (`test/sections/shippedParity.test.ts`): same note set as the native section for one sample note per kind, except the two recorded deviations.
  3. Implement: `appears-in.md`, `scenes-here.md`, `object-appears-in.md`, `referenced-by.md`, `plotline-scenes.md`, `book-scenes.md`, `scene-plotlines.md` with an explanatory paragraph each (what it lists, delete to restore the built-in list).
  4. Validate: tests; mutation-check (a hardcoded folder or an unknown field must fail the catalog check); lint.
  5. Success: the seven sections exist as editable views `[ref: PRD/F1]`; story-day sort, pov marker, body links `[ref: PRD/F1 AC-1..3]`

- [x] **T2.2 Artifact set `section`** `[activity: build-tooling]`

  1. Prime: `ARTIFACT_SETS`, `FOLDER_PLACEHOLDERS`, `ID_PREFIX`, planner decision table, dev-vault generation `[ref: SDD/ADR-2]`
  2. Test: build-artifacts emits 7 entries `section/<name>` with placeholders; `planSetup` on a fresh vault plans 7 `create` into the `sectionsFolder`; an edited installed note is `skip-edited`; a changed source with an unedited note is `update`; a tag change produces `retag` for notes using that tag; `schema:check` verifies the dev vault's `00 Meta/Sections/`.
  3. Implement: add the set to `artifactTypes.ts` (set, folder placeholder, default folder), `schema-artifacts.mjs` (read `catalog/sections/*.md`), `build-artifacts.mjs` (prefix), `schema-gen.mjs` (write dev vault), `schema-check.mjs`; settings folder wired into planner params.
  4. Validate: `npm run schema:gen && npm run schema:check`; artifact/planner tests; `noWriteOnLoad` green; mutation-check (planner overwriting an edited section note must fail); lint; typecheck.
  5. Success: installed only on confirm `[ref: PRD/F2 AC-2,4]`; edited kept `[ref: PRD/F2 AC-3]`; re-tag `[ref: PRD/F1 AC-4]`

- [x] **T2.3 Setup dialog shows the fourth set** `[activity: frontend-ui]`

  1. Prime: `StoryFilesModal.ts`, spec 010 mockups S2, this spec's C6 `[ref: mockups C6]`
  2. Test: modal test — fresh vault lists four sets; *Codex sections* shows "7 files", folder `00 Meta/Sections`, ticked by default; opens collapsed like the other sets; expanded state shows the one-line description; unticking drops 7 from the button count; the folder field edits `sectionsFolder`.
  3. Implement: set label, description text, folder field binding.
  4. Validate: modal tests; lint (sentence case); typecheck.
  5. Success: matches C6 `[ref: PRD/F2 AC-1,2]`

- [x] **T2.4 Phase Validation** `[activity: validate]`

  - Run all Phase 2 tests and the full suite; `schema:check`; open the dev vault's `00 Meta/Sections/` notes and confirm resolved tags. Codex tab still unchanged (no consumer yet).

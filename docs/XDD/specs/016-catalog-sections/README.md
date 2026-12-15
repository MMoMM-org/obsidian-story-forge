# Specification: 016-catalog-sections

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-14 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-15 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-14 |
| solution.md | completed | Approved 2026-12-14 (ADR-1..8) |
| mockups.html | completed | C1–C8 signed off 2026-12-14 (P1–P6 accepted) |
| plan/ | completed | Incremental tier, 5 phases, 23 tasks (2026-12-14; T5.4 added at the phase-2 drift check) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-14 | Sections become views, the frame stays native (option B) | A whole-panel DQL view would lose the tile, grouped sections and reading-order trail — a regression against the Storyline reference. Header/tile, Facts and the Inspector edit mode stay native; the relation sections of each per-kind renderer become catalog view definitions. Decided with the user. |
| 2026-12-14 | Views bind to kinds via view frontmatter (e.g. `sf-kinds`, `sf-placement: section`) | Binding is part of the view definition, so a user view can add or replace a section without a release. Kinds are read from `schema/*.json`, never hardcoded. |
| 2026-12-14 | Native section renderers stay as the fallback | Zero-dependency path when Dataview is absent (issue #11 "Done when"). |
| 2026-12-14 | Per-kind section order and visibility live in `data.json` | Operational UI state, not story data (CLAUDE.md invariant). |
| 2026-12-14 | Scope narrowed after research: collection sections stay native | In production the Library's collection sections (`collectionSections.ts`, spec 008 P6) already draw every character/location/object/lore link, honouring Library order, the per-collection Workbench switch and folder scope — DQL would have to hardcode all of that. View candidates are the reverse scene lists (character Appears in, location Scenes here, object Appears in, lore Referenced by, plotline/book Scenes) and scene Plotlines. See `research.md` §1–2. |
| 2026-12-14 | Section views are DQL-only | DQL is consent-free (ConsentGate 4c), mobile-safe, runs no arbitrary code per note switch, has no write affordances. `dataviewjs`/`bases` are refused for section placement. |
| 2026-12-14 | Section views are catalog entries installed as vault notes, via "Set up story files" (4th set) | User's proposal. Reuses the existing user-initiated install path (token resolution, records, re-tag), keeps `noWriteOnLoad`, and renders from vault notes as the DQL engine already does — no in-memory render path from the bundled index. Installed notes are editable without drift (DQL has no checksum gate), which is the point: change a panel by editing a note. |
| 2026-12-14 | Each section view is a Library row | Enable/disable per section in the Library; user-imported views with section placement join the same list. |
| 2026-12-14 | Fallback per section | Not installed, disabled or Dataview absent → that section draws natively. A user section with no native counterpart is hidden, with one panel-level hint. |
| 2026-12-14 | Links in section output keep Workbench behaviour | Dataview `a.internal-link` clicks are intercepted so they drill in and honour the link-click setting. |
| 2026-12-14 | `sf-empty: hide \| "<text>"`; count in the section header | Replaces Dataview's "No results to show" and keeps native parity. |
| 2026-12-14 | No folder scope for DQL sections (for now) | Native backlinks are not folder-scoped either; a DQL scope token is later work. |
| 2026-12-14 | Parity only | Richer variants (facts per linked character, the full `world` chain) are later. |
| 2026-12-14 | Kind list generated from `schema/*.json` | Generated module (the `generatedUiHints` pattern); `character-fantasy` binds as `character`. |
| 2026-12-14 | Deviation: scene lists sort by `storyDay` | Native sorts by basename/vault order; `storyDay` is what spec 008 phase 7 chose for views. Recorded per the Storyline-fidelity rule. |
| 2026-12-14 | Deviation: object/lore lists include body links from any note (narrowed to lore, see the T2.1 row below) | DQL `[[]]` cannot restrict body links to scenes as the native fuzzy rule does; slightly more hits. Accepted. |
| 2026-12-14 | Deviation narrowed to lore (T2.1) | The SDD's object query `FROM [[]] AND #scene` keeps scenes only, so object *Appears in* matches native exactly (parity test). Only lore *Referenced by* lists text links from any note. PRD F1 AC-3, SDD criteria and phase 2 aligned. |
| 2026-12-14 | Old install records read with the default `sectionsFolder` (T2.2) | Records written before the fourth set lack the new folder param; dropping them would turn every installed file into "Already there". A present non-string value still drops the record. |
| 2026-12-14 | `renderArtifacts` reads `catalog/sections/` beside the schema dir (T2.2) | Section views are catalog content, not schema output; a fixture `--schema` still gets the repo's sections. A minimal fourth dialog card landed with T2.2 so confirm installs sections; T2.3 owns its description, C6 look and modal tests. |
| 2026-12-14 | C6: the Codex sections card opens collapsed on a fresh vault (T2.3) | C6 draws it expanded to show the expanded state; its caption keeps spec 010's dialog unchanged, where every card opens collapsed. The description shows once the card is expanded. |
| 2026-12-14 | Drafts in `test/StoryForge/sf-views/` are rewritten into `catalog/` | They hardcode folders, and `characters-in-scene.md` queries the wrong direction. |
| 2026-12-14 | PRD approved, mockups C1–C8 signed off; P1–P6 accepted | P1 view label with note path on hover; P2 scene lists as Scene · Day · Status table, scene Plotlines as list; P3 skeleton while loading; P4 folder `00 Meta/Sections`; P5 Sections list on the Library page after Collections and Cards; P6 hint "N sections need Dataview." |
| 2026-12-14 | SDD approved, ADR-1..8 confirmed | ADR-1 query-then-draw (`dvApi.query`, no `execute`) is the main change against the research assumption; it removes Component leaks, link routing and count/empty gaps. |
| 2026-12-14 | Decomposition tier: Incremental | Classifier recommended Incremental (7 new components in the Building Block View; 7 Must-have features, 27 acceptance criteria). Accepted. |
| 2026-12-14 | Model tier: hard | Classifier recommended hard (novel_pattern=true: "Dataview computes, Story Forge draws"; adr_count=8; high_risks=0). Accepted. |
| 2026-12-14 | Phase 1 complete; drift check "Good"; spec updated | Commits 9868add, 933b1ea, b63da35, 168af82; suite 5805/5805 (baseline 5750, none failing). Drift fixes applied to the spec, not the code: kind types are `SchemaKind`; `SCHEMA_KINDS` is the vocabulary (alphabetical file order), display order comes from `KIND_ORDER` (phase-4 T4.2 wording aligned with mockup C7); blank `sf-empty` text reads as "native"; section rows typed `unknown` (Dataview Literal). |
| 2026-12-14 | Parity test runs a DQL subset evaluator (T2.1) | `test/helpers/dqlEvaluator.ts` evaluates the shipped queries against the reference vault and feeds the Dataview mock, instead of hand-recorded results: recorded results cannot catch a wrong field or a reversed direction. It throws on syntax outside the subset and mirrors Dataview's `contains`/`econtains` semantics (verified against upstream `functions.ts`). |
| 2026-12-14 | Sections folder also editable in Settings (phase-2 drift check, user decision) | `sectionsFolder` was editable only in the setup dialog, unlike the other three folders. New task T5.4 adds the field and the `docs/configuration.md` row. |
| 2026-12-14 | Phase 2 complete; drift check "Good" after fixes | Commits 04d6b91, 4a4d80e (fix: lore kind column by exact tag), 7a06387, 3001470, 6fa4a4c (notice and status name the fourth set); suite 5864/5864 with build (baseline 5805 after phase 1, none failing); `schema:check` PASS; dev vault `00 Meta/Sections/` resolves tags; Codex tab unchanged. Spec texts aligned (research §2/§7, SDD econtains and old-record notes, T5.4 added). |
| 2026-12-14 | LIST view sections draw native link rows, not a bulleted list (T3.4, user decision) | Mockups C1 (*Events here*) and C3 (*Plotlines*) draw `ul > li`; native rows keep the look and behaviour identical to the built-in lists (F5), so switching Dataview on or off changes nothing visible. Also: the P1 label is "View" in the DOM (sentence-case lint) shown lowercase via CSS; the `title` path sits on every view-sourced header; classes use the plan's `sf-` names. |
| 2026-12-14 | Section skeleton reuses the shared shimmer (T3.4 review) | Its sizing is scoped to `.sf-sec-body[aria-busy="true"]` so the sidebar skeletons stay intact; the mockup's flat fill becomes the shimmer the panel already uses. Live-run check (T5.3): confirm real `dvApi.query` cells arrive as plain arrays, not `DataArray` proxies (links inside a proxy would print as text). |
| 2026-12-14 | T3.5 spec updates | `fillKindSections` takes a sixth `SectionRunner` (query function + Dataview value helpers) because `PanelDeps` has no `app`; a missing user view note reads "Dataview: The view note <path> is missing." through the shared error slot; the C2 hint's Library link is added with the Library › Sections list in T4.2. View records reach the synchronous planner through a snapshot (`sectionSources.ts`) refreshed on every store write; `onload` awaits its first read. |
| 2026-12-14 | T3.5 review: no redraw on Dataview ready waived to T4.3 | Readiness is sampled per render, so at startup the panel stays native (user sections hidden behind the hint) until the next render; T4.3 adds the `dataview:index-ready` / `api-ready` redraw and now also orders the view-store re-render after the section snapshot refresh. |
| 2026-12-14 | C4c empty text keeps the native wording (phase-3 drift check) | Mockup C4c shows "No scenes yet." for plotline *Scenes*; the registry carries the native "No scenes in this plotline yet." / "No scenes in this book yet." so a native-empty view reads exactly like the built-in list. |
| 2026-12-14 | Phase 3 complete; drift check: no FAIL, doc gaps closed, code hardened | Commits 803e6cd, f25d104, 0eaa0b2, 37d76e1, 3bfce58, 3e6221e, d93a0ef, fc89eb5 (DataArray cells keep links; first view-record read bounded to 1 s). Suite 6047/6047 with build (phase-2 baseline 5864, none failing); lint, typecheck, `schema:check` clean; panel snapshots unchanged without views. |
| 2026-12-14 | Import from vault skips notes installed by story files (T4.1, user decision) | Shipped section notes carry `sf-view: true`; importing one would duplicate its built-in section. The vault scan excludes paths held by artifact records; the shipped notes keep `sf-view`. |
| 2026-12-14 | Import picker and success text for sections (T4.1, user decision; no mockup) | A section candidate shows "Shows on location and lore notes. Change this in Library › Sections." instead of the collection *Shows in* block; success reads "Imported X. It is in Library › Sections and shows on location and lore notes." C8 refusal texts are verbatim; Bases/TASK/CALENDAR/missing-kind refusals follow C8's style. |
| 2026-12-14 | Library › Sections details (T4.2) | Mounted in `SettingsTab.renderLibrary` after Cards (where the Library page is assembled); an extra source label "needs Dataview" for a user section while Dataview is off (C7 has no such state); one group per kind, so no "(scene)" suffixes; "Remove" capitalised like the collection rows; "+ Import from vault…" add row as in C7. The hint link opens the Library through the existing settings opener (#75 limits it to the Library entry, not the Sections anchor). |
| 2026-12-14 | Live Codex redraw on settings save and section changes (T4.3; F7 AC-2/3) | The open Codex redraws when the section snapshot refreshes or settings are saved, keyed by a signature of section records plus `codexSections`, Codex tab only, through `_onSubjectChanged` (protected fields owe the redraw). `saveSettings` signals in a `finally`, so a failed write still redraws: panels read the in-memory settings. Only the subject `changed` redraw is debounced (200 ms); the editor absorbs changes immediately. |
| 2026-12-14 | "needs Dataview" source label approved as a deviation from C7 (user decision) | C7 has no state for a user section while Dataview is off; the row reads "needs Dataview" instead of "view" or "built-in list". F7 AC-1 widened to name it. |
| 2026-12-14 | Importer accepts only TABLE and LIST (phase-4 drift check, user decision) | An allowlist replaces the TASK/CALENDAR denylist, so any other query type is refused with the C8 wording instead of failing at draw time. |
| 2026-12-14 | Remove also scrubs `codexSections` (T4.2) | Removing an imported section drops its id from every kind's `order` and `off`, so a re-import starts clean. The label is capitalised "Remove" like the collection rows (C7 shows lowercase). |
| 2026-12-14 | Mutation checks for T4.1 to T4.3 run | All mutations were killed; two that first survived led to stronger tests. Details are in the task reports. |
| 2026-12-14 | Phase 4 complete; drift check: no FAIL, spec aligned, importer allowlist | Commits 95380f2, f1edfba, 030a86b, 6714145, 7f88439, 69bf23f, 814d07b, a7a56df, 1dbea60, e5abd51. Suite 6152/6152 with build (phase-3 baseline 6047, none failing); lint, typecheck, `schema:check` clean. C7/C8 compared: recorded deviations only. |
| 2026-12-14 | T5.2: example section `timeline-here.md`, drafts removed | The plan named `events-here.md`, but the schema has no event field; the example is a location TABLE of scenes (When, POV, sorted by story day) and hard-codes `#manuscript/scene` because user sections get no tag tokens. The spec-004 drafts and their test (`test/import/curatedViews.test.ts`) are removed; `characters-in-scene.md` and `scene-debug-dvjs.md` stay as fixtures for other tests (query direction fixed). |
| 2026-12-15 | T5.3 live run 1 (Obsidian 1.15.0, Dataview): 14 of 16 green; empty cells drew a literal `\-` | C1a/C1b failed: the Day of *A Message in Salt* (`storyDay: null`) drew Dataview's `renderNullAs` setting as text, a literal `\-`, where Dataview's own tables show `-`. Fixed: an empty value draws the setting with its markdown escapes read. The mockup shows no empty cell, so this matches Dataview rather than diverging from a signed-off state. C2a failed only because it reuses C1's scene list. All other checks passed, including the debounce (one redraw 535 ms after the first of six edits), mobile, import and the Library redraw. |
| 2026-12-15 | T5.3 live run 2: 15 of 15 green; phase 5 complete | `results-2026-12-15T07-58-41.log`, Obsidian 1.15.0 with Dataview. The empty-cell fix (0980b7d) holds; debounce: one redraw 529 ms after the first of six edits. The nine harness assumptions (follow, index readiness, plugin disable, GROUP BY links, native order, hidden Back, Library highlight, debounce timing, mobile reload) all held. Manual items left in `docs/live-testing.md`: skeleton and missing states, a cold start, a slow view read, a real mobile device, looking at screenshots. Suite 6129/6129, lint and both typechecks clean. |
| 2026-12-15 | Final validation: built-in sections read `sf-empty` from their installed note | The comparison check found that signed-off mockups C4a/C4b (plotline *Scenes* hidden, or "Not woven in yet.") could not happen: built-ins were always planned with `empty: "native"`, and the SDD limited `sectionEmpty` to user sections. User decision: implement, not record a deviation. `planSections` gains `viewEmpty(path)`; a built-in drawn from its installed note takes that note's `sf-empty`, and a natively drawn one keeps its native text. The parse rule is shared as `readSfEmpty` (importer and engine). SDD, README and live-testing C4b updated. |
| 2026-12-15 | Manual live checks deferred to PR review | User decision. Not walked before the PR: C5a skeleton, C5c missing state, a true cold start (X1), the slow first read (X6), mobile with Dataview off (X7), Cmd/Ctrl-click (C1d, mock-tested only), looking at screenshots. They stay unticked in `docs/live-testing.md` and are walked during PR review. |
| 2026-12-15 | Implementation complete | Branch `feat/016-catalog-sections` (#11), PR to follow: 5 phases, 23 tasks; shipped section views (`catalog/sections/`, fourth story-files set), query-then-draw Codex sections with native fallback, user sections, Library › Sections, redraw triggers; suite 6132/6132, live run 15/15. |

## Context

Issue #11 (gap G2, epic #9): the `_forge` note-scoped views (Characters-in-scene, Locations-in-scene, …)
were meant to prove the "views as data" substrate but shipped as TypeScript renderers
(`src/panel/renderers/*.ts`, dispatched from `src/panel/renderPanel.ts`). Spec 008 made the catalog
carry Dataview views and shipped one note-scoped view (`catalog/scenes-with-this-note.md`), but only as
its own Workbench tab. Draft note-scoped view definitions existed in `test/StoryForge/sf-views/` (superseded by `catalog/sections/`; removed in T5.2).

Done when: the note-scoped sections ship as catalog view definitions, the native renderers remain the
fallback when Dataview is absent, and changing what a panel shows is a view edit, not a release.

---
*This file is managed by the xdd-meta skill.*

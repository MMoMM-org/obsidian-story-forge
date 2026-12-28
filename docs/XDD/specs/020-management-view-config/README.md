# Specification: 020-management-view-config

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-21 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-28 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-21, v1.1 2026-12-26: 6 features (4 Must, 2 Should), 25 acceptance criteria; F5 default corrected to Plotline (SDD ADR-6); stale markers fixed |
| solution.md | completed | v1.3 approved 2026-12-26: validation + re-check findings applied; ADR-1–9 confirmed |
| mockups.html | completed | M1–M10 signed off 2026-12-26, P1–P6 as recommended; M7e and amended M7c acknowledged 2026-12-26 |
| plan/ | completed | 2026-12-26: 5 phases, 18 tasks (7 parallel); validated, fixes applied |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-21 | Spec scaffolded for #15 | Remaining G3 scope after spec 019 (#4) delivered Kanban Group by: status vocabulary, visible columns/lanes, scope per management view |
| 2026-12-21 | Research: Agent Team mode, four perspectives (requirements, technical, integration, UX) | Findings in `research.md`; security/performance skipped (plugin-internal configuration) |
| 2026-12-21 | Spec 020 = status vocabulary end-to-end; visible columns/lanes and bars for Plotgrid/Plotlines go to a follow-up spec under #15 | Keeps one coherent change; the vocabulary is the prerequisite the column work builds on |
| 2026-12-21 | Vocabulary source = scene FileClass `status` valuesList at runtime, fallback `STATUS_VOCAB` | One source: editor already reads the FileClass; a settings copy would drift (one fact, one place) |
| 2026-12-21 | Vocabulary maintained in the FileClass only; the plugin reads, never writes it | No new write path; Metadata Menu or text edits are honoured |
| 2026-12-21 | "Scope" = view settings remembered per scope key (book/plotline/vault) like `boardGroupBy`; folder scope (015) stays the outer bound; no scope pinning | Pinning collides with ADR-0004's open "active version" question (#3) |
| 2026-12-21 | Unknown status values get their own marked column per value, after the vocabulary columns | Prevents silent value loss on drag (019 ADR-3 deletes the key on "No …"); deviation from Storyline to be recorded |
| 2026-12-21 | Renaming/removing a used status writes nothing | Frontmatter is truth; old values surface as unknown columns and move by drag |
| 2026-12-21 | One colour system (theme variables), known `_forge` names keep their colour, custom names neutral; "counts as written" = setting "from status X on" (default `revised`) | Removes the dot/badge mismatch and the stray `written`; order comes from the FileClass |
| 2026-12-21 | All vocabulary columns drawn even when empty; unknown-value columns only when occupied | Keeps drop targets (today's behaviour); deviation from Storyline (hides unused) to be recorded |
| 2026-12-21 | Storyline read: unknown values get own columns there too (match); deviations recorded in requirements.md Competitive Analysis: list from FileClass, drops into unknown columns refused, empty stages drawn, threshold instead of per-stage flag, exact-case match | Epic #24: deviations must be decisions |
| 2026-12-21 | PRD approved; SDD deferred to a later session | User choice: finalize PRD now |
| 2026-12-21 | SDD written from existing research (no new research round) | User choice; research.md and the approved PRD were enough, plus a targeted code read |
| 2026-12-21 | Scene FileClass = the one whose tagNames claims the scene entity tag; first `status` with values along its chain, base first; else `_forge` six (SDD ADR-1) | Same rule as the editor's tag claim and chain; alternatives "fc-scene fallback" and "fixed fc-scene" rejected |
| 2026-12-21 | Swimlane default stays Plotline; PRD F5 corrected from POV (SDD ADR-6) | The PRD's "POV, as today" was wrong: the code defaults to plotline (`AnvilView.ts:807`) |
| 2026-12-21 | Navigator redraws on FileClass change and on a threshold change (SDD ADR-4) | PRD F1 "without a restart"; `_onFileClassesChanged` and `saveSettings` did not redraw it |
| 2026-12-21 | SDD ADR-2/3/5/7/8 confirmed: unknown column role via grouping table, one stage colour system on theme variables, global `writtenFrom`, drawn "Scene stages" row, list `status` takes first entry | See solution.md Architecture Decisions |
| 2026-12-26 | Mockups M1–M10 signed off, P1–P6 as recommended | P1 badge = coloured dot + muted text: coloured text fails WCAG AA in the light theme (cyan 2.3, green 2.6, orange 2.95); P3 Plotgrid cells take the stage colour; P2/P4/P5/P6 as drawn |
| 2026-12-26 | Navigator tally label in list order, then values not in the list by name (M6) | Same order as the Board's columns; added to the SDD (`orderedTally`) |
| 2026-12-26 | Spec validation (Agent Team: completeness, consistency, alignment, coverage): Critical — 8 FAILs, ~30 WARNs, ambiguity ~1.5 % | Findings applied in SDD v1.2; see the rows below for the user decisions |
| 2026-12-26 | A drop is checked against the list in force when it ends: `KanbanDeps.stages` live getter, target role from the DOM (SDD ADR-9) | The interaction handler keeps the strategy from the drag's start render, so a stale value could be written; cancelling drags on re-render rejected |
| 2026-12-26 | Scene FileClass = first by path claiming the scene tag, else first by path claiming a scene note's folder; others named in settings (SDD ADR-1 amended) | Same order as the editor (tag, then filesPaths); path order makes the choice deterministic |
| 2026-12-26 | The first `status` declaration along the chain decides, as in the editor; no values / wrong type / values from a note or query → built-in with a reason (SDD ADR-1 amended) | Editor and views can never disagree; values notes/queries are a recorded limitation |
| 2026-12-26 | Numbers and booleans in `status` are shown as text; a list takes its first usable entry (SDD ADR-8 amended) | PRD: no stage a scene holds is hidden |
| 2026-12-26 | Mockup state M7e added (folder claim, several claimants, unreadable values source, amended "no FileClass" text) | New texts the amended ADR-1 needs; awaiting acknowledgement before coding |
| 2026-12-26 | M7e and the amended M7c text acknowledged as drawn | User sign-off of the texts the amended ADR-1 needs |
| 2026-12-26 | Re-check of SDD v1.2: all 8 FAILs fixed; 1 new FAIL (live drop check not limited to Status) + 11 WARNs, applied in v1.3 | Live check goes through `GROUPINGS[groupBy].isKnown`; `classesIn` sorted by path so the editor picks the same claimant; badge keeps `sf-tl-st` base class; honest perf note |
| 2026-12-26 | SDD v1.3 approved; decomposition next | User choice: quick re-check, then approve |
| 2026-12-26 | Decomposition tier: Incremental | Classifier recommended Incremental (feature; 4 Must features, 25 PRD criteria; 2 new components: sceneStages.ts, sceneStagesRows.ts; no parallel markers). Accepted. |
| 2026-12-26 | Model tier: hard | Classifier recommended hard (novel_pattern=true: derived vocabulary, one stage style helper, live drop check; high_risks=1; adr_count=9). Accepted. |
| 2026-12-26 | Plan written: 5 phases (stage list/values/styles → Board → Timeline/Plotgrid/Navigator → settings → integration/live/docs) | Incremental tier; each task keeps build and suite green, typecheck:test in every Validate |
| 2026-12-26 | Plan validation: 3 FAILs (suite/compile red between tasks; T3.1∥T3.3 both edit AnvilView) + 9 WARNs, all applied | Badge tests re-pointed in T1.4; minimal caller updates in T2.1; T3.3 sequenced after T3.1; unlisted KanbanDeps/FileClassSource fakes and settingsGroups test named |
| 2026-12-26 | Implementation Phase 2 (Board) complete: suite 6991 passed, 0 failing; drift none | T2.3 asserts the Timeline/Plotgrid redraw only, their badge classes moved to T3.1 (renderers take stages there) |
| 2026-12-26 | Implementation Phase 3 (Timeline, Plotgrid, Navigator, swimlane key) complete: suite 7038 passed, 0 failing; drift none | Recorded refinements: Plotgrid cell aria drops an empty half (no label when both empty); cell badge display:block for the ellipsis; `_onFileClassesChanged` redraws only the Navigator body while that tab is selected (editor rebuilds per draw); `_saveOperational` warns once per failed save for the swimlane key and boardGroupBy |
| 2026-12-27 | T4.1: `StageSource` fileclass variant gains `sceneTag` | The claimant source line ("…, which claims the tag **<tag>**") needs the tag; additive, SDD interface synced |
| 2026-12-27 | Implementation Phase 4 (Scene stages settings) complete: suite 7072 passed, 0 failing; drift none (texts match M7a–M7e) | Live run (T5.2) to confirm the fallback note does not stack across redraws (relies on `Setting.setDesc` clearing) |
| 2026-12-27 | T5.3 tdd-guardian BLOCK overridden by the user: docs-only, review-checked | The repo has no docs-content tests; an rg sweep for the old fixed-six wording plus a reviewer checking each required topic replaces a test file |
| 2026-12-28 | T5.2 live run on the host: 7/7 passed (desktop and phone); screenshots M1b–M9b compared with the mockups | The case shipped as its own file `test/live/sceneStages.test.ts` instead of inside `test/live/kanban.ts` (refinement, plan text synced). Phone captures now scroll their subject after the device metrics (`CaptureRequest.reveal`). The M7a light capture failed twice on the theme switch (tooling flake; the M7a assertion passed, the dark shot and the first run's light shot show the state). Not covered live: the not-allowed cursor, a real-phone touch drag, a live drop onto No status |
| 2026-12-28 | Implementation Phase 5 (integration, live run, docs) complete; T5.4: suite 7160 passed in 346 files, 0 failing; typecheck, typecheck:test, lint, build, schema:check clean; drift minor (plan wording only) | Acceptance trace in plan/README.md: 34 criteria, each with a test (F3 themes and the No status drop partly, by eye and at the writer). Mutation record per task in plan/README.md; four survivors are recorded as harmless or advisory (T2.3 `_writeNewChapter` stages, T3.2 else-exclusivity, T3.3 `hasOwnProperty` guard, T5.2 live cases) |
| 2026-12-28 | Implementation complete | Branch spec/020-management-view-config (5c8e7d4), 5 phases; new: sceneStages, sceneStagesRows, stageStyle/appendStatusBadge, writtenFrom + timelineSwimlaneBy settings; suite 7160 passed; live run 7/7; docs updated (#15) |

## Context

Issue #15 (gap G3, `docs/gap-analysis.md` §2.A): the `status` vocabulary, grouping key,
visible columns/lanes and scope of the management views (Timeline, Kanban, Plotgrid,
Plotlines, Navigator) are compile-time constants. Spec 019 made the Kanban grouping
key configurable (#4). This spec covers what is left. Management views stay
opinionated surfaces (extensibility contract); configuration, not user-authored views.
Weigh Longform (ADR-0004) on any order/structure change.

---
*This file is managed by the xdd-meta skill.*

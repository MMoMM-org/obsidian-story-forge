# Specification: 020-management-view-config

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-21 |
| **Current Phase** | SDD |
| **Decomposition tier** | {{DECOMPOSITION_TIER}} |
| **Model tier** | {{MODEL_TIER}} |
| **Last Updated** | 2026-12-26 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-21: 6 features (4 Must, 2 Should), 25 acceptance criteria; F5 default corrected to Plotline (SDD ADR-6) |
| solution.md | in_progress | Draft v1.1: ADR-1–8 confirmed; synced to the signed-off mockups 2026-12-26 |
| mockups.html | completed | M1–M10 signed off 2026-12-26, P1–P6 as recommended |
| plan/ | pending | |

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

## Context

Issue #15 (gap G3, `docs/gap-analysis.md` §2.A): the `status` vocabulary, grouping key,
visible columns/lanes and scope of the management views (Timeline, Kanban, Plotgrid,
Plotlines, Navigator) are compile-time constants. Spec 019 made the Kanban grouping
key configurable (#4). This spec covers what is left. Management views stay
opinionated surfaces (extensibility contract); configuration, not user-authored views.
Weigh Longform (ADR-0004) on any order/structure change.

---
*This file is managed by the xdd-meta skill.*

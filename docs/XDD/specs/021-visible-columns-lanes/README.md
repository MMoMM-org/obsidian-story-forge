# Specification: 021-visible-columns-lanes

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-28 |
| **Current Phase** | SDD |
| **Decomposition tier** | {{DECOMPOSITION_TIER}} |
| **Model tier** | {{MODEL_TIER}} |
| **Last Updated** | 2026-12-29 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-29: 12 features (10 Must, 1 Should, 1 Could), 74 acceptance criteria; reviewed and revised once |
| solution.md | pending | |
| plan/ | pending | |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-28 | Spec scaffolded for #147 (#15 part 2) | Spec 020 moved visible columns/lanes and the Plotgrid/Plotlines bars to a follow-up spec (020 decision 2026-12-21) |
| 2026-12-29 | Research: Agent Team mode, four perspectives (requirements, technical, integration, UX) | Findings in `research.md`; security/performance skipped (display-only operational state) |
| 2026-12-29 | "Bars" = control bars for Plotgrid and Plotlines, hosting the new control | All four researchers' reading; the word appears only in spec 020's notes. Not a feature of its own |
| 2026-12-29 | Scope: hide, collapse and reorder in all four views (Board, Timeline, Plotgrid, Plotlines) | User choice over the recommended hide-only + Board collapse; one shared checklist control |
| 2026-12-29 | Status columns are never reordered in the plugin; reorder applies to every other grouping | Spec 020: the FileClass is the only place the stage order is kept; a second order would diverge from the Navigator tally and "counts as written from" |
| 2026-12-29 | Hide, collapse and order are saved per scope and per grouping in data.json; defaults are not stored | Spec 019/020 precedent (`boardGroupBy`, `timelineSwimlaneBy`); display-only operational state, never in frontmatter, never in the undo journal |
| 2026-12-29 | "No …" and "+ New" columns stay fixed; unknown-stage columns can be hidden; the last visible column cannot be hidden | Keeps clearing a field by drag (spec 019) and creating a group always reachable |
| 2026-12-29 | Each plotline view (Timeline lanes, Plotgrid columns, Plotlines groups) keeps its own choices | Simpler to reason about; one checklist per view |
| 2026-12-29 | Timeline gets "Character" as a swimlane key in 021 | User choice; closes the gap to Storyline's lane options (POV, character, location, plotline) |
| 2026-12-29 | Hiding/reordering columns is our extension: Storyline has none | Recorded deviation (reference model); Storyline README read, source not |
| 2026-12-29 | Grouping by other FileClass Select fields filed as #148, outside 021 | #124 is card fields, not grouping; the work had no owner |
| 2026-12-29 | Collapse: new collapse-to-strip on the Board; the existing Timeline and Plotlines section collapse is now saved per scope too; no Plotgrid collapse | PRD review: a collapsed Plotgrid column is hiding by another name; today's collapse (CollapseStore) lasts only until the Anvil closes |
| 2026-12-29 | Kept from the research: Board column header menu (Should), "Reset all view layouts" in settings (Could), the last-visible rule in every view | User confirmed after the PRD review flagged them as research-derived |
| 2026-12-29 | PRD approved; next phase SDD | User approval after one review round (89 → 74 ACs, two factual fixes) |

## Context

Part 2 of #15 (G3 in `docs/gap-analysis.md`), tracked as #147. Spec 020 shipped the scene status
vocabulary from the FileClass (0.10.0). Scope candidates: hide, collapse or reorder Board columns;
choose Timeline lanes; choose Plotgrid columns; choose Plotlines groups; bars for Plotgrid and
Plotlines. Out of scope by earlier decisions: pinning a view's scope (ADR-0004 / #3), groupings
from other FileClass Select fields (#124). Mockups are a gate; Storyline is the reference model.

---
*This file is managed by the xdd-meta skill.*

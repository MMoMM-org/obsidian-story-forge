# Specification: 019-kanban-group-by

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-17 |
| **Current Phase** | Initialization |
| **Decomposition tier** | {{DECOMPOSITION_TIER}} |
| **Model tier** | {{MODEL_TIER}} |
| **Last Updated** | 2026-12-17 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | pending | |
| solution.md | pending | |
| research.md | pending | |
| plan/ | pending | |
| mockups.html | pending | Sign-off required before code |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-17 | Spec scaffolded for #4 | User picked #4 after spec 018 (#33) and #105 merged. Part of epic #24 (Storyline fidelity). UI change, so mockups need sign-off before code. Card rule K7a/K7b (former spec 018 F7) moves here. |

## Context

Issue #4: the Board groups only by `status` (`kanbanModel(rows, STATUS_VOCAB)` in `AnvilView._renderKanban`), with drag → `status`+`order` write-back. Storyline's Board has a Group by: Act (default) | Chapter | Status | POV, plus the user's own dropdown/multi-select scene fields (`BoardView.ts`, setting `lastBoardGroupBy`); a drop into another column writes that field.

Scope to refine: which groupings we take, a grouping strategy in place of the status-only model, the choice remembered per scope (like the Timeline swimlane key, ADR-20), what a drop writes per grouping or whether a grouping is read-only (acts are derived from beat/position), and the card rule from spec 018 (grouped by POV → no `POV:` pill; grouped by location → no 📍 line; mockups K7a/K7b in `../018-kanban-card-fields/mockups.html`).

---
*This file is managed by the xdd-meta skill.*

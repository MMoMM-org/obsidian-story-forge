# Specification: 022-board-insertion-line

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-30 |
| **Current Phase** | SDD |
| **Decomposition tier** | {{DECOMPOSITION_TIER}} |
| **Model tier** | {{MODEL_TIER}} |
| **Last Updated** | 2027-01-02 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | 6 Must features, 38 ACs; approved 2026-12-30, tightened 2027-01-02 |
| solution.md | completed | 12 ADRs confirmed 2027-01-02; resolver in boardSlot.ts, point to both calls, in-flow line |
| plan/ | pending | |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-30 | Spec 022 created for #34 (part of epic #24) on branch spec/022-board-insertion-line | The user chose #34 over #148, #124 and #41 as the next spec after the spec 021 follow-ups |
| 2026-12-30 | Start with the PRD; research in Standard mode (parallel one-shot agents) | User choice (recommended): narrower scope than spec 021, one view and one behaviour |
| 2026-12-30 | Research done (technical, UX, requirements), kept in research.md | Three parallel passes; conflicts listed in research.md §4 |
| 2026-12-30 | Drop rule: nearest gap by card midpoint (top half = before, bottom half = after; a gap between cards lands there), one pure resolver for the line and the drop | User choice (recommended). Changes today's "before the card under the pointer, else end" rule (the 4 px gap appended to the end; a card could not move down one slot by a drop on its neighbour). Recorded as a behaviour change; drop matrices are updated on purpose |
| 2026-12-30 | Keyboard: no change in spec 022; ←/→ keep appending and "position n of n" stays the keyboard indicator; a follow-up issue covers in-column reorder with Alt+↑/↓ (filed as #164) | User choice (recommended): a lift/drop mode or vertical moves are a second keyboard model with their own mockups |
| 2026-12-30 | Same-slot hover: no line, the column outline only; a same-slot drop writes nothing and adds no undo entry | User choice (recommended; the UX pass): a line promises a change. The requirements pass proposed a muted line |
| 2026-12-30 | Auto-scroll while dragging and touch drag are out of scope; the live run verifies touch drag; follow-up issues for auto-scroll (filed as #165) and any touch-drag bug | User choice (recommended): keeps 022 to the line; touch drag has never been tested and is probably cancelled as a pan |
| 2026-12-30 | The line is our own design, not a Storyline deviation | Storyline's visual drop indicator is not documented in the repo; spec 007 mockup S74 had a drop line (2 px accent with a dot) that was never built |
| 2026-12-30 | PRD approved; mockups next, then the SDD | User choice (recommended). Open at sign-off: header drop = top or end, line style |
| 2027-01-02 | Mockups signed off with P1–P7 as recommended | P1 header drop = column top (today: end); P2 line 3 px + 8 px dot + 1 px halo, phone 4 px + 12 px; P3 ghost opposite the line (desktop ≥ 12 px, phone 56 px above the finger), a change to today's desktop ghost, new AC F1-10; P4 ≥ 2 screen px at any zoom (F6-4); P5 a column's whole box is its drop area (F1-6); P6 no new touch cue for refused columns; P7 own place = three zones (Rule 8) |
| 2027-01-02 | PRD tightened after the mockups | F1-2..F1-6 "unless it is the card's own place"; F1-7 hint text only where a column has one; the outline is on the column body (F1-8); F1-10 added; Open Questions closed. 38 ACs |
| 2027-01-02 | SDD approach: in-flow line element in the column body; the pointer point goes to onDragOver and computeDrop, both resolve with one pure resolver; onDragOver returns the line's screen y for the ghost | User choice (recommended) over a fixed overlay, a cached slot and a fixed CSS ghost offset |
| 2027-01-02 | ADR-1..ADR-12 confirmed (solution.md) | Zoom-constant screen px; Esc cancels an armed drag (window blur not added); card hover suppressed while dragging via body class sf-drag-active (a look change); shared test helper, files migrated where their drop tests are rewritten; ghost height measured at arm, touch = pointerType "touch" |
| 2027-01-02 | Fix in 022: a card without `order` dropped on its own place no longer writes an order (isSamePlace, ADR-4) | Found in SDD research (placeInColumn.ts:43 same-slot shortcut needs a non-null order); F3-1 requires no write |
| 2027-01-02 | Esc during a drag is new behaviour (ADR-10) | SDD research found no Esc handling in interactionHandler.ts; F5-1 needs it |

## Context

Issue #34: while a card is dragged on the Board, the only feedback is the card under the pointer
being highlighted. A card can only be dropped onto another card, and where it ends up in the
column is not visible: the drop target comes from `elementFromPoint` on pointer up
(`src/workspace/interactionHandler.ts`, ADR-15), so the position is resolved only after the drop.

Proposal from the issue: while a drag is armed, show a horizontal insertion line between two cards
(and at the top or end of a column, including an empty one) at the position the drop will use.
The line follows the pointer, and dropping places the card exactly there. Keyboard moves get the
same indicator, so both paths follow one rule.

Constraints carried in: mockups are a gate (sign-off before code); Storyline's board is the
reference model (deviations recorded); story data stays in frontmatter (`status`, `order` via
`processFrontMatter`, with undo); weigh Longform (ADR-0004) on any order change; spec 021's
collapsed strips and hidden columns stay drop-consistent.

---
*This file is managed by the xdd-meta skill.*

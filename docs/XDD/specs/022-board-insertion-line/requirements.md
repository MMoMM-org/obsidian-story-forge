---
title: "Board insertion line while dragging"
status: complete
version: "1.0"
---

# Product Requirements Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Problem statement is specific and measurable
- [x] Every feature has testable acceptance criteria (Gherkin format)
- [x] No contradictions between sections

### QUALITY CHECKS (Should Pass)

- [ ] Problem is validated by evidence (not assumptions) — evidence is the code and the issue author's live walk; there is no usage data (see Assumptions)
- [x] Context → Problem → Solution flow makes sense
- [x] Every persona has at least one user journey
- [x] All MoSCoW categories addressed (Must/Should/Could/Won't)
- [x] Every metric has corresponding tracking events
- [x] No feature redundancy (check for duplicates)
- [x] No technical implementation details included
- [x] A new team member could understand this PRD

---

## Product Overview

### Vision

A writer dragging a scene card on the Board sees exactly where it will land before letting go, and
it lands there.

### Problem Statement

The Board (Anvil › Board) is a write-capable view: dropping a card writes the scene's grouped field
(status, act, chapter, POV or location) and its `order` to the note's frontmatter. While a card is
dragged, the only feedback is the outline of the column under the pointer and the hover border of
the card under it. Where the card ends up inside the column is decided only after release, by a rule
nobody can see:

- A drop on any part of a card inserts the dragged card **before** it, even on the card's lower half.
- A drop in the 4 px gap between two cards, on the header or on the column's padding **appends to
  the end**, although it looks like "between those two".
- A card cannot be moved down one place by dropping it on the card below it: that writes nothing.

The consequence is wrong drops, undo and retry, on a view that changes notes. Found in the spec 009
live walk (`docs/live-testing.md`), deferred by specs 019 and 021 to #34. An insertion indicator was
designed once (spec 007 mockup S74) and never built.

### Value Proposition

The writer no longer guesses: one visible line says where the scene goes, and the drop goes there.
Nothing about what is written changes (the same fields, the same order values, one undo step), so the
writer gains certainty without learning a new model. This is a trust fix, not a new capability:
every position is already reachable today, only invisibly.

## User Personas

### Primary Persona: Planning writer (desktop, pointer)
- **Demographics:** Fiction writer using Obsidian on a desktop or laptop with a mouse or trackpad;
  comfortable with the Board; plans books of 10–60 scenes per column view.
- **Goals:** Shape the structure by moving scenes between and within columns ("this scene goes
  between those two"), with each move landing where intended.
- **Pain Points:** Cards are tall (subtitle, character pills, location), so the lower half of a card
  silently means "before it"; drops in gaps go to the end; moving a scene down one place needs a drop
  two cards below. Every miss costs an undo and a retry.

### Secondary Personas

**Phone writer (touch).** Uses Obsidian on a phone in short sessions, mostly to move a scene to
another stage, sometimes to reorder. A finger hides what is under it and there is no hover, so any
indicator must stay visible next to the finger. Touch drag itself has never been verified (see
Assumptions); this spec makes the line readable on a phone but does not change how a touch drag
starts.

**Keyboard and screen-reader writer.** Never uses a pointer. Moves a focused card with ←/→ into the
neighbouring column, where it lands at the end, and hears "Moved <scene> to <column>, position n of
n". This spec keeps that behaviour unchanged (decided 2026-12-30); the persona is listed so that the
line stays invisible to assistive technology and the spoken position stays the keyboard's
indicator. In-column keyboard reorder is a follow-up issue (#164).

## User Journey Maps

### Primary User Journey: Reorder a scene within and across columns
1. **Awareness:** The writer sees a scene in the wrong place on the Board.
2. **Consideration:** Drag it on the Board, or edit `order` by hand in the note's Properties.
3. **Adoption:** The Board is faster and shows the whole sequence; the line removes the reason to fall
   back to editing numbers.
4. **Usage:** Press on the card and move: once the drag starts, a line appears in the column under
   the pointer, at the gap the drop will use. Moving the pointer moves the line from gap to gap. Over
   the card's own place, the line disappears and only the column outline stays. Releasing places the
   card at the line; one undo takes the whole move back.
5. **Retention:** Moves land as shown, so the writer keeps planning on the Board instead of in
   Properties.

### Secondary User Journeys

**Phone: move a scene to another stage.** The writer drags a card with a finger towards another
column; the line is drawn thick enough to read beside the finger; releasing places the card at the
line. If the drag is cancelled by the system (the board pans instead), nothing is written.

**Cancel a drag.** The writer starts dragging, changes their mind and presses Esc, or releases outside
the board: the line and outline disappear, no note is written, nothing is added to undo.

**Keyboard move (unchanged).** The keyboard writer focuses a card and presses → : the card moves to
the end of the next column and the live region says "Moved <scene> to <column>, position n of n". No
line is drawn and nothing is announced about it; the behaviour is today's (F6-5).

**Drop where position has no meaning.** The writer drops on a collapsed column (strip), on
"+ New act" or "+ New chapter": no line is drawn, because there is no visible list to insert into; the
existing outline and hints say what will happen.

## Feature Requirements

### Must Have Features

#### Feature 1: Insertion line during a pointer drag
- **User Story:** As a planning writer, I want a line at the place my card will land while I drag it,
  so that I can see the result before I let go.
- **Acceptance Criteria:**
  - [ ] F1-1: Given a card is pressed, When the pointer has not yet moved far enough to start a drag,
    Then no line is shown.
  - [ ] F1-2: Given a drag has started and the pointer is over a column with cards, When the pointer
    is over the upper half of card B, Then exactly one line is shown on the board, in the gap
    directly above B. In F1-2 to F1-6 the line is shown unless that position is the dragged card's
    own place (then F3-1 applies).
  - [ ] F1-3: Given the same drag, When the pointer is over the lower half of card B, Then the line
    is shown in the gap directly below B.
  - [ ] F1-4: Given the same drag, When the pointer is over the gap between two cards, Then the line
    is shown in that gap.
  - [ ] F1-5: Given the same drag, When the pointer is above the middle of the column's first card,
    Then the line is shown at the top of the column, above the first card.
  - [ ] F1-6: Given the same drag, When the pointer is below the middle of the column's last card,
    including the empty space below it (a column's whole box is its drop area), Then the line is
    shown at the end of the column, below the last card.
  - [ ] F1-7: Given a drag over a column that has no cards (including an empty "No …" column), When
    the pointer is anywhere in its body, Then the line is shown at the top of the empty body, and a
    column that has a hint text (such as "No …") keeps it visible.
  - [ ] F1-8: Given a drag in progress, When the pointer moves from one column to another, Then the
    line moves with the column outline (the outline is drawn on the column's body); there is never a
    line in one column and an outline on another.
  - [ ] F1-9: Given a drag in progress, When the line is shown, Then it never covers a card's text,
    never takes focus and never becomes what the pointer is over.
  - [ ] F1-10: Given a drag on the desktop, When the line is shown, Then the dragged card's ghost sits
    on the side of the pointer away from the line, at least 12 px from it, so it never covers the line
    (a change from today's ghost, 8 px below and right of the pointer; signed off P3).

#### Feature 2: The drop lands where the line is
- **User Story:** As a planning writer, I want the card to land exactly where the line was when I let
  go, so that the line can be trusted.
- **Acceptance Criteria:**
  - [ ] F2-1: Given the line is shown at a position, When the card is released, Then the card is
    placed at that position and no other.
  - [ ] F2-2: Given a column A, B, C and the dragged card is A, When it is released below the middle
    of B, Then the order becomes B, A, C (moving a card down one place works).
  - [ ] F2-3: Given a drop between two cards of another column, When it is released, Then the scene's
    grouped field changes to that column's value and the card sits between those two cards.
  - [ ] F2-4: Given a drop at the end of a column whose cards fill it to the bottom, When it is
    released below the middle of the last card, Then the card is placed last.
  - [ ] F2-5: Given the same pointer position, When the line is drawn and when the drop is placed,
    Then both name the same position (they follow one rule).

#### Feature 3: Targets without a line
- **User Story:** As a writer, I want no line where a position would mean nothing, so that the line
  never promises something the drop will not do.
- **Acceptance Criteria:**
  - [ ] F3-1: Given the pointer is over the dragged card's own place (the drop would change nothing),
    When the drag continues, Then no line is shown, the column outline stays, and a release writes
    nothing and adds nothing to undo.
  - [ ] F3-2: Given the pointer is over a collapsed column's strip, When the drag continues, Then no
    line is shown, the strip is outlined, and a release appends the card to that column and announces
    "Dropped in <column>, collapsed" (as today).
  - [ ] F3-3: Given the pointer is over "+ New act", When the drag continues, Then no line is shown and
    the hint shows which act the drop creates (as today).
  - [ ] F3-4: Given the pointer is over "+ New chapter", When the card is released, Then no line is
    shown at any point, the chapter-name dialog opens and nothing is written until Create (as today).
  - [ ] F3-5: Given the pointer is over a column the drop refuses (a stage not in the scene FileClass,
    other than the card's own), When the drag continues, Then no line is shown, the column shows the
    refuse style, and a release writes nothing.
  - [ ] F3-6: Given the pointer is outside every column (the toolbar, the hidden-columns chip, another
    pane), When the drag continues, Then no line and no outline are shown, and a release writes
    nothing.

#### Feature 4: What a drop writes stays as it is
- **User Story:** As a writer, I want the new line to change only what I see, not what is written, so
  that my notes and my undo history behave as before.
- **Acceptance Criteria:**
  - [ ] F4-1: Given any drag, When it is in progress, Then no note is written (hovering never writes).
  - [ ] F4-2: Given a drop inside the same column, When it is released, Then only `order` is written
    on the moved scene, plus `order` on other scenes of that column only when they must be
    renumbered to make room.
  - [ ] F4-3: Given a drop into another column, When it is released, Then the grouped field and
    `order` are written on the moved scene (a "No …" column removes the field), plus sibling `order`
    only when renumbering is needed.
  - [ ] F4-4: Given any committed drop, When the writer runs Undo once, Then the moved scene's field
    and order and every renumbered sibling are restored.
  - [ ] F4-5: Given a drop that needs renumbering (two neighbours with the same or no order), When it
    is released, Then after the redraw the card appears at the position the line showed.
  - [ ] F4-6: Given a committed drop whose write fails, When the failure is reported, Then the card is
    marked and a notice says why (as today) and no line remains.

#### Feature 5: A drag always ends clean
- **User Story:** As a writer, I want the line gone the moment a drag ends, however it ends, so that
  nothing on screen is stale.
- **Acceptance Criteria:**
  - [ ] F5-1: Given a drag in progress, When the writer presses Esc, Then the line, the outline and
    the dragged card's ghost disappear and nothing is written.
  - [ ] F5-2: Given a drag in progress, When the system cancels it (for example a touch pan), Then the
    line and outline disappear and nothing is written.
  - [ ] F5-3: Given a drag in progress, When the board is redrawn (another note changes), Then no line
    is left over from the old drawing; the next pointer move shows the line for the new drawing or
    none.
  - [ ] F5-4: Given a drop has been released, When the board redraws with the card in its new place,
    Then no line is shown.

#### Feature 6: The line is readable everywhere the Board is
- **User Story:** As a writer on any theme or device, I want the line to be clearly visible, so that
  it works for me too.
- **Acceptance Criteria:**
  - [ ] F6-1: Given the default light and dark themes, When the line is shown on a column, Then it is
    distinguishable from the column background and from the cards (non-text contrast of at least 3:1)
    and uses the theme's accent colour.
  - [ ] F6-2: Given the line, When it is shown, Then it is recognisable by shape and position, not by
    colour alone (a bar with a marked end), and the column outline stays as a second cue.
  - [ ] F6-3: Given a phone (touch, no hover), When the line is shown, Then it is thicker than on the
    desktop (4 px with a 12 px end dot), and the dragged card's ghost sits above the finger (56 px)
    so it does not cover the line.
  - [ ] F6-4: Given the Board zoomed (any zoom level the Anvil allows), When the line is shown, Then
    it sits in the same gap the drop will use and is at least 2 screen pixels thick.
  - [ ] F6-5: Given a screen reader, When a pointer drag is in progress, Then the line is not
    announced and adds no announcements; the existing drop announcements stay as they are.
  - [ ] F6-6: Given the system's high-contrast (forced colours) mode, When the line is shown, Then it is
    drawn in the system highlight colour.
  - [ ] F6-7: Given "reduce motion" is set or not, When the line moves between gaps, Then it moves
    without animation.

### Should Have Features

None. Every behaviour this spec delivers is a Must; the two candidates (edge auto-scroll, a "landed"
outline after a keyboard move) were decided out on 2026-12-30.

### Could Have Features

None in this phase (see Won't Have for the deferred items and their follow-ups).

### Won't Have (This Phase)

- **Keyboard changes.** ←/→ keep moving a card to the end of the neighbouring column with the spoken
  "position n of n"; no keyboard line, no "landed" outline. In-column reorder with Alt+↑/↓ is a
  follow-up issue, #164 (decided 2026-12-30).
- **Auto-scroll while dragging** near the board's or a column's edge. Follow-up issue, #165.
- **Making touch drag work** (it may be cancelled as a pan today). The live run verifies it; a
  failure becomes its own bug.
- **Longform write redirection** (#3, ADR-0004). The line shows a position in the Board's own order;
  where that order is stored is unchanged.
- **A new order scheme** (fractional or project-wide renumbering) or any change to undo.
- **A placeholder gap or ghost card** that pushes cards apart; the indicator is a line.
- **Other views:** Timeline drag (#7), Plotgrid (#8, read-only by decision), Plotlines, Navigator,
  Codex.
- **Multi-select drag.**

## Detailed Feature Specifications

### Feature: The drop lands where the line is (Feature 2, with Feature 1)

**Description:** One rule decides the position for both the line and the drop: the pointer's height
against the middles of the cards in the column under it. The dragged card itself is ignored when the
rule looks for neighbours, so its own place is found as "no change".

**User Flow:**
1. Writer presses on a card and moves the pointer past the drag threshold.
2. System starts the drag: the card dims, a ghost follows the pointer, the column under the pointer is
   outlined, and the line is drawn at the position the rule gives.
3. Writer moves the pointer; System moves the outline and the line, changing them only when the
   column or the position changes.
4. Writer releases; System places the card at the line's position, writes the scene's field and order
   as today, announces the drop as today, and removes the line.

**Business Rules:**
- Rule 1: The pointer above the middle of a card means "before that card"; below its middle means
  "after that card". A gap between two cards means "between them".
- Rule 2: Above the middle of the first card means the top; below the middle of the last card, or the
  empty space below it, means the end.
- Rule 3: An empty column has one position, the top.
- Rule 4: The position equal to the dragged card's current place is "no change": no line, no write.
- Rule 5: Collapsed strips, "+ New act", "+ New chapter", refused columns and places outside every
  column get no line; their drop behaviour is today's.
- Rule 6: The line and the drop must always agree (F2-5). The line is display only and writes nothing.
- Rule 7: The pointer over a column's header counts as that column's top (signed off P1; today a
  header drop appends).
- Rule 8: The own place covers three zones: the card's own slot, the lower half of the card above it
  and the upper half of the card below it (signed off P7).

**Edge Cases:**
- Two neighbours with the same `order` or none → Expected: the drop renumbers the column as today and
  the card still appears where the line was (F4-5).
- The board redraws while a card is held → Expected: no stale line; the next pointer move shows the
  line for the current drawing (F5-3).
- The dragged card is the only card in its column → Expected: both positions in its own column are
  "no change", so its own column never shows a line.
- A column becomes refused between the start of the drag and the drop (the stage list changed) →
  Expected: no line in that column, and the drop is refused as today.
- Zoomed board → Expected: the line is in the gap the drop uses at every zoom level (F6-4).

## Success Metrics

### Key Performance Indicators

- **Adoption:** Every Board drag over a column with cards shows the line (100% of drag-over states in
  the live run's mockup states, desktop and phone emulation).
- **Engagement:** A reorder to any position takes one drag; moving a card down one place no longer
  needs a drop two cards further (checked by the drop tests).
- **Quality:** For every tested pointer position, the position the line shows equals the position the
  drop writes (0 mismatches); 0 note writes while hovering or after a cancelled drag; the existing
  drop tests stay green except the cases this spec changes on purpose (lower half of a card, gaps).
- **Business Impact:** Fewer undo-and-retry cycles on the Board. There is no telemetry, so this is
  argued from the tests and the live walk, not measured.

### Tracking Requirements

Story Forge has no telemetry (a local plugin; no data leaves the vault). The metrics are tracked by
tests and the live run:

| Event | Properties | Purpose |
|-------|------------|---------|
| Line shown during a drag (test probe) | column, position | Adoption: the line appears in every drag-over state |
| Drop committed (test probe on the written frontmatter) | field, order, renumbered siblings, undo entries | Quality: the written position equals the shown one; writes unchanged |
| Hover and cancel paths (write spy) | number of note writes | Quality: zero writes without a drop |
| Live run screenshot per mockup state | device, theme | Visual sign-off against the mockups |

---

## Constraints and Assumptions

### Constraints
- Story data stays in frontmatter only; the line writes nothing and stores nothing (project
  invariant).
- A click never writes; a press that does not reach the drag threshold shows nothing (project
  invariant "clicks must not mutate").
- Mockups are a gate: the mockup states are signed off before any code.
- The positions written and the undo model are unchanged (spec 019 ADR-8, spec 009 ADR-38).
- Longform (ADR-0004): no new place that writes order; the Board's order seam stays as documented.
- Spec 021 stays consistent: hidden columns are never drawn and never targets; collapsed strips accept
  drops at the end; refused columns refuse.
- Obsidian themes: only theme colours, light and dark, desktop and phone; no runtime style injection.

### Assumptions
- The pain is inferred from the code and the issue author's live walk; there is no usage data.
- The Board has no per-card filters, so a column's visible cards are all its cards.
- Touch drag may not work today (a finger drag is probably taken as a pan); this spec does not depend
  on it, and the live run checks it.
- Storyline's visual drop indicator is not documented in this repo; the line is our own design, not a
  recorded Storyline deviation.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| The line and the drop disagree (the line lies) | High | Medium | One rule for both, tested directly with the same inputs (F2-5) |
| Writers used to "drop on the card below" are surprised by the lower-half rule | Medium | Low | Nobody could see the old rule; the line shows the new one; recorded in the Decisions Log; docs updated |
| The line is hard to see on some themes | Medium | Medium | Theme accent plus a contrasting edge; light and dark checked in the live run; forced-colours rule |
| On a phone the finger or the ghost hides the line | Medium | Medium | Thicker line on touch; ghost placed so the line stays visible; checked in the phone run |
| Large boards make the drag sluggish | Low | Low | The line changes only when the position changes; measured in the live run, not a perf test |
| A redraw during a held drag leaves a stale line | Medium | Low | F5-3; a test that redraws mid-drag |

## Open Questions

None. The header drop (top) and the line style (3 px with an 8 px dot and a 1 px halo; 4 px with a
12 px dot on a phone) were settled at mockup sign-off on 2027-01-02 (mockups.html P1–P7).

---

## Supporting Research

### Competitive Analysis

From `research.md` §2 (the UX pass's own knowledge of these products, not re-verified): Trello,
GitHub Projects, Notion, Linear and the Obsidian Kanban plugin open a placeholder gap that pushes
cards apart; Jira uses a line or zone; lists and trees use a thin line. A line was chosen for this
Board because the cards do not move under the pointer, which keeps the position stable, and it reads
the same at the top, between cards, at the end and in an empty column. Storyline (the reference
model) gives the dropped scene a fractional sequence and renumbers; its visual indicator is not
documented here.

### User Research

No user interviews. The evidence is the spec 009 live walk that raised #34 and the code reading in
`research.md` §1 (the gap, lower-half and one-place-down findings).

### Market Data

Not applicable: Story Forge is a free community plugin; the feature is a usability fix.

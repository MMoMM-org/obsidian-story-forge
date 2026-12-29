---
title: "Choose which columns, lanes and groups the management views show, and in what order"
status: draft
version: "1.1"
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

- [x] Problem is validated by evidence (not assumptions)
- [x] Context → Problem → Solution flow makes sense
- [x] Every persona has at least one user journey
- [x] All MoSCoW categories addressed (Must/Should/Could/Won't)
- [x] Every metric has corresponding tracking events (the plugin has no telemetry; metrics are checked by tests, see Success Metrics)
- [x] No feature redundancy (check for duplicates)
- [x] No technical implementation details included
- [x] A new team member could understand this PRD

---

## Output Schema

### PRD Status Report

| Field | Value |
|-------|-------|
| specId | 021-visible-columns-lanes |
| title | Choose which columns, lanes and groups the management views show, and in what order |
| status | `IN_REVIEW` |
| clarificationsRemaining | 0 |
| acceptanceCriteria | 74 (Feature 1: 10, 2: 5, 3: 7, 4: 11, 5: 5, 6: 8, 7: 9, 8: 5, 9: 2, 10: 7, 11: 2, 12: 3) |
| openQuestions | none blocking; one item to confirm at mockup sign-off (see Assumptions) |

| Section | Status |
|---------|--------|
| Product Overview, Personas, Journeys | `COMPLETE` |
| Feature Requirements (Must, Should, Could, Won't) | `COMPLETE` |
| Detailed Feature Specifications | `COMPLETE` |
| Success Metrics and Tracking | `COMPLETE` (no telemetry by design; checked by tests) |
| Constraints, Assumptions, Risks, Open Questions | `COMPLETE` |
| Supporting Research | `COMPLETE` |

---

## Product Overview

### Vision
A writer sees on the Board, the Timeline, the Plotgrid and the Plotlines view exactly the columns,
lanes and groups they work with today, in the order they want, and always knows what is tucked away
and how to bring it back.

### Problem Statement
The management views draw every column, lane and group the scope contains, in a fixed order, and
the writer cannot change that (`research.md` §1, `docs/gap-analysis.md` G3, issue #15 "Done when:
... visible columns/lanes ... configurable per management view and persisted"). Spec 020 moved the
stage list to the FileClass and deliberately moved "visible columns/lanes" to this spec.

What that costs the writer today:

- **Board:** every stage column is drawn, even empty ones (spec 020 decision). A writer with six
  stages who works in three has a wide Board; on a phone only about 1.5 columns fit (mockup M9a of
  spec 019). Act, chapter, POV and location columns follow a fixed sort. Columns cannot collapse.
- **Timeline:** swimlanes by POV, location or plotline draw one lane per value in scope. A book with
  eight POV characters always gets eight lanes. Storyline also offers lanes by character; the plugin
  does not. The Rail's sections can be collapsed, but the collapse is forgotten when the Anvil closes.
- **Plotgrid:** one column per plotline in scope, kept even for a plotline with no scenes. With twelve
  plotlines the grid cannot be narrowed to the three the writer is checking.
- **Plotlines:** one group per plotline, plus "Unassigned". A finished plotline cannot be put away.
  Sections can be collapsed, but the collapse is forgotten when the Anvil closes or Obsidian restarts.
- **Plotgrid and Plotlines have no control bar**, so there is nowhere to put a choice.

Measured by: 4 of 4 Anvil management views draw every item with no way to hide or reorder one; 0
choices (including today's section collapse) survive closing the Anvil; 3 swimlane keys offered where
Storyline offers 4.

### Value Proposition
- The writer shapes each view once and finds it that way again, per book, plotline or vault scope.
- Nothing is lost by hiding: a visible indicator says how many items and scenes are tucked away and
  opens the way back.
- One control, the same in all four views, so there is one thing to learn.
- Display-only: no note, no `order`, no Longform list and no FileClass is touched.

## User Personas

### Primary Persona: The planning writer
- **Demographics:** writes fiction in Obsidian with the `_forge` story model; comfortable with
  frontmatter and plugins; tracks scenes on the Anvil's Board, Timeline, Plotgrid and Plotlines; often
  comes from Storyline.
- **Goals:**
  - See only the stages, lanes, plotlines and groups that matter for the work in hand.
  - Put columns in the order they think in (acts, POV characters, plotlines).
  - Come back to a book and find each view as it was left.
- **Pain Points:**
  - Wide Boards and many lanes make every view noisy.
  - A finished plotline or an unused stage cannot be put away.
  - Choices that exist today (collapsed sections) are forgotten when the Anvil closes.

### Secondary Personas
- **The keyboard and screen-reader user:** a writer of any age who works without a pointer, with a
  screen reader or keyboard only; moves cards with the arrow keys and hears each move. Needs the
  control, hidden columns and collapsed columns announced, and needs reorder without a drag.
- **The phone writer:** a writer who plans on a phone or tablet in the Obsidian mobile app, often away
  from the desk; the Board shows about 1.5 columns on a phone. Needs hide and collapse most, with
  touch-sized controls and no header drag.
- **The multi-book writer:** an established author (series or several projects) with several books and
  plotlines in one vault; each scope has different acts, POVs and plotlines and needs its own layout.

## User Journey Maps

### Primary User Journey: Putting away what I do not use
1. **Awareness:** the writer opens the Board on a phone and sees "Outlined" and "Final", which they
   never use, taking two of three visible columns.
2. **Consideration:** today the only remedy is to edit the FileClass, which also changes the editor
   and the Navigator. They want a view-only choice.
3. **Adoption:** the Board's control bar has a "Columns" button. They open it and untick the two stages.
4. **Usage:**
   - The Board redraws with four stage columns and "No status"; the button reads "Columns · 2 hidden".
   - They collapse "Done" to a narrow strip; cards can still be dropped on it.
   - They change Group by to Act, reorder the acts, hide Act 4; Status keeps its own choices.
5. **Retention:** they restart Obsidian and open the same book: both groupings are as left. In another
   book, nothing is hidden.

### Secondary User Journeys
- **Getting a hidden column back:** a scene lands in a hidden stage through an edit elsewhere. The
  indicator on the Board reads "1 hidden column, 3 scenes"; selecting it opens the control, where the
  column is ticked again.
- **Narrowing the Plotgrid:** twelve plotline columns; the writer hides nine in the new control bar.
  Scene rows stay; the button reads "Columns · 9 hidden".
- **Character swimlanes:** the writer sets Timeline swimlanes to Character, hides side characters,
  moves the two leads to the top.
- **Keyboard:** the writer presses → on a focused card; the card moves to the next visible column and
  the move is announced by the column's name. The writer opens the control with Enter and reorders with
  Alt+↑/↓.
- **Phone:** the control opens as a sheet with up/down buttons of touch size; the column header's
  collapse chevron is always visible.
- **Stale choices:** a stage is renamed in the FileClass; the saved hidden choice for the old name is
  ignored without an error, the new name shows.
- **Starting over:** after many experiments the writer opens the control and chooses "Reset layout";
  the view is back to its natural state and nothing else changed.

## Feature Requirements

Terms used below:

- **Item:** a Board column, a Timeline lane, a Plotgrid plotline column or a Plotlines group.
- **Hidden:** the item is not drawn, is not a drop target and is not reached by the keyboard move. Its
  scenes stay in scope and unchanged.
- **Collapsed:** a Board column drawn as a narrow strip. Unlike a hidden column it is still a drop
  target and still reached by the keyboard move. (Timeline Rail and Plotlines sections also collapse
  today; that is a separate, existing behaviour, here only made persistent.)
- **Fixed item:** a Board column that can be neither hidden nor reordered: the "No …" column of a
  grouping ("No status", "No POV", and so on) and, for the Act and Chapter groupings only, the
  "+ New act" / "+ New chapter" column. Status, POV and Location have no "+ New" column. Fixed items
  always sit last, "+ New …" before "No …" (the spec 019 order).
- **Layout:** one view's hidden set, order and collapsed set for one scope and one grouping (Timeline
  lanes: per swimlane key). Collapsed set means Board columns, Timeline Rail sections or Plotlines
  sections.

### Must Have Features

#### Feature 1: One visible-items control in each view's control bar
- **User Story:** As a planning writer, I want one control in every management view, in the same place,
  so that I can see all items, show or hide each, reset the view, and learn it once.
- **Acceptance Criteria:**
  - [ ] Given the Board, the Timeline in swimlane mode, the Plotgrid or the Plotlines view, When the view
        is shown, Then its control bar holds a button for the view's items ("Columns" on the Board and
        Plotgrid, "Lanes" on the Timeline, "Groups" on Plotlines), in the same bar position as the
        existing Group by and swimlane controls
  - [ ] Given the Plotgrid or the Plotlines view, When it is opened, Then it shows a control bar (it has
        none today) with that button, styled and placed like the Board and Timeline bars, And the bar is
        hidden on the other tabs as the existing bars are
  - [ ] Given the button is activated, When the panel opens, Then it lists every item of the view's
        current scope and grouping with a checkbox (checked = shown), its label, and the number of
        scenes it holds, And fixed items are listed as not changeable with the reason
  - [ ] Given the panel is open, When the writer unchecks or checks an item, Then the view redraws at
        once, no confirmation is asked, the panel stays open, And the change is announced to assistive
        technology
  - [ ] Given hidden items, When the writer chooses "Show all", Then every item is shown again and the
        order and collapsed state are kept
  - [ ] Given a layout with any hidden item, custom order or collapsed column or section, When the
        writer chooses "Reset layout", Then hidden, order and collapsed state of this view, scope and
        grouping return to the default, And other groupings, scopes and views are untouched
  - [ ] Given a view with no customisation, When the writer chooses "Reset layout", Then nothing changes
        and the panel says there is nothing to reset
  - [ ] Given exactly one visible item that can be hidden in any of the four views (on the Board, fixed
        columns do not count; a neutral lane or "Unassigned" group does), When the writer looks at its
        checkbox in the panel or at Hide in the Board column menu (Feature 11), Then it is disabled with
        the reason "At least one stays visible", And the writer cannot hide it
  - [ ] Given the Timeline in Rail mode, When the bar is shown, Then there is no Lanes button, And the
        writer's lane choices are kept for the next time swimlane mode is used
  - [ ] Given a scope with no scenes, When the button is activated, Then the panel opens without error
        and lists the items the view still has (on the Board grouped by Status, the stage columns, each
        with 0 scenes; when a view has no items at all, an empty list with a short "Nothing to show"
        line)

#### Feature 2: Hide Board columns
- **User Story:** As a planning writer, I want to hide Board columns I do not use so that the Board fits
  my window.
- **Acceptance Criteria:**
  - [ ] Given the Board grouped by Status with six columns, When the writer hides "final", Then five
        stage columns plus "No status" are drawn and the button reads "Columns · 1 hidden"; And the same
        holds for every grouping (Act, Chapter, POV, Location), for an empty column (spec 020 draws
        every stage, so hiding is how empty stages are put away) and for an unknown-stage column ("not in
        the list", spec 020), which stays hidden while that value stays unknown
  - [ ] Given the "No …" column or an Act or Chapter "+ New …" column, When the panel lists items, Then
        they are shown as fixed with a reason (keeps clearing a field by drag, and creating a group,
        always reachable) and cannot be unchecked
  - [ ] Given a hidden column, When a card is dragged, moved with ← or →, or tabbed to, Then the hidden
        column is not a drop target, is skipped by the keyboard move and holds no focus stop; the
        announcement names the visible column the card entered; And a drop outside any visible column
        writes nothing
  - [ ] Given the Board grouped by Act with Act 3 hidden, When the writer uses "+ New act", Then the new
        act is numbered after the highest act in scope, hidden or not (a hidden act's number is never
        reused)
  - [ ] Given every scene in scope sits in hidden columns, When the Board is drawn, Then the fixed
        columns and the visible value column are drawn, And "No scenes in scope" is not shown (the scope
        is not empty)

#### Feature 3: Hide Timeline lanes, Plotgrid columns and Plotlines groups
- **User Story:** As a planning writer, I want to choose which lanes, plotline columns and plotline
  groups I see so that I can focus on part of the story.
- **Acceptance Criteria:**
  - [ ] Given the Timeline in swimlane mode with eight POV lanes, When the writer hides five, Then three
        lanes are drawn and the button reads "Lanes · 5 hidden"
  - [ ] Given a neutral lane or group ("No POV", "No location", "Unassigned", "No characters") or an
        unresolved lane, column or group in the Timeline, Plotgrid or Plotlines view, When the items are
        listed, Then it is listed and can be hidden like any other (the Timeline and Plotgrid are
        read-only, so none is a drop target)
  - [ ] Given a scene whose only lane is hidden, When the swimlane view is drawn, Then the scene is not
        shown in any lane, And the indicator counts it (Feature 5)
  - [ ] Given the Plotgrid with twelve plotline columns, When the writer hides nine, Then three plotline
        columns are drawn, every scene row is still drawn, And cells of hidden plotlines are not drawn
  - [ ] Given a Plotgrid scene whose plotlines are all hidden, When the grid is drawn, Then its row is
        drawn with empty cells, not dropped
  - [ ] Given a Plotgrid column for a plotline the scenes name but no note exists for (unresolved),
        When the items are listed, Then it is listed with the unresolved flag, can be hidden, is drawn
        flagged while shown, And counts in the hidden total when hidden
  - [ ] Given the Plotlines view, When the writer hides the group of a finished plotline, Then that
        group is not listed, And its scenes stay listed under their other plotlines

#### Feature 4: Choices are remembered per scope, grouping and view
- **User Story:** As a planning writer, I want each view to open as I left it, in each book or plotline
  scope, so that I set it up once.
- **Acceptance Criteria:**
  - [ ] Given the writer hid, ordered or collapsed items of the Board for scope A (a book), When they
        restart Obsidian and open scope A, Then the same items are hidden, ordered and collapsed
  - [ ] Given the writer shaped scope A, When they open scope B (another book, a plotline or the whole
        vault), Then scope B shows every item in the natural order
  - [ ] Given the Board hides columns for Status, When Group by changes to Act and back to Status, Then
        the Status choices return, And the Act choices are separate; the same holds for the Timeline
        per swimlane key (POV, Location, Plotline, Character)
  - [ ] Given the Timeline lanes by Plotline, the Plotgrid columns and the Plotlines groups, When the
        writer hides a plotline in one, Then the other two views are unchanged (each view keeps its own
        choices)
  - [ ] Given a layout equal to the default (nothing hidden, natural order, nothing collapsed), When it
        is saved or the writer returns a view to the default, Then the default leaves no trace of its
        own
  - [ ] Given a saved choice names an item that no longer exists in the scope (a renamed stage, a removed
        plotline, a deleted book), When the view is drawn, Then the entry is ignored without an error,
        And if the item returns, it is hidden again
  - [ ] Given an item the writer has never seen (a new stage in the FileClass, a new plotline), When the
        view is drawn, Then it is shown, and sits after the items the writer ordered, in natural order,
        before the fixed items
  - [ ] Given old, newer or damaged saved layouts, When the plugin loads, Then the readable parts load
        and the rest is ignored, And no error is shown
  - [ ] Given a plotline and a POV character with the same name, or the same plotline in two views, When
        the writer hides one, Then only that item is hidden: items are identified within their grouping
        (swimlane key, Board grouping, view); And a renamed note is a new item, so the choice saved for
        its old name is ignored
  - [ ] Given a layout change, When saving it fails, Then the change still applies on screen, a notice
        says the layout could not be saved, And no note is changed
  - [ ] Given the writer collapsed sections in the Timeline Rail or the Plotlines view, When they restart
        Obsidian and open the same scope, Then the same sections are collapsed (saved per view and scope
        like hide and order), And a collapsed section is not a hidden item: it is still listed and does
        not count in any hidden total

#### Feature 5: A visible indicator of what is hidden, leading back
- **User Story:** As a planning writer, I want to see that something is hidden, how many scenes it
  holds, and how to bring it back so that nothing seems to vanish.
- **Acceptance Criteria:**
  - [ ] Given one or more hidden items, When the view is drawn, Then the view's button shows the number
        hidden ("Columns · 2 hidden") as text, not by colour alone, And the button's accessible name
        carries the same ("Columns, 2 hidden"); And with nothing hidden, no count, chip or note is shown
  - [ ] Given hidden Board columns hold scenes, When the Board is drawn, Then a chip at the end of the
        Board reads "2 hidden columns, 5 scenes" (distinct scenes: a scene counts once), And activating
        it opens the control; And the chip is not shown when the hidden columns hold no scenes
  - [ ] Given hidden Timeline lanes or Plotlines groups leave scenes shown nowhere, When the view is
        drawn, Then a note reads "3 scenes only in hidden lanes" (or "groups"), counting distinct scenes
        (a scene hidden in two lanes counts once, and a scene still shown in another lane does not
        count), And the scenes are not moved to the neutral lane or any other
  - [ ] Given the Plotgrid hides columns, When the grid is drawn, Then the indicator counts hidden
        columns only (rows are unaffected)
  - [ ] Given an external edit or another window moves a scene into a hidden column, When the view
        redraws, Then the counts update without a restart

#### Feature 6: Reorder columns, lanes and groups
- **User Story:** As a planning writer, I want to put items in the order I think in so that related
  items sit together.
- **Acceptance Criteria:**
  - [ ] Given the control is open, When the writer moves an item with its "Move up" or "Move down"
        button, Then the view redraws in the new order, And the control keeps focus on the moved item's
        button
  - [ ] Given a focused row in the control, When the writer presses Alt+↑ or Alt+↓, Then it moves like
        the buttons, And the move is announced ("Act 2 moved to position 1 of 4")
  - [ ] Given the first item, When the writer looks at its "Move up" button, Then it is disabled, And
        likewise "Move down" on the last movable item
  - [ ] Given the Board grouped by Act, Chapter, POV or Location, When the writer reorders columns,
        Then the order applies to those columns, And "No …" and any "+ New …" stay last
  - [ ] Given the Board grouped by Status, When the control is open, Then the stage rows have no move
        buttons, the panel says the order follows the scene FileClass, And the stage columns stay in
        FileClass order (a recorded decision)
  - [ ] Given the Timeline lanes, the Plotgrid columns or the Plotlines groups, When the writer
        reorders them, Then the view follows the order, And the neutral or "Unassigned" lane or group
        stays last
  - [ ] Given a reordered Board, When the writer drags a card within a column or between columns, Then
        the card's place is decided only by its column and neighbours, And the column order never
        changes any scene's `order`
  - [ ] Given the writer reorders, When the change is made, Then the control states "Display only. Your
        notes are not changed."

#### Feature 7: Collapse Board columns to a strip
- **User Story:** As a planning writer, I want to collapse a Board column to a narrow strip so that I keep
  it in sight and as a drop target without it taking space.
- **Acceptance Criteria:**
  - [ ] Given a Board column, When the writer activates its header chevron, Then the column becomes a
        narrow strip with its dot, a vertical label and its scene count, And the chevron reads as
        expanded or collapsed to assistive technology
  - [ ] Given a collapsed column, When the writer activates the strip, Then it expands again
  - [ ] Given a collapsed column, When a card is dropped on its strip, Then the card is written to that
        column as for any column, And the move is announced ("Dropped in Draft, collapsed")
  - [ ] Given a drag over a collapsed strip, When the pointer is over it, Then the strip is highlighted
        as a drop target
  - [ ] Given a collapsed column, When the writer moves a focused card with ← or →, Then the collapsed
        column is a valid target (collapsed differs from hidden), And its cards are not reachable by Tab
        while it is collapsed
  - [ ] Given the "No …" column, When the writer looks at the Board, Then it may be collapsed and still
        accepts the drop that clears a field; And an Act or Chapter "+ New …" column cannot be collapsed
  - [ ] Given collapsed columns, When the writer restarts Obsidian and opens the same scope and
        grouping, Then the same columns are collapsed (Feature 4)
  - [ ] Given a column is both hidden and collapsed, When it is shown again, Then it returns collapsed
  - [ ] Given the writer collapses a Board column, When the Timeline Rail or the Plotlines view is
        opened, Then their section collapse is unaffected (each view keeps its own)

#### Feature 8: Character swimlanes on the Timeline
- **User Story:** As a planning writer, I want to group Timeline swimlanes by character so that I can
  follow each character through the story, as Storyline offers.
- **Acceptance Criteria:**
  - [ ] Given the swimlane picker, When it is opened, Then it lists POV, Location, Plotline and
        Character
  - [ ] Given a scene whose `characters` field lists several characters, When the Timeline is grouped by
        Character, Then the scene appears in the lane of each of them (as a scene on several plotlines
        appears in each plotline lane today), And a character listed twice has the scene in its lane
        once
  - [ ] Given a scene whose `characters` field is empty or missing, or a character link that does not
        resolve to a note, When lanes are built, Then the scene is listed in a trailing "No characters"
        lane, or the unresolved link gets its own lane flagged as unresolved, as for POV and plotline
        lanes
  - [ ] Given a scene's POV character is not listed in `characters`, When lanes are built, Then the POV
        is not added (POV has its own swimlane key; Character reads the `characters` field only)
  - [ ] Given Character lanes, When the writer hides and reorders lanes, Then the choices follow
        Features 3, 4 and 6, And they are kept separately from the POV, Location and Plotline lanes

#### Feature 9: Display-only guarantee
- **User Story:** As a planning writer, I want to be sure that arranging a view never changes my story
  data so that I can try layouts freely.
- **Acceptance Criteria:**
  - [ ] Given any of hide, show, reorder, collapse, expand, "Show all" or "Reset layout" in any of the four
        views, When the action completes, Then no note's frontmatter or body is written, no `order`,
        `status` or other scene field changes, no `longform.scenes` list and no FileClass file is
        written (ADR-0004: the plugin does not order scenes through columns), no entry is added to the
        undo history, And ↶ and ↷ are unaffected
  - [ ] Given an existing card drag or keyboard move on a layout with hidden, reordered or collapsed
        columns, When it writes, Then it writes exactly what it wrote before this spec, And only into a
        visible or collapsed column

#### Feature 10: Works by keyboard, screen reader and on a phone
- **User Story:** As a keyboard, screen-reader or phone user, I want the same abilities without a
  pointer drag so that no feature is out of reach.
- **Acceptance Criteria:**
  - [ ] Given the control, When the writer uses Tab, Then focus moves in on open, visits each row (its
        checkbox and move buttons), "Show all" and "Reset layout", And Esc closes it and returns focus
        to the button
  - [ ] Given each row, When a screen reader reads it, Then it announces the item, its scene count and
        whether it is shown ("Draft, 3 scenes, shown"), And a disabled control gives its reason
  - [ ] Given a collapsed column, When a screen reader reads it, Then it is one button ("Draft,
        collapsed, 3 scenes. Expand") and its cards are not in the accessibility tree
  - [ ] Given the Obsidian mobile app or a touch device, When the control opens, Then it fits the
        screen as a sheet or panel, up/down buttons and checkboxes are at least 44 px, And the column
        collapse chevron is always visible (no hover needed)
  - [ ] Given a phone, When the control bar is drawn, Then it wraps instead of overflowing, as the
        existing Board bar does
  - [ ] Given either theme, When the control, the chip and a collapsed strip are drawn, Then text and
        borders keep readable contrast, And no meaning is carried by colour alone
  - [ ] Given reduced motion is set, When a column collapses, Then no animation plays

### Should Have Features

#### Feature 11: Board column header menu
- **User Story:** As a planning writer, I want quick actions on a Board column's header so that small
  changes need no panel.
- **Acceptance Criteria:**
  - [ ] Given a Board column header, When the writer opens its "…" menu, Then it offers Hide, Collapse,
        Move left and Move right (a collapsed column is a one-button strip with no "…"; activating the strip
        expands it, see F7-2), And Move left or right is absent for Status columns and
        for fixed columns, And Hide is absent for fixed columns
  - [ ] Given a touch device, When the header is drawn, Then the "…" button is always visible

### Could Have Features

#### Feature 12: Reset all layouts from the settings page
- **User Story:** As a planning writer, I want one settings row that clears every saved layout so that I
  can start fresh after many experiments.
- **Acceptance Criteria:**
  - [ ] Given the settings page, When the writer chooses "Reset all view layouts" and confirms, Then every
        saved hidden, order and collapse choice for all scopes, views and groupings (including Timeline
        Rail and Plotlines sections) is removed, And group-by and swimlane choices are kept
  - [ ] Given the confirmation is cancelled, When it closes, Then nothing changes
  - [ ] Given the reset is done, When a view is opened, Then it shows every item in natural order, And no
        note is written

### Won't Have (This Phase)
- **Reordering Status columns:** the order of stages is part of the vocabulary and the FileClass is the
  only place it is kept (spec 020, decision 2026-12-29). A second order in the plugin would disagree
  with the Navigator tally and "Counts as written from". Reordering stages means editing the FileClass.
- **Collapse in the Plotgrid:** a collapsed plotline column would be hiding by another name, and the
  grid needs every shown column to read its rows (decision 2026-12-29). Hide covers "put away".
- **New collapse for Timeline lanes or Plotlines groups:** only the Board gains collapse-to-strip,
  because only Board columns must stay drop targets while narrow. The Timeline Rail and Plotlines
  sections keep the collapse they have today; this spec only saves it (Feature 4).
- **One setting that hides a plotline in all three plotline views:** each view keeps its own choice
  (decision 2026-12-29); a shared set belongs with #5 or #8 if writers ask.
- **Dragging a column header to reorder:** collides with the card drag and with touch scroll; the control
  and the header menu are the paths, and a drag is never the only way (see Feature 10).
- **Pinning a view's scope to a book, plotline or the vault (#3):** collides with the open "active
  version" question of ADR-0004.
- **Grouping by other FileClass Select fields (#148):** filed as its own issue (decision 2026-12-29).
- **Configurable card fields (#124):** card content, not columns.
- **The insertion line while dragging (#34):** a Board drop-feedback item.
- **Timeline drag (#7):** blocked on Longform's ordering (ADR-0004).
- **Plotgrid free-form grid (#8):** user-defined columns, free-text cells and Storyline's Plotgrid
  toolbar. Here the Plotgrid stays read-only, rows are scenes and columns are plotlines.
- **Subway map for Plotlines (#5).**
- **Hiding or reordering in the Navigator (sidebar) and the sidebar Workbench's Plotlines list:** they
  are not Anvil tabs; the choices here do not reach them.
- **A per-device layout and a layout synced on purpose:** layouts live in the plugin's data, and whether
  Obsidian Sync carries that file depends on the writer's Sync settings (unverified in this repo).
- **Changing the stage list, the FileClass or `schema/*.json`.**
- **Character lanes that include the POV character, or lanes from other fields** (`characters` is read
  as written; POV has its own key).

## Detailed Feature Specifications

### Feature: The visible-items control and the layout (Features 1, 4, 5 and 6, with 2, 3 and 7)
**Description:** Every Anvil management view has a control bar with one button. The button opens a
checklist of the view's items for the current scope and grouping. A writer's choices for that view,
scope and grouping form its layout: which items are hidden, the order of the movable items and which
columns or sections are collapsed. A layout equal to the default leaves no trace. A view with a
non-default layout always shows how many items are hidden and, where scenes would otherwise seem lost,
how many scenes they hold.

**User Flow:**
1. The writer opens the Board, grouped by Status, in book A. Six stage columns, "No status", no chip.
2. They activate "Columns" and uncheck "outline" and "final". The Board redraws with four stage
   columns and "No status". The button reads "Columns · 2 hidden".
3. A chip at the end of the Board reads "2 hidden columns, 3 scenes". They activate it; the control opens.
4. They tick "final". "outline" still holds no scenes, so the chip is gone; the button reads "Columns · 1 hidden".
5. They change Group by to Act. The Board shows acts with the control for acts; nothing is hidden there.
6. They reorder Act 3 above Act 2, hide Act 4, and restart Obsidian.
7. The Board opens grouped by Act in book A with that layout; grouped by Status, it keeps its own.

**Business Rules:**
- Rule 1: The items offered are those of the current scope and grouping, plus saved hidden entries that
  match nothing (not offered, kept). A grouping's value columns follow Rule 6.
- Rule 2: Fixed items exist only on the Board (see Terms). They can be neither hidden nor reordered and
  always sit last. "No …" may be collapsed; "+ New …" may not.
- Rule 3: Hiding never moves a scene: every scene stays where its frontmatter puts it.
- Rule 4: Items are identified within their grouping: a Board grouping, a Timeline swimlane key, a
  plotline view. The same name in two groupings or views is two items. A renamed note is a new item.
- Rule 5: Choices are stored per scope and per grouping (Timeline: per swimlane key; Timeline Rail and
  Plotlines sections: per scope), and per view for the three plotline views. The same plotline may be
  hidden in one view and shown in another.
- Rule 6: Board Status columns always follow the FileClass order. Every other grouping starts in its
  natural order (acts numeric, chapters natural, POV and location by name) and the writer's order
  overrides it.
- Rule 7: Items the layout does not mention are shown, after the writer-ordered items and before the
  fixed items, in natural order. Entries the scope cannot match are ignored.
- Rule 8: Group-by and swimlane choices are unchanged by this spec and are not part of a layout.
- Rule 9: Every hidden total counts distinct scenes, not scene appearances: a scene that would appear in
  two hidden lanes counts once.

**Edge Cases:**
- A stage hidden, then renamed in the FileClass → the old entry is ignored; the new stage shows; scenes
  still holding the old value appear in an unknown-stage column, visible → Expected: no error, nothing
  lost.
- An unknown-stage column is hidden and its last scene is moved elsewhere → the column disappears; the
  entry is kept, so the column is hidden again if the value returns.
- The last visible value column is deleted by an outside edit (its scenes were the only visible ones, or
  the stage left the list) → the view shows the remaining items; if none of the stored-visible items
  exists, a "No columns shown. Show all" button appears instead of a blank board, And activating it
  clears the hidden set.
- A scope is renamed or deleted → its stored layout is orphaned and ignored; it does not affect any
  other scope.
- The plugin's data was written by a newer or older version, or is damaged → readable parts load, the
  rest is ignored, and no error is shown.
- A card drag is armed while the control changes the layout → the drop is resolved against what is drawn
  at drop time; a card dropped where a column is no longer drawn writes nothing.
- Two Anvil windows are open → each reads the layout when it next draws; no live sync between windows
  is required.
- All scenes in scope are in one hidden column → the Board still draws the visible columns and says
  "1 hidden column, N scenes"; it does not say "No scenes in scope".
- Saving a layout fails (for example a full disk) → the view keeps the change on screen, a notice says it
  was not saved, and no note is touched; the layout is lost at the next restart.
- Timeline Rail sections have no control button → their collapse is changed by their section header only
  and cleared only by "Reset all view layouts" (Feature 12).

### Feature: Character swimlanes (Feature 8)
**Description:** A scene's characters are the entries of its `characters` list (`schema/scene.json`:
a list of `[[Character]]` links, "present in the scene"). POV is a separate single-link field with its
own lane key and is not merged in. A scene with several characters is listed in each lane, as a scene on
several plotlines is listed in each plotline lane today.

**User Flow:**
1. The writer opens the Timeline in swimlane mode and picks "Character" in the swimlane picker.
2. One lane per character appears, ordered by name, then "No characters" last.
3. They hide side characters and move the two leads to the top.
4. They switch the key to POV and back; the Character layout is as left.

**Business Rules:**
- Rule 1: A lane exists for each distinct resolved character link in scope; an unresolved link gets a
  flagged lane; a scene without characters goes to "No characters".
- Rule 2: A scene is shown once per distinct character it lists; duplicate links to one character count
  once.
- Rule 3: Lane order is by name until reordered; "No characters" stays last.
- Rule 4: "Character" is one more allowed swimlane value; a swimlane choice saved by an older version
  still opens, and an unknown saved value falls back to the default as today.

**Edge Cases:**
- A scene lists 12 characters → it appears in 12 lanes; no limit is applied (as plotlines).
- A character link with an alias or heading (`[[Ada|A]]`, `[[Ada#Intro]]`) → resolved to the note,
  as for plotline links today.
- A character note is renamed → the lane label follows the resolved name; a saved hidden entry of the
  old name is ignored (Feature 4).

## Success Metrics

### Key Performance Indicators
The plugin has no telemetry, so metrics are verified by automated tests and by the live-vault runs the
repo already uses, not by collected events.

- **Adoption:** 4 of 4 Anvil management views (Board, Timeline swimlanes, Plotgrid, Plotlines) have the
  control; 4 swimlane keys are offered (from 3).
- **Engagement:** a writer can hide, reorder (non-Status) and, on the Board, collapse in at most 3
  interactions each from the control bar.
- **Quality:** 0 story-data writes from any layout action (Feature 9); 100% of layout choices, including
  section collapse, survive a restart in their scope and grouping; 0 errors from stale, missing or
  damaged saved layouts; 0 hidden columns reachable as a drop target or by the keyboard move.
- **Business Impact:** closes the "visible columns/lanes" part of #15 / G3 (#147); the spec 020
  decision that moved it here is resolved.

### Tracking Requirements
None collected (no telemetry, by design). Verification points that replace them:

| Check | Where | Purpose |
|-------|-------|---------|
| Layout action writes no note, `order`, `longform.scenes`, FileClass or undo entry | Unit and live test that watches every write | Feature 9 |
| Restart round trip per scope, grouping and view, including section collapse | Persistence tests (as for Group by) | Feature 4 |
| Stale, old and damaged saved layouts load without error; a failed save shows a notice | Loading and saving tests | Feature 4 |
| Hidden column absent from drop and keyboard move; collapsed column present | Board and live tests | Features 2, 7 |
| Keyboard, screen-reader names and 44 px targets | Live run and mockup notes sheet | Feature 10 |

---

## Constraints and Assumptions

### Constraints
- **Story data is frontmatter only.** Layouts are operational state in the plugin's data, as the Group by
  and swimlane choices are (CLAUDE.md invariants).
- **One fact, one place.** The stage order lives in the FileClass only; no copy and no override here.
- **Clicks must not mutate.** Only an existing drag or keyboard move writes, and only as before.
- **Mockups are a gate.** The control and its panel, the hidden chip, a collapsed strip, the column
  header menu, the Timeline lane note, the new Plotgrid and Plotlines bars, the Character lane, phone and
  keyboard behaviour, and both themes are authored in `mockups.html` and signed off before code.
  Reference states from the UX research: C1-C10 (Board), T1 (Timeline lanes, to be extended with a
  Character lane state), P1 (Plotgrid bar), P2 (Plotlines bar), P3 (phone), L1 (light theme). None is
  authored yet. Sign-off is a gate before code, not an open question of this PRD.
- **Storyline is the reference.** Hide, reorder and collapse are extensions (below); every other
  difference is a recorded decision.
- **Longform (ADR-0004):** columns are presentation; `order` and `longform.scenes` are written only by
  the existing card-drop path.
- English only for UI text and fixtures. Works on desktop and the mobile app.

### Assumptions
- A scope has 3-15 items per view; no evidence calls for more. (Confidence: medium; not measured.)
- Writers who hide items expect them to stay hidden across restarts and not to follow them into other
  scopes.
- The scope key that Group by uses today identifies a scope well enough; a renamed book loses its
  layout, as it loses its Group by today.
- Writers read "Character" as the people in a scene (`characters`), and POV as its own lane key.
- Obsidian Sync may or may not carry the layouts between devices (unverified, spec 009 OQ-2); this is
  accepted, not solved, and the spec works either way.
- Timeline Rail sections have no control button, so their saved collapse is cleared only by "Reset all
  view layouts" (Could). To be confirmed at mockup sign-off; if a Rail reset is wanted, it is a small
  addition to Feature 1.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A writer forgets what is hidden and thinks scenes are missing | Medium | Medium | Count in the button, chip with scene count, a note for lane and group views, and a way back from each (Feature 5) |
| Hiding "No …" or "+ New act/chapter" would remove clearing a field or creating a group | High | Low | Both are fixed (decision); tested |
| A hidden column receives a scene by keyboard move or another path | High | Low | Keyboard moves skip hidden columns; drops cannot target them; tested |
| "+ New act" reuses a hidden act number | Medium | Low | The number is taken from all acts in scope, hidden or not (Feature 2 AC) |
| A stale layout leaves a view empty | Medium | Low | Last-visible rule (Feature 1), plus a "Show all" fallback when no stored-visible item exists |
| A second order for Status forks from the FileClass | High | n/a | Status reorder is not offered (Won't Have) |
| Layout choices sync between devices unexpectedly or not at all | Low | Medium | Documented as an assumption; stale entries are tolerated |
| A layout cannot be saved and the writer thinks it is kept | Low | Low | A notice on failure; the screen still shows the change (Feature 4) |
| The panel is hard to use by keyboard or on a phone | Medium | Medium | No drag-only path; touch-sized controls; mockup notes sheet and live run before sign-off |
| Plotgrid and Plotlines scope creep (#8, #5) | Medium | Medium | Won't Have list; only a bar and the one control are added |

## Open Questions

- [x] Hide, collapse and reorder in scope? Yes, in all four views (decision 2026-12-29); collapse is new
      on the Board only, and existing section collapse is saved.
- [x] Where are choices remembered? Per scope and grouping, in plugin data, defaults leave no trace (decision).
- [x] Which columns are fixed? "No …" and, for Act and Chapter, "+ New …"; unknown-stage columns can be
      hidden; the last visible item cannot, in every view (decision).
- [x] Shared or per-view plotline choices? Each view its own (decision).
- [x] Reorder where? All four views; Status columns never (decision).
- [x] Character swimlane in 021? Yes (decision).
- [x] What are "bars"? Control bars for the Plotgrid and Plotlines (decision, README 2026-12-29).
- [x] Header menu, "Reset all view layouts" and the last-visible rule kept? Yes (decision 2026-12-29).
- [x] Mockup sign-off and Obsidian Sync carrying the data file: moved to Constraints (gate before code)
      and Assumptions (unverified, tolerated); neither blocks this PRD.

---

## Supporting Research

### Competitive Analysis
Storyline (`github.com/PixeroJan/obsidian-storyline`; README read, source not read, `research.md`
integration section):

| Aspect | Storyline | Story Forge (this spec) |
|---|---|---|
| Board columns | Group by act, chapter, status and custom fields; no hide, collapse or reorder documented | Hide, collapse and reorder added (extension, not a deviation: there is no Storyline behaviour to differ from) |
| Timeline lanes | Swimlanes by POV, character, location or plotline | Same four keys; character is read from `characters` and fans out like plotlines (Feature 8) |
| Lane choice | Not documented | Hide and reorder lanes (extension) |
| Plotgrid | Free spreadsheet: user-defined columns, free-text cells held in Storyline's own data | Read-only grid, rows are scenes, columns are plotlines; hide and reorder only, no collapse. Necessary deviation: free-text cells would make the plugin the owner of story data. Free columns stay with #8 |
| Plotlines | Subway map and list, per-tag colours | List of groups; hide and reorder groups, section collapse saved (extension); the map stays with #5 |

**Recorded deviation (decision log, 2026-12-29):** Storyline documents no hide, collapse or reorder of
columns, lanes or groups. These are Story Forge extensions, kept as view-only operational state so that
Storyline's ownership layer is still refused. Status column order stays FileClass-owned, which differs
from a plugin-side order by design.

### User Research
No user study. The evidence is: issue #15 and gap G3 (`docs/gap-analysis.md`); the spec 020 decision
that moved visible columns/lanes here; `docs/views-and-integration.md` ("Configurable columns
(required)"); the phone screenshot M9a showing about 1.5 Board columns; and the four research passes in
`research.md` (requirements, technical, integration, UX). The user's decisions of 2026-12-29 fixed the
scope; the UX research supplies the control, the edge states and the mockup state names.

### Market Data
Not applicable. Story Forge is a free Obsidian community plugin; the comparison that matters is
Storyline, above.

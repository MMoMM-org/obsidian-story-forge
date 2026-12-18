---
title: "Kanban Board: Group by status, act, chapter, POV or location"
status: approved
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

- [x] Problem is validated by evidence (not assumptions)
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
A writer sorts the Board by whatever they are planning right now (progress, structure, viewpoint or
place) and moves a scene there by dragging it, as on Storyline's board.

### Problem Statement
The Kanban board (Anvil, Board tab) has one column per `status` and nothing else (issue #4). Dragging a
card to another column writes `status`. Three planning questions writers ask a board cannot be answered
there:

- **Structure:** which scenes are in Act 2, and is Act 3 too thin? (`act`, `chapter`)
- **Viewpoint:** how many scenes does each POV character carry, and whose scene is this? (`pov`)
- **Place:** what happens at the harbour, and where is the story stuck? (`location`)

The reference model answers them. Storyline's board has a Group by (Act by default, also Chapter, Status
and POV), and a drop into another column writes that field (`research.md` §1). Epic #24 asks Story Forge
to match Storyline or record why not, and `docs/gap-analysis.md` G3/G12 lists the missing grouping.

Measured by: the board offers 1 of the 5 groupings that the scene schema can support with a single value
per scene (status, act, chapter, pov, location). Moving a scene to another act, POV or location takes the
pane and a typed value; it can never be done by a drag.

### Value Proposition
- One board serves four planning tasks: progress, structure, viewpoint and place.
- Moving a scene to another act, POV or location is one drag, and it can be undone.
- The data stays plain frontmatter, and the board only writes the one field the columns stand for.

## User Personas

### Primary Persona: The planning writer
- **Demographics:** writes fiction in Obsidian with the `_forge` story model; comfortable with
  Properties; uses the Anvil's Board to track scene progress. Often comes from Storyline.
- **Goals:**
  - Check the story's balance by act, chapter, POV and place.
  - Rearrange scenes between acts or viewpoints by dragging.
  - Come back to the board laid out as they left it.
- **Pain Points:**
  - The board only knows status. Restructuring an act means opening each scene and editing `act` by hand.
  - Storyline users miss the Group by they used daily.

### Secondary Personas
- **The keyboard and screen-reader user:** moves cards with ←/→ and hears each card. Needs the Group by
  control to be reachable and labelled, and keyboard moves that follow the current columns.
- **The phone writer:** uses the board on a phone. Needs the control to fit the narrow toolbar and drag
  to work as it does today.

## User Journey Maps

### Primary User Journey: Restructuring acts
1. **Awareness:** the writer feels that Act 2 sags and wants to see the scenes per act.
2. **Consideration:** today they would filter in a Base or open scenes one by one.
3. **Adoption:** they choose "Group by: Act" on the Board.
4. **Usage:**
   - The board shows one column per act, a "No act" column for scenes without one, and a drop target
     for a new act.
   - The writer drags two scenes from Act 2 to Act 3. Each drop writes `act` and the card's place in
     the column.
   - The writer drops one scene on the "new act" target, which opens Act 4.
5. **Retention:** the next time the writer opens this scope, the board is still grouped by act, and one
   undo reverts a drop.

### Secondary User Journeys
- **Viewpoint balance:**
  - The writer groups by POV and sees one column per character in the board's scope, including
    characters with no scene yet, plus "No POV".
  - They drag a scene from Mara's column to Jonas's, which writes `pov`.
  - The cards leave out the `POV:` pill, because the column already names the POV.
- **Places:** the writer groups by location and drags a scene to "Harbor", which writes `location`. The
  cards leave out the 📍 line.
- **Clearing a field:** the writer drags a scene into "No location", which removes `location` from the
  scene.
- **Keyboard:**
  - The writer tabs to the Group by control and picks Chapter.
  - On a focused card, ←/→ moves it one column, writes the chapter and announces the move.
  - The card still announces its POV and location.
- **Phone:** the control sits in the board's toolbar. Drag and the card tap behave as today, in any
  grouping.

## Feature Requirements

### Must Have Features

#### Feature 1: The Group by control
- **User Story:** As a planning writer, I want to choose what the Board's columns stand for so that one
  board answers progress, structure, viewpoint and place.
- **Acceptance Criteria:**
  - [ ] Given the Board tab is open, When the writer looks at its toolbar, Then a control labelled
        "Group by" offers Status, Act, Chapter, POV and Location, And it is shown only on the Board tab
  - [ ] Given a scope the writer has never grouped, When the Board opens, Then it is grouped by Status
        and looks as it does today (a recorded deviation: Storyline's default is Act)
  - [ ] Given the writer picks a grouping, When the choice is made, Then the board redraws with that
        grouping's columns, And nothing is written to any note
  - [ ] Given the writer grouped scope A by Act and scope B by POV, When they switch between A and B or
        restart Obsidian, Then each scope opens with its own grouping (a recorded deviation: Storyline
        keeps one global choice)
  - [ ] Given a stored grouping that is no longer offered, When the Board opens, Then it falls back to
        Status

#### Feature 2: Columns for each grouping
- **User Story:** As a planning writer, I want the columns to match the field I grouped by, including
  the places I can still move a scene to, so that every scene has exactly one place on the board.
- **Acceptance Criteria:**
  - [ ] Given any grouping, When the board is drawn, Then every scene in scope appears in exactly one
        column, And each column header shows the column's name and its number of cards
  - [ ] Given Group by Status, When the board is drawn, Then the columns are the six statuses in their
        usual order, then "No status" for scenes with no status or an unknown one (shown even when
        empty, see the "No …" rule below; today it appears only when it has cards)
  - [ ] Given Group by Act, When the board is drawn, Then there is one column per act value the scenes
        hold, in ascending order, labelled as on the Timeline (`Act N`, with the shared beat when there
        is one), then a "New act" drop target, then "No act"
  - [ ] Given Group by Chapter, When the board is drawn, Then there is one column per chapter value the
        scenes hold, in natural order (`2` before `10`, `1a` after `1`), then a "New chapter" drop
        target, then "No chapter"
  - [ ] Given Group by POV, When the board is drawn, Then there is one column per character in the
        board's scope, including characters no scene has as POV yet, plus one column for any POV value
        that is not such a character, sorted by name, then "No POV"
  - [ ] Given Group by Location, When the board is drawn, Then the columns follow the POV rule, with
        the scope's locations and "No location"
  - [ ] Given a POV or location link that does not resolve to a note, When the board is drawn, Then
        it gets its own column with a muted name, And its scenes are not lost
  - [ ] Given a "No …" column with no cards, When the board is drawn, Then the column is still shown as
        a drop target (a recorded deviation: Storyline hides an empty "No Act"); when no scene is in scope at all, only the empty-state message "No scenes in scope." is drawn
  - [ ] Given cards in one column, When the board is drawn, Then they are ordered by `order`, then by
        title (as today)

#### Feature 3: A drop writes the grouped field
- **User Story:** As a planning writer, I want dragging a card to another column to change the field the
  columns stand for so that I restructure the story on the board.
- **Acceptance Criteria:**
  - [ ] Given any grouping, When the writer drags a card to another column, Then the scene's grouped
        field is set to that column's value, And its `order` places it where it was dropped, And no
        other field changes
  - [ ] Given Group by POV or Location, When a card is dropped into a character's or place's column,
        Then `pov` or `location` is written as a link to that note
  - [ ] Given any grouping, When a card is dropped into the "No …" column, Then the grouped field is
        removed from the scene, rather than left as an empty value (this also changes Status: today a
        drop into "No status" writes an empty `status`)
  - [ ] Given a card dropped in its own column, When the drop ends, Then only `order` changes (as today)
  - [ ] Given a drop, When the writer undoes, Then one undo step restores the field, the order and the
        other cards' order (as today for status)
  - [ ] Given the writer clicks a card or a column header without dragging, When the click ends, Then
        nothing is written
  - [ ] Given a focused card, When the writer presses ← or →, Then it moves to the neighbouring column
        of the current grouping, writes as a drop would, And the move is announced
  - [ ] Given the ← or → move would land on a "New …" target, When the key is pressed, Then the card
        moves there as a drop would (Feature 4)

#### Feature 4: Opening a new act or chapter by drop
- **User Story:** As a planning writer, I want to drop a scene on "New act" or "New chapter" so that I
  can start a new act or chapter from the board.
- **Acceptance Criteria:**
  - [ ] Given Group by Act, When a card is dropped on "New act", Then its `act` becomes one more than
        the highest act on the board (1 when there is none), And a column for that act appears with the
        card in it
  - [ ] Given Group by Chapter, When a card is dropped on "New chapter", Then the writer is asked for
        the chapter's name, prefilled with the next number when the chapters are numbers, And `chapter`
        is written only after they confirm, And cancelling writes nothing and leaves the card where it
        was
  - [ ] Given Group by Status, POV or Location, When the board is drawn, Then there is no "New …"
        target (statuses are a fixed list; characters and places are notes, created elsewhere)

### Should Have Features

#### Feature 5: The card leaves out what its column already says (K7, from spec 018)
- **User Story:** As a planning writer, I want a card not to repeat the column's POV or location so
  that the card has room for what differs. (A recorded deviation: Storyline's card ignores the
  grouping.)
- **Acceptance Criteria:**
  - [ ] Given Group by POV, When a card is drawn, Then it has no `POV:` pill, And the other characters
        use all three pill places before `+N` (mockup K7a, spec 018)
  - [ ] Given Group by Location, When a card is drawn, Then it has no 📍 location line (mockup K7b)
  - [ ] Given any other grouping, When a card is drawn, Then it shows both, as spec 018 defines
  - [ ] Given any grouping, When a card receives focus, Then its announcement still names the POV and
        the location (the column header is not read with the card)

### Could Have Features
- None for this spec. Everything worth having is Must or Should above; the rest is under Won't Have
  with its reason.

### Won't Have (This Phase)
- **Grouping by a multi-value field** (`characters`, `plotlines`), where a card would sit in several
  columns and a drop would have to replace or add: left out by decision. The Timeline swimlane already
  shows plotlines.
- **Custom groupings from the FileClass** (Select fields): the shipped scene FileClass has none besides
  `status`. This belongs to #15 (configurable management views) and #124 (configurable card fields).
- **Storyline's act names** (act 0 shown as "Prologue", act 99 as "Epilogue") and its **project
  acts/chapters list** (empty acts drawn from the project note, rename and delete from the column
  header): we have no project-level list. Acts stay numbers on the scene.
- **Adding a column without a drop** (Storyline's "+ new chapter" button), and the **per-column
  "+ add scene"** button: the Board has no scene creation today.
- **Collapsing or colouring columns.** Columns keep today's status colours under Status and a neutral
  style otherwise.
- **Persisting the Timeline swimlane key**, which is held in memory today: a follow-up can reuse this
  spec's storage.
- **An insertion line while dragging**: tracked as #34.
- **A schema change:** `act`, `chapter`, `pov` and `location` already exist in `schema/scene.json`.

## Detailed Feature Specifications

### Feature: A drop writes the grouped field (Feature 3, with Features 2 and 4)
**Description:** Each grouping names one scene field. A column stands for one value of that field. The
"No …" column stands for the field being absent, and the "New …" target stands for a value that no scene
has yet. A drop sets the field to the column's value, or removes it in "No …", and places the card in
the column.

**User Flow:**
1. The writer picks a grouping in the Board toolbar.
2. The board draws that grouping's columns with their card counts.
3. The writer drags a card, or moves it with ←/→, to another column.
4. The board writes the grouped field and the card's `order`, and redraws with the card in its new place.
5. The writer can undo the move in one step.

**Business Rules:**
- Rule 1: A move writes only the grouped field and `order` on the moved scene, plus `order` on the other
  cards of the target column that need renumbering. It writes nothing else.
- Rule 2: The values written are plain frontmatter:
  - `status`: a status name.
  - `act`: a number.
  - `chapter`: text.
  - `pov` / `location`: a `[[link]]` to the note.
- Rule 3: "No …" removes the field. It never writes an empty value.
- Rule 4: A click never writes. Only a drag that ends in a column, a ←/→ move, or a confirmed "New
  chapter" name does.
- Rule 5: The grouping is remembered per scope and kept across restarts, in the plugin's own data. It is
  operational state, not story data.
- Rule 6: Every scene in scope is on the board exactly once, whatever its values. A scene whose value
  does not fit a known column gets its own column (act, chapter, POV, location) or goes to "No status"
  (status).

**Edge Cases:**
- **A scene's `act` is not a number** (`act: "II"`): it gets its own column, sorted after the numbered
  acts and before "New act". A drop into it writes that value as it is.
- **`pov` holds a list instead of one link:** the scene goes to the column of the first entry, as the
  card's POV pill does (spec 018). A drop writes one link and replaces the list.
- **The POV's column is a character outside the scope** (the scene's POV lives in another folder): the
  column is still drawn, because Rule 6 keeps every scene on the board.
- **"New act" when the highest act is not a number:** the next number after the highest numeric act; 1
  when there is none.
- **"New chapter" when the chapters are not numbers** (`Prologue`, `1a`): the prompt opens empty. An
  empty name is refused, and a name that already exists drops the card into that chapter.
- **The writer drags across scopes, or the scene changes on disk during the drag:** as today, the write
  goes to the scene's current note, and the board redraws.
- **Two scenes with the same `order` in a column:** title order breaks the tie, and the next drop
  renumbers the column (as today).

## Success Metrics

### Key Performance Indicators
- **Adoption:** on the test vault, each of the five groupings draws every scene exactly once, and a drop
  in each grouping writes the expected field. Both are checked in the live run.
- **Engagement:** not measured. The plugin collects no usage data.
- **Quality:**
  - 0 regressions on the status board: drag, keyboard move, renumbering, undo and the spec 018 card.
    Existing tests stay green.
  - Every acceptance criterion above has a test.
- **Business Impact:** the epic #24 / G12 gap "Kanban grouping by act and POV is unbuilt" is closed, and
  the deviations from Storyline are recorded.

### Tracking Requirements

Story Forge collects no telemetry. The metrics above are checked by the test suite and one live run on
the test vault.

| Event | Properties | Purpose |
|-------|------------|---------|
| (none) | (none) | The plugin collects no usage data; success is checked by tests and a live run |

---

## Constraints and Assumptions

### Constraints
- **Story data is frontmatter only.** A move writes plain Properties, and the grouping choice is
  operational state (CLAUDE.md invariants).
- **Clicks must not mutate.** Only deliberate gestures write: a drag, a keyboard move, or a confirmed
  prompt.
- **Mockups are a gate.** The control, each grouping's columns, the "New …" targets, the chapter prompt
  and K7 are drawn in `mockups.html` and signed off before code.
- **Storyline is the reference.** Every deviation is recorded in the decision log (README).
- **Longform (ADR-0004):** with the Longform integration on, the manuscript order lives in the draft's
  `longform.scenes`, and Story Forge writes reorders there instead of `order`. The integration is not built
  yet (#3), so this spec writes `order`, and every order write the Board makes goes through one place that
  #3 can redirect. The grouped fields (`act`, `chapter`, `pov`, `location`) are not Longform's and are
  unaffected.
- English only for UI text and fixtures. Works on desktop and the mobile app.

### Assumptions
- Acts are small whole numbers on most vaults, and chapters are numbers or short labels.
- The board's scope already decides which characters and locations are "in scope", as the swimlane and
  pickers do. The SDD names the exact source.
- A writer has at most a few dozen characters or locations in a scope, so a column per entity stays
  usable with horizontal scrolling.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A drop writes the wrong field or erases one by mistake | High | Low | Writes only the grouped field + `order`; one-step undo; "No …" is a visible, labelled target; tests per grouping |
| Many characters or places make the POV / location board very wide | Medium | Medium | Columns keep today's width; the board scrolls horizontally; no new layout in this spec |
| The status board changes for existing users | Medium | Low | Default stays Status; the only change there is the header count and "No status" removing the key |
| The chapter prompt opens a new modal path on a drop | Low | Medium | It only follows a deliberate drop; cancel writes nothing; mockup gate |

## Open Questions

- [x] Which groupings? Status, Act, Chapter, POV, Location (user decision, logged).
- [x] What does a drop write? The grouped field; "No …" removes it (user decision, logged).
- [x] Where is the choice remembered? Per scope, across restarts (user decision, logged).
- [x] Default? Status (user decision, logged).
- [ ] The look of the control, the "New …" targets, the chapter prompt and the count in the header
      (light and dark, desktop and phone) is settled in `mockups.html` and its sign-off.

---

## Supporting Research

### Competitive Analysis
Storyline's Board has a "Group by" dropdown in its filter bar with Act (the default), Chapter, Status,
POV and the user's dropdown / multi-select scene fields. Its columns come from the values the scenes use;
only acts and chapters add empty columns, taken from a project-level list. A drop writes `act`,
`chapter`, `status` or `pov`. Custom-field drops only reorder, and "No Status" writes the text
`'no status'`. The choice is one global setting, and the card ignores the grouping. Full notes with
sources: `research.md` §1.

### User Research
No user study. The evidence is:
- issue #4 and its 2026-12-16 broadening;
- the spec 018 decision that moved K7 here;
- epic #24;
- `docs/gap-analysis.md` G3 and G12;
- the two research passes in `research.md`.

### Market Data
Not applicable. Story Forge is a free Obsidian community plugin, and the comparison that matters is
Storyline, above.

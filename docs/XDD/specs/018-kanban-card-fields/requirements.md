---
title: "Kanban cards show who, where and what"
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
A writer reads the Kanban board like Storyline's: each card says whose scene it is, who is in it, where
it happens and what it is about, without opening the scene.

### Problem Statement
The Kanban board (Anvil, Board tab) shows each scene as a card with its title, a status badge, and the
story day and word count when they are set (issue #33). Everything that identifies a scene beyond its
title lives in the scene's frontmatter, which the board does not show:

- `subtitle`, the scene's one-line logline;
- `pov`, the viewpoint character;
- `characters`, the others in the scene;
- `location`, where it happens.

To answer "which scene was the one where Mara meets Jonas at the harbour?" the writer opens card after
card. The reference model shows these on its cards: Storyline's board card shows the subtitle under the
title and a row of character pills starting with `POV: <name>` (`research.md`, "Storyline's board card").
The spec 009 live test recorded the gap (`docs/live-testing.md:247`), and epic #24 asks that Story Forge
either matches Storyline or records why not.

Measured by: of the four identifying fields above, the board shows 0 today. All six scenes of the test
vault set `subtitle`, `pov` and `location`.

### Value Proposition
The board becomes a readable overview of the story: a writer finds a scene, spots a missing POV or a
scene in the wrong place, and follows a character or a place to its note, all from the board. The data
stays where it is (frontmatter); the card only reads it.

## User Personas

### Primary Persona: The planning writer
- **Demographics:** writes fiction in Obsidian with the `_forge` story model; comfortable with
  Properties; uses the Anvil's Board to track scene progress by status.
- **Goals:** see the shape of the story at a glance; find a scene by who and where; move scenes between
  statuses by drag.
- **Pain Points:** cards are titles only, so finding a scene means opening it; Storyline users moving to
  Story Forge lose the card content they are used to.

### Secondary Personas
- **The keyboard and screen-reader user:** moves through the board with the keyboard and hears each
  card. Needs the new content in what the card announces, without a flood of extra tab stops.
- **The phone writer:** uses the board on a phone, where cards are narrow and touch targets small. Needs
  the content without mis-taps.

## User Journey Maps

### Primary User Journey: Scanning the board
1. **Awareness:** the writer opens the Board and wants the scene where Mara meets Jonas at the harbour.
2. **Consideration:** today they would open scenes one by one or search.
3. **Adoption:** the cards show subtitle, POV, characters and location, so the writer reads them instead.
4. **Usage:** they scan a column, find the card with `POV: Mara`, a `Jonas Kell` pill and `Harbor`, and
   either drag it to another status or click `Jonas Kell` to open his note.
5. **Retention:** the board answers "who, where, what" every time, and stays current when a note is
   renamed or a field is edited.

### Secondary User Journeys
- **Keyboard and screen reader:** Tab moves card to card as today; each card announces its title,
  status, subtitle, POV, characters and location. The names are reached through the scene, not as
  extra stops.
- **Phone:** the writer reads the same content; a tap on the card opens the scene as today, and a name
  is not a separate tap target.
- **Spotting gaps:** a card with no POV pill or no location stands out as a scene still to be filled in.

## Feature Requirements

### Must Have Features

#### Feature 1: The subtitle under the title
- **User Story:** As a planning writer, I want a card to show the scene's subtitle so that I know what
  happens in it without opening it.
- **Acceptance Criteria:**
  - [ ] Given a scene with a `subtitle`, When the board draws its card, Then the subtitle is shown
        directly under the title
  - [ ] Given a subtitle longer than two lines at the card's width, When the card is drawn, Then the
        subtitle is cut to two lines with an ellipsis, And the full text is available on hover
  - [ ] Given a scene with no `subtitle` or an empty one, When the card is drawn, Then no subtitle line
        and no gap appears

#### Feature 2: The character row
- **User Story:** As a planning writer, I want a card to show whose scene it is and who else is in it so
  that I can find scenes by character.
- **Acceptance Criteria:**
  - [ ] Given a scene with a `pov`, When the card is drawn, Then the first pill reads `POV: <name>`
  - [ ] Given a scene whose `characters` include other notes, When the card is drawn, Then they follow
        the POV pill in their stored order, And a character who is also the POV is not shown twice
  - [ ] Given more than three characters in total (POV included), When the card is drawn, Then three
        pills are shown and a `+N` pill counts the rest
  - [ ] Given a card with a `+N` pill on desktop, When the pointer rests on `+N`, Then a list of the
        hidden names opens, drawn as on the card (links; unresolved names muted), And clicking a name
        opens its note and closes the list, And the list closes when the pointer leaves `+N` and the
        list or on Escape (a recorded deviation: Storyline's `+N` is plain text)
  - [ ] Given a scene with no `pov` and no `characters`, When the card is drawn, Then no character row
        and no gap appears
  - [ ] Given a link stored with a display name (`[[Mara Stoneway|Mara]]`), When the card is drawn,
        Then the pill shows the display name

#### Feature 3: The location
- **User Story:** As a planning writer, I want a card to show where the scene happens so that I can
  find scenes by place. (A recorded deviation: Storyline's card has no location.)
- **Acceptance Criteria:**
  - [ ] Given a scene with a `location`, When the card is drawn, Then the location's name is shown,
        marked as a place (as on Timeline cards)
  - [ ] Given a scene with no `location`, When the card is drawn, Then no location and no gap appears

#### Feature 4: Names lead to their notes, and nothing writes
- **User Story:** As a planning writer, I want to click a character or a place on a card to open its
  note, as on Timeline cards, so that I can follow the story's links from the board.
- **Acceptance Criteria:**
  - [ ] Given a POV, character or location that resolves to a note, When the writer clicks its name on
        desktop, Then that note opens, And nothing is written to any note
  - [ ] Given a name whose link does not resolve, When the card is drawn, Then the name is shown muted
        and is not clickable
  - [ ] Given the writer presses on a name and drags, When the pointer moves, Then no card drag starts
        (as with the title today)
  - [ ] Given a phone (or a touch screen without hover), When the card is drawn, Then the names are
        plain text, And a tap anywhere on the card behaves as a tap on the card today
  - [ ] Given the writer moves through the board with Tab, When focus passes a card, Then the names on
        it are not separate tab stops

#### Feature 5: The card stays what it is
- **User Story:** As a planning writer, I want everything the card does today to keep working so that
  the richer card costs me nothing.
- **Acceptance Criteria:**
  - [ ] Given any card, When it is drawn, Then the title link, the status badge, the story day and the
        word count are shown as today
  - [ ] Given any card, When the writer drags it to another column, moves it with the keyboard, clicks
        its title or clicks its body, Then the result is the same as today
  - [ ] Given a scene with none of subtitle, POV, characters and location, When its card is drawn, Then
        it looks as it does today
  - [ ] Given a referenced note is renamed, or a scene's fields are edited, When the board refreshes,
        Then the card shows the new names and values

#### Feature 6: What the card announces
- **User Story:** As a keyboard and screen-reader user, I want a card to announce its new content so
  that I get the same overview as a sighted writer.
- **Acceptance Criteria:**
  - [ ] Given a card with subtitle, POV, characters and location, When it receives focus, Then its
        accessible name includes the title, status, POV, the other characters, the location and the
        subtitle
  - [ ] Given a card missing some of these, When it receives focus, Then the missing parts are left out
        of its accessible name, with no empty labels

### Should Have Features

#### Feature 7: No repeat of the column's own field
- **User Story:** As a planning writer, I want the card not to repeat what its column heading already
  says so that grouped boards stay compact.
- **Acceptance Criteria:**
  - [ ] Given the board is grouped by POV, When cards are drawn, Then the `POV:` pill is left out, And
        the other characters still show
  - [ ] Given the board is grouped by location, When cards are drawn, Then the location is left out
  - [ ] Given the board is grouped by anything else, When cards are drawn, Then POV and location show
        as in Features 2 and 3

### Could Have Features
- None for this spec. Every behaviour worth having is a Must or Should above; the rest is listed under
  Won't Have with its reason.

### Won't Have (This Phase)
- **Configurable card fields** (from settings or the FileClass): the Board is an opinionated management
  view (`docs/gap-analysis.md`), so a fixed set fits the extensibility contract. A follow-up issue covers
  one mechanism for both Kanban and Codex Hero cards.
- **A compact card setting:** empty fields take no space; can follow if boards feel too long (decision
  log).
- **A synopsis or draft preview** (Storyline's opt-in `cardPreviewSource`): the schema has no synopsis
  field; `subtitle` is the logline.
- **Storyline's other card parts:** the scene number, progress dots, the colour stripe, the detected-links
  badge, custom-field badges, timeline-mode and arc-point badges. Each is its own decision under epic #24.
- **Editing from the card:** clicks must not write; editing stays in the Workbench and the Anvil.
- **Other views:** Timeline, Navigator, Plotgrid and Plotlines cards are unchanged.
- **A schema change:** all fields used already exist in `schema/scene.json`.

## Detailed Feature Specifications

### Feature: The character row (Feature 2 with Features 4 and 7)
**Description:** The card shows one row of pills built from the scene's `pov` and `characters`. The POV
comes first and is labelled; the others follow; the row is capped so a crowded scene does not grow the
card.

**User Flow:**
1. The writer opens the Board.
2. The board draws each card, with the character row under the subtitle.
3. The writer clicks a pill on desktop; the character's note opens. On a phone the pill is text.

**Business Rules:**
- Rule 1: The POV pill reads `POV: <name>` and is always first when the scene has a `pov` (unless the
  board is grouped by POV, Feature 7).
- Rule 2: Other characters follow in the order they are stored in `characters`.
- Rule 3: A character equal to the POV (the same note) is not repeated.
- Rule 4: At most three pills are shown; when more exist, a `+N` pill gives the number not shown.
  When the POV pill is left out (Feature 7), the three pills are all other characters.
- Rule 5: A name shows the link's display name when it has one, else the note's name.
- Rule 6: A link that does not resolve is shown muted and is not clickable; it still counts as a pill.
- Rule 7: Clicking a name opens the note; nothing is ever written.

**Edge Cases:**
- `pov` is set but `characters` is empty → Expected: only the POV pill.
- `characters` is set but `pov` is empty → Expected: character pills only, no `POV:` label.
- The POV appears in `characters` under a display name (`[[Mara Stoneway|Mara]]`) → Expected: it is the
  same note, so it is shown once, as the POV.
- The same character is listed twice in `characters` → Expected: shown once.
- `pov` holds a list instead of one link → Expected: the first resolvable entry is the POV.
- A very long name → Expected: cut with an ellipsis on one line; the full name is available on hover.
- `+N` is not a link itself. On desktop it lists the hidden names on hover; a click on `+N` inspects
  the scene like the card body. Pressing on a name in the list never starts a drag and nothing is written. On touch `+N` is text and a tap inspects the scene,
  whose sidebar lists every character.

## Success Metrics

### Key Performance Indicators
- **Adoption:** every scene card on the test vault's board shows the subtitle, POV, characters and
  location the scene has (6 of 6 scenes), checked in the live run.
- **Engagement:** not measured; the plugin collects no usage data.
- **Quality:** 0 regressions in drag, keyboard move, title drill and card-body inspection (existing tests
  stay green); every acceptance criterion above has a test.
- **Business Impact:** the epic #24 gap "Kanban cards show too little" is closed, with the location and
  link deviations recorded.

### Tracking Requirements

Story Forge collects no telemetry, so there are no tracking events. The metrics above are checked by the
test suite and one live run on the test vault.

| Event | Properties | Purpose |
|-------|------------|---------|
| (none) | (none) | The plugin collects no usage data; success is checked by tests and a live run |

---

## Constraints and Assumptions

### Constraints
- Story data is frontmatter only: the card reads `subtitle`, `pov`, `characters` and `location` and never
  writes them (CLAUDE.md invariant; "clicks must not mutate").
- Mockups are a gate: the card's states are drawn in `mockups.html` and signed off before any code.
- Board columns are 160 to 220 px wide; the card must fit them without horizontal scrolling.
- English only for UI text and fixtures.
- Works on desktop and mobile (Obsidian's mobile app).

### Assumptions
- `subtitle` is short (a logline). The test vault's subtitles are at most about 90 characters.
- Writers who use the Board care more about who and where than about word counts; the existing meta row
  stays anyway.
- The board's existing refresh (on any note change) is enough to keep names current.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| Cards become about twice as tall, so a column needs more scrolling | Medium | High | Two-line cap on the subtitle, three-pill cap, no empty lines; a compact setting can follow (Won't Have) |
| Small links on a narrow card cause mis-clicks next to the card body | Medium | Medium | Links on desktop only; plain text on touch; links never start a drag |
| A screen reader announces nested links inside a card button awkwardly | Medium | Medium | The card's accessible name carries the content; names are not tab stops (Feature 6) |
| Adding the location reads as an unrecorded deviation from Storyline | Low | Low | Recorded in the decision log with its reason (epic #24 rule) |

## Open Questions

- [x] Does Storyline's card show a location? No (checked on GitHub; `research.md`). Adding it is a
      user decision, logged.
- [x] Are names links or text? Links on desktop, as on Timeline cards; plain text on touch. User
      decision, logged.
- [x] A compact setting? Not now. User decision, logged.
- [ ] The exact layout (line order, icons, spacing, light and dark theme) is settled in `mockups.html`
      and its sign-off.

---

## Supporting Research

### Competitive Analysis
Storyline (the reference model) draws, on each Kanban card: a header with the scene number and a status
icon, the title, the subtitle (italic, muted), an optional preview (off by default), a footer with word
count and progress dots, a row of at most three character pills with `POV: <name>` first and `+N`, a
detected-links badge, custom-field badges, and a left colour stripe. Its pills are plain text; it shows
no location. Full notes and sources: `research.md`.

### User Research
No user study. Evidence: issue #33, the spec 009 live-test note (`docs/live-testing.md:247`), epic #24,
and the four research passes collected in `research.md`.

### Market Data
Not applicable: Story Forge is a free Obsidian community plugin; the comparison that matters is
Storyline, above.

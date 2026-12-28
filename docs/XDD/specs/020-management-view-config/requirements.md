---
title: "Management views follow the scene status vocabulary of the FileClass"
status: approved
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
- [x] Every metric has corresponding tracking events
- [x] No feature redundancy (check for duplicates)
- [x] No technical implementation details included
- [x] A new team member could understand this PRD

---

> Version 1.1 (2026-12-26): F5's default corrected from POV to Plotline (SDD ADR-6); the colour risk
> row and the mockup open question updated after the mockup sign-off. Approval unchanged.

## Product Overview

### Vision
A writer who works in three stages, or in eight with their own names, sees exactly those stages on
the Board, the Timeline, the Plotgrid and the Navigator, because every view reads the one list the
writer already keeps: the `status` field of their scene FileClass.

### Problem Statement
A scene's `status` (its progress stage) is chosen from a list. That list exists in two places that do
not know about each other (`research.md` §2):

- The **editor pane** offers the values of the scene FileClass (`fc-scene.md`), the file in which the
  writer, or Metadata Menu, defines the scene's fields.
- The **management views** use a list that is built into the plugin: idea, outline, draft, revised,
  done, final.

So a writer who changes the stages in their FileClass gets an editor that offers the new stages and a
Board that still shows the six old columns. Scenes at a new stage are filed under "No status", and
their badge still shows the stage. The views around status disagree with each other too:

- The Navigator's progress bar counts a stage `written` that is not in the list (`renderNavigator`).
- `done` is green as a Board column dot but grey as a card badge (two colour systems).
- Dragging a card with an unknown stage into "No status" deletes its value (spec 019, ADR-3), so a
  stage the Board does not know can be lost by one drag.

`docs/views-and-integration.md` makes this a requirement: "the `status` vocabulary must be a setting,
not a constant. Some writers want three stages, some six, and they will want their own names." Issue
#15 (gap G3) lists it as open after spec 019.

Measured by: 0 of the 5 status-showing surfaces (Board columns, card and Timeline badges, Plotgrid
cells, Navigator tally and progress) follow a changed FileClass list today; 1 drag can erase a value.

### Value Proposition
- The writer keeps one list, where they already keep their fields. Every view follows it, and nothing
  has to be kept in sync.
- No stage a scene holds is hidden or lost: an unknown stage is shown as such and survives every drag.
- One colour per stage across all views, and a progress bar that counts what the writer calls written.

## User Personas

### Primary Persona: The planning writer
- **Demographics:** writes fiction in Obsidian with the `_forge` story model; comfortable with
  Properties; tracks scene progress on the Anvil's Board and in the Navigator. Often comes from
  Storyline.
- **Goals:**
  - Track progress in their own stages, with their own names and number of steps.
  - See the same stages, in the same order and colours, wherever status appears.
  - Know how much of the book is written, by their own definition of written.
- **Pain Points:**
  - The Board's columns cannot be changed; renaming a stage in the FileClass breaks the Board.
  - Scenes "disappear" into "No status" although they have a status.

### Secondary Personas
- **The schema tinkerer:** edits FileClasses (by hand or with Metadata Menu) to fit the vault, and
  expects plugins that read FileClasses to follow them without a second configuration.
- **The keyboard and screen-reader user:** moves cards with ←/→ between status columns and hears each
  column and card. Needs unknown-stage columns announced as such.
- **The phone writer:** uses the Board and Navigator on a phone. Needs the extra columns and the new
  setting to fit the narrow screen.

## User Journey Maps

### Primary User Journey: Working in my own stages
1. **Awareness:** the writer wants three stages (`todo`, `writing`, `done`) instead of six.
2. **Consideration:** today they would have to live with six Board columns that do not match their
   editor.
3. **Adoption:** they change the `status` values in their scene FileClass (in Metadata Menu or as
   text).
4. **Usage:**
   - The Board grouped by Status shows `todo`, `writing`, `done`, then "No status".
   - Scenes still marked `draft` from before appear in their own column marked as not in the list.
   - The writer drags those scenes to `writing`; each drop writes the new stage and can be undone.
   - In settings, they choose that scenes count as written from `done` on; the Navigator's progress
     follows.
5. **Retention:** every view keeps following the FileClass; when they add a stage later, it appears
   everywhere without further setup.

### Secondary User Journeys
- **Schema tinkerer reorders stages:** they move `revised` before `draft` in the FileClass. The Board
  columns, the keyboard move order and the "counts as written from" threshold follow the new order.
- **Renamed stage:** the writer renames `outline` to `plan` in the FileClass. No note is rewritten.
  Scenes at `outline` show in an `outline` column marked as not in the list, until the writer moves them.
- **No FileClass:** a vault without a scene FileClass, or one whose `status` field has no values, gets
  today's six stages; nothing changes for it.
- **Keyboard:** the writer moves a card with → from `writing` into `done`; the move and the column are
  announced. Unknown-stage columns are announced as "not in the list".
- **Phone:** the Board scrolls horizontally through the stage columns as today; the setting is one row
  on the settings page.

## Feature Requirements

### Must Have Features

#### Feature 1: The stage list comes from the scene FileClass
- **User Story:** As a planning writer, I want every management view to use the stages of my scene
  FileClass so that I keep one list and every view agrees with my editor.
- **Acceptance Criteria:**
  - [ ] Given a scene FileClass whose `status` field lists values, When the Board is grouped by
        Status, Then its stage columns are exactly those values in the FileClass order, then "No
        status", And a stage no scene holds still gets its (empty) column as a drop target (a recorded
        deviation: Storyline draws only stages in use)
  - [ ] Given no scene FileClass, or a `status` field with no values, When any management view is
        drawn, Then the six `_forge` stages are used and every view looks as it does today
  - [ ] Given the writer changes the FileClass's `status` values, When they return to an open
        management view, Then it shows the new list without a restart
  - [ ] Given the list changes, When the views redraw, Then no note is written
  - [ ] Given a focused card, When the writer presses ← or →, Then it moves through the stage columns
        in the FileClass order (as spec 019 defines the move)
  - [ ] Given a FileClass value with surrounding spaces or a duplicate, When the list is read, Then it
        is trimmed and the duplicate is shown once

#### Feature 2: Stages not in the list stay visible and safe
- **User Story:** As a planning writer, I want a scene whose stage is not in my list to show that stage
  so that I can see and fix it instead of losing it.
- **Acceptance Criteria:**
  - [ ] Given scenes whose `status` is not in the list, When the Board is grouped by Status, Then each
        such value gets its own column after the list's columns and before "No status", And its header
        marks it as not in the list (as Storyline places them; the marking is ours)
  - [ ] Given an unknown-stage column, When its last card is moved out, Then the column is no longer
        drawn
  - [ ] Given a card in an unknown-stage column, When it is dropped in its own column, Then only its
        place changes and its `status` value is kept
  - [ ] Given a card is dropped into an unknown-stage column from elsewhere, When the drop ends, Then
        it is refused and nothing is written (unknown stages are not offered as targets; a recorded
        deviation: Storyline writes the raw value)
  - [ ] Given a scene with no `status`, When the Board is drawn, Then it is in "No status", as today
  - [ ] Given a scene with an unknown stage, When it is shown on a card, the Timeline or the Plotgrid,
        Then its badge shows the value with the neutral style and marks it as not in the list, And
        the Navigator lists it in its tally and does not count it as written

#### Feature 3: One colour per stage
- **User Story:** As a planning writer, I want a stage to have the same colour everywhere so that I read
  progress at a glance.
- **Acceptance Criteria:**
  - [ ] Given a stage named like a `_forge` stage (idea, outline, draft, revised, done, final), When it
        is shown as a column dot, a card badge, a Timeline badge or a Plotgrid cell, Then it has the
        same colour in all of them
  - [ ] Given a stage with any other name, When it is shown, Then it uses one neutral colour
  - [ ] Given the light and the dark theme, When stages are shown, Then each colour stays readable
        (contrast checked in the mockups)

#### Feature 4: What counts as written
- **User Story:** As a planning writer, I want to say from which stage on a scene counts as written so
  that the Navigator's progress matches my process.
- **Acceptance Criteria:**
  - [ ] Given the settings page, When the writer opens it, Then a setting "Counts as written from"
        offers the stages of the list in its order, And defaults to `revised` when the list has it
  - [ ] Given a threshold stage, When the Navigator draws progress, Then scenes at that stage or any
        later stage in the list count as written, And no other scene does
  - [ ] Given the default list and no choice made, When the Navigator draws progress, Then revised,
        done and final count as written (today's result without the stray `written`)
  - [ ] Given a stored threshold that is no longer in the list, When the Navigator draws, Then it falls
        back to the default rule (the `revised` stage if present, else only the last stage), And the
        setting shows the fallback
  - [ ] Given the writer changes the setting, When the choice is made, Then no note is written

### Should Have Features

#### Feature 5: The Timeline remembers its swimlane grouping
- **User Story:** As a planning writer, I want the Timeline's "group swimlanes by" choice to be kept
  per scope like the Board's Group by so that the Timeline opens as I left it.
- **Acceptance Criteria:**
  - [ ] Given the writer grouped the swimlanes of scope A by Location, When they switch scopes or
        restart Obsidian, Then scope A opens with swimlanes by Location
  - [ ] Given a scope never chosen, When the Timeline opens in swimlane mode, Then it groups by
        Plotline, as today
  - [ ] Given a stored choice that is no longer offered, When the Timeline opens, Then it falls back to
        Plotline

#### Feature 6: The settings page shows the list in use
- **User Story:** As a schema tinkerer, I want to see which stage list the views use and where it comes
  from so that I know where to change it.
- **Acceptance Criteria:**
  - [ ] Given a scene FileClass with values, When the writer opens the setting, Then it shows the
        stages in order, names the FileClass it came from, And offers a way to open that FileClass
  - [ ] Given no usable FileClass, When the writer opens the setting, Then it says the built-in
        `_forge` stages are in use

### Could Have Features
- None for this spec. Everything worth having is Must or Should above; the rest is under Won't Have
  with its reason.

### Won't Have (This Phase)
- **Editing the stage list in the plugin:** the FileClass is the only place it is kept, by decision.
  The plugin reads it and never writes it.
- **Rewriting scenes when a stage is renamed or removed:** frontmatter is the truth; old values show
  as unknown-stage columns and are moved by drag (decision logged).
- **A colour picker per stage:** custom stages are neutral; a per-stage colour belongs with a later
  spec if writers ask for it.
- **Hiding, collapsing or reordering Board columns, choosing Timeline lanes, Plotgrid columns or
  Plotlines groups, and bars for Plotgrid / Plotlines:** the "visible columns/lanes" part of #15,
  moved to a follow-up spec under #15 (decision logged).
- **Pinning a view's scope** to a book, plotline or the vault: collides with the open "active
  version" question of ADR-0004 (#3).
- **Stage lists per book:** one list per vault, from the FileClass.
- **Other `status` fields** (book, plotline, character): they are not progress stages of scenes and
  drive no management view.
- **Groupings from other FileClass Select fields:** #124 and the follow-up spec.
- **The test vault's helper scripts** (`scene-status-set.js`, `scene-status-advance.js`) that read
  their own copy of the list: vault infrastructure, not the plugin.
- **A schema change:** `schema/scene.json` keeps its six stages as the default.

## Detailed Feature Specifications

### Feature: Stages not in the list stay visible and safe (Feature 2, with Feature 1)
**Description:** The views compare each scene's `status` with the stage list. A value in the list is a
known stage. A value outside it is an unknown stage: shown, marked, never offered as a target and never
erased by the plugin. An empty or missing value means "No status".

**User Flow:**
1. The writer changes the stage list in the FileClass.
2. The Board redraws: list columns, then one marked column per unknown value in use, then "No status".
3. The writer drags a card from an unknown-stage column to a list column.
4. The Board writes the new stage and the card's place; the unknown column disappears when empty.
5. The writer can undo the move in one step.

**Business Rules:**
- Rule 1: The stage list is read from the scene FileClass's `status` field, in its order. Without a
  usable list, the six `_forge` stages apply.
- Rule 2: The comparison is exact after trimming spaces: `Draft` is not `draft`.
- Rule 3: A drop writes only `status` and the place in the column, as spec 019 defines, and only with a
  value from the list. "No status" removes `status`.
- Rule 4: No view ever rewrites a `status` on its own: changing the list, opening a view or drawing it
  writes nothing.
- Rule 5: Every scene in scope is on the Board exactly once (spec 019 Rule 6): in a list column, an
  unknown-stage column or "No status".
- Rule 6: Unknown-stage columns are ordered by name, after the list's columns.
- Rule 7: The "counts as written" threshold and the swimlane choice are operational state in the
  plugin's data, never in a note.

**Edge Cases:**
- **The FileClass cannot be read or has a broken `status` field:** the `_forge` stages apply, and the
  setting says so.
- **The list has one stage:** one column plus "No status"; the threshold is that stage.
- **`status` holds a list instead of one value:** the first entry decides the column, as other
  single-value fields do in spec 019; a drop writes one value.
- **A drop on "No status" of a card with an unknown stage:** removes `status` like any other drop
  there; it is a deliberate gesture and can be undone.
- **The writer edits the FileClass while dragging:** the drop uses the list in force when it ends; a
  value no longer in the list is refused and nothing is written.
- **Many unknown values** (an imported vault): each gets a column; the Board scrolls horizontally.

## Success Metrics

### Key Performance Indicators
- **Adoption:** on the test vault, with the shipped FileClass and with an edited three-stage FileClass,
  all five status-showing surfaces follow the list; checked in the live run.
- **Engagement:** not measured. The plugin collects no usage data.
- **Quality:**
  - 0 regressions with the default list: Board, Timeline, Plotgrid, Navigator look as today, except
    the colour fix and the removed `written`. Existing tests stay green.
  - 0 drags that erase an unknown stage except a deliberate drop on "No status".
  - Every acceptance criterion above has a test.
- **Business Impact:** the status-vocabulary part of #15 (gap G3) is closed; the deviations from
  Storyline are recorded.

### Tracking Requirements

Story Forge collects no telemetry. The metrics above are checked by the test suite and one live run on
the test vault.

| Event | Properties | Purpose |
|-------|------------|---------|
| (none) | (none) | The plugin collects no usage data; success is checked by tests and a live run |

---

## Constraints and Assumptions

### Constraints
- **Story data is frontmatter only.** Stages on scenes are plain Properties; the threshold and the
  swimlane choice are operational state in the plugin's data (CLAUDE.md invariants).
- **One fact, one place.** The stage list lives in the FileClass only; the plugin keeps no copy.
- **Clicks must not mutate.** Only a drag, a keyboard move or a confirmed prompt writes.
- **Mockups are a gate.** Unknown-stage columns, the unified colours, the "Counts as written from"
  setting with its FileClass line, and a custom three-stage Board are drawn in `mockups.html` (light and
  dark, desktop and phone, keyboard) and signed off before code.
- **Storyline is the reference.** Every deviation is recorded in the decision log (README).
- **Longform (ADR-0004):** stages and the swimlane choice are not Longform's; order writes keep going
  through the one place spec 019 left for #3.
- English only for UI text and fixtures. Works on desktop and the mobile app.

### Assumptions
- Most vaults keep the shipped scene FileClass or a lightly edited one; a stage list has 3–10 entries.
- Writers who edit the FileClass do so through Metadata Menu or by hand; both leave the `status` values
  readable in the same way.
- The FileClass is found the way the editor pane finds it today; the SDD names the exact rule.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A FileClass edit leaves many scenes in unknown-stage columns | Medium | Medium | They stay visible and marked; moving them is one drag each, undoable; no automatic rewrite |
| The Board and the editor still disagree in some path | High | Low | One stage list for every view, read like the editor reads it; tests on a custom list |
| Colour change surprises existing users | Low | Medium | One colour system; badges become a coloured dot plus muted text for contrast (mockup P1), Plotgrid cells take the stage colour (P3); mockups show before/after (M1, M10) |
| A stale threshold silently changes the progress bar | Medium | Low | Fallback rule is fixed and shown in the setting |
| Many unknown values flood the Board | Low | Low | Columns only for values in use; horizontal scroll as today |

## Open Questions

- [x] Where does the stage list live? The scene FileClass, read only (user decision, logged).
- [x] What does "scope" mean for #15? Settings remembered per scope; no pinning (user decision, logged).
- [x] Unknown stages? Own marked column per value (user decision, logged).
- [x] Renames? No rewrite (user decision, logged).
- [x] Colours and "written"? One system, custom names neutral, threshold setting (user decision, logged).
- [x] Empty stage columns? All list columns drawn (user decision, logged).
- [x] The look of unknown-stage columns, the unified colours and the setting (light and dark, desktop
      and phone) is settled in `mockups.html` and its sign-off (signed off 2026-12-26, P1–P6 as
      recommended).

---

## Supporting Research

### Competitive Analysis
Storyline (`github.com/PixeroJan/obsidian-storyline`, main, read 2026-12-21; notes in `research.md` §8):

| Aspect | Storyline | Story Forge (this spec) |
|---|---|---|
| Stage list | Six built-in stages (idea, outlined, draft, written, revised, final), fixed; custom stages appended after them in plugin settings, one list per vault | The scene FileClass's `status` values, in their order, one list per vault; the six `_forge` stages only as fallback (deviation: one fact, one place) |
| Editing the list | Settings: add, relabel, remove custom stages; no reorder; built-ins cannot change | In the FileClass only (Metadata Menu or text); the plugin reads it |
| Rename / remove | Never rewrites scenes; the id stays, only the label changes | Never rewrites scenes; old values become unknown-stage columns (same principle) |
| Colours | Per name, overridable per built-in, own colour per custom stage; unknown `#888` | Per `_forge` name, one system across views; custom and unknown neutral (deviation: no colour picker, Won't Have) |
| "Written" | written, revised, final hard-coded, plus a "counts as written" checkbox per custom stage | "Counts as written from" one stage on, in list order (deviation: the order comes from the FileClass, so a threshold needs no per-stage flag) |
| Board columns | Only stages in use | Every list stage, even empty (deviation: keeps drop targets, as spec 019) |
| Unknown values | Own column per value after the known stages, before "No Status"; a drop there writes the raw value | Same placement, marked as not in the list; drops there are refused (deviation: no value outside the list is written) |
| Matching | Lowercases and trims | Trims, exact case (deviation: matches how the editor compares FileClass values) |

### User Research
No user study. The evidence is:
- issue #15 and gap G3 (`docs/gap-analysis.md`), whose spec 019 progress note names the vocabulary as
  open;
- `docs/views-and-integration.md` ("the `status` vocabulary must be a setting, not a constant");
- the four research passes in `research.md`, which found the two lists, the stray `written`, the two
  colour systems and the drag that erases an unknown stage.

### Market Data
Not applicable. Story Forge is a free Obsidian community plugin, and the comparison that matters is
Storyline, above.

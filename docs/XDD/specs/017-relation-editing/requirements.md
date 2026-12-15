---
title: "Relation editing with kind-aware completion"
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
A writer links a scene to its characters, a character to their allies, or an object to its owner from
whichever Story Forge surface they are looking at, by picking the right note from a short list instead of
typing its exact name from memory.

### Problem Statement
The story model is made of relations: a scene's `pov`, `characters`, `location` and `plotlines`, a
location's `world` and `inhabitants`, an object's `owner`, a character's `allies`, `enemies`, `family`,
and so on. Each is a frontmatter Property holding one or more `[[wikilinks]]`.

Today:
- **The Workbench cannot edit relations at all.** In the sidebar's edit mode, every list and relation field
  is display-only (spec 005 F8; `docs/gap-analysis.md` G13, revised 2026-11-02: *"Relations stay read-only
  in the Workbench until #18"*). A writer who reads a scene in the sidebar and notices a missing character
  has to open the Anvil or Obsidian's Properties panel to add one.
- **The Anvil edits relations blind.** Its editor pane (spec 008) adds a link by plain text: the writer must
  type the target note's exact name. Nothing suggests notes, nothing checks that a `pov` points to a
  character rather than a location, and a typo silently creates a link to a note that does not exist.
- **One relation is not a relation.** `plotlines` on a scene holds `[[plotline]]` links, but the story
  schema declares it as a free list, so the Anvil shows plain chips and stores new entries without
  brackets — breaking the link the moment it is written.
- **Links with a display name break.** A value like `[[Mara Stoneway|Mara]]` is shown as
  `Mara Stoneway|Mara` in the Anvil and does not resolve in the Workbench.

Measured by: of the 16 relation fields across the eight entity kinds (`research.md` §3), 0 are editable in
the Workbench and 0 offer suggestions on either surface; `plotlines` stores unbracketed values when edited.

### Value Proposition
- **Edit where you read.** The sidebar that follows the open note can now fix a relation in place.
- **Pick, don't remember.** Suggestions come from the notes of the right kind — characters for `pov`,
  locations for `world` — within the folders the writer told Story Forge their story lives in.
- **Still plain Properties.** Every value written is a `[[wikilink]]` a human could have typed; nothing
  requires metadata-menu, meta-bind or Dataview, and every change can be undone.

## User Personas

### Primary Persona: The writer maintaining story canon
- **Demographics:** Novelist or series author, adult, comfortable with Obsidian notes and Properties; does
  not edit YAML by hand when they can avoid it; works mostly on desktop, sometimes on a tablet or phone.
- **Goals:** Keep the links between scenes and entities correct while writing — who is in this scene, where
  it happens, which plotline it advances — without leaving the note they are on.
- **Pain Points:** Relations are read-only in the sidebar; in the Anvil they must remember exact note names;
  typos create links to nothing; a list of 40 characters is too long to recall.

### Secondary Personas
**The writer with their own fields.** Has added Properties of their own to a FileClass (for example a
`mentor` link on characters, or a `factions` list) — first-class fields per ADR-0002. Goal: edit those
links the same way as the shipped ones. Pain point: the plugin knows nothing about what such a field
should point to.

**The mobile writer.** Edits on a phone or tablet. Goal: add and remove links by touch. Pain point: the
remove and add controls only reveal themselves on mouse hover.

## User Journey Maps

### Primary User Journey: Fix a scene's cast from the sidebar
1. **Awareness:** Reading *Scene 5* with the Workbench open, the writer sees that Jonas, who speaks in the
   scene, is missing from *Characters*.
2. **Consideration:** Today they would switch to the Anvil and type "Jonas Kell", or open the Properties
   panel.
3. **Adoption:** They select the pencil (edit mode) in the Workbench; *Characters* now shows its chips with
   a remove control each and an add control.
4. **Usage:** They select *add*, type "jo", pick *Jonas Kell* from the suggestions (only characters are
   offered), and select *Save*. The chip appears; the scene note's `characters` list gains `[[Jonas Kell]]`.
5. **Retention:** Undo reverts the save in one step; the same affordance works on every relation of every
   kind, so the sidebar becomes the normal place to maintain links.

### Secondary User Journeys
**Anvil: link with suggestions.** In the Anvil editor pane, the writer sets an object's `owner`: selects
*+ link*, types "ma", picks *Mara Stoneway*. The link is written immediately, as Anvil fields are today,
and is one undo step.

**Forward reference.** The writer names a character who has no note yet: types "Captain Vell", sees no
matching suggestion, presses Enter. The chip is added and shown as unresolved (muted); the note can be
created later and the link then resolves.

**Own field.** The writer's custom `mentor` field has no declared target. Suggestions offer every note in
their story folders; picking one writes a normal link.

**Change of mind.** In the Workbench, the writer removes two chips and adds one, then leaves the note
without saving: nothing is written (spec 014 rule — unsaved typing is discarded when you leave).

**Recovery: write fails.** The file is locked or changed underneath. Workbench: the draft stays with an
error and a Retry. Anvil: the previous value is restored and an error is shown (existing per-surface rules).

## Feature Requirements

### Must Have Features

#### Feature 1: Edit relation and list fields in the Workbench
- **User Story:** As a writer maintaining story canon, I want to add and remove links in the sidebar's edit
  mode so that I can fix a relation without leaving the note I am reading.
- **Acceptance Criteria:**
  - [ ] Given the Workbench is in edit mode on a note, When a field holds a list of links or a single link,
        Then it shows one chip per value, each with a remove control, and an add control
  - [ ] Given a free list field (such as `aliases`), When it is shown in edit mode, Then its entries are
        editable chips that are not links
  - [ ] Given a field that holds one link (such as `pov`), When it already has a value, Then the add control
        is not offered until that value is removed
  - [ ] Given the writer adds or removes a chip, When nothing has been saved yet, Then the note is not
        written, the field is marked as having unsaved changes, and Save is offered for that field
  - [ ] Given a field with unsaved chip changes, When the writer selects Save, Then the note is written once
        with the complete new list and the change is one undo step
  - [ ] Given a single-link field whose only chip was removed, When the writer saves, Then the Property is
        kept and left empty
  - [ ] Given unsaved chip changes, When the writer leaves the note or turns edit mode off, Then the changes
        are discarded and nothing is written
  - [ ] Given unsaved chip changes, When the writer invokes undo, Then undo is refused with the existing
        "save your edit first" message
  - [ ] Given the save fails, When the error is shown, Then the unsaved chips are kept and the writer can
        retry
  - [ ] Given a list that holds values that are not text, or the `type` field, When shown in edit mode, Then
        it stays read-only (existing rule)
  - [ ] Given the Workbench is not in edit mode, When a relation is shown, Then it is displayed as today and
        clicking a chip only follows the link

#### Feature 2: Suggestions from notes of the right kind
- **User Story:** As a writer maintaining story canon, I want the add control to suggest notes of the kind
  the field points to so that I pick the right note without remembering its exact name.
- **Acceptance Criteria:**
  - [ ] Given a field the story schema declares as pointing to one kind (for example `pov` → character),
        When the writer types in the add control, Then the suggestions list only notes of that kind
  - [ ] Given a field declared as pointing to several kinds (`related` on lore), When the writer types,
        Then the suggestions include notes of each of those kinds and no others
  - [ ] Given a field with no declared target (a writer's own field), When the writer types, Then the
        suggestions include all notes
  - [ ] Given the writer has limited Story Forge to some folders, When suggestions are listed, Then only
        notes inside those folders are offered
  - [ ] Given a note is already linked in the field, When suggestions are listed, Then it is not offered
        again
  - [ ] Given the writer picks a suggestion, When it is added, Then the stored value is a `[[wikilink]]` to
        that note, using the shortest link text that unambiguously reaches it
  - [ ] Given suggestions are shown, When the writer uses the keyboard, Then arrow keys move the
        selection, Enter takes the selected suggestion and Escape closes the list without adding
  - [ ] Given the same suggestions exist on both surfaces, When the writer uses the Anvil editor pane,
        Then it offers the same suggestions as the Workbench and keeps writing immediately, one undo step
        per add or remove
  - [ ] Given entity tags or folder scope are changed in settings, When suggestions are next listed, Then
        they reflect the new settings without a reload

#### Feature 3: Links to notes that do not exist yet
- **User Story:** As a writer maintaining story canon, I want to link a name that has no note yet so that I
  can record a relation before I write the entity's note.
- **Acceptance Criteria:**
  - [ ] Given the writer typed text and no suggestion is selected, When they press Enter, Then the text is
        added as a `[[wikilink]]` exactly as typed
  - [ ] Given a chip whose link reaches no note, When it is shown on either surface, Then it is drawn in the
        muted unresolved style and is not clickable
  - [ ] Given an unresolved chip, When a note with that name is created, Then the chip shows as a normal
        link the next time the field is drawn
  - [ ] Given the writer typed only spaces or nothing, When they press Enter, Then nothing is added

#### Feature 4: Links with a display name or heading
- **User Story:** As a writer maintaining story canon, I want links like `[[Mara Stoneway|Mara]]` to show
  and work correctly so that values written elsewhere are not broken by Story Forge.
- **Acceptance Criteria:**
  - [ ] Given a value `[[Target|Display]]`, When shown as a chip on either surface, Then the chip reads
        `Display` and follows the link to `Target`
  - [ ] Given a value `[[Target#Heading]]`, When shown as a chip, Then it resolves to `Target`
  - [ ] Given a list containing such a value, When the writer removes or adds a different chip and the
        change is saved, Then the untouched value is written back exactly as it was

#### Feature 5: `plotlines` is a relation to plotlines
- **User Story:** As a writer maintaining story canon, I want a scene's plotlines to be link chips with
  plotline suggestions so that adding a plotline writes a working link.
- **Acceptance Criteria:**
  - [ ] Given the shipped story schema, When a scene's `plotlines` field is shown, Then it is a list of link
        chips whose suggestions are plotline notes
  - [ ] Given an existing scene with `plotlines` values, When the schema change ships, Then no note needs to
        change and existing values display as links
  - [ ] Given the writer adds a plotline in either surface, When it is saved, Then the stored value is a
        `[[wikilink]]`
  - [ ] Given the shipped FileClass and reference documentation, When regenerated, Then they describe
        `plotlines` as plotline links

### Should Have Features

#### Feature 6: Touch-usable chips
- **User Story:** As a mobile writer, I want the remove and add controls to be visible and large enough to
  tap so that I can edit relations without a mouse.
- **Acceptance Criteria:**
  - [ ] Given a device without hover, When a field is editable, Then every chip's remove control and the add
        control are visible without hovering
  - [ ] Given a phone, When the writer taps a remove control, Then only that chip is affected (targets do not
        overlap)
  - [ ] Given a phone, When suggestions are shown, Then they can be chosen by tap and are not covered by the
        on-screen keyboard

#### Feature 7: Documentation matches the behaviour
- **User Story:** As a writer reading the docs, I want the user guide to say how to edit relations on each
  surface so that I know the sidebar can do it and what the suggestions are based on.
- **Acceptance Criteria:**
  - [ ] Given the Workbench and Anvil guides, When read, Then they describe adding, removing, suggestions,
        unresolved links and saving for relations
  - [ ] Given the gap analysis and integration notes, When read, Then G13 is marked delivered, G14 is no
        longer called open, and no page says relation editing needs metadata-menu or meta-bind

### Could Have Features
- **Disambiguating suggestions.** When two notes share a name, each suggestion shows where it lives.
- **Reorder chips.** Change the order of a list's links (for example cast order) by drag or keyboard.

### Won't Have (This Phase)
- **Editing reverse relations** (*Appears in*, *Scenes here*, *Owns*, sub-locations, *Referenced by*): they
  are derived from other notes; editing them would write those notes.
- **Blocking a link to the wrong kind.** Typed text and off-kind targets are allowed; suggestions guide,
  they do not enforce.
- **Creating the target note from the chip.** Obsidian already creates a note when an unresolved link is
  opened.
- **Using metadata-menu or meta-bind for editing, or reading their query settings.** Chips are Story Forge's
  own (gap-analysis §1.4, ADR-0002).
- **Changing the Anvil's save model.** The Anvil keeps writing each change immediately.
- **Editing relations from the Board, Timeline, Plotgrid or graph** (drag/swimlane writes stay with #7, #8).
- **Changing several notes at once.**

## Detailed Feature Specifications

### Feature: Edit relation and list fields in the Workbench (with suggestions)
**Description:** In edit mode, the Workbench's Codex tab turns each link or free-list field into editable
chips. Changes form a draft per field, exactly like the scalar fields already editable there; Save writes
the whole field once.

**User Flow:**
1. Writer turns on edit mode with the pencil.
2. System shows each list/link field as chips with remove controls and an add control.
3. Writer selects add and types.
4. System lists matching notes of the field's target kind(s) within the story folders, excluding notes
   already linked.
5. Writer picks a suggestion (or presses Enter on free text).
6. System adds the chip to the draft and marks the field as unsaved; Save appears.
7. Writer selects Save.
8. System writes the note once, shows the saved state, and records one undo step.

**Business Rules:**
- Rule 1: Nothing is written before Save; leaving the note or edit mode discards the draft.
- Rule 2: One Save = one write = one undo step, whatever number of chips changed.
- Rule 3: A single-link field holds at most one chip; removing it and saving leaves the Property empty, not
  deleted.
- Rule 4: Suggestions come from the field's declared target kind(s); fields without one suggest all notes;
  folder scope always applies.
- Rule 5: Kind and folder scope follow the plugin settings (configurable entity tags, included folders);
  nothing about kinds is hardcoded.
- Rule 6: Values the writer did not touch are written back unchanged, including display names and
  headings.
- Rule 7: A bare click outside edit mode never writes.

**Edge Cases:**
- The note is changed by another tool while a draft is open → existing Workbench rule for outside changes
  applies (the draft is not silently overwritten).
- The same name exists in two folders → the stored link uses enough of the path to reach the picked note.
- A list field currently holds a single string instead of a list → shown as one chip; saving writes a list.
- An empty Property (`""`, `[]`, absent) → shown as no chips with the add control.
- A very large list → all chips shown; the undo history stores it within its existing size limit.
- No notes of the target kind exist → the suggestion list is empty; free text still works.

## Success Metrics

### Key Performance Indicators
Story Forge has no telemetry and will not add any; success is judged by tests, the reference vault and a
live run.

- **Adoption:** #18 can be closed: every relation field of every shipped kind is editable in the Workbench.
- **Engagement:** Not measured (no telemetry).
- **Quality:** No regression in existing editor, inspector and undo tests; every new acceptance criterion
  has a test that fails when the behaviour is removed; no note is written without a deliberate add, remove
  or Save.
- **Business Impact:** Relation fields editable in the Workbench go from 0 to 16; fields with suggestions
  go from 0 to 16 on both surfaces; `plotlines` stores working links.

### Tracking Requirements
No runtime tracking (no telemetry). Verification events are test and live-run checks:

| Event | Properties | Purpose |
|-------|------------|---------|
| Chip draft saved (test) | field, before, after, writes, undo steps | Proves one write / one step per Save (F1) |
| Suggestions listed (test) | field, target kinds, folder scope, offered notes | Proves kind and scope filtering (F2) |
| Free text added (test) | typed text, stored value, resolved? | Proves forward references (F3) |
| Alias round trip (test) | stored value before/after an unrelated edit | Proves untouched values survive (F4) |
| Schema check (CI) | `schema:check` result | Proves `plotlines` artifacts are regenerated (F5) |
| Live journey (live run) | desktop and emulated mobile, Workbench + Anvil | Proves the journey end to end (F1, F2, F6) |

---

## Constraints and Assumptions

### Constraints
- Story data stays in frontmatter as plain Properties; values are `[[wikilinks]]` a human could have typed
  (repo invariant; spec 008 F5).
- No feature may depend on metadata-menu, meta-bind or Dataview (gap-analysis §1.4).
- A bare click must not change data; edit mode and Save are the deliberate affordances (G9).
- Mockups are a gate: `mockups.html` must be signed off before any UI code.
- The plugin is not desktop-only; the editor must work on mobile.
- Entity kinds and their tags are not hardcoded; they come from the story schema and settings.
- Schema changes follow `docs/schema-change-runbook.md`.

### Assumptions
- Writers mostly link to notes that already exist; forward references are the exception.
- Linking by note name (the shortest unambiguous link) matches how writers already write these Properties
  (seed vault).
- The existing per-surface save models are understood and accepted (Anvil immediate, Workbench draft +
  Save).
- A suggestion list over a few hundred notes is short enough to be useful once filtered by kind and typed
  text.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A chip edit rewrites untouched values differently (quoting, aliases) and produces noisy diffs or broken links | High | Medium | F4 round-trip criteria; untouched values are written back verbatim |
| Workbench draft and outside changes collide, losing a write | High | Low | Reuse the existing Workbench outside-change rule; test it for list fields |
| A remove control is tapped by accident on mobile | Medium | Medium | Workbench writes only on Save; Anvil change is one undo step; F6 non-overlapping targets |
| Suggestions miss notes because kind tags or folders are configured differently | Medium | Medium | Use the same kind and scope rules as every other surface; F2 settings criterion |
| `plotlines` schema change ripples into templates, FileClasses and docs | Low | Medium | Schema runbook; `schema:check` gate |
| The two surfaces' different save models confuse writers | Medium | Low | Mockups show both; guides state the difference (F7) |

## Open Questions

- [x] Where does the target kind come from? — Decided: generated from the story schema, fallback to all
      notes in scope (README decisions log, 2026-12-15).
- [x] Is `plotlines` a relation? — Decided: yes, to plotline (2026-12-15).
- [x] Workbench save model for chips? — Decided: draft + Save (2026-12-15).
- [x] Are links to non-existent notes allowed? — Decided: yes, shown unresolved (2026-12-15).

---

## Supporting Research

### Competitive Analysis
- **Storyline** (the reference model): every detail view is an inline editor with auto-save and undo
  snapshots; we adopt its layout and its display-name handling for links and refuse its ownership of data
  (`docs/storyline-analysis.md` §2, §6). The repo has no record of Storyline's exact relation widget.
- **metadata-menu**: offers link fields filtered by a Dataview query in Obsidian's Properties panel; without
  Dataview it offers every note. Story Forge must not depend on it (`docs/optional-plugins.md`).
- **Obsidian Properties panel**: edits list Properties as plain text pills with link completion over all
  notes, no notion of kind.

### User Research
- Issue #18 and gap G13: the model is relation-centric, and relations are the one thing the sidebar cannot
  edit.
- Spec 005 deferred wikilink-chip editing as a Could; spec 008 delivered plain-text chips in the Anvil only
  and kept the Workbench read-only "until #18".
- Codebase findings and stale-document list: `research.md`.

### Market Data
Not applicable (personal plugin, no market sizing).

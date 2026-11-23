---
title: "Configurable entity tags"
status: draft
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
A writer decides once which tag marks a character, a location, an object, a lore entry, a scene, a plotline and a book, and every part of Story Forge, every file it writes and every note in the vault agrees with that choice.

### Problem Statement
Story Forge recognizes seven entity types by fixed tags (`canon/character`, `canon/location`, `canon/object`, `canon/lore`, `manuscript/scene`, `planning/plotline`, `planning/book`). Only the four built-in Codex collections let the user change a tag, and that change reaches the Codex list alone (issue #43):

- After changing the Characters tag to `people`, the Codex lists the `people` notes, but each card treats them as an unknown kind and shows only a name and an image, with no facts or relations.
- Opening such a note, the Workbench says it "isn't a tracked character", and the Anvil's scene views ignore it.
- A note created from the shipped character template still gets `canon/character`, so it disappears from the Characters collection.
- The FileClasses Story Forge wrote still claim notes by `canon/character`, so the editor loses the character fields for `people` notes.
- Scenes, plotlines and books cannot be retagged at all.

The user docs work around this by telling writers to add `canon/character` or `type: character` next to their own tag (`docs/getting-started.md`, "Bring your existing notes in"). A writer with an existing tag vocabulary has to adopt ours or maintain two tags per note.

### Value Proposition
- **One fact, one place.** The tag of an entity type is set once and drives classification, the Codex, the Workbench, the Anvil, the editor's fields, the story files and the catalog collections. They can no longer disagree.
- **Bring your own vocabulary.** A writer who already tags characters as `people` points Story Forge at that tag instead of retagging the vault.
- **Change your mind safely.** Renaming a tag rewrites it in every note in one confirmed, undoable step, like the Tag Wrangler plugin does, so a tag change never leaves notes behind.

## User Personas

### Primary Persona: Writer with an existing vault
- **Demographics:** Novelist or worldbuilder, comfortable with Obsidian tags and Properties, not a developer. Has tens to hundreds of notes tagged with their own scheme (for example `people`, `places`, `story/scene`).
- **Goals:** Use Story Forge's views on the notes they already have, without retagging the vault by hand or carrying two tags per note.
- **Pain Points:** Today only the Codex follows a changed tag; the Workbench, the Anvil and the editor do not, and the docs ask them to add Story Forge's tags anyway.

### Secondary Personas

#### Writer starting fresh who later renames
- **Demographics:** New Story Forge user who set up the story files with the default tags and created notes from the templates.
- **Goals:** Later switch to a tag they prefer (for example `canon/character` → `cast`) and have every note, template and FileClass follow.
- **Pain Points:** Changing a tag today silently drops every existing note from Story Forge.

## User Journey Maps

### Primary User Journey: Point Story Forge at the tags I already use
1. **Awareness:** The writer opens the Anvil's Codex on a vault tagged `people`; the Characters collection says "No characters found" and offers **Change tag**, or they read "Entity tags" in the getting-started guide.
2. **Consideration:** They can retag every note to `canon/character`, or tell Story Forge that `people` is the character tag.
3. **Adoption:** They open Settings → Scope → Entity tags (or **Change tag**), type `people` for Characters and save.
4. **Usage:** A dialog says that 0 notes carry `canon/character` and 42 notes carry `people`. The dialog also lists the 3 story files (character FileClass, character template, scene FileClass) that will be rewritten with `people`. They choose **Only change the setting**. The Codex, the Workbench, the Anvil and the editor treat the 42 notes as characters, and the FileClass and template now use `people`.
5. **Retention:** New notes from the character template carry `people`; nothing asks for a second tag again.

### Secondary User Journeys

#### Rename a tag across the vault
1. The writer has 30 notes tagged `canon/character` (some in the `tags` Property, some as inline `#canon/character`, two as `#canon/character/villain`) and wants `cast`.
2. They change the Characters tag to `cast`. The dialog says: rename `canon/character` to `cast` in 30 notes, including 2 notes with the child tag `canon/character/villain` (→ `cast/villain`); 3 story files will be updated.
3. They choose **Rename in 30 notes**. Every note now carries `cast`; the story files are rewritten; the views keep showing the same 30 characters.
4. They realise the name was wrong and press undo. The whole rename, including the setting, is reverted in one step.

#### Rename into a tag that is already in use
1. The writer renames `canon/location` to `place`, which 5 notes already carry.
2. The dialog says the rename merges into `place`: 12 notes are renamed and 5 notes already tagged `place` become locations too.
3. They confirm or cancel; cancel changes nothing.

#### Error and recovery paths
- The writer types a tag that another type already uses → the field refuses it and names the other type; nothing is saved.
- A story file was edited by the writer → it is not overwritten; the dialog and the Scope tab say it still uses the old tag.
- A note was changed after the rename → undo leaves that note as it is and says so.

## Feature Requirements

### Must Have Features

#### Feature 1: One tag per entity type, set in one place
- **User Story:** As a writer, I want to set the tag for each of the seven entity types in one settings group so that I decide my tag vocabulary once.
- **Acceptance Criteria:**
  - [ ] Given a fresh install, When the writer opens Settings → Scope, Then an "Entity tags" group lists Character, Location, Object, Lore, Scene, Plotline and Book with the defaults `canon/character`, `canon/location`, `canon/object`, `canon/lore`, `manuscript/scene`, `planning/plotline`, `planning/book`
  - [ ] Given the Characters collection's configure panel in Settings → Library, When the writer looks at its Tag field, Then it shows the Character entity tag, and saving a value there changes the Character entity tag exactly as the Entity tags group does
  - [ ] Given an empty Codex collection, When the writer chooses **Change tag**, Then the settings open with that type's tag field focused
  - [ ] Given a tag field, When the writer clears it and confirms, Then the type returns to its default tag
  - [ ] Given a tag typed with a leading `#`, When it is saved, Then the `#` is dropped
  - [ ] Given a tag that another type already uses, or that is a parent or child of another type's tag (for example `canon` while Lore is `canon/lore`), When the writer tries to save it, Then it is refused with a message naming the other type, and no setting changes
  - [ ] Given a value that is not a valid Obsidian tag (containing spaces, or only digits), When the writer tries to save it, Then it is refused with a message, and no setting changes. A value that is empty after trimming is not refused: it restores the type's default tag (see the clearing criterion above, F1-AC4)
  - [ ] Given fantasy characters, When the Character tag changes, Then fantasy characters follow it; they have no tag of their own

#### Feature 2: Every part of Story Forge classifies by the configured tags
- **User Story:** As a writer, I want the Workbench, the Anvil, the Codex, the cards and the editor to agree on what a character is so that no view treats my notes differently.
- **Acceptance Criteria:**
  - [ ] Given the Character tag is `people`, When a note tagged `people` is active, Then the Workbench shows it as a character with its relations
  - [ ] Given the Character tag is `people`, When the Codex lists the Characters collection, Then each card shows the character's facts and relations, not a bare name
  - [ ] Given the Scene tag is `story/scene`, When the Anvil shows the Timeline, Board, Plotlines or Plotgrid, Then notes tagged `story/scene` are the scenes
  - [ ] Given a note with no configured tag but a `type` Property naming an entity type, When it is classified, Then it is that type, as today
  - [ ] Given a tag change is saved, When any open Workbench or Anvil view is visible, Then it reflects the new classification without reloading Obsidian
  - [ ] Given a note tagged with the old tag after a setting-only change, When it is active, Then the Workbench says it is not a tracked entity, as for any untagged note

#### Feature 3: Tag change dialog with vault-wide rename
- **User Story:** As a writer, I want a tag change to offer renaming the tag in all my notes so that changing my vocabulary never leaves notes behind.
- **Acceptance Criteria:**
  - [ ] Given the writer saves a new tag for a type, When notes carry the old tag, Then a dialog shows the old and new tag, how many notes carry the old tag (counting child tags such as `canon/character/villain` separately), how many already carry the new tag, and which story files and catalog collections would be updated
  - [ ] Given the dialog, When the writer chooses **Rename in N notes**, Then the old tag is replaced by the new one in every note's `tags` Property, in every inline `#tag` in the note text, and in child tags (`canon/character/villain` → `cast/villain`), and the setting is saved
  - [ ] Given the dialog, When the writer chooses **Only change the setting**, Then no note is changed, the setting is saved, and the tag field shows how many notes still carry the old tag and are no longer tracked
  - [ ] Given the dialog, When the writer cancels or closes it, Then nothing changes, including the setting
  - [ ] Given no note carries the old tag, When the writer saves a new tag, Then the setting is saved without the rename choice, and only the story file and catalog consequences are shown
  - [ ] Given the new tag is already carried by notes, When the dialog opens, Then it says the rename merges into the existing tag and how many notes already carry it
  - [ ] Given `#canon/character` inside a code block, inline code, a link target or a URL, When the rename runs, Then that text is not changed
  - [ ] Given a tag that only starts with the old tag's text (`canon/characters`), When the rename runs, Then it is not changed
  - [ ] Given a rename over many notes, When it runs, Then the writer sees progress and a final notice with the number of notes changed and any that could not be changed
  - [ ] Given Story Forge-managed story files, When the rename runs, Then they are not edited as notes; they are handled by Feature 4

#### Feature 4: Story files follow the tag
- **User Story:** As a writer who set up the story files, I want them to use my configured tags so that the editor keeps its fields and new notes from templates get the right tag.
- **Acceptance Criteria:**
  - [ ] Given story files are not yet set up, When the writer sets them up, Then the FileClasses, templates and schema notes use the configured tags, including the relation pickers (for example a scene's characters field offers notes with the configured Character tag)
  - [ ] Given the tag change dialog, When the writer confirms either choice, Then the unedited story files that use the changed tag are rewritten with the new tag as part of that confirmation
  - [ ] Given an unedited story file that could not be rewritten during the confirmation (for example the file was locked), When the step finishes, Then it counts as an update in the Scope tab status line and the Library hint, and **Set up story files** writes it with the current tag
  - [ ] Given a story file the writer edited, When a tag changes, Then it is not overwritten, and the dialog and the Set up story files dialog say it still uses the old tag
  - [ ] Given Lore's related field, which today offers every `canon/…` note, When tags are configured, Then it offers characters, locations, objects and lore by their configured tags

#### Feature 5: Catalog collections follow the tag
- **User Story:** As a writer, I want collections installed from the repo to use my configured tags so that they list my notes.
- **Acceptance Criteria:**
  - [ ] Given the Character tag is `people`, When the writer installs "Characters by role" from the repo, Then the installed collection selects notes tagged `people`
  - [ ] Given an installed, unedited catalog collection that uses a changed tag, When the tag change is confirmed, Then it is updated to the new tag
  - [ ] Given an installed catalog collection the writer edited, When a tag changes, Then it is not overwritten, and the dialog says it still uses the old tag

#### Feature 6: The rename is undoable as one step
- **User Story:** As a writer, I want to undo a rename in one step so that a mistaken tag change costs nothing.
- **Acceptance Criteria:**
  - [ ] Given a completed rename, When the writer uses Story Forge's undo, Then every renamed note, the setting and the rewritten story files and catalog collections return to their state before the rename
  - [ ] Given a note that was changed after the rename, When the writer undoes the rename, Then that note is left as it is and the notice names it
  - [ ] Given a completed rename and undo, When the writer redoes, Then the rename is applied again

### Should Have Features

#### Feature 7: Point out the writer's own collections that use the old tag
- **User Story:** As a writer with my own `.base` or Dataview collections, I want to know which of them still select the old tag so that I can fix them.
- **Acceptance Criteria:**
  - [ ] Given an imported collection whose query names the old tag, When the tag change dialog opens, Then it lists that collection as "still selects the old tag; edit it yourself"
  - [ ] Given no imported collection names the old tag, When the dialog opens, Then no such list is shown

### Could Have Features
- A "Find notes with the old tag" link next to the "no longer tracked" count that opens Obsidian's search for the old tag.

### Won't Have (This Phase)
- A general tag manager for tags that are not entity tags (that is Tag Wrangler's job).
- Renaming tags inside non-Markdown files (canvas, the writer's own `.base` files, scripts); Feature 7 only points them out.
- Changing the `type` Property values or adding new entity types.
- A per-collection tag for the built-in collections that differs from the entity tag; it is exactly what #43 removes.
- Classifying notes by child tags (`canon/character/villain` alone does not make a note a character; only the exact configured tag does, as today).
- Migrating the test vault's own tag vocabulary.

## Detailed Feature Specifications

### Feature: Tag change dialog with vault-wide rename (Feature 3, with 4–6)
**Description:** Saving a new tag for an entity type, from the Entity tags group, a built-in collection's Tag field or **Change tag**, never takes effect silently. It opens one dialog that states every consequence and offers to rename the tag in the vault. Confirming applies the setting, the chosen note changes and the story file and catalog updates together, as one undoable step.

**User Flow:**
1. User types a new tag for a type and commits the field (Enter or leaving the field).
2. System validates the tag. If it is invalid or taken, the field shows why and nothing else happens.
3. System opens the tag change dialog: old → new tag; N notes carry the old tag (of which K through child tags); M notes already carry the new tag (merge); the story files and catalog collections that will be updated; the edited ones that will keep the old tag; (Should) the writer's collections that still select the old tag.
4. User chooses **Rename in N notes**, **Only change the setting** or **Cancel**.
5. System applies the choice with progress, then shows a notice: what changed, what was skipped and why.
6. User can undo the whole step.

**Business Rules:**
- Rule 1: The configured tag is the only tag-based classifier for its type; `type` stays the fallback.
- Rule 2: The seven tags are unique, and none is a parent or child of another.
- Rule 3: A tag change is applied only through the dialog's confirmation. Cancel, Escape and closing change nothing.
- Rule 4: The rename changes only the tag token: the `tags` Property entries, inline `#tags` and their child tags. It never changes other text, and never text in code, links or URLs.
- Rule 5: Story Forge-managed story files and installed catalog collections are rewritten from their shipped source with the new tag, only when unedited. Edited ones are never overwritten.
- Rule 6: Notes are changed only after the writer confirms the rename. A bare click never writes.
- Rule 7: The whole step is one undo group. Undo skips notes changed since the step and reports them.
- Rule 8: The dialog's counts are taken when it opens. Notes that gain or lose the tag before confirming are handled by what is true at confirmation, and the final notice reports the actual numbers.

**Edge Cases:**
- A note carries both the old and the new tag → after the rename it carries the new tag once.
- A note carries the old tag in the Property and inline → both are renamed.
- A note's frontmatter is malformed → it is skipped, named in the notice, and the rest continue.
- A file cannot be written (for example it is locked by sync) → it is skipped and named; the setting is still saved; the notice says those notes still carry the old tag.
- The rename is interrupted (Obsidian closes) → notes already renamed stay renamed; the setting is saved at the start of the step, so classification already follows the new tag; the remaining notes show up in the "no longer tracked" count.
- The new tag equals the old tag → nothing happens, no dialog.
- The writer changes a tag back to its previous value → it is an ordinary tag change with its own dialog.
- Two tag changes in a row before the first rename finishes → the second waits until the first has finished.
- A tag field is committed while the dialog of another type is open → it waits until that dialog closes.
- Inline tag at the end of a sentence (`#cast.`) or followed by punctuation → only the tag is renamed.
- Case: Obsidian treats tags case-insensitively → matching ignores case; the renamed tag is written exactly as the writer typed it.

## Success Metrics

### Key Performance Indicators
Story Forge collects no telemetry (PRIVACY.md), so success is measured by tests and a live walk, not by usage data.

- **Adoption:** The "Bring your existing notes in" workaround disappears from the docs; no doc asks for a second tag.
- **Engagement:** n/a (no usage tracking).
- **Quality:** In the live walk, after changing each of the seven tags, every view (Workbench, Anvil Codex/Timeline/Board/Plotlines/Plotgrid, cards, editor) shows the same set of entities; a rename over the test vault leaves zero notes with the old tag outside code; undo restores the vault byte-identically for notes not touched since.
- **Business Impact:** #43 closed; no new issue about views disagreeing on what an entity is.

### Tracking Requirements

| Event | Properties | Purpose |
|-------|------------|---------|
| None (no telemetry) | — | Story Forge does not track usage. Verification is by automated tests and the documented live walk. |

---

## Constraints and Assumptions

### Constraints
- Story data stays in the notes; Story Forge keeps no shadow copy of which notes are which type.
- Nothing writes without the writer's confirmation; a bare click never writes.
- The community-plugin rules apply (no disabled lint rules, vault writes through Obsidian's file APIs, works on mobile).
- The shipped story files and catalog sources stay generated from `schema/*.json` and `catalog/`; the CI drift gates must keep passing.
- `_forge` (the schema hub) is told about the schema text change: tags become settings with the current values as defaults.
- UI changes need HTML mockups signed off before coding (repo rule).

### Assumptions
- No user vault carries data that needs migrating; only the development test vault exists.
- Writers' tags follow Obsidian's tag rules; Story Forge does not need to support tags Obsidian itself would not recognize.
- Obsidian's metadata cache reports inline and frontmatter tags for every note.
- Tag Wrangler's behaviour (frontmatter, inline and child tags, merge warning) is what writers expect from a rename.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| The rename damages note text (first time Story Forge edits note bodies) | High | Medium | Only the tag token changes; code, links and URLs are excluded; tests over a corpus of tricky notes; undo as one group; the dialog states the count before anything is written |
| A rename over a large vault is slow or interrupted | Medium | Medium | Progress, per-note writes, a notice listing what was done; the setting is saved first so classification is consistent; leftovers show in the "no longer tracked" count |
| Undo of text edits conflicts with later edits | Medium | Medium | Undo skips notes changed since the rename and names them |
| Views keep stale classification after a change | Medium | Medium | Every view reacts to the tag change without reload (Feature 2 AC) |
| Users conflate the Library Tag field with the entity tag | Low | Medium | The field is the same value; the configure panel says so |
| `_forge` and Story Forge drift on the tag vocabulary | Low | Low | Handoff note to `_forge`; defaults unchanged |

## Open Questions

- [x] Where are tags set? → Scope tab "Entity tags", Library Tag field edits the same value (2026-11-21)
- [x] What happens to story files? → unedited ones are updated with the new tag (2026-11-21)
- [x] Catalog collections? → placeholders at install, updated on tag change (2026-11-21)
- [x] Notes with the old tag? → dialog with rename (frontmatter, inline, child tags) or setting-only, undoable (2026-11-21)
- [ ] Wording and layout of the Entity tags group and the dialog → resolved in the mockups

---

## Supporting Research

### Competitive Analysis
- **Storyline** (the reference model, `docs/storyline-analysis.md`) owns its entity types in its own database; it has no tag vocabulary to configure. Story Forge's tag-based model is the deliberate difference, and this feature makes it the writer's vocabulary rather than ours.
- **Tag Wrangler** (pjeby/tag-wrangler) renames a tag across the vault, in frontmatter, inline and in child tags, and warns before merging into an existing tag. The rename in Feature 3 follows that behaviour.
- **Metadata Menu** (which the FileClasses target) matches FileClasses to notes by `tagNames`; it does not follow a renamed tag by itself, which is why the story files must be rewritten (Feature 4).

### User Research
- Issue #43, found while writing `docs/getting-started.md`: the docs had to explain that **Change tag** only affects the Codex and that books, plotlines and scenes have fixed tags.
- User decisions 2026-11-21 (spec README Decisions Log): tags must never diverge; rename like Tag Wrangler; undo as one group.

### Market Data
Not applicable: Story Forge is a free community plugin; no market data was gathered.

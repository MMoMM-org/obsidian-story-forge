---
title: "Codex sections as catalog views"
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
What the Workbench's Codex tab lists for a note is defined by editable views in the vault, not by plugin
code — while the plugin keeps working, unchanged, for anyone without Dataview.

### Problem Statement
The Codex tab (the Workbench sidebar's first tab, which follows the open note) draws one panel per entity
kind. Every list in that panel is hardcoded in the plugin. To change what a location's *Scenes here* list
shows — sort it by story day, add a status column, add a list the plugin does not have — a writer needs a
new plugin release.

Evidence:
- Issue #11 / gap G2 (`docs/gap-analysis.md` §2.A): `DESIGN.md` §3 promised the curated catalog would be
  *seeded with the `_forge` view set*, and `storyline-analysis.md` §5 classified those views as declarative
  queries. They shipped as code instead, so the "views as data" substrate (epic #9) was never proven on the
  surface that uses it most.
- Spec 004 F7 already asked for these views as query notes with a native fallback; it was not delivered.
- Spec 008 shipped one note-scoped catalog view (`scenes-with-this-note`), but only as a separate Workbench
  tab, not inside the panel.
- The draft query notes in the reference vault (`test/StoryForge/sf-views/`) hardcode folders and one of
  them queries the wrong direction (`research.md` §3): without shipped, maintained views, writers who try
  this end up with broken copies.

Measured by: the number of Codex-tab lists a writer can change without a release — today 0 of 7.

### Value Proposition
- **Change a panel by editing a note.** Each list is a short Dataview query in a normal note.
- **Nothing breaks without Dataview.** Every shipped list keeps its built-in drawing as the fallback.
- **Add your own lists** to a kind's panel, next to the shipped ones, from the same Library.
- **One place to manage it**: the Library, where collections already live.

## User Personas

### Primary Persona: The writer who uses Dataview
- **Demographics:** Novelist or series author, adult, comfortable with Obsidian and frontmatter; reads and
  lightly edits Dataview queries, does not write plugin code.
- **Goals:** While writing a scene or reviewing an entity, see the related scenes in the order and with the
  columns that matter for this story (story day, status).
- **Pain Points:** The lists are fixed; sorting by file name is not story order; extra lists require
  asking for a release.

### Secondary Personas
**The view author.** A writer or a helper who builds their own Dataview views (often with Claude) for
categories the plugin does not ship. Goal: put such a view into an entity's panel, not only into a
separate tab. Pain point: today a note-scoped view can only be a tab of its own.

**The writer without Dataview.** Uses Story Forge on a minimal setup, on mobile, or with Dataview
disabled. Goal: the panel keeps working exactly as before. Pain point: any feature that silently assumes
Dataview leaves them with empty or broken panels.

## User Journey Maps

### Primary User Journey: Switch a panel's lists to views and adjust one
1. **Awareness:** The writer notices a location's *Scenes here* list is sorted by file name, not by story day.
2. **Consideration:** Options are waiting for a release, or using a separate Dataview note outside the panel.
3. **Adoption:** *Set up story files* offers a set named *Codex sections*; the writer includes it.
4. **Usage:** The lists in the Codex tab now come from views, sorted by story day. The writer opens the
   *Scenes here* view note and adds a status column; the panel shows it on the next note switch.
5. **Retention:** Every further change is a note edit; the Library shows which sections are views.

### Secondary User Journeys
**View author adds a section.** They write a Dataview view note that names the kind it belongs to and that
it is a section, import it from the vault, and see it appear in that kind's section list in the Library and
in the Codex tab for every note of that kind. They reorder it above *Appears in*.

**Writer without Dataview.** Story files may or may not be set up. The Codex tab draws every shipped list
natively, as today. A section that exists only as a view (a user section) is not drawn; one hint says that
some sections need Dataview.

**Recovery: a view note is broken or deleted.** The writer edited a view and introduced an error, or deleted
the note. The section shows Dataview's own error (broken query) or falls back to the native list (missing
note); *Set up story files* offers to recreate a deleted shipped view.

## Feature Requirements

### Must Have Features

#### Feature 1: Shipped section views
- **User Story:** As a writer who uses Dataview, I want the Codex tab's scene lists to be shipped as
  Dataview views so that I can change them without a release.
- **Scope:** seven sections — character *Appears in*, location *Scenes here*, object *Appears in*, lore
  *Referenced by*, plotline *Scenes*, book *Scenes*, scene *Plotlines*. Each lists the same notes as the
  native section (with the deviations below), sorted by story day where it lists scenes.
- **Acceptance Criteria:**
  - [ ] Given the shipped sections are installed and Dataview is enabled, When a location note is open, Then
    *Scenes here* lists every scene whose `location` names that note, sorted by `storyDay`, then name
  - [ ] Given the same, When a character note is open, Then *Appears in* lists every scene naming the
    character as point of view or character, once per scene, marked "pov" where it is the point of view
  - [ ] Given the same, When an object note is open, Then *Appears in* lists every scene that links to it in
    a property or in its text, as the native list does; When a lore note is open, Then *Referenced by* also
    lists notes of any kind that link to it only in their text (recorded deviation: native counts only
    scenes' text links)
  - [ ] Given the user renamed an entity tag in Settings, When the shipped views are re-applied by the
    story-files update, Then they select by the new tag

#### Feature 2: Install with "Set up story files"
- **User Story:** As a writer, I want the section views to arrive with the other story files so that I set
  them up once, deliberately, and can see what is written.
- **Acceptance Criteria:**
  - [ ] Given story files are not set up, When the setup dialog opens, Then it shows a fourth set *Codex
    sections* with its file count and target folder, included by default
  - [ ] Given the writer unticks *Codex sections*, When they confirm, Then no section view is written and the
    Codex tab stays native
  - [ ] Given a section view note exists and the writer edited it, When the setup dialog opens after a
    plugin update, Then that file is kept, never overwritten, as for every other story file
  - [ ] Given Story Forge loads or Obsidian starts, When nothing was confirmed by the writer, Then no section
    view file is written

#### Feature 3: Codex tab draws sections from views, natively as fallback
- **User Story:** As a writer, I want each list in the panel to come from its view when it can, and from the
  built-in drawing when it cannot, so that the panel is never empty or broken.
- **Acceptance Criteria:**
  - [ ] Given a section's view is installed and enabled and Dataview is enabled, When a note of that kind
    is open, Then the section is drawn from the view
  - [ ] Given the view is not installed, is disabled in the Library, or Dataview is absent or disabled,
    When a note of that kind is open, Then that one section is drawn natively and the others are unaffected
  - [ ] Given several sections are drawn from views, When the writer switches notes quickly, Then the
    sections appear in their configured order and none shows content of a previous note
  - [ ] Given Obsidian is starting and Dataview is not ready yet, When Dataview becomes ready, Then the open
    panel redraws its sections from views without the writer doing anything
  - [ ] Given the panel is in edit mode, When the writer toggles edit mode, Then edit mode behaves as today
  - [ ] Given the profile tile, Facts, Fantasy, Reading order, Within and the collection sections
    (Characters, Locations, Objects, Lore), When any note is open, Then they are drawn exactly as today

#### Feature 4: Section header count and empty behaviour
- **User Story:** As a writer, I want view sections to look like the native ones — a count in the header and
  no "No results" noise — so that the panel reads as one surface.
- **Acceptance Criteria:**
  - [ ] Given a view section lists 4 notes, When it is drawn, Then its header shows the count 4
  - [ ] Given a view says empty sections are hidden, When it finds nothing, Then the section is not drawn
  - [ ] Given a view gives an empty text, When it finds nothing, Then the section shows that text instead of
    Dataview's "No results to show"
  - [ ] Given a view says neither, When it finds nothing, Then the section shows the native empty text of
    that kind of list ("No scenes yet.")

#### Feature 5: Links in view sections behave like native rows
- **User Story:** As a writer, I want clicking a note in a view section to do what clicking it in a native
  section does, so that the panel behaves the same however it is drawn.
- **Acceptance Criteria:**
  - [ ] Given the link-click setting is "show in Workbench", When the writer clicks a scene in a view
    section, Then the Workbench drills into that scene and Back returns
  - [ ] Given the same setting, When the writer Cmd/Ctrl-clicks it, Then the note opens in the editor
  - [ ] Given any click in a view section, When it happens, Then no note is changed

#### Feature 6: User sections
- **User Story:** As a view author, I want to import my own Dataview view as a section of a kind's panel so
  that the panel shows what my story needs.
- **Acceptance Criteria:**
  - [ ] Given a vault note that is a Dataview (DQL) view declaring it is a section for kind "location",
    When the author imports it, Then it appears in the Library's section list for Locations and in the
    Codex tab of every location note
  - [ ] Given such a view declares two kinds, When imported, Then it appears for both
  - [ ] Given a DataviewJS or Bases view declaring it is a section, When the author tries to import it, Then
    the import is refused with a reason that says sections must be Dataview queries
  - [ ] Given a view names a kind Story Forge does not know, When imported, Then the import is refused naming
    the unknown kind and the known ones
  - [ ] Given Dataview is absent, When a note of that kind is open, Then the user section is not drawn and the
    panel shows one hint that a number of sections need Dataview

#### Feature 7: Manage sections per kind in the Library
- **User Story:** As a writer, I want to turn sections on or off and reorder them per kind so that each
  panel shows what I care about, in my order.
- **Acceptance Criteria:**
  - [ ] Given the Library, When the writer opens the section list, Then sections are grouped by kind, each
    row showing its name, whether it is shipped or imported, and whether it is drawn by a view ("view"), natively
    ("built-in list") or, for an imported section while Dataview is off, not drawn ("needs Dataview")
  - [ ] Given the writer turns a shipped section off, When a note of that kind is open, Then the section is
    not drawn at all (neither as view nor natively)
  - [ ] Given the writer moves a section up, When a note of that kind is open, Then the panel shows it in
    the new order
  - [ ] Given the writer removes an imported section, When confirmed, Then it leaves the list and the panel,
    and its id leaves every kind's order and off lists; its vault note is not deleted
  - [ ] Given the settings were changed, When Obsidian restarts, Then order and on/off are kept

### Should Have Features
- **Section marker.** A view-drawn section shows a quiet "view" label; hovering shows the note path, so a
  writer knows which note to edit (mockups P1, signed off).

### Could Have Features
- **Remember collapsed sections** per kind across note switches and restarts (operational state).

### Won't Have (This Phase)
- **Collection sections as views.** Characters / Locations / Objects / Lore stay native: they follow
  Library order, the per-collection Workbench switch and folder scope.
- **The panel frame as views:** profile tile, Facts, Fantasy, Reading order, Within, edit mode.
- **DataviewJS or Bases sections.**
- **Folder scope for view sections.** Native backlinks ignore folder scope too; a scope token for Dataview
  queries is later work.
- **Richer views** than parity: facts per linked character (view-roadmap V1), the full `world` chain (V2),
  "characters involved" for plotlines.
- **Binding sections to user collections or to the unknown kind.**
- **Longform-aware ordering** (ADR-0004, separate spec).

## Detailed Feature Specifications

### Feature: Codex tab draws sections from views, natively as fallback (F3)
**Description:** For the open note's kind, the panel builds its section list from the Library's section
settings for that kind (order and on/off). For each section that is on, it draws the view if it can and the
native section otherwise.

**User Flow:**
1. Writer opens a location note.
2. System draws the frame (tile, Facts, Within) and the collection sections as today.
3. System reserves one slot per enabled kind section, in the configured order.
4. System fills each slot: from its view when installed, enabled and Dataview is ready; otherwise natively;
   a user section with no native counterpart stays empty and is counted for the hint.
5. Writer switches to a scene; slots of the previous note are discarded before the new note's are filled.

**Business Rules:**
- Rule 1: The fallback decision is per section, never per panel.
- Rule 2: A section turned off in the Library is not drawn in either form.
- Rule 3: Order is the configured order, independent of which section finishes first.
- Rule 4: Section views are read-only; nothing in a section writes to a note.
- Rule 5: Only Dataview (DQL) views can be sections.
- Rule 6: Kinds are the kinds of the story schema; `character-fantasy` notes count as characters.

**Edge Cases:**
- View note deleted after install → native section; the setup dialog offers to recreate it.
- View note edited into an invalid query → Dataview's error is shown inside that section only.
- Dataview enabled but its index still building → sections redraw when the index is ready.
- Two user sections with the same name for one kind → both listed; the Library shows their note paths.
- A tag renamed while views are installed → the story-files update re-applies the new tag (F1).
- The note's kind changes (tag edited) while open → the panel redraws with the new kind's sections.

## Success Metrics

### Key Performance Indicators
Story Forge has no telemetry and will not add any; success is judged by tests, the reference vault and issue
feedback.

- **Adoption:** #11 can be closed: all 7 lists ship as views with native fallback.
- **Engagement:** Not measured (no telemetry).
- **Quality:** Panels with sections from views show the same notes as native, apart from the two recorded
  deviations; no regression in the panel tests; no file written on load.
- **Business Impact:** The number of Codex lists changeable without a release goes from 0 to 7, plus any
  user section.

### Tracking Requirements
No runtime tracking (no telemetry). Verification events are test and live-run checks:

| Event | Properties | Purpose |
|-------|------------|---------|
| Section drawn (test) | kind, section, view or native | Proves per-section fallback (F3) |
| Story files setup (live run) | sets chosen, files written | Proves install path (F2) |
| Import refused (test) | reason | Proves DQL-only and kind validation (F6) |

---

## Constraints and Assumptions

### Constraints
- Story data stays in frontmatter; section settings (order, on/off) are operational state in the plugin's
  data file (repo invariant).
- No vault file is written on load (spec 010).
- Mockups are a gate: `mockups.html` must be signed off before code.
- Must work on mobile with Dataview (DQL) and without it.
- Kinds are not hardcoded; they come from the story schema.

### Assumptions
- Writers who want to edit views have Dataview installed; the others are served by the native fallback.
- The existing story-files setup and Library are the accepted places to install and manage view notes.
- Dataview's query language can express the seven sections at parity (checked in `research.md` §2).

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| Several queries per note switch make the panel slow or flicker | Medium | Medium | Fixed slots per section; redraw only on real changes; measured in the live run, never as a gate |
| View output looks different from native rows | Medium | High | Count and empty behaviour (F4), link behaviour (F5); mockups decide the look |
| Writers edit a shipped view into a broken query | Low | Medium | Error stays inside that section; setup can recreate a deleted view |
| Semantic drift: Dataview's tag match includes child tags | Low | Low | Documented; matches the user's intent in practice |
| Dataview not ready at startup leaves empty sections | Medium | High | Redraw on Dataview ready (F3) |

## Open Questions

- [x] Install path → *Set up story files*, fourth set (decided 2026-12-14)
- [x] DQL-only → yes (decided 2026-12-14)
- [x] Target folder for the *Codex sections* set → `00 Meta/Sections` (mockups P4, signed off)
- [x] Section list in the Library → a *Sections* list after Collections and Cards (mockups P5, signed off)

---

## Supporting Research

### Competitive Analysis
Storyline (the reference model) draws fixed per-entity panels (Inspector/InfoPanel: sections, pills,
portrait) from its own data layer — not editable by the writer. Longform Extended adds fixed generated
views. Novel-kit offers configurable field walls, but on its own folder model. Editable per-entity panel
sections driven by plain queries over frontmatter are not offered by any of them.

### User Research
Owner decisions recorded in the spec README (2026-12-14): sections become views while the frame stays
native; install through story files; manage through the Library; DQL only; parity first. Gap analysis G2
and spec 004 F7 record the original intent.

### Market Data
Not applicable (personal/community plugin, no market sizing).

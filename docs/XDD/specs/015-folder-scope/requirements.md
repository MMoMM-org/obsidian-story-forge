---
title: "Folder scope: Included folders and curated Bases that follow it"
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

## Output Schema

### PRD Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | Spec identifier (NNN-name format) |
| title | string | Yes | Feature title |
| status | enum: `DRAFT`, `IN_REVIEW`, `COMPLETE` | Yes | Document readiness |
| sections | SectionStatus[] | Yes | Status of each PRD section |
| clarificationsRemaining | number | Yes | Count of `[NEEDS CLARIFICATION]` markers |
| acceptanceCriteria | number | Yes | Total testable acceptance criteria defined |
| openQuestions | string[] | No | Unresolved items requiring stakeholder input |

### SectionStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | string | Yes | Section name |
| status | enum: `COMPLETE`, `NEEDS_CLARIFICATION`, `IN_PROGRESS` | Yes | Current state |
| detail | string | No | What clarification is needed or what's in progress |

---

## Product Overview

### Vision
A writer whose story lives in one part of a larger vault can tell Story Forge "my story is
*here*" once, and every Story Forge view, including the curated Bases it installed, shows
only that part.

### Problem Statement
Story Forge's scope today is **the whole vault minus Excluded folders** (default `00 Meta`).
Two gaps remain from issue #14 (gap G4, `docs/gap-analysis.md` §2.A):

1. **No way to include.** A writer who keeps several projects, a journal or reference material
   in the same vault has to list *every other* top-level folder under Excluded folders, and
   amend that list each time a folder is added. Any note elsewhere in the vault that carries a
   story tag (`#character`, `#scene`, …) leaks into the Workbench Navigator, the Anvil
   (Timeline, Board, Plotgrid, Plotlines) and the Codex collections. The gap analysis names
   this "the sharpest remaining contradiction" with the plugin's "no structure lock-in" pitch.
2. **Curated Bases ignore the setting.** The one shipped curated Base,
   `characters-by-role.base`, carries a hard-coded "not in `00 Meta`" filter. A writer who
   moved their meta folder, or emptied Excluded folders, gets a view that disagrees with every
   other Story Forge view. Changing Excluded folders never reaches an installed Base, yet the
   Library shows that collection as "Same as Scope", which is untrue.

Consequence: in a mixed vault the views are wrong, and the only remedy (an ever-growing
exclusion list) is brittle; and one installed view silently disagrees with the rest.

### Value Proposition
- **One setting, all views.** Name the story's folder(s) once; the Workbench, the Anvil, the
  Codex collections and the curated Bases all honour it.
- **Nothing changes for anyone who does not opt in.** An empty Included folders list means
  "the whole vault", exactly today's behaviour.
- **No layout lock-in.** Notes are still *selected* by tag; folders only *narrow* the
  selection. No folder structure is required (CON-7's intent, amended wording).

## User Personas

### Primary Persona: Mixed-vault writer
- **Demographics:** Fiction writer, any age; comfortable with Obsidian settings and folders,
  not with query syntax. Keeps one vault for several things (other projects, notes, a journal).
- **Goals:** See only *this* story's entities and scenes in Story Forge, without reorganising
  the vault or retagging notes elsewhere.
- **Pain Points:** Tagged notes from other projects show up in the Navigator, Timeline and
  Codex; the only workaround is excluding every other folder by hand and keeping that list
  current.

### Secondary Personas
**Relocated-meta writer** — keeps Story Forge's own files (FileClasses, Templates, Schema,
Bases) somewhere other than `00 Meta`, or has deliberately cleared Excluded folders.
- **Demographics:** Same profile as above; customised the Vault folders settings once.
- **Goals:** Every view, including the curated Bases installed from the repo, follows the
  folders they configured.
- **Pain Points:** The installed `characters-by-role` Base still filters `00 Meta`, so it
  shows meta notes or hides real ones, and nothing tells them why.

## User Journey Maps

### Primary User Journey: Scope Story Forge to one story folder
1. **Awareness:** The writer opens the Navigator or a Codex collection and sees characters or
   scenes from another project.
2. **Consideration:** They look in Story Forge settings under Vault folders; today they would
   find only Excluded folders.
3. **Adoption:** They see **Included folders**, described as "leave empty for the whole vault".
4. **Usage:** They type or pick `Novels/Ashfall` (folder suggester). Views refresh; only notes
   under that folder, minus Excluded folders, appear.
5. **Retention:** Adding new folders elsewhere in the vault needs no settings change.

### Secondary User Journeys
**Curated Base follows a scope change (relocated-meta writer).**
1. The writer has installed `characters-by-role` from Browse repo.
2. They change Excluded folders (or Included folders).
3. The installed Base is rewritten to match, if they have not edited it; if they have, it is
   left alone and they are told it was skipped because it was edited.
4. The Library no longer claims "Same as Scope" for a Base that does not follow it.

**Fresh install of a curated Base.** A writer with a non-default scope installs
`characters-by-role` for the first time; it arrives already matching their folders.

## Feature Requirements

### Must Have Features

#### Feature 1: Included folders setting
- **User Story:** As a mixed-vault writer, I want to name the folders my story lives in so
  that Story Forge ignores tagged notes everywhere else.
- **Acceptance Criteria (Gherkin Format):**
  - [ ] Given a fresh install, When the writer opens Story Forge settings, Then the Vault
        folders group shows an **Included folders** field next to Excluded folders, empty, with
        text saying that empty means the whole vault
  - [ ] Given Included folders is empty, When any Story Forge view renders, Then it shows
        exactly what it showed before this feature (no regression)
  - [ ] Given the writer types in Included folders, When they type part of a folder name, Then
        the same folder suggester as Excluded folders completes the current comma-separated entry
  - [ ] Given Included folders is changed, When the writer reopens settings or restarts
        Obsidian, Then the value is kept

#### Feature 2: Every scoped view honours Included folders
- **User Story:** As a mixed-vault writer, I want the Navigator, the Anvil views and the Codex
  collections to show only notes inside my included folders so that the views match my story.
- **Acceptance Criteria (Gherkin Format):**
  - [ ] Given Included folders = `Novels/Ashfall` and a `#character` note in `Journal/`, When the
        Workbench Navigator, the Anvil (Timeline, Board, Plotgrid, Plotlines) or a built-in Codex
        collection renders, Then the `Journal/` note does not appear
  - [ ] Given Included folders = `Novels/Ashfall`, When a note lives in `Novels/Ashfall/Cast/`,
        Then it is in scope (subfolders count)
  - [ ] Given Included folders = `Novels/Ash`, When a note lives in `Novels/Ashfall/`, Then it is
        **not** in scope (whole folder names match, not text prefixes)
  - [ ] Given Included folders = `Novels/Ashfall` and Excluded folders = `Novels/Ashfall/Drafts`,
        When a note lives in `Novels/Ashfall/Drafts/`, Then it is out of scope (excluded wins)
  - [ ] Given the active note is a book or plotline whose linked scenes include one outside the
        included folders, When the Anvil or Navigator scopes to that book or plotline, Then that
        scene is left out
  - [ ] Given a built-in collection with its own Excluded folders list, When it renders, Then it
        uses its own exclusions **and** the global Included folders
  - [ ] Given Included folders names a folder that does not exist, When views render, Then they
        show nothing from it (no error)

#### Feature 3: Curated Bases follow the scope
- **User Story:** As a relocated-meta writer, I want the curated Bases Story Forge installs to
  use my folder settings so that they agree with every other Story Forge view.
- **Acceptance Criteria (Gherkin Format):**
  - [ ] Given Excluded folders = `Meta` and Included folders = `Novels`, When the writer installs
        `characters-by-role` from Browse repo, Then the installed Base leaves out `Meta` and keeps
        only notes under `Novels`
  - [ ] Given Included folders and Excluded folders are both empty, When the Base is installed,
        Then it filters by tag only
  - [ ] Given an installed curated Base the writer has not edited, When Included or Excluded
        folders change, Then the Base file is rewritten to match the new folders
  - [ ] Given an installed curated Base the writer has edited, When the folders change, Then the
        file is not touched and the writer is told it was skipped because it was edited
  - [ ] Given a curated Base installed before this feature (hard-coded `00 Meta`), When the
        writer updates it from Browse repo, Then the updated copy follows the scope
  - [ ] Given a Base collection imported from the writer's own vault, When folders change, Then
        its file is never modified
  - [ ] Given a curated Base collection, When the Library shows its folders, Then it states the
        folders actually in the file, not "Same as Scope" unless that is true

### Should Have Features

#### Feature 4: Forgiving folder entries
- **User Story:** As any writer, I want `Novels/Ashfall/` or `/Novels/Ashfall` to work like
  `Novels/Ashfall` so that a stray slash does not silently empty my views.
- **Acceptance Criteria (Gherkin Format):**
  - [ ] Given an entry with a leading or trailing slash in Included or Excluded folders, When it
        is saved, Then it behaves exactly like the entry without slashes
  - [ ] Given blank entries (e.g. `A, , B`), When saved, Then they are ignored

#### Feature 5: Story files warning respects Included folders
- **User Story:** As a mixed-vault writer, I want the "Set up story files" dialog to warn me only
  when the story-file folders would actually be in scope.
- **Acceptance Criteria (Gherkin Format):**
  - [ ] Given Included folders = `Novels` and the FileClasses folder `00 Meta/FileClasses`, When
        the dialog opens, Then it does not warn that the folder is in scope (it is outside
        Included folders)
  - [ ] Given Included folders is empty and the FileClasses folder is not excluded, When the
        dialog opens, Then it warns as it does today

### Could Have Features
- A hint under Included folders when an entry names a folder that does not exist in the vault.

### Won't Have (This Phase)
- **Per-collection Included folders.** Included folders is global only (decision 2026-12-09).
- **Following folder renames.** Renaming or deleting an included or excluded folder does not
  update the settings; this is today's behaviour for Excluded folders and stays out of scope.
- **Filtering Dataview collections or Bases imported from the vault.** These are read, never
  patched (ADR-34); they keep their own filters.
- **Scope by book** (restricting views to one book's backlinks) — a different idea from #14.
- **Case-insensitive folder matching.**

## Detailed Feature Specifications

### Feature: Curated Bases follow the scope (Feature 3)
**Description:** A curated Base is copied from the repo catalog into the vault at install. Its
folder filter is no longer fixed text; it is filled in from the writer's folder settings at
install and refilled when those settings change, as long as the writer has not edited the file.

**User Flow:**
1. Writer installs `characters-by-role` from Browse repo.
2. System writes the Base with a folder filter matching the current Included and Excluded
   folders, and remembers which folders it used.
3. Writer later changes Excluded or Included folders.
4. System checks each installed curated Base: unchanged since install → rewritten with the new
   folders; edited → left alone, and the writer is notified it was skipped.

**Business Rules:**
- Rule 1: The folders a curated Base uses are the collection's effective folders: the global
  Included folders, and the collection's own Excluded folders if set, otherwise the global ones.
- Rule 2: Empty Included folders adds no include condition; empty Excluded folders adds no
  exclude condition. Both empty → tag-only filter.
- Rule 3: A file the writer edited is never overwritten (same rule as for tag changes today).
- Rule 4: Only curated Bases installed by Story Forge are rewritten; files the writer brought
  in are never touched.

**Edge Cases:**
- Folder names with spaces or quotes → Expected: the filter still matches exactly that folder.
- Base installed before this feature → Expected: treated as edited-or-outdated; the writer
  gets the scope-following version by updating from Browse repo; never rewritten silently.
- Folders change while the Base file is missing from disk → Expected: nothing is recreated;
  no error.
- Several folder changes in quick succession → Expected: the file ends up matching the last
  saved setting.

## Success Metrics

### Key Performance Indicators
Story Forge has no telemetry and will not add any; success is judged by tests, the reference
vault and issue feedback.

- **Adoption:** #14 can be closed; no new issue reports tagged notes leaking from outside the
  configured folders.
- **Engagement:** Not measured (no telemetry).
- **Quality:** Zero views that disagree on scope: every scoped view and the curated Base give the
  same membership for the same vault in automated tests; no regression with empty Included
  folders.
- **Business Impact:** G4 closed in `docs/gap-analysis.md`.

### Tracking Requirements
No runtime tracking (privacy; Obsidian community guidelines discourage telemetry).
Verification instead:

| Event | Properties | Purpose |
|-------|------------|---------|
| Automated membership test per view | vault fixture, Included/Excluded folders | Prove all views agree on scope |
| Reference vault check (`test/StoryForge`) | Included folders set to one subfolder | Manual sign-off before release |

---

## Constraints and Assumptions

### Constraints
- **CON-7 amended, not dropped:** notes are selected by tag; folders may include and exclude
  but no feature may require a particular folder layout. Empty Included folders must equal
  today's behaviour.
- **Story data stays in frontmatter;** the folder settings are operational state in the
  plugin's settings.
- **Mockups gate:** the settings change (Included folders field, Library folder line, skipped-
  Base notice) gets HTML mockups in this spec's `mockups.html` and sign-off before coding.
- Must run on desktop and mobile; Bases requires Obsidian 1.10+ (plugin minimum is 1.13.0).

### Assumptions
- Writers who need scoping keep their story under one or a few folders.
- A curated Base's folder filter can express "in any of these folders" and "in none of those".
- Only one curated Base ships today (`characters-by-role`); future curated Bases follow the same
  rule.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A typo in Included folders empties every view | High | Medium | Empty-state text in views stays explanatory; Could-have hint for non-existent folders; Feature 4 normalisation |
| A view is missed and disagrees on scope | Medium | Medium | One shared scope rule; membership test per view (Tracking) |
| Rewriting a Base the writer customised | High | Low | Only unchanged files are rewritten (Rule 3), as for tags today |
| Older installed Base never follows scope | Low | High | Documented; update from Browse repo; Library shows its real folders |
| Docs still point to the removed "Scope" tab | Low | High | Update `docs/getting-started.md`, `docs/troubleshooting.md`, `docs/configuration.md`, glossary |

## Open Questions

- [x] Amend CON-7 for an include list? → Yes (2026-12-09).
- [x] How do curated Bases follow settings? → Placeholder at install + rewrite on change (2026-12-09).
- [x] Per-collection Included folders? → No, global only (2026-12-09).

---

## Supporting Research

### Competitive Analysis
Storyline (the reference model, `docs/storyline-analysis.md`) scopes by its own project
structure, which is the ownership layer we refuse; it has no tag-plus-folder scope to copy.
Recording the deviation is not needed: Storyline has no equivalent view.

### User Research
Gap analysis G4 (`docs/gap-analysis.md`) and issue #14 comments: exclusion shipped in 0.3.0;
include list and settings-following `.base` files are the remaining open points.
Code research (2026-12-09) confirmed: curated Bases store only tags as install parameters;
changing Excluded folders does not reach installed Bases; the Library shows them as
"Same as Scope".

### Market Data
Not applicable (free community plugin).

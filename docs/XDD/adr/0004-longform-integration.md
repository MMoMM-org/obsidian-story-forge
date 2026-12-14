# ADR-0004 — Longform: integrate, version the manuscript layer, write the index

- **Status:** Accepted
- **Date:** 2026-12-14
- **Issue:** #3 (gap `G15`)
- **Supersedes:** the "absorb Longform" end-game in `views-and-integration.md` and
  `gap-analysis.md` §2.E (2026-07-27), and the separate-axes holding position
  ("Longform owns the manuscript order — we never write it")

## Context

The absorb plan rested on two premises. Both changed in December 2026:

1. **"Longform is unmaintained."** No longer true. The original author handed the
   project to a new maintainer (kevboh/longform#327), and **Longform 2.2.0** shipped
   on 2026-12-12, followed by tooling upgrades the next day.
2. **"Longform's order is invisible to frontmatter-driven views."** 2.2.0 adds an
   opt-in setting, *Write scene index to frontmatter*, that mirrors each scene's
   position into its own note as `longform-order` and `longform-number`.

Facts about Longform that this decision relies on, checked against its source
(`src/model/store-vault-sync.ts`) and `docs/INDEX_FILE.md`:

- **The index is frontmatter of a note.** A draft is a note with a `longform:` entry:
  `title`, `draftTitle`, `workflow`, `sceneFolder` (relative to the index), and
  `scenes`, which is a nested array of **file names without `.md`, relative to
  `sceneFolder`**. These are not wikilinks, and not vault-unique note names.
- **Longform picks up external edits.** `fileMetadataChanged` reads a changed index
  into its store. Hand-editing the `longform` entry is a supported path.
- **Renames inside Obsidian are handled.** `fileRenamed` updates the index. Only a
  rename made outside Obsidian (git, an agent editing the vault, a file manager)
  leaves a dangling entry. Wikilinks would not help with that: Obsidian also updates
  links only for renames made inside the app.
- **Drafts are versions.** Projects that share a `title` are drafts of one project.
  Each draft has its own index and its own scene folder.

Alternatives looked at: **Longform Extended** is a fork that reads the same `longform`
frontmatter, competes with our views (Timeline, Kanban, subplot grid), must not run
beside Longform, and puts its additions under a licence that forbids redistribution
without consent. **Novel-kit** is a desktop-only all-in-one suite with its own folder
model and no version concept. Neither is a connector target. A connector that reads
Longform's index format covers Longform Extended as a side effect.

## Decision

### 1. Integrate with Longform, do not absorb it

Story Forge integrates with Longform for as long as Longform is maintained and keeps
its frontmatter support. Compile, word counts and writing sessions stay with Longform.
**Absorbing remains the fallback.** Revisit this ADR if Longform goes a year without a
release, or if it drops or breaks the frontmatter index.

### 2. Detect, offer, show the state

The integration is opt-in. Story Forge **detects** an enabled Longform (or a plugin
reading the same format), **offers** the integration, and **shows its state**,
including when Longform's *Write scene index to frontmatter* setting is off. Without
that setting, Bases-rendered views have no order key to sort on.

### 3. Versions cover the manuscript layer

- **Versioned:** scene notes, meaning prose *and* scene frontmatter. A new version
  copies both; afterwards they diverge freely. A rework may move a scene to another
  location or change its POV; that is a different scene version, not one fact stored
  twice.
- **Not versioned:** canon (characters, locations, lore, objects, plotlines, books).
  A rework that changes canon is a canon change; its history lives in git.
- **A version is a Longform draft.** Membership is derived from the draft's index.
  There is **no `version` property** on scenes: it would store draft membership a
  second time. This replaces the `version`-property idea of the absorb plan, which
  could not work anyway, because two versions have different prose and one note has
  one body.

### 4. Scene versions are linked: `revises`

A scene in a later version links to the scene it revises, as a typed relation
`revises: [[…]]` in frontmatter. This makes comparing and navigating between
versions possible without a sync. It is a schema change and goes through
`docs/schema-change-runbook.md` in the implementing spec.

### 5. Order: the index is the truth, and we write it

With the integration on, a draft's `longform.scenes` is the single source of the
manuscript order.

- Story Forge **reads** the order from the index. For Bases views, the order key is
  mapped to `longform-order` (configurable field mapping, no mirroring of our own).
- Story Forge **writes** reorders into `longform.scenes` with `processFrontMatter`,
  touching only that key and preserving nesting. Every write goes through the undo
  journal (spec 009).
- Story Forge **never writes** `longform-order` or `longform-number`. Those are
  Longform's mirror.
- Our own `order` field stays for vaults without Longform and is not used while the
  integration is on. Nothing is mirrored between the two.

### 6. Index health check instead of an upstream format change

Story Forge reports index entries without a matching file, and files in
`sceneFolder` that no draft lists, and offers a repair. This covers renames made
outside Obsidian, which no link format can fix.

## Consequences

- **#7** (Timeline drag-to-place) and **#4** (Kanban order) are no longer blocked on
  an absorb decision. Their order writes go to the index when the integration is on.
- The separate-axes rule ends for the manuscript order. `storyDay` (chronology) stays
  ours and is unaffected.
- **Race:** Longform writes the index from its in-memory store and ignores the next
  metadata change of a path it just wrote. A write of ours that lands in that window
  can be lost or overwritten. The window is small; the undo journal and a re-read
  before writing bound the damage. The implementing spec must test this.
- Bases views sort correctly only with Longform's frontmatter setting on, which is why
  decision 2 surfaces that state.

## Open for the implementing spec

- **The active version:** follow Longform's selected draft (UI state in Longform's
  `data.json`), or a per-book choice in the book note's frontmatter. The latter is
  story data ("which version counts"); the former is what the user sees in Longform.
- Creating a new version from Story Forge, or leaving that to Longform's
  new-draft button, and how `revises` gets filled when it is created.
- Nested scenes (indentation levels in `scenes`) in our views.

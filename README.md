# Story Forge

Story Forge shows your story notes back to you inside Obsidian: the **Anvil**, a main-area view
with your characters, places and lore as cards plus a scene Timeline, Plotgrid, Plotlines and
a Board, and the **Workbench**, a sidebar that follows the note you have open and shows
what it links to, such as a scene's characters and location.

## Installation

Install Story Forge from **Settings → Community plugins → Browse** once it is listed there
(search "Story Forge", then **Install** and **Enable**). Until then, install it manually or
with BRAT, below. Requirements, verification and updating are in
[docs/installation.md](docs/installation.md).

### Manual
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/MMoMM-org/obsidian-story-forge/releases/latest)
2. Create folder `<vault>/.obsidian/plugins/story-forge/`
3. Copy the downloaded files into that folder
4. Restart Obsidian and enable the plugin

### BRAT (Beta)
1. Install [BRAT](https://github.com/TfTHacker/obsidian42-brat), a community plugin that
   installs plugins straight from GitHub
2. Add beta plugin: `MMoMM-org/obsidian-story-forge`

## Usage

Story Forge reads plain notes: one note per story entity, facts as Properties (the frontmatter
at the top of the note) and relations as `[[wikilinks]]` in those Properties. It never owns your
story data.

- **Anvil** (main area, **Open Anvil**): Codex cards, Timeline, Plotgrid, Plotlines and a
  Board, with an editor pane for the selected entry. See [docs/anvil.md](docs/anvil.md).
- **Scene stages** (Settings → Story Forge → "Scene stages"): the Board, Timeline, Plotgrid and
  Navigator use the stages in your scene FileClass's `status` field, and the six `_forge` stages
  when there is none. "Counts as written from" sets what the Navigator counts as written. See
  [docs/anvil.md](docs/anvil.md#scene-stages) ([#15](https://github.com/MMoMM-org/obsidian-story-forge/issues/15)).
- **Board** (Anvil tab, **Open board**): scene cards in columns, grouped by status, act,
  chapter, POV or location. Dragging a card writes that field and `order` to the scene;
  dropping it on "No …" removes the field; every move can be undone. See
  [docs/anvil.md](docs/anvil.md#group-by).
- **Columns, lanes and groups** (Board, Timeline, Plotgrid, Plotlines): one button in each
  view's bar (**Columns**, **Lanes** or **Groups**) hides and reorders what the view shows, and
  Board columns collapse to a strip that still takes a drop. Status columns keep the order of
  your scene FileClass. The Timeline can also group swimlanes by Character. Choices are
  remembered per book, plotline and the all-scenes view, and never write to a note. See
  [docs/anvil.md](docs/anvil.md#columns-lanes-and-groups)
  ([#147](https://github.com/MMoMM-org/obsidian-story-forge/issues/147), part of
  [#15](https://github.com/MMoMM-org/obsidian-story-forge/issues/15)).
- **Workbench** (right sidebar, **Open Workbench**): the active note's story context, a scene
  Navigator and your collection tabs. See [docs/workbench.md](docs/workbench.md).
- **Relation editing** (both): add and remove `[[wikilink]]` chips in relation fields such as
  `pov`, `characters` or `plotlines`, with suggestions from notes of the kind the field points
  to, inside your story folders. The Workbench saves on **Save**; the Anvil's editor pane writes
  at once. No other plugin is needed. See
  [docs/workbench.md](docs/workbench.md#codex-tab).
- **Library** (Settings → Story Forge): collections, Cards and Codex sections. See [docs/library.md](docs/library.md).

## Codex sections

The lists in the Workbench's Codex tab that show which notes point at the open note are
**sections**, and each can be a Dataview view, a short query in a note you can edit. Seven ship with
Story Forge:

| Open note | Section | Lists |
|---|---|---|
| character | Appears in | scenes naming it as `pov` or in `characters`, marked "pov" where it tells the scene |
| location | Scenes here | scenes whose `location` is this place |
| object | Appears in | scenes that link to it, in a property or in their text |
| lore | Referenced by | every note that links to it, with the kind of each note |
| plotline | Scenes | scenes whose `plotlines` name it |
| book | Scenes | scenes whose `book` is this book |
| scene | Plotlines | the plotlines the scene names |

The scene lists show Scene, Day and Status columns and sort by `storyDay`, then by name.

**Dataview is optional.** Without Dataview, or while its index is still loading at startup, every
shipped section draws its built-in list, as before. The panel redraws from the views once
Dataview is ready. Two lists differ from the built-in ones on purpose: the scene lists sort by
story day (the built-in lists sort by name), and lore *Referenced by* also lists notes of any
kind that link to the lore note only in their text (the built-in list counts only scenes for
those). Object *Appears in* lists the same scenes as the built-in list.

### Install the shipped sections

Run **Set up story files** (command palette, or **Settings → Story Forge**). The dialog has a
fourth set, **Codex sections**: seven notes, written to `00 Meta/Sections` unless you pick
another folder. Nothing is written until you confirm. Like every story file, a section note
you edited is kept when you run the dialog again after an update, and when you change an entity
tag, the section notes you have not edited are rewritten with the new tag. The folder is the
**Sections folder** in **Settings → Story Forge → Story files** (see
[docs/configuration.md](docs/configuration.md)).

### Edit a section

Open the section's note, for example `00 Meta/Sections/scenes-here.md`, and change the query:
add a column, change the sort, filter by status. The Codex tab shows the change the next time
it draws that kind of note. A section drawn by a view has a quiet **view** label in its
header; hover it to see which note to edit. A broken query shows Dataview's error inside that
section only. **Delete a section note to get the built-in list back** (the setup dialog offers
to set it up again).

To change what a section shows when it finds nothing, add `sf-empty` to the note's frontmatter:
`sf-empty: hide` leaves the section out, and any other text, such as `sf-empty: Not woven in
yet.`, is shown instead of the built-in empty text.

### Add your own section

Write a note with one `dataview` block and this frontmatter:

~~~markdown
---
sf-view: true
sf-version: 1
sf-name: Timeline here
sf-engine: dataview-dql
sf-placement: section
sf-kinds: [location]
sf-empty: hide
---

```dataview
TABLE WITHOUT ID file.link AS Scene, when AS When, pov AS POV
FROM #manuscript/scene
WHERE contains(location, this.file.link)
SORT storyDay ASC, file.name ASC
```
~~~

- `sf-placement: section` makes the note a Codex section instead of a collection.
- `sf-kinds` names the kinds of note it shows on: one kind (`sf-kinds: location`) or a list
  (`sf-kinds: [location, lore]`). The kinds are the story types: book, character, location,
  lore, object, plotline, scene. Fantasy characters count as `character`.
- `sf-empty` says what to show when the query finds nothing: `hide` leaves the section out,
  any other text is shown as the empty message, and `native` (or no `sf-empty`) shows
  "Nothing yet.".
- The query must be a Dataview `TABLE` or `LIST` query. `this` is the open note. Use your own
  scene tag if you changed it: a section you write is not rewritten on a tag change.

Then import it in **Settings → Story Forge → Library**, under **Sections**, with **+ Import from
vault…**. The picker says where it will show, for example "Shows on location and lore notes.
Change this in Library › Sections." The finished example is in the test vault:
[test/StoryForge/sf-views/timeline-here.md](test/StoryForge/sf-views/timeline-here.md).

A section you add has no built-in list, so it needs Dataview: without it, the panel leaves it out
and shows one hint, "1 section needs Dataview." (or "N sections need Dataview."), with the link **Sections in the
Library…**, which opens the Library page.

### Turn sections off and reorder them

**Library › Sections** lists the sections per kind. Each row has a checkbox to turn the section
on or off (off means it is not drawn at all, neither as a view nor as a built-in list), ↑ and ↓
to change the order in the panel, and a source label: **view**, **built-in list**, or, for a
section you added while Dataview is off, **needs Dataview**. **Remove** takes a section you
added out of the Library; its note stays in your vault. Changes apply to an open Codex tab at
once and are kept across restarts. Details: [docs/library.md](docs/library.md#sections).

New here? Start with [Getting started](docs/getting-started.md). The full documentation is in
[docs/README.md](docs/README.md), and the terms are explained in the
[Glossary](docs/glossary.md).

## What Story Forge does to your vault

- **No network.** It makes no network requests, has no accounts and sends no telemetry. The
  catalog of ready-made collections is bundled in the plugin; nothing is downloaded.
- **Reads the file list.** It asks Obsidian for the list of files in your vault and reads
  each note's frontmatter and tags from Obsidian's metadata cache, to find your story entities
  wherever they are. The list stays in memory. Obsidian's community directory flags this as
  "vault enumeration".
- **Your story notes.** It changes a note's frontmatter (Properties) only when you save an edit
  in the Anvil editor or the Workbench, or move a card on the Board (which sets or removes the
  grouped field and sets `order`). Each change is written with Obsidian's own frontmatter API,
  only to the fields it changes, and nothing is written on a bare click.
- **Set up story files** (Settings → Story Forge) creates FileClasses, templates, schema
  notes and the Codex section views in your vault, only after you confirm in the dialog. It never overwrites a file you
  edited.
- **Collections from the repo** write one `.base` or `.md` file into your chosen folder, only
  when you install one. An installed file you have not edited is rewritten when you change an
  entity tag, and a `.base` also when you change **Included folders** or **Excluded folders**
  (Settings → Story Forge → Vault folders), as one undoable step.
- **DataviewJS collections run code** (through the Dataview plugin), and only after you have
  read the code and consented. Bases and Dataview (DQL) collections run no code.
- **In the plugin folder** (`.obsidian/plugins/story-forge/`): `data.json` holds your settings,
  collection list and view layouts, and `undo-journal.json` holds the undo history.

See [PRIVACY.md](PRIVACY.md) for the details.

## Undo

Story Forge keeps its own undo history for the field changes it writes; see [docs/undo.md](docs/undo.md).

## Contributing

To build Story Forge or work on it, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT - see [LICENSE](LICENSE)

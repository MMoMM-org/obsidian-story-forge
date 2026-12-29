# Configuration

This page lists every Story Forge setting, its default, and what it does. Settings are saved as
soon as you change them.

## How to open settings

1. Open Obsidian's **Settings**.
2. Under **Community plugins**, choose **Story Forge**.

The settings page lists, from the top:

- **Link click action** and **Open note from card title**;
- two entries that open a page of their own: **Library**, which shows how many collections and
  Cards you have, and **Entity tags**, which says "All default" or how many types use a tag of
  their own. A warning icon on Entity tags means notes still carry a tag you changed away from;
- the groups **Vault folders**, **Scene stages**, **View layouts**, **Story files** and
  **Undo history**.

Select an entry to open its page. The arrow in the page's title bar takes you back. Obsidian's
settings search finds the settings on the main page and the two entries.

Two places in Story Forge also take you there: **Manage in settings…** in the Anvil's
**+ Collection** menu, and **Change tag** on an empty Codex page. They open Story Forge's
settings with the **Library** or **Entity tags** entry highlighted. Select it: the page opens
with that collection's Configure panel, or that type's tag field, ready. (Obsidian does not yet
let a plugin open one of these pages directly.)

<!-- screenshot: the Story Forge settings page with the Library and Entity tags entries -->

## Settings reference

### Link click action and Open note from card title

| Name | Default | What it does |
|------|---------|--------------|
| Link click action | Inspect the linked note (show it in place) | What happens when you click a link to another entity. **Inspect the linked note (show it in place)** shows the entity inside Story Forge: in the Anvil's editor pane, or in place in the Workbench. **Open in editor** opens the note itself in Obsidian's note editor. Ctrl-click (Cmd-click on macOS) does the other one. |
| Open note from card title | On | Clicking a Card's title opens the note in a new tab. Off, it shows the note in the editor pane. Ctrl-click (Cmd-click) does the opposite. |

### Library

The Library page holds the Collections and Cards lists. They are described in full in
[The Library](library.md). The settings in it are:

| Name | Default | What it does |
|------|---------|--------------|
| Collection enable checkbox | On for built-ins; on for anything you import or install | The [master switch](glossary.md#master-switch) for one collection. Off, the collection shows nowhere, whatever its Anvil and Workbench switches say. |
| Anvil switch | On for built-ins and Bases collections; off for Dataview and DataviewJS | Shows the collection in the Anvil's Codex. |
| Workbench switch | On for built-ins, Dataview and DataviewJS; off for Bases collections | Shows the collection in the Workbench. |
| Tag (Configure, built-ins) | The entity tag of that type | The same setting as the type's field on the [Entity tags](#entity-tags) page, shown here too. Story Forge uses it everywhere, not only in this collection. Changing it works exactly as it does there. |
| Excluded folders › Same as Scope (Configure, built-ins) | On | Follows the **Excluded folders** setting on the main settings page ("Scope" in the label means that setting). Untick it to give this collection its own comma-separated list. The own list **replaces** the main Excluded folders list for this collection; it does not add to it. It starts as a copy of it, so to exclude one more folder, add it to the copy. **Included folders** always applies: a collection has no included list of its own. |
| Name (Configure, imported and repo) | The `sf-name` or the file name | The name shown in the Library, the Codex and the command palette. Clear it to use the file name. |
| Add to command palette (Configure, Dataview and DataviewJS) | Off | Adds a command that opens the Workbench on this collection. |
| Command name | The collection's name | The name of that command in the command palette. |
| Card enable checkbox | On | Turns one Card on or off in the Library. Hero is the [fallback Card](glossary.md#card) (used whenever a collection's Card is missing) and cannot be disabled. |
| Folder for collections from the repo | `00 Meta/Bases` | Where **Browse repo…** places the `.base` files and Dataview notes it installs. Clear it to go back to the default. |

### Entity tags

The Entity tags page sets the tag that marks each entity type. Story Forge uses these tags
everywhere: the Workbench, the Anvil, the Codex, the cards, the editor's FileClasses, the
templates and the collections it installs from the repo.

| Type | Default tag |
|------|-------------|
| Character | `canon/character` |
| Location | `canon/location` |
| Object | `canon/object` |
| Lore | `canon/lore` |
| Scene | `manuscript/scene` |
| Plotline | `planning/plotline` |
| Book | `planning/book` |

- **One tag per type.** Fantasy characters have no tag of their own: they use the Character
  tag.
- **Case does not matter.** `People` and `people` are the same tag, as in Obsidian. The tag is
  written as you typed it.
- **Only the exact tag counts.** A note tagged only with a child tag, such as
  `canon/character/villain`, is not a character.
- **A changed field** shows the default in its description and a **Restore the default tag**
  icon (↺). Select it, or clear the field and confirm, to go back to the default.
- **A field commits** when you press Enter or leave it. A leading `#` is dropped. Escape puts
  back the tag in use. The field suggests tags from your vault.

Some tags are refused. The field says why, and nothing is saved:

- a tag another type already uses;
- a tag that is a parent or child of another type's tag, for example `canon` while Lore is
  `canon/lore`. The message names the other type;
- a tag that is not a valid Obsidian tag: spaces, characters Obsidian does not allow in tags,
  a leading or trailing `/`, an empty level (`//`), or only digits.

A valid new tag opens a dialog. See [Changing an entity tag](#changing-an-entity-tag).

### Vault folders and Story files

These two groups decide which notes Story Forge looks at and where its story files go.

| Name | Default | What it does |
|------|---------|--------------|
| FileClasses folder | `00 Meta/FileClasses` | The vault folder with your FileClass definitions (`fc-*.md`). Story Forge reads the editor's fields from here. **Set up story files** writes Story Forge's FileClasses here. Clear it to go back to the default. Obsidian suggests folders as you type. |
| Templates folder | `00 Meta/Templates` | Where **Set up story files** places the entity and scene templates. Point Obsidian's core Templates plugin at the same folder to use them. Clear it to go back to the default. Changing it writes no file. |
| Schema reference folder | `00 Meta/Schema` | Where **Set up story files** places the notes that explain each story Property and its values. Clear it to go back to the default. Changing it writes no file. |
| Sections folder | `00 Meta/Sections` | Where **Set up story files** places the Dataview views for the lists in the Workbench's Codex tab (the **Codex sections** set). Clear it to go back to the default. Changing it writes no file. |
| Set up story files… (button) | | Opens the dialog. Next to it, a status line says whether the story files are set up. See [Getting started](getting-started.md#set-up-story-files). |
| Included folders | Empty (the whole vault) | Comma-separated folders your story lives in. Story Forge's views and collections look only at notes inside them. Leave it empty to use the whole vault. See below. |
| Excluded folders | `00 Meta` | Comma-separated folders whose notes Story Forge leaves out. Excluded wins over Included folders. See below. Clearing the field means "exclude nothing"; it does not restore the default. |

**How included and excluded folders work**

- **Tags select, folders narrow.** A note is a story note because it carries the type's
  [entity tag](#entity-tags). The folders only narrow that: a note counts when it carries the
  tag, sits inside one of the **Included folders** (or that list is empty) and sits inside none
  of the **Excluded folders**. Story Forge never requires a folder layout.
- **Excluded wins.** With Included `Novels` and Excluded `Novels/Drafts`, the notes in
  `Novels/Drafts` are left out.
- **What they apply to:** the Workbench's Navigator and Codex sections; the Anvil's Timeline,
  Board, Plotgrid and Plotlines; the four built-in collections (Characters, Locations, Objects
  and Lore) in the Codex; the Library's live count and the Card preview; and the **Set up story
  files** warning "Not in your excluded folders.", shown only for a folder whose notes Story
  Forge would read. When a book or plotline is in focus, linked scenes outside the folders are
  left out too.
- **What they do not apply to.** An entity tag change renames the tag in every note that
  carries it, including notes in excluded folders. The Anvil's editor pane shows and edits any
  note you open in it, wherever it sits. Imported Bases and Dataview collections are decided by
  their own file or query.
- **Subfolders count.** Including `Novels` also includes `Novels/Book 1`; excluding `00 Meta`
  also excludes `00 Meta/Templates`.
- **Whole folder names only.** `Novels/Ash` does not match `Novels/Ashfall`, and `00 Meta` does
  not match `00 Metadata`. Names are case-sensitive in Story Forge's views: `novels` is not `Novels`.
- **Write the path from the top of the vault**, such as `Novels` or `Archive/Old drafts`. A
  leading or trailing `/` is removed and empty entries are dropped. The fields suggest folders
  as you type.
- **A built-in collection can have its own excluded list** (Library › Configure, untick **Same
  as Scope**). That list replaces the main **Excluded folders** for that collection only.
  **Included folders** has no per-collection list; it applies to every collection.
- **Collections from the repo follow the folders.** A `.base` installed with **Browse repo…**
  is written with your current folders. When you commit a folder field (press Enter, leave the
  field, or close the settings), Story Forge rewrites those files to the new folders, as one
  [undo](undo.md) step, and a notice lists them. A file you edited since it was installed is
  kept as it is and named in the notice. If a rewrite fails, press Enter in the field or close
  the settings to try again; a Base that was moved or deleted is reported and not retried. A
  Base installed with a version before folder support keeps the folders written in it until you
  update it from **Browse repo…**; its Library entry says so.
- **Your own collections are never changed.** A `.base` or Dataview collection you imported
  from your vault, and any Dataview collection, is not filtered by these lists: its own file or
  query decides which notes it shows.

The four story files folders (FileClasses, Templates, Schema reference and Codex sections) are
also fields in the **Set up story files** dialog. A folder you change there is saved only when
you confirm. On the settings page they sit in two groups: **Vault folders** (FileClasses folder,
Included folders, Excluded folders) and **Story files** (Templates folder, Schema reference
folder, Sections folder and the button).

If story files are not set up, the Library page shows a hint, "Story files are not set up.", with
**Set up story files…** and **Don't show again**. When updates are available, it shows
"1 story file update available." (or "2 story file updates available.") with **Review updates…**
and **Not now**. **Don't show again** hides the first hint for good. **Not now** hides the second
until the next Story Forge version. Neither changes any file. Story files that still use an
old entity tag, because rewriting them during a tag change failed, also count as updates here
and in the Story files status line.

### View layouts

| Name | Default | What it does |
|------|---------|--------------|
| Reset all view layouts | (button: **Reset…**) | Shows every column, lane and group again, in natural order, and expands every collapsed column and section. Group by and swimlane choices stay. Your notes are not changed. **Reset…** asks first: "Reset all view layouts?" with **Cancel** and **Reset all**. Cancel changes nothing. |

The Board, Timeline, Plotgrid and Plotlines tabs remember which columns, lanes and groups you
hid, the order you put them in and which columns and sections you collapsed, for each book,
each plotline and the all-scenes view ([#147](https://github.com/MMoMM-org/obsidian-story-forge/issues/147)).
You change these in the views themselves; see
[Columns, lanes and groups](anvil.md#columns-lanes-and-groups). **Reset all view layouts** clears
them all at once, for every book, plotline and the vault, in all four views. To reset one view
only, use **Reset layout** in its panel.

They are stored under the `viewLayouts` key of the settings in `data.json`, in Story Forge's
plugin folder: view (`board`, `timeline`, `plotgrid`, `plotlines`), then scope (`book:<path>`,
`plotline:<path>` or `none` for all scenes), then grouping (the Board's Group by, the Timeline's
swimlane choice or `rail` for its folded acts, `plotlines` for the Plotgrid, `groups` for
Plotlines), then `{ order, hidden, collapsed }`. A layout that matches
the default is not stored. The Board's Status grouping never stores an order, because the scene
FileClass owns the order of the stages. Entries Story Forge cannot read are ignored when it
loads, without an error. Nothing here is written to a note.

### Undo history

| Name | Default | What it does |
|------|---------|--------------|
| Keep undo history across restarts | On | Stores the undo history in the plugin folder so you can still undo after restarting Obsidian. It holds copies of field values from your notes, the tags it renamed and hashes of note text, but never the body text of your notes. It is meant to stay on this device. Whether Obsidian Sync leaves it out has not been verified yet; see [Undo](undo.md#where-the-history-is-stored). Turning this off deletes the stored history. |
| Clear undo history | (button) | Empties undo and redo and deletes the stored history. Your notes are not changed. |

See [Undo](undo.md) for how undo works.

## Changing an entity tag

Changing a tag on the **Entity tags** page, or in a built-in collection's **Tag** field in the
Library, never takes effect by itself. Story Forge first opens a dialog, **Change the <type>
tag**, that states what will happen. Its counts are taken when it opens.

The dialog shows:

- how many notes carry the old tag, and how many of them carry a child tag, with an
  example such as `canon/character/villain` → `cast/villain` when one is written inline;
- how many notes already carry the new tag. In that case renaming merges the old tag into the
  new one, and those notes become this type too;
- **Also updated**: the story files and the collections from the repo that will be rewritten with
  the new tag. They are counts; **Show** lists them;
- **Keeps #<old tag>**: the story files and repo collections you edited, which Story Forge leaves
  as they are, and your own collections whose query still selects the old tag. Edit those
  yourself.

Choose one of:

- **Rename in N notes**: saves the setting, then replaces the old tag with the new one in each
  note's `tags` Property and in inline `#tags` in the note text, child tags included. Tags
  inside code blocks, inline code, links and URLs are not changed, and neither is a tag that
  only starts with the same text, such as `canon/characters`.
- **Only change the setting**: saves the setting and changes no note. Notes that still carry the
  old tag are no longer tracked. The field then says how many notes still carry the old tag,
  with **Rename them…**, which opens the same dialog to rename them later. Story Forge remembers
  the previous tag across restarts for this.
- **Cancel**, Escape or ✕: nothing changes, not even the setting.

With either choice, the story files and repo collections under **Also updated** are rewritten.
If no note carries the old tag, the dialog only offers to change the tag. If no note, story
file, repo collection or collection of yours mentions the old tag, there is no dialog.

While the change runs, the dialog shows its progress. Keep Obsidian open until it finishes.
Then a notice says what changed and names what was skipped and why. When there is something to undo, it has an
**Undo** button, and it stays until you close it. The whole change, setting included, is one undo step: see
[Undo](undo.md#undoing-a-tag-change).

Story Forge's own story files and repo collections are never renamed as notes. They are
rewritten from Story Forge's copy, and only if you have not edited them.

If a change stops early, the field says why. When the setting was already saved, the notes not
yet renamed still carry the old tag; use **Rename them…**. See
[Troubleshooting](troubleshooting.md#entity-tags).

Two changes in a row run one after the other.

## Tips

- **Some choices are remembered without a setting.** Story Forge saves the Card you pick for
  each collection in the Anvil, where you dock the Anvil's editor pane (bottom by default) and
  the Board's [Group by](anvil.md#group-by) and the Timeline's swimlane choice for each book,
  plotline and the all-scenes view, and the [view layouts](#view-layouts) of the Board,
  Timeline, Plotgrid and Plotlines tabs.
  It also remembers which one-time hints you closed, such as the
  [capability screen](glossary.md#capability-screen) and the two story files hints.
- **None of this is stored in your notes.** Settings and remembered choices live in Story
  Forge's plugin folder. Your story data stays in your notes' properties.
- **Moving your FileClasses?** Change **FileClasses folder** in the settings, or the editor will not
  find them. The capability screen shows how many FileClasses Story Forge found there.
- **Your story lives in one folder?** Put it in **Included folders**, and the views and
  collections Story Forge builds ignore tagged notes elsewhere in the vault.
- **A collection shows notes from a folder you don't want?** Add the folder to **Excluded
  folders** in the settings, or, for a built-in collection, to its own list in Library › Configure.
  A collection from the repo follows the settings; one you imported decides this in its own file
  or query.

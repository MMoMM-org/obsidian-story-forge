# The Library

The Library is where you decide what the Codex can show and how it draws it. Open it in
**Settings › Story Forge › Library**. It has three lists: **Collections** (what is shown),
**Cards** (how each entry is drawn) and **Sections** (the lists in the Workbench's Codex tab).

The Library is a page of its own: select the **Library** entry on Story Forge's settings page.
The entry shows how many collections and Cards you have.

<!-- screenshot: the Library page with the Collections list, the Cards list and the footer link -->

## Collections

A [collection](glossary.md#collection) is a list of notes picked from your vault: by tag for
the built-ins, or by a query (a `.base` file or a Dataview query) for the others. Each row in
**Collections** has:

- an **enable checkbox**. This is the master switch: a disabled collection shows nowhere,
  whatever its two switches say.
- two switches, **Anvil** and **Workbench**, that choose where the collection appears. While the
  checkbox is off the switches keep their values, and the row says where the collection will
  return when you enable it again.
- a **provenance** badge (provenance means origin), which tells you where the entry came
  from:
  - **built-in**: ships with Story Forge.
  - **from repo**: installed with **+ Browse repo…**.
  - **imported**: a file from your own vault, added with **+ Import from vault…**.
- an **engine** badge for collections that a query draws. It names what runs the query:
  **Bases**, **Dataview** or **DataviewJS** (see the [Glossary](glossary.md#dataview-dql-and-dataviewjs)).
  Built-in collections have none.
- a **status** badge, only when something stops the collection from drawing. See
  [Troubleshooting](troubleshooting.md).
- **Configure**, which opens the collection's settings under the row, and **Remove** for
  anything that is not built-in.

If both switches are off, the row says "Shown nowhere. Turn on Anvil or Workbench to see it."

### Built-in collections

Story Forge ships four built-in collections. Each one selects notes by its type's
[entity tag](glossary.md#entity-tag):

| Collection | Default tag |
|------------|-------------|
| Characters | `canon/character` |
| Locations | `canon/location` |
| Objects | `canon/object` |
| Lore | `canon/lore` |

Built-ins start enabled and switched on for both the Anvil and the Workbench. In **Configure**
you can change:

- **Tag**: the type's entity tag. It is the same setting as the type's field on the **Entity
  tags** page, and the panel links there: the link highlights the Entity tags entry, and the
  page opens with that type's field focused. Story Forge uses this tag everywhere, not only in
  this collection: changing it here opens the same dialog and changes the same tag. A leading
  `#` is dropped. Clear the field to go back to the default tag. See
  [Changing an entity tag](configuration.md#changing-an-entity-tag).
- **Excluded folders**: by default **Same as Scope** is ticked, so the collection follows the
  **Excluded folders** setting on the main settings page. Untick it to give this collection its own
  comma-separated list. The own list replaces the main one for this collection; it does not add
  to it. **Included folders** applies to every collection and has no list of its own here.

Under the fields a live count shows what matches, for example "3 notes match: tagged
canon/character, inside Novels, outside 00 Meta." Selection is by tag; folders narrow it. A
built-in can be disabled but not removed or renamed. See
[How included and excluded folders work](configuration.md#vault-folders-and-story-files).

### Imported and repo collections

For a collection that is not built-in, **Configure** shows:

- **Name**: the name shown in the Library, the Codex and the command palette. Clear it to use
  the file name.
- **File** (Bases) or **Source** (Dataview), with an **Open file** button.
- For a `.base` collection, whether the file was found. What it shows is decided by the file:
  edit it in Bases. Story Forge reads it on every render. Its filters are used; its own views
  are not. Story Forge never changes a file you imported. A Base from the repo is rewritten only
  when you change an entity tag or a folder setting, and only while you have not edited it (see
  [Updating](#updating)).
- **Folders** (a Base from the repo only): the folders written into the file, for example "Same
  as Scope: inside Novels, outside 00 Meta" or "Same as Scope: the whole vault". When the file
  still has folders recorded at install that differ from the settings, it says "Recorded at
  install: …". "Edited since install: kept as you left it. Scope changes no longer reach this
  file." means you edited it. "As written in the file. Update it from Browse repo… to follow
  Scope." means it was installed before Story Forge could write folders into it: update it from
  **Browse repo…**.
- For a Dataview or DataviewJS collection, the query is the first `dataview` or `dataviewjs`
  block in the source note. Edit the note to change the query.
- **Command** (Dataview and DataviewJS only): turn on **Add to command palette** to get a
  command that opens the Workbench on this collection. You can then set the **Command name**.
- **Consent** (DataviewJS only). See [Consent and DataviewJS](#consent-and-dataviewjs).

### Where a new collection shows

A new collection, imported or installed, starts on one surface. You can change this at any time
with its switches:

| Engine | Anvil | Workbench |
|--------|-------|-----------|
| Bases (`.base` file) | on | off |
| Dataview or DataviewJS | off | on |

A Bases grid suits the Anvil. A Dataview query is usually written against the open note, so it
starts in the Workbench.

### Views from older versions

If you used Dataview views in an earlier version of Story Forge, they were moved into the Library
as imported collections. A one-time notice says so: "Your views are now collections." They still
show in the Workbench. Dismiss the notice with ✕.

## Cards

A [Card](glossary.md#card) decides how each entry of a collection is drawn in the Anvil's
Codex. Story Forge ships
three built-in Cards: **Hero**, **Table** and **Compact**. You choose the Card for each collection
in the Anvil, and Story Forge remembers your choice. Dataview and DataviewJS collections draw
their own output and do not use a Card.

Each row in **Cards** has:

- an **enable checkbox**. A disabled Card is not offered in the Anvil's Card picker, and a
  collection set to it is drawn with Hero until you enable it again.
- the **provenance** badge.
- **used by**, which lists the collections drawn with this Card.
- **Preview**, which draws a real note with this Card. Pick the collection to take the note from
  in **Sample from**; the first entry is used. The preview is read-only and clicks do nothing in
  it.

**Hero is the fallback Card and cannot be disabled.** Any collection whose Card is missing or
disabled is drawn with Hero. Its checkbox is greyed out.

Under the Cards list, **+ Browse repo…** is disabled ("Coming in a future release"). There is no
catalog of Cards yet, and you cannot import a Card from your vault: **+ Import from vault…** sits
under the Collections and Sections lists only.

## Sections

The **Sections** list, after Cards, manages the lists in the Workbench's Codex tab that show
which notes point at the open note: a character's *Appears in*, a location's *Scenes here*, an
object's *Appears in*, a lore note's *Referenced by*, a plotline's and a book's *Scenes* and a
scene's *Plotlines*. Each can be drawn by a Dataview view, a note in your vault you can edit, or
by its built-in list. The README explains the shipped sections and how to edit them:
[Codex sections](../README.md#codex-sections).

The list has one group per kind of note (Characters, Locations, Objects, Lore, Scenes,
Plotlines, Books). Each row has:

- a **checkbox**. A section that is off is not drawn at all, neither by its view nor as its
  built-in list.
- the section's **name** and its **provenance**: **built-in** for a shipped section, **imported**
  with its engine for one you added.
- its **source**, what the Codex tab draws right now: **view** (the view note is set up and
  Dataview is ready; hover to see the note's path), **built-in list** (no view note, the note
  was deleted, or Dataview is off), or, for an imported section while Dataview is off, **needs
  Dataview** (it is not drawn).
- **↑** and **↓** to move it within its kind. ↑ on the first row and ↓ on the last are disabled.
- **Remove**, on imported sections only. It asks first, then takes the section out of the
  Library, out of the panel and out of the kind's order. Its note stays in your vault.

Changes save at once, redraw an open Codex tab and are kept across restarts.

The shipped sections arrive with **Set up story files**, as the set **Codex sections**. Delete a
section note to get its built-in list back; the setup dialog offers to set it up again.

**+ Import from vault…** under the list imports your own section. See
[Importing a section](#importing-a-section).

When Dataview is off and you have imported sections, the Codex tab shows one hint, "1 section
needs Dataview." (or "N sections need Dataview."), with the link **Sections in the Library…**.
The link opens the Library page; scroll down to Sections.

## Importing from your vault

Use **+ Import from vault…** under the Collections list. The **Import a collection** window lists
two kinds of files:

- every `.base` file in your vault;
- every note with `sf-view: true` in its frontmatter.

Files already in the Library are not listed. Select a file to see its source path, where it will
show, and its query or `.base` preview. The file stays where it is: the Library links to it, so
editing the file changes the collection.

<!-- screenshot: the Import a collection window with one file selected -->

### Preparing a Dataview note for import

A note you want to import needs this frontmatter and exactly one query block:

~~~markdown
---
sf-view: true
sf-version: 1
sf-name: Scenes with this note
sf-description: Scenes that name the open note.
---

```dataview
TABLE status FROM #manuscript/scene
```
~~~

- `sf-view: true` makes the note appear in the import window.
- `sf-version` is required and must be a whole number.
- `sf-name` is optional. Without it, the file name is used. If present, it must not be empty.
- `sf-description` is optional and is shown in the window.
- `sf-engine` is optional. If you set it, it must match the block: `dataview-dql` (Dataview's
  query language, DQL) for a `dataview` block, `dataviewjs` for a `dataviewjs` block.

The block's language decides the engine: a `dataview` block is Dataview, a `dataviewjs` block is
DataviewJS.

### Importing

Press **Import** for a Bases or Dataview file. It is saved at once, enabled, and the window says
"Imported <name>. It is in Library › Collections and shows in the Anvil" (or "the Workbench").
The window stays open so you can import more.

A DataviewJS note has **Review and import…** instead. It shows you the code first. See
[Consent and DataviewJS](#consent-and-dataviewjs).

### "Can't import"

A file that Story Forge cannot read is still listed, marked **Can't import**. Select it to see why
and how to fix it. Fix the file, then open the window again.

| Reason shown | How to fix it |
|--------------|---------------|
| This .base file is not a valid Bases file: … | Add a `views:` list, `filters:` or `formulas:`, or open it in Bases to check it. |
| This .base file could not be found / could not be read: … | The file is gone or unreadable. Check it in your vault. |
| No query block found | Add one ` ```dataview ` or ` ```dataviewjs ` block to the note. |
| A collection must contain exactly one query block | Keep one block, or split the note into one note per query. |
| sf-engine "…" contradicts the fenced block language "…" | Make `sf-engine` match the block, or remove `sf-engine`: the block's language decides. |
| sf-version must be an integer | Use a whole number, like `sf-version: 1`. |
| sf-name must be a non-empty string | Give it a name, or remove `sf-name` to use the file name. |

If the same file was imported meanwhile, for example from another window, the window says
"Not imported: <path> is already in Library › Collections."

If nothing qualifies, the window says: "Nothing to import — add sf-view: true to a vault note, or
create a .base file, to make it available here."

### Importing a section

A note with `sf-placement: section` imports as a Codex section, not as a collection. Besides the
fields above it needs:

- `sf-kinds`: the kinds of note it shows on, one (`sf-kinds: location`) or a list
  (`sf-kinds: [location, lore]`). Kinds are the story types of the schema: book, character,
  location, lore, object, plotline, scene. Fantasy characters count as `character`.
- `sf-empty` (optional): `hide` leaves the section out when it finds nothing; any other text is
  shown as the empty message; `native`, or no `sf-empty`, shows "Nothing yet.".
- a `dataview` block with a `TABLE` or `LIST` query. `this` is the open note.

In the picker a section shows "Shows on location and lore notes. Change this in Library ›
Sections." instead of the collection's *Shows in* line. **Import** saves it at once and says
"Imported <name>. It is in Library › Sections and shows on location and lore notes." It joins
the end of each kind's list; move it with ↑ and ↓.

The notes that **Set up story files** wrote for the shipped sections are not listed: they are
already in the panel as built-in sections, and importing one would show the list twice.

A section is refused, with a reason in the picker, when:

| Reason shown | How to fix it |
|--------------|---------------|
| <name> cannot be a section: sections must be Dataview queries (DQL). This note uses DataviewJS. You can still import it as a collection. | Write the query in DQL, or remove `sf-placement: section`. A `.base` file with `sf-placement: section` gets the same refusal ("This file uses Bases."). |
| <name> cannot be a section: sections must be TABLE or LIST queries. This note uses TASK. You can still import it as a collection. | Use a `TABLE` or `LIST` query. `TASK` and `CALENDAR` are refused, and so is a query with no keyword. |
| <name> names the kind vessel, which Story Forge does not know. Known kinds: book, character, location, lore, object, plotline, scene. | Use only the kinds listed. |
| <name> cannot be a section: it names no kind in sf-kinds. Known kinds: … | Add `sf-kinds`. |

## Browsing the repo

**+ Browse repo…** under the Collections list opens **Collections from the repo**. It is a curated
library bundled with Story Forge, so it needs no network.

Story Forge currently ships two entries:

- **Characters by role** (Bases): your characters, grouped by role.
- **Scenes with this note** (Dataview): scenes that name the open note as point of view, a
  character, the location or a plotline, in story order.

Select an entry to see where it will be installed, its query, and whether it is safe. Bases and
Dataview entries say "Safe: declarative query, no code."

<!-- screenshot: Collections from the repo with an entry selected -->

### Installing

Press **Install**. The file is written to the folder set in **Folder for collections from the
repo** (Settings › Library). A Bases or Dataview entry is written with your current
[entity tags](configuration.md#entity-tags), and a Bases entry also with your current
[Included and Excluded folders](configuration.md#vault-folders-and-story-files), so "Characters
by role" lists the notes with your Character tag inside your folders. The default is `00 Meta/Bases`, and the folder is created if it is
missing. Once installed, the window says "Installed to <path>. It is in Library › Collections."
and the entry is marked **✓ Installed**. The collection is enabled at once.

A DataviewJS entry has **Review and install…** instead, which shows you its code first.

### Updating

When a newer version of an installed entry ships with Story Forge, the entry shows **Update
available**. Press **Update** (or **Review and update…** for DataviewJS). Update replaces the
installed file with the new version and keeps your choices: enabled, the Anvil and Workbench
switches, and the command.

When you change an entity tag, installed collections that use it and that you have not edited
are rewritten with the new tag as part of that change, if they are on the current catalog
version. Older ones show **Update** instead. One you edited keeps the old tag, and the
tag change dialog lists it. DataviewJS entries are never rewritten for a tag change, because
that would change approved code. Collections you imported yourself are never changed: the dialog
lists the ones whose query still selects the old tag, so you can edit them.

When you commit a change to **Included folders** or **Excluded folders** (press Enter, leave the
field, or close the settings), the installed `.base` files from the repo that you have not edited
are rewritten to the new folders. A notice headed "Folders changed" names them, for example
"Updated <file> to the new folders.", and offers **Undo**: the whole change is one undo step. A file
you edited is kept and named in the notice ("Kept … as it is: edited since it was installed.").
If a file could not be rewritten, press Enter in the folder field or close the settings to try
again. A file that was moved or deleted is reported and not retried. Dataview collections are
never rewritten for a folder change. A `.base` installed before Story Forge wrote folders into
its files keeps the folders written in it until you press **Update** in **Browse repo…**.

### When Story Forge refuses

Story Forge never overwrites a file you changed or a file it did not write:

- **"Not updated: <path> was edited after it was installed, and updating would overwrite those
  edits."** You changed the installed file. Your file is left alone. To take the new version,
  move or rename your edited copy first.
- **"Not installed: <path> already exists. Move, rename or remove it, then install again."**
  Another file already sits where the entry would go. Move, rename or remove it, or change
  **Folder for collections from the repo**, and install again.

If an entry is already installed and current, the window says the collection is already
installed and up to date.

## Consent and DataviewJS

Only DataviewJS asks for your consent, that is, your explicit approval before it runs. A
DataviewJS collection runs JavaScript with full access to your vault, so Story Forge shows you its
code before it runs.

- **Bases and Dataview collections never ask.** You enable or disable them, nothing more. If you
  edit a Dataview query by hand, the collection simply draws the new query.
- **DataviewJS collections** open a review window when you import them (**Review and import…**),
  install them (**Review and install…**), or enable one you have not approved. The window shows
  the source and a warning. Press **Enable** to approve, or **Cancel**. If you close the review,
  nothing is saved or written.
- If the script changes after you approved it, it stops running until you review it again. The
  Workbench and the Anvil say "Query changed since you last enabled…".

To check or redo an approval, open **Configure** on the collection. The **Consent** line says
"Approved v1.", "You have not approved this script yet." or "The script changed since you
approved v1.". **Review consent…** opens the review again.

DataviewJS also needs Dataview's own JavaScript setting. See [Optional plugins](optional-plugins.md).

## Removing entries

Built-in collections and built-in Cards cannot be removed; you can only disable them (except
Hero, which stays on).

To remove an imported or repo entry, press **Remove** on its row. A confirmation opens under the
row and says what will happen, for example that the collection leaves the Anvil, that its Card
choice is forgotten, or that its command is removed too. Press **Remove** again to confirm, or
**Cancel** (or Escape).

Removing only takes the entry out of the Library. **Your file stays in your vault. Nothing is
deleted.** A notice confirms: "Removed <name> from the Library. The file is still in your vault."
You can import the file again later.

When you remove a Card, the collections that used it are drawn with Hero.

# The Workbench

The Workbench is Story Forge's sidebar. It follows the note you have open and shows that
note's story context: its facts and the entities it links to. Its tabs are **Codex**,
**Navigator**, and one tab for each collection you put there.

<!-- screenshot: the Workbench showing a scene's context in the Codex tab -->

## Opening the Workbench

Select the book icon in the left ribbon (**Story Forge: open Workbench**), or run
**Story Forge: Open Workbench** from the command palette. It opens in the right sidebar.

The header shows the note's name and its entity type, for example `character` or `scene`.
Next to it are these buttons:

- **↶ ↷** undo and redo the last change Story Forge made. See [Undo](undo.md).
- **📌 Pin Workbench to current note** keeps the Workbench on this note while you open other
  notes. While pinned and looking at a different note, it says "Pinned — not following the
  active note." Select the pin again to resume following.
- **✎ Toggle edit mode** switches the Codex tab between reading and editing. See below. While
  edit mode is on, the pencil sits on a filled accent background. In the Navigator, in a
  collection tab, or on a note without fields, the pencil is faded out and does nothing; hover
  over it to see why. Edit mode stays on in the meantime and is back when you return to the Codex
  tab on a note with fields.

## Codex tab

The Codex tab shows the current note as a story entity. What you see depends on the type. A
scene, for example, shows its facts, point of view, characters, location, plotlines and
reading order. A character shows its relationships and the scenes it appears in. Links to
characters, locations, objects and lore are grouped by collection, using the collections whose
Workbench switch is on in the [Library](library.md). Each entry shows its relation on the
right. An entry linked through two fields is listed once with both relations, for example
"partner · friends". Turn a collection's Workbench switch off, and its links are not shown here.

**Sections from views.** The lists of notes that point at this one (a character's *Appears in*,
a location's *Scenes here*, an object's *Appears in*, a lore note's *Referenced by*, a
plotline's or a book's *Scenes*) and a scene's *Plotlines* are Codex sections. With Dataview and
the **Codex sections** story files set up, each is drawn from a view note you can edit, and its
header carries a quiet **view** label; hover it to see the note's path. Without Dataview, the
built-in list is drawn. You can add your own sections, turn sections off and reorder them in
**Library › Sections**. See [Codex sections](../README.md#codex-sections). A click on a note in a
view section does the same as in a built-in list.

**Following links.** A click on a linked entity follows the **Link click action** setting.
With the default, **Inspect the linked note (show it in place)**, the Workbench shows that
entity right here in the sidebar:

- The Workbench stops following the active note while you browse. A line at the top shows
  where you came from.
- **‹ Back** returns to the previous note. When you're back where you started, the Workbench
  follows the active note again.
- **⤷ Open note** opens the note you're looking at in the editor.

With **Open in editor**, a click opens the linked note itself in Obsidian's note editor.
Cmd/Ctrl-click does the other one. Right-click a link for Obsidian's file menu.

**Editing.** Turn on edit mode with ✎ to edit the note's fields right in the sidebar. Text,
number and choice fields, relations and lists are editable. A field you change gets a **Save**
button, and nothing is written until you select it. If saving fails, the reason is shown next
to the field, with **Retry** for a failed write. The fields come from the note's FileClass, the
same as in the Anvil's editor pane. See [FileClasses and the editor](fileclasses.md).

**Editing relations and lists.** In edit mode, a relation such as `characters` or a list such
as `aliases` shows one chip per value. Out of edit mode the chips are links as before, and a
click only follows the link.

- **Add:** select **+ link** (in a relation) or **+ add** (in a plain list), type and press
  Enter. A field that holds one link, such as `pov`, offers **+ link** only while it is empty.
- **Remove:** select × on a chip.
- **Suggestions:** as you type in a relation, a list suggests notes of the kind the field
  points to: `pov` and `characters` suggest characters, `location` suggests locations,
  `plotlines` suggests plotlines. A field that points to several kinds, such as a lore note's
  `related`, suggests each of them and names the kind next to each note. A field of your own
  that the story schema doesn't describe suggests any note. A note's kind comes from its
  [entity tag](configuration.md#entity-tags) or its `type` Property. Only notes inside your
  folders are suggested (**Included folders** and **Excluded folders**, see
  [Configuration](configuration.md#vault-folders-and-story-files)), and notes the field already
  links to, and the note itself, are left out. A settings change applies the next time you type.
- **Keys:** ↑ and ↓ move through the suggestions, and Enter then takes the highlighted one. A
  click or tap always takes a suggestion. Enter without ↑ or ↓ adds what you typed. Escape
  closes the list; a second Escape closes the box.
- A suggestion you take is stored as a `[[wikilink]]` with the shortest name that reaches that
  note.
- **Notes that don't exist yet:** when nothing matches, the list says, for example, "No
  matching characters — Enter adds “Captain Vell” as a new link". Enter adds the text as
  `[[Captain Vell]]`. A chip whose link reaches no note is drawn muted with a dashed outline,
  says "No note with this name yet" on hover, and can't be clicked. Once the note exists, the
  chip shows as a normal link the next time the field is drawn.
- **Display names:** a value like `[[Mara Stoneway|Mara]]` shows as "Mara" and follows the link
  to Mara Stoneway. Values you don't touch are written back exactly as they were.

Chip changes are a draft, like typing in a text field. Chips you added are outlined until you
save, the field name is marked as unsaved, and **Save** appears under the chips. **Save** writes
the whole list once, and that is one [undo](undo.md) step. Removing the only link of a field
like `pov` and saving keeps the Property, empty. If you leave the note or turn off edit mode
before saving, the changes are discarded and nothing is written. While a field has unsaved
changes, undo asks you to save first. If saving fails, your chips stay and **Retry** tries
again. If the note changes somewhere else while you are typing into the **+ link** box, the
chips update and the box keeps your text.

A list that holds something other than text, and the `type` field, stay read-only.

This is the one difference from the Anvil's editor pane, which writes each add or remove at
once (see [The editor pane](anvil.md#the-editor-pane)). The suggestions are the same on both.

**Empty states.**

- "No note open": open a note to see its story context.
- "Story Forge follows Markdown notes.": the active file isn't a note, for example an image.
- "This note isn't a tracked …" (the message lists the entity types): the note has none of
  the [entity tags](configuration.md#entity-tags) set in **Settings › Story Forge › Entity tags** and no `type`
  Property. A note that still carries a tag you changed away from with **Only change the
  setting** shows this too. See [Getting started](getting-started.md#tag-your-entities).

## Navigator tab

The Navigator is a compact scene browser for the book you're working on. Like the Anvil's
scene tabs, it follows the open note: a book or a plotline shows its scenes, and a scene shows
the scenes of its book. Any other note shows every scene in the vault.

- **Filter scenes…** shows only the scenes whose title or `when` text contains what you type,
  ignoring case. The match is highlighted, and each act counts its matches ("1 of 3"). An act
  without a match is hidden. Press **Escape** or select **✕** to clear it. The text stays while
  the Workbench is open, also when you switch notes. The plotline list and the progress bar
  still count every scene.
- **Plotlines** lists each plotline with its scene count. Select a plotline to show only its
  scenes, or **All** to show every scene again. The plotline and the typed text both apply.
- Scenes are grouped by act, with their `order` number and `when` text. Select a group
  heading to fold it.
- Select a scene's title to show it in the Codex tab (with the default Link click action).
- A bar at the bottom shows progress: how many scenes are at each stage, in the order of your
  [scene stages](anvil.md#scene-stages), then any status not in the list. Scenes at or after
  the **Counts as written from** stage count as written. Set it in Settings → Story Forge →
  "Scene stages". Until you choose a stage, revised is used, or the last stage when revised is
  not in the list. If the stage you chose is no longer in the list, the same rule applies and
  the setting says so.

The Navigator is read-only.

<!-- screenshot: the Navigator tab with the plotline filter and act groups -->

## Collection tabs

Collections you add from the repo or import from your vault can get a tab of their own in the
Workbench. Turn on a collection's Workbench switch in the [Library](library.md), and its tab
appears after Navigator. Each tab runs that collection's query for the note you have open.

The built-in collections (Characters, Locations, Objects and Lore) don't get tabs. They appear
as groups in the Codex tab instead.

Some collections need another plugin, or your approval before they run:

- "Needs Dataview": install and enable the Dataview plugin. See
  [Optional plugins](optional-plugins.md).
- **Review and enable**: the collection runs DataviewJS code, so Story Forge asks before it runs.
  See [The Library](library.md).
- "Collection disabled": the collection is turned off in the Library.

Below the result, a **Source** line shows which file the collection comes from.

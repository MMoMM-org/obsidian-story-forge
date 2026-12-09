# Troubleshooting

Find the message or symptom you see, then follow the fix. Most states are not errors: they tell
you what a collection needs before it can draw.

## Common issues

### A collection says "needs Bases"

**You see:** the Codex shows "<name> needs Bases" and "This collection is a Bases file, and the
core Bases plugin is turned off." The Library row is marked **○ Needs Bases**.

**Fix:** turn on **Settings › Core plugins › Bases**, then **restart Obsidian**. Story Forge reads
whether Bases is on when it loads, so the change only shows after a restart. The same applies when
you turn Bases off.

### "Needs Dataview, which is not active."

**You see:** a Library row marked **○ Needs Dataview**, or a Workbench tab saying "This collection
needs Dataview, which is not active."

**Fix:** install and enable the Dataview community plugin, version 0.5.31 or later. Story Forge
only sees loaded plugins, so an installed but disabled Dataview also counts as not active. The
collection runs as soon as Dataview is active. See [Optional plugins](optional-plugins.md#dataview).

### "DataviewJS disabled"

**You see:** a Library row marked **○ DataviewJS disabled**, or "DataviewJS is disabled in
Dataview settings."

**Fix:** turn on JavaScript queries in Dataview's settings. Plain Dataview collections do not need
this.

### "Consent required" or "Review and enable"

**You see:** a DataviewJS collection marked **▲ Consent required**, or a "Review and enable" box
where it should draw. If the script changed since you approved it: "Query changed since you last
enabled…".

**Why:** DataviewJS runs code with full vault access, so Story Forge shows it to you first.

**Fix:** press the review button, read the code, and press **Enable** if you trust it. Or open
**Settings › Story Forge › Library › Configure › Review consent…**. See
[Consent and DataviewJS](library.md#consent-and-dataviewjs).

### "Not available on mobile"

**You see:** **○ Not available on mobile** in the Library, or "This collection is not available on
mobile." in the Anvil.

**Why:** `.base` and DataviewJS collections do not run on mobile. Built-in and Dataview collections
do. There is no fix on the phone; the collection draws on desktop.

### A file shows "Can't import"

**You see:** in **Import a collection**, a file marked **Can't import**.

**Fix:** select it. The window shows the reason and how to fix the file. Fix it, then open the
window again. The full list of reasons is in
[The Library](library.md#cant-import).

A file is missing from the import window? It must be a `.base` file, or a note with `sf-view:
true` in its frontmatter. Files already in the Library are not listed.

### "Not updated: … was edited"

**You see:** in **Collections from the repo**, "Not updated: <path> was edited after it was
installed, and updating would overwrite those edits."

**Why:** Story Forge won't overwrite a file you changed.

**Fix:** keep your version, or move or rename your edited file and press **Update** again to get
the new version.

### "Not installed: … already exists"

**You see:** "Not installed: <path> already exists. Move, rename or remove it, then install
again."

**Fix:** another file already sits where the entry goes. Move, rename or remove it, or change
**Folder for collections from the repo** in Settings › Library, and install again.

### Story files

These messages come from **Set up story files**. Nothing in them is an emergency: Story Forge
refuses to write rather than risk your notes. See
[Getting started](getting-started.md#set-up-story-files) and
[Updating story files](fileclasses.md#updating-story-files).

**"Not updated: <path> was edited after it was installed, and updating would overwrite those
edits."** You changed a file Story Forge wrote, so it leaves it alone. Keep your version, or move
or rename your file and run **Set up story files** again to get the new one.

**"Already there"**, with "Same content as Story Forge's copy, but not written by Story Forge."
or "Your own file, different from Story Forge's copy. Story Forge never overwrites it." A file
with that name was in the folder before Story Forge wrote anything, so Story Forge never takes
it over. If every file of a set is like this, the dialog says "The file is already in <folder>"
or "All <N> files are already in <folder>", and that Story Forge leaves them alone. Choose
another folder for the set, or move your files away first.

**"Missing"**: "<path> was set up but is no longer there. It is not recreated unless you tick Set
up again." You moved or deleted a file. Tick **Set up again** on its row to write it again, or
leave it.

**"Not installed: <path> already exists. Move, rename or remove it, then install again."** A file
appeared at that path while the dialog was open. Move, rename or remove it, then run the dialog
again.

**"Not installed: could not read <path>: <reason>"** Story Forge could not read the file at that
path, so it did not write there. The reason comes from Obsidian. Check that the path is a note
and not a folder, then try again.

**"Not installed: the bundled copy of <file> is damaged, so nothing was written. Reinstalling
Story Forge restores it."** The copy of the file inside Story Forge fails its check. Reinstall
Story Forge (see [Installation](installation.md)) and run the dialog again.

**"Not installed: could not create folder <folder>: <reason>"** Story Forge could not create the
folder. Check the name for characters your system does not allow, or choose another folder in the
dialog.

**"Could not save the folder settings: <reason>. Nothing was written."** Your folder choices
could not be saved, so no file was written. Run the dialog again. If it keeps failing, check
that the vault's config folder is writable.

**"Could not check <folder>: <reason>. The folder stays <previous folder>."** You changed a
folder and Story Forge could not read it. The dialog goes back to the folder it had before.

**"Could not read the story files: <reason>"** The dialog could not read its plan. Close it and
open it again.

**"Could not check story files"** The Story files status line in the settings or the capability screen could
not read the state of the files. Open the dialog to try again; run
[Debug information](#debug-information) if it keeps happening.

**"Could not add <folder> to excluded folders: <reason>"** The button **Add <folder> to excluded
folders** failed, so the setting did not change. Add the folder by hand under **Settings → Story
Forge → Vault folders → Excluded folders**.

After a write, a longer notice lists what failed or was skipped. If it is cut off, it ends with
"Open Set up story files again to see each file."

### The Codex says "No characters found"

**You see:** an empty Codex page: "No characters found" (or locations, objects, lore) and "This
collection looks for notes tagged … Nothing matched."

**Why:** no note in your folders has the type's entity tag: either no note carries the tag, or
the ones that do are in an excluded folder or outside your **Included folders**.

**Fix:** press **Change tag**. It opens **Settings › Story Forge** with the **Entity tags** entry
highlighted; select it, and that type's field is focused. Type the tag your notes use; see
[Changing an entity tag](configuration.md#changing-an-entity-tag). Also check **Included
folders** and **Excluded folders** in the settings. Library › Configure on the collection shows a live count of the notes
that match. **What
are FileClasses?** opens the metadata-menu documentation on FileClasses.

If the page says "This collection has no tag configured, so nothing can be shown", the collection
has no tag. Story Forge will not fall back to listing the whole vault. Set a tag in
**Settings › Story Forge › Library › Configure**.

### "Folders changed, but a collection file could not be updated"

You changed **Included folders** or **Excluded folders**, and a collection from the repo could not
be rewritten to the new folders. The notice names each file:

- **"<file>: the file could not be written. Commit the field again to retry."** Press Enter in
  the folder field, or close the settings, to try again. The value does not have to change.
- **"<file>: the file was moved or deleted."** Story Forge cannot find the installed file, so a
  retry does not help. Its Library entry says whether the file was found.
- **"The collection files could not be checked. Commit the field again to retry."** Nothing was
  written. Press Enter in the folder field or close the settings.

Files that were rewritten stay rewritten, and **Undo** in the notice takes them back. A file you
edited since it was installed is listed as "Kept <file> as it is: edited since it was installed."
That is not an error: Story Forge does not overwrite your edits. See
[Updating](library.md#updating).

### Entity tags

These come from changing a tag on the **Entity tags** page or a built-in collection's **Tag**
field. See [Changing an entity tag](configuration.md#changing-an-entity-tag).

**The field refuses the tag.** The message under the field says why: another type already uses
it, it is a parent or child of another type's tag (for example `canon` while Lore is
`canon/lore`), or it is not a valid Obsidian tag. Nothing was saved. Choose another tag, or press
Escape to go back to the tag in use.

**Notes still carry the old tag.** The field says "N notes still carry #<old tag>" and that they
are no longer tracked. Either you chose **Only change the setting**, or some notes were skipped
during a rename. Those notes are no longer that type in the Workbench, the Anvil or the Codex.
Select **Rename them…** next to the count to rename them now, or tag them by hand.

**The notice names skipped notes.** A rename leaves a note as it is, and names it, when:

- **it changed while the rename ran**, so the tag was no longer where Story Forge found it, or
  the note was moved or deleted. Run **Rename them…** again;
- **it could not be written**, for example because sync locked it or its frontmatter is
  malformed. The note still carries the old tag. Fix the cause, then run **Rename them…** again;
- **its `tags` Property was not updated**, because Obsidian's index of the note was out of date.
  Run **Rename them…** again;
- **it may be half-renamed**: something changed the note while it was being renamed, so Story
  Forge could neither put it back nor record it for undo. Open the note and check its tags by
  hand.

The notice lists the first five notes by name and then how many more.

**A story file or collection keeps the old tag.** You edited it since Story Forge wrote it, so
Story Forge does not overwrite it. The tag change dialog lists it under **Keeps #<old tag>**, and
**Set up story files** says it still uses the old tag. Change the tag in the file yourself, or move
or rename your file and run **Set up story files** to get Story Forge's copy with the new tag. Your
own imported collections are never changed: edit their query.

**A story file could not be rewritten.** It counts as an update in the Story files status line and
the Library hint. Run **Set up story files**; it writes the file with the current tag.

**The editor lost its fields after a tag change.** A FileClass applies to notes by the tags in its
`tagNames` list. Story Forge's FileClasses follow the tag when the story files are updated, and
Metadata Menu reads the same files, so both pick the notes up again. If you edited a FileClass, it
keeps the old tag: change its `tagNames` yourself, or see the entry above.

**Undo refuses while a tag change runs.** Undo and redo do nothing until the change has
finished, and a notice says so. Try again once the completion notice appears.

**The change stopped early.** The field says why. If the setting was saved, the notes not yet
renamed still carry the old tag; use **Rename them…**. If Obsidian closed during a rename, notes
already renamed stay renamed and the rest show up in the "still carry" count.

### "Collection source missing or unreadable"

**You see:** this line where a Dataview or DataviewJS collection should draw.

**Fix:** Story Forge cannot find or read the note the collection runs. Open **Configure** on the
collection to see its source path. Put the note back there, or import it again from its new place
and remove the old entry.

For a `.base` collection, **Configure** says "File not found: <path>" in the same case.

### The capability screen does not appear again

**Why:** it opens by itself only once, the first time you open the Anvil or the Workbench. Any
close (Got it, ✕ or Escape) is remembered.

**Fix:** open it any time from **Settings › Story Forge › Library › What Story Forge can use…**.

### Undo does not do what you expect

- **Ctrl+Z (Cmd+Z) undoes my typing, not my change.** In a text field you are typing in, the keys
  undo the typing. Click outside the field first, or use the command **Undo last change**.
- **Ctrl+Z does nothing for Story Forge in a note.** Story Forge's undo keys work only while the
  Anvil or the Workbench is the active view. Elsewhere Obsidian's own undo runs.
- **"Save your edit first (<note>)"**: a field for that note still holds an edit that is not
  saved yet. Finish or leave the field, then undo again.
- **The history is gone after a restart.** Check **Keep undo history across restarts** in
  Settings › Story Forge › Undo history. It is on by default.
- **"Nothing to undo"**: there is no Story Forge change left to undo.
- **Undoing a tag change left some notes as they are.** Notes you changed after the tag change are
  not undone, so your later edits are kept. The notice names them. See
  [Undoing a tag change](undo.md#undoing-a-tag-change).

See [Undo](undo.md).

### A collection is "Shown nowhere"

**You see:** "Shown nowhere. Turn on Anvil or Workbench to see it."

**Fix:** turn on its **Anvil** or **Workbench** switch in the Library.

## Debug information

When something does not behave as described, the developer console often says why.

1. Open the developer console: Ctrl+Shift+I on Windows and Linux, Cmd+Option+I on macOS.
2. Choose the **Console** tab.
3. Type `StoryForge` in the filter box.
4. Story Forge's detail lines are debug messages. To see them, enable the **Verbose** level in the
   console's level menu.

Story Forge's messages start with `[StoryForge]`. For example, the capability screen logs why it
did or did not open, such as `[StoryForge] capability screen: not shown — already shown this
session`. A note the import window could not read is logged as `[StoryForge] could not parse
collection candidate`.

If an undo fails with "an unexpected error occurred", the console has the details.

## Getting help

Report a bug or ask a question at
[github.com/MMoMM-org/obsidian-story-forge/issues](https://github.com/MMoMM-org/obsidian-story-forge/issues).

Include:

- your Obsidian version and Story Forge version (shown at the top of the Story Forge settings);
- desktop or mobile;
- whether Bases is on and Dataview is active;
- the message you see, word for word;
- any `[StoryForge]` lines from the console.

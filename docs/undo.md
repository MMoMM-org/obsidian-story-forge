# Undo

Story Forge keeps an undo history of the field changes it writes to your notes, of the
entity tag changes you confirm, and of folder changes that rewrite collections from the repo. It is separate from Obsidian's own undo in the note editor.

## Undo and redo

You can undo and redo in three ways:

- **Buttons:** ↶ and ↷ in the Anvil header and in the Workbench header. Hover over a button to
  see what it will undo, for example "Undo: status in Scene 1". When there is nothing to take
  back, it says "Nothing to undo".
- **Keys:** Cmd/Ctrl+Z to undo and Cmd/Ctrl+Shift+Z to redo, while the Anvil or the Workbench
  is the active view. While you are typing in a text field, these keys undo your typing in that
  field instead.
- **Command palette:** **Story Forge: Undo last change** and **Story Forge: Redo last change**.

After each undo or redo, a notice says what changed.

If you have an edit in a field that isn't saved yet, Story Forge asks you to save it first:
"Save your edit first".

**No default hotkey.** The two commands ship without one. If you bind a command to Cmd/Ctrl+Z
globally, it also takes over Obsidian's editor undo and redo, so only do that if you want it.

## What is undone

- **Only Story Forge's own writes are undone.** That means changes from the Anvil's editor
  pane, the Workbench's edit mode, moves on the Board and
  [entity tag changes](#undoing-a-tag-change) and [folder changes](#undoing-a-folder-change).
  A Board move is one step in every [grouping](anvil.md#group-by): the field it set or
  cleared, the card's `order` and any other cards it renumbered come back together. A move
  into a new chapter is one step too. Hand edits in the note, scripts, other plugins and sync
  changes are not undone; use the editor's own undo for those.
- **Relations and lists.** In the Workbench, the chips you add and remove are written when you
  select **Save**, and the whole save is one step, however many chips changed. In the Anvil's
  editor pane, each add and each remove is written at once and is its own step.
- **Values are restored, not formatting.** Undo puts the earlier value back. It does not
  restore how the frontmatter was laid out.
- **Changes made elsewhere since.** If a field was changed elsewhere since, undo still restores
  the earlier value, and redo brings back the value it replaced. The notice tells you when this
  happens.
- **Renamed and deleted notes.** The history follows a note that is renamed. If a note is
  deleted, its changes are dropped from the history.
- **Links go stale.** A link stored in the history (a `[[wikilink]]` value) still points at the
  old name if its target is renamed afterwards.

## Undoing a tag change

A confirmed [entity tag change](configuration.md#changing-an-entity-tag) is one undo step: the
setting, every renamed note and every story file and repo collection it rewrote. Undo it with
the **Undo** button in its completion notice, or the usual buttons, keys and command. The notice
stays until you close it, or until the change is undone another way.

- **Undo changes note text, but only the tags.** Undoing a rename puts the old tag back in the
  `tags` Property and in the inline `#tags` it renamed. No other text in the note is touched, though Obsidian may re-lay out the frontmatter block when it writes the `tags` Property.
- **Notes you changed since are left as they are.** If a note was edited after the tag change,
  undo does not touch it, so your edit is kept, and the notice names it. The same goes for a
  story file or collection that changed since. The rest is undone.
- **A note is undone whole or not at all.** Its `tags` Property and its inline tags are never
  left half undone.
- **A newer change on top.** The notice's **Undo** button undoes only its own tag change. If you
  made another Story Forge change since, it asks you to undo that one first.
- **Not while it runs.** Undo and redo are refused while a tag change is still running.
- **Redo** applies the tag change again, with the same rules.

## Where the history is stored

- **The history holds copies of field values from your notes.** For a tag change it also holds
  the entity tag setting, the tags it renamed with their positions in the note, SHA-256 hashes
  (fingerprints) of the note text before and after, and copies of the story files and repo
  collections Story Forge rewrote. Those are Story Forge's own files. For a folder change it
  holds the old and new folder lists and copies of the collections from the repo it rewrote.
  **It never holds the body text of your notes.** The hashes only let undo check that a note has
  not changed since; the text
  cannot be read back from them. It keeps up to 50 undo and 50 redo steps.
- It is stored in `undo-journal.json` in the plugin folder inside your vault's config folder,
  usually `.obsidian/plugins/story-forge/undo-journal.json`.
- **If you back up your vault with git**, keep that file out of it: add
  `.obsidian/plugins/story-forge/undo-journal.json` to your `.gitignore` (the file that lists
  what git should not save). If you don't use git, you can skip this.
- **The history is meant to stay on one device.** Obsidian Sync is not expected to transfer
  it, but this has not been verified yet. Other sync tools that copy the plugin folder may copy
  it. If you sync that folder, exclude the file.

## Settings

Under **Settings → Story Forge → Undo history**:

- **Keep undo history across restarts** (on by default) stores the history in the file above,
  so you can still undo after restarting Obsidian. Turning it off deletes the stored file.
  A change is stored at once. Only when several changes come within one second are the later
  ones stored together at the end of that second; if Obsidian crashes or the window reloads in
  that moment, those steps can be missing from the history (the changes themselves stay in your
  notes).
- **Clear undo history** empties undo and redo and deletes the stored history. The notice
  "Undo history cleared" confirms it.

Neither setting changes your notes. See [Configuration](configuration.md) for every setting.

## Undoing a folder change

When you commit a change to **Included folders** or **Excluded folders** and Story Forge
rewrites [collections from the repo](library.md#updating) to the new folders, the change is one
undo step: the folder setting and every file it rewrote. A folder change that rewrites no file
adds no step. Undo it with the **Undo** button in the "Folders changed" notice, or the usual
buttons, keys and command.

- **Files you changed since are left as they are,** and the notice names them.
- **Folders changed again since.** If you changed the folders again after this step, undo
  restores the files but keeps your newer folders: "The story folders were changed again since,
  so they stay as they are."
- **Not while it runs.** Undo and redo are refused while a folder change is still running.

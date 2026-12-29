# The Anvil

The Anvil is Story Forge's main-area view: it opens in the main area as a tab named **Anvil**,
like a note. It has five tabs of its own: **Codex**, **Timeline**, **Plotgrid**, **Plotlines** and **Board**. An editor
pane for the selected entry can be shown on every tab.

<!-- screenshot: the Anvil header with its five tabs, zoom controls and the undo/redo buttons -->

## Opening the Anvil

Run **Story Forge: Open Anvil** from the command palette. It opens on the Codex tab. There is
only ever one Anvil: if it is already open, the command brings it to the front.

These commands open the Anvil straight on a tab: **Open Timeline**, **Open Plotlines**,
**Open Plotgrid** and **Open board**. Older versions call **Open board** "Open Kanban".

The header holds the tabs, zoom controls (**Zoom out**, **Reset zoom**, **Zoom in**) and the
↶ ↷ buttons for [Undo](undo.md).

**Which scenes you see.** The Timeline, Plotgrid, Plotlines and Board tabs follow the note
you have open:

- a book note shows the scenes that link to it in their `book` Property;
- a plotline note shows the scenes that list it in `plotlines`;
- a scene shows the scenes of its book;
- any other note shows every scene in the vault, with the hint "No book/plotline in focus —
  showing all scenes in the vault."

Only notes inside your folders count: notes in your excluded folders (default `00 Meta`) are
left out of these views, and when you set **Included folders**, so are notes outside them. This also
applies to the scenes a book or plotline links to. See
[Configuration](configuration.md#vault-folders-and-story-files).

**Clicking names.** On these four tabs, a click on a scene, character, place or plotline name
follows the **Link click action** setting:

- **Inspect the linked note (show it in place)**, the default: the entry appears in the Anvil's
  editor pane.
- **Open in editor**: the note itself opens in Obsidian's note editor.

Cmd/Ctrl-click does the other one. See [Configuration](configuration.md#link-click-action-and-open-note-from-card-title).

## Codex

The Codex shows your story entities as cards, one [collection](glossary.md#collection) at a
time.

- **Collection pills** across the top switch between collections. Out of the box these are
  **Characters**, **Locations**, **Objects** and **Lore**. Collections you added yourself are
  drawn with a dashed outline.
- **+ Collection** lists collections that are turned on but not shown in the Anvil yet, plus
  **Manage in settings…**, which opens the [Library](library.md).
- **Card:** picks how entries are drawn: **Hero**, **Table** or **Compact** (see
  [Card](glossary.md#card)), plus any Cards of your own under **Yours**. The choice is remembered per collection.

Clicking works like this:

- Click a card to show that entry in the editor pane.
- Click a card's title to open the note in a new tab. To make a title click show the editor
  pane instead, turn off **Open note from card title** in the settings.
- Cmd/Ctrl-click swaps the two.
- Right-click any link for Obsidian's usual file menu.

If a collection finds nothing, it says which tag it looked for, for example "No characters
found". Use **Change tag** to set that type's tag on the settings' **Entity tags** page, or **What are FileClasses?** to read about
FileClasses. A collection drawn by a [`.base` file](glossary.md#base-file) needs the core
[Bases](glossary.md#bases) plugin. A [Dataview](glossary.md#dataview-dql-and-dataviewjs)
collection needs the Dataview plugin, and shows "Drawn by Dataview" instead of the Card picker.

A small badge on a card means "This property does not exist in this note". It usually means
a Card is showing a collection it wasn't made for.

## Timeline

The Timeline puts scenes in story order. It sorts by `storyDay` (the day of the story the scene
happens on), then by `order` (reading order), and groups scenes by `act` (scenes without an act
go under "No act"). See [Getting started](getting-started.md#tag-your-entities) for these
Properties.

Two modes:

- **Rail:** one scene card per row along a line, with the `when` text beside it. The dot's
  colour shows the plotline. The card links to the POV character, the location and the other
  characters. Click an act heading to fold it. Folded acts are remembered; see
  [Remembered per scope and grouping](#remembered-per-scope-and-grouping).
- **Swimlane:** one lane per point-of-view character, location, plotline or character, with
  each scene placed in its lane. Use **Group swimlanes by** in the Timeline's bar to choose
  **POV**, **Location**, **Plotline** or **Character**.

**Character lanes** ([#147](https://github.com/MMoMM-org/obsidian-story-forge/issues/147)).
Grouped by Character, the lanes come from each scene's `characters` field. A scene that lists
three characters appears in each of their three lanes, as a scene on several plotlines appears
in each plotline lane. A character listed twice puts the scene in its lane once. The POV
character is not added: POV has its own choice, and Character reads only `characters`. Scenes
with no characters go in a "No characters" lane at the end, and a name with no note gets a lane
of its own, flagged "unresolved".

**Lanes.** In swimlane mode the bar also has a **Lanes** button, to hide and reorder lanes. See
[Columns, lanes and groups](#columns-lanes-and-groups). In Rail mode the button is not shown;
your lane choices are kept for the next time you switch to swimlanes ([Remembered per scope and grouping](#remembered-per-scope-and-grouping)).

**Remembered per scope.** Story Forge remembers the **Group swimlanes by** choice for each
scope, so it survives a restart. A scope you never changed groups by plotline. The choice is
kept in Story Forge's plugin folder, not in your notes.

The Timeline is read-only.

## Plotgrid

The Plotgrid is a table of scenes (rows) against plotlines (columns). A filled cell means the
scene belongs to that plotline, and shows its status and `when`. Every plotline gets a
column, even one no scene uses yet.

The Plotgrid has a bar with a **Columns** button, to hide and reorder plotline columns. A
hidden column's cells are not drawn, but every scene row still is, even a row whose plotlines
are all hidden. The Plotgrid has no collapse. See [Columns, lanes and groups](#columns-lanes-and-groups).

The Plotgrid is read-only. Clicking a cell changes nothing.

## Plotlines

Plotlines lists your scenes grouped by plotline, with a scene count on each group. Scenes
without a plotline appear under "Unassigned" at the end. Click a group heading to fold it.
Folded groups are remembered; see [Remembered per scope and grouping](#remembered-per-scope-and-grouping).

The Plotlines tab has a bar with a **Groups** button, to hide and reorder groups. A scene in a
hidden group stays listed under its other plotlines. See
[Columns, lanes and groups](#columns-lanes-and-groups).

## Scene stages

The Board, Timeline, Plotgrid and the Workbench's Navigator share one list of scene stages
([#15](https://github.com/MMoMM-org/obsidian-story-forge/issues/15)). The list comes from the
`status` field of your **scene FileClass**, when that field is a Select, Cycle or Multi with a
list of values. Story Forge reads it and never writes it. Edit the values in the FileClass and
the views redraw, with no restart.

- **Which FileClass.** The FileClass that claims the scene tag wins. Failing that, the one
  whose folder holds a scene note wins. When several claim, the first by path is used. The
  `status` field is taken from the first FileClass along its chain, base first.
- **No FileClass, no values.** With no scene FileClass, no `status` values, or values that come
  from a note or a query, the built-in stages are used: idea, outline, draft, revised, done and
  final.
- **A status not in the list.** A scene whose status is not in the list gets its own Board
  column after the list, marked "not in the list". Drag a card out of that column to give it a
  listed stage. Nothing can be dropped into it, and ←/→ skip it. Its status badge shows a dashed
  ring and "?".
- **Colours.** The built-in stage names have their own colours. Other stages are neutral.
- **Settings.** The settings page has a "Scene stages" group, after Vault folders. "Stages"
  shows the list and where it comes from, with **Open FileClass**. See
  [Workbench](workbench.md#navigator-tab) for "Counts as written from".

## Board

The Board shows your scenes as cards in columns. By default the columns are the scene
`status` stages (see [Scene stages](#scene-stages)), then a "No status" column for scenes with
no status.

**Click a card to open its scene in the editor pane.** A click anywhere on the card does this,
as does Enter on a focused card. A drag does not count as a click.

**What a card shows** ([#33](https://github.com/MMoMM-org/obsidian-story-forge/issues/33)). Each card
shows the scene title, then, when the scene has them:

- **Subtitle:** the scene's `subtitle` Property, in italics under the title, up to two lines.
- **Characters:** one pill per person. The POV character comes first, marked "POV: name", then
  the other characters, at most three pills in all. If there are more, "+N" shows how many are
  hidden. Hover "+N" with a mouse to see them as links. A click on "+N" opens the scene in the
  editor pane, like the rest of the card.
- **Location:** the scene's location, after a 📍.

A card with none of these looks as it always did, with its status, day and word count.

**Names on a card.** A name that has a note acts like a name anywhere else in the Anvil. A
click follows the **Link click action** setting (see "Clicking names" near the top of this
page): by default it shows the note in the editor pane, and Cmd/Ctrl-click opens it. A name
with no note yet is muted and dashed, and a click on it does nothing. Pressing on a name never
starts a drag, and a click never writes to a note. On phones and touch screens names are plain
text, and a tap on the card opens the scene.

### Group by

The **Group by** list in the Board's bar, under the tabs, picks what the columns are
([#4](https://github.com/MMoMM-org/obsidian-story-forge/issues/4)):

| Group by | Columns | Then |
|---|---|---|
| **Status** (default) | each scene stage, even when empty, then any status not in the list | No status |
| **Act** | each `act` your scenes use, lowest first ("Act 1"; "Act 1 · Setup" when all its scenes share a beat) | + New act, No act |
| **Chapter** | each `chapter` your scenes use, in number order ("Chapter 3"); a chapter that does not start with a digit, such as "Prologue", shows as written, after the numbered ones | + New chapter, No chapter |
| **POV** | every character in your story folders, even one with no scenes yet | No POV |
| **Location** | every location in your story folders, even one with no scenes yet | No location |

- **Remembered per scope.** Story Forge remembers the grouping for each book, for each
  plotline, and once for "all scenes in the vault". Open another book and you get the
  grouping you last used there, or Status if you never changed it. The choice is kept in
  Story Forge's plugin folder, not in your notes.
- **Names with no note.** Under POV or Location, a name a scene uses that has no note yet
  still gets a column. Its header is in faint italics; hover it to read "No note with this
  name yet".
- **Act numbers.** An `act` written as text that is a whole number, such as `"2"`, joins
  Act 2 on the Board. Other text, such as `II`, gets a column of its own.
- **The card leaves out the grouped field.** Grouped by POV, a card shows no "POV:" pill;
  grouped by Location, it shows no 📍 line. The column already says it. A screen reader still
  reads the field.

A column header shows how many cards it holds.

### Hiding, collapsing and reordering columns

The **Columns** button in the Board's bar hides and reorders columns; see
[Columns, lanes and groups](#columns-lanes-and-groups). Two more tools sit in each column
header ([#147](https://github.com/MMoMM-org/obsidian-story-forge/issues/147)):

- **Collapse.** The chevron (▾, named "Collapse Draft" for the Draft column) folds the column
  to a narrow strip with its dot, its name written vertically and its scene count.
  - **Expand:** click the strip. A screen reader reads the strip as one button, such as
    "Draft, collapsed, 3 scenes. Expand".
  - **Still a drop target:** drop a card on the strip and it is written to that column; a
    screen reader hears "Dropped in Draft, collapsed". While you drag, the strip under the
    pointer is outlined.
  - **Keyboard:** the left and right arrows move a card onto a collapsed column too, but Tab
    does not reach the cards inside it.
  - **Which columns:** "No …" columns can be collapsed and still clear a field when you drop on
    them. "+ New act" and "+ New chapter" cannot be collapsed.
- **The "…" menu** ("Options for Draft") offers **Hide**, **Collapse** (or **Expand**),
  **Move left** and **Move right**. Move left and Move right are not offered for Status columns
  or for "No …" and "+ New …" columns, and Hide is not offered for "No …" and "+ New …". When a
  column is the last one shown, Hide is greyed out: "Hide (at least one stays visible)".

On phones and touch screens the chevron and the "…" button are always shown, without a hover.

**Hidden columns.** A hidden column is not drawn, is not a drop target, and the left and right
arrows skip it. Its scenes are not changed. When hidden columns hold scenes, a chip after the
last shown column says so, for example "2 hidden columns, 5 scenes" (each scene counted once),
with **Show…**, which opens the Columns panel. A column that is hidden and collapsed comes back
collapsed when you show it again. **+ New act** still counts hidden acts: it numbers the new act
after the highest act in scope, hidden or not, so two acts never get the same number.

### Moving cards

**The Board writes to your notes.** Drag a scene card to another column, or to another place
in a column, and Story Forge updates two Properties of the scene: the field you group by
(`status`, `act`, `chapter`, `pov` or `location`) gets the column's value, and `order` gets
the card's new place. Sometimes other cards in the column need new `order` numbers to make
room. When that happens, those notes are updated too. While you drag, the column under the
pointer is outlined.

- **"No …" clears the field.** Dropping a card on "No status", "No act", "No chapter", "No POV"
  or "No location" removes that Property from the scene. These columns are always shown, even
  when empty, so you can always clear a field by drag. An empty one says "Drop here to clear
  the …".
- **+ New act** gives the scene the next act: the highest numbered act on the Board plus one,
  or 1 when no scene has a numbered act. Text acts such as `II` are not counted. Hover it while dragging to see which act that will be.
- **+ New chapter** asks for the chapter's name first. It suggests the next number when every
  chapter is a number. **Create** writes the scene's `chapter` and `order`; **Cancel** or Escape
  writes nothing. If you type a chapter that already exists, the button changes to "Move to …" and
  the scene joins that chapter at the end.

**With the keyboard,** focus a card and press the left or right arrow to move it one column,
including onto "+ New …" and "No …". The card goes to the end of that column, and a screen
reader hears, for example, "Moved Scene 4 to Act 3, position 2 of 2". On "+ New chapter" the
name dialog opens instead.

If a write fails, the card is marked and a notice tells you why. You can take back any move,
in any grouping, with one [Undo](undo.md); the renumbered cards come back with it.

Hiding, collapsing and reordering columns does not change what a move writes. A card's place
depends only on its column and its neighbours, and the order of the columns never changes any
scene's `order`.

## Columns, lanes and groups

The Board, the Timeline (in swimlane mode), the Plotgrid and the Plotlines tab each have one
button in their bar to choose what the view shows
([#147](https://github.com/MMoMM-org/obsidian-story-forge/issues/147), part of
[#15](https://github.com/MMoMM-org/obsidian-story-forge/issues/15)):

| Tab | Button | Panel | Lists |
|---|---|---|---|
| Board | **Columns** | Board columns | the columns of the current Group by |
| Timeline | **Lanes** | Timeline lanes | the lanes of the current swimlane choice |
| Plotgrid | **Columns** | Plotgrid columns | the plotline columns |
| Plotlines | **Groups** | Plotlines groups | the plotline groups, "Unassigned" included |

When something is hidden, the button says how many, for example "Columns · 2 hidden".

### The panel

The panel lists each item with a checkbox (ticked means shown), its name and how many
scenes it holds. A screen reader reads a row as, for example, "Draft, 3 scenes, shown".

- **Hide or show** an item with its checkbox. The view redraws at once and the panel stays open.
  The last item shown cannot be hidden; its checkbox is greyed out with "At least one stays
  visible".
- **Reorder** with the ▲ and ▼ buttons ("Move Act 2 up"), or with Alt+↑ and Alt+↓ on a row. A
  screen reader hears, for example, "Act 2 moved to position 1 of 4". The first item's ▲ and the
  last item's ▼ are greyed out ("Already first", "Already last").
- **Show all** shows every item again and keeps your order and collapsed columns.
- **Reset layout** puts this view back as it was: everything shown, in its own order, nothing
  collapsed. It applies only to this tab, this scope and this grouping. With nothing to reset,
  the panel says "Nothing to reset".
- A view with no items at all shows "Nothing to show".
- Press Escape to close the panel; focus goes back to the button. On a phone the panel opens as
  a sheet with larger buttons.

The panel ends with "Display only. Your notes are not changed."

### What stays put

- **Status columns keep their order.** Grouped by Status, the stage rows have no ▲ ▼ buttons,
  and the panel says "The order follows the scene FileClass." The FileClass is the only place
  the order of your stages is kept; a second order in Story Forge would disagree with the
  Navigator's tally and "Counts as written from". To reorder stages, reorder the `status`
  values in the FileClass (see [Scene stages](#scene-stages)).
- **"No …" and "+ New …" Board columns are fixed.** They cannot be hidden or moved, and always
  come last, "+ New …" before "No …". The panel says why: "Keeps clearing a field by drag" for
  "No …", "Keeps creating a group reachable" for "+ New …".
- **End lanes and groups can be hidden but not moved.** "No POV", "No location", "No
  characters" and "Unassigned" stay last.

### Scenes in hidden lanes and groups

A scene whose only lane is hidden is not shown in any
lane, and is not moved to another. A note under the view counts them, for example "3 scenes
only in hidden lanes" (or "groups"), with **Lanes…** or **Groups…** to open the panel. A scene
still shown in another lane does not count. The Plotgrid counts only hidden columns, because
its rows are always drawn. If a saved layout hides every item, the view says "No columns
shown." (or lanes, plotline columns, groups) with **Show all**.

### Remembered per scope and grouping

Story Forge remembers each view's hidden items,
order and collapsed columns or sections for each book, each plotline and once for "all scenes
in the vault", so they survive a restart. Each grouping keeps its own: hide columns under
Status, switch Group by to Act and back, and your Status choices return. The Timeline keeps one
set per swimlane choice (POV, Location, Plotline and Character). The Timeline's plotline lanes,
the Plotgrid and the Plotlines tab each keep their own choices, so hiding a plotline in one does
not hide it in the others. The folded Rail acts and Plotlines groups are remembered the same
way.

- **New items are shown.** A new stage in the FileClass or a new plotline appears, after the
  items you ordered, before the fixed ones.
- **Items that are gone are ignored.** A saved choice for a renamed stage, a removed plotline or
  a deleted book is skipped without an error, and applies again if the item comes back. A
  renamed note counts as a new item.
- **If saving fails,** the change still shows, and a notice says "Couldn't save the view layout.
  It shows now and is lost when Obsidian restarts." It is shown once until a save works again.

### Display only

Hiding, showing, reordering, collapsing, expanding, **Show all** and
**Reset layout** never write to a note, a FileClass or the `longform.scenes` list, and add
nothing to [undo](undo.md). The layouts are kept in Story Forge's plugin folder. To clear every
saved layout at once, use **Reset all view layouts** in the settings; see
[Configuration](configuration.md#view-layouts).

## The editor pane

When you select an entry, its fields open in the editor pane. The fields come from the note's
[FileClass](glossary.md#fileclass), or from the Properties the note already has if it has none.
A field the FileClass declares but the note lacks is shown empty; fill it to add it to the note.
See [FileClasses and the editor](fileclasses.md).

- **Editing:** each change is written to the note's frontmatter as soon as you finish it. For
  a text box, that is when you press Enter or leave the box. If Story Forge can't save a
  value, it puts back the value the note holds and tells you why. Each change is one
  [undo](undo.md) step. Image fields show a preview with **Choose image…** and **Clear**.
- **Relations and lists** appear as chips. To add one, select **+ link** (in a relation) or
  **+ add** (in a plain list such as `aliases`), type and press Enter; × on a chip removes it.
  Each add and each remove is written at once, as its own undo step. A field that holds one
  link, such as `pov`, offers **+ link** only while it is empty.
- **Suggestions:** as you type in a relation, a list suggests notes of the kind the field
  points to, for example characters for `pov` and plotlines for `plotlines`. A field that
  points to several kinds names the kind next to each note, and a field of your own suggests
  any note. Only notes inside your **Included folders** and outside your **Excluded folders**
  are suggested, and notes the field already links to, and the note itself, are left out. ↑ and ↓ then Enter, or a
  click or tap, takes a suggestion and stores it as a `[[wikilink]]`. Enter without ↑ or ↓ adds
  what you typed. Escape closes the list; a second Escape closes the box. The suggestions are
  the same as in the Workbench; see
  [Editing relations and lists](workbench.md#codex-tab) for the details.
- **Notes that don't exist yet:** Enter on a name with no note adds it as a link anyway. Its
  chip is drawn muted with a dashed outline ("No note with this name yet") and can't be
  clicked until the note exists.
- **Title:** click the note's name in the pane header to open the note in a new tab.
- **Dock:** the pane starts below the tab's content. **Dock right** moves it beside the
  content, and **Dock bottom** moves it back. Story Forge remembers your choice. It never
  moves the pane by itself, for example when you resize the window.
- **Fullscreen:** **Fullscreen** gives the pane the whole Anvil. **← Back** returns to the
  dock you came from.
- **Close:** **Close** (✕) hides the pane.

If the note is renamed while it is open, the pane follows it. If the note is deleted, the pane
closes and tells you.

<!-- screenshot: the editor pane docked at the bottom, with a character's sections -->

## For contributors: adding a view to the layout system

The four views share one layout step (`applyLayout` in `src/workspace/viewLayout.ts`): it takes
a view's items and a stored layout record (`{ order, hidden, collapsed }`) and returns the items
in display order, marked hidden or collapsed. `LAYOUT_FIELDS` says which fields each view and
grouping may store. A later view that lists columns, lanes or groups can reuse the record, the
step and the panel (`src/workspace/layoutViews.ts`, `src/workspace/layoutPanel.ts`) instead of
building its own. The stored shape is described under
[View layouts](configuration.md#view-layouts) in the configuration page.

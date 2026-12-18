# Research: Kanban Group by (#4)

Two passes on 2026-12-17: Storyline's Board source, and our Board code with the patterns it can reuse.

## 1. Storyline's Board Group by

Source: `github.com/PixeroJan/obsidian-storyline` (MIT), `main`. The files sit at the repo root: `views/BoardView.ts`, `services/SceneQueryService.ts`, `models/Scene.ts`, `settings.ts`, `utils/actChapter.ts`, `services/SceneManager.ts`, `components/SceneCard.ts`.

### Options and picker

- `type BoardGroupBy = 'act' | 'chapter' | 'status' | 'pov' | (string & {})` (Scene.ts:373).
- **Act is the default**: `this.groupBy = s.lastBoardGroupBy || 'act'` (BoardView.ts:95; settings default `lastBoardGroupBy: 'act'`, settings.ts:1020).
- The picker is a native `<select class="dropdown">` labelled "Group by: ", added in Kanban mode only, in the shared Filters bar right after the search box (BoardView.ts:169-213).
- The options are Act, Chapter, Status and POV (178-183). Scene field templates of type `dropdown` / `multi-select` are appended as `cf:<templateId>` and labelled with `tpl.label` (185-193).
- `getScenesGroupedBy` also handles `'plotlines'` (by `scene.tags`), but the dropdown never offers it (SceneQueryService.ts:119-127).

### Columns

- Columns come from **the values the scenes hold**, not from a fixed list (SceneQueryService.ts:72-136):
  - Act: "Act N". Act 0 is labelled "Prologue" and act 99 "Epilogue" (actChapter.ts:64-70).
  - Chapter: "Chapter N".
  - Status: the raw status id.
  - POV: the raw `pov` value.
  - Custom field: the raw value.
- The "no value" columns are named "No Act", "No Chapter", "No Status" and "No POV". For a custom field the column is "(empty)".
- **Empty columns exist only for Act and Chapter.** They come from the project note's `acts:` / `chapters:` merged with the values found in scenes (SceneQueryService.ts:144-172, SceneManager.ts:856, 1910-1938).
- A status no scene uses gets no column.
- Column order (`sortGroupKeys`, BoardView.ts:4397-4427):
  - "No …" columns always come last.
  - Act and Chapter sort numerically.
  - Status sorts by the configured status order.
  - Any other grouping sorts with `localeCompare` (numeric-aware).
- Act and Chapter are **plain frontmatter fields** `act:` / `chapter:` (MetadataParser.ts:151-152). They are not derived.
- The "No Act" column is hidden when it is empty (567-572).
- Each column header shows a count: `Title (N)` (1983-1985).

### Multi-value fields

- A scene with a multi-select custom field appears **in every column** it has a value for (SceneQueryService.ts:93-95).
- POV is scalar. Characters are not a grouping option.

### Drop write-back

Drops go through `handleDrop` / `handleDropOnCard` (BoardView.ts:2120-2262).

| Grouping | A drop writes |
|---|---|
| Act | `act`, parsed from the column title (`/^Act\s+(.+)$/`), and the neighbouring card's `chapter` |
| Chapter | `chapter`, parsed from the column title |
| Status | the status whose label matches the column title, else the lowercased title |
| POV | `pov` = the column title, or `undefined` for "No POV" |
| Custom fields | **nothing**: the switch has no case for them, so the drop only reorders |

Edge cases, read from the code but not run:

- "No Act" / "No Chapter", and also "Prologue" / "Epilogue": the title regex fails, so the drop only reorders. For Prologue and Epilogue this looks like a bug.
- "No Status" writes the status `'no status'`. This also looks like a bug.

Ordering: the dropped scene gets a fractional `sequence`, then `globalResequence()` renumbers the whole project 1..N.

### Persistence and card

- The choice is saved in **global plugin settings** on change (`lastBoardGroupBy`, BoardView.ts:198-200): one value per vault, not per project.
- **The card does not change with the grouping.** `SceneCard.render` gets no `groupBy`, and the POV line always shows (SceneCard.ts:151-166).

### Other

- A "+ new chapter" button appears only under Chapter grouping.
- Column headers have a right-click menu (rename/delete) only for Act and Chapter.
- Columns cannot collapse and have no colours.

## 2. Our Board today

### Pipeline

- `STATUS_VOCAB` is defined twice: `src/anvil/AnvilView.ts:145` and `src/workspace/renderKanban.ts:62`. The schema holds the same list in `schema/scene.json`.
- `kanbanModel(rows, statuses)` (`src/workspace/workspaceModel.ts:278-324`):
  - One column per status, in vocabulary order. Columns with no scenes are still emitted.
  - A trailing `no-status` / "No status" column (`kind: "unassigned"`), only when it is non-empty.
  - Cards sorted by `order` (null last), then by title.
- The `GroupKind` / `Group` types (`:63-70`) already include `pov`, `location`, `act` and `no-act`.
- `_renderKanban` (`AnvilView.ts:1317-1335`) calls `renderKanban(body, kanbanModel(rows, STATUS_VOCAB), …)`. The scope key is built at `:1058`.
- **The column label is treated as the status value** (`data-sf-status = group.label`, `renderKanban.ts:291-331`; the header colour comes from `statusColumnColor(label)`). A generic grouping needs a column *value* that is separate from the label.

### Drag and keyboard

- `makeKanbanDraggable` (`renderKanban.ts:162-277`):
  - `computeDrop` resolves the column with `closest("[data-sf-status]")` and writes `status` only when the column changes. It always writes `order`.
  - `computeKey` moves with ←/→ over the status list only.
- The other cards are renumbered through `deps.renumber(…, ctx.group)`, tracked in the undo group (spec 009).
- Quirk: dropping into "No status" writes `status: ""`. It does not remove the key.
- Writes go `interactionHandler` → `AnvilView._writeCard` → `commit` / `commitMany` (`frontmatterWriter.ts:214`): one `processFrontMatter`, atomic over N keys (ADR-14), then the undo recorder.
- The `relation` and `list` field specs already exist, so writing `pov` or `location` links fits the writer.
- CON-4 (spec 009): a bare click never writes. The click that ends a drag is swallowed.

### Timeline swimlane key (ADR-20): the pattern to reuse

- ADR-20 (`007-interactive-views/solution.md:411-421`): the key is remembered per (surface, scope) and chosen with a `<select>` in the toolbar. The swimlane is read-only.
- `SwimlaneKey = "pov" | "location" | "plotline"` (`workspaceModel.ts:517`). `swimlaneModel` puts a plotline scene in **every** lane it belongs to. Lanes sort by label, with the neutral lane last ("No POV", "No location", "Unassigned").
- State: `_swimKeyByScope: Map<string, SwimlaneKey>` (`AnvilView.ts:318`). It lives **in memory only**, so it is lost on reload, although ADR-20 says "remembered". Default `"plotline"`.
- A setting that does persist: `editorDock` (settings, `main.ts:261-268`).

### Grouping candidates in the scene schema

| Field | Type | Note |
|---|---|---|
| `status` | select (6 values) | today's grouping |
| `act` | number | stored on the scene. Only the Timeline *label* `Act N · <beat>` is derived (ADR-11) |
| `chapter` | text ("1a", "Prologue") | not mapped into `SceneRow` (`sceneMapper.ts:77-84`) |
| `pov` | single relation | |
| `location` | single relation | |
| `characters` | list relation | multi-value |
| `plotlines` | list relation | multi-value |

The FileClass chain (`resolveFileClassChain`, `FileClassField{type: Select|Multi|Cycle, values}`) could supply custom enum groupings in a generic way. The shipped `fc-scene` has no Select/Multi field other than `status`.

### Card rule K7 (from spec 018)

- `renderCardFields` (`renderKanban.ts:384-409`) draws the POV pill (`appendPill(…, isPov=true)`) and the 📍 line (`fieldLink(…, "sf-kb-card-loc")`).
- `cardPeople(scene, cap=3)` keeps one slot for the POV.
- **K7a**, grouped by POV: no `POV:` pill, and all 3 slots go to the other characters, so `cardPeople` needs a "without POV" option.
- **K7b**, grouped by location: no 📍 line.
- Open: whether `cardAnnouncement` also leaves out the grouped field.

### Toolbar

- The Timeline bar `.sf-ws-tlbar` holds the Rail|Swimlane toggle and `select.dropdown.sf-ws-tlkey-select` (`AnvilView.ts:485-531`). It is shown only on the Timeline (`_syncToggle`, `:736-755`).
- The Board has no controls of its own. A Board bar can follow the same build-and-sync pattern, keyed on `layout === "kanban"`.

### Docs that reference this

- `docs/gap-analysis.md` G3 (`:203-225`, grouping keys are compile-time constants) and G12 (`:367`).
- `#15` absorbs `#4` (`:713`).
- `docs/storyline-analysis.md:78`, `docs/DESIGN.md:140`.

### Tests that cover the Board

- Unit:
  - `test/workspace/workspaceModel.kanban.test.ts`
  - `renderKanban*.test.ts`
  - `workspaceModel.cardPeople/cardAnnouncement.test.ts`
  - `test/anvil/AnvilView.m6.test.ts`
  - `AnvilView.undo.test.ts`
- Integration:
  - `test/integration/anvilKanbanDrag.test.ts`
  - `kanbanCardFields.integration.test.ts`
- Live: `test/live/kanbanCardFields.test.ts`, with the helpers in `test/live/kanban.ts`. `expectedCard` needs a "grouped by" parameter for K7.

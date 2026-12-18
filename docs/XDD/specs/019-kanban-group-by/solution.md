---
title: "Kanban Board: Group by (#4)"
status: approved
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user**
- [x] Every interface has specification

### QUALITY CHECKS (Should Pass)

- [x] All context sources are listed with relevance ratings
- [x] Project commands are discovered from actual project files
- [x] Constraints → Strategy → Design → Implementation path is logical
- [x] Every component in diagram has directory mapping
- [x] Error handling covers all error types
- [x] Quality requirements are specific and measurable
- [x] Component names consistent across diagrams
- [x] A developer could implement from this design
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Output Schema

### SDD Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | Spec identifier (NNN-name format) |
| architecture | ArchitectureSummary | Yes | Architecture overview |
| sections | SectionStatus[] | Yes | Status of each SDD section |
| adrs | ADRStatus[] | Yes | Architecture decision statuses |
| validationPassed | number | Yes | Validation items passed |
| validationPending | number | Yes | Validation items pending |
| nextSteps | string[] | Yes | Recommended next actions |

### ArchitectureSummary

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| pattern | string | Yes | Selected architecture pattern |
| keyComponents | string[] | Yes | Main system components |
| externalIntegrations | string[] | No | External services integrated |

### SectionStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | string | Yes | Section name |
| status | enum: `COMPLETE`, `NEEDS_DECISION`, `IN_PROGRESS` | Yes | Current state |
| detail | string | No | What decision is needed or what's in progress |

### ADRStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string | Yes | ADR identifier (e.g., ADR-1) |
| name | string | Yes | Decision name |
| status | enum: `CONFIRMED`, `PENDING` | Yes | Confirmation state |

---

## Constraints

- **CON-1 Platform.** Obsidian plugin, TypeScript strict, and DOM built with `createDiv` / `createSpan`
  (no `innerHTML`). Popout-safe: use the element's `ownerDocument`, never the global `document`.
  Tests: vitest + jsdom against `test/__mocks__/obsidian.ts`, which must match `obsidian.d.ts`.
- **CON-2 Invariants.** Story data lives in frontmatter, written only with `processFrontMatter`
  (`commitMany`). The grouping choice is operational state and is stored in plugin data. Clicks never
  write; only a drag, a ←/→ move or a confirmed prompt does.
- **CON-3 Signed-off mockups.** `mockups.html` G1–G12, signed off 2026-12-17 with P1–P7 as recommended,
  is the visual contract. Any divergence is raised before coding.
- **CON-4 Status board unchanged by default.** A scope that was never grouped draws today's board. The
  only changes under Status are:
  - an empty "No status" column is shown;
  - a drop into it removes `status`;
  - a keyboard move announces the new text (P6);
  - the "No status" column and its cards are drawn as in G2: always dashed, transparent, no 0.75 fade.

  One exception to "every column is drawn": when no scene is in scope at all, only the empty-state message "No scenes in scope." is drawn (README decision log, 2026-12-18).
- **CON-5 Longform (ADR-0004).** No Longform code exists yet (#3). This spec writes `order`. Every
  order VALUE the Board writes comes from one function (`placeInColumn`), but there are two WRITE paths
  (ADR-8): sibling orders through `KanbanDeps.renumber`, and the moved card's own `order` as a
  `CommitEntry` the strategy returns, flushed by the InteractionHandler through AnvilView's `_writeCard`
  (`commitMany`). `_writeCard` has two callers: the handler flush (drags and keys) and
  `_writeNewChapter`; both carry the moved card's own `order`. The sibling path is one function,
  `renumberTracked` (ADR-8). #3 must redirect both write paths, plus the `placeInColumn`
  computation, to `longform.scenes`, and `_writeCard` must redirect for both callers. Our grouped
  fields are not Longform's.
- **CON-6 No schema change.** `act`, `chapter`, `pov`, `location`, `status` and `order` exist in
  `schema/scene.json`.

## Implementation Context

### Required Context Sources

#### Documentation Context

```yaml
- doc: docs/XDD/specs/019-kanban-group-by/requirements.md
  relevance: HIGH
  why: "F1–F5 and the acceptance criteria this design traces to"
- doc: docs/XDD/specs/019-kanban-group-by/mockups.html
  relevance: HIGH
  why: "Signed-off visual contract G1–G12, decisions P1–P7"
- doc: docs/XDD/specs/019-kanban-group-by/research.md
  relevance: HIGH
  why: "Storyline's Board behaviour and a map of our Board code"
- doc: docs/XDD/specs/007-interactive-views/solution.md
  relevance: HIGH
  why: "ADR-14 (atomic commitMany), ADR-15 (interaction handler), ADR-17 (sparse order), ADR-20 (swimlane key), ADR-22/23/24"
- doc: docs/XDD/specs/009-undo-journal/solution.md
  relevance: MEDIUM
  why: "Gesture undo groups (ADR-38), absent slots in the journal, CON-4 clicks never write"
- doc: docs/XDD/specs/018-kanban-card-fields/solution.md
  relevance: MEDIUM
  why: "cardPeople / renderCardFields / cardAnnouncement, which K7 changes"
- doc: docs/XDD/adr/0004-longform-integration.md
  relevance: MEDIUM
  why: "Order writes go to longform.scenes once #3 lands (CON-5)"
```

#### Code Context

```yaml
- file: src/workspace/workspaceModel.ts
  relevance: HIGH
  why: "SceneRow, Group, kanbanModel (replaced), insertOrder/RENUMBER, actLabel, cardPeople"
- file: src/workspace/renderKanban.ts
  relevance: HIGH
  why: "Column render, makeKanbanDraggable (status-only today), bindCard renumber path, renderCardFields"
- file: src/workspace/interactionHandler.ts
  relevance: HIGH
  why: "Draggable contract, pointer/keyboard paths, announce on flush (`Updated …: key=value`)"
- file: src/workspace/sceneMapper.ts
  relevance: HIGH
  why: "mapSceneRow: act is fmNumber only; chapter not mapped"
- file: src/anvil/AnvilView.ts
  relevance: HIGH
  why: "Header/tlBar build (onOpen), _syncToggle, _scopeKey, _renderKanban, _writeCard, STATUS_VOCAB duplicate"
- file: src/inspector/frontmatterWriter.ts
  relevance: HIGH
  why: "commitMany / captureInto: no key removal today; slotOf/absent slots for undo"
- file: src/scoping/workspaceScope.ts
  relevance: MEDIUM
  why: "resolvePlotlineScope: the in-scope entity rule to generalise"
- file: src/types/index.ts, src/main.ts
  relevance: MEDIUM
  why: "PluginSettings + normalizers; the editorDock get/on-change wiring to copy"
- file: src/tags/TagChangeModal.ts
  relevance: LOW
  why: "An existing Modal with a form, the pattern for ChapterNameModal"
```

### Implementation Boundaries

- **Must preserve:**
  - the status board's look and drag behaviour (CON-4);
  - spec 018's card under Status, Act and Chapter;
  - the undo grouping of a drag (ADR-38);
  - Timeline and swimlane behaviour, including `act: number | null` on `SceneRow`;
  - `data-ws-layout="kanban"`;
  - the `data-sf-status` attribute on status columns.
- **Can modify:**
  - `kanbanModel`, replaced by `boardModel`;
  - `makeKanbanDraggable` and `bindCard`;
  - `renderCard`'s signature;
  - the `Draggable` interface, with optional members only;
  - `commitMany` / `commit`, adding removal;
  - `PluginSettings`;
  - the Anvil header.
- **Must not touch:**
  - the scene schema;
  - Timeline, Plotgrid and Plotlines rendering;
  - `longform-order` / `longform-number`;
  - any note other than the moved scene and its target-column siblings.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
  Writer((Writer)) -->|Group by select| AnvilView
  Writer -->|drag / ←→| InteractionHandler
  AnvilView -->|boardModel| BoardGrouping
  AnvilView -->|renderKanban| renderKanban
  renderKanban -->|Draggable| InteractionHandler
  InteractionHandler -->|onWrite entries| frontmatterWriter
  renderKanban -->|New chapter drop| ChapterNameModal
  ChapterNameModal -->|confirmed entries| frontmatterWriter
  frontmatterWriter -->|processFrontMatter| Vault[(Scene notes)]
  frontmatterWriter -->|record| UndoJournal
  AnvilView -->|get/set per scope| PluginData[(data.json)]
```

#### Interface Specifications

```yaml
# Inbound
- name: "Group by select"
  type: DOM change event on select.dropdown.sf-ws-kbkey-select
  data_flow: "BoardGroupBy for the current scope → settings → re-render"
- name: "Drag / keyboard move"
  type: InteractionHandler pointer + key paths (ADR-15)
  data_flow: "card + target column → CommitEntry[] (grouped field + order)"

# Outbound
- name: "Scene frontmatter"
  type: processFrontMatter via commitMany
  data_flow: "set or remove the grouped field; order on the moved card and its target-column siblings"

# Data
- name: "Plugin data"
  type: data.json (Plugin.saveData)
  data_flow: "settings.boardGroupBy: Record<scopeKey, BoardGroupBy>"
```

### Cross-Component Boundaries (if applicable)

- `workspaceModel` / `boardGrouping` stay pure: no DOM, no `App`. The values for in-scope entities are
  passed in.
- `interactionHandler` stays view-agnostic. It learns only optional hooks (ADR-10, ADR-11), never the
  grouped field.

### Project Commands

```bash
npm run build      # tsc check + esbuild production build
npm test           # vitest unit + integration
npm run lint       # eslint (obsidianmd) + stylelint
npm run typecheck  # tsc --noEmit
npm run test:live  # live journey against the test vault (host only; see docs/live-testing.md)
```

## Solution Strategy

- **Architecture pattern: a strategy table over one generic Board model.** Each grouping is a row in
  `GROUPINGS`. It declares:
  - the field it writes and its `FieldSpec`;
  - how a scene maps to a column value;
  - how the columns are ordered and labelled;
  - whether it has a "New …" target.

  `boardModel(rows, groupBy, ctx)` builds `BoardColumn[]` from it. The renderer and the drag strategy
  work only with `BoardColumn`, so neither knows which grouping is active.
- **Integration approach.**
  - The status board becomes the `status` row of the table, with no special case.
  - The renderer's columns carry a stable key, and the drag strategy resolves its target column from
    the model, never from the label.
  - The writer gains key removal.
  - The Anvil owns the toolbar control and the per-scope choice. It reads and writes the choice
    through `main.ts`, like `editorDock`.
- **Justification.**
  - Today's coupling is the reason #4 is a feature and not a dropdown (gap analysis G3): the label is
    the status, and `STATUS_FIELD` is hard-wired.
  - One table makes each future grouping one declaration (#15 / FileClass groupings), and keeps the
    write rules in one place for Longform (#3).
- **Key decisions:** ADR-1 to ADR-12 below, all confirmed 2026-12-17.

## Building Block View

### Components

```mermaid
graph TD
  AV[AnvilView<br/>Board bar + per-scope choice] --> BM[boardModel / GROUPINGS<br/>boardGrouping.ts]
  AV --> RS[resolveEntityScope<br/>workspaceScope.ts]
  AV --> RK[renderKanban<br/>columns, cards, Draggable]
  RK --> PIC[placeInColumn<br/>order decision]
  RK --> CNM[ChapterNameModal]
  RK --> IH[InteractionHandler]
  IH --> FW[commitMany<br/>set / remove]
  CNM --> FW
  SM[mapSceneRow<br/>+chapter +actText] --> AV
  CP[cardPeople omitPov] --> RK
```

| Component | Owns | PRD |
|---|---|---|
| `boardGrouping.ts` (`GROUPINGS`, `boardModel`, `newColumnValue`) | Which columns exist, their order and labels, and which column a scene is in | F2, F4 (value for New act) |
| `resolveEntityScope` | Which characters or locations are in scope; called only for the list the grouping needs (`GroupingSpec.needs`) | F2 (empty entity columns) |
| `renderKanban` (+ `makeBoardDraggable`) | Drawing the columns and cards; turning a drop or key into entries; the column outline | F2 (draw), F3, F5 (draw) |
| `placeInColumn` | Every order value the Board writes | F3 (order), CON-5 |
| `ChapterNameModal` | Asking for a new chapter's name | F4 (New chapter) |
| `commitMany` / `commit` | Setting or removing a key atomically, with undo capture | F3 (No …) |
| `AnvilView` (Board bar and `_groupBySelectEl`, `getBoardGroupBy` / `onBoardGroupByChange`) | The control, its visibility, and the per-scope choice | F1 |
| `PluginSettings.boardGroupBy` + `main.ts` wiring | Storing the choice | F1 (remembered) |
| `mapSceneRow` | `chapter`, `actText` on `SceneRow` | F2 (chapter, non-numeric act) |
| `cardPeople({ omitPov })` | The pill set when the POV is left out | F5 |
| `InteractionHandler` hooks | Announcing a described key move; drag-over notifications | F3 (keyboard announcement), P7 |

### Directory Map

```
src/
├── workspace/
│   ├── boardGrouping.ts            NEW  BoardGroupBy, BoardColumn, GROUPINGS, boardModel, newColumnValue
│   ├── placeInColumn.ts            NEW  the single order decision (ADR-8)
│   ├── ChapterNameModal.ts         NEW  "New chapter" prompt (G5)
│   ├── workspaceModel.ts           MOD  SceneRow +chapter +actText; kanbanModel removed; cardPeople({omitPov})
│   ├── sceneMapper.ts              MOD  map chapter, actText
│   ├── renderKanban.ts             MOD  BoardColumn input, data-sf-col-key, makeBoardDraggable, K7, new/none columns
│   └── interactionHandler.ts       MOD  optional Draggable.describeKeyMove, onDragOver/onDragEnd
├── scoping/workspaceScope.ts       MOD  resolveEntityScope(kind); resolvePlotlineScope delegates to it
├── inspector/frontmatterWriter.ts  MOD  value undefined → delete key (captured as absent)
├── anvil/AnvilView.ts              MOD  Board bar (sf-ws-kbbar), _syncToggle, _renderKanban via boardModel
├── types/index.ts                  MOD  PluginSettings.boardGroupBy + normalizer
└── main.ts                         MOD  board: { getGroupBy, onGroupByChange } wiring
styles.css                          MOD  .sf-ws-kbbar, .sf-kb-col--new, .sf-kb-col--over, empty-column hint, unresolved header
```

### Interface Specifications

#### Interface Documentation References

```yaml
- name: Draggable / InteractionHandler
  location: src/workspace/interactionHandler.ts (ADR-15 in spec 007)
- name: commitMany contract
  location: src/inspector/frontmatterWriter.ts (ADR-14 in spec 007)
```

#### Data Storage Changes

```yaml
data.json (PluginSettings):
  boardGroupBy:
    type: Record<string, BoardGroupBy>     # key = AnvilView._scopeKey ("book:<path>", "plotline:<path>", "none")
    default: {}                            # absent scope → "status"
    normalize: drop entries whose value is not a BoardGroupBy; drop non-object
    write rule: choosing "status" deletes the scope's entry (the default is not stored)
    read rule: getGroupBy reads only own keys (Object.prototype.hasOwnProperty.call; Object.hasOwn is
      outside the ES2020 lib), so a scope key like "constructor" cannot read a prototype member
```

No change to notes beyond the fields the user moves. No schema change (CON-6).

#### Internal API Changes

```ts
// boardGrouping.ts
export type BoardGroupBy = "status" | "act" | "chapter" | "pov" | "location";
export const BOARD_GROUP_BY: readonly BoardGroupBy[] = ["status", "act", "chapter", "pov", "location"]; // G1b order
export const BOARD_GROUP_LABEL: Readonly<Record<BoardGroupBy, string>>; // "Status", "Act", "Chapter", "POV", "Location"
export const STATUS_VOCAB: readonly string[]; // the single status list (idea … final); BoardContext.statuses is this list
/** One declaration per grouping (ADR-1): field, value, order, labels, and optional hooks
 *  keyOf / columnColor / newValue / fieldFor / labelParts (act only: head + shared beat, or null),
 *  and `needs?: "characters" | "locations"` (pov → characters, location → locations): the entity
 *  list the grouping reads from BoardContext.
 *  Nothing outside the table branches on a grouping name. */
export const GROUPINGS: Readonly<Record<BoardGroupBy, GroupingSpec>>;

export type ColumnValue =
  | { kind: "text"; text: string }            // status, chapter, non-numeric act
  | { kind: "number"; n: number }             // act
  | { kind: "link"; link: Link };             // pov, location (path "" = unresolved)

export interface BoardColumn {
  key: string;                 // stable: "status:draft", "act:2", "act:t:II", "chapter:1a", "pov:<name>", "none", "new"
  label: string;               // header text (`GROUPINGS[groupBy].label`); the full text, e.g. "Act 1 · The Failing Light"
  /** Set only for a numeric act whose scenes share one beat. Rendered as `.sf-kb-col-label` text `head`
   *  plus `<span class="sf-kb-col-beat"> · beat</span>` (mockups G3/G12). `label` stays the full text. */
  labelParts?: { head: string; beat: string };
  role: "value" | "none" | "new";
  value: ColumnValue | null;   // null for "none" and "new"
  scenes: SceneRow[];          // ordered by order (null last), then title; [] for "new"
  unresolved?: boolean;        // link value with path ""
  color?: string;              // status columns only (statusColumnColor), else undefined (P4)
}

export interface BoardContext {
  statuses: readonly string[];          // STATUS_VOCAB, single source (dedupe the two copies)
  characters: readonly Link[];          // resolveEntityScope("character"); [] unless the grouping needs it
  locations: readonly Link[];           // resolveEntityScope("location"); [] unless the grouping needs it
}

export function boardModel(rows: SceneRow[], groupBy: BoardGroupBy, ctx: BoardContext): BoardColumn[];
/** The value a drop on the "new" column writes for act (max numeric act + 1, else 1); null for others. */
export function newColumnValue(columns: BoardColumn[], groupBy: BoardGroupBy): ColumnValue | null;
/** The field a grouping writes; for act, a text value (e.g. "II") gets a text spec, else number. */
export function groupField(groupBy: BoardGroupBy, value?: ColumnValue): { key: string; field: FieldSpec };
/** ColumnValue → frontmatter value: text → string, number → number, link → "[[name]]". */
export function toFrontmatter(v: ColumnValue): string | number;

// placeInColumn.ts (ADR-8)
export interface Placement { order: number; renumber: { path: string; order: number }[] }
/** Order for `moved` inserted before `beforePath` (or at the end) in `column`. Renumbers the whole post-drop
 *  sequence (10, 20, …) when insertOrder finds no gap, when a null-order card precedes the slot, or when the
 *  result would not lie strictly between its neighbours (order 0 first card; fractional orders). Slot 0 of an
 *  all-null column gets 10 with no sibling writes. A same-column move that keeps its slot is a no-op only when
 *  the card has an order. */
export function placeInColumn(column: BoardColumn, movedPath: string, beforePath: string | null): Placement;

// workspaceScope.ts (ADR-6)
export function resolveEntityScope(app: App, tags: () => Readonly<EntityTags>,
  folderScope: FolderScope, kind: ScopedEntityKind): Link[]; // sorted by name
export type ScopedEntityKind = "character" | "location" | "plotline";

// workspaceModel.ts
export function cardPeople(scene: SceneRow, cap?: number, opts?: { omitPov?: boolean }): CardPeople;

// interactionHandler.ts (ADR-10, ADR-11) — all optional, existing strategies unaffected
export interface Draggable {
  computeDrop(...): CommitEntry[];
  computeKey(...): CommitEntry[];
  /** Text announced after a successful key move; absent → today's "Updated …" text. */
  describeKeyMove?(card: HTMLElement, key: string): string | null;
  /** Called on pointer move while armed, with the element under the pointer (null on leave). */
  onDragOver?(target: Element | null): void;
  /** Called once when an armed drag ends (drop or cancel). */
  onDragEnd?(): void;
}
// Hook contract (Phase 2 review):
//  - onDragEnd runs in a `finally` after the drop is handled: a throwing hook cannot lose the drop
//    or the click swallow.
//  - a throwing describeKeyMove falls back to the default text and keeps the move.
//  - destroy() during an armed drag does not call onDragEnd (the board DOM is rebuilt, so no outline survives).

// frontmatterWriter.ts (ADR-3)
// CommitEntry.value === undefined → `delete fm[key]`; captured as { before: slot, after: ABSENT }.
// validateField already accepts undefined. `null` keeps today's meaning (writes null).

// renderKanban.ts
export function renderKanban(host: HTMLElement, columns: BoardColumn[], groupBy: BoardGroupBy,
  deps: KanbanDeps, handler: InteractionHandler): void;
export interface KanbanDeps {
  app: App;
  /** REQUIRED (decided 2026-12-18): an absent hook could leave tied orders, which ADR-8 forbids. */
  renumber: (writes: RenumberWrite[], group: JournalGroup | null) => Promise<void>; // the sibling-order write path
  popoverHost?: HTMLElement;
  /** "New chapter": prompt, then write via the view (ADR-4). `existing` holds raw chapter values
   *  ("3", not "Chapter 3"). Absent → a New chapter drop or key move writes nothing. */
  promptNewChapter?: (scene: SceneRow, suggested: string, existing: readonly string[]) => void;
}

// ChapterNameModal.ts (ADR-4): writes nothing itself; onCreate gets the confirmed name.
new ChapterNameModal(app: App, sceneTitle: string, suggested: string, existing: readonly string[],
  onCreate: (name: string) => void)

// AnvilView options (main.ts wiring, like editor.getDock/onDockChange)
board?: {
  getGroupBy: (scopeKey: string) => BoardGroupBy;
  onGroupByChange: (scopeKey: string, groupBy: BoardGroupBy) => void;
};
```

#### Application Data Models

```pseudocode
ENTITY: SceneRow (MODIFIED)
  FIELDS:
    + chapter: string     // fm.chapter: string → trimmed; finite number → String(n); else ""
    + actText: string     // fm.act when it is a non-empty string (e.g. "II"); "" otherwise
    act: number | null    // unchanged (Timeline)
  BEHAVIORS: none (plain row)

ENTITY: BoardColumn (NEW) — see Internal API
ENTITY: PluginSettings (MODIFIED) — + boardGroupBy: Record<string, BoardGroupBy>
```

#### Integration Points

```yaml
- from: AnvilView._renderKanban
  to: boardModel + renderKanban
  data: rows, groupBy (per scope), BoardContext (statuses, plus the in-scope entity list the grouping needs)
- from: renderKanban (New chapter drop/key)
  to: KanbanDeps.promptNewChapter → AnvilView → ChapterNameModal → _writeCard in a fresh undo group
- from: AnvilView Board bar
  to: main.ts board.onGroupByChange → settings.boardGroupBy → saveSettings()
- External: none (Longform untouched, CON-5)
```

### Implementation Examples

#### Example: boardModel, traced on the test vault (Group by Act)

**Why this example:** it shows how values, order, labels and the "New" and "No" columns come out of
the table.

```
rows (test vault): S1 act 1 beat Failing Light, S2 act 1 (FL), S3 act 1 (FL),
                   S4 act 2 beat Gathering Dark, S5 act 2 (GD), S6 act 2 (GD)

GROUPINGS.act.valueOf(row) = row.act !== null ? {number, row.act}
                           : row.actText !== "" ? {text, row.actText} : null
buckets: number 1 → [S1,S2,S3]; number 2 → [S4,S5,S6]; none → []
order:   numbers ascending (1, 2), then texts natural ("II"), then "new", then "none"
labels:  GROUPINGS.act.label(number 1, scenes) = actLabel(1, scenes) = "Act 1 · The Failing Light"
result:  [ {key "act:1", role value, label "Act 1 · The Failing Light", scenes S1..S3 by order},
           {key "act:2", role value, label "Act 2 · The Gathering Dark", scenes S4..S6},
           {key "new",  role new,  label "New act", scenes []},
           {key "none", role none, label "No act",  scenes []} ]
newColumnValue(result, "act") = {number, 3}     // max numeric act 2 + 1
```

#### Example: Group by POV columns

```
ctx.characters = [Elke, Jonas, Lyra, Mara, Silvan, Tobias]   // resolveEntityScope("character")
valueOf(row) = row.pov ? {link, row.pov} : null              // pov list → first resolvable (mapper, spec 018)
column per character in ctx (empty allowed) ∪ one per pov value not in ctx (unresolved or out of scope),
keyed "pov:<Link.name>", sorted by name (localeCompare), then "none" ("No POV"). No "new".
A drop on "pov:Jonas Kell" writes pov: "[[Jonas Kell]]" (toFrontmatter(link) = `[[${link.name}]]`).
```

#### Example: what a drop writes

```
computeDrop(card S2, target in column C):
  if target is S2's own card or inside it: return []                          // drop onto itself
  if C.role === "new" and groupBy === "chapter": promptNewChapter(S2, suggested, existing); return []
     // suggested = max + 1 when every chapter is a whole number, "" otherwise, "1" when there are none
     // existing  = raw chapter values ("3"), not labels
  field  = groupField(groupBy)
  same   = C.key === key of S2's current column
  place  = placeInColumn(C, S2.path, pathOfCardUnderPointer)   // ADR-8
  if same and place.order === S2.order and place.renumber empty: return []   // no-op
  siblings → deps.renumber(place.renumber, ctx.group)                        // tracked in the group
  entries = []
  if not same:
     C.role === "none" → { key: field.key, value: undefined, field }        // removes the key (ADR-3)
     C.role === "new"  → { key, value: toFrontmatter(newColumnValue(...)) } // act only
     else              → { key, value: toFrontmatter(C.value) }
  entries.push({ key: "order", value: place.order, field: ORDER_FIELD })
  return entries      // one commitMany → one undo step together with the siblings (ADR-38)
```

#### Test Examples as Interface Documentation

```ts
it("removes pov when a card is dropped into No POV", async () => {
  // given a POV board with S2 in Mara's column
  // when computeDrop(S2, noPovColumnBody)
  // then entries = [{key:"pov", value:undefined}, {key:"order", value:10}]
  // and after commitMany the frontmatter has no "pov" key, and undo restores "[[Mara Stoneway]]"
});
it("draws today's status board for a scope never grouped", () => {
  // boardModel(rows, "status", ctx) keys = status:idea..status:final, then "none" (always)
});
```

## Runtime View

### Primary Flow

#### Primary Flow: the writer groups by POV and drags a scene to another character

1. The writer picks "POV" in the Board bar. `AnvilView` calls `board.onGroupByChange(scopeKey, "pov")`,
   which stores it, and re-renders. Nothing is written to a note.
2. `_renderKanban` builds `BoardContext` (statuses, plus `resolveEntityScope` only for the entity list
   `GroupingSpec.needs` names; the other list is `[]`),
   calls `boardModel(rows, "pov", ctx)`, then `renderKanban(..., "pov", ...)`.
3. Each column is drawn with `data-sf-col-key`. Cards are drawn with `omitPov` (K7a).
4. The writer drags S2. While armed, `onDragOver` outlines the column under the pointer
   (`sf-kb-col--over`, P7).
5. On drop, the handler calls `computeDrop`, which returns `[pov, order]` and starts the sibling
   renumber through `deps.renumber` in the gesture's group.
6. The handler flushes to `_writeCard` → `commitMany`: one `processFrontMatter`, and the journal
   records the step. `onAfter` re-renders.

```mermaid
sequenceDiagram
  actor W as Writer
  participant AV as AnvilView
  participant RK as renderKanban
  participant IH as InteractionHandler
  participant FW as commitMany
  W->>AV: Group by = POV
  AV->>AV: board.onGroupByChange(scope, "pov")
  AV->>RK: renderKanban(boardModel(rows,"pov",ctx))
  W->>IH: drag S2 → Jonas column
  IH->>RK: onDragOver(target) (outline)
  IH->>RK: computeDrop(S2, target)
  RK-->>IH: [pov "[[Jonas Kell]]", order 10]
  IH->>FW: onWrite(S2, entries, group)
  FW-->>IH: ok
  IH->>AV: onAfter → re-render
```

#### Secondary flow: "New chapter" (ADR-4)

1. The drop (or → into it) calls `promptNewChapter(scene, suggested, existing)` and returns `[]`. The
   handler writes nothing and the card snaps back.
2. `AnvilView` opens `ChapterNameModal`, prefilled with `suggested`: the max numeric chapter + 1 when
   every chapter is a whole number, else "".
3. On Create, it recomputes the target column from the current rows, not from the columns captured
   when the dialog opened. `placeInColumn` gives the order (an empty new chapter gets `order` = 10).
   It opens an undo group and first writes the card's `chapter` and `order` through
   `_writeCard(scene.file, [chapter, order], group)`. Only if that succeeds does it renumber the
   siblings through `renumberTracked`, in the same group. It closes the group and re-renders. Cancel
   or Esc does nothing. (Decided 2026-12-18.)
4. G5c: if the name matches an existing chapter, the button reads "Move to chapter N". The write is the
   same, and order is appended at the end of that column through `placeInColumn`. Confirming a chapter
   the scene already holds at the same slot writes nothing and adds no undo step.
   The button label reflects the chapters that existed when the dialog opened; if a scene joins
   that chapter while it is open, the button still reads "Create", but the write always uses the
   current column, so the scene is appended to the existing chapter.

### Error Handling

- **Write rejected** (`processFrontMatter` throws): the handler's existing `onError` →
  `_surfaceWriteError` path. The card returns to its column on re-render. Nothing new is needed.
- **Validation error** (for example a non-finite act): `commitMany` refuses before writing, through the
  same path.
- **Sibling renumber fails:** `renumberTracked` logs "[StoryForge] Kanban: renumbering the column
  failed." once. The group still tracks it.
- **"New chapter" card write fails:** `_writeCard` is awaited first, so a failure writes nothing, not
  even sibling orders. The error is surfaced.
- **Stored grouping invalid or unknown:** the normalizer drops it, and the scope falls back to Status.
- **The scene changed on disk between render and drop:** the write targets the current file, as today
  (ADR-23 merge), and the re-render shows the truth.
- **The modal's scene is deleted before Create:** `_writeCard` fails, and the error is surfaced. No
  partial write: siblings are renumbered only after the card write succeeds.

### Complex Logic (if applicable)

Column order per grouping:

| Grouping | Value columns | Then |
|---|---|---|
| status | `ctx.statuses` in order, empty ones included; unknown values go to none | none |
| act | numeric ascending; then text values (`actText`), natural order | new, none |
| chapter | natural order (`localeCompare` with `{numeric: true}`); values starting with a digit first, then the others by name | new, none |
| pov / location | `ctx` entities ∪ values found, by `Link.name` (`localeCompare`) | none |

Status row and all others: when no scene is in scope at all, only the empty-state message "No scenes in scope." is drawn, in place of the columns above.

Natural order: `["10","2","1a","1","Prologue"]` → `1, 1a, 2, 10, Prologue`.

Chapter header (P5): `/^\d/.test(v)` → `Chapter ${v}`, else `v`.

## Deployment View

### Single Application Deployment

Ships in `main.js` and `styles.css` with the next release. `data.json` gains `boardGroupBy`. Older
versions ignore the unknown key, and the normalizer tolerates its absence. No migration.

### Multi-Component Coordination (if applicable)

None. #3 (Longform) later redirects `placeInColumn`, `renumber` and the moved card's own `order`
CommitEntry (CON-5, ADR-8). The handover note is on #3.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
# Existing patterns used
- pattern: Strategy-per-renderer Draggable (spec 007 ADR-15)
- pattern: Atomic multi-key commit + undo capture (spec 007 ADR-14, spec 009)
- pattern: Persisted operational setting with get/onChange wiring (editorDock, spec 008 ADR-33)
- pattern: Toolbar sub-bar shown per layout (Timeline tlBar, _syncToggle)

# New patterns
- pattern: Grouping table (GROUPINGS) — one declaration per grouping; renderer and strategy grouping-agnostic
- pattern: Key removal through commitMany (value undefined)
```

### User Interface & UX (if applicable)

- **Board bar** (G1, P1/P2): `div.sf-ws-kbbar` with `span.sf-ws-kbbar-label` "Group by" (its
  `id` is unique per view, `sf-ws-kbbar-label-N` from a module counter, so several Anvils never share
  one; the select's `aria-labelledby` references it) and `select.dropdown.sf-ws-kbkey-select`. It sits after the tab strip,
  as a sibling of `sf-ws-tlbar`, and is hidden unless `layout === "kanban"`
  (`sf-ws-kbbar--hidden`).
- **Columns:**
  - the "No …" column is always dashed and transparent, and its cards are not faded (G2; the old
    `opacity: 0.75` is gone).
  - value columns use today's look. Status keeps its dot; the others have none (P4).
  - a "none" column gets `sf-kb-col--neutral`, is always shown, and has the hint
    "Drop here to clear the <field>" when empty.
  - the "new" column is `sf-kb-col--new`: 120 px, dashed, "+ New act" / "+ New chapter", with the
    hint "Drop a scene here" (sentence case, required by the obsidianmd lint rule; the mockup's
    lowercase is a mockup artefact). While an armed drag hovers "+ New act", the hint reads the
    would-be act label ("Act 3", mockup G9a). It reverts on leave, drop and cancel.
  - cards in "No status" carry `data-sf-card-status=""`, and their aria status reads "no status".
  - an unresolved link column gets `sf-kb-col-label--unresolved` and the title
    "No note with this name yet". The label is faint italic (the mockup wins over the plan's "muted").
  - the new target's hover tint is `hsla(var(--interactive-accent-hsl), 0.1)`, so the light theme
    follows; check it in the light theme in the live run.
  - the new target's hint is upright (G3); the "No …" column's hint is italic.
- **Drag outline** (P7): `sf-kb-col--over` on the column (or the new target) under the pointer while
  armed. It is cleared in `onDragEnd`.
  - The class is set on the whole column. The Phase 3 styles outline only the column's card area
    (`.sf-kb-col--over .sf-kb-col-body`) to match G8a (user decision 2026-12-18). The "new" target is
    outlined whole.
- **Keyboard** (G10): ←/→ walk all columns in model order, including "new" and "none".
  - → onto "New chapter" opens the prompt.
  - → onto "New act" writes act max+1.
  - A key move appends the card at the end of the target column.
  - `describeKeyMove` returns `Moved <title> to <column label>, position <i> of <n>`, so "position n of n".
  - Into "New act" it announces the new act's label ("Moved X to Act 3, position 1 of 1"), not "New act".
  - On a removal it announces without a position ("Moved X to No POV").
  - Onto "New chapter" it announces nothing: the dialog opening and taking focus is the feedback
    (user decision 2026-12-18).
- **Card** (K7, F5): under pov, `cardPeople(scene, 3, { omitPov: true })` and no POV pill. Under
  location, no 📍 line. `cardAnnouncement` is unchanged.
- **Phone** (G11): the bar wraps under the tabs through the header's flex-wrap. Font sizes come from
  the existing `body.is-mobile` rules.

#### UI Visualization Guide

`mockups.html` G1–G12 is the contract (CON-3).

### System-Wide Patterns

- **Security:** no new input reaches the vault except the chapter name. It is written as a YAML
  string through `processFrontMatter`, which escapes it.
- **Error handling:** reuses the handler's `onError` path.
- **Performance:**
  - `boardModel` is O(rows + entities).
  - `resolveEntityScope` scans markdown files once per render, as Plotgrid's plotline scope does,
    and only under POV or Location, for the one list `GroupingSpec.needs` names. Other groupings
    resolve nothing.
- **Logging:** `console.warn` only, prefixed `[StoryForge]`.

### Multi-Component Patterns (if applicable)

None beyond the integration points above.

## Architecture Decisions

All confirmed by the user on 2026-12-17.

- [x] **ADR-1 One generic Board model driven by a grouping table.** `GROUPINGS: Record<BoardGroupBy,
  GroupingSpec>` and `boardModel(rows, groupBy, ctx)` replace `kanbanModel`. Status is one row of the
  table.
  - Rationale: G3; one place for each grouping's rules; Status keeps exact parity.
  - Trade-off: a refactor of the status path, guarded by the existing kanban tests, which are
    re-pointed at `boardModel(…, "status", …)`.
  - User confirmed: Yes.
- [x] **ADR-2 Columns carry a stable key; the strategy resolves the target from the model.** Columns
  get `data-sf-col-key`, and cards get `data-sf-card-col`. `data-sf-status` stays on status columns
  only.
  - Rationale: the label is not the value (pov names, "Act 1 · …").
  - Trade-off: tests and live helpers that select on `data-sf-status` keep working under Status only.
  - User confirmed: Yes.
- [x] **ADR-3 "No …" removes the key through `commitMany`.** `value: undefined` → `delete fm[key]`,
  captured with an absent `after` slot, so undo restores it.
  - Rationale: the PRD forbids empty values, and the journal already supports absent slots.
  - Trade-off: a writer contract change. `null` keeps writing `null`.
  - User confirmed: Yes.
- [x] **ADR-4 "New chapter" runs past the interaction handler.** `computeDrop` / `computeKey` return
  `[]` and call `promptNewChapter`. `AnvilView` opens `ChapterNameModal` and writes only on confirm,
  in its own undo group. "New act" writes max+1 inside the normal drop.
  - Rationale: the handler stays synchronous for every view.
  - Trade-off: the prompt's write is a second path into `_writeCard`, with its own group.
  - User confirmed: Yes.
- [x] **ADR-5 The grouping is remembered per scope in `PluginSettings.boardGroupBy`**, keyed by
  `_scopeKey`. Status is not stored.
  - Rationale: the existing settings mechanism, synced with Obsidian Sync.
  - Trade-off: entries for renamed books or plotlines stay behind as a few bytes.
  - User confirmed: Yes.
- [x] **ADR-6 `resolveEntityScope(kind)` supplies the entity columns.** It generalises
  `resolvePlotlineScope` (folder scope + entity tags), which now delegates to it. Values outside the
  list still get columns.
  - Rationale: one in-scope rule across Plotgrid and Board.
  - Trade-off: characters are vault-wide in the folder scope, not book-bound; a character from another
    book shows as an empty column.
  - User confirmed: Yes.
- [x] **ADR-7 `SceneRow` gains `chapter` and `actText`.** `act: number | null` stays for the Timeline.
  - Rationale: a non-numeric act gets its own column (PRD edge case).
  - Trade-off: two string fields on every row.
  - User confirmed: Yes.
- [x] **ADR-8 One order decision, two write paths.** `placeInColumn` decides every order the Board
  writes. `KanbanDeps.renumber` writes the sibling orders. The moved card's own `order` is a
  `CommitEntry` the strategy returns, which the InteractionHandler flushes through AnvilView's
  `_writeCard` (`commitMany`).
  - Rationale: CON-5, so #3 redirects the value (`placeInColumn`) and both write paths to
    `longform.scenes`. The earlier "two seams" wording missed the moved card's own entry.
  - `renumber` is required (2026-12-18): an absent hook could leave tied orders.
  - Sibling writes go through one function, `renumberTracked(renumber, writes, group)`, exported from
    `renderKanban.ts`. The drag strategy and `AnvilView._writeNewChapter` both call it. It joins the
    writes to the undo group and logs "[StoryForge] Kanban: renumbering the column failed." once.
    `AnvilView._renumber` is the concrete writer passed in as `renumber`.
  - Trade-off: the drag strategy, the key path and the chapter prompt all call `placeInColumn`, with no
    local order maths.
  - Detail (Phase 1 review): a placement renumbers when a null-order card precedes the slot or when the
    computed order would tie a neighbour (order 0 first card, fractional orders), so no write ever produces
    duplicate orders.
  - User confirmed: Yes.
- [x] **ADR-9 K7 through the renderer.** `renderCard` takes `groupBy`, and
  `cardPeople(scene, cap, { omitPov })` frees the POV's slot. `cardAnnouncement` is untouched.
  - Rationale: F5 and the PRD decision that the announcement keeps the field.
  - Trade-off: none.
  - User confirmed: Yes.
- [x] **ADR-10 Readable key-move announcement through an optional `Draggable.describeKeyMove`.** The
  handler uses it when it is present, and falls back to today's text otherwise.
  - Rationale: P6; the handler stays view-agnostic.
  - Trade-off: the text is computed before the write and is announced only on success.
  - User confirmed: Yes.
- [x] **ADR-11 Column outline through optional `onDragOver` / `onDragEnd` hooks.** The Board strategy
  toggles `sf-kb-col--over`.
  - Rationale: P7; the handler does not learn about columns.
  - Trade-off: a pointermove call per frame while armed, which is cheap (one `closest`).
  - User confirmed: Yes.
- [x] **ADR-12 Board bar built like the Timeline bar.** `sf-ws-kbbar` is built in `onOpen`, synced in
  `_syncToggle`, and its change persists and re-renders.
  - Rationale: P1, and one pattern per tab bar.
  - Trade-off: none.
  - User confirmed: Yes.

## Quality Requirements

- **Correctness:**
  - each grouping places every in-scope scene in exactly one column (property test over random rows);
  - a drop writes only the grouped field and `order` (asserted on captured entries).
- **Parity:** the status board's existing tests stay green after being re-pointed at `boardModel`, and
  the spec 018 card tests stay green.
- **Undo:**
  - one ↶ restores field, order and sibling orders for every grouping, including removal;
  - the chapter prompt is one step.
- **Accessibility:**
  - the select has an accessible name ("Group by");
  - key moves announce in plain language (P6);
  - the card stays one Tab stop.
- **Performance:** a render with 200 scenes and 50 entities stays within the current Board's render
  budget. This is not gated, because perf tests are noise here.
- **Mutation check:** every new test is shown to fail against the mutation it guards (memory: mutation
  check every new test).

## Acceptance Criteria

| PRD | System criterion |
|---|---|
| F1 control | WHEN the layout is kanban, THE SYSTEM SHALL show `sf-ws-kbbar` with "Group by" and five options in G1b order; otherwise it is hidden |
| F1 default | WHEN `settings.boardGroupBy[scopeKey]` is absent or invalid, THE SYSTEM SHALL render `boardModel(…, "status", …)` |
| F1 choose | WHEN the select changes, THE SYSTEM SHALL store the value per scope (deleting it for status), re-render, and call no frontmatter writer |
| F1 remembered | WHEN the scope or the plugin reloads, THE SYSTEM SHALL restore each scope's stored grouping |
| F2 exactly once | THE SYSTEM SHALL place every row in exactly one column for every BoardGroupBy |
| F2 status | WHEN grouped by status, THE SYSTEM SHALL emit the six statuses in order, then "none" even when empty |
| F2 act | WHEN grouped by act, THE SYSTEM SHALL emit numeric acts ascending with `actLabel`, then text acts, then "new", then "none" |
| F2 chapter | WHEN grouped by chapter, THE SYSTEM SHALL emit chapters in natural order with the P5 label, then "new", then "none" |
| F2 pov/location | WHEN grouped by pov or location, THE SYSTEM SHALL emit one column per `resolveEntityScope` entity plus per other value, by name, then "none"; unresolved columns are marked |
| F2 count | THE SYSTEM SHALL show each column's card count |
| F3 drop | WHEN a card is dropped into another value column, THE SYSTEM SHALL write `[field = toFrontmatter(value), order]` in one commit |
| F3 none | WHEN dropped into "none", THE SYSTEM SHALL delete the field's key |
| F3 same column | WHEN dropped in its own column, THE SYSTEM SHALL write only `order` (or nothing if unmoved) |
| F3 undo | WHEN the writer undoes a move, THE SYSTEM SHALL restore field, order and sibling orders in one step |
| F3 click | WHEN a card or header is clicked without a drag, THE SYSTEM SHALL write nothing |
| F3 keys | WHEN ←/→ is pressed on a focused card, THE SYSTEM SHALL move it to the neighbouring model column, write as a drop, and announce `describeKeyMove` |
| F4 new act | WHEN a card lands on "New act", THE SYSTEM SHALL write `act = newColumnValue` (max+1, else 1) |
| F4 new chapter | WHEN a card lands on "New chapter", THE SYSTEM SHALL open the prompt and write `chapter` only on confirm; cancel writes nothing |
| F4 none | THE SYSTEM SHALL draw no "new" column for status, pov or location |
| F5 pov | WHEN grouped by pov, THE SYSTEM SHALL omit the POV pill and give its slot to other characters |
| F5 location | WHEN grouped by location, THE SYSTEM SHALL omit the location line |
| F5 others | WHEN grouped otherwise, THE SYSTEM SHALL draw the spec 018 card |
| F5 announce | THE SYSTEM SHALL keep POV and location in `cardAnnouncement` for every grouping |

## Risks and Technical Debt

### Known Technical Issues

- Resolved: `STATUS_VOCAB` was duplicated in `AnvilView.ts` and `renderKanban.ts`. It is now defined
  only in `boardGrouping.ts`, and `kanbanModel` is removed.
- The swimlane key is still held in memory only (out of scope, PRD Won't). `boardGroupBy` is the
  pattern to reuse later.
- Today a "No status" drop writes `status: ""`. This spec fixes it through ADR-3, which is a behaviour
  change on the status board (CON-4).

### Technical Debt

- `resolveEntityScope` scans all markdown files per render, as Plotgrid already does. If boards get
  large, it should be cached on the view.
- The Board's order is still a per-column `order`. Once Longform is in (#3), a reorder in a non-status
  grouping has to map onto the draft list (handover note on #3).

### Implementation Gotchas

- **Removal through `processFrontMatter`:** assigning `undefined` does not remove a YAML key. It must
  be `delete fm[key]`, and the capture has to read the slot after the delete.
- **Link format:** `toFrontmatter(link)` writes `[[name]]` using `Link.name` (the basename, or the
  raw text when unresolved). Never use `label`: the alias is presentation only (spec 018 ADR-1).
- **Key strings:** column keys for links use `Link.name`, so two unresolved links that differ only in
  case are two columns, and two notes with the same basename (or an unresolved value whose text equals an
  in-scope entity's name) share one column. This is accepted (ADR-2).
- **Fractional `order`:** frontmatter `order` may be fractional (1.5); `placeInColumn` renumbers instead of
  writing a tie (ADR-8).
- **String acts:** a whole-number string act (`act: "2"`) joins the numeric column act 2 on the Board; other
  strings ("II", "2.5") are text columns. The mapper and the Timeline are unchanged (`act` stays null there).
- **Status vocabulary:** the status `FieldSpec.values` and the status columns both come from `STATUS_VOCAB`
  (`BoardContext.statuses` is that list); a different `ctx.statuses` is not supported.
- **Live helpers:** `test/live/kanban.ts` selects on `data-sf-status`; keep that attribute on status
  columns (ADR-2). `expectedCard` needs a `groupBy` parameter for K7.
- **Mock:** `test/__mocks__/obsidian.ts` `processFrontMatter` must honour `delete`. Check it before
  writing the ADR-3 test.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Grouping | The scene field the Board's columns stand for | status, act, chapter, pov, location |
| Scope | The book or plotline the Anvil follows, or "none" for the whole vault | key for the remembered grouping |
| "No …" column | The column for scenes without the field; a drop there removes it | always shown |
| "New …" target | A drop column for a value no scene has yet (act, chapter) | F4 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| `BoardColumn` | Model column: key, label, role, value, scenes | `boardGrouping.ts` |
| `GROUPINGS` | Table of grouping specs | ADR-1 |
| `placeInColumn` | The single order decision | ADR-8, Longform seam |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `describeKeyMove` | Optional Draggable hook for the announcement text | ADR-10 |
| `onDragOver` / `onDragEnd` | Optional Draggable hooks for drag feedback | ADR-11 |

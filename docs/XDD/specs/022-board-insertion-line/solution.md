---
title: "Board insertion line while dragging"
status: complete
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
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files — no database; examples use the real frontmatter keys (`order`, the grouped field) and the real DOM classes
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

CON-1 **Platform.** Obsidian plugin, TypeScript, `minAppVersion` 1.13.0, browserslist `chrome 114`
(`package.json`). DOM through Obsidian's helpers (`createDiv`, `setCssProps`); no inline
`style.left/top` (#49), no runtime `<style>` injection; all CSS in `styles.css`, theme variables
only; stylelint runs `stylelint-no-unsupported-browser-features` only (no `!important` by
convention). Cross-window safety: `activeWindow` / `activeDocument`, never `window`/`document`
(the existing `window.setTimeout` in the handler is left as is).

CON-2 **Story data invariant.** The line writes nothing and stores nothing. What a drop writes
(grouped field + `order`, sibling renumbering, one undo group) is unchanged (spec 019 ADR-8, spec 009
ADR-38). `placeInColumn` stays the Board's single order decision and the Longform redirect seam
(spec 019 CON-5, ADR-0004); no new place computes an order.

CON-3 **Clicks must not mutate.** Nothing appears before the 5 px drag threshold; a cancelled drag
(Esc, pointercancel) writes nothing, and its trailing click is swallowed like a finished drag's.

CON-4 **Mockups are the gate.** `mockups.html` was signed off on 2027-01-02 with P1–P7; this design
builds that look. Any divergence is raised before coding.

CON-5 **Spec 021 consistency.** Hidden columns are never drawn and never targets; a collapsed strip
accepts a drop at the end and gets no line; refused columns refuse (render-time `data-sf-col-unknown`
plus the model check `refusedTarget`).

CON-6 **Tests.** vitest + jsdom: `getBoundingClientRect` is all zeros and `elementFromPoint` is
stubbed, so geometry is behind a pure function plus a rect-stub helper. TDD (RED first), a mutation
check for every new test, recorded in the commit body. Perf tests are never run unannounced.

## Implementation Context

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/022-board-insertion-line/requirements.md
  relevance: CRITICAL
  why: "F1–F6, Rules 1–8, 38 ACs this design must satisfy"

- doc: docs/XDD/specs/022-board-insertion-line/mockups.html
  relevance: CRITICAL
  why: "Signed-off states D1a–D7a and the .ins line CSS (style C, phone variant, forced colours, zoom)"

- doc: docs/XDD/specs/022-board-insertion-line/research.md
  relevance: HIGH
  why: "Today's drag lifecycle, drop table and order rules with file:line"

- doc: docs/XDD/specs/019-kanban-group-by/solution.md
  relevance: HIGH
  why: "ADR-8 placeInColumn as the one order decision; CON-5 Longform seam; ADR-11 one onDragOver per move"

- doc: docs/XDD/specs/021-visible-columns-lanes/solution.md
  relevance: HIGH
  why: "ADR-6 strips, hidden and refused targets, describeDrop; strategy frozen at arm"

- doc: docs/XDD/specs/007-interactive-views/solution.md
  relevance: MEDIUM
  why: "ADR-15 pointer events + elementFromPoint, ADR-17 sparse integer order, ADR-22/23/24 redraw, debounce, rollback"

- doc: docs/anvil.md
  relevance: MEDIUM
  why: "User docs 'Moving cards' section to update (drop rule change, line)"

- doc: docs/views-and-integration.md
  relevance: LOW
  why: "'The Board's order seam' stays true; no edit expected"
```

#### Code Context
```yaml
- file: src/workspace/interactionHandler.ts
  relevance: CRITICAL
  why: "Draggable interface (57-102), pointer lifecycle (357-462), placeGhost (672-676); gains the point, the line y, Esc cancel, the drag body class"

- file: src/workspace/renderKanban.ts
  relevance: CRITICAL
  why: "makeBoardDraggable (206-389): outline, dropColumn, moveTo, computeDrop, onDragOver; renderColumn (523-544) builds .sf-kb-col-body"

- file: src/workspace/placeInColumn.ts
  relevance: HIGH
  why: "placeInColumn + slotIndex; gains isSamePlace"

- file: src/workspace/timelineZoom.ts
  relevance: MEDIUM
  why: "Sets --sf-zoom on .sf-zoom-scaled (122); range 0.25–3.0 (26-28)"

- file: src/anvil/AnvilView.ts
  relevance: MEDIUM
  why: "InteractionHandler wiring (793-799), Board rendered in the zoom wrapper (1369-1383), full redraw after a write"

- file: styles.css
  relevance: HIGH
  why: ".sf-kb-col-body (3372), --over outline (3435), card :hover (3684), touch blocks (3493-3625), .sf-drag-ghost (4216), .sf-zoom-scaled (4617)"

- file: test/helpers/pointerGestures.ts
  relevance: HIGH
  why: "installPointer(): the shared gesture helper that gains rects, moveTo and points"

- file: test/live/kanban.ts
  relevance: MEDIUM
  why: "startDrag/dropPointProbe/outlinedColumns; gains slotPointProbe and lineProbe"
```

#### External APIs (if applicable)
```yaml
- service: Obsidian API (obsidian.d.ts)
  doc: node_modules/obsidian/obsidian.d.ts
  relevance: LOW
  why: "createDiv, setCssProps, Component.registerDomEvent; nothing new is used"
```

### Implementation Boundaries

- **Must Preserve**: what a drop writes and its undo grouping; `placeInColumn`'s order maths;
  keyboard moves (←/→ append, "position n of n"); `describeDrop` and all announcements; strip,
  "+ New act", "+ New chapter", "No …", refused and hidden behaviour; the debounced write path.
- **Can Modify**: the `Draggable` interface (the Board is its only implementer); `onDragOver` /
  `computeDrop` / `placeGhost`; `makeBoardDraggable` internals; tests that encode the old drop rule
  (on purpose, PRD Success Metrics); `test/helpers/pointerGestures.ts`; live helpers.
- **Must Not Touch**: `insertOrder` / `RENUMBER` (`workspaceModel.ts`), the journal and undo, the
  writer (`commitMany`), Timeline/Plotgrid/Plotlines/Navigator code, the Longform seam.

### External Interfaces

#### System Context Diagram

```mermaid
graph TB
    Writer[Writer: pointer / touch] --> Handler[InteractionHandler]
    Handler --> Strategy[Board Draggable]
    Strategy --> Slot[boardSlot resolver]
    Strategy --> Place[placeInColumn]
    Strategy --> Line[Insertion line element]
    Handler --> Ghost[Drag ghost]
    Handler --> Writer2[AnvilView write path: commitMany + journal]
    Writer2 --> Vault[(Scene note frontmatter)]
```

#### Interface Specifications

```yaml
inbound:
  - name: "Pointer events"
    type: DOM PointerEvent (pointerdown on host; pointermove/up/cancel on activeWindow)
    data_flow: "clientX/clientY, pointerType, button"
  - name: "Keydown (Esc)"
    type: DOM KeyboardEvent on activeWindow, only while a drag is armed
    data_flow: "cancel the drag"

outbound:
  - name: "Frontmatter write"
    type: processFrontMatter via AnvilView._writeCard → commitMany (unchanged)
    data_flow: "grouped field + order on the moved scene; order on renumbered siblings"
    criticality: HIGH

data:
  - name: "Scene note frontmatter"
    type: Obsidian vault (Markdown + YAML)
    data_flow: "unchanged keys and values; the line adds no data"
```

### Cross-Component Boundaries (if applicable)

- **API Contracts**: `Draggable` is internal; only the Board implements it. `Placement` and
  `placeInColumn(column, movedPath, beforePath)` keep their signatures (the Longform seam).
- **Team Ownership**: single maintainer.
- **Shared Resources**: `activeDocument.body` carries the ghost and, new, the drag body class.
- **Breaking Change Policy**: none external; the drop rule change is user-visible and recorded in the
  Decisions Log and `docs/anvil.md`.

### Project Commands

```bash
Install: npm install
Dev:     npm run dev            # esbuild watch, redeploys into test/StoryForge/
Test:    npm test               # vitest run (jsdom)
Live:    npm run test:live      # real Obsidian; the user runs it
Lint:    npm run lint           # eslint . && stylelint styles.css
Types:   npm run typecheck && npm run typecheck:test && npm run typecheck:mock
Build:   npm run build
```

## Solution Strategy

- **Architecture Pattern:** the existing strategy pattern of the interaction layer. The handler stays
  view-agnostic (pointer lifecycle, ghost, commit). The Board strategy owns the domain meaning of a
  position. New: one pure geometry resolver (`boardSlot.ts`) that both the preview (`onDragOver`)
  and the commit (`computeDrop`) call with the same pointer point, so the line and the drop cannot
  disagree (F2-5, Rule 6).
- **Integration Approach:** the handler passes the pointer point to both calls; `onDragOver` returns
  the line's screen y (or null), which the handler uses to place the ghost on the other side. The
  resolver turns a point into a `beforePath`; `placeInColumn` turns that into orders exactly as
  today. The line is one in-flow, zero-height element inside the hovered column body, so it scales
  with the zoom, never moves a card and vanishes with a redraw.
- **Justification:** the smallest change that makes the position visible without changing what is
  written. No new order logic, no new write site, no layout shift under the pointer (hit-testing
  stays stable), no coordinate conversion under the zoom transform.
- **Key Decisions:** ADR-1 to ADR-12 below; all confirmed by the user on 2027-01-02.

## Building Block View

### Components

```mermaid
graph LR
    PE[Pointer / key events] --> IH[InteractionHandler]
    IH -->|onDragOver target, point → lineY| BD[Board Draggable<br/>makeBoardDraggable]
    IH -->|computeDrop card, target, ctx, point| BD
    IH --> GP[placeGhost<br/>pure geometry]
    BD --> TG[dropTarget gate<br/>column, refusals]
    BD --> MS[measureSlot<br/>DOM adapter]
    MS --> RS[resolveSlot / beforePathOf<br/>pure]
    BD --> SP[isSamePlace]
    BD --> PC[placeInColumn]
    BD --> IL[InsertionLine<br/>one .sf-kb-ins element]
    SP --- PC
```

Responsibilities (each owns one thing):

| Component | File | Owns |
|---|---|---|
| InteractionHandler | `src/workspace/interactionHandler.ts` | Pointer lifecycle, threshold, Esc cancel, ghost element, the drag body class, passing the point, commit path |
| placeGhost | `src/workspace/interactionHandler.ts` (exported pure function) | Ghost position from point, line y, ghost height, touch flag (F1-10, F6-3) |
| Board Draggable | `src/workspace/renderKanban.ts` `makeBoardDraggable` | Domain meaning: which column, refusals, own place, entries to write, outline, driving the line |
| dropTarget gate | `renderKanban.ts` (extracted from `dropColumn`) | "Is this element a column this card may drop into, and which model column?" — shared by `onDragOver` and `computeDrop` |
| measureSlot | `src/workspace/boardSlot.ts` | Read the hovered body's cards (DOM order, dragged card excluded) and their middles; the only DOM reader of geometry |
| resolveSlot / beforePathOf | `src/workspace/boardSlot.ts` | Pure: pointer y + middles → slot index → `beforePath` (Rules 1–3, 7, P5) |
| isSamePlace | `src/workspace/placeInColumn.ts` | Pure: is `beforePath` the moved card's current slot (Rule 4, Rule 8) |
| placeInColumn | `src/workspace/placeInColumn.ts` (unchanged) | The order decision (spec 019 ADR-8) |
| InsertionLine | `src/workspace/boardSlot.ts` | Create/move/remove the single line element; report its screen y |
| Line CSS | `styles.css` | Look, phone variant, zoom-constant size, forced colours, no transition, card hover off while dragging |

### Directory Map

**Component**: board drag
```
.
├── src/
│   └── workspace/
│       ├── boardSlot.ts            # NEW: resolveSlot, beforePathOf, measureSlot, createInsertionLine
│       ├── placeInColumn.ts        # MODIFY: export isSamePlace (shares slotIndex)
│       ├── renderKanban.ts         # MODIFY: makeBoardDraggable uses point, gate, isSamePlace, line
│       └── interactionHandler.ts   # MODIFY: DragPoint, onDragOver → lineY, computeDrop point,
│                                   #         placeGhost(…), Esc cancel, body drag class, pointerType
├── styles.css                      # MODIFY: .sf-kb-ins (+ --top/--end), phone, forced-colors,
│                                   #         body.sf-drag-active card hover reset, ghost untouched
├── docs/anvil.md                   # MODIFY: "Moving cards": the line, halves, header = top, Esc
└── test/
    ├── helpers/pointerGestures.ts  # MODIFY: layoutColumn/layoutBoard rect stubs, moveTo, points
    ├── workspace/boardSlot.test.ts # NEW: resolver + measureSlot + line element
    ├── workspace/placeGhost.test.ts# NEW: ghost geometry
    ├── workspace/…                 # MODIFY: makeBoardDraggable*, interactionHandler.{hooks,pointer,keyboard}
    ├── integration/…               # MODIFY: boardGroupBy, viewLayouts drop matrix; migrated to installPointer
    ├── anvil/AnvilView.undo.test.ts, undo/endToEnd.test.ts, anvilKanbanDrag.test.ts  # MODIFY: points; migrate
    ├── styles/boardInsertionStyles.test.ts  # NEW: CSS rules (sizes, accent, forced-colors, no transition)
    └── live/kanban.ts (+ live-unit)         # MODIFY: slotPointProbe, lineProbe, startDrag at a slot
```

### Interface Specifications

#### Interface Documentation References

```yaml
interfaces:
  - name: "Draggable (interaction strategy)"
    doc: src/workspace/interactionHandler.ts (JSDoc on the interface)
    relevance: CRITICAL
    why: "Changed signatures; the doc comments are the contract"
  - name: "placeInColumn / Placement"
    doc: src/workspace/placeInColumn.ts, spec 019 ADR-8
    relevance: HIGH
    why: "Unchanged; isSamePlace added beside it"
```

#### Data Storage Changes

None. No frontmatter key, value or undo entry changes; nothing is stored in `data.json`.

#### Internal API Changes

```typescript
// interactionHandler.ts
export interface DragPoint { readonly x: number; readonly y: number }

export interface Draggable {
	/** point: the pointerup position (absent from callers without one → today's element rule). */
	computeDrop(card: HTMLElement, dropTarget: Element | null, ctx: GestureContext, point?: DragPoint): CommitEntry[];
	computeKey(card: HTMLElement, key: string, ctx: GestureContext): CommitEntry[];          // unchanged
	describeKeyMove?(card: HTMLElement, key: string): string | null;                        // unchanged
	describeDrop?(card: HTMLElement, dropTarget: Element | null): string | null;            // unchanged
	/** Called on every armed move; returns the line's screen y, or null when no line is shown. */
	onDragOver?(target: Element | null, point: DragPoint): number | null;
	onDragEnd?(): void;                                                                      // unchanged
}

/** Pure; the handler calls it on arm and on every armed move. */
export function placeGhost(p: GhostInput): { x: number; y: number };
export interface GhostInput {
	point: DragPoint;
	lineY: number | null;
	ghostHeight: number;   // offsetHeight, measured once right after the ghost is appended
	touch: boolean;        // pointerType === "touch", read at pointerdown
	viewportHeight: number;
}

// boardSlot.ts
export interface CardMid { readonly path: string; readonly mid: number }
export function resolveSlot(pointerY: number, mids: readonly number[]): number;      // 0..mids.length
export function beforePathOf(slot: number, paths: readonly string[]): string | null;
/** The hovered body's cards in DOM order, the dragged card left out; middles in screen px. */
export function measureSlot(bodyEl: Element, draggedPath: string, pointerY: number):
	{ slot: number; beforePath: string | null; beforeEl: Element | null; cards: CardMid[] };
export interface InsertionLine {
	/** Put the line in bodyEl before beforeEl (null → at the end); returns its screen y. */
	show(bodyEl: Element, beforeEl: Element | null): number;
	hide(): void;
}
export function createInsertionLine(doc: Document): InsertionLine;

// placeInColumn.ts
/** True when inserting `movedPath` before `beforePath` leaves it in its current slot. */
export function isSamePlace(column: BoardColumn, movedPath: string, beforePath: string | null): boolean;
```

#### Application Data Models

```pseudocode
ENTITY: DragState (MODIFIED, interactionHandler.ts, per in-flight drag)
  FIELDS:
    card, file, strategy, originX, originY, armed   (existing)
    + touch: boolean          (pointerType === "touch" at pointerdown)
    + ghostHeight: number     (measured once at arm)

ENTITY: Board strategy closure state (MODIFIED, makeBoardDraggable)
  FIELDS:
    outlined: Element | null                          (existing)
    + line: InsertionLine                             (one per strategy, created lazily)
    + shown: { bodyEl: Element; beforeEl: Element | null } | null   (last placement, for "changed?")

ENTITY: Slot (NEW, value only)
  slot: index in "others" space (the column without the dragged card), 0..others.length
  beforePath: path of others[slot] or null (end)
```

#### Integration Points

```yaml
- from: InteractionHandler
  to: Board Draggable
    - protocol: in-process calls
    - data_flow: "onDragOver(target, point) → lineY | null on each armed move; computeDrop(card, target, ctx, point) on pointerup; onDragEnd() after drop, pointercancel and Esc"
- from: Board Draggable
  to: placeInColumn / isSamePlace
    - data_flow: "(model column, movedPath, beforePath) → Placement / boolean"
- from: Board Draggable
  to: AnvilView write path
    - data_flow: "CommitEntry[] through the handler's debounced _apply (unchanged)"
```

### Implementation Examples

#### Example: the resolver

**Why this example**: it is the one rule behind the line and the drop (F2-5).

```typescript
// boardSlot.ts — guidance, not prescriptive
export function resolveSlot(pointerY: number, mids: readonly number[]): number {
	let slot = 0;
	for (const mid of mids) if (pointerY >= mid) slot++; // exactly on a middle counts as "after"
	return slot;
}

export function measureSlot(bodyEl: Element, draggedPath: string, pointerY: number) {
	const cards = [...bodyEl.querySelectorAll(":scope > .sf-kb-card")]
		.filter((el) => el.getAttribute("data-sf-card-path") !== draggedPath);
	const mids = cards.map((el) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
	const slot = resolveSlot(pointerY, mids);
	const beforeEl = cards[slot] ?? null;
	return { slot, beforeEl, beforePath: beforeEl?.getAttribute("data-sf-card-path") ?? null,
		cards: cards.map((el, i) => ({ path: el.getAttribute("data-sf-card-path") ?? "", mid: mids[i] })) };
}
```

The selector `:scope > .sf-kb-card` never sees the line (not a card), the hint (not a card) or the
ghost (a clone in `body`). jsdom's zero rects give every middle 0, so any pointer y ≥ 0 resolves to
the end; a test pins that degenerate case on purpose, because unstubbed legacy tests rely on it.

#### Example: the strategy's two calls share one path

```typescript
// makeBoardDraggable — guidance
function slotAt(target: Element | null, point: DragPoint) {
	const gate = dropTarget(card, target);                 // column + refusals (was dropColumn)
	if (!gate) return null;                                // outside, refused, own card guard
	const body = gate.colEl.querySelector(":scope > .sf-kb-col-body");
	if (!body) return { ...gate, positional: false as const };   // strip, "+ New …": append as today
	const m = measureSlot(body, path, point.y);
	const same = gate.target === own && isSamePlace(own, path, m.beforePath);
	return { ...gate, positional: true as const, body, m, same };
}

onDragOver(target, point) {
	outline(target?.closest("[data-sf-col-key]") ?? null);        // unchanged outline rule
	const s = target ? slotAt(target, point) : null;
	if (!s || !s.positional || s.same) { line.hide(); shown = null; return null; }
	return line.show(s.body, s.m.beforeEl);                      // no DOM write when unchanged
}

computeDrop(card, target, ctx, point) {
	if (!point) return legacyDrop(card, target, ctx);            // no caller today; keeps the contract total
	const s = slotAt(target, point);
	if (!s) return [];
	if (!s.positional) return moveTo(s.target, null, ctx);       // strip / New act / New chapter
	if (s.same) return [];                                       // Rule 4 / Rule 8, also null order
	return moveTo(s.target, s.m.beforePath, ctx);
}
```

`moveTo` keeps its own `same && placement.order === row.order` guard for the key path; the pointer
path never reaches it at the own place because `isSamePlace` returned first.

#### Example: ghost geometry

```typescript
const GAP = 12, OFFSET = 8, LIFT = 56;
export function placeGhost({ point, lineY, ghostHeight: h, touch, viewportHeight }: GhostInput) {
	const x = point.x + OFFSET;
	let y: number;
	if (touch) {
		y = point.y - LIFT - h;                                   // bottom edge 56 px above the finger
		if (lineY !== null && lineY < point.y) y = Math.min(y, lineY - GAP - h);
	} else if (lineY === null) {
		y = point.y + OFFSET;                                     // today's place
	} else if (lineY >= point.y) {
		y = point.y - GAP - h;                                    // line below → ghost above
	} else {
		y = point.y + GAP;                                        // line above → ghost below
	}
	return { x, y: Math.max(0, Math.min(y, viewportHeight - h)) };
}
```

Distance proof (desktop): line below the pointer means `lineY ≥ point.y`, so the ghost's bottom
`point.y − 12 ≤ lineY − 12`; line above means the ghost's top `point.y + 12 > lineY + 12`. The clamp
at the viewport edge can break the 12 px rule at the very top; accepted (the drag is at the window
edge) and covered by a test that documents it.

#### Test Examples as Interface Documentation

```typescript
describe("resolveSlot", () => {
	// column without the dragged card: B mid 130, C mid 194
	it.each([
		[10, 0],  // header → top (Rule 7)
		[129, 0], // upper half of B → before B
		[130, 1], // exactly on B's middle → after B
		[162, 1], // gap B/C → between
		[250, 2], // below C → end (P5)
	])("y=%i → slot %i", (y, slot) => expect(resolveSlot(y, [130, 194])).toBe(slot));
	it("an empty column has one slot", () => expect(resolveSlot(999, [])).toBe(0));
	it("zero rects (jsdom) resolve to the end", () => expect(resolveSlot(100, [0, 0])).toBe(2));
});
```

## Runtime View

### Primary Flow

#### Primary Flow: drag a card between two cards of another column
1. pointerdown on a card: the handler records card, origin and `touch` (pointerType). Nothing shown.
2. pointermove past 5 px: armed; `sf-dragging` on the card, `sf-drag-active` on `activeDocument.body`
   (card hover reset), ghost appended, `ghostHeight` measured.
3. Every armed move: `lineY = strategy.onDragOver(elementFromPoint(x,y), {x,y})`; then
   `placeGhost({point, lineY, ghostHeight, touch, viewportHeight})`.
4. The strategy outlines the column, resolves the slot, and moves the one line element only when the
   body or `beforeEl` changed (or the line is no longer connected).
5. pointerup: `computeDrop(card, elementFromPoint(x,y), ctx, {x,y})` resolves the same way and
   returns the entries; the handler applies them (debounced 200 ms), then `onDragEnd()` hides the
   line and the outline; the handler removes the ghost and the body class.
6. The write lands; the board redraws with the card in the gap the line showed.

```mermaid
sequenceDiagram
    actor Writer
    participant IH as InteractionHandler
    participant BD as Board Draggable
    participant SL as boardSlot
    participant PC as placeInColumn
    participant AV as AnvilView write

    Writer->>IH: pointermove (armed)
    IH->>BD: onDragOver(el, point)
    BD->>SL: measureSlot(body, path, y)
    SL-->>BD: slot, beforeEl, beforePath
    BD->>PC: isSamePlace(own, path, beforePath)
    BD-->>IH: lineY | null
    IH->>IH: placeGhost(point, lineY, h, touch)
    Writer->>IH: pointerup
    IH->>BD: computeDrop(card, el, ctx, point)
    BD->>SL: measureSlot (same inputs)
    BD->>PC: placeInColumn(target, path, beforePath)
    BD-->>IH: CommitEntry[]
    IH->>BD: onDragEnd() — line and outline gone
    IH->>AV: debounced commit (unchanged)
```

### Traced walkthroughs

Layout (screen px): header 0–30; body padding 6; A 36–96 (mid 66), B 100–160 (mid 130), C 164–224
(mid 194); body to 300. Orders A 10, B 20, C 30.

**Drag A within its column** (others = [B, C], movedIdx 0, mids [130, 194]):

| y | under pointer | slot | beforePath | isSamePlace | line | drop writes |
|---|---|---|---|---|---|---|
| 10 | header | 0 | B | yes | none | nothing (Rule 4, Rule 7) |
| 70 | A itself | 0 | B | yes | none | nothing (the `card.contains` guard agrees) |
| 98 | A/B gap | 0 | B | yes | none | nothing (Rule 8) |
| 120 | B upper half | 0 | B | yes | none | nothing (Rule 8) |
| 135 | B lower half | 1 | C | no | between B and C | A `order` = insertOrder(20, 30) = 25 → B, A, C (F2-2) |
| 162 | B/C gap | 1 | C | no | between B and C | same (F1-4) |
| 250 | below C | 2 | null | no | after C (`--end`) | A `order` = 40 → B, C, A (F2-4) |

**Drag B** (others = [A, C], movedIdx 1, mids [66, 194]): y 70–193 (lower A, gap, B itself, upper C)
→ slot 1 → own place, no line, no write (the three zones of Rule 8). y 10 → slot 0 → line at the
top, drop writes `insertOrder(null, 10)` → RENUMBER path as today (B 10, A 20, C 30).

**Drag X from another column onto this one**: nothing excluded, mids [66, 130, 194]; y 98 → slot 1
→ line between A and B → X gets the grouped field and `order` 15 (F2-3).

**Null order at the own place** (today's latent write): column [A 10, B null], drag B, y 200 → slot 1
= movedIdx → `isSamePlace` true → no line, no write. Before this design, `placeInColumn` skipped its
same-slot shortcut because `order` was null and `moveTo` wrote a fresh order.

**Empty column** (or empty "No …" with its hint): mids [] → slot 0, beforeEl null, and the body has
no card, so the line goes first in the body with `--top` (hint stays below it, F1-7). Drop: `order`
10 as today (or the field removed for "No …").

**Redraw mid-drag** (a sibling write lands while B is held): the old body with the line is detached;
the strategy's `shown` still points at it. Next move: `line.show` sees `!lineEl.isConnected` (or a
different body) → inserts the same element into the new body. Between the redraw and that move
there is no line (F5-3: none until the next move). The strategy's model is frozen at arm; if an
outside edit added a card the model does not know, `beforePath` may be unknown to `placeInColumn`,
whose `slotIndex` falls back to the end (pre-existing; accepted in ADR-5).

**Release point differs from the last move**: the drop resolves with the pointerup point, not the
cached line. The test pins it; in practice pointerup carries the last move's coordinates.

### Error Handling

- **No column under the pointer / refused / hidden:** `dropTarget` gate returns null → no line,
  outline rules as today (refuse style), `computeDrop` returns `[]`, no undo group (F3-5, F3-6).
- **Esc while armed:** handler cancels: ghost, `sf-dragging`, body class removed, `onDragEnd()` (line
  and outline gone), `_drag = null`, and the trailing click of the later pointerup is swallowed;
  `stopPropagation` so Obsidian's own Esc handling (closing panes/modals) does not also fire (F5-1).
- **pointercancel (system, e.g. touch pan):** existing path; now also removes the body class (F5-2).
- **Write failure:** unchanged (`onError` → `_surfaceWriteError`, card marked, notice). The line was
  already removed by `onDragEnd` before the debounced write (F4-6).
- **A strategy call throws:** existing `_guarded` releases the fresh group; `onDragEnd` still runs
  in `finally`, so the line cannot leak.
- **Handler destroyed mid-drag (view closed / rebuilt):** the board DOM is gone with the line; the
  handler's `destroy()` also removes the body class and the ghost.

### Complex Logic (if applicable)

```
ALGORITHM: slot at a pointer point (shared by preview and commit)
INPUT: dragged card path, target element, point {x,y}, frozen model columns
OUTPUT: no-target | append-only (strip, New) | own-place | slot(beforePath)

1. colEl = target.closest("[data-sf-col-key]"); none → no-target
2. refusals (render-time data-sf-col-unknown ≠ own; model hidden or unknown ≠ own) → no-target
3. body = colEl > .sf-kb-col-body; none → append-only (strip, "+ New act/chapter")
4. cards = body > .sf-kb-card in DOM order, without the dragged card
5. slot = count of card middles ≤ point.y   (header → 0, empty space below → n, empty column → 0)
6. beforePath = cards[slot].path or null
7. target column is the card's own AND isSamePlace(own, path, beforePath) → own-place
8. else slot(beforePath) → line before cards[slot] (or at the end); drop = placeInColumn(target, path, beforePath)
```

## Deployment View

No change. The feature ships in the plugin bundle (`main.js`, `styles.css`); no settings, no data
migration, no feature flag. semantic-release publishes on merge to main (`feat` → minor).

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
- pattern: Draggable strategy (spec 007 ADR-15, interactionHandler.ts)
  relevance: CRITICAL
  why: "The handler stays view-agnostic; the Board strategy owns position semantics"
- pattern: Single order decision (spec 019 ADR-8, placeInColumn.ts)
  relevance: CRITICAL
  why: "The resolver only produces beforePath; orders still come from placeInColumn"
- pattern: CSS custom properties via setCssProps (#49)
  relevance: MEDIUM
  why: "Ghost position stays --sf-ghost-x/y; no inline left/top"
- pattern: Touch block twice, body.is-mobile and @media (hover: none) (styles.css 3493-3625, 4105)
  relevance: MEDIUM
  why: "Phone line size follows the repo's touch convention"
- pattern: Pure geometry seam + rect-stub helper (new)
  relevance: HIGH
  why: "jsdom has no layout; the seam keeps the rule unit-testable and the integration tests honest"
```

### User Interface & UX (if applicable)

**Information Architecture:** unchanged; the line appears only during an armed drag on Anvil › Board.

**Design System:**
- Components: one new element `.sf-kb-ins` (with `--top` / `--end` modifiers), created by
  `createInsertionLine`; `aria-hidden="true"`; no text.
- Tokens: `--interactive-accent` (bar and dot), `--background-primary` (1 px halo), `Highlight`
  under forced colours; `--sf-zoom` (inherited from `.sf-zoom-scaled`) for zoom-constant size.

```css
.sf-kb-ins {
	--sf-ins-h: 3px;  --sf-ins-dot: 8px;  --sf-ins-halo: 1px;   /* screen px (signed off P2) */
	position: relative; z-index: 4; flex: none; height: 0; margin: -2px 0; pointer-events: none;
}
.sf-kb-ins--top { margin: -3px 0 -1px; }
.sf-kb-ins--end { margin: -1px 0 -3px; }
.sf-kb-ins::before, .sf-kb-ins::after {
	content: ""; position: absolute; left: -2px;
	background: var(--interactive-accent);
	box-shadow: 0 0 0 calc(var(--sf-ins-halo) / var(--sf-zoom, 1)) var(--background-primary);
}
.sf-kb-ins::before {                       /* the bar */
	right: -2px; height: calc(var(--sf-ins-h) / var(--sf-zoom, 1));
	top: calc(var(--sf-ins-h) / var(--sf-zoom, 1) / -2); border-radius: 2px;
}
.sf-kb-ins::after {                        /* the end dot */
	width: calc(var(--sf-ins-dot) / var(--sf-zoom, 1)); height: calc(var(--sf-ins-dot) / var(--sf-zoom, 1));
	top: calc(var(--sf-ins-dot) / var(--sf-zoom, 1) / -2); border-radius: 50%;
}
body.is-mobile .sf-kb-ins { --sf-ins-h: 4px; --sf-ins-dot: 12px; }
@media (hover: none) { .sf-kb-ins { --sf-ins-h: 4px; --sf-ins-dot: 12px; } }
@media (forced-colors: active) {
	.sf-kb-ins::before, .sf-kb-ins::after { forced-color-adjust: none; background: Highlight; box-shadow: none; }
	.sf-kb-col--over .sf-kb-col-body { outline-color: Highlight; }
}
body.sf-drag-active .sf-kb-card:hover {    /* no "drop onto this card" cue while dragging */
	border-color: var(--background-modifier-border); background: var(--background-primary);
}
```

No transition or animation on the line (F6-7). Margin arithmetic (flex items do not collapse
margins): between cards 4 + (−2) + 0 + (−2) + 4 = 4 px, the same gap; top 6 + (−3) + 0 + (−1) + 4 = 6 px,
the same first-card offset; end is the mirror; so no card moves (hit-testing stays stable). The −2 px
bar overhang stays inside the column's padding.

**Interaction Design:**
- State: the line exists only while armed over a positional target that is not the own place.
- Feedback: the column body outline stays the second cue (F6-2); the ghost sits opposite the line.
- Accessibility: the line is `aria-hidden`, not focusable, `pointer-events: none`; adds no
  announcement (F6-5); keyboard moves unchanged (spoken position is their indicator).

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Pressed: pointerdown on card
    Pressed --> Idle: pointerup before 5 px (click, no line)
    Pressed --> Armed: move ≥ 5 px
    Armed --> Armed: move (line moves / hides)
    Armed --> Dropped: pointerup (computeDrop at point)
    Armed --> Cancelled: Esc / pointercancel
    Dropped --> Idle: onDragEnd, ghost + body class removed
    Cancelled --> Idle: onDragEnd, nothing written
```

### System-Wide Patterns

- Security: no new input surface; no HTML from data (the line has no text).
- Error Handling: see Runtime View › Error Handling; `finally` guarantees `onDragEnd`.
- Performance: per armed move over a column body, one `querySelectorAll` plus one
  `getBoundingClientRect` per card of that one column (reads only), then at most one DOM write when the
  slot changed; no rAF (spec 019 ADR-11 precedent).
- i18n/L10n: no new strings.
- Logging/Auditing: none.

### Multi-Component Patterns (if applicable)

Not applicable (one plugin, one process).

## Architecture Decisions

- [x] ADR-1 Line element: one in-flow, zero-height `.sf-kb-ins` element inside the hovered
  `.sf-kb-col-body`, moved between cards with negative margins (`--top` / `--end` variants), one per
  strategy.
  - Rationale: matches the signed-off mockup; scales with the zoom transform for free; never moves a
    card; a redraw detaches it with the old DOM, so no stale line survives (F5-3).
  - Trade-offs: the line's thickness must be corrected for the zoom in CSS (ADR-7); its screen y
    needs one rect read after a move.
  - User confirmed: 2027-01-02 (over a fixed overlay on `body`).

- [x] ADR-2 One pure resolver shared by preview and commit: `resolveSlot` / `beforePathOf` /
  `measureSlot` in new `src/workspace/boardSlot.ts`; the handler passes the pointer point to both
  `onDragOver` and `computeDrop`, and both resolve with it.
  - Rationale: the line and the drop cannot diverge (F2-5, Rule 6); a drop without a prior move still
    resolves; `placeInColumn` stays the one order decision.
  - Trade-offs: cards are measured on every armed move over a body (O(cards in one column)).
  - User confirmed: 2027-01-02 (over caching the slot from the last `onDragOver`).

- [x] ADR-3 Draggable interface: `DragPoint`; `computeDrop(card, target, ctx, point?)`;
  `onDragOver(target, point): number | null` returns the line's screen y; `describeDrop`,
  `computeKey`, `describeKeyMove`, `onDragEnd` unchanged.
  - Rationale: the Board is the only implementer; `point` stays out of `GestureContext`, which the key
    path shares; optional `point` keeps the contract total.
  - Trade-offs: `interactionHandler.hooks` / `.pointer` tests change their call assertions.
  - User confirmed: 2027-01-02.

- [x] ADR-4 Own place through `isSamePlace` in `placeInColumn.ts`, used by the line and the drop; the
  pointer path returns `[]` before `placeInColumn` when it is true.
  - Rationale: Rule 4 / Rule 8 fall out of the resolver (the dragged card is excluded from the
    middles); one predicate for both sides; fixes the latent write of a fresh `order` when a card
    without `order` is dropped on its own place (F3-1).
  - Trade-offs: a user-visible fix recorded in the Decisions Log; `slotIndex` becomes shared by two
    exports.
  - User confirmed: 2027-01-02 (fix in 022, not a separate issue).

- [x] ADR-5 Geometry from the live DOM, model frozen at arm: cards are read from
  `body > .sf-kb-card` (DOM order, dragged card excluded); `beforePath` is their
  `data-sf-card-path`; `placeInColumn` / `isSamePlace` use the strategy's frozen model.
  - Rationale: the line must sit where the cards are drawn; the model has no rects; matches spec 021's
    frozen strategy.
  - Trade-offs: after an outside edit redraws mid-drag, a path unknown to the frozen model makes the
    drop append (pre-existing `slotIndex` fallback), so the line may show a slot the drop does not
    take until the next drag. Accepted as rare.
  - User confirmed: 2027-01-02.

- [x] ADR-6 Ghost placement: `placeGhost` becomes a pure exported function of (point, lineY,
  ghostHeight, touch, viewportHeight); ghost height read once with `offsetHeight` after append;
  desktop: opposite the line, ≥ 12 px; no line: today's +8/+8; touch (`pointerType === "touch"` read
  at pointerdown; pen counts as desktop): bottom edge 56 px above the finger, raised further if the
  line is farther above; clamped to the viewport.
  - Rationale: F1-10 / F6-3 in one testable place; per-gesture input type is right on hybrid devices,
    where `Platform.isMobile` is not.
  - Trade-offs: the viewport clamp can break the 12 px rule at the window's top edge (documented).
  - User confirmed: 2027-01-02 (over a CSS translate class).

- [x] ADR-7 Zoom-constant size: bar, dot and halo are divided by the inherited `--sf-zoom`
  (fallback 1), so the line is always 3 px / 8 px dot / 1 px halo on screen (phone 4 / 12).
  - Rationale: P4 (≥ 2 screen px) at every zoom 0.25–3.0, and the signed-off look at every zoom.
  - Trade-offs: the line does not grow with the board at high zoom (intended).
  - User confirmed: 2027-01-02 (over `max(3px, 2px / zoom)`).

- [x] ADR-8 Phone variant on both `body.is-mobile` and `@media (hover: none)`, custom properties only.
  - Rationale: the repo's touch convention (styles.css 4105, "not is-phone").
  - Trade-offs: two tiny duplicate rules.
  - User confirmed: 2027-01-02 (part of "confirm all").

- [x] ADR-9 Forced colours: the first `@media (forced-colors: active)` block in styles.css; line bar
  and dot `Highlight` with `forced-color-adjust: none` and no box-shadow; the over-outline gets
  `outline-color: Highlight`.
  - Rationale: F6-6; an unguarded background would be forced to Canvas and vanish.
  - Trade-offs: verified only by CSS assertions and the live run's emulated media.
  - User confirmed: 2027-01-02 (part of "confirm all").

- [x] ADR-10 Esc cancels an armed drag: a keydown listener on `activeWindow` (registered on the
  handler's Component) acts only while `_drag.armed`; runs the pointercancel path, stops
  propagation, and swallows the trailing click. Window blur is not handled (not in the PRD).
  - Rationale: F5-1 is not implemented today (the handler has no Esc handling).
  - Trade-offs: one more window listener; Obsidian's own Esc handling does not see that one press.
  - User confirmed: 2027-01-02.

- [x] ADR-11 Card hover suppressed while dragging: the handler sets `sf-drag-active` on
  `activeDocument.body` at arm and removes it on every end path (drop, cancel, Esc, destroy); CSS
  resets `.sf-kb-card:hover` to the resting look under it; `:focus-visible` is untouched.
  - Rationale: the accent hover border reads as "drop onto this card"; the signed-off mockups never
    show it during a drag. A body class (not a board class) survives a mid-drag redraw and keeps the
    handler view-agnostic.
  - Trade-offs: a small look change, recorded in the Decisions Log.
  - User confirmed: 2027-01-02 (suppress while armed).

- [x] ADR-12 Test seam: `test/helpers/pointerGestures.ts` gains `layoutColumn` / `layoutBoard`
  (stacked rect stubs, re-appliable after a redraw, returning `upper(path)`, `lower(path)`,
  `gap(pathAbove)`, `top()`, `below()` points), `moveTo(el, at)`, and an optional point on
  `startDrag` / `endDrag` (default y 100 keeps today's callers); the files whose drop tests must be
  rewritten anyway move to it (makeBoardDraggable, boardGroupBy.integration, anvilKanbanDrag,
  AnvilView.undo, endToEnd).
  - Rationale: one seam instead of five local stubs; follows #152.
  - Trade-offs: a larger test diff in this spec.
  - User confirmed: 2027-01-02.

## Quality Requirements

- Performance: per armed pointermove over a column, O(cards in that column) rect reads and at most
  one DOM write (only on a slot change); no measurable drag lag on a 60-card column in the live run
  (observed, not a perf test).
- Usability: line 3 px + 8 px dot on screen at every zoom (4 + 12 on touch); ghost ≥ 12 px from the
  line on desktop; non-text contrast ≥ 3:1 on the default light and dark themes (live run).
- Accessibility: line `aria-hidden`, not focusable, `pointer-events: none`; no new announcements;
  forced colours → `Highlight`; no animation.
- Reliability: 0 note writes while hovering or after a cancelled drag; 0 mismatches between the line's
  slot and the written position over the sampled points; no line after any drag end or redraw.

## Acceptance Criteria

**Main Flow: [PRD F1-1..F1-9 - the line]**
- [ ] WHILE a press has not reached the drag threshold, THE SYSTEM SHALL show no line (F1-1).
- [ ] WHILE a drag is armed over a column body, THE SYSTEM SHALL keep exactly one `.sf-kb-ins` in the
  board, placed before the card at `resolveSlot(y, middles without the dragged card)`, or at the end
  (F1-2..F1-6), unless `isSamePlace` holds (F3-1).
- [ ] WHEN the pointer is over a column header, THE SYSTEM SHALL resolve slot 0 (Rule 7).
- [ ] WHEN the hovered column has no cards, THE SYSTEM SHALL place the line first in the body with
  `--top`, keeping any hint visible (F1-7).
- [ ] WHEN the pointer moves to another column, THE SYSTEM SHALL move the outline and the line
  together; no line is ever in a column that is not outlined (F1-8).
- [ ] THE SYSTEM SHALL render the line `aria-hidden`, without tabindex, with `pointer-events: none`,
  between cards, never as a card's child (F1-9).
- [ ] WHILE a line is shown on the desktop, THE SYSTEM SHALL place the ghost on the pointer's side
  away from the line, at least 12 px from it (F1-10).

**Main Flow: [PRD F2 - the drop lands at the line]**
- [ ] WHEN an armed drag is released, THE SYSTEM SHALL resolve the position with the pointerup point
  through the same `slotAt` path as the line and pass that `beforePath` to `placeInColumn` (F2-1,
  F2-5).
- [ ] WHEN A of [A, B, C] is released below B's middle, THE SYSTEM SHALL write A's `order` between B
  and C (F2-2).
- [ ] WHEN a card is released between two cards of another column, THE SYSTEM SHALL write the grouped
  field and an `order` between theirs (F2-3); below the last card's middle or in the space below it,
  an `order` after the last (F2-4).

**Targets without a line: [PRD F3]**
- [ ] IF the resolved slot is the dragged card's own place (any of the three zones, or a null
  `order`), THEN THE SYSTEM SHALL show no line, keep the outline and return no entries (F3-1).
- [ ] IF the target column has no body (collapsed strip, "+ New act", "+ New chapter"), THEN THE
  SYSTEM SHALL show no line and keep today's drop, hint, announcement and dialog (F3-2..F3-4).
- [ ] IF the target column is refused (render-time unknown ≠ own, or model hidden/unknown ≠ own),
  THEN THE SYSTEM SHALL show no line, show the refuse style and write nothing (F3-5).
- [ ] IF no column is under the pointer, THEN THE SYSTEM SHALL show no line and no outline and write
  nothing (F3-6).

**Writes unchanged: [PRD F4]**
- [ ] WHILE a drag is armed, THE SYSTEM SHALL write no note (F4-1).
- [ ] WHEN a drop commits, THE SYSTEM SHALL write exactly what `placeInColumn` and `fieldEntry`
  return today for that `beforePath`, in one undo group (F4-2..F4-4).
- [ ] WHEN a drop needs renumbering, THE SYSTEM SHALL redraw the card at the slot the line showed
  (F4-5).
- [ ] IF the write fails, THEN THE SYSTEM SHALL mark the card and notify as today, with no line left
  (F4-6).

**Clean end: [PRD F5]**
- [ ] WHEN Esc is pressed during an armed drag, THE SYSTEM SHALL remove the ghost, the line, the
  outline and the body class, write nothing and swallow the trailing click (F5-1).
- [ ] WHEN the system cancels the pointer, THE SYSTEM SHALL do the same (F5-2).
- [ ] WHEN the board redraws during a drag, THE SYSTEM SHALL leave no line in the new drawing until
  the next move, which places it in the new body (F5-3).
- [ ] WHEN a drop has been released, THE SYSTEM SHALL show no line after the redraw (F5-4).

**Readable everywhere: [PRD F6]**
- [ ] THE SYSTEM SHALL draw the bar and dot in `--interactive-accent` with a 1 px
  `--background-primary` halo, with the column outline kept (F6-1, F6-2).
- [ ] WHERE the device is touch (`body.is-mobile` or `hover: none`), THE SYSTEM SHALL draw 4 px with a
  12 px dot; WHERE the gesture is touch, the ghost's bottom edge SHALL sit 56 px above the finger
  (F6-3).
- [ ] THE SYSTEM SHALL keep the line's screen thickness constant at every `--sf-zoom` 0.25–3.0
  (F6-4).
- [ ] THE SYSTEM SHALL add no live-region text during a pointer drag (F6-5).
- [ ] WHERE forced colours are active, THE SYSTEM SHALL draw the line in `Highlight` (F6-6).
- [ ] THE SYSTEM SHALL apply no transition or animation to the line (F6-7).

## Risks and Technical Debt

### Known Technical Issues

- Null-order card dropped on its own place writes an order today (fixed by ADR-4).
- No Esc handling during a drag today (fixed by ADR-10).
- Touch drag may be taken as a pan (no `touch-action`, no pointer capture); out of scope, verified in
  the live run; a failure becomes its own bug.
- `AnvilView._renumber` commits once per sibling (spec 007 ADR-17 says batched); unchanged here.

### Technical Debt

- Three test files carry local `elementFromPoint` stubs and two a local `drag()`; migrated where their
  drop tests are rewritten (ADR-12); any left are noted in the plan.
- `makeBoardDraggable` is a ~190-line closure; the geometry goes to `boardSlot.ts` so it does not grow
  further.

### Implementation Gotchas

- jsdom zero rects make every unstubbed pointer resolve to the **end**: a test that drops on a card
  and expects "before it" silently becomes an append. Rewrite those with `layoutColumn` points; pin
  the degenerate case in the resolver tests.
- Derive the stubbed middles from the same rects the test asserts on (no duplicated constants:
  "fixtures that document a fiction").
- The "changed?" check must treat `!lineEl.isConnected` as changed, or the line vanishes after a
  redraw until the pointer crosses a slot.
- `onDragOver` must run **before** `placeGhost` on each move (the ghost needs this move's `lineY`); on
  the arm tick: append ghost → measure height → `onDragOver` → place.
- The line must never be counted as a card: select `:scope > .sf-kb-card` only; calling `onDragOver`
  twice at the same point must give the same line position (idempotence test).
- `onDragEnd` runs after `computeDrop` (`finally`), so the line is still in the DOM while the drop
  measures; zero height means it cannot shift the middles.
- Esc: listen on `activeWindow`, act only when armed, `stopPropagation` / `preventDefault`; set the
  click swallow flag so the later pointerup's click does not inspect the card.
- Remove `sf-drag-active` on every end path, including `destroy()`, or card hover stays off.
- Rule 7 needs no special case: the header sits above the first middle. The gutter between columns is
  not a column (F3-6); no "nearest column by x".

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Slot | A position in a column between cards, at the top or at the end, counted without the dragged card | What the line shows and the drop uses |
| Own place | The slot equal to the dragged card's current position (three zones, Rule 8) | No line, no write |
| Positional target | A column with a body of cards (value, unknown-own, "No …") | Only these get a line |
| Append-only target | Collapsed strip, "+ New act", "+ New chapter" | Drop as today, no line |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| Armed | A drag past the 5 px threshold | Line, ghost and outline exist only while armed |
| Middle | `(rect.top + rect.bottom) / 2` of a card, screen px | Resolver input |
| `--sf-zoom` | Custom property on `.sf-zoom-scaled`, the Board's scale 0.25–3.0 | Divides the line's sizes |
| Ghost | `cloneNode` of the card, fixed on `body`, positioned by `--sf-ghost-x/y` | Placed opposite the line |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `DragPoint` | `{x, y}` client coordinates of the pointer event | Passed to `onDragOver` and `computeDrop` |
| `beforePath` | Path of the card the moved card goes before; null = end | Contract between the resolver and `placeInColumn` |
| `isSamePlace` | Predicate: the placement leaves the card where it is | Own-place check for line and drop |

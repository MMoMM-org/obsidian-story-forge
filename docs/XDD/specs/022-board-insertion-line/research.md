# Spec 022 research: Board insertion line (#34)

Three parallel research passes on 2026-12-30: technical (codebase), UX (patterns, accessibility),
requirements (personas, order semantics, edge cases). This file keeps their findings for the PRD and
SDD. Paths are relative to the repo root. Claims about other products (Trello, Jira, …) come from the
UX researcher's own knowledge and were not re-verified on the web.

## 1. How a Board drag works today

### Lifecycle (`src/workspace/interactionHandler.ts`)

- One InteractionHandler per AnvilView (`AnvilView.ts:793-799`). Listeners: pointerdown on the host;
  pointermove, pointerup, pointercancel on `activeWindow`; a capture-phase click swallower; keydown on
  the host (222-263). No `setPointerCapture` anywhere in src.
- pointerdown (357-382): primary button only; a press on `[data-sf-link]` never drags (AC-F8.3).
- pointermove (384-409): the drag is **armed** after 5 px (`dragThreshold`, 217). Arming adds
  `sf-dragging` to the card (opacity 0.4) and appends a `cloneNode(true)` ghost (`sf-drag-ghost`,
  `position: fixed`, `pointer-events: none`, rotated 2deg) to `activeDocument.body`, placed at pointer
  +8 px through `--sf-ghost-x/y`. Every move while armed calls
  `strategy.onDragOver(activeDocument.elementFromPoint(x, y))` (406-408).
- pointerup (411-434): removes the ghost; if armed, swallows the next click and calls `_drop`
  (436-453): the target is `elementFromPoint` at pointerup (ADR-15); an undo group opens;
  `computeDrop` returns the writes; an empty result releases the group; `describeDrop` gives the
  announcement (spec 021 ADR-6); `_apply` merges per file and flushes after `DEBOUNCE_MS = 200`
  (`pluginConstants.ts:53`) through `AnvilView._writeCard` → `commitMany`. On success the whole board
  redraws (`AnvilView.ts:1250`). For about 200 ms after a drop the card stays where it was.
- pointercancel (455-462): cleans up, writes nothing.

### Board strategy (`makeBoardDraggable`, `src/workspace/renderKanban.ts:206-389`)

- Built per card over the full column model (hidden columns included, 476).
- `onDragOver` → `outline(target.closest("[data-sf-col-key]"))` (381-383): `sf-kb-col--over`
  (2 px `--interactive-accent` outline of `.sf-kb-col-body`, styles.css:3435-3439) or
  `sf-kb-col--refuse` (not-allowed cursor, 3317-3320) for an unknown-stage column other than the
  card's own or a model-hidden column. Over "+ New act" the hint shows the new act's label (757-761).
  Classes change only when the column changes.
- The hovered card's highlight is plain CSS `:hover` (styles.css:3684-3687), not JS.
- `dropColumn` (259-268) and `computeDrop` (348-354): `beforePath` = the `.sf-kb-card` under the
  pointer inside that column, else null (end).

| Drop on | Result today |
|---|---|
| A card in another column | Inserted before that card; grouped field + `order` |
| A card in its own column | Reordered before that card (`order` only); on its own successor: nothing |
| Header, body padding, 4 px gap between cards, hint | Appended at the end |
| Empty column | `order` 10 |
| Collapsed strip (spec 021) | Appended; announced "Dropped in X, collapsed"; an unknown-stage strip refuses |
| "No …" | Field removed (ADR-3), appended |
| "+ New act" | `act` = max+1, `order` 10 |
| "+ New chapter" | Writes nothing; name dialog; on Create, chapter + order (appended) + siblings |
| Hidden-columns chip, allHidden note, board gaps | Nothing (no `data-sf-col-key`) |
| Hidden column | Not drawn; also refused in the model (`refusedTarget`) |

Corrections to the issue text:
- "You can only drop a card onto another card" is no longer true: any element inside a column is a
  target. Only a card carries a position; anything else appends.
- The 4 px gap between cards (`.sf-kb-col-body { gap: 4px }`, styles.css:3372-3379) is "not a card",
  so a drop that looks like "between A and B" appends to the end.
- Moving a card down one slot by dropping it on the card below writes nothing ("before my own
  successor" is the current slot, `placeInColumn.ts:42-44`, test `placeInColumn.test.ts:131`).
- End of column in the tallest column is only the 6 px bottom padding, the gaps or the header
  (columns stretch to the tallest; `.sf-kb-col-body { flex: 1; min-height: 40px }`).

### Order (`src/workspace/placeInColumn.ts`, spec 019 ADR-8)

- Sort: `order` ascending, null last, then title (`boardGrouping.ts:220-225`).
- `placeInColumn(column, movedPath, beforePath)` is the one order decision: same slot → current
  order, no renumber (the caller writes nothing, `renderKanban.ts:323`); otherwise
  `insertOrder(prev, next)` (`workspaceModel.ts:266-273`): midpoint `floor`, `next-10` (min 0),
  `prev+10`, or 10; renumber the column as 10, 20, … when the gap is ≤ 1, a null order precedes, a
  tie would result, or orders are equal. The moved card is never in `renumber`.
- Writes: moved card = grouped field (if the column changed, live stage check, spec 020 ADR-9) +
  `order`, one `processFrontMatter`; siblings via `renumberTracked` inside `computeDrop`, in the same
  undo group. One gesture = one undo step (spec 009 ADR-38), e.g. "3 changes in 2 notes".
- Spec 007 ADR-17 says renumbering is one batched `commitMany`; `AnvilView._renumber` commits once per
  sibling in a loop (`AnvilView.ts:1826-1830`). Not changed by this spec unless decided.
- Longform: no code yet. ADR-0004 §5: with the integration on, reorders go to `longform.scenes` and
  `order` is unused. The three redirect points (spec 019 CON-5, `docs/views-and-integration.md`
  "The Board's order seam"): `placeInColumn`, `renumber`/`AnvilView._renumber`, `_writeCard` (incl.
  the New-chapter caller). Open on #3: "between A and B" in a POV/Location/Act column is not a
  manuscript position.

### Keyboard

- `_onKeyDown` (interactionHandler.ts:475-512) forwards ←, →, Alt+↑, Alt+↓. The Board's `neighbour`
  (renderKanban.ts:275-282) handles only ←/→ (skips unknown-stage and hidden columns, includes "new",
  "none" and collapsed ones) and calls `moveTo(target, null)`: always the end. Alt+↑/↓ do nothing on
  the Board; plain ↑/↓ are not handled.
- Announcement after a successful write (`describeKeyMove`, 368-379): "Moved X to <label>[, collapsed],
  position n of n"; "Moved X to No …" without a position; New chapter: none (the dialog). Live region
  `.sf-ws-live.sf-sr-only` (`aria-live=polite`, `role=status`, AnvilView.ts:784-787).
- No focus restore after a key move: the redraw replaces the card element (live tests refocus before
  each key). Only collapse/expand refocus (`_focusBoardColumn`, #150).

### Touch and phone

- No touch-specific drag path, no long-press, no `touch-action` rule, no pointer capture. The board
  scrolls (`.sf-kb-board { overflow-x: auto }`, `.sf-ws-body` and `.sf-zoom-wrap { overflow: auto }`):
  a touch move is likely taken as a pan → pointercancel → nothing written. Inferred, never tested:
  every live suite lists "a touch drag on a real phone" as manual.
- No `:hover` on touch: a phone drag has only the column outline.

### Performance, zoom, redraw

- Per armed pointermove: one `sqrt`, one ghost CSS update, one `elementFromPoint`, one `closest`. No
  rAF anywhere in src (spec 019 ADR-11 accepted one call per move). No virtualization, no board-size
  NFR. Per-card rect reads during a drag are new work: cache at arm or measure only the hovered column.
- Zoom: the Board renders in `.sf-zoom-wrap > .sf-zoom-scaled` with `transform: scale(--sf-zoom)`
  (0.25–3.0). `elementFromPoint`/`getBoundingClientRect` are screen pixels; a line positioned inside
  the scaled element in local pixels must divide by the zoom, or sit in flow. The transform is the
  containing block for `position: fixed` descendants (spec 018 ADR-5).
- No auto-scroll during a drag anywhere in src.
- A redraw during a held drag (sibling writes, outside edits) detaches outlined elements; the strategy
  is frozen at arm (spec 021). A line must survive or be re-placed after a rebuild.

### Tests and helpers

- jsdom: `elementFromPoint` is stubbed (`test/helpers/pointerGestures.ts`, local helpers in
  `boardGroupBy.integration`, `anvilKanbanDrag`); `getBoundingClientRect` is all zeros, so a
  geometry-based slot needs a rect stub or a pure function seam.
- Integration: `anvilKanbanDrag.test.ts`, `boardGroupBy.integration.test.ts:402-606`,
  `viewLayouts.integration.test.ts:746-990` (drop matrix). Unit: `placeInColumn.test.ts`,
  `interactionHandler.*.test.ts` (hooks 201-294 for `onDragOver`/`onDragEnd`),
  `makeBoardDraggable{,.layout}.test.ts`, `renderKanban*.test.ts`.
- Live (`test/live/kanban.ts`): `startDrag` (keeps the drag armed), `dropPointProbe` (prefers low in
  the body: an append), `dragSteps`, `outlinedColumns`, `refusedColumns`, `focusCard`, `announcement`.
  No helper yet for a drop at a given slot.

### Prior decisions

- Spec 007: ADR-15 pointer events not HTML5 DnD; ADR-17 sparse integers, fractional rejected; ADR-14
  `commitMany`; ADR-22/23/24 optimistic redraw, debounce, rollback. **A drop line was designed and never
  built**: mockup S74 `.drop-line` (2 px accent line with a dot, `007-interactive-views/mockups.html`
  257-260, 385, 461, 483, 583); requirements.md:226 "an insertion indicator in the hovered column";
  solution.md:335 "insertion line in the plotline/status colour". styles.css:3264 still mentions
  "drop line" in a section comment.
- Spec 019 and 021 deferred the indicator to #34 (019 requirements.md:227; 021 research.md:64:
  hidden columns must not appear as insertion targets).
- Storyline (`docs/storyline-analysis.md`): `handleDrop`/`handleDropOnCard` give a fractional
  `sequence` then renumber the project. Its **visual** drop indicator is not documented in the repo;
  the line is therefore our own design, not a recorded Storyline deviation.

## 2. UX findings

- Patterns: Trello, GitHub Projects, Notion, Linear and Obsidian Kanban open a placeholder gap (cards
  move); Jira uses a line or zone; lists and trees use a thin line. For this board a **line** is
  recommended (high confidence): no layout shift under the pointer, so hit-testing stays stable;
  works the same at top, between, end and in an empty column; cheap (one element). Trade-off: no
  preview of the card's size.
- Proposed parameters (tune in the mockup): one line per board, `pointer-events: none`,
  `aria-hidden`; 3 px (4 px on touch), round caps, an 8 px dot at the left end (12 px on touch); inset
  4 px; `var(--interactive-accent)` with a 1 px `--background-primary` halo for low-contrast themes;
  appears on arm (after the 5 px threshold), not on press; no animation in v1 (a lagging line
  misleads).
- Snapping: nearest gap by card midpoint, against resting positions, excluding the dragged card.
  Above the first card's midpoint → top; below the last card's midpoint (including the empty space
  below) → end; empty column → top of the body, with the outline and hint kept.
- Header: treat as the column top (medium confidence; today it appends). Gutter between columns:
  nearest column by x, no dead zone. Outside the board: no line, no outline, nothing written.
- Keyboard: no lift/drop mode now (high confidence; it would add a second keyboard model). No
  persistent line for key moves; the announcement carries the position. Optional: a short "landed"
  outline on the moved card in its new place (400–600 ms; static under reduced motion).
- Collapsed strip: outline only, no line (no visible cards). "No …" with cards: line between cards.
  "+ New act/chapter": no line (no order exists yet); keep the outline and hint.
- Phone: ghost offset above the finger so the line stays visible; thicker line under
  `@media (hover: none)` / `body.is-mobile`; edge auto-scroll (about 48 px zone, rAF, re-place the line
  on each scroll tick) recommended in scope by the UX pass.
- Accessibility: shape plus position plus the outline (not colour alone); `forced-colors` rules
  (`Highlight`) are new to styles.css; theme variables only.
- Same-position drop: no line, outline only (a line promises a change). Refused column: no line,
  refuse style plus a non-colour cue. The line reads the same render-time `data-sf-col-unknown` the
  drop reads. Esc, pointercancel, window blur and a redraw mid-drag remove the line.
- Suggested mockup states: D1a resting; D1b between; D1c top; D1d end; D1e empty column; D1f
  same-position; D2a strip; D2b "No …" with cards; D2c empty "No …"; D2d "+ New act"; D2e "+ New
  chapter" dialog; D3a refused; D3b header; D3c gutter; D3d outside; D4a key move; D5a phone; D5b long
  column with auto-scroll; D6a dark; D6b light; D6c forced colours; D7a Esc.

## 3. Requirements findings

- Personas: P1 planning writer (desktop pointer; reorders 10–40 scenes; can't see the landing spot,
  tall cards, the lower half silently inserts before); P2 mobile/touch writer (status moves, light
  reorder; the finger hides the target; no hover); P3 keyboard/screen-reader writer (can only move ←/→
  to the end of the next column; cannot reorder within a column).
- Problem: the landing position is decided after release, by a rule nobody states ("drop on the card
  you want to be above"); the result is wrong drops and undo-retry on a view that writes to notes.
- Value: "I see exactly where the scene will go before I let go, and it goes there." A trust fix on a
  write-capable view, not a new capability (every position is already reachable).
- Defaults: one pure slot resolver shared by the line and the drop (the main invariant: the line must
  never lie); half-card rule (upper half = before, lower half = after; a recorded change); `order`
  semantics unchanged (`placeInColumn` stays the one decision; no new write site; Longform seam
  untouched); no write and no undo entry for a same-slot drop; the line in every grouping; strip, New
  chapter and refused columns get no line; undo unchanged; key moves keep ←/→ and the "position n of
  n" text.
- In scope: Board only, all groupings; pointer line at top, between, end, empty column; shared
  resolver; half-card rule; refuse/strip/New interplay; mockups; docs (`docs/anvil.md` "Moving cards",
  `docs/storyline-analysis.md`).
- Out of scope (requirements pass): Timeline drag (#7), Plotgrid (#8), Plotlines/Navigator/Codex drags,
  multi-select, auto-scroll, Alt+↑/↓ in-column key moves (unless decided), Longform redirection (#3),
  a new order scheme, changes to writes or undo.
- Draft ACs AC-1…AC-22 (happy path, edges, parity, errors, invariants) and success metrics (resolver
  unit tests with mutation checks; zero writes on hover/cancel; preview = commit property test;
  existing drop matrices stay green except deliberate half-card cases; live desktop + phone run).
- Risks: R1 half-card behaviour change (medium; record, update drop matrices on purpose); R2 line and
  drop diverge (high impact; one function + equality test); R3 per-move work on large boards (low;
  update the DOM only when the slot changes); R4 Longform non-manuscript groupings (deferred to #3);
  R5 finger hides the line (medium; mockup + phone run); R6 strategy frozen at arm draws a line in a
  now-refused column (low; check the model refusal before drawing).

## 4. Conflicts between the passes

| Topic | UX pass | Requirements pass |
|---|---|---|
| Same-position drop | No line, outline only | A neutral "stays here" line |
| Auto-scroll while dragging | In scope (the line is much less useful without it) | Out of scope, follow-up |
| Header drop | Column top | Not addressed (today: end) |
| Key move feedback | Optional short "landed" outline on the card | Announcement only |

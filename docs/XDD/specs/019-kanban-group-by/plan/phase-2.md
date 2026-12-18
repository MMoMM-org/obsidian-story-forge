---
title: "Phase 2: Board rendering and interaction"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Board rendering and interaction

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Interface Specifications; lines: 315-448]`: the `renderKanban` signature, `KanbanDeps`, and
  the optional `Draggable` hooks
- `[ref: SDD/Implementation Examples "what a drop writes"; lines: 449-514]`
- `[ref: SDD/Runtime View; lines: 515-591]`: the primary flow, the "New chapter" secondary flow, and
  error handling
- `[ref: SDD/User Interface & UX; lines: 619-648]`
- `[ref: SDD/ADR-2, ADR-4, ADR-9, ADR-10, ADR-11]`
- `mockups.html` G2–G10
- Code:
  - `src/workspace/renderKanban.ts`
  - `src/workspace/interactionHandler.ts`
  - `src/tags/TagChangeModal.ts` (modal pattern)

**Key Decisions**:
- **ADR-2:**
  - Columns carry `data-sf-col-key`, and cards carry `data-sf-card-col`.
  - Status columns keep `data-sf-status`, so the CSS and live helpers keep working.
- **ADR-4:** a "New chapter" target makes the strategy return `[]` and call
  `deps.promptNewChapter(scene, suggested, existing)`.
- **ADR-9:**
  - `renderCard` takes `groupBy`.
  - Under pov, it uses `cardPeople(…, { omitPov: true })`.
  - Under location, it draws no 📍 line.
  - `cardAnnouncement` is untouched.
- **ADR-10 / ADR-11:** the hooks are optional, so the Timeline's strategies are unaffected.

**Dependencies**:
- Phase 1 (`BoardColumn`, `placeInColumn`, `cardPeople` with `omitPov`, `commitMany` removal).

---

## Tasks

This phase draws any grouping's columns and turns drops and key moves into the right writes.

- [x] **T2.1 Interaction handler: describeKeyMove, onDragOver, onDragEnd** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: ADR-10, ADR-11 and the handler's pointer, keyboard and flush paths.
  2. Test (`interactionHandler` tests):
     - **`describeKeyMove`:**
       - when a strategy provides it, its text is announced after a successful key flush;
       - when it is absent, today's `Updated …: key=value` text is announced;
       - a failed write announces nothing;
       - a pointer drop never announces.
     - **`onDragOver` / `onDragEnd`:**
       - `onDragOver` is called with the element under the pointer only while a drag is armed (not
         below the threshold);
       - `onDragEnd` is called once on drop and once on cancel.
  3. Implement: optional members on `Draggable` and their calls in `interactionHandler.ts`.
  4. Validate: unit tests; the existing handler, Timeline and Kanban tests stay green. Mutation-check:
     announce on a failed write; call `onDragOver` before the drag is armed.
  5. Success: the hooks for P6 and P7 exist without coupling the handler to columns
     `[ref: PRD/F3 AC-7; SDD/ADR-10, ADR-11]`.

- [x] **T2.2 renderKanban draws BoardColumns (columns, cards, K7)** `[activity: frontend-ui]`

  1. Prime:
     - `mockups.html` G2, G3, G4, G6 and G7;
     - the UX section, ADR-2 and ADR-9;
     - `renderKanban` and `renderCard`.
  2. Test (`renderKanban*.test.ts`):
     - **Status grouping:** the DOM matches today: the same classes, dots, labels, counts and
       `data-sf-status`. The only addition is an empty "No status" column with the hint "Drop here to
       clear the status".
     - **Act grouping:**
       - headers carry `data-sf-col-key`, with no dot (P4);
       - a "new" column `sf-kb-col--new` reads "+ New act";
       - a "none" column `sf-kb-col--neutral` reads "No act".
     - **Unresolved column:** `sf-kb-col-label--unresolved`, with the title "No note with this name yet".
     - **Chapter header label:** follows P5.
     - **Cards:**
       - cards carry `data-sf-card-col`;
       - under pov, no POV pill and up to three other pills;
       - under location, no `.sf-kb-card-loc`;
       - under status, act and chapter, the spec 018 card;
       - `aria-label` keeps the POV and the location in every grouping.
  3. Implement:
     - Change the signature to `renderKanban(host, columns, groupBy, deps, handler)`.
     - Draw the columns from `BoardColumn`, and pass `groupBy` to `renderCard` / `renderCardFields`.
  4. Validate: unit tests; the existing card-field tests stay green after re-pointing. Mutation-check:
     drop the K7 condition; remove the empty hint; omit `data-sf-status` on status columns.
  5. Success: the columns and cards match G2–G7
     `[ref: PRD/F2 AC-1..8; PRD/F4 AC-3; PRD/F5 AC-1..4]`.

- [x] **T2.3 makeBoardDraggable: drops, keys, New act/chapter, outline** `[activity: frontend-ui]`

  1. Prime:
     - the SDD "what a drop writes" example and the Runtime View;
     - ADR-4, ADR-8, ADR-10 and ADR-11;
     - the `bindCard` renumber path, which is replaced by `placeInColumn`.
  2. Test:
     - **Drops:**
       - a drop into another value column → `[field = toFrontmatter(value), order]`;
       - a drop into "none" → `[field: undefined, order]`;
       - a drop into "new" under act → `act = max+1`;
       - a drop into "new" under chapter → `[]`, and `promptNewChapter` is called with the suggestion
         ("7" for numbers, "" otherwise) and the existing chapters;
       - a same-column drop → only `order`, or `[]` when the card does not move;
       - siblings are renumbered through `deps.renumber` inside the gesture group;
       - a drop on a card or header without arming writes nothing.
     - **Keys:**
       - ←/→ walk the model columns, including "new" and "none";
       - ← from the first column does nothing;
       - → onto "New chapter" opens the prompt.
     - **`describeKeyMove`:**
       - `Moved <title> to <label>, position i of n`;
       - removal → `Moved <title> to No POV`.
     - **Outline:**
       - `onDragOver` sets `sf-kb-col--over` on the column (or the "new" target) under the pointer and
         clears it from the previous one;
       - `onDragEnd` clears it.
     - **Order:** no order arithmetic remains in `renderKanban.ts`, only `placeInColumn` calls. Check
       this with `rg -n "insertOrder|\* 10" src/workspace/renderKanban.ts`.
  3. Implement: `makeBoardDraggable(row, columns, groupBy, deps)` in `renderKanban.ts`, replacing
     `makeKanbanDraggable` and the status-only `bindCard` callback.
  4. Validate: unit tests; `test/integration/anvilKanbanDrag.test.ts` stays green for status.
     Mutation-check:
     - write an empty value instead of `undefined`;
     - resolve the target from the label;
     - skip renumbering;
     - announce key=value;
     - leave the outline on after the drop.
  5. Success: every grouping's drops and key moves write correctly and announce clearly
     `[ref: PRD/F3 AC-1..8; PRD/F4 AC-1, AC-2; mockups P6, P7; SDD/ADR-8]`.

- [x] **T2.4 ChapterNameModal** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `mockups.html` G5a–G5c; ADR-4; the `TagChangeModal` pattern.
  2. Test (`test/workspace/ChapterNameModal.test.ts`):
     - **G5a:** prefilled and selected, Enter or Create → `onCreate("7")`.
     - **G5b:** empty when there is no suggestion; Create is disabled until text is typed, and an
       all-whitespace name is refused.
     - **G5c:** an existing name shows "Chapter 3 already exists. The scene joins it." and the button
       "Move to chapter 3".
     - **Closing:** Esc and Cancel → no callback. The modal closes after Create.
  3. Implement: `src/workspace/ChapterNameModal.ts`. It extends `Modal`, its text follows G5, and it
     writes nothing itself (the callback writes).
  4. Validate: unit tests; lint (obsidianmd sentence case). Mutation-check: allow an empty name; call
     back on Esc.
  5. Success: a "New chapter" drop asks for the name and writes only on confirm `[ref: PRD/F4 AC-2]`.

- [x] **T2.5 Phase validation** `[activity: validate]`

  - Run all Phase 2 tests, typecheck, typecheck:test and lint.
  - Compare the rendered DOM against G2–G10, and raise any divergence before going on (CON-3).

---
title: "Phase 2: The card and the +N list"
status: in_progress
version: "1.0"
phase: 2
---

# Phase 2: The card and the +N list

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Building Block View; lines: 232-273]`
- `[ref: SDD/Internal API Changes (fieldLink, hiddenNamesList, KanbanDeps); lines: 274-378]`
- `[ref: SDD/Runtime View + Error Handling; lines: 444-491]`
- `[ref: SDD/User Interface & UX; lines: 524-540]`
- `[ref: SDD/Architecture Decisions ADR-3, ADR-4, ADR-5, name-click rule; lines: 552-604]`
- `mockups.html` K1–K6, K8–K11, K4d (signed off; K7 is #4, not built)
- `src/workspace/renderKanban.ts` (`renderCard` l.325-356, `KanbanDeps` l.77), `renderTimeline.ts`
  (`fieldLink` l.39-47), `renderShared.ts`, `interactionHandler.ts` (l.200-205, l.342),
  `src/anvil/AnvilView.ts` (`_renderKanban` l.1315, click router l.558, l.1472-1490), `styles.css`
  (`.sf-kb-card*` l.3191-3260, `.sf-kb-board` l.3120, `.sf-zoom-*` l.3640, touch block l.4650)

**Key Decisions**:
- ADR-3: one `fieldLink` in `renderShared` with `tabStop` (default true) and `unresolvedTitle`; Timeline
  output unchanged.
- ADR-4: touch is CSS only — names `pointer-events: none` under `body.is-mobile` and `(hover: none)`.
- ADR-5: `+N` list mounted `position: fixed` in `KanbanDeps.popoverHost` (the Anvil `contentEl`); opens on
  mouse `pointerenter`; closes after 150 ms grace, on Esc, on a click in it, at every board render.
- P5: `+N` carries no `data-sf-link` — its click is the card body's (inspect).
- Name clicks go through the existing Anvil router and follow `linkClickAction`.

**Dependencies**:
- Phase 1 (T1.1–T1.3).

---

## Tasks

Draws the new card lines and the hover list, and makes them behave on desktop, keyboard and touch.

- [x] **T2.1 fieldLink shared with options** `[activity: frontend-ui]`

  1. Prime: ADR-3; `renderTimeline.fieldLink` and its tests
  2. Test: resolved → `data-sf-link`, `role=link`, `tabindex=0` by default; `tabStop:false` → no `tabindex`;
     unresolved → no marker, `title` = `unresolvedTitle` when given; existing Timeline tests unchanged and green.
  3. Implement: move `fieldLink` to `renderShared.ts` with `FieldLinkOptions`; Timeline imports it.
  4. Validate: workspace render suites; mutation-check (`tabStop` ignored → test fails).
  5. Success: `[ref: PRD/F4 AC-2, AC-5]`; Timeline unchanged `[ref: SDD/Implementation Boundaries]`

- [x] **T2.2 Card content and accessible name** `[activity: frontend-ui]`

  1. Prime: mockups K1–K5, K8, K11; SDD UI & UX (line order, classes)
  2. Test (jsdom, `renderKanban`): line order title → subtitle → pills → location → meta; subtitle element
     with `title` = full text, absent when ""; pills `POV: ` prefix + `linkText`, one per shown person,
     `+N` (`.sf-kb-card-more`, no `data-sf-link`) when hidden; unresolved pill class + tooltip, no marker;
     location `.sf-kb-card-loc` after pills, absent when null; names carry no `tabindex`; long names get
     `title`; `aria-label` = `cardAnnouncement`; empty scene → DOM equal to today's card; existing
     attributes (`data-sf-card-*`, title link, meta) unchanged; drag from a name does not arm
     (`interactionHandler` guard) and a click on `+N` resolves to card body.
  3. Implement: `renderCard` in `renderKanban.ts`; card CSS in `styles.css` (subtitle clamp, pills,
     unresolved pill, location 📍, `+N`), Obsidian variables only.
  4. Validate: unit tests; stylelint; mutation-check (swap line order; drop `+N`; put `tabindex` on names).
  5. Success: `[ref: PRD/F1 AC-1..AC-3]`, `[ref: PRD/F2 AC-1, AC-2, AC-3, AC-5, AC-6]`, `[ref: PRD/F3 AC-1, AC-2]`,
     `[ref: PRD/F4 AC-2, AC-3, AC-5]`, `[ref: PRD/F5 AC-1..AC-3]`, `[ref: PRD/F6 AC-1, AC-2]`

- [x] **T2.3 The +N hover list** `[activity: frontend-ui]`

  1. Prime: mockup K4d; ADR-5; SDD Runtime View and Error Handling
  2. Test (jsdom, `hiddenNamesList`): mouse `pointerenter` on `+N` opens one list in the host with one name
     per hidden person (`fieldLink`, resolved links / muted unresolved); `pointerType` touch or pen does not
     open; leaving `+N` and the list closes after the grace (fake timers), moving into the list keeps it;
     Esc closes (listener on the anchor's document, removed on close); a click on a name closes the list
     and the click reaches the host (router); `closeHiddenNames(host)` removes an open list; a second
     open replaces the first; no `popoverHost` → no list; `renderKanban` closes an open list on render;
     AnvilView passes its `contentEl`; an AnvilView test clicks a list name and sees the name outcome
     (drill by default), with no write.
  3. Implement: `src/workspace/hiddenNamesList.ts`; `KanbanDeps.popoverHost`; call in `renderCard` /
     `renderKanban`; `AnvilView._renderKanban` passes `this.contentEl`; list CSS (`position: fixed`,
     popover look per K4d, flips above when space below is short, left clamped to the window).
  4. Validate: unit tests; mutation-check (no grace → moving into the list closes; Esc listener left
     attached; open on touch).
  5. Success: `[ref: PRD/F2 AC-4]`; `[ref: PRD/F4 AC-1]` for list names

- [ ] **T2.4 Touch rules** `[activity: frontend-ui]`

  1. Prime: mockup K9; ADR-4; spec 017 touch block (`styles.css` l.4650) and `test/styles/chipTouchStyles.test.ts`
  2. Test: a CSS rule test asserts `body.is-mobile` and `@media (hover: none)` blocks set
     `pointer-events: none` and non-link colour on Kanban names and K9 sizes on the card.
  3. Implement: `styles.css` touch block for the Kanban card.
  4. Validate: stylelint; mutation-check (key rules on `body.is-phone` → test fails).
  5. Success: `[ref: PRD/F4 AC-4]`

- [ ] **T2.5 Phase Validation** `[activity: validate]`

  - Run all Phase 2 tests and the full suite; build; lint; typecheck. Drift check against the SDD and
    the signed-off mockups (classes, line order, P1–P5).

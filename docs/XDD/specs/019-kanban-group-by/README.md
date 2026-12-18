# Specification: 019-kanban-group-by

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-17 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-18 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-17 |
| solution.md | completed | ADR-1..12 confirmed 2026-12-17 |
| research.md | completed | Storyline BoardView + our Board code |
| plan/ | completed | Incremental tier: 4 phases, 19 tasks |
| mockups.html | completed | Signed off 2026-12-17 (G1–G12; P1–P7 as recommended) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-17 | Spec scaffolded for #4 | User picked #4 after spec 018 (#33) and #105 merged. Part of epic #24 (Storyline fidelity). UI change, so mockups need sign-off before code. Card rule K7a/K7b (former spec 018 F7) moves here. |
| 2026-12-17 | Research done (research.md) | Storyline: Act default, Act/Chapter/Status/POV + custom dropdown fields, columns from used values, drop writes the field, one global `lastBoardGroupBy`, card unchanged by grouping. Ours: `kanbanModel` status-only, column label doubles as the status value, swimlane key held in memory only. |
| 2026-12-17 | Groupings: Status, Act, Chapter, POV, Location | User decision. Plotline (multi-value) and custom FileClass Select fields stay out of this spec. Chapter needs `chapter` mapped into `SceneRow`. |
| 2026-12-17 | Drop writes the grouped field; "No …" removes the key | User decision. The drop writes act / chapter / pov / location (+ `order`). A drop into a "No …" column deletes the key, which also fixes today's `status: ""` quirk. **Deviation from Storyline**, whose "No Status" writes `'no status'` and whose "No Act" leaves `act` unchanged. |
| 2026-12-17 | Grouping remembered per scope, persisted | User decision. Stored in the plugin data (operational state, allowed by the invariant). **Deviation from Storyline**, which keeps one global value. |
| 2026-12-17 | Default grouping: Status | User decision. Existing boards stay as they are. **Deviation from Storyline** (default Act). |
| 2026-12-17 | POV/location columns include in-scope entities with no scenes | User decision: otherwise a new POV or location could never be given by drag. **Deviation from Storyline** (used values only). |
| 2026-12-17 | Act/Chapter: used values + one "new" drop target | User decision. There is no project acts/chapters list to draw empty columns from. |
| 2026-12-17 | K7 hides the field on the card only; the announcement keeps it | User decision: a focused card's announcement does not read the column header. |
| 2026-12-17 | Column headers show a card count | User decision, as Storyline. Code check while drawing the mockups: `renderKanban` already draws `sf-kb-col-count`, so every grouping keeps it and nothing is new. |
| 2026-12-17 | "New chapter" asks for the name | User decision. Chapters are free text, so a drop opens a prompt (prefilled with the next number when chapters are numbers); the write happens only on confirm, cancel writes nothing. "New act" writes highest act + 1 without a prompt. |
| 2026-12-17 | Empty "No …" columns are always shown | User decision: otherwise a field could never be cleared by drag. **Deviation from Storyline**, which hides an empty "No Act". "No status" therefore also shows when empty. |
| 2026-12-17 | PRD approved; mockups next | User approved requirements.md (Must F1–F4, Should F5 = K7). Mockups before the SDD, as in spec 018. |
| 2026-12-17 | Mockups signed off | User approved G1–G12. P1 control on the left in the Board's own bar; P2 visible "Group by" label; P3 "New act"/"New chapter" as a narrow dashed column of its own; P4 no dot or icon outside Status; P5 "Chapter N" for values starting with a digit, others as written; P6 keyboard moves announce "Moved X to <column>, position i of n" for every grouping (replaces "Updated …: key=value"); P7 the column under the pointer is outlined while dragging. |
| 2026-12-17 | Longform must be considered (ADR-0004) | User condition at sign-off: changes that need a Longform change must take Longform into account. Check: no Longform code exists yet (#3 open). ADR-0004 §5 sends #4's order writes to `longform.scenes` when the integration is on. Therefore: the Board writes `order` in this spec, through **one** order-write path that #3 can redirect; act/chapter/pov/location are not Longform's and need no change. Noted on #3: a within-column position on a grouped board (e.g. by POV) is not a manuscript position, and chapters may map to Longform's nested scenes. |
| 2026-12-17 | SDD: ADR-1..12 confirmed | ADR-1 grouping table + `boardModel` (replaces `kanbanModel`); ADR-2 `data-sf-col-key`, `data-sf-status` kept on status columns; ADR-3 `commitMany` removes a key for `value: undefined`; ADR-4 "New chapter" prompt outside the handler, own undo group; ADR-5 `settings.boardGroupBy` per scope (status not stored); ADR-6 `resolveEntityScope(kind)`; ADR-7 `SceneRow.chapter` + `actText`; ADR-8 `placeInColumn` + `renumber` as the only order seams (Longform); ADR-9 K7 via `groupBy` + `cardPeople({omitPov})`; ADR-10 `describeKeyMove`; ADR-11 `onDragOver`/`onDragEnd`; ADR-12 Board bar like the Timeline bar. |
| 2026-12-17 | Decomposition tier: Incremental | Classifier recommended Incremental (3 new components: boardGrouping, placeInColumn, ChapterNameModal; 4 Must features, ~31 acceptance criteria). Accepted. |
| 2026-12-17 | Model tier: hard | Classifier recommended hard (novel_pattern=true: grouping table, key removal via commitMany; high_risks=1; adr_count=12). Accepted. |
| 2026-12-17 | Plan written | 4 phases: model/order/writer (T1.1–T1.7), rendering/interaction (T2.1–T2.5), Anvil wiring/persistence/styles (T3.1–T3.4), docs/integration/live (T4.1–T4.4). All 31 PRD acceptance criteria traced in plan/README.md. |
| 2026-12-17 | T1.2: `groupField(groupBy, value?)`; text act label "Act II" | Found by the T1.2 implementer: a drop into a text-act column ("II") would write a string into a number-typed field, which `commitMany` refuses. `groupField` takes the column value; a text act gets a text spec. SDD Internal API updated. A text act column is labelled "Act <text>" without a beat suffix (not specified before). "No status" keeps today's faint dot under Status (CON-4 parity). |
| 2026-12-17 | T1.3: `placeInColumn` renumbers around null, zero and fractional orders | Code review found that null-order neighbours and an order-0 first card produced wrong or duplicate orders (also true of today's Board code); frontmatter `order` may be fractional. `placeInColumn` renumbers whenever the result would not lie strictly between its neighbours or a null-order card precedes the slot. Property test over 2000 seeded columns. SDD ADR-8 + gotcha updated. |
| 2026-12-17 | Phase 1 drift check: Needs Attention → spec updated | 0 FAIL, 11 WARN, mostly SDD text behind approved code choices (GROUPINGS/STATUS_VOCAB/ScopedEntityKind in the interface block, null-last card order, same-name columns, placement rules). User chose: update the spec. |
| 2026-12-17 | A whole-number string act (`act: "2"`) joins numeric act 2 on the Board | User decision (drift #2). Coerced in the act grouping only; mapper and Timeline unchanged. "II", "2.5" stay text columns. |
| 2026-12-18 | Phase 2 drift check: SDD synced | `BoardColumn.labelParts` and `GroupingSpec.labelParts`; `ChapterNameModal` constructor; `renumber` required; draggable hook guarantees (`finally`, fallback text, no `onDragEnd` on destroy); drop-onto-itself guard and the "New chapter" suggestion; key-move announcement rules; "Drop a scene here"; outline on the card area; "No status" card attributes; ADR-8/CON-5 write paths. |
| 2026-12-18 | Act header beat is its own span via `BoardColumn.labelParts` | Mockups G3/G12 show the beat styled apart from the head. Found in the T2.2 spec review. `label` stays the full text. |
| 2026-12-18 | "Drop a scene here" capitalised | The mockup shows lowercase; the obsidianmd lint rule requires sentence case. Mockup deviation recorded. |
| 2026-12-18 | Key-move announcements: new act label, removal without position, append at end | A key move into "New act" announces the new act's label ("Moved X to Act 3, position 1 of 1"), not "New act". A removal reads "Moved X to No POV". Key moves append at the end of the column. |
| 2026-12-18 | Key move onto "New chapter" announces nothing | User decision: the dialog opening and taking focus is the feedback. P6 covered only the act case. |
| 2026-12-18 | Hover hint on "+ New act" shows the would-be act label | User decision: build as G9a shows ("Act 3"). Reverts on leave, drop and cancel. |
| 2026-12-18 | Drop outline on the card area, as in G8a | User decision. `sf-kb-col--over` stays on the whole column; the styles (T3.3) outline `.sf-kb-col--over .sf-kb-col-body`. |
| 2026-12-18 | `KanbanDeps.renumber` is required | User decision: ADR-8 forbids ties, and an absent hook could leave them. |
| 2026-12-18 | Longform seam has three parts | `placeInColumn` (the value), `renumber` (siblings) and the moved card's own `order` CommitEntry flushed by the handler through `_writeCard`. The issue #3 note is amended; #3 must redirect all three. |
| 2026-12-18 | T3.3: "No …" columns drawn as in G2, cards at full opacity | Mockup G2/G4 draw the neutral column always dashed and transparent with no opacity. The old spec 007 `opacity: 0.75` on `.sf-kb-col--neutral` is removed, so cards in "No status" no longer show faded. The plan's "dashed when empty" was narrower than the mockup; the mockup wins. |
| 2026-12-18 | T3.3: unresolved column label is faint italic | The plan said "muted"; mockups.html:90 uses the faint colour, which the signed-off mockup wins. |
| 2026-12-18 | T3.3: the "Group by" bar label gets class `sf-ws-kbbar-label` | The SDD gives the label span only an id; G1 styles it (11px, muted), so T3.2 adds the class. New-target hover tint uses `hsla(var(--interactive-accent-hsl), 0.1)` instead of the mockup's fixed rgba, so the light theme follows (G12); check in the live run. |
| 2026-12-18 | Phase 3 drift check: SDD synced | CON-4 and UX: "No status" drawn as in G2 (fourth visible Status change); New chapter flow (column recomputed at Create, card first); bar label class and per-view id; `getGroupBy` own-key read; `GroupingSpec.needs`; `renumberTracked` in ADR-8, CON-5 and Error Handling; UX styles (faint italic, hover tint, hints); `STATUS_VOCAB` duplicate resolved. |
| 2026-12-18 | New chapter write: card first, siblings only on success; column recomputed at Create | User decision. A failed card write writes nothing, not even sibling orders. The column comes from the current rows, not the columns captured when the dialog opened. |
| 2026-12-18 | "+ New …" hint upright, as in G3 | Drift finding; fixed in code. The "No …" hint stays italic. |
| 2026-12-18 | Entity lists resolved only for the grouping that needs them | T3.2 quality review. `GroupingSpec.needs` names the list; `_renderKanban` passes `[]` for the other. |
| 2026-12-18 | `renumberTracked`: one sibling-write path and one warning | T3.2 quality review. The drag strategy and `_writeNewChapter` share it. |
| 2026-12-18 | Bar label id unique per view; `getGroupBy` reads own keys; a no-op chapter confirm writes nothing | Several Anvils must not share a label id; a scope key like "constructor" must not read a prototype member; confirming the chapter a scene already holds at the same slot adds no undo step. |
| 2026-12-18 | New chapter dialog label vs. write | The "Move to chapter N" label reflects the chapters at open time; the write recomputes the column at Create. If a scene joins that chapter while the dialog is open, the button reads "Create" but the scene still joins the existing chapter. Follows from the recompute-at-confirm decision; recorded per the spec 019 spec review. |
| 2026-12-18 | An empty scope shows only "No scenes in scope." | User decision. Found by the T4.1 integration tests: spec 007 requires an empty-state message, never a blank board (007 requirements.md:132), but the Board has always drawn empty columns because the model always returns them. With no scene in scope the Board now shows only the message; once any scene is in scope every column draws as before, including the always-shown "No …" columns. The 019 mockups had no state for an empty scope. |
| 2026-12-18 | "+ New act" is max numeric act + 1 | Existing behaviour, accepted. The new act value is the largest numeric act in scope plus one, so a fractional act (2.5) yields 3.5. |
| 2026-12-18 | POV and location columns are keyed by the link's note name | Existing behaviour, accepted. Two notes with the same basename share one column (cf. the Phase 1 "same-name columns" drift item). |
| 2026-12-18 | Implementation complete | Branch spec/019-kanban-group-by (PR pending): Board Group by status/act/chapter/POV/location per scope, placeInColumn order seam, ChapterNameModal, styles; 336 files / 6851 tests green; live journey green on macOS 2026-12-18 |

## Context

Issue #4: the Board groups only by `status` (`kanbanModel(rows, STATUS_VOCAB)` in `AnvilView._renderKanban`), with drag → `status`+`order` write-back. Storyline's Board has a Group by: Act (default) | Chapter | Status | POV, plus the user's own dropdown/multi-select scene fields (`BoardView.ts`, setting `lastBoardGroupBy`); a drop into another column writes that field.

Scope to refine: which groupings we take, a grouping strategy in place of the status-only model, the choice remembered per scope (like the Timeline swimlane key, ADR-20), what a drop writes per grouping or whether a grouping is read-only (acts are derived from beat/position), and the card rule from spec 018 (grouped by POV → no `POV:` pill; grouped by location → no 📍 line; mockups K7a/K7b in `../018-kanban-card-fields/mockups.html`).

---
*This file is managed by the xdd-meta skill.*

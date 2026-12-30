# Specification: 021-visible-columns-lanes

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-28 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-30 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-29: 12 features (10 Must, 1 Should, 1 Could), 74 acceptance criteria; reviewed and revised once |
| solution.md | completed | Approved 2026-12-29: ADR-1–6 confirmed; one review round applied |
| mockups.html | completed | Signed off 2026-12-29: C1–C10, T1, P1–P3, L1, S1; P1–P12 as recommended |
| plan/ | completed | 2026-12-29: 6 phases, 29 tasks (23 + 6 validations, 12 parallel); validated, fixes applied |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-28 | Spec scaffolded for #147 (#15 part 2) | Spec 020 moved visible columns/lanes and the Plotgrid/Plotlines bars to a follow-up spec (020 decision 2026-12-21) |
| 2026-12-29 | Research: Agent Team mode, four perspectives (requirements, technical, integration, UX) | Findings in `research.md`; security/performance skipped (display-only operational state) |
| 2026-12-29 | "Bars" = control bars for Plotgrid and Plotlines, hosting the new control | All four researchers' reading; the word appears only in spec 020's notes. Not a feature of its own |
| 2026-12-29 | Scope: hide, collapse and reorder in all four views (Board, Timeline, Plotgrid, Plotlines) | User choice over the recommended hide-only + Board collapse; one shared checklist control |
| 2026-12-29 | Status columns are never reordered in the plugin; reorder applies to every other grouping | Spec 020: the FileClass is the only place the stage order is kept; a second order would diverge from the Navigator tally and "counts as written from" |
| 2026-12-29 | Hide, collapse and order are saved per scope and per grouping in data.json; defaults are not stored | Spec 019/020 precedent (`boardGroupBy`, `timelineSwimlaneBy`); display-only operational state, never in frontmatter, never in the undo journal |
| 2026-12-29 | "No …" and "+ New" columns stay fixed; unknown-stage columns can be hidden; the last visible column cannot be hidden | Keeps clearing a field by drag (spec 019) and creating a group always reachable |
| 2026-12-29 | Each plotline view (Timeline lanes, Plotgrid columns, Plotlines groups) keeps its own choices | Simpler to reason about; one checklist per view |
| 2026-12-29 | Timeline gets "Character" as a swimlane key in 021 | User choice; closes the gap to Storyline's lane options (POV, character, location, plotline) |
| 2026-12-29 | Hiding/reordering columns is our extension: Storyline has none | Recorded deviation (reference model); Storyline README read, source not |
| 2026-12-29 | Grouping by other FileClass Select fields filed as #148, outside 021 | #124 is card fields, not grouping; the work had no owner |
| 2026-12-29 | Collapse: new collapse-to-strip on the Board; the existing Timeline and Plotlines section collapse is now saved per scope too; no Plotgrid collapse | PRD review: a collapsed Plotgrid column is hiding by another name; today's collapse (CollapseStore) lasts only until the Anvil closes |
| 2026-12-29 | Kept from the research: Board column header menu (Should), "Reset all view layouts" in settings (Could), the last-visible rule in every view | User confirmed after the PRD review flagged them as research-derived |
| 2026-12-29 | PRD approved; next phase SDD | User approval after one review round (89 → 74 ACs, two factual fixes) |
| 2026-12-29 | SDD ADR-4, ADR-5, ADR-6 confirmed (ADR-1 to ADR-3 confirmed earlier) | ADR-4: layout keys are the model's keys, `unknown:` prefix for unknown-stage columns, grouping level; ADR-5: Anvil section collapse moves to the layout record, `CollapseStore` stays for the Navigator; ADR-6: collapsed Board column is a card-less strip that stays a drop target, drops announced |
| 2026-12-29 | PRD corrected: fixed Board order is "+ New ..." then "No ..." (spec 019 order) | The SDD found the PRD sentence contradicted the code and spec 019; behaviour is kept |
| 2026-12-29 | PRD corrected: the "1 hidden column, 0 scenes" chip example removed | It contradicted F5-2 (no chip when hidden columns hold no scenes) |
| 2026-12-29 | PRD corrected: F1-8 reads "visible item that can be hidden" (neutral lane, "Unassigned" count) | A tail item is hideable, so the last-visible rule must count it |
| 2026-12-29 | PRD corrected: F1-10 says the panel lists the items the view still has (Status stage columns with 0 scenes) | The Board grouped by Status is never itemless |
| 2026-12-29 | SDD approved; mockups next, before the plan | User choice: mockup sign-off gates the plan and all code |
| 2026-12-29 | Mockups signed off: all states, open points P1–P12 as recommended | User sign-off; the implementation builds what was signed off |
| 2026-12-29 | Decomposition tier: Incremental | Classifier recommended Incremental (10 Must features, 6 new components, 74 ACs). Accepted. |
| 2026-12-29 | Model tier: hard | Classifier recommended hard (3 High-impact risks, 6 ADRs; no new pattern listed, novel_pattern=false). Accepted. |
| 2026-12-29 | Mockups corrected after sign-off: end rows "No characters"/"Unassigned" not movable (T1a, P2); phone sheet returns focus to the button (C10b); AC numbering | Planner found mockup/PRD contradictions; user chose the PRD and SDD side for both |
| 2026-12-29 | Plan written and validated (PASS with warnings; fixes applied) | 74 ACs traced; F4-9 rename tests added; ready for /implement 021 |
| 2026-12-29 | T1.2: `LaidItem` gains `collapsible: boolean` (set by `applyLayout`, default true) | `toggleCollapsed(layout, laid, key)` has no other way to refuse a non-collapsible item ("+ New"); additive interface change |
| 2026-12-29 | T2.1: `sceneMapper.resolveLink` strips a `#heading`/`#^block` before `getFirstLinkpathDest` (pov, location, characters, plotlines) | Required for `[[Ada#Intro]]` → Ada (T2.1); `getFirstLinkpathDest` takes a linkpath without subpath, so such links were unresolved before. Small fix outside the SDD file list |
| 2026-12-29 | T2.2: `PanelItem.position`/`of` optional (absent for Status, tail and fixed rows) | The task says those rows have no position; the SDD typed them as required numbers |
| 2026-12-29 | T2.2: `ColumnMenuCaps` reading — `canHide` false without `whyNotHide` = Hide absent (fixed); with a reason = Hide disabled, reason in the title (last shown) | One producer for both cases; T3.3 must read it this way |
| 2026-12-29 | T2.2: panel label "+ New act" (model label "New act", the renderer draws the "+ ") | Matches mockup C6 |
| 2026-12-29 | T2.2: announcement texts the SDD left open — "Column outline shown", "All columns shown", "<label> collapsed/expanded", "Column revised hidden" (no scenes), "At least one stays visible"; view titles/nouns in `VIEW_TEXT` | Consistent with the specified texts ("Column outline hidden, 3 scenes stay in it", "Act 2 moved to position 1 of 4", "Layout reset") |
| 2026-12-29 | T2.2 review fix: `LaidBoard` carries `laid: Laid<BoardColumn>`; `columnCaps(laid, key, layout)` drops `groupBy` and reads `laid.reorderable` | Callers (T3.3, T4.1) get the laid object from `boardLayout` instead of rebuilding the subject; one source for reorderability. Signature differs from the SDD |
| 2026-12-29 | T2.3: `LaidLanes`, `LaidPlotgrid`, `LaidGroups` also carry `laid` | Same reason as `LaidBoard` (panel actions need it; Plotlines reads collapse from `laid.items`) |
| 2026-12-29 | T2.1: an unresolved link's stored name drops its `#heading` (`[[Ghost#x]]` → "Ghost") | Follows from the `resolveLink` strip; consistent naming for unresolved lanes |
| 2026-12-29 | T3.2: Reset layout on a default layout is `aria-disabled` (described by "Nothing to reset"), not native `disabled` | Keeps focus on the button right after a reset; same pattern as the end Up/Down buttons (F6-1) |
| 2026-12-29 | T3.2: end Up/Down carry the title "Already first" / "Already last"; a row's checkbox name includes its flag ("Salt Pact, unresolved, 1 scene, shown"); panel root `role="dialog"` with `aria-labelledby`, no `aria-modal` | The SDD asked for a named reason without text; the flag would otherwise be hidden from screen readers; non-modal per ADR-3 |
| 2026-12-29 | T3.2: phone scrim closes on `click`, not `pointerdown` | A `pointerdown` close lets the tap's click land on the card underneath |
| 2026-12-29 | T4.1: strip name uses the column label as is ("draft, collapsed, 3 scenes. Expand"; unknown: "outline · not in the list, collapsed, 2 scenes. Expand"); `allHidden` draws the note instead of the chip (C7b); names "Collapse <label>" / "Options for <label>" for the header buttons | Same casing as `ANNOUNCE` and the panel rows; the SDD named no accessible names for the header buttons |
| 2026-12-29 | T4.1: the strip count is `column.scenes.length`, as the column header | A scene sits in exactly one Board column, so it equals the distinct count (Rule 9) |
| 2026-12-29 | SDD W2 corrected: a drop on an empty collapsed column writes `order = 10`, not 1 | `placeInColumn` (unchanged, CON-5) uses STEP 10 for an empty column; found in T4.2 |
| 2026-12-29 | T4.2 (T4.1 nit): a collapsed strip only gets a click listener when layout deps are wired; without them it is only a drop target | Avoids a button that does nothing |
| 2026-12-29 | T4.6: the layout note class is `.sf-lp-note` (as `renderLayoutNote` emits), not `.sf-ws-layout-note`; SDD updated | One name for one element |
| 2026-12-29 | T4.6: touch rules mirrored under `@media (hover: none)`; header tools drawn 32 px with a 44 px `::before` hit area; panel checkbox drawn 24 px with a 44 px tap area from the row label | Spec 018 ADR-4 rule (twin rules); honours both mockup C10a/C10b sizes and the SDD's 44 px targets |
| 2026-12-29 | T5.2: the Timeline bar draws a visible "Group swimlanes by" label, dimmed with the select in Rail mode | Mockups T1a/T1b (gate) show it; the code had only an aria-label |
| 2026-12-29 | Phase 5 drift: SDD Interface/Integration/Primary Flow text said layouts save through `saveSettings` and gave a short Notice text; corrected to `_saveLayouts → dataFile.update` and the full Error Handling Notice | Error Handling and the phase-5 Key Decisions were binding; the code follows them |
| 2026-12-29 | Phase 5: no focus restore after the Board chevron/strip or the settings row's return to its first state; deferred to a follow-up | The spec has no focus rule for these; review and drift check classed it as a spec gap |
| 2026-12-29 | T6.1 review: SDD strategy/DOM wording corrected — a held card's strategy is frozen at arm and may lag the DOM; the lag only refuses a drop (a column shown while held stays refused), never writes into a hidden or refused column | Observed and pinned by the integration drop matrix; the PRD edge case only requires no write where a column is no longer drawn |
| 2026-12-29 | T6.1 review: CON-6 lists the visible "Group swimlanes by" label as a fourth parity addition | Added in T5.2 per mockups T1a/T1b; the parity test allows it |
| 2026-12-29 | T6.1 review: PRD F11 wording — the header menu offers Collapse; a collapsed column is a one-button strip without "…" and expands by activation (F7-2), so there is no menu Expand | Matches mockups C4a/C4b and F10-3; the PRD's "(or Expand)" was unreachable |
| 2026-12-29 | T6.4: `boardColumnMenu` keeps its Expand branch for a collapsed column although no UI path reaches it (a collapsed column is a one-button strip); left in place, follow-up | Harmless and unit-tested; removing it is a code change after review, not in 021's scope |
| 2026-12-29 | T6.4: plan README trace table now names tests (74/74 ACs) and the mutation table carries every result from the commit bodies; T2.2 "tail row given move buttons" and T4.5 "isCollapsed from the old store" were not run as named (nearest kills recorded) | Spec 020 trace format; gaps stated, not hidden |
| 2026-12-30 | T6.2: host live run green, 6/6 (desktop and phone emulation, Obsidian 1.15.0) after three test-only fixes (63541d7, a07721c) | The first runs failed in the test, not the plugin: the Anvil was behind a Markdown tab, a phone tap hit an off-screen chevron, bare mockup ids (C3, S1) were refused, and Settings redraws once after its first open (SettingsTab.refreshSummaries → update()) and discarded the open confirm step. The test now waits for the row to settle and logs any redraw; the redraw itself is a follow-up (low priority: tens of ms, but it wipes every row's open state) |
| 2026-12-30 | T6.4: final validation green | npm test 365 files / 7842 tests, lint, typecheck, typecheck:test, typecheck:mock and build all exit 0; traces 74/74 and the mutation table unchanged since 86b0f75 |
| 2026-12-30 | Implementation complete | Branch spec/021-visible-columns-lanes (spec + code in one PR, Closes #147, part of #15); hide/collapse/reorder in Board, Timeline, Plotgrid and Plotlines, Character swimlanes, Board collapse strip and header menu, saved per scope + grouping in data.json, Settings › Reset all view layouts; no version bump in the diff |
| 2026-12-30 | #151: the header menu's unreachable Expand branch removed, with `MENU_TEXT.expand` and `ColumnMenuCaps.collapsed` | A collapsed column is a strip without the "…" menu, and PRD F11 has no menu Expand. Removing it rather than giving the strip a menu needs no new mockup; SDD F11-1, the F11 EARS line and docs/anvil.md now say Collapse only |

## Context

Part 2 of #15 (G3 in `docs/gap-analysis.md`), tracked as #147. Spec 020 shipped the scene status
vocabulary from the FileClass (0.10.0). Scope candidates: hide, collapse or reorder Board columns;
choose Timeline lanes; choose Plotgrid columns; choose Plotlines groups; bars for Plotgrid and
Plotlines. Out of scope by earlier decisions: pinning a view's scope (ADR-0004 / #3), groupings
from other FileClass Select fields (#124). Mockups are a gate; Storyline is the reference model.

---
*This file is managed by the xdd-meta skill.*

# Research: 021 visible columns and lanes

Agent Team research, 2026-12-29: four perspectives (requirements, technical, integration, UX). Each section is the researcher's complete findings; the synthesis and the decisions taken from it are in README.md.


---

<!-- perspective: requirements -->

# Spec 021 (#147) requirements research

Evidence is marked E (read in repo/issues), interpretation is marked I.

## 0. Corrections to the brief (E)
- #124 is "Kanban: configurable card fields", not "groupings from other Select fields". Its body says grouping by another field is out of scope there. The Select-field grouping is parked in the spec 019 decision log (custom FileClass Select fields out) and docs/storyline-analysis.md:107 ("belong to #15/#124"). Spec 020 requirements.md:232 also files it under "#124 and the follow-up spec". No open issue owns it. I: it needs an issue or an explicit "dropped".
- #34 (insertion line) and #7 (Timeline drag, Longform-blocked) have no comments. #8 and #5 have one body each, no comments.
- docs/gap-analysis.md has no "bars" text. The word comes from spec 020: README.md:34 and requirements.md:224 ("bars for Plotgrid / Plotlines") and research.md §10 Q10 ("Bars for Plotgrid/Plotlines/Navigator; settings deep link").

## 1. What each item means for a writer

Promise (E): #15 "Done when: grouping key, visible columns/lanes, status vocabulary and scope are configurable per management view and persisted" (research.md:140); docs/views-and-integration.md Kanban "Configurable columns (required)"; gap-analysis.md:218-224 (G3 narrowed to "configurable", not "user-authored"; compile-time constants are the defect).

| Item | Writer need (I) | Today (E) | True gap |
|---|---|---|---|
| Board: hide columns | "I do not use Outlined/Final; the board is too wide." | renderKanban draws every stage, even empty (spec 020 decision, deviates from Storyline which hides unused). 019 research: "Columns cannot collapse" (Storyline too). | Full gap. |
| Board: collapse columns | Shrink a done column to a strip, keep it a drop target. | None. `CollapseStore` (src/workspace/collapseStore.ts) is in-memory only, used for sections of Timeline rail and Plotlines (AnvilView.ts:1204,1411,1422). | Full gap. No Storyline precedent. |
| Board: reorder columns | Put stages in my workflow order. | Status order comes from FileClass list (spec 020; boardGrouping.ts). Act/chapter/POV/location are sorted by `compare`. | For Status the writer already reorders by editing the FileClass (one fact, one place). A plugin-side order would contradict spec 020's "FileClass is the only place". Storyline has no reorder either (research.md:131 "No reorder"). I: weakest item. |
| Timeline: choose lanes | Pick which POVs/plotlines get a lane. | Swimlane KEY (POV / Location / Plotline) is already a per-scope choice, persisted in `timelineSwimlaneBy` (types/index.ts:81; select at AnvilView.ts:545-555). Every value in scope becomes a lane (workspaceModel.ts:669 swimlaneGrid; renderTimeline.ts:152-210). Read-only. | Gap is only WHICH lanes (subset), not the key. |
| Plotgrid: choose columns | Show 3 of 12 plotlines. | Columns = all in-scope plotlines, "never collapses" (renderPlotgrid.ts:6,57; model workspaceModel.ts:358,421). Read-only, no controls. | Subset choice. The dimension (themes, threads, freeform columns) is #8. |
| Plotlines: choose groups | Hide a finished plotline's group. | List of groups with collapse (in-memory), renderPlotlines.ts:30-60; model workspaceModel.ts:167. | Subset choice. Collapse exists but is not remembered. |
| Bars | See "Bars" below. | Anvil has two in-view bars: Timeline `sf-ws-tlbar` and Board `sf-ws-kbbar` (AnvilView.ts:534-572). Plotgrid and Plotlines have none. | A host for controls, not a feature. |

Bars (E + I): in Storyline there is no "bar" feature for Plotgrid/Plotlines in the repo docs (rg of storyline-analysis.md, gap-analysis.md, view-roadmap.md: no hit). In spec 020 "bar" is the in-view control row (research.md:92: "Group by bar sf-ws-kbbar", "Timeline bar sf-ws-tlbar"). I read "bars for Plotgrid/Plotlines" as: give those two tabs the same control bar so their column/group choice has a place to live. It is derivative: if no control is Must for those tabs, the bar has no content. Storyline's own Plotgrid has a richer toolbar (zoom, add column, etc.) which belongs to #8 (issue #8 body, Storyline README link). Confirm this reading with the user.

## 2. MoSCoW proposal

Frame (I): all items are view-filter state per scope: operational state in plugin data (CLAUDE.md invariant 2), no note is written, matching `boardGroupBy` / `timelineSwimlaneBy` precedent. One coherent theme: "show fewer things". Hide is the common primitive.

Must (one spec):
1. Board: hide columns (Status first; same mechanism for every grouping if the key is generic). Includes a visible "N hidden" indicator and a way to show again.
2. Plotgrid: choose which plotline columns show.
3. Plotlines: choose which groups show.
4. Timeline: choose which lanes show.
5. Per-scope persistence, shared storage shape and one shared "visible items" control for 1-4 (one pattern, four tabs).
6. The control bar for Plotgrid and Plotlines (the "bars" item), only as host for 2 and 3.

Should:
- Board: collapse a column to a narrow strip (remembered per scope). Writers with 6 stages and a narrow window benefit; keeps drop target, so no hidden-drop edge case. Split candidate if mockups grow.
- Reset to defaults ("Show all").

Could:
- Board: reorder for non-Status groupings (act, chapter, POV, location). Hide Status reorder: see Won't.

Won't (this spec):
- Reordering Status columns in the plugin: contradicts spec 020 decision "list from the FileClass, plugin never writes or overrides it". Reorder = edit the FileClass.
- Pinning scope (#3), other Select groupings (no owner; open an issue), card fields (#124), insertion line (#34), Timeline drag (#7).
- Plotgrid freeform columns, cell notes, act/chapter bands, status colouring, Auto-Note (#8). Plotgrid columns as themes/threads (#8). Plotlines subway map (#5).
- Navigator (sidebar tab, not an Anvil tab, research.md:12).

Overlaps:
- #8: "choose columns" overlaps if #8 adds freeform columns. Mitigation: store a hidden-set of plotline identities (not a column list), so #8 can add other column kinds later. Do not build a column-definition model here.
- #5: subway map would be another renderer of the same plotline set. The Plotlines hidden-set should be a view-independent per-scope "hidden plotlines" if the user wants one choice across Plotgrid + Plotlines + Timeline-by-plotline (open question Q3).
- #124: no code overlap; both touch the Board toolbar and `renderKanban`. Sequence matters for the mockup of the Board bar.
- #34: both touch Board drop target rendering; hidden columns must not appear as insertion targets.

## 3. User stories and acceptance criteria (Must)

US-1 Board hide. As a writer with a short pipeline, I hide stage columns I do not use so the board fits my window.
- AC1: Given the Board grouped by Status with 6 columns, when I hide "Final", then 5 columns draw, the header control reads "1 hidden" and no scene note changes.
- AC2: Given a column is hidden, when I reload Obsidian and open the same scope, then it is still hidden. Another scope (another book) is unaffected.
- AC3: Given hidden columns, when I choose "Show all", then every column returns in its original order.
- AC4: Given the grouping changes (Status to Act), then the hidden set of Status is kept and not applied to Act columns; switching back restores it.
- AC5: Given a hidden column holds scenes, then the control shows the scene count of hidden columns (so "1 hidden, 4 scenes") so no scene is silently missing (019 Rule 6 "exactly once" was the worry in research.md:Q7).

US-2 Plotgrid columns. As a writer with many plotlines, I choose which plotlines show as columns.
- AC: Given 12 plotlines, when I untick 9, then 3 columns draw, scene rows remain (all in-scope scenes), cells of hidden plotlines are not drawn, no write.
- AC: Given a scene whose only plotline is hidden, then its row still shows with empty cells (not dropped).

US-3 Plotlines groups. Hide a plotline group; "Unassigned" and "unresolved" groups are hideable too; hidden count shown.

US-4 Timeline lanes. Given Swimlane by POV with 8 lanes, I hide 5; scenes of hidden lanes show nothing in swimlane; Rail mode is unaffected by lane hiding (lanes exist only in swimlane). Choice is remembered per scope and per swimlane key.

US-5 Bars. Given the Plotgrid or Plotlines tab, then a control bar appears in the same position and look as the Board/Timeline bars, with the visible-items control; keyboard reachable, labelled.

Edge cases (candidates for requirements.md):
| Case | Proposed behaviour (I) |
|---|---|
| Empty column hidden | Allowed; Board draws all stages even empty today, so hide is the way to drop empty ones. |
| All columns hidden | Refuse: keep at least one visible, or show an empty state with "Show all". Recommend empty state with action (no silent blank board). |
| Hidden column receives a scene by keyboard move or edit elsewhere | Move works (data truth is frontmatter); the scene disappears from view; announce "Moved X to <column> (hidden)". Hidden columns are not drag targets; keyboard move offers visible targets only (option: also hidden, see Q5). |
| Hidden column gets scenes via external edit | Count in "N hidden, M scenes" updates live. |
| Unknown-stage columns (spec 020: marked, never drop target) | Hideable, identified by raw value string. Appearing only while occupied, so their hidden entry is stale when the value vanishes: keep the entry (cost: nothing) or prune. Recommend keep, prune on "Show all". |
| Stage renamed in FileClass | Hidden "Outlined" no longer in list: it either reappears as an unknown column if scenes still hold it (hidden-set still matches by raw value, so it stays hidden) or is ignored. Define: match by exact stored string (exact case, as spec 020). |
| Stage list changes (FileClass edit) with hidden set | Entries not in the list and not occupied are ignored silently; never an error. |
| "No Status/No Act" column | Hideable? Risk: field clearing by drag needs it (019 decision: "No ..." always visible). Recommend not hideable, or hideable with the same indicator. Decision Q4. |
| "+ New act / + New chapter" column | Not hideable (action, not a column of scenes). |
| Per-scope memory | Key = existing scope key (`book:<path>`, `plotline:<path>`, `none`) like `boardGroupBy` (types/index.ts:69-81). Store per tab and per grouping: `{scope: {grouping: [hiddenKeys]}}`. Normalised on load (readers own keys only, as `timelineSwimlaneBy`). Absent = all visible. |
| Collapsed column (Should) | Still a drop target, narrow strip with count. |
| Folder scope (spec 015) / scope switch | Hidden keys that do not exist in the new scope are ignored. |
| Plugin data from a newer version | Unknown keys dropped by the normaliser; no throw. |
| Drag armed while the hidden set changes | Use the live-getter pattern from spec 020 ADR-9 (`KanbanDeps.stages`), check target visibility at drop time. |
| Live tests | test/live/kanban.ts relies on `data-sf-status` for columns: keep attributes; hidden columns omitted from DOM, not display:none (or keyboard focus order breaks). |

## 4. Open questions for the user (recommend first)

Q1 "Bars" meaning. (a) Control bar on Plotgrid/Plotlines hosting the visible-items control [recommended]; (b) Storyline-style progress/zoom toolbar (belongs to #8). 
Q2 Hide vs collapse. (a) Hide only in this spec, collapse Should/follow-up [recommended]; (b) both Must; (c) collapse only (never lose sight of a column).
Q3 Shared or per-view memory. (a) Per tab, per scope: Plotgrid and Plotlines remember separately [recommended, simplest, matches precedent]; (b) one shared "hidden plotlines" for Plotgrid + Plotlines + plotline lanes (matches writer mental model, bigger design, nearer #5/#8).
Q4 Which columns are hideable. (a) All value and unknown columns, but not "No ..." and "+ New" [recommended: keeps clear-by-drag and create-by-drag]; (b) everything incl. "No ...".
Q5 Keyboard move targeting a hidden column. (a) Hidden columns are not offered [recommended]; (b) offered, with the announcement flagging it.
Q6 Reorder. (a) Drop Status reorder from the plugin (FileClass owns it); defer other groupings' reorder [recommended]; (b) Must, stored order in plugin data overriding FileClass (contradicts spec 020).
Q7 Select-field groupings (no owner). (a) Open a new issue for it [recommended]; (b) fold into 021.
Q8 All hidden. (a) Empty state with "Show all" [recommended]; (b) forbid hiding the last.
Q9 Control form. (a) One popover with checkboxes ("Columns: 5 of 6") reused by Board, Timeline, Plotgrid, Plotlines [recommended]; (b) per-column hide button in each header.
Q10 Where may the choice live. (a) Plugin data only (operational) [recommended]; (b) additionally a Bases/frontmatter view file (not advised: hides nothing from story data).

Recommended 021 scope: hide for Board, Timeline, Plotgrid, Plotlines via one shared control + per-scope store + the two missing bars. Collapse as Should. Reorder out.

---

<!-- perspective: technical -->

# Spec 021 technical research (research-technical)

Paths relative to /Volumes/Moon/Coding/obsidian-story-forge.

## 1. Architecture map
All four views are Anvil (main-area) tabs rendered by `src/anvil/AnvilView.ts::_render` (switch at :1184-1207). Renderers and models live in `src/workspace/`.
| View | Model | Renderer | Columns/lanes today |
|---|---|---|---|
| Board | `boardModel(rows, groupBy, ctx)` boardGrouping.ts:~215 | renderKanban.ts (`renderKanban` ~:262) | `GROUPINGS[groupBy]` table: fixedValues + first-seen, ordered by `compare`; unknown-status after known; then "new" (act/chapter), then "none" (always drawn). Status order = FileClass stage list (`sceneStages`, AnvilView `_stages()` :1293). Keys self-namespaced: `status:draft`, `act:2`, `act:t:II`, `chapter:1a`, `pov:<name>`, `none`, `new`. |
| Timeline | `swimlaneGrid` workspaceModel.ts:~660 over `swimlaneModel` :501 | renderTimeline.ts `renderSwimlane` :152 | Lanes sorted by label, neutral last; keys `pov:<n>`, `location:<n>`, `plotline:<basename>`, `unresolved:<t>`, `neutral` (NOT namespaced by swim key). Rail mode has no lanes. Read-only. |
| Plotgrid | `plotgridModelFromScope` workspaceModel.ts:421 | renderPlotgrid.ts:65 | Columns = `resolvePlotlineScope` (all scope plotlines, sorted) + unresolved extras; `has(i, link)` matches by `Link.name`. Read-only. |
| Plotlines | `plotlineModel` workspaceModel.ts:167 | renderPlotlines.ts:28 | Groups `plotline:<basename>`, `unresolved:<t>`, `unassigned`. Collapse already exists (CollapseStore). Sidebar Workbench also calls `plotlineModel` (SidebarView.ts:1739) - separate surface. |

Per-scope state: `AnvilView._scopeKey` (:1146) = `"none"` or `"<kind>:<path>"`. Spec 019/020 pattern: `AnvilViewOpts.board` {getGroupBy,onGroupByChange} (AnvilView.ts:302-310) and `.timeline` {getSwimlaneBy,onSwimlaneByChange} (:314-325), with in-memory fallbacks (:352), wired in main.ts:274-304 to `PluginSettings.boardGroupBy` / `timelineSwimlaneBy` (types/index.ts:71, :86), defaults :209-211, normalizers :363-390, `normalizeSettings` :498-500 (compile-time guard: a new field without a line there fails typecheck). Persist via `_saveOperational()` (main.ts:682, fire-and-forget, logs on failure) into data.json. Rules copied each time: default value is never stored; read own keys only (`hasOwnProperty`, so a scope "constructor" is safe); unknown values dropped by normalizer.
Collapse: `CollapseStore` (workspace/collapseStore.ts) - transient in-memory, key `(surface, scope, group)`; AnvilView passes `this._collapse.isCollapsed("main", scopeKey, g)` to Timeline and Plotlines (:1204, :1411, :1422), toggle at :1758. Header bars: `sf-ws-tlbar` / `sf-ws-kbbar` built in `onOpen` (:560-600), shown by class toggle in `_syncToggle` (:822-835). No bar exists for Plotgrid/Plotlines ("bars" in #147 = these header control bars, per spec 020 research.md:163).

## 2. Seam and cost per item
Common core (do once): a pure `columnView` module (new, ~60 lines): `applyView(entries, prefs)` -> `{visible, hiddenCount}` with `order` overlay then `hidden` filter, tolerant of unknown/dangling keys. Plus one settings record, opts getters/setters in AnvilView, main.ts wiring, one "Columns" control (Obsidian `Menu` with checkable items; `Menu` already imported in AnvilView) per bar. Mockups (gate) + CSS for bars and a "N hidden" chip.
1. Board hide/collapse/reorder - seam: between `boardModel` (:1437 AnvilView) and `renderKanban`. Recommend NOT filtering the array handed to `makeBoardDraggable`: `newColumnValue(columns)` (max act+1) and `promptChapter` `existing` read ALL columns; filtering would let "New act" reuse a hidden act number. Instead add `hidden?: boolean` on BoardColumn (or pass `visibleKeys`), skip in renderKanban loop and in `neighbour()` (renderKanban ~:195-203, already skips role "unknown" - same one-line pattern). Reorder = reorder `columns` array before render; "new" and "none" stay pinned last (019 invariant "none always drawn" -> do not allow hiding none, or decide). Collapse = narrow strip: add header toggle in `renderColumnHead`. Files: boardGrouping.ts (or new columnView.ts), renderKanban.ts, AnvilView.ts, types/index.ts, main.ts, styles.css. Tests: pure apply fn, renderKanban DOM (hidden absent, strip, neighbour skip, newColumnValue with hidden act), AnvilView persistence test modelled on `test/anvil/AnvilView.boardGroupBy.test.ts`, settings normalizer test. Reorder UI (drag headers vs up/down menu) is the expensive part: header drag collides with card drag/InteractionHandler; menu "Move left/right" is cheap and keyboard-safe.
2. Timeline lane choice - seam: filter `swimlaneGrid(...).lanes` in `_renderTimeline` (AnvilView :1411) or inside `swimlaneGrid`; `laneOf` and rows need no change (scene with only hidden lanes keeps a row with empty cells, or is dropped - decision). Read-only, no write path, cheapest. Grid CSS var `--sf-sw-cols` already counts `lanes.length` (renderTimeline.ts:~159) so it adapts. Key prefs by (scope, swimKey) because `neutral`/`unresolved:` are not namespaced. Files: AnvilView, workspaceModel (optional), settings, main, bar CSS; tests: swimlane test + persistence (copy `AnvilView.swimlanePersist.test.ts`).
3. Plotgrid column choice - seam: filter `model.plotlines` after `plotgridModelFromScope` (AnvilView :1197); `has()` untouched. Needs a new `sf-ws-pgbar`. Rendering cost drops with fewer columns. Key = `Link.name`.
4. Plotlines group choice - seam: filter `plotlineModel` result (AnvilView :1203). Collapse already works; hidden groups still list scenes elsewhere (fan-out), so no data loss, but a scene whose only plotline is hidden vanishes from the list - show "N hidden". Does not affect the Workbench sidebar copy unless wired (decision).
5. Bars for Plotgrid/Plotlines - two new header bars + `_syncToggle` toggles + `onOpen` build, same pattern as kbbar; mobile CSS `body.is-mobile .sf-ws-kbbar-*` (styles.css:3150) shows the existing mobile precedent.
Estimate: ~8 src files, ~6-8 new test files; Board is ~60% of it.

## 3. Keying
- Board column keys are `<groupBy>:<value>` already, so ONE flat per-scope record serves all groupings without collision: `viewColumns[scopeKey].board = {hidden: string[], order: string[], collapsed?: string[]}`. Not per-groupBy nesting needed, but nesting per groupBy is cleaner for "reset" and stale cleanup; recommend flat + prefix.
- Survives stage rename? A renamed status is a different value: the old key goes dangling (ignored by `applyView`, pruneable) and the new stage shows as visible - acceptable, consistent with spec 020 "frontmatter is truth, no rewrite". Unknown-stage columns (`status:foo`) use the same key whether or not foo is in the list, so hiding persists if foo is later added. A hidden set that references keys no scene uses is harmless.
- Order overlay: store explicit ordered key list for user-moved columns; algorithm = known keys in stored order, keys not mentioned keep natural position (stage-list order) and are inserted relative to predecessor; fail-soft. A FileClass reorder then only affects columns the user never moved. Decision whether reorder applies to Status only (others have natural orders: act numeric, chapter natural, pov/location alphabetical).
- Per scope vs global: scope keys are `book:<path>` / `plotline:<path>` / `none` and break on note rename (existing limitation of boardGroupBy, there is `_onRenamed` for the editor only). Per-scope matches 019/020 precedent and the fact that different books have different acts/povs; global makes sense only for Status (vault-wide stage list). Option: per-scope with fallback to a global default (`"*"` entry) - more code.
- Interaction with Group by: Status->Act switch leaves status keys stored but inactive; prefix keeps them separate and they return when switching back.
- Plotline items: Timeline plotline lanes (`plotline:<basename>`), Plotlines groups (`plotline:<basename>`) and Plotgrid columns (`Link.name`) all denote the same plotline set - one shared "visible plotlines" per scope vs three independent prefs is a real design decision (SSOT vs flexibility).
- COLLISION RISK: CollapseStore keys `(surface="main", scope, group)`; Timeline rail groups use `act:N` and Board act columns are `act:N` too. Board collapse MUST use its own surface string (e.g. "board") or both layouts collapse together.

## 4. Drag/drop, write paths
- Drop target resolves via `activeDocument.elementFromPoint` then `closest("[data-sf-col-key]")` and a lookup in the strategy's `columns` (renderKanban computeDrop ~:226; interactionHandler `_drop` :~430). A HIDDEN column is not in the DOM, so it can never be a drop target; the drop is a no-op (`entries.length === 0`, `_dropEmptyGroup`). No new write-path risk.
- Keyboard: `neighbour()` walks model order and skips only `unknown`; hidden columns must be skipped too or a key move would write into an invisible column (and announce "Moved to X" the user cannot see). `describeKeyMove` uses the same function.
- COLLAPSED column: stays in DOM with `data-sf-col-key`, so drops still work; `moveTo` appends at end (no hovered card), `placeInColumn` uses `column.scenes`, unaffected. UX: the user cannot see the card land -> flash count/announce, or auto-expand on drag-over. Decide: collapsed = accepts drops (recommended, default through existing code) vs refuse like `REFUSE_CLASS` (extra CSS+attr, mirror of UNKNOWN_ATTR logic `refuses()` :~188).
- Scene lands in a hidden column: (a) external edit/other window/Longform -> scene disappears from the board; show "N hidden · M scenes" chip. (b) own writes can only target visible columns, EXCEPT "New act" (max+1 over ALL columns - see §2) and "New chapter" prompt (`existing` list). (c) `renderKanban` empty state `columns.every(scenes.length===0)` must count hidden columns, else hide-all shows "No scenes in scope" wrongly or the reverse.
- Re-render mid-drag already exists (debounced `metadataCache.changed` -> `_reconcile`); `_render` empties the body, strategy keeps old `columns` but DOM lookup by key fails safely. Preference changes come from header controls, so a drag cannot start while a menu is open; multi-window Anvil: other windows read prefs at their next render (same as groupBy).
- Prefs writes are operational state (data.json), never frontmatter, never in the undo journal (same as groupBy); spec 009 undo untouched. Hide/reorder should NOT enter ↶/↷.

## 5. Risks and constraints
- Mobile: no hover; header drag-to-reorder conflicts with touch scroll and the card pointer handler -> use a Menu/modal for reorder; collapse by tap. Bars must wrap (kbbar precedent styles.css:3150).
- Performance: filtering is O(columns) after the model; the model still builds hidden columns (needed for counts). Plotgrid renders scenes x plotlines cells so hiding columns reduces DOM. Pov/location boards do a vault scan (`resolveEntityScope`, AnvilView :1432) - unchanged. No concern at current sizes; no evidence to design for more.
- Settings migration: additive optional record, `{}` default, normalizer fails closed to `{}`; old data.json loads unchanged (no version bump); downgrade drops the field harmlessly. Stale keys accumulate (renamed books, removed values): prune on write or ignore; data.json size negligible. data.json syncs with Obsidian Sync (open question OQ-2 in spec 009 memory) - per-device collapse might be preferred -> argues for collapse staying transient.
- Never write story data; hidden columns must not change any scene. Do not hardcode stage list (reads `sceneStages`).
- Longform (ADR-0004): order/structure changes should be weighed; hide/reorder of VIEW columns does not touch `order`, so no conflict; scene reordering via drag unchanged.
- Test infra: AnvilView tests use the hand-rolled obsidian mock; adding `Menu` checkable items must match obsidian.d.ts (memory: mock must match real API).
- Release: feat -> minor bump via semantic-release on merge.

## Decisions needed (for the user)
D1 Persist collapse (data.json) vs transient (CollapseStore precedent, own surface key)?
D2 Hide scope: Board+Timeline+Plotgrid+Plotlines all, or Board first (rest follow-up)? One shared "visible plotlines" per scope across Timeline/Plotgrid/Plotlines, or independent per view?
D3 Per-scope (019/020 precedent) vs global vs per-scope with global fallback?
D4 Reorder: Status only or every grouping; menu-based Move left/right vs header drag?
D5 May "none" (and "new") be hidden/collapsed? (019: none always drawn.)
D6 Collapsed column: accepts drops (default) or refuses?
D7 Hidden indicator: chip "N hidden (M scenes)" with Show all/reset - required for scenes not vanishing silently?
D8 Timeline scene whose lanes are all hidden: keep row empty or drop it? Workbench sidebar Plotlines: follow Anvil prefs or not?

---

<!-- perspective: integration -->

# Spec 021 (#147) — integration research

## 1. Storyline (source: README on PixeroJan/obsidian-storyline main, fetched today; docs/storyline-analysis.md:64-104; spec 020 requirements.md:350 + research.md §8)
storyline-analysis.md says nothing on column/lane/bar *configuration* (only Board Group-by deviations, :88-104). README facts:
| Item | Storyline | Verdict |
|---|---|---|
| Board columns | Group by act/chapter/status + custom dropdown fields; "configured status order"; unknown status values get own columns (research.md:111-118). No hide/reorder UI documented in README. | Reproduce: grouping already done (019). Hide/reorder = no known Storyline precedent -> if built, record as an extension, not a deviation |
| Timeline lanes | "swimlane grouping by POV, character, location, or plotline" | Reproduce (we have pov/location/plotline, `workbench SwimlaneKey` workspaceModel.ts:469). "character" lane missing = deviation to record or add |
| Plotgrid columns | Free spreadsheet: columns are user-defined "plotlines, themes, story threads"; Codex categories are column sources via "Plot Grid sync"; cells hold free text (stored in Storyline's own project data) | DEVIATE necessarily: ours is read-only, rows=scenes, cols=plotlines (renderPlotgrid.ts:1-20). Free text cells/own store = the ownership layer we refuse. Column choice limited to which plotlines/plotline-like canon show. Record decision |
| Plotlines groups | Subway map + list, per-tag colours, act dividers; no documented group-by choice | No precedent; ours is group-per-plotline list (renderPlotlines.ts:1-8) |
| "Bars" | NOT clear in README. Closest: Timeline "visual markers for intensity, status, duration"; Navigator progress bar; Plotgrid act/chapter divider bands; subway lanes. | AMBIGUOUS — requirements must define what "bars" means before mockups |
Source not read beyond README (no repo files fetched); verdicts on hide/reorder are "not documented", not "absent".

## 2. Bases vs plugin-drawn
All four Anvil views + Navigator are plugin-drawn DOM (src/workspace/render{Kanban,Timeline,Plotgrid,Plotlines,Navigator}.ts); `rg Bases|.base src/workspace` hits only `dest.basename`/a comment — no Bases dependency. gap-analysis.md:203-215 (G3) confirms "hardcoded renderers". Storyline-analysis table marks them ③. Bases (BasesAdapter, CardBasesView, CodexBasesView in src/bases) serve Codex/catalog only (ADR-0001 decisions 1-2); catalog .base files (catalog/characters-by-role.base) are entity overviews, no scene board/timeline. => No column visibility lives in a .base for these views, so no two-sources-of-truth risk. Caveat: if a Bases-rendered scene Board/Timeline is ever added (ADR-0001), its column visibility would live in the .base — keep this config separate/out of scope.

## 3. Longform (ADR-0004)
- Column REORDER / hide / collapse / lane / group choice = presentation, writes nothing to notes: must not touch `order` or `longform.scenes`. Confirmed: only a card DROP writes order, via the single seam `placeInColumn` (placeInColumn.ts:1-25; header says ADR-0004 will redirect it to `longform.scenes`, CON-5; no longform code in src yet — `rg longform src` only hits that comment/AnvilView/renderKanban).
- Risk: column order is not scene order; do not let a column reorder be implemented as an `order` write. Hiding a column also hides drop targets: 019 deliberately kept "No …" always visible so fields can be cleared by drag (storyline-analysis.md:101) — hide must not apply to "No …"/ drop targets or must be explicit.
- Hidden column + cards in it: scenes stay in scope, invisible; ensure counts/announce don't claim they vanished.
- Not changed: ADR-0004 open "active version" question — per-scope setting key must not assume one (a draft switch changes scope); spec 020 already avoided scope pinning (README decisions 2026-12-21).

## 4. FileClass tension (spec 020)
Spec 020 decision (README 2026-12-21): "Vocabulary maintained in the FileClass only; the plugin reads, never writes it"; list order = FileClass order, Board columns follow it, Navigator tally same order (M6), "no copy in data.json" (solution.md:80). A user-chosen Board column order for the Status grouping is a SECOND ordering of the same stage list, stored in plugin data. Precise conflicts:
 (a) Order of stages is part of the vocabulary fact; a plugin-side order forks it from Navigator tally / Timeline / Plotgrid legend / Settings "Scene stages" list, which still follow the FileClass -> one fact, two places.
 (b) Rename/add/remove in FileClass: a stored order/hidden list keyed by stage name goes stale; needs merge rule (new stages appended, removed stages dropped). Spec 020 unknown-value columns also must not be hideable silently (data-loss risk: 019 ADR-3 deletes key on "No …" drops).
 (c) "Counts as written from X" (writtenFrom) is positional in the FileClass order: a reordered Board would mislead.
 Not in conflict: HIDE/COLLAPSE (per-view display filter, like the transient CollapseStore) and non-status groupings (act/chapter numeric/natural order; POV/location alphabetical-ish) where no FileClass order exists. Options for decision: A) reorder only for non-status groupings; B) status order always FileClass, hide/collapse allowed; C) allow per-view override but label it view-only and keep FileClass order elsewhere (record deviation).

## 5. Persistence / Sync
Operational view state lives in data.json via `normalizeSettings` + `_saveOperational` (main.ts:668-700; types/index.ts:69-86: `boardGroupBy`, `timelineSwimlaneBy`, `writtenFrom`, keyed per scope string, fail-closed normalizers types/index.ts:363-390). CollapseStore is in-memory only, not persisted (collapseStore.ts:1-8; keyed surface/scope/group). Undo journal is a separate file undo-journal.json in plugin dir. Sync: repo itself says unverified (docs/undo.md:82, SettingsTab.ts:418). data.json is a settings file; whether Obsidian Sync transfers community-plugin data.json depends on the user's Sync "installed community plugins/settings" toggles — unverified here; so hidden/ordered columns may or may not follow across devices, and two devices can diverge -> normalizers must tolerate stale/unknown keys (hidden names no longer present). Mobile uses the same file. New settings need a normalizer + per-scope key like boardGroupBy.

## Conflicts needing user decision
1. Board status-column ORDER: FileClass-only (B) vs view override (C) vs non-status only (A).
2. Hiding columns vs drop targets: may "No …" and unknown-value columns be hidden? (data-loss/clear-by-drag trade-off).
3. Plotgrid: confirm column "choice" = subset/ordering of plotline columns only, read-only, no free-text cells (necessary Storyline deviation).
4. What are "bars"? (Storyline analog unclear) — define before mockups.
5. Timeline lanes: add "character" (Storyline has it) or record deviation.
6. Persist hidden/collapsed state: data.json per scope (may sync) vs transient like CollapseStore; Sync behaviour unverified.
7. Longform guard: explicit AC that none of these writes `order`/`longform.scenes`.

---

<!-- perspective: ux -->

# r021-ux: UX findings for spec 021 (#147, visible columns and lanes)

## What exists today (verified in source and screenshots)
- Header (AnvilView.ts ~560-610): tab strip (Codex | Timeline | Plotgrid | Plotlines | Board), then ONE per-tab sub-bar: Timeline gets `.sf-ws-tlbar` (Rail|Swimlane + "Group swimlanes by" select), Board gets `.sf-ws-kbbar` ("Group by" + select). Plotgrid and Plotlines have NO sub-bar. Right cluster: zoom, undo/redo. Sub-bars hide per tab via `_syncToggle`.
- "Bars" in #147 most likely means these sub-bars: Plotgrid and Plotlines get a control bar so they can host their choice control. (Ask requirements to confirm; the alternative reading, data bars, has no support in the docs.)
- Board: columns are `.sf-kb-col` with head (dot, label, count). Roles value / unknown ("not in the list", dashed) / none ("No status", dashed, drop-hint) / new ("+ New act/chapter"). Column count is shown even at 0. Empty-scope board shows "No scenes in scope."
- Board column scroll is horizontal; on phone only about 1.5 columns are visible (M9a screenshot), so hiding and collapsing is worth most there.
- Plotgrid: all in-scope plotlines are columns ("persistent, never collapses", renderPlotgrid doc). Plotlines list: collapsible section per plotline via CollapseStore (in-memory, not persisted). Timeline swimlane: lanes by POV / Location / Plotline, all lanes drawn.
- Collapse today is transient (CollapseStore). Operational state in data.json is allowed (CLAUDE.md invariant 2). Board grouping persists per scope (spec 019 ADR-5) as a view setting.
- Keyboard today: a focused card moves with ArrowLeft/Right (previous/next column), Alt+Up/Down vertical; Enter/Space belong to drill. Card keyboard move must skip hidden and collapsed columns (see edge cases).
- Spec 020 pattern: settings tab rows for stage vocabulary; the vocabulary is read-only from the FileClass.

## Q1. Where controls live
Recommendation: two layers, one source of truth (a per-view, per-scope "visible set" saved as an operational view setting).
1. View sub-bar control, primary and findable: a button "Columns" (Board), "Lanes" (Timeline, swimlane mode only), "Columns" (Plotgrid), "Groups" (Plotlines) placed next to the existing Group by / lane select. It opens ONE popover/panel: a checklist (checkbox = shown, label, count of scenes) with reorder handles / up-down buttons, plus "Show all" and "Reset to default". The button shows a badge when something is customised: "Columns · 2 hidden".
2. Column header quick actions (Board only): a small chevron on the header toggles collapse (one tap, no menu); a "…" overflow menu offers Hide column, Collapse, Move left, Move right. Cheap, discoverable, matches the Storyline/Trello habit.
3. Settings tab: NOT the home of this. These are per-view display choices, not vault policy; hiding them in Settings fails findability. Settings may hold only a "Reset all view layouts" row (optional, a user decision).
Why not drag-only or header-only: hidden columns have no header to click, so the way back must be the sub-bar popover. Reuse the existing sub-bar slot so no new chrome region appears.
Plotgrid/Plotlines have no sub-bar; add the same `.sf-ws-*bar` pattern with only the one button (and its hidden class sync).

## Q2. Interaction patterns
Hide: checkbox in the popover or "Hide column" in the header menu. Immediate, no confirmation (non-destructive, writes no note). Announce "Column Draft hidden, 3 scenes stay in it" via the existing aria-live region.
Collapse (Board only; Plotlines already collapses sections): header chevron. Collapsed column = narrow vertical strip (~40px): vertical label, count badge, status dot kept; tap/click or Enter expands. Collapse state is transient or persisted: recommend persisted (user decision D3), since the CollapseStore is transient and a Board reopened with the same columns collapsed is what writers expect.
Reorder:
- Desktop: drag the column header grip (separate from the card drag; use pointer events, cards already use the InteractionHandler drag). In the popover: drag handle rows too.
- Phone/touch: NO header drag (collides with horizontal scroll and card drag). Use the popover list with explicit Up/Down buttons (44px targets) plus Move left/right in the header menu. Touch has no hover, so the "..." button is always visible on touch (`@media (hover: none)`, `body.is-mobile`).
- Keyboard: in the popover, focus the row, Alt+ArrowUp/Down moves it (mirrors the Alt+Arrow convention of cards); the explicit buttons are also tabbable.
- Does reordering columns change the order of the stage list? No: it is a display order only, nothing written to the FileClass or notes (spec 020 invariant: the plugin never writes the stage list). Say so in the popover footer text ("Display only. Your notes are not changed.").
Which columns can be reordered: only value columns. "No status/none" stays last, "+ New" stays last (fixed position, not hideable: "+ New" is an action, "none" is the drop target for clearing; recommend they are not in the list or are shown disabled with a reason).
Bring back a hidden column: the Columns popover lists hidden ones (checkbox unchecked, dimmed, with count); the sub-bar badge "2 hidden" is the indicator; optionally a thin dashed "2 hidden columns" chip at the end of the board that reopens the popover (good on phone). Keep it out of tab order duplicates: the chip is a button.
Indicator that columns are hidden: badge on the button, plus a board-level status line chip when hidden columns hold scenes ("1 hidden column holds 3 scenes").

## Q3. Edge and empty states
- All columns hidden: not allowed by default; the popover disables unchecking the last visible column ("At least one column stays visible"). Fallback if it still happens (stale saved set after the vocabulary changed): render "No columns shown. Show all columns" button, never a blank board.
- Hidden column with scenes: scenes are not lost or filtered; they simply are not on the board. Show the count in the popover and the chip "3 scenes in hidden columns". A search-like note: scene counts elsewhere (Navigator tally) are unaffected.
- A drag/keyboard move toward a hidden column: hidden columns are not drop targets and not skipped silently by the keyboard: ArrowRight goes to the next VISIBLE column; the announcement names it. No auto-reveal.
- Collapsed column as drop target: recommend YES, drop works (hover/drag-over expands a spring-loaded preview is overkill; just highlight the strip and accept the drop). Alternative: not a target, which makes the drag path more confusing. Announce "Dropped in Draft (collapsed)". User decision D4.
- Unknown-stage columns ("not in the list", spec 020): these are data-derived, so they default visible; they can be hidden/collapsed like others; the saved layout keys them by the column key (`status:<value>`), so a renamed value just reappears as a new unknown column (visible). Never hide an unknown column that appears AFTER the layout was saved: new/unseen columns default to visible, appended at the end of the order. Saved keys that no longer exist are dropped silently (list shows nothing for them).
- Layout is keyed per grouping (status / act / chapter / POV / location) and per scope, matching spec 019 per-scope groupBy. Changing Group by switches to that grouping's own layout; "Reset" is per grouping.
- Timeline lanes: hidden lane means its scenes show in no lane column; a scene belonging only to hidden lanes would vanish. Show a footer note ("3 scenes only in hidden lanes") or route them to Unassigned? Recommend NOT rerouting (invents data meaning); note + count. D5.
- Plotgrid: a hidden plotline column hides only the column; rows stay. Row count unaffected.
- Plotlines: hide group = omit section; collapse already exists.
- Fewer than one scene in scope: existing "No scenes in scope." unchanged; the Columns button stays enabled but shows no list.

## Q4. Accessibility
- Popover: `role="dialog"` (non-modal) labelled "Board columns", focus moves in on open, Esc closes and returns focus to the button; Tab order: rows (checkbox, up, down), Show all, Reset. Obsidian keymap swallows popover keys on PopoverSuggest, so use a plain focus-managed div, not PopoverSuggest (memory note).
- Each row: checkbox named "Draft, 3 scenes, shown"; up/down buttons `aria-label="Move Draft up"`, disabled at the ends with `aria-disabled`; after a move, announce "Draft moved to position 2 of 6" in the live region and keep focus on the moved row's button.
- Collapsed column: strip is a `button` with `aria-expanded="false"`, `aria-label="Draft, collapsed, 3 scenes. Expand"`; the cards inside are removed from the accessibility tree (do not just clip them) so the tab order skips them. Expanded header chevron `aria-expanded="true"`.
- Header menu: `aria-haspopup="menu"`; use Obsidian's `Menu` (already accessible) for Hide/Collapse/Move.
- Column drag has a keyboard equivalent always (popover Alt+Arrows and Move left/right menu items), so drag is never the only way.
- Indicator "2 hidden" is text, not colour only. Hidden state conveys through the button's accessible name: "Columns, 2 hidden".
- Touch targets >= 44px on `body.is-mobile`; no hover-only controls (the existing `hover: none` pattern).
- Respect `prefers-reduced-motion` for collapse animation (existing block at styles.css 459).

## Q5. Mockup states needed (names for the PRD; do NOT author yet)
Board:
- C1 Board, sub-bar with the Columns button, default (nothing customised) and the open popover (C1a button, C1b popover).
- C2 Board with one hidden column holding scenes: badge "1 hidden", chip at board end.
- C3 Board with a collapsed column (strip, vertical label, count), next to expanded ones.
- C4 Column header "..." menu (Hide / Collapse / Move left / Move right) with the chevron.
- C5 Reorder: desktop header drag in progress (grip, drop marker); and the popover list with handles.
- C6 Edge: last visible column (checkbox disabled with reason) and the stale/empty fallback ("No columns shown").
- C7 Drag a card over a collapsed column (highlighted strip) and over a hidden one (not a target, ArrowRight skip message).
- C8 Unknown-stage columns (spec 020) hidden/collapsed, plus a newly appearing unknown column defaulting visible.
- C9 Phone: Board with collapsed strips, the popover as bottom sheet with Up/Down buttons, the "..." always visible.
- C10 Keyboard and screen-reader notes sheet (focus order, announcements), like spec 019 G10.
Other views:
- T1 Timeline swimlane: Lanes button in the tlbar, popover, hidden lane note "3 scenes only in hidden lanes".
- P1 Plotgrid: new sub-bar with Columns button, popover of plotlines, hidden plotline.
- P2 Plotlines: new sub-bar with Groups button; hidden group; collapse unchanged.
- P3 Phone versions of T1/P1/P2 (one sheet).
- L1 Light theme pass (spec 019 G12 / 020 pattern).

## Decisions for the user
D1. Controls: sub-bar popover (checklist + reorder) plus Board header chevron/"..." quick actions, nothing in Settings. Agree?
D2. Does "bars" mean sub-bars (control bars) for Plotgrid and Plotlines? (My reading) or something else?
D3. Persist layouts (hidden/collapsed/order) per scope and grouping in plugin data, or keep collapse transient like the CollapseStore?
D4. Collapsed column accepts card drops (recommended) or not?
D5. Scenes only in hidden Timeline lanes: count note only (recommended) vs reroute to Unassigned.
D6. May the last visible column be hidden? (Recommended: no.)
D7. Is "+ New" / "No status" hideable? (Recommended: fixed, not in the list.)
D8. Phone reorder via Up/Down buttons only, no header drag (recommended)?

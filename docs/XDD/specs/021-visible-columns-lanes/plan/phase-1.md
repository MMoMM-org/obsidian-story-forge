---
title: "Phase 1: Layout core"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Layout core

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Solution Strategy; lines: 300-347]` — the layout step, storage, one loop
- `[ref: SDD/Data Storage Changes; lines: 554-586]` — record shape, grouping per view, `LAYOUT_FIELDS`, write and read rules
- `[ref: SDD/Internal API Changes; lines: 588-646, 744-755]` — `viewLayout.ts` types and functions; `normalizeViewLayouts` rules
- `[ref: SDD/Implementation Examples; lines: 804-878, 922-949]` — `applyLayout`, `moveItem` and the canonical form, test examples
- `[ref: SDD/Complex Logic; lines: 1175-1192]` — item kinds, display order
- `[ref: SDD/Architecture Decisions ADR-1, ADR-2, ADR-4; lines: 1382-1436]`
- `[ref: SDD/Quality Requirements; lines: 1469-1500]` — property test, normaliser idempotence
- `[ref: PRD/Detailed Feature Specifications; Business Rules 1-9]`
- Code: `src/types/index.ts` (`PluginSettings` :59-96, `DEFAULT_SETTINGS` :209-213,
  `normalizeBoardGroupBy`/`normalizeTimelineSwimlaneBy` :363-390, `normalizeSettings` :485-513),
  `src/workspace/boardGrouping.ts` (`BoardGroupBy`, `BOARD_GROUP_BY`), `test/settings/pluginSettings.test.ts`

**Key Decisions**:
- **ADR-1**: one pure step, no DOM, no `App`, no `obsidian` import; unit-tested without the mock.
- **ADR-2**: one record; `LAYOUT_FIELDS` is the single source of what a (view, grouping) may store;
  `canReorder` reads it; `board/status` has no `order`.
- **ADR-4**: keys are opaque strings here; stale `hidden`/`collapsed` keys kept; `order` rewritten from
  the display order on every move, so stale order keys drop out.
- `viewLayout.ts` imports only `import type` from `boardGrouping` and `workspaceModel`; `types/index.ts`
  → `viewLayout` stays acyclic.

**Dependencies**:
- None (first phase).

---

## Tasks

This phase establishes the pure layout model: what a layout is, how it is applied to any list of items,
how it changes, and how it is stored and loaded without trusting `data.json`.

- [x] **T1.1 Layout types and `applyLayout`** `[ref: SDD/Internal API Changes; lines: 588-640; PRD F2-1, F4-6, F4-7, F6-5, F6-6, F7-8]` `[activity: domain-modeling]`

  1. Prime: `[ref: SDD/Implementation Examples; lines: 804-850]`; `[ref: SDD/Complex Logic; lines: 1177-1192]`;
     `[ref: SDD/Test Examples as Interface Documentation; lines: 922-949]`.
  2. Test (RED, `test/workspace/viewLayout.test.ts`):
     - the three SDD test examples (ordered first, unseen after in natural order, fixed last; stored
       order ignored when not reorderable; `allHidden` with a fixed item whose stored hide is ignored);
     - stale and repeated `order` keys match nothing; a stale `hidden` key hides nothing (F4-6);
     - `tail` items follow the movable ones in model order and are hideable, never reordered (F6-6);
     - an item both hidden and collapsed is marked both, so it returns collapsed (F7-8);
     - `collapsible` false: a stored collapse is ignored (`new`);
     - `hideable`, `shownHideable`, `lastShownKey` (one shown) and `allHidden` agree with the marks;
     - property test over random item lists (kinds mixed) and random layouts: output holds exactly the
       input items, none lost or duplicated; fixed never hidden; a non-reorderable subject keeps model
       order; unmentioned items keep model order after ordered ones;
     - `LAYOUT_FIELDS` rows exactly as the SDD table; `canReorder("board","status")` false, every other
       board grouping true, `timeline/rail` false; board grouping ids pinned to `BOARD_GROUP_BY`
       (the timeline pin is added in T2.1 with the Character key);
     - `isDefaultLayout` true only for three empty arrays; `EMPTY_LAYOUT` frozen.
  3. Implement: create `src/workspace/viewLayout.ts` with `LayoutView`, `LAYOUT_VIEWS`, `ViewLayout`,
     `EMPTY_LAYOUT`, `StoredLayout`, `ViewLayouts`, `ItemKind`, `LayoutSubject`, `LaidItem`, `Laid`,
     `LAYOUT_FIELDS`, `canReorder`, `applyLayout`, `isDefaultLayout`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T1.1 row) and record it in the commit body.
  5. Success:
     - [ ] Display order = ordered movable + unmentioned movable + tail + fixed, for any input `[ref: SDD/Complex Logic]` `[ref: PRD F4-7]`
     - [ ] A non-reorderable subject can never be reordered by stored data `[ref: PRD F6-5]`
     - [ ] Stale keys never throw and never match `[ref: PRD F4-6]`

- [x] **T1.2 Layout mutations and record helpers** `[ref: SDD/Internal API Changes; lines: 628-646; PRD F1-5, F1-6, F1-8, F4-2, F4-3, F4-4, F4-5, F4-9, F6-4, F7-7, F7-9, F8-5]` `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: `[ref: SDD/Implementation Examples; lines: 852-878]`; `[ref: SDD/Runtime View W6; lines: 1106-1124]`;
     `[ref: SDD/Error Handling; lines: 1141-1173]` (refused changes return the same object).
  2. Test (RED, `test/workspace/viewLayout.test.ts`, new `describe` blocks):
     - `setHidden`: hides and shows; refuses the last shown hideable item (a tail item counts) and any
       fixed key by returning the same object; the refusal is computed from the layout passed in, so a
       fresh layout that already hides the others is refused (F1-8);
     - `moveItem`: swaps by one among movable items, hidden ones included; refuses at the ends, for an
       unknown key and when not reorderable (same object); moving and moving back yields `order: []`;
       with `skipHidden` swaps past hidden neighbours, refuses when no shown neighbour exists; a stale
       order key is dropped by the next move (F6-4);
     - `toggleCollapsed`: toggles; refuses a non-collapsible item; keeps stale collapsed keys;
     - `showAll`: clears the hidden keys of items present now, keeps stale hidden keys, `order` and
       `collapsed` (F1-5);
     - `resetLayout` returns `EMPTY_LAYOUT` (F1-6);
     - `layoutOf`: absent anywhere → `EMPTY_LAYOUT`; own keys only (`"__proto__"`, `"constructor"` as
       scope names);
     - `withLayout`: immutable (input record unchanged); writes only fields allowed by `LAYOUT_FIELDS`;
       `order` equal to `naturalOrder` stored as absent; an all-default layout deletes its entry and
       prunes empty grouping, scope and view maps (F4-5); other groupings, scopes and views untouched
       (F1-6, F4-2, F4-3, F4-4, F7-9: `board/act` collapse and `timeline/rail` collapse of `act:2` are
       separate entries); the same key under two groupings or views is two items (F4-9, F8-5);
     - rename case (F4-9): a layout hides and orders `plotline:Heist`; the items now hold
       `plotline:Heist Two` instead (note renamed): the stored hide matches nothing and is kept, the
       renamed key is shown, in natural order; the same for `character:Ada` → `character:Ada Lind`.
  3. Implement: `setHidden`, `moveItem` (with `skipHidden`), `toggleCollapsed`, `showAll`,
     `resetLayout`, `layoutOf`, `withLayout` and the private canonical-form helper in
     `src/workspace/viewLayout.ts`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T1.2 row), including "last-visible refused from a fresh layout".
  5. Success:
     - [ ] Every refused change returns the same object, so callers test `next !== layout` `[ref: SDD/Internal API Changes; lines: 628-630]`
     - [ ] A layout equal to the default leaves no trace in the record `[ref: PRD F4-5]`
     - [ ] Reset of one (view, scope, grouping) touches nothing else `[ref: PRD F1-6]`

- [x] **T1.3 `viewLayouts` setting and its fail-closed normaliser** `[ref: SDD/Data Storage Changes; lines: 554-586; PRD F4-8, F6-5]` `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: `[ref: SDD/Internal API Changes; lines: 744-755]`; `src/types/index.ts` normalisers and the
     compile-time guard in `normalizeSettings`; `test/settings/pluginSettings.test.ts` patterns.
  2. Test (RED, `test/settings/viewLayouts.normalize.test.ts`; `test/settings/pluginSettings.test.ts` MOD):
     - each SDD rule is a test: non-object → `{}`; unknown view dropped; non-object scope or grouping map
       dropped; unknown grouping dropped; only allowed fields kept (a hand-edited `board/status.order`
       is stripped, F6-5); non-array field dropped; entries filtered to non-empty strings,
       de-duplicated first-wins; empty field, layout, scope and view dropped;
     - scope keys `"__proto__"` and `"constructor"` survive as data properties and never read a
       prototype member;
     - never throws on arbitrary JSON (fuzz over nested random values); idempotent;
     - always a fresh object (mutating the output leaves the input unchanged);
     - old data without the key, and newer data with unknown views or fields: readable parts load
       (F4-8);
     - `pluginSettings.test.ts`: `DEFAULT_SETTINGS.viewLayouts` is `{}`; `normalizeSettings` routes the
       field through `normalizeViewLayouts`; a round trip of a full record is identical.
  3. Implement: `PluginSettings.viewLayouts`, `DEFAULT_SETTINGS.viewLayouts = {}`,
     `normalizeViewLayouts` beside `normalizeBoardGroupBy`, one `normalizeSettings` line; own-key reads
     with `Object.prototype.hasOwnProperty.call` (no `Object.hasOwn`, ES2020 lib); maps built with
     `Object.fromEntries`.
  4. Validate: suite green; lint, typecheck, typecheck:test clean; mutation-check per the README table
     (T1.3 row).
  5. Success:
     - [ ] Damaged, old and newer layouts load their readable parts with no error `[ref: PRD F4-8]`
     - [ ] No stored order survives for Status `[ref: SDD/Runtime View W4]`

- [x] **T1.4 Phase Validation** `[activity: validate]`

  - Run the full suite, lint, typecheck, typecheck:test, build. Confirm `viewLayout.ts` has no runtime
    import of `obsidian`, `boardGrouping` or `workspaceModel` (types only) and that `types/index.ts` →
    `viewLayout` has no cycle. Check every T1.x mutation result is in its commit body. Verify against
    SDD Data Storage Changes and PRD Business Rules 1, 2, 5, 6, 7.

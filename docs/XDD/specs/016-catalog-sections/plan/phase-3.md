---
title: "Phase 3: Section rendering in the Codex tab"
status: completed
version: "1.0"
phase: 3
---

# Phase 3: Section rendering in the Codex tab

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 385-432]`
- `[ref: SDD/Implementation Examples — planning trace, drawing a TABLE; lines: 498-541]`
- `[ref: SDD/Runtime View; lines: 542-597]`
- `[ref: SDD/ADR-1, ADR-5, ADR-6; lines: 650-715]`
- `[ref: SDD/User Interface & UX; lines: 623-641]`
- `src/panel/renderPanel.ts`, `src/panel/renderers/*.ts`, `src/panel/components.ts`, `src/engines/NativeScopingEngine.ts`
- `test/panel/panelCharacterization.test.ts` and snapshots
- `mockups.html` C1–C5

**Key Decisions**:
- ADR-1: `dvApi.query` + own drawing; no `execute`, no `QueryEngine`, no Component.
- ADR-5: renderers export native drawers and call `deps.kindSections` at the replaced section's position; without the hook they draw inline as today.
- ADR-6: slots in plan order, skeleton, `isCurrent()` drops stale results.

**Dependencies**:
- Phase 1 (all). Phase 2 T2.2 for artifact ids (the registry references them; tests use fixtures).

---

## Tasks

Makes the Codex tab draw each kind section from its view or natively, per section, with count, empty behaviour, drill links, loading and error states.

- [x] **T3.1 Native drawers and the built-in registry** `[activity: refactor]`

  1. Prime: the seven native sections (research §1–2), `PanelDeps` `[ref: SDD/ADR-5]`
  2. Test: characterization snapshots unchanged with no hook; with a recording hook, each renderer calls it exactly once at the replaced position and omits the native section; `BUILT_IN_SECTIONS` has 7 entries, unique ids, each `kind` in `SCHEMA_KINDS`, each `artifactId` among the built artifact ids, each `drawNative` drawing the same DOM as before.
  3. Implement: export `drawCharacterAppearsIn`, `drawLocationScenesHere`, `drawObjectAppearsIn`, `drawLoreReferencedBy`, `drawPlotlineScenes`, `drawBookScenes`, `drawScenePlotlines`; `PanelDeps.kindSections?`; `src/sections/builtinSections.ts`.
  4. Validate: snapshots identical; mutation-check (registry kind typo; hook called twice); lint; typecheck.
  5. Success: frame and collection sections unchanged `[ref: PRD/F3 AC-6]`; `[ref: SDD/ADR-5]`

- [x] **T3.2 `planSections`** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: traced example and Complex Logic `[ref: SDD; lines: 498-515, 590-597]`
  2. Test: `test/sections/sectionPlan.test.ts` — every row of the trace; default order (built-in first, then user by name); unknown ids in `order` dropped, missing appended; `off` removes in both forms; missing record or missing file → native; Dataview not ready (`index.initialized` false) → native / hidden; user section for two kinds appears in both; `sectionEmpty` carried; built-in `nativeEmpty` carried.
  3. Implement: `src/sections/sectionPlan.ts` (pure, injected `fileExists`, `dataviewReady`).
  4. Validate: unit tests; mutation-check (fallback per panel instead of per section; ignore `off`); lint; typecheck.
  5. Success: per-section fallback `[ref: PRD/F3 AC-2]`; off in neither form `[ref: PRD/F7 AC-2]`; order `[ref: PRD/F7 AC-3]`

- [x] **T3.3 `runSectionQuery`** `[activity: integration]` `[parallel: true]`

  1. Prime: `readFencedBlock`, the `[[this]]` rewrite in `DataviewDqlEngine`, `getDataviewApi` `[ref: SDD/Error Handling; lines: 577-589]`
  2. Test: `test/sections/SectionQuery.test.ts` — passes the subject path as `originFile`; rewrites `[[this]]` (shared helper extracted from the DQL engine, engine tests unchanged); maps table/list results; `successful:false` → `{ok:false,error}`; TASK/CALENDAR → "Sections support TABLE and LIST queries."; no block or two blocks → the SDD message; Dataview gone between plan and query → error result, no throw.
  3. Implement: `src/sections/SectionQuery.ts`; extract `rewriteThisLink` into a shared helper.
  4. Validate: unit tests; DQL engine tests green; lint; typecheck.
  5. Success: `[ref: SDD/ADR-1]`; error handling rows `[ref: SDD/Error Handling]`

- [x] **T3.4 `drawViewSection`** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `section()`, `stampLinkEl`, `emptyLine`; C1, C3, C4, C5b `[ref: SDD/Implementation Examples — Drawing a TABLE; lines: 516-524]`
  2. Test: `test/sections/drawViewSection.test.ts` — header label, count = rows, view label with `title` = note path (P1); TABLE → `table.sf-vtable` with `th scope="col"`; Link cells carry `data-sf-link` = `Link.path`; arrays joined with links kept; other values via `value.toString`; LIST → link rows; empty: `hide` → nothing, `{text}` → that text, `native` → `nativeEmpty` or "Nothing yet."; error → `.sf-sec-err` "Dataview: …"; `drawLoadingSection` → header + skeleton with `aria-busy`; no inline styles.
  3. Implement: `src/sections/drawViewSection.ts`; styles `.sf-sec-view`, `.sf-vtable`, `.sf-skel`, `.sf-sec-err` in `styles.css`.
  4. Validate: unit tests; `noInlineStyles` green; stylelint; mutation-check (count from headers; Link cell as plain text).
  5. Success: count and empty `[ref: PRD/F4 AC-1..4]`; links as native `[ref: PRD/F5 AC-1..3]`; C1/C3/C4/C5b look

- [x] **T3.5 `SectionSlots` and wiring** `[activity: frontend-ui]`

  1. Prime: `NativeScopingEngine.render` deps construction; `SidebarView._renderGen`; C2, C5a `[ref: SDD/Primary Flow; lines: 546-576]`
  2. Test: `test/sections/SectionSlots.test.ts` — slots in plan order regardless of resolve order (deferred promises); stale results dropped when `isCurrent()` turns false; native slots drawn synchronously; hint `role="status"` "N sections need Dataview." only when hidden user sections exist; error in one slot leaves others drawn. Integration (`test/integration/codex-sections.test.ts`): location note with mock Dataview → view table; without Dataview → native list identical to before; click on a view row drills in (and Cmd/Ctrl opens) through the real `_onBodyActivate`; edit mode unchanged.
  3. Implement: `src/sections/SectionSlots.ts` (`fillKindSections`); `NativeScopingEngine` passes `kindSections` with plan inputs (settings, views, artifact records, `fileExists`, Dataview readiness) and `isCurrent` from the view's generation.
  4. Validate: unit + integration tests; characterization snapshots unchanged without views; mutation-check (append in completion order; skip `isCurrent`); lint; typecheck.
  5. Success: `[ref: PRD/F3 AC-1..3,5]`; hint `[ref: PRD/F6 AC-5]`; `[ref: SDD/ADR-6]`

- [x] **T3.6 Phase Validation** `[activity: validate]`

  - Full suite, lint, typecheck, build. Compare drawn states against `mockups.html` C1–C5; raise any divergence before continuing. Known, recorded divergences (README decisions 2026-12-14, T3.4/T3.5): LIST as native rows, shared shimmer skeleton, hint link deferred to T4.2, C4c plotline/book empty text is the native wording ("No scenes in this plotline yet.").

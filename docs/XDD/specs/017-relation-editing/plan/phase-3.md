---
title: "Phase 3: Shared chip editor and the Anvil"
status: completed
version: "1.0"
phase: 3
---

# Phase 3: Shared chip editor and the Anvil

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 371-445]` (`LinkEditingSeams`, `ChipEditorOptions`, `renderChipEditor`)
- `[ref: SDD/Example: Untouched values survive; lines: 532-538]`
- `[ref: SDD/ADR-2; lines: 718-727]`
- `[ref: SDD/Runtime View, Anvil variant; lines: 556-596]`
- `src/editor/fieldControls.ts` (`chipControl`, `singleLinkControl`, `chipEl`, `addEl`, `entryEl`, CON-4 listener discipline), `src/editor/fieldCommit.ts`, `src/anvil/AnvilView.ts:1122-1190`
- `mockups.html` K5 (unresolved look, P4), K6 (alias), K7 (Anvil)

**Key Decisions**:
- ADR-2: `chipEditor` reports the full list; it never writes and never decides when to save.
- Marker attributes (`data-sf-ed-chip-*`, `data-sf-ed-field`) stay unchanged — live flows depend on them.
- P4: one unresolved look (dashed, muted, not a link, tooltip "No note with this name yet").

**Dependencies**:
- Phase 1 (T1.1, T1.4), Phase 2 (T2.1, T2.2).

---

## Tasks

Delivers one chip implementation with suggestions and unresolved styling, and puts it into the Anvil editor pane without changing the Anvil's immediate-write behaviour.

- [x] **T3.1 `chipEditor`** `[activity: frontend-ui]`

  1. Prime: current chip code in `fieldControls.ts:436-610`; existing chip tests in `test/editor/fieldControls.test.ts`, `chipLinks.test.ts` `[ref: SDD/ADR-2]`
  2. Test: `test/editor/chipEditor.test.ts` — renders one chip per value with ×; `max:1` hides add while filled and shows it after ×; × calls `onChange` with the list minus that item, focus moves to the cell; add → entry box (one at a time), Enter adds `toWikilink(text)` for link rows / text for free rows, blank ignored, Escape removes the box; `attachSuggest` seam is called with targets/held/onPick, and `onPick(link)` adds it; `held()` reflects the current list; untouched items passed verbatim (`[[A|b]]` survives a remove of another item); label uses `wikilinkLabel`, link marker uses `wikilinkTarget`; `resolves` false → unresolved class, no `data-sf-link`, tooltip; no seams → behaves exactly as today's chips. Moved chip tests from `fieldControls.test.ts` keep their assertions. Also (T1.1 code-review follow-ups): `wikilinkLabel("[[A|]]")="A"` and `("[[]]")="[[]]"`; `toWikilink("![[a.png]]")` unchanged; the × aria-label reads `Remove <alias>` for an aliased chip. Phase-1 drift finding 4: in a link row (incl. a `Multi` promoted to `MultiFile`), an item that is plain text rather than a `[[wikilink]]` renders as a plain chip — no link marker, not unresolved-styled — and is written back verbatim.
  3. Implement: `src/editor/chipEditor.ts` extracted from `fieldControls.ts`; `chipControl`/`singleLinkControl` become thin adapters (`onChange` → `report`, single projects `values[0] ?? null`).
  4. Validate: unit tests; mutation-check (re-serialise items on change → F4 test fails; ignore `max` → single test fails; mark unresolved as link → P4 test fails); lint; typecheck.
  5. Success: chips, add, remove, unresolved and alias behave as signed off `[ref: PRD/F3 AC-1..AC-4, F4 AC-1..AC-3]`; `[ref: mockups K5, K6]`

- [x] **T3.2 Anvil wiring: targets and link seams** `[activity: frontend-ui]`

  1. Prime: `AnvilView._renderFields` (l.1122-1171), `FieldCommitter`, `FieldControlDeps` `[ref: SDD/Runtime View; lines: 556-596]`
  2. Test: `test/main.editorPane.test.ts` / `test/editor/fieldCommit.test.ts` additions — Anvil builds the model with `GENERATED_RELATION_TARGETS`; a `pov` entry box gets suggestions limited to characters; picking writes `pov: "[[Mara Stoneway]]"` with exactly one `processFrontMatter` and one undo step; × on a list chip writes once, one step; a failed write restores the previous chips (existing rule, now through `chipEditor`); an unresolved stored link renders with the unresolved look.
  3. Implement: `FieldControlDeps` extends `LinkEditingSeams`; `AnvilView` creates one `LinkCandidateSource` (plugin scoping service, `globalFolderScope(settings)` getter) and passes `attachSuggest`/`resolves` seams with the note's path as `sourcePath`.
  4. Validate: unit + integration tests; mutation-check (drop targets argument → kind test fails); lint; typecheck; typecheck:test.
  5. Success: Anvil offers the same suggestions and keeps writing immediately, one step per change `[ref: PRD/F2 AC-8]`; `[ref: mockups K7]`

- [x] **T3.3 Phase Validation** `[activity: validate]`

  - Run all Phase 3 tests and the full suite. Verify no Anvil behaviour other than suggestions/unresolved/alias changed (existing editor and undo suites green). Lint, typecheck, typecheck:test. Report mutation checks.

## Validation record (2026-12-15)

- Suite gate: 310 files, 6261 passed, 1 skipped — no new failures vs. baseline 9df29aa; typecheck, typecheck:test, lint clean.
- Mutation checks (from the implementer reports, each restored):
  - T3.1 (91b30b1, 232d9f9): re-serialise items → F4 verbatim tests fail; ignore `max` → max-1 test fails; mark unresolved as link → P4 test fails; box handles Enter/Escape with a seam → single-owner and Escape tests fail; Escape always cancels → listing test fails; plain-text item treated as link → drift-4 test fails; drop `button.focus()` / `listed = false` in `close()` → focus and blur-close tests fail.
  - T3.2 (b8b41e0): drop targets argument → kind, held, rollback and main scope tests fail; skip seams to sections; `_restore` without links; factory without `kindOf`; wrong `sourcePath`; folder scope captured once; editorPane not spreading links; suggestions on free rows — each fails at least one test.
- Drift: PASS, no blocking drift (findings 2–10 low/accepted; screen-reader "Unresolved" text logged in the README).

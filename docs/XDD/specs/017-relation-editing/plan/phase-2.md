---
title: "Phase 2: Candidates and the suggestion popover"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Candidates and the suggestion popover

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 371-445]` (`LinkCandidateSource`, `attachLinkSuggest`)
- `[ref: SDD/Example: Candidate selection (traced); lines: 485-519]`
- `[ref: SDD/Example: Enter rule; lines: 520-531]`
- `[ref: SDD/ADR-3, ADR-4, ADR-5; lines: 728-754]`
- `[ref: SDD/Implementation Gotchas; lines: 862-872]`
- `mockups.html` K2, K5 (P2 hint line), K9 (P1 kind label)
- `src/settings/suggesters.ts` (`TagSuggest`), `src/scoping/ScopingService.ts` (`classify`), `src/scoping/folderScope.ts`
- `test/__mocks__/obsidian.ts` (`AbstractInputSuggest` l.1191-1227, `fileToLinktext` l.729)

**Key Decisions**:
- ADR-3: candidates = markdown files in folder scope, of a target kind, not already held; fuzzy on basename; cap 50.
- ADR-4: Enter takes a suggestion only after ↑/↓ since the last keystroke; a tap/click always picks; the rule is shared with `TagSuggest`.
- ADR-5: a picked file becomes `[[fileToLinktext(file, sourcePath, true)]]`.
- P1: kind label only when `targets.length > 1`. P2: empty list shows "No matching <kind plural> — Enter adds “<text>” as a new link".

**Dependencies**:
- Phase 1 (T1.1 `wikilinkText` for held-link resolution).

---

## Tasks

Enables kind-aware, scope-aware suggestions behind a seam that the editors attach to.

- [x] **T2.1 `LinkCandidateSource`** `[activity: domain-modeling]` `[parallel: true]`

  1. Prime: traced walkthrough `[ref: SDD/Example: Candidate selection; lines: 485-519]`; `classify`, `inFolderScope`, `globalFolderScope`; `prepareFuzzySearch` in `obsidian.d.ts` (add to the mock only with its real signature)
  2. Test: `test/links/linkCandidates.test.ts` — reproduces the walkthrough table (kind, scope, held, match dropping exactly the listed files); `targets` undefined → all in-scope notes; held links matched by resolved path (alias/heading forms count as held); empty query lists by name; ranking by score then name; cap respected; settings read per call (change scope between calls → new result); `linkTo` uses `fileToLinktext(file, source, true)` and wraps in `[[ ]]`, ambiguous name → path form; `resolves` true/false via `getFirstLinkpathDest(wikilinkTarget(raw))`.
  3. Implement: `src/links/linkCandidates.ts` with `createLinkCandidateSource(app, scoping, folderScope, limit = 50)`.
  4. Validate: unit tests; mutation-check (skip kind filter; skip scope; skip held; drop `true` arg in `fileToLinktext`) — each must fail a test; lint; typecheck.
  5. Success: only notes of the right kind in scope, minus held ones `[ref: PRD/F2 AC-1, AC-2, AC-3, AC-4, AC-5, AC-9]`; shortest unambiguous link `[ref: PRD/F2 AC-6]`

- [x] **T2.2 Link suggestion popover with the shared Enter rule** `[activity: frontend-ui]` `[parallel: true]`

  1. Prime: `TagSuggest` E1c logic `[ref: SDD/ADR-4; lines: 737-746]`; mockups K2, K5, K9
  2. Test: `test/links/linkSuggest.test.ts` — `getSuggestions` delegates to the source with targets/held/sourcePath; Enter without ↑/↓ calls the free-text path with the typed text (not the highlighted file); ↓ then Enter calls `onPick` with `linkTo(file)`; mouse selection always picks; typing after ↓ resets the pick flag; kind label rendered only for multi-kind targets (P1); empty result renders the P2 hint naming the kind; Escape closes the popover. `test/settings/suggest.test.ts` (existing TagSuggest E1c tests) stays green after the rule is factored out.
  3. Implement: extract the arrow-pick flag into a small shared helper used by `TagSuggest` and the new `LinkSuggest extends AbstractInputSuggest<TFile>` in `src/links/linkSuggest.ts`; `attachLinkSuggest(app, input, opts)` with an `onTyped` callback for free text.
  4. Validate: unit tests; mutation-check (Enter always picks → free-text test fails; label always shown → P1 test fails); lint; typecheck.
  5. Success: keyboard and tap behave as signed off `[ref: PRD/F2 AC-7]`; free text reachable by Enter `[ref: PRD/F3 AC-1]`; `[ref: mockups K2, K5, K9]`

- [x] **T2.3 Phase Validation** `[activity: validate]`

  - Run all Phase 2 tests and the full suite. Verify against SDD ADR-3/4/5 and mockups P1/P2. Lint, typecheck, typecheck:test. Report mutation checks.

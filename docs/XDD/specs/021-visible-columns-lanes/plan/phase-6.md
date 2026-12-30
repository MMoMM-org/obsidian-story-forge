---
title: "Phase 6: Integration, live run and docs"
status: completed
version: "1.0"
phase: 6
---

# Phase 6: Integration, live run and docs

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Quality Requirements; lines: 1469-1500]` — correctness, no writes, parity, accessibility, contrast, persistence
- `[ref: SDD/Acceptance Criteria; lines: 1502-1542]`
- `[ref: SDD/Risks and Technical Debt; lines: 1544-1599]`
- `[ref: SDD/Runtime View W1–W7; lines: 1012-1139]`
- `[ref: PRD/Success Metrics; Tracking Requirements]` — the verification points that replace telemetry
- Mockups C1–C10, T1a/b, P1, P2, P3a/b, L1, S1 (light and dark, desktop and phone)
- Code and docs: `test/live/kanban.ts`, `test/live/sceneStages.test.ts` (the spec 020 live pattern),
  `test/live/capture.ts`, `test/live-unit/`, `docs/live-testing.md`, `README.md`, `docs/anvil.md`,
  `docs/configuration.md`, `docs/gap-analysis.md` (G3), `docs/storyline-analysis.md` (lane options)

**Key Decisions**:
- Perf tests are not run (standards: noise here, never unannounced; the SDD adds none).
- The live run is on the host; it is prepared here and its result reported from the user's run. The
  container cannot launch Obsidian.
- Live keys are trusted CDP key events (the Obsidian keymap note); placement is asserted, not only
  content (fixed-position lesson); one launch per device (mobile emulation reloads the window).

**Notes from phase 4 (T4.6, 2026-12-29)** — check in the live run:
- On a phone, a tap anywhere on a panel row's 44 px cell toggles its checkbox (the tap area is the label's `::before`).
- Light theme (L1): contrast of the muted strip, chip and note text has only been reasoned about, not seen.

**Notes from phase 5 (2026-12-29)**:
- Focus is not restored after the Board header chevron, the collapsed strip, or the settings row returning to its first state (Cancel / Reset all settled); the spec has no rule for these. Check them in the live run with the keyboard; candidate follow-up issue, not a 021 defect.
- `docs/anvil.md:86` still lists only POV / Location / Plotline under "Group swimlanes by": add Character (T6.3).
- The Timeline bar now draws a visible "Group swimlanes by" label (`.sf-ws-tlkey-label`, dimmed with the select in Rail mode) per T1a/T1b; check it in both themes.
- A layout save goes through `_saveLayouts → dataFile.update`, not `saveSettings` (SDD corrected); the save-failure Notice is once per run of failures.

**Dependencies**:
- Phases 1–5.

---

## Tasks

This phase proves the feature end to end in jsdom and in real Obsidian on the test vault, and documents
it for writers.

- [x] **T6.1 Integration tests across the four views** `[ref: SDD/Quality Requirements; lines: 1471-1493; PRD F2-3, F4-1, F4-6, F5-5, F6-7, F9-1, F9-2, F12-3]` `[activity: test-strategy]`

  1. Prime: `test/integration/boardGroupBy.integration.test.ts` and
     `test/integration/sceneStages.integration.test.ts` (composition through `main.ts`).
  2. Test (`test/integration/viewLayouts.integration.test.ts` NEW):
     - the PRD primary journey through the plugin: hide two stages, collapse Done, switch to Act,
       reorder, hide Act 4, reload settings, reopen: both groupings as left; another book natural
       (F4-1);
     - no-write sweep over every layout action in all four views, Reset all included:
       `processFrontMatter`, `vault.modify` and the journal untouched (F9-1, F12-3);
     - default parity (CON-6): with an empty record every view's DOM equals today's except the listed
       additions (layout buttons, two bars, chevron and "…", Character option);
     - drops across every column pair with a hidden middle column and a collapsed column, and with the
       layout changed between arm and drop: no entry targets a hidden or refused column; entries equal
       the pre-spec entries for the same pair (F2-3, F6-7, F9-2);
     - W5 rename end to end: rename a stage in the FileClass; the old hidden entry is ignored, the
       unknown column shows; rename back hides it again (F4-6);
     - an outside frontmatter edit moves a scene into a hidden column; counts update (F5-5).
  3. Implement: the integration test file only; fix any gap found against the SDD (deviation protocol).
  4. Validate: suite green; mutation-check per the README table (T6.1 row).
  5. Success: `[ref: PRD/Success Metrics; Quality]`; `[ref: SDD/Quality Requirements]`

- [x] **T6.2 Live run on the test vault** `[ref: SDD/System-Wide Patterns; Logging and observability; PRD F1-1, F1-2, F4-1, F7-3, F9-1, F10-1, F10-4, F10-5, F10-6]` `[activity: test-strategy]`

  1. Prime: `docs/live-testing.md` (spec 020 section as the pattern); `test/live/kanban.ts`,
     `test/live/capture.ts`; mockups C2a, C3, C4a, C9, C10a/b, T1a, P1, P2, P3b, L1, S1.
  2. Test (`test/live/viewLayouts.test.ts` NEW, helpers in `test/live/layout.ts` NEW, pure helper tests
     in `test/live-unit/layout.test.ts` NEW), on a temp copy of `test/StoryForge`:
     - desktop: open the Board, open "Columns" with a trusted Enter, Tab to a checkbox, Space hides
       `outline`; button reads "Columns · 1 hidden", chip present before "No status"; Esc returns focus
       to the button (F10-1); panel placement asserted below the button inside the leaf;
     - collapse Done with the chevron; a real mouse drag of a card onto the strip writes status and
       `order` (vault diff), the live region says "Dropped in done, collapsed"; one undo restores (F7-3);
     - Timeline swimlane by Character, hide a lane, the note shows; Plotgrid and Plotlines bars present
       with their buttons (F1-1, F1-2);
     - restart round trip: relaunch on the same copy, the same layout is back (F4-1);
     - only `data.json` changes for layout actions: vault diff of notes and FileClasses empty (F9-1);
     - phone launch (`emulateMobile(true)`): the bar wraps, the panel is a bottom sheet, row controls are
       at least 44 px (measured), chevron and "…" visible without hover (F10-4, F10-5);
     - `STORY_FORGE_LIVE_SCREENSHOTS=1`: capture C2a, C3, C4a, C9, C10a, C10b, T1a, P1, P2, P3b, S1, each
       dark and light, into `test/live/output/screenshots-021-<ts>/` (F10-6 compared by eye).
  3. Implement: the live test, helpers and live-unit tests; a "Spec 021" section in
     `docs/live-testing.md` (host command, what each step checks, what stays by hand: touch drag on a
     real phone, screen reader speech, contrast by eye against L1). The run itself is done on the host
     (`npm run build && npx vitest run --config vitest.live.config.ts test/live/viewLayouts.test.ts`).
  4. Validate: live-unit tests green in the container and mutation-checked (T6.2 row); the user's host
     run passes; screenshots compared with the mockups by the user.
  5. Success: `[ref: PRD/Success Metrics; Adoption, Engagement]` — every view has the control on the
     real vault; hide, reorder and collapse each take at most 3 interactions from the bar.

- [x] **T6.3 Writer and project documentation** `[ref: SDD/Directory Map; lines: 530; PRD F1–F12]` `[activity: documentation]` `[parallel: true]`

  1. Prime: `README.md` feature list, `docs/anvil.md`, `docs/configuration.md`, `docs/gap-analysis.md`
     G3, `docs/storyline-analysis.md` lane options table.
  2. Test: the docs name the Columns / Lanes / Groups control in each view, hide, reorder (not for
     Status, and why), Board collapse and the strip as a drop target, the chip and notes, the header
     menu, the Character swimlane key, per-scope and per-grouping memory, Rail and Plotlines collapse now
     remembered, "Reset layout" and "Reset all view layouts", display-only (no note written), and the
     layout record and layout step as a pattern for later views (`docs/anvil.md`); no stale claim that
     columns are fixed remains.
  3. Implement: update `README.md`, `docs/anvil.md`, `docs/configuration.md` (the `viewLayouts` key and
     the settings row), `docs/gap-analysis.md` (G3 visible columns/lanes closed by #147),
     `docs/storyline-analysis.md` (lane options gain "character"; hide/reorder/collapse recorded as our
     extension); reference #147 and #15.
  4. Validate: markdown lint (if configured) clean; English only; links resolve.
  5. Success: docs match the shipped behaviour `[ref: SDD/Directory Map]`

- [x] **T6.4 Final Validation** `[activity: validate]`

  - `npm test`, `npm run lint`, `npm run typecheck`, `npm run typecheck:test`, `npm run typecheck:mock`,
    `npm run build` green. Every PRD AC has a task and a test (trace table in plan/README.md; replace
    the task trace with test names as spec 020 did). Every mutation result is in the commit bodies and
    copied into the README "Mutation checks" table. Any deviation recorded in the spec
    README decisions log. Spec ready for `/implement` finalisation (xdd-meta Finalize); PR references
    #147 and #15.

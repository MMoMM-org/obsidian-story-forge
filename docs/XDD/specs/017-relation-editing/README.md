# Specification: 017-relation-editing

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-15 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-15 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-15 |
| solution.md | completed | Approved 2026-12-15 (ADR-1..8) |
| mockups.html | completed | K1–K9 signed off 2026-12-15 (P1–P4 accepted as recommended) |
| plan/ | completed | Incremental tier, 5 phases, 17 tasks (approved 2026-12-15) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-15 | Spec scaffolded for #18 (gap G13), part of epic #16 | Next step in `docs/gap-analysis.md` §5 (step 6); G14 half already closed by #19. |
| 2026-12-15 | Scope corrected after research: Workbench chips + completion by kind on both surfaces | The Anvil pane already adds/removes wikilink chips (spec 008 F5, `fieldControls.ts` `chipControl`) but as plain text with no completion. Missing: editable chips in the Workbench Inspector (read-only per 005 F8) and kind-aware completion on both surfaces. See `research.md` §1. |
| 2026-12-15 | Target kind: generated hint from `schema/*.json` + fallback | `schema:gen` emits relation targets into `src/` (like `generatedUiHints.ts`); `_forge` fields complete over their kind(s) via `classifyEntityKind` + folder scope; fields without a hint (user/tier-2/3) complete over all notes in scope. The FileClass `dvQueryString` is not parsed — keeps `optional-plugins.md`'s promise that the editor does not use those queries. Decided with the user. |
| 2026-12-15 | `scene.plotlines` becomes `relation: plotline` (MultiFile) | Its values already are `[[plotline]]` links; as `Multi` it gets free chips, unbracketed adds and no completion. Schema change via `docs/schema-change-runbook.md`; no data migration. Decided with the user. |
| 2026-12-15 | Workbench chips follow the Workbench draft + Save model | Chip add/remove changes a draft; the field turns dirty; Save writes once (one undo step). Consistent with the other Workbench fields, "clicks must not mutate", and 009 U8 (a draft blocks undo). The Anvil keeps its immediate commit. Decided with the user. |
| 2026-12-15 | Free text stays allowed; unmatched links render as unresolved | Completion suggests; Enter on typed text still adds `[[text]]` (forward references are normal in Obsidian; keeps 008's "a value a human could have typed"). Decided with the user. |
| 2026-12-15 | PRD approved; F6 (touch) stays Should | 5 Must features (F1–F5), 2 Should, Could/Won't recorded. 16 relation fields in scope. |
| 2026-12-15 | SDD approved, ADR-1..8 confirmed | Shared `chipEditor` (hosts own saving), generated relation targets (incl. `sf:tag` tokens of a `query`), `LinkCandidateSource` + `AbstractInputSuggest` with the E1c arrow-pick Enter rule, `fileToLinktext`, one `wikilinkText` module, Workbench draft per field, `plotlines` relation + "a field with targets is a link field". |
| 2026-12-15 | Mockups K1–K9 signed off, P1–P4 as recommended | P1 kind label only for multi-kind fields; P2 "no match — Enter adds as new link" hint; P3 Save under the chip row; P4 one unresolved look (dashed, muted, tooltip) on both surfaces. |
| 2026-12-15 | Decomposition tier: Incremental | Classifier recommended Incremental (change_type=feature; 5 Must features; 4 new components + generator). Accepted. |
| 2026-12-15 | Model tier: hard (override) | Classifier recommended frontier (novel_pattern=true; high_risks=2; adr_count=8). User chose hard (no reason given). |
| 2026-12-15 | Deviation (T2.2): `LinkSuggest` is `AbstractInputSuggest<TFile \| NoMatchHint>`, not `<TFile>` (ADR-4) | Signed-off P2 needs a visible "No matching … — Enter adds …" line; an input suggest with an empty list shows nothing, so the hint is a row of its own. Taking the hint row by any means adds the typed text. Behaviour unchanged otherwise. |
| 2026-12-15 | P2 wording for multi-kind / any-note fields: "No matching notes — Enter adds …" | P2 defined only the single-kind form; the generic noun fills the gap (phase-2 drift finding 8). |
| 2026-12-15 | Deviation (T3.1): suggest seam ctx is `SuggestContext { targets?, held, onPick, onTyped, onCancel }`; `attachLinkSuggest` gains optional `onCancel` | SDD ctx had only `{targets, held, onPick}`. With a suggest attached the chip entry box adds no key handler, so the suggest owns Enter and Escape (one owner, no double add); free text arrives via `onTyped`, and Escape with the popover closed drops the box via `onCancel`. Field names match `LinkSuggestOptions`, so hosts pass the ctx straight through. |
| 2026-12-15 | Note suggestions only on link rows (T3.2 gate in `chipControl`) | Free `Multi` lists (e.g. `aliases`) get no note popover and keep plain Enter; matches SDD `ChipSpec.link = type ≠ Multi`. The Workbench adapter (T4.2/T4.3) follows the same rule. Host seams come from one factory, `createLinkEditingSeams(app, source, scoping, sourcePath)` in `src/links/linkEditingSeams.ts`. |
| 2026-12-15 | Unresolved chips also carry screen-reader text "Unresolved" | Accessibility addition beyond P4 (look + tooltip); phase-3 drift finding 3. |
| 2026-12-15 | K3 "added, not yet saved" outline implemented (Workbench only) | Initially skipped by the implementer; spec review held the signed-off mockup as a gate. `chipEditor` option `pending(raw, occurrence)`; the n-th copy of a value is pending when the file holds ≤ n copies. |
| 2026-12-15 | Deviation (T5.1): touch chip × sits inside a 32 px chip, no negative margin | K8's mockup CSS (`mockups.html` l.110) hangs the × over the chip edge with `margin:-6px -4px -6px 0`. The signed-off K8 caption requires ≥ 32 px targets that do not overlap; a hanging 32 px × reaches neighbours and the next wrapped line. The chip is 32 px tall and the × fills its right end; `test/styles/chipTouchStyles.test.ts` forbids negative margins on × and add. Visual result checked against K8 in the T5.4 live run; the mockup is not re-synced to the code. |
| 2026-12-15 | Follow-ups outside this spec (to file as issues) | (1) An edit made while a Workbench save is in flight is then treated as committed (pre-existing scalar pattern, more reachable with chips). (2) An outside change that redraws a clean chip row loses an open entry box. (3) `src/workspace/workspaceModel.ts` keeps a local link regex. |
| 2026-12-15 | Deviation (T5.4): touch layer keyed on `body.is-mobile`, not `body.is-phone` (SDD l.791, l.840) | Live run: desktop mobile emulation at 1920 px sets `is-mobile` + `is-tablet` and keeps hover, so neither `is-phone` nor `(hover: none)` matched and the K8 targets stayed small. `is-mobile` covers phones, tablets (also with a trackpad) and the emulation; `(hover: none)` stays for touch screens outside the mobile app. |
| 2026-12-15 | Implementation complete | Branch feat/017-relation-editing (PR for #18). 5 phases, 17 tasks. Workbench chip editing (draft + Save), kind-aware completion on both surfaces, shared chipEditor, unresolved/alias chips, plotlines as a relation, touch layer. Live journey 13/13 on desktop and phone (Obsidian 1.15.0) after three live-found fixes (4ecc394, ee7b74e, 6f0c2ba). Suite 315 files / 6382 tests; 36 ACs traced (F6 AC-3 keyboard placement manual). Follow-ups: in-flight save edit, redraw drops an open entry box, workspaceModel link regex, self-link suggestion, K8a screenshot framing. |
| 2026-12-15 | Suggestions leave out the note being edited (#104) | Follow-up to F2, decided by the user: no relation field in the schema means a self-link, so `LinkCandidateSource.candidates` drops `sourcePath`. Typing the note's own name still adds the link, as with any free link. |

## Context

Relation and list fields (`pov`, `characters`, `location`, `plotlines`, `world`, `owner`, `related`, …) are editable as free-text chips in the Anvil editor pane (spec 008) but read-only in the Workbench Inspector, and neither surface offers completion over the right entity kind. Done when (issue #18): relation and list fields are editable from the panel — add/remove wikilink chips with completion over the right entity kind — through the existing `frontmatterWriter` seam and journalled by the undo journal (#17).

---
*This file is managed by the xdd-meta skill.*

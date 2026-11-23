---
title: "Phase 8: Tag change flow and settings UI"
status: in_progress
version: "1.0"
phase: 8
---

# Phase 8: Tag change flow and settings UI

## Phase Context

**GATE**: Read all referenced files before starting this phase. **Mockups E1–E6 must be signed off (T1.2).** Build what was signed off; raise any divergence before coding it.

**Specification References**:
- `[ref: SDD/Primary Flow; lines: 630-676]`
- `[ref: SDD/Error Handling; lines: 678-687]`
- `[ref: SDD/Internal API Changes; lines: 474-510]` (`TagChangeService`, `planTagChange`, `applyTagChange`)
- `[ref: SDD/User Interface & UX; lines: 751-770]`
- `[ref: SDD/ADR-64, ADR-65, ADR-66]`
- `docs/XDD/specs/011-configurable-entity-tags/mockups.html`

**Key Decisions**:
- ADR-66: requests are serialised; on confirm the setting is saved first, then story files, catalog, then the note rename.
- Fields do not save themselves; they call `TagChangeService.request` and revert on cancel.
- One `skip-changed` step per confirmed change (ADR-64).

**Dependencies**:
- Phases 1–7.

---

## Tasks

Delivers the user-facing tag change: fields, dialog, apply, notice.

- [x] **T8.1 `planTagChange`** `[activity: backend-api]`

  1. Prime: `TagChangePlan` shape; Runtime step 4
  2. Test: Plan combines `findTagOccurrences` counts (notes, child, merge), `planSetup` with the new tags (`retag` / `skip-edited`), `CatalogService.planRetag`, and imported collections whose source text contains the old tag case-insensitively (empty list when none)
  3. Implement: Create `src/tags/planTagChange.ts`
  4. Validate: Unit tests pass
  5. Success: `[ref: PRD/F3-AC1]`, `[ref: PRD/F3-AC6]`, `[ref: PRD/F7-AC1]`, `[ref: PRD/F7-AC2]`

- [x] **T8.2 `TagChangeService` and `applyTagChange`** `[activity: backend-api]` `[model: hard]`

  1. Prime: Primary Flow and sequence diagram; Error Handling
  2. Test: Second request waits for the first; invalid → inline refusal, no plan; unchanged → nothing; cancel → nothing written, field reverted; confirm "rename": step begins, `registry.set` first, story files `retag`, catalog `retag`, notes renamed with progress every ≤ 10 notes, step committed once; "setting-only": no note touched, field shows "N notes still carry <old tag>"; per-item failures go to skipped lists and failed story files stay pending updates; interruption leaves the setting saved and no partial step; `excludedPaths` built from artifact and catalog records; every `renameNoteTags` entry recorded into the one explicit step; `half-renamed` notes named (they have no journal entries); a note planned `inFrontmatter` that returns no `field` entry is named as "tags property not updated" (stale cache); undo is blocked while the step is open (Phase 6 note)
  3. Implement: Create `src/tags/TagChangeService.ts` (with `applyTagChange`); wire it in `src/main.ts` with registry, stores, journal and the Phase 6 sink
  4. Validate: Unit tests pass; mutation-check the setting-first order and serialisation
  5. Success: `[ref: PRD/F3-AC2]`, `[ref: PRD/F3-AC3]`, `[ref: PRD/F3-AC4]`, `[ref: PRD/F3-AC9]`, `[ref: PRD/F4-AC2]`, `[ref: PRD/F5-AC2]`, `[ref: PRD/F6-AC1]`; `[ref: SDD/ADR-66]`

- [ ] **T8.3 `TagChangeModal` and completion notice** `[activity: frontend-ui]`

  1. Prime: Mockups E3, E4, E5
  2. Test: Dialog shows old/new tag, counts, merge sentence, collapsed lists (story files, catalog, own collections, edited ones as "still uses <old tag>"); with no notes the primary is **Change the tag** and no rename choice; an empty plan skips the dialog; Escape/✕ cancel; progress inside the dialog with no Cancel; notice has no timeout; notice counts renamed/skipped, story files/catalog updated/skipped, names first five skipped, Undo button bound to the step id
  3. Implement: Create `src/tags/TagChangeModal.ts`; notice through `undoNotice`
  4. Validate: DOM tests pass; sentence case; `setTitle` for the title
  5. Success: `[ref: PRD/F3-AC1]`, `[ref: PRD/F3-AC5]`, `[ref: PRD/F3-AC6]`, `[ref: PRD/F3-AC9]`, `[ref: PRD/F4-AC4]`, `[ref: PRD/F5-AC3]`, `[ref: PRD/F7-AC1]`

- [ ] **T8.4 Entity tags group in Settings › Scope** `[activity: frontend-ui]`

  1. Prime: Mockup E1; `src/settings/SettingsTab.ts` (folder fields pattern)
  2. Test: Seven rows in PRD order, each showing the tag in use; reset icon only on overridden rows, requesting the default; commit on blur/Enter calls `request`; refusal shown inline in a polite live region; clearing restores the default; "N notes still carry <old tag>" line after a setting-only change, whose **Rename them…** link requests old → current tag; `openTab` deep link focuses a kind's field
  3. Implement: Create `src/settings/EntityTagsSection.ts`; host it first in the Scope tab, above Vault folders
  4. Validate: DOM tests pass; lint
  5. Success: `[ref: PRD/F1-AC1]`, `[ref: PRD/F1-AC4]`..`[ref: PRD/F1-AC7]`, `[ref: PRD/F3-AC3]`

- [ ] **T8.5 Library Tag field and Change tag** `[activity: frontend-ui]`

  1. Prime: Mockup E2; `src/settings/libraryPanels.ts`, `src/library/collectionStore.ts` (`configureBuiltIn`), `src/anvil/anvilCodexOpts.ts`
  2. Test: Built-in Characters configure panel shows the character entity tag with the "used everywhere" description; committing routes through `TagChangeService.request(…, "configure")`; count line reads from the registry; **Change tag** in an empty Codex collection opens Scope › Entity tags with that kind focused
  3. Implement: Rewire the field and the Change tag action
  4. Validate: DOM tests pass
  5. Success: `[ref: PRD/F1-AC2]`, `[ref: PRD/F1-AC3]`; `[ref: SDD/AC F1, item 2]`

- [ ] **T8.6 Phase Validation** `[activity: validate]`

  - Run full suite, lint, typechecks, build. Compare every UI state with the signed-off mockups.

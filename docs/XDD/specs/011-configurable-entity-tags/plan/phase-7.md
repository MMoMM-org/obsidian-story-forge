---
title: "Phase 7: Rename engine"
status: in_progress
version: "1.0"
phase: 7
---

# Phase 7: Rename engine

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Components; lines: 340-358]` (`findTagOccurrences`, `bodyTagEditor`, `tagRenamer`, `frontmatterWriter.renameTags`)
- `[ref: SDD/Implementation Examples; lines: 548-627]` (`editBody` back to front with verification)
- `[ref: SDD/Complex Logic/Undo/redo of a tokens entry; lines: 707-722]` (offsets relative to the final text)
- `[ref: SDD/Error Handling; lines: 678-687]`
- `[ref: SDD/Implementation Gotchas; lines: 912-922]`
- `[ref: SDD/ADR-61]`; Tag Wrangler (pjeby/tag-wrangler) behaviour notes in the README Decisions Log

**Key Decisions**:
- ADR-61: only metadata-cache tag offsets are edited, verified inside `vault.process`, back to front; then `tags` via `processFrontMatter`; files with an artifact or catalog record are excluded.
- One note is all-or-nothing for its body; frontmatter is written only after a successful body pass; a YAML error reverts that note's body edits.
- Risk "rename damages note text" is High: tests run over a corpus of tricky notes.

**Dependencies**:
- Phase 2. Uses Phase 6's entry types (T6.1) for its return values; can start in parallel against the type definitions.

---

## Tasks

Renames one tag in one note safely and reports exactly what changed.

- [x] **T7.1 `findTagOccurrences`** `[activity: backend-api]` `[parallel: true]`

  1. Prime: Obsidian `getFileCache().tags` / `frontmatter.tags`, `parseFrontMatterTags` (adds `#`)
  2. Test: Finds exact and child tags case-insensitively in body and frontmatter; ignores `canon/characters`; skips non-string `tags` entries; excludes artifact- and catalog-record paths; counts notes, child-tag notes and notes already carrying the new tag (merge count); 2,000-note fixture completes under 1 s
  3. Implement: Create `src/tags/findTagOccurrences.ts` (cache only, no reads)
  4. Validate: Unit tests pass; mock cache built to the real `CachedMetadata` shape
  5. Success: `[ref: PRD/F3-AC8]`, `[ref: PRD/F3-AC10]`; `[ref: SDD/Quality Requirements]` (planning < 1 s)

- [x] **T7.2 `bodyTagEditor`** `[activity: backend-api]` `[model: hard]`

  1. Prime: `editBody` example; Complex Logic
  2. Test: Corpus: tags in code fences, inline code, link targets, URLs, headings, callouts, tables, adjacent punctuation, CRLF, unicode, several tags per line, child tags (`#canon/character/villain` → `#cast/villain`), mixed case; only cached offsets change; any offset not holding the expected token → `{ mismatch: true }` and no edit; returns `TokenEdit[]` and hashes
  3. Implement: Create `src/tags/bodyTagEditor.ts`
  4. Validate: Unit tests pass; mutation-check offset verification and back-to-front order
  5. Success: `[ref: PRD/F3-AC2]`, `[ref: PRD/F3-AC7]`; `[ref: SDD/AC F3, items 2-3]`

- [x] **T7.3 `frontmatterWriter.renameTags`** `[activity: backend-api]` `[parallel: true]`

  1. Prime: `src/inspector/frontmatterWriter.ts` and its journal recorder seam; gotcha "never write `#` into YAML"
  2. Test: Renames exact and child values; merges into an existing new tag without duplicates (case-insensitive dedupe); handles string and list `tags`; leaves non-string entries untouched; returns one `FieldChange` (or `null` when nothing changed); `YAMLParseError` surfaces to the caller
  3. Implement: New `renameTags` operation through `processFrontMatter`
  4. Validate: Unit tests pass
  5. Success: `[ref: PRD/F3-AC2]`, `[ref: PRD/F3-AC6]`

- [x] **T7.4 `tagRenamer` per note** `[activity: backend-api]` `[model: hard]`

  1. Prime: Error Handling; Complex Logic "capture after both writes"
  2. Test: Body pass in `vault.process`, then frontmatter; `tokens` offsets and `afterHash` captured relative to the final text (frontmatter delta applied); mismatch → note skipped "changed while renaming", frontmatter not written; YAML error → body edits reverted, note skipped; write failure → skipped and named; returns `tokens` + `field` entries; undo through Phase 6 restores the note byte-identically; every recorded `TokenEdit` holds only tag tokens (`#…`), never other note text (CON-6, Phase 6 drift note)
  3. Implement: Create `src/tags/tagRenamer.ts`
  4. Validate: Unit tests pass; round-trip rename → undo → redo on the corpus
  5. Success: `[ref: PRD/F3-AC2]`; `[ref: SDD/AC F3, items 2-3]`; `[ref: SDD/Quality Requirements]` (reliability)

- [ ] **T7.5 Phase Validation** `[activity: validate]`

  - Run full suite; throughput check ≥ 50 notes/s on the mock; verify ADR-61 and CON-5/CON-6.

---
title: "Phase 3: Classification and membership"
status: in_progress
version: "1.0"
phase: 3
---

# Phase 3: Classification and membership

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes; lines: 474-490]` (`classifyEntityKind`, `ScopingService`, `CardRenderDeps.kindOf`)
- `[ref: SDD/Directory Map; lines: 375-398]` (scoping, codex, library, anvil, views, bases)
- `[ref: SDD/ADR-55, ADR-57]`
- `[ref: SDD/Pattern Documentation; lines: 734-750]` (host-injected seams, ADR-30)

**Key Decisions**:
- Pure functions take the map as a parameter; hosts close over `registry.current()`.
- Cards get `kindOf` through `CardRenderDeps` rather than reading settings (ADR-30 seam).
- Built-in collections derive their tag from the registry (ADR-56).

**Dependencies**:
- Phase 2.

---

## Tasks

Makes every view classify and select by the configured tags, live.

- [x] **T3.1 `classifyEntityKind` with injected tags** `[activity: domain-modeling]`

  1. Prime: `src/scoping/NoteContext.ts` (`TAG_KIND_MAP`, current classifier and callers)
  2. Test: With character = `people`, a note tagged `People` is a character; a note tagged with the old default is `unknown` unless its `type` names a kind; `type` fallback unchanged; KIND_ORDER precedence unchanged; fantasy notes classify as today via `type`
  3. Implement: Remove `TAG_KIND_MAP`; `classifyEntityKind(tags, type, entityTags)`; update callers and test fixtures to pass `DEFAULT_ENTITY_TAGS`
  4. Validate: Full suite green; mutation-check the case-insensitive comparison
  5. Success: `[ref: PRD/F2-AC1]`, `[ref: PRD/F2-AC4]`, `[ref: PRD/F2-AC6]`

- [x] **T3.2 Scoping and workspace scope** `[activity: backend-api]`

  1. Prime: `src/scoping/ScopingService.ts`, `src/scoping/workspaceScope.ts`, `src/views/SidebarView.ts`
  2. Test: `ScopingService(app, () => tags)` reads the getter on every resolve (change the returned map between calls → new classification); Anvil scene views pick scenes by the configured scene tag
  3. Implement: Constructor takes the getter; pass it through workspace scope and sidebar
  4. Validate: Unit tests pass; typecheck
  5. Success: `[ref: PRD/F2-AC3]`; `[ref: SDD/AC F2, item 1]`

- [x] **T3.3 Cards, collections and built-ins** `[activity: frontend-ui]`

  1. Prime: `src/codex/cardRegistry.ts`, `cards/shared.ts`, `cardTileField.ts`, `collectionResolver.ts`, `builtinCollections.ts`, `src/library/collectionStore.ts`, `src/bases/CardBasesView.ts`, `src/settings/cardPreview.ts`, `src/anvil/AnvilView.ts`
  2. Test: `CardRenderDeps.kindOf` drives card kind (a `people` note renders facts and relations, not a bare name); `resolveCollection`/`claims` match tags case-insensitively; `builtInRow` shows `registry.current()[kind]`; no host reads `settings.builtInCollections[id].tag`; restore the Sidebar library test "follow the built-in's own tag" (removed in T2.3) against a registry-driven tag
  3. Implement: Add `kindOf` to `CardRenderDeps` and supply it from each host; derive built-in tags from the registry; case-insensitive membership
  4. Validate: Unit tests pass; lint
  5. Success: `[ref: PRD/F2-AC2]`; `[ref: SDD/AC F2, item 3]`

- [ ] **T3.4 Live re-render on registry change** `[activity: frontend-ui]`

  1. Prime: `wireLibrary` change signal; `SidebarView` and `AnvilView` refresh paths
  2. Test: One `registry.set` → the Workbench recomputes its context once and every open Anvil layout re-renders once (not once per note); listeners are unregistered on view close
  3. Implement: Subscribe views to `registry.onChange` through the plugin's register helpers; trigger the library change signal so built-in rows re-derive
  4. Validate: Unit tests pass; no listener leak (unsubscribe asserted)
  5. Success: `[ref: PRD/F2-AC5]`; `[ref: SDD/AC F2, item 2]`; `[ref: SDD/Quality Requirements]` (one re-render per change)

- [ ] **T3.5 No stray tag literals** `[activity: validate]`

  1. Prime: `[ref: SDD/AC F1, item 1]`
  2. Test: A test scans `src/` for the seven default tags and fails on any occurrence outside `src/tags/entityTags.ts` (generated files excepted only if they are rewritten in Phase 4)
  3. Implement: Add the scan test; remove remaining literals
  4. Validate: Mutation-check: re-add one literal → test fails
  5. Success: Single source by construction `[ref: SDD/ADR-55]`

- [ ] **T3.6 Phase Validation** `[activity: validate]`

  - Run full suite, lint, typechecks. Verify ADR-55/57 and PRD Feature 2.

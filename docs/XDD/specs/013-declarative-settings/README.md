# Specification: 013-declarative-settings

Move Settings › Story Forge onto `PluginSettingTab.getSettingDefinitions()` (Obsidian 1.13
declarative settings API), issue #60. Acceptance criteria and the owner's target shape are in the
issue (decision update 2026-11-27): declarative only, no `display()` fallback, `minAppVersion`
≥ 1.13.0, brand header as the first `render` row (`searchable: false`), sidebar `icon`, general
settings below the header without a heading, sections as `group`, large areas as `page`, editable
collections as `list`, `aliases` for search, `render` callbacks return a cleanup function or
`undefined`. Every existing setting keeps its stored value and `data.json` shape.

## Inventory (main after 0.3.0)

Today: `SettingsTab.display()` draws `HeaderSection`, then a three-tab strip (Library, Scope,
Behaviour). `openTab(tab, { configure, focus })` is the deep link used by the Codex (**Change tag**
→ Scope › Entity tags field focused, E1d; Library › configure panel, P10), by **Rename them…** and
by the tag change dialog.

| Tab | Group | Setting | Control today | Declarative fit |
|---|---|---|---|---|
| — | header | name · version · author · Documentation, tagline | `HeaderSection` | `render`, `searchable: false` |
| Library | Collections | list of collections, each with Workbench/Anvil switches, enable box, provenance, used-by, **Configure** panel (tag, excluded folders, "same as Scope"), Remove, Import | `LibrarySection` (447 lines) | `list` of `render` rows, or a `page` with a custom `SettingPage` |
| Library | Cards | list of Cards with enable box, provenance, used-by, Preview, Sample from | `CardsSection` (251 lines) | `list` of `render` rows, or part of the Library page |
| Library | Collections from the repo | Folder for collections from the repo | text + folder suggest | `control: folder` |
| Scope | Entity tags | 7 tag fields: commit on Enter/blur → refusal line, tag-change dialog, ↺ reset, still-carry line with Rename them…, popover | `EntityTagsSection` (285 lines) | a `page` of 7 `render` rows (a `control: text` cannot open the dialog or show the still-carry line) |
| Scope | Vault folders | FileClasses folder | text + folder suggest | `control: folder` |
| Scope | Vault folders | Excluded folders (comma list) | text + multi-folder suggest | `render`, or a `list` with `addItem` + `onDelete` (changes the editing model) |
| Scope | Story files | Templates folder, Schema reference folder | text + folder suggest + normalizer | `control: folder` with `validate` |
| Scope | Story files | Set up story files: status line + button + hint | status + button | `action` row with a `desc` fragment, or `render` |
| Behaviour | Links and cards | Link click action | dropdown | `control: dropdown` |
| Behaviour | Links and cards | Open note from card title | toggle | `control: toggle` |
| Behaviour | Undo history | Keep undo history across restarts | toggle (with side effect) | `control: toggle` + `setControlValue` override |
| Behaviour | Undo history | Clear undo history | button | `action` |

## Open design questions (before the mockup)

1. **Deep links.** The 1.13 API has no public call to open a declarative `page`. Today the Codex
   jumps to Scope › Entity tags with a field focused (E1d, PRD 011 F1-AC3) and to a Library
   configure panel (P10).
2. **Where the Library lives.** The collection and card lists are interactive tables with nested
   configure panels; a `list` of `render` rows keeps them on the main page, a `page` moves them
   one click away.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-11-27 | Declarative only, `minAppVersion` ≥ 1.13.0, no fallback; header as first `render` row | Owner decision on #60 |
| 2026-12-03 | Deep links land on the root page with the sub-page's entry highlighted; the user clicks once more. Opening a page directly is tracked in #75 | No public API opens a declarative `page`; owner accepts the extra click until Obsidian adds one |
| 2026-12-03 | Library is a `page` (Collections, Cards, Collections from the repo) | Owner choice; keeps the nested configure panels off the root page |
| 2026-12-03 | Entity tags is a `page` too: entry shows "All default" / "N changed" and a warning status while notes still carry an old tag | Owner: a tidier root page. Deviates from spec 011 E1d / PRD 011 F1-AC3: **Change tag** no longer focuses the field directly, it highlights the entry (#75) |
| 2026-12-03 | Mockups D1–D8 signed off | Owner sign-off ("passt") |
| 2026-12-03 | Library and Entity tags pages are custom `SettingPage`s drawn by the existing sections, not `items` | Keeps the signed-off rows (lists, configure panels, tag dialogs, live repaint) unchanged; a `list` of `render` rows cannot host the nested panels |
| 2026-12-03 | Excluded folders is a `render` row with a text field, not a `text` control | A `text` control would lose the folder suggester that completes the comma-separated segment being typed |
| 2026-12-03 | The Configure panel's link reads "Entity tags" instead of "Scope › Entity tags"; the checkbox still reads "Same as Scope" | The Scope tab is gone; the checkbox label is signed off in D4 and the docs say "Scope" is the Excluded folders setting |
| 2026-12-04 | No + on the Collections heading; both lists keep their add row (+ Browse repo… / + Import from vault…) | Owner, after the live check: the heading + only repeated Import, and only for Collections; one add row per list is consistent |

## Build log

- 2026-12-03 — implemented on `feat/60-declarative-settings`: `SettingsTab.getSettingDefinitions()`
  (root page D1), `DrawnPage` sub-pages for Library (D3, D4) and Entity tags (D8), entry summaries
  and the warning status (D1, D2), `reveal()` deep links with the highlighted entry (D5, #75),
  `icon = "hammer"`, `minAppVersion` 1.13.0. The test mock draws definitions and pages
  (`_render`, `_openPage`, `_close`); `test/helpers/settingsPages.ts` opens them. New tests
  mutation-checked (11 mutations, all killed). Live run in Obsidian pending.

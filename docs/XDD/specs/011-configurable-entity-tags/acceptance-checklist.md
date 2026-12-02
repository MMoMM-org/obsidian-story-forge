# Spec 011 — Acceptance checklist (T9.3)

Each SDD acceptance criterion (`solution.md` § Acceptance Criteria) maps to a **live** scenario
(real Obsidian over CDP, `test/live/`) or to the **unit** test that already covers it against the
fake. A box is ticked only after the live run on macOS has passed and its screenshots have been
compared with the signed-off `mockups.html`.

**Status (2026-12-02):** all boxes ticked. Final live run `results-2026-12-02T12-15-28` on macOS,
Obsidian 1.15.0: journey J1–J10 and all 17 screenshot states passed (27/27), images compared with
the mockups (runs 6–8). The strings below were confirmed by the user on 2026-12-02.

## How to run (macOS)

```bash
npm run build                                   # the live tests load build/main.js
npm run test:live                               # the T9.3 journey (tagChange.test.ts)
STORY_FORGE_LIVE_SCREENSHOTS=1 npm run test:live              # + one capture run per mockup state
STORY_FORGE_LIVE_SCREENSHOTS=1 STORY_FORGE_LIVE_ONLY=E3d,E5c npm run test:live   # some states only
npm run live:open                               # the same isolated Obsidian, by hand (Ctrl-C ends it)
npm run live:open -- --keep                     # … and keep the temp vault afterwards
```

| Variable | Default | Purpose |
|---|---|---|
| `OBSIDIAN_BIN` | `/Applications/Obsidian.app/Contents/MacOS/Obsidian` | The Obsidian executable. Absent → every live test is skipped. |
| `OBSIDIAN_EXPECT_VERSION` | (none) | Fail the launch on another version, e.g. `1.15.0`. |
| `STORY_FORGE_LIVE_SCREENSHOTS` | off | `1` runs the screenshot matrix (one launch per state; slow). |
| `STORY_FORGE_LIVE_ONLY` | all | Comma list of states for the screenshot run. |
| `STORY_FORGE_LIVE_WINDOW` | `1920x1200` | Desktop capture size. |
| `STORY_FORGE_LIVE_PLUGINS` | none | Extra plugins from `test/StoryForge` to enable (only if their `main.js` is present). |
| `STORY_FORGE_LIVE_KEEP` | off | Keep each temp vault and log its path. |
| `STORY_FORGE_LIVE_BUILD` | `build` | Where the built plugin is. |

Every launch uses a temp copy of `test/StoryForge` and a temp profile; the real vault and your own
Obsidian profile are never written, and your normal Obsidian can stay open. Output (gitignored):
`test/live/output/results-<ts>.log` (every test's outcome; for a failure its message, diff and
stack, written on every run), `live-<ts>.log` (every step and failure probe), `obsidian-<ts>-<pid>-<n>.log`
(each launch's stdout/stderr), `screenshots-<ts>/<state>-<device>-<theme>.png` and `manifest.json`
(viewport height, tiles, brightness and attempts per shot).

## Scenarios

**Journey** (`test/live/tagChange.test.ts`, one launch; story files set up and "Characters by
role" installed through the plugin's own dialogs first):

| Step | What it proves |
|---|---|
| J1 refusals | `my scenes` and `canon/location` refused inline with the exact reasons; no dialog; `data.json` and every vault file unchanged |
| J2 cancel | Dialog → Cancel: field shows the tag in force; nothing written (byte compare) |
| J3 rename | Dialog counts = character notes (story files and catalog left out); "Rename in N notes" → notice "N notes renamed"; every note now carries `#cast`, none `#canon/character` |
| J4 child tags, code | `Live Villain`: `tags` Property and inline child tags renamed (`cast/villain`); both code fences, inline code, the URL and `#canon/characters` byte-identical; `sf-views/characters-in-scene.md` byte-identical |
| J5 story files, catalog | `fc-character.md` and `characters-by-role.base` rewritten to `cast` |
| J6 views | Workbench (on Mara) lists Jonas Kell under Characters; Anvil Codex Characters shows every character; the editor shows the FileClass fields (role, status, occupation) |
| J7 Characters by role | The installed base renders the characters in Bases |
| J8 undo | Jonas Kell edited after the rename; undo → notice names him; vault byte-identical to before the rename except `Jonas Kell.md` |
| J9 redo | "Redid:" notice; `cast` saved again; the others renamed again; Jonas Kell left as edited |
| J10 setting-only | Location → `places` with "Only change the setting": notice "No note was changed; N notes still carry #canon/location"; no note written (only story files/catalog); Scope row shows "N notes still carry … no longer tracked as locations. Rename them…" |

**Screenshots** (`test/live/screenshots.test.ts`, `test/live/screenScenarios.ts`): one launch per
state, the data mix built with real notes and checked in the DOM before capture. Default variants:
desktop and phone × light and dark; E1e and E3e: 400 px, dark.

| State | Data mix / how it is reached | Refs |
|---|---|---|
| E1a | Fresh install; Scope; 7 default fields, no ↺ | PRD F1-AC1, D1, D7 |
| E1b | Character → `people`, Only change the setting; still-carry line, ↺, "Default: …" | PRD F3-AC3, D1, D2 |
| E1c | Four mockup refusals (+ two unmocked ones on Location and Lore, see below) | PRD F1-AC6, F1-AC7 |
| E1d | No character note in the vault; Codex › Characters (empty) › Change tag → Character field focused, text selected | PRD F1-AC3 |
| E1e | E1b + Lore `canon` refused; 400 px dark | PRD F3-AC3, F1-AC7 |
| E2a | Character = `people` (setting only) with 3 crowd notes; Library › Characters › configure | PRD F1-AC2 |
| E3a | Villain with child tags, story files, repo collection; commit `cast` | PRD F3-AC1, D4, D6 |
| E3b | 3 notes already tagged `people`; commit `people` → merge line | PRD F3-AC6 |
| E3c | Plotline notes dropped from the copy; Plotline → `arc` → "No note carries", one primary | PRD F3-AC5 |
| E3d | fc-scene.md and the repo base edited; "My villains" (.base) and "Cast list" (DQL) imported; lists expanded | PRD F4-AC4, F5-AC3, F7-AC1, D4 |
| E3e | E3a at 400 px dark | PRD F3-AC1, D6 |
| E4a | 2,000 bulk character notes; captured while "Renaming notes: n of N"; undone between variants | ADR-66, SDD Quality, D3 |
| E5a | Rename with an edited story file → "kept #canon/character because you edited it", Undo button | PRD F3-AC9, ADR-65, D5 |
| E5b | Only change the setting → "No note was changed; N notes still carry …" | PRD F3-AC3, D5 |
| E5c | Rename, then an occupation edit in the Anvil editor, then the notice's Undo | ADR-65 |
| E6a | Rename, then undo | PRD F6-AC1 |
| E6b | Rename, a renamed note edited, then undo → named | PRD F6-AC2 |

**Unreachable** (`UNREACHABLE` in `screenScenarios.ts`):

- **E1f** — a failed change needs the settings save or a vault write to throw mid-change. Live that
  means patching Obsidian or the plugin (no test hooks in `src/`, no app-wide patches); a read-only
  `data.json`/folder is platform-dependent and would also break the undo journal. Covered by
  `test/settings/EntityTagsSection.test.ts` and `test/settings/libraryTab.test.ts`.

Not induced live either (no state of its own, the line is unit-covered): E5a's "N notes left
unchanged because they changed while renaming" (needs a write racing the rename) —
`test/tags/applyTagChange.test.ts`, `test/tags/tagChangeNotice.test.ts`.

## Acceptance criteria

**Feature 1 — one tag per type [PRD F1]**
- [x] Every entity tag from `EntityTagRegistry.current()`; no default tag literal in `src/` outside `entityTags.ts` — unit: `test/tags/noStrayTagLiterals.test.ts`
- [x] Configure panel Tag field and **Change tag** go through `TagChangeService.request` — live: E2a (field shows the entity tag), E1d (Change tag → Scope field); unit: `test/settings/libraryTab.test.ts`, `test/main.tagChanges.test.ts`
- [x] An invalid value: reason inline, settings, notes and files unchanged — live: J1, E1c, E1e; unit: `test/tags/validateEntityTag.test.ts`, `test/settings/EntityTagsSection.test.ts`
- [x] A stale `builtInCollections[id].tag` in `data.json` is ignored — unit: `test/library/collectionStore.test.ts` ("ignores a stale per-collection tag…"), `test/settings/pluginSettings.test.ts`

**Feature 2 — classification [PRD F2]**
- [x] `classifyEntityKind` with the registry in ScopingService, Cards and workspace scope — live: J6 (Workbench, Codex cards after the rename); unit: `test/scoping/ScopingService.tags.test.ts`, `test/scoping/workspaceScope.test.ts`, `test/codex/cardKindOf.hosts.test.ts`
- [x] A registry change re-renders the Workbench and every Anvil layout once, without reload — live: J6 (no reload between rename and views); "once": unit `test/anvil/AnvilView.entityTagsLive.test.ts`, `test/views/SidebarView.entityTags.test.ts`, `test/main.test.ts`
- [x] Case-insensitive matching for classification and membership — unit: `test/tags/entityTags.test.ts`, `test/scoping/NoteContext.test.ts`, `test/panel/collectionSections.membership.test.ts`

**Feature 3 — dialog and rename [PRD F3]**
- [x] A valid, different tag opens the dialog with `planTagChange` counts — live: J3, E3a–E3e; unit: `test/tags/planTagChange.test.ts`, `test/tags/TagChangeModal.test.ts`
- [x] Rename edits inline tokens at cached offsets and the `tags` Property, exact and child, nothing outside `cache.tags` — live: J3, J4 (byte compare of code, links, look-alikes); unit: `test/tags/bodyTagEditor.test.ts`, `test/tags/tagRenamer.test.ts`
- [x] A cached offset that no longer holds the token: note left unchanged and reported — unit: `test/tags/bodyTagEditor.test.ts` (mismatch), `test/tags/tagRenamer.test.ts`, `test/tags/applyTagChange.test.ts`
- [x] Cancel writes nothing and reverts the field — live: J2; unit: `test/tags/TagChangeService.test.ts`
- [x] Files with an artifact or catalog record are left out of the note rename — live: J3 (dialog count excludes them; J5 rewrites them as story files instead); unit: `test/tags/findTagOccurrences.test.ts`

**Feature 4 — story files [PRD F4]**
- [x] `{{sf:tag.<kind>}}` resolved on create and on update/missing/retag — live: world setup (Set up story files writes resolved files), J5; unit: `test/artifacts/resolvePlaceholders.test.ts`, `test/artifacts/planSetup.test.ts`, `test/artifacts/executePlan.test.ts`
- [x] A confirmed change rewrites `retag` story files and records their tags; edited ones listed as keeping the old tag — live: J5, E3d, E5a; unit: `test/artifacts/executePlan.sink.test.ts`
- [x] A failed `retag` write counts as an update in the status line and Library hint — unit: `test/artifacts/storyFilesStatus.test.ts`, `test/artifacts/storyFilesWiring.test.ts`

**Feature 5 — catalog [PRD F5]**
- [x] Install verifies the unresolved checksum, writes the resolved text, stores `catalogChecksum`, `installedParams.tags`, resolved `installedSourceChecksum` — live: world setup installs "Characters by role" through the repo browser; unit: `test/catalog/catalogResolvedInstall.test.ts`
- [x] A confirmed change rewrites unedited installed catalog files using the tag and skips edited ones — live: J5, E3d; unit: `test/catalog/catalogRetag.test.ts`

**Feature 6 — undo [PRD F6]**
- [x] One `skip-changed` step per confirmed change with setting, managed and note entries — live: J8 (one undo restores notes, setting, story files and catalog); unit: `test/tags/applyTagChange.test.ts` ("pushes one step holding every entry")
- [x] Undo skips and names entries changed since, restores the rest — live: J8, E6b; unit: `test/undo/undoJournal.entries.test.ts`, `test/undo/stepLabel.retag.test.ts`
- [x] A v1 journal file reads as `overwrite` steps of `field` entries — unit: `test/undo/journalStore.v2.test.ts`

**Feature 7 — own collections [PRD F7, Should]**
- [x] The dialog lists imported collections whose source names the old tag — live: E3d; unit: `test/tags/planTagChange.test.ts`, `test/tags/TagChangeModal.test.ts`

**Drift and build**
- [x] `schema:check` fails on a default tag literal in a shipped source; `build-catalog` on a tag placeholder in DataviewJS — unit: `test/schema/schemaCheck.test.ts`, `test/catalog/buildCatalog.test.ts`

## Strings to confirm from the screenshots

Collected from every "to confirm at T9.3" entry in the spec README's decision log. "Shown in" names
the capture where you can read the string; "not captured" ones need `npm run live:open` (steps
given) or stay unit-covered — say if you want a capture added.

| # | String (decision log entry) | Shown in |
|---|---|---|
| 1 | "canon/character/hero is a child of the Character tag. Choose a tag that is not a parent or child of another type's tag." (2026-11-22, two refusals) | E1c, Location row |
| 2 | "A tag cannot contain an empty level (//)." (2026-11-22) | E1c, Lore row |
| 3 | Field aria-label "<Kind> tag" (T8.4) | Not visible in an image; every scenario finds the fields by it, so a passing run confirms it |
| 4 | Plural kind noun "no longer tracked as locations" (T8.4) | J10 (log line); visible by `live:open` → change Location with Only change the setting |
| 5 | Singular still-carry forms per kind, "1 note still carries … a character / a location / …" (T8.4) | Not captured (every mix has several notes); unit `test/settings/EntityTagsSection.test.ts` |
| 6 | E1f fallback reason "an unexpected error" (T8.4) | Not reachable (E1f) |
| 7 | Singular dialog forms "1 note carries", "Rename in 1 note" (T8.3) | Not captured; unit `test/tags/TagChangeModal.test.ts` |
| 8 | "N of them use a child tag." without an example (frontmatter-only children) (T8.3) | Not captured (the villain also has inline children, so E3a shows the example form) |
| 9 | " (DataviewJS)" after an own collection (T8.3) | Not captured (E3d imports a .base and a DQL note: " (Dataview)") |
| 10 | Keeps items as buttons named by their visible text (T8.3) | E3d (lists expanded) |
| 11 | "Character tag changed to #cast", "N notes renamed", "… kept #canon/character because you edited it" (E5 wording as built) | E5a |
| 12 | Completion notice for Only change the setting, heading-only when nothing still carries (T8.3) | E5b shows the form with a still-carry line; heading-only not captured |
| 13 | Skip lines: "… left unchanged because they were moved or deleted: …", "… because they could not be written: …", "… may be half-renamed, and undo cannot restore them: …", "… still have #old in their tags Property: …", "… because you edited them", "N story files and N collections could not be updated: …", "0 notes renamed" (T8.3) | Not captured (need failures mid-rename); unit `test/tags/tagChangeNotice.test.ts` |
| 14 | Undo heading "Undid: change the character tag to #cast", restored line (T6.3) | E6a, E6b |
| 15 | "N notes left as they are because they changed since the rename: …" (E6b) | E6b; J8 checks the singular "1 note left as it is because it changed since the rename: Jonas Kell" |
| 16 | Redo "Redid: …" / "… reapplied" (T6.3) | J9 asserts "Redid:"; not captured — `live:open`, rename, undo, then the Redo command |
| 17 | "since the undo", unlabelled "changed afterwards" / "then undo this change.", "1 story file left as it is because …", "The entity tags setting was changed again since, so it stays as it is.", "Nothing to undo", "Couldn't undo the change(s) in …" (T6.3) | Not captured; unit `test/undo/stepLabel.retag.test.ts`, `test/undo/undoNotice.test.ts` |
| 18 | "Undo the later change first" + "A newer change is on top of the undo history. Undo it, then undo the tag change." (E5c, as built) | E5c |
| 19 | "A tag change is still running. Undo once it has finished." / Redo variant (T8.2) | Not captured (needs an undo during E4a); unit `test/undo/undoJournal.busy.test.ts` |
| 20 | Story files: retag reason "The character tag changed to #cast." (several kinds: "The character and location tags changed to #cast and #places."), "… It keeps #canon/character.", Library hint "Your entity tags changed, and these files still use the old tags.", chip "tag update", status "N updates available." (T4.4) | Not captured: no signed-off mockup covers the story files dialog. `live:open` → change a tag with an edited story file → Command palette › Set up story files. Unit: `test/artifacts/StoryFilesModal.test.ts`, `test/settings/storyFilesSettings.test.ts` |

## What to report back after the Mac run

1. That `npm run test:live` finished, with or without `STORY_FORGE_LIVE_SCREENSHOTS=1`.
2. Nothing else is needed: the log files, the images and `manifest.json` under `test/live/output/`
   are read afterwards, and every capture is compared with its mockup state before a box is ticked.

# Story Forge M1 — Live Testing Checklist

> **Vault:** `test/StoryForge/` (Wardens of Moonharbor seed data)
> **Build:** `npm run dev` (hot-reload via pjeby/hot-reload v0.3.0)
> **Scope:** Phase 4 / spec 001-core-infrastructure

This checklist covers every M1 PRD acceptance criterion.  For each item the
automated coverage is cited where it exists.  Items marked **REQUIRES MANUAL
RUN** cannot be verified headlessly — the GUI must be open in Obsidian.

---

## Automation coverage key

| Symbol | Meaning |
|--------|---------|
| AUTO   | Covered by an existing automated unit test (file + test name cited) |
| PARTIAL | Core logic is unit-tested; the GUI wiring still needs a visual smoke-check |
| MANUAL | No automated equivalent; requires a live Obsidian session |

---

## 1  Open panel via ribbon icon and command palette

| Step | Expected | Coverage |
|------|----------|----------|
| 1a. Click the `book-open` ribbon icon | Story Forge panel docks in the right sidebar; title "Story Forge" visible | PARTIAL — `test/main.test.ts > addRibbonIcon` asserts the icon is registered; panel open behaviour is GUI-only |
| 1b. Close the panel; run command "Story Forge: Open panel" | Same panel re-opens | PARTIAL — `test/main.test.ts > addCommand registers 'open-panel'` asserts the command is registered; actual reveal is GUI-only |
| 1c. Trigger the ribbon or command a second time when panel is already open | No duplicate panel created; existing panel is revealed | AUTO — `test/views/SidebarView.registration.test.ts > activateView > calling activateView twice → only one leaf created` |

Status: ✅ verified by maintainer 2026-07-15 (1a, 1b, 1c)

---

## 2  No note open → S2 empty state

| Step | Expected | Coverage |
|------|----------|----------|
| 2a. Open the panel when no markdown note is active | Body shows "No note open" empty state | AUTO — `test/views/SidebarView.rendering.test.ts > S2 — no note state > renders the no-note empty state` |
| 2b. Header shows "—" title and "—" badge | | AUTO — same test |

Status: AUTO ✓

---

## 3  Non-markdown file focused → S3 state

| Step | Expected | Coverage |
|------|----------|----------|
| 3a. Focus a Canvas or PDF | Body shows "Story Forge follows Markdown notes." | AUTO — `test/views/SidebarView.rendering.test.ts > S3 — non-markdown file` |
| 3b. Panel title shows the file name | | AUTO — same suite |

Status: AUTO ✓

---

## 4  Non-entity markdown note → S4 state

| Step | Expected | Coverage |
|------|----------|----------|
| 4a. Open `getting-started.md` (no `#canon/*` or `#manuscript/*` tag, no `type` field) | Panel shows "not an entity" badge; body explains the note isn't tracked | AUTO — `test/views/SidebarView.rendering.test.ts > S4 — non-entity (non-md file or non-entity md)` and `test/views/SidebarView.follow.test.ts > active-leaf-change … non-entity → S4` |
| 4b. Header title shows note basename | | AUTO — same suites |

Status: AUTO ✓

---

## 5  Open Scene 1 → S6 resolved state with pov/characters/location/plotlines

| Step | Expected | Coverage |
|------|----------|----------|
| 5a. Open `10 Manuscript/Wardens of Moonharbor/Scene 1 - The Extinguished Fire.md` | Panel badge shows "scene"; body shows stub with resolved entities: Mara Stoneway (pov), Mara Stoneway + Tobias Ferro (characters), Moonharbor Lighthouse (location), The Dying Light (plotlines) | PARTIAL — `test/views/SidebarView.rendering.test.ts > S6/S7 resolved context > renders resolved context stub with entity rows` verifies the rendering shape; `test/scoping/ScopingService.resolve.test.ts` verifies entity extraction from frontmatterLinks. GUI wiring of both into the live panel requires manual check. |
| 5b. Title shows "The Extinguished Fire" | | AUTO — rendering tests cover title update |

Status: ✅ verified by maintainer 2026-07-15 (badge + entity rows visible in vault)

---

## 6  Open Mara Stoneway → S7 resolved state (character entity)

| Step | Expected | Coverage |
|------|----------|----------|
| 6a. Open `30 Canon/31 Characters/Mara Stoneway.md` | Badge shows "character"; body shows resolved context stub (relations from her frontmatter) | PARTIAL — same as item 5; character classification tested in `test/scoping/ScopingService.classify.test.ts > classifies character tag` |
| 6b. Header title shows "Mara Stoneway" | | AUTO — rendering tests cover title update |

Status: ✅ verified by maintainer 2026-07-15 (character badge + rows visible)

---

## 7  Pin Mara + switch notes → panel stays on Mara (S8)

| Step | Expected | Coverage |
|------|----------|----------|
| 7a. With Mara Stoneway open, click the pin button (📌) | Panel freezes; pin button shows `aria-pressed="true"` and `sf-pin-active` class; "pinned" tag appears in header | AUTO — `test/views/SidebarView.pin.test.ts > pin toggle: activating pin > pin button gets aria-pressed=true and sf-pin-active class` |
| 7b. Switch to Scene 1 while pinned | Panel still shows Mara Stoneway | AUTO — `test/views/SidebarView.pin.test.ts > when panel is pinned, active-note changes are ignored` |
| 7c. Click pin button again to unpin | Panel resumes following; on next note switch it follows again | AUTO — `test/views/SidebarView.pin.test.ts > togglePin releases the pin and sets source to follow` |

Status: AUTO ✓ (DOM behaviour verified; visual confirm is nice-to-have)

---

## 8  Reload → saved view record persists

| Step | Expected | Coverage |
|------|----------|----------|
| 8a. Call `store.setRecord("my-view", {...})` from the dev console, reload the plugin | After reload, `store.getViews()` returns "my-view" intact | PARTIAL — `test/store/ViewStore.test.ts > setRecord then getViews returns the record` verifies round-trip via the port; `test/main.test.ts > clobber guards > ViewStore.setRecord does NOT drop settings` verifies co-existence with settings. The live data.json round-trip through Obsidian's storage requires manual confirmation. |
| 8b. Saving settings after a view record is written does not erase the record | | AUTO — `test/main.test.ts > clobber guards > saveSettings does NOT drop the views map` |
| 8c. Settings persist across reload | | AUTO — `test/main.test.ts > settings persist across reload > settings loaded from data.json are reflected in plugin.settings` |

Status: ✅ verified by maintainer 2026-07-15 — `store.setRecord("console-test", …)` wrote `{ views: { "console-test": … } }` to `data.json`; survived "Reload app without saving" (`getViews()` still returned it); `deleteRecord` removed it, leaving `{ views: {} }`.

---

## 9  Rapid note switches → panel coalesces (no flicker)

| Step | Expected | Coverage |
|------|----------|----------|
| 9a. Switch notes 5× quickly | Panel settles on the last note after the debounce window | AUTO — `test/views/SidebarView.follow.test.ts > rapid leaf switches within debounce window coalesce to the LAST note` |

Status: AUTO ✓

---

## 10  Plugin unloads cleanly — no orphaned listeners

| Step | Expected | Coverage |
|------|----------|----------|
| 10a. Disable the plugin from Settings → Community Plugins | No JS console errors; no orphaned event listeners (devtools Memory/Listeners panel) | PARTIAL — `test/main.test.ts > T4.2 lifecycle cleanup > SidebarView listeners are registered via registerEvent (tracked)` asserts listeners go through registerEvent (so Obsidian cleans them up); `test/views/SidebarView.registration.test.ts > all listeners registered via registerEvent` verifies the same at view level; `test/views/SidebarView.follow.test.ts > onClose cancels the debounced follow function` confirms debounce cancel. Visual console check in Obsidian is GUI-only. |
| 10b. Plugin does NOT detach leaves on unload (preserves user layout per obsidianmd guidance; Obsidian releases the registered view type natively) | Sidebar view type is unregistered by Obsidian; the leaf position is preserved for the next load | AUTO — `test/main.test.ts > does NOT detach leaves on unload (obsidianmd guidance — preserve layout)` |

Status: ✅ verified by maintainer 2026-07-15 — disabling the plugin removed the panel with no console errors; re-enabling restored it (ribbon/command work again).

---

## PRD Feature → Test Mapping

| Feature | Acceptance Criterion (abbreviated) | Test file(s) | Status |
|---------|-------------------------------------|--------------|--------|
| F1: Panel shell | Ribbon/command opens panel | `test/main.test.ts > addRibbonIcon`, `addCommand` | AUTO (registration); GUI (visual) |
| F1: Panel shell | Switches note → header updates | `test/views/SidebarView.follow.test.ts` | AUTO |
| F1: Panel shell | No note → empty state | `test/views/SidebarView.rendering.test.ts > S2` | AUTO |
| F1: Panel shell | Non-markdown → S3 message | `test/views/SidebarView.rendering.test.ts > S3` | AUTO |
| F1: Panel shell | Not-entity → S4 state | `test/views/SidebarView.rendering.test.ts > S4`, `SidebarView.follow.test.ts` | AUTO |
| F1: Panel shell | Rapid switches coalesce | `test/views/SidebarView.follow.test.ts > debounce coalesce` | AUTO |
| F1: Panel shell | Unloads cleanly, no orphaned listeners | `test/main.test.ts > T4.2`, `test/views/SidebarView.registration.test.ts` | AUTO (structural); GUI (visual) |
| F2: Pin | Pin freezes subject | `test/views/SidebarView.pin.test.ts > activating pin` | AUTO |
| F2: Pin | Pinned → ignores active-note changes | `test/views/SidebarView.pin.test.ts > active-note changes ignored` | AUTO |
| F2: Pin | Unpin resumes following | `test/views/SidebarView.pin.test.ts > togglePin releases pin` | AUTO |
| F3: Entity-context resolution | Scene note → resolver produces entity list with fields + kinds | `test/scoping/ScopingService.resolve.test.ts` | AUTO |
| F3: Entity-context resolution | Unresolved link → reported, no crash | `test/scoping/ScopingService.resolve.test.ts > unresolved link` | AUTO |
| F3: Entity-context resolution | Non-entity target → marked as unknown | `test/scoping/ScopingService.resolve.test.ts` | AUTO |
| F3: Entity-context resolution | Metadata change → context refreshes | `test/views/SidebarView.follow.test.ts > metadataCache changed re-resolves` | AUTO |
| F3: Entity-context resolution | Resolver testable without Obsidian | All `test/scoping/` tests (run in jsdom) | AUTO |
| F4: View store | Record round-trips intact | `test/store/ViewStore.test.ts > setRecord then getViews` | AUTO |
| F4: View store | Malformed fields → safe defaults | `test/store/types.test.ts > applyDefaults` | AUTO |
| F4: View store | Shared data file — no settings clobber | `test/main.test.ts > clobber guards` | AUTO |
| F4: View store | Delete absent record → safe no-op | `test/store/ViewStore.test.ts > deleteRecord` | AUTO |

---

## Items requiring a manual run

The following items have no automated equivalent and require a live Obsidian
session with `test/StoryForge/` as the vault:

- [x] 1a. Ribbon icon opens the panel visually — verified 2026-07-15
- [x] 1b. Command palette "Story Forge: Open panel" opens the panel — verified 2026-07-15
- [x] 5 (visual). Scene 1 shows badge "scene" and the entity rows for pov/characters/location/plotlines — verified 2026-07-15
- [x] 6 (visual). Mara Stoneway shows badge "character" and her entity rows — verified 2026-07-15
- [x] 8 (live storage). `store.setRecord` + plugin reload → record still present in `data.json` — verified 2026-07-15 (write → reload → still present → `deleteRecord` clean)
- [x] 10 (console). Disabling plugin produces no JS console errors and leaves no listeners — verified 2026-07-15 (clean disable/enable, no errors)

> **Note:** The full GUI pass — open panel, follow, states S2–S9, resolved entity
> rows, pin/unpin, styling, **live `data.json` record persistence across reload**,
> and **clean disable/enable** — was walked through and verified by the maintainer
> on 2026-07-15. All checklist items pass. Automated results above are real
> (172 tests).

---

## Spec 009 Phase 1: live spike (2026-11-05)

A throwaway build (never committed) added a capture-phase `keydown` listener on `activeDocument`
and on each popout document (`workspace.on("window-open")`). It showed a Notice for every Mod+Z
and Mod+Shift+Z. In the Anvil and the Workbench it called `preventDefault` and `stopPropagation`
when the target was inside the view.

| Item | Action | Result |
|------|--------|--------|
| (a) | Anvil, after clicking a Codex card, Mod+Z | Key received. `inside=false`: the target is the document body, because a card does not keep focus. The real handler treats the body as the active view's (`onBody`, SDD ADR-37 example). |
| (b) | Anvil, caret in a text field with typed text, Mod+Z | Key received, `inside=true`. **The field's text was unchanged**, so `preventDefault` ran before the field's own undo. Our handler is first. |
| (c) | Workbench, a field and empty space | Key received. `inside=true` only with a text field focused, otherwise the body (as in a). |
| (d) | Markdown note, Mod+Z | Notice shown, nothing prevented. Obsidian's editor undo works as normal. |
| (e) | Anvil in a popout window | Same behaviour as the main window, so the key arrives through `window-open`. |

**OQ-1 resolved: yes.** ADR-37 stands.

**Found on the way, not part of 009:** in a popout Anvil, clicking a different card does nothing.
`AnvilView._onClick` starts with `target instanceof HTMLElement`, which is false for an element
from the popout's window realm. The Undo key handler must use Obsidian's `instanceOf`. See the
note in SDD ADR-37.

**T1.2 (dev deploy keeps unknown files):** a dummy `undo-journal.json` in the deployed plugin folder
survived `npm run build` with an identical sha256 (`fd945c97…`). `esbuild.config.mjs` only copies
and writes files; it never deletes. A full Obsidian restart also left it unchanged (same sha256). The dummy file was then removed and the normal build redeployed.

## Spec 009 Phase 2: palette undo (2026-11-06)

Build at 2b283d2, vault `test/StoryForge/`, Mara Stoneway in the Anvil editor.

| Step | Action | Result |
|---|---|---|
| 1 | Change `status` in the Anvil editor | Written to frontmatter |
| 2 | "Story Forge: Undo last change" | Old value back, provisional notice shown |
| 3 | "Story Forge: Redo last change" | New value back |
| 4 | Undo, full Obsidian restart, then Redo | Redo still available after the restart, so the journal persisted and loaded |
| 5 | Undo/Redo with an empty stack | "Nothing to undo" / "Nothing to redo" |

All five passed. Side note: a `processFrontMatter` write reformats the whole frontmatter block. It
expands flow lists, drops redundant quotes, and drops inline comments (`height: 168  # cm`). The
values stay the same. This is Obsidian's behaviour on every frontmatter write, not the journal's.
The note was restored from git afterwards.

## Spec 009 Phase 3: gestures and pending work (2026-11-06)

Build at 078abcf, vault `test/StoryForge/`, Anvil Kanban board. The `draft` column held Scene 1
(`order` 1), Scene 2 (2) and Scene 6 (6).

| Step | Action | Result |
|---|---|---|
| 1 | Drag Scene 3 from `outline` between Scene 1 and Scene 2 | RENUMBER: Scene 1 → 10, Scene 3 → 20 (and `status` → `draft`), Scene 2 → 30, Scene 6 → 40 |
| 2 | "Undo last change" | One step restores all four notes: Scene 3 back in `outline` with `order` 3, the others at 1, 2, 6 |
| 3 | "Redo last change" | The whole drag is back |
| 4 | Anvil: edit Scene 3's `title` without leaving the field, then "Undo last change" | No refusal. The palette took focus, the blur fired `change` and committed the title as its own step, and undo reverted that step. This is the SDD gotcha "Focus moves on a button click" |
| 5 | Workbench: an unsaved field edit, then "Undo last change" | No refusal: the drag was undone and the Workbench draft stayed unsaved. Expected for now, because the Workbench probe arrives in Phase 4 (T4.3) |

The persisted journal confirms steps 1 and 4. The redo stack held the title step
(`The Black Cliffs` → `The Black Cliffs!`) and the drag step, with all four files and the five
changes listed in step 1.

**Finding for Phase 5:** with the palette as the trigger, an Anvil draft can never reach the probe,
because opening the palette commits it. The Anvil `draft` probe only matters for Mod+Z with focus
outside the draft field. That case also commits on blur, so it is close to unreachable. Keep it as
a cheap guard; the live walk in Phase 6 checks the Workbench refusal instead.

**Found on the way, not part of 009:**
- Kanban cards show only the title, the status and the tag. Storyline's cards carry more
  (POV, location, synopsis), so this is a gap against the reference model. Closed by spec 018
  (#33): cards now show subtitle, characters and location.
- Clicking a card with the grab cursor focuses it but does not switch the editor pane. Only a
  click near the title (pointer cursor) does. Storyline opens the scene on any click on the card.

The scene notes were restored from git afterwards (`processFrontMatter` reformat only).

## Spec 009 Phase 4: Workbench refresh and the undo probe (2026-11-07)

Build at b9d5f25 (docs-only commits since), vault `test/StoryForge/`. Mara Stoneway open in the
editor, the Workbench on Mara.

| Step | Action | Result |
|---|---|---|
| 1 | Workbench: save `nickname` Spark → Spark2, then hand-edit it in the note to Spark3 | The Workbench shows Spark3 without a click (#30 fixed) |
| 2 | Workbench: unsaved text in `occupation`, then hand-edit `age` in the note to 20 | 20 shows, the `occupation` draft stays. The caret is not in the field, because clicking into the editor moved focus there. The test step was wrong, not the code (see step 2b) |
| 2b | Workbench: typing in `occupation`; `age` changed on disk from outside (a shell write, no click) | 22 shows, the draft and the caret stay where they were; typing goes on without a click (U10, ADR-54) |
| 3 | "Undo last change" with the `occupation` draft unsaved | Refused with the provisional notice, nothing written (T4.3 probe) |
| 4 | Leave edit mode, "Undo last change" | `nickname` back to Spark, with a conflict notice naming `nickname` (the file held Spark3) |
| 5 | Pin the Workbench on Mara, open another note, "Redo last change" | The pinned Workbench shows the redone value at once (ADR-51) |

**Not a bug:** undo did not touch `age`. The journal records only Story Forge's own writes
(ADR-44); a hand edit in the note is undone with the editor's own undo.

Mara Stoneway was restored from git afterwards (`processFrontMatter` reformat only).

## Spec 009 Phase 5: controls, notices, keys and settings (2026-11-08)

Build at bfe18d8, vault `test/StoryForge/`, light and dark theme, compared side by side with the
signed-off `mockups.html` (U1–U11, narrow width for U3).

| Area | Result |
|---|---|
| Anvil ↶ ↷, Workbench ↶ ↷, notices, Mod+Z, settings "Undo history" | As signed off |
| Anvil header, light theme | The zoom buttons (− ⊙ +) kept Obsidian's grey button look with no hover change, while ↶ ↷ had a white background and a grey hover |
| Anvil header, dark theme | The ↶ glyph was light grey, and a disabled ↷ was almost invisible; the zoom glyphs were full white |

**Fix (0f4a654), user decision:** the zoom and undo controls share one chrome. The background is
`--background-primary` with a hover background, and the glyph is `--text-normal`. A disabled
control shows a `--text-muted` glyph with no dimming. The Workbench buttons are unchanged.

**Found, filed:** on the Board, a card can only be dropped onto another card, and nothing shows
where it will land. Filed as #34 (an insertion line between cards).

The vault notes touched by the test were restored from git (`processFrontMatter` reformat and a
test `height` value only).

## Spec 009 Phase 6: live walk (2026-11-11)

Build at 9289bb2 (the code is unchanged since 0f4a654), vault `test/StoryForge/`. Walk items from
the SDD's live walk list; item 1 is recorded under Phase 1.

| Item | Action | Result |
|---|---|---|
| 2 | Anvil editor pane (opened by a click on a Board card title): change `status`, Cmd+Z with the caret in the field, then Cmd+Shift+Z | Undo and redo apply; the caret stays in the field. Passed |
| 3 | Type in an Anvil text field without committing, Cmd+Z | Only the typed text is undone; no journal step, no notice. Passed |
| 4 | Workbench: save a field, Cmd+Z; then an unsaved Workbench draft on the same note and ↶ in the Anvil | Undone; the Anvil undo is refused with "Save your edit first (<note>)". Passed |
| 5 | Board drag that renumbers, one Cmd+Z; again with Cmd+Z right after the drop | Every note restored by one step, also within 200 ms of the drop. Passed |
| 6 | Anvil change, then the same value edited by hand in the YAML, ↶ then ↷ | Conflict notice; redo restores the hand value. Passed |
| 7 | Change a field, rename the note, ↶; change a field, delete the note, ↶ | The undo follows the rename. After the delete: "Nothing to undo", because the delete drops the note's records and the emptied step (AC-F10.2). That is correct; the test instruction expecting a vanished notice was wrong (that notice is for a note missing at apply time, AC-F10.3, covered by tests). Passed |
| 8 | Anvil change, quit and restart Obsidian | The ↶ tooltip names the change and ↶ undoes it. A production rebuild (`npm run build`, 2026-11-08) left `undo-journal.json` in place. Passed |
| 9 | Setting "Keep undo history across restarts" off; restart; on again; change; Clear | The file is gone from the plugin folder and `data.json` holds `"keepUndoHistory": false`; after the restart "Nothing to undo"; Clear shows "Undo history cleared" and disables ↶. Passed |
| 10 | Obsidian Sync on two devices | **Not run**: no second device. OQ-2 stays open |
| 11 | #30: save a Workbench field, then hand-edit the same value in the YAML | The Workbench shows the hand value without a click. Passed |
| 12 | A user hotkey Cmd+Z bound to "Undo last change"; two Anvil changes, one Cmd+Z | Only one change is undone (ADR-53 guard). The hotkey was removed afterwards. Passed |
| 13 | Codex tab: change a field shown on a character card, ↶; the same for a scene `status` on the Timeline tab | The card, the editor pane, the Workbench and the Timeline show the restored value without a click. Passed |
| 14 | README "Undo" read by the user | Confirmed (AC-S.1, AC-S.2) |
| — | Anvil in a popout window: click, Enter and Space on ↶ ↷ | All three work. Passed |

**Performance** (SDD Quality Requirements):

| Target | Live (Obsidian) | Benchmark (real code, mock vault, no disk IO) |
|---|---|---|
| Undo of a 10-file step ≤ 500 ms | 3.9 ms for a 1-file step, timed around `processFrontMatter` from the command to the last write. The vault has 6 scenes and the measured drag touched one note, so a 10-file step was not timed live | median 0.39 ms, p95 0.87 ms (20 field writes in 10 notes) |
| Recording ≤ 2 ms per field | not measured live | overhead median 0.0014 ms; a 16,382-char value median 0.0116 ms, max 0.76 ms |
| Keydown handler on another view ≤ 0.1 ms | not measured live | median 0.0002 ms (no host), 0.0009 ms (a host that does not contain the target) |

**Found, filed:** on the Timeline tab the editor pane should dock to the right by default (#36).

The vault notes touched by the walk (including the Mara Stoneway rename and delete) were restored
from git.


## Spec 010 Phase 3: setup UI (2026-11-20)

Build 0.2.0-dev.20261120-1007, vault `test/StoryForge/`, metadata-menu 0.8.12. Run by the maintainer.

| Item | Action | Result |
|---|---|---|
| 1 | Settings › Library on a vault with nothing set up | The S7 hint shows; the footer link reads "What Story Forge can use…". Passed |
| 2 | Open the capability screen from that link | "Story files" first with "Not set up"; metadata-menu counts 8 FileClasses. Passed |
| 3 | Scope tab: Templates and Schema reference folders set to new folders, open the dialog | Passed |
| 4 | Dialog on the dev vault | Templates and Schema reference: 16 files to create. FileClasses: all 11 files are already in `00 Meta/FileClasses` without a record (no adoption, ADR-41). Found: the rows said only "Not installed" and the set checkbox looked clickable; now "Already there" with a reason (R1) and a visibly disabled checkbox. Passed after the fixes |
| 5 | Confirm the setup, then run the dialog again | 16 files written to `Story/Templates` and `Story/Schema` with 16 records; the re-run shows them up to date. Found: the result notice showed an object name instead of text (fixed, `Notice.messageEl`) and did not say where files went (R2). Passed after the fixes |
| 6 | Edit one set-up template, delete one schema note; simulate a plugin update by setting every record's `sourceChecksum` to an older value (plugin off while editing `data.json`) | Without a newer shipped version an edited file stays "Up to date" (by design). After the simulated update: the edited file "Not updated", the rest "Update", the deleted one "Missing" with "Set up again"; the Library tab shows the R3 hint. Passed |
| 7 | Change a folder in the dialog, Cancel | The setting keeps the old folder. Passed |
| 8 | metadata-menu in Obsidian's Properties panel (O9) | metadata-menu draws buttons between a property's name and its value, by field type (text, list, dropdown, link, +/−). The capability row wording was changed to describe these buttons rather than a dropdown in the value field |
| 9 | Anvil in a popout window, click another card (#31) | The card opens. Passed |
| 10 | metadata-menu FileClass form for fc-character (after the Media options fix 96b553f; first a stale view registration in metadata-menu itself, mdelobelle/metadatamenu#801, cleared via the console) | Opens and shows the fields. Passed |
| 11 | Mobile | Not run (no device) |

## Spec 008 — Codex surface

> **Vault:** `test/StoryForge/` · **Build:** `npm run build` (deploys into the vault's plugin folder)
> **Scope:** spec 008-codex-surface, T8.5 live walk. Traceability: `docs/XDD/specs/008-codex-surface/traceability.md`.
> **Mockups:** `docs/XDD/specs/008-codex-surface/mockups.html` (S91–S104) and the four addenda beside it.

Same coverage key as above (AUTO / PARTIAL / MANUAL). Items the maintainer already walked during
Phases 4–8 carry the date from the spec README decision log or the phase file; only the items with
an empty **Status:** line still need a walk. Restore touched vault notes from git afterwards
(`processFrontMatter` reformats the whole block).

### 008-A  The Anvil and its tabs (T2.7 walk; no result was ever recorded)

| Step | Expected | Coverage |
|------|----------|----------|
| A1. Run "Open Anvil" | One main-area view; tab strip Codex · Timeline · Plotgrid · Plotlines · Board; Codex selected | AUTO — `test/anvil/anvilTabs.test.ts > renders one pill per registry tab, in registry order, with the S91 labels`; `test/main.anvil.test.ts > opens a new leaf with the Codex tab selected when no Anvil is open` |
| A2. Run "Open Anvil" again | The same view is revealed, no second one | AUTO — `test/main.anvil.test.ts > reveals the existing leaf instead of creating a second when 'Open Anvil' runs twice` |
| A3. Run the legacy "Open Timeline", "Open Plotlines", "Open Kanban", "Open Plotgrid" | Each opens the Anvil on its tab | AUTO — `test/main.anvil.test.ts > %s still exists and opens the Anvil with the %s tab selected` |
| A4. Switch every tab; on Timeline check Rail \| Swimlane and group-by | The strip stays; Timeline-only controls show on Timeline only; Timeline, Plotgrid, Plotlines, Board look and behave as before the move (zoom, swimlanes, drag) | PARTIAL — `test/anvil/anvilTabs.test.ts > Timeline-only controls are hidden on every other tab, including Codex (S94)`; `test/anvil/AnvilView.m6.test.ts`; Board drag and the Plotgrid matrix walked on the Anvil in spec 009 (2026-11-06, 2026-11-11) |
| A5. In each tab click an entity name, a card body and a chevron | Name: inspects in the editor pane (default) or opens the note with a modifier; body: inspects; chevron: only collapses. The Workbench never changes tab by itself | PARTIAL — `test/anvil/AnvilView.navigationController.test.ts` (all four describes); `test/editor/editorPane.test.ts > opens no other leaf and reveals nothing when inspecting (PRD/F2)` |
| A6. Run "Open Workbench"; read the ribbon tooltip | Sidebar opens, titled Workbench; tooltip "Story Forge: open Workbench" | AUTO — `test/main.test.ts > addCommand registers 'open-panel' command named 'Open Workbench'`; `> addRibbonIcon is called with the ICON and 'Story Forge: open Workbench'` |

Status: ✅ verified by maintainer 2026-11-17

### 008-B  Codex pills, Cards and the Bases hint (T4.7 walk, run with T5.6)

| Step | Expected | Coverage |
|------|----------|----------|
| B1. Codex: switch collection pills | The grid re-renders; the first enabled collection is selected on open | AUTO — `test/codex/codexTab.test.ts > selects the first enabled collection on open [PRD/F3 AC]` |
| B2. Pick Hero for Characters and Table for Lore; reload Obsidian | Both choices survive, per collection; no note changes | PARTIAL — `test/codex/codexTab.test.ts > remembers the Card choice per collection…`; `> a fresh AnvilView reflects a persisted per-collection Card choice immediately (reload) [SDD/AC]` |
| B3. Open the Card dropdown, then click a card body | The dropdown closes | AUTO — `test/codex/codexTab.test.ts > closes the open dropdown on a click elsewhere that does not itself trigger a re-render` |
| B4. Turn core Bases off, restart Obsidian, open the Codex | The grid still works; one dismissible hint; after dismissing and a reload it stays away | PARTIAL — `test/integration/degradationMatrix.test.ts > shows exactly one dismissible Bases hint`; `test/main.dismissHint.test.ts > PERMANENCE: …` |
| B5. A Card in a standalone `.base`; a blank-but-present property there | The Card draws; the blank value is not marked "not set" | PARTIAL — `test/bases/CardBasesView.test.ts > renders a blank-but-present property as present, not marked absent` |
| B6. A note missing a property a Card reads | Red tint plus a short label and a tooltip; never `undefined` | AUTO — `test/codex/cards/heroCard.test.ts > marks an absent core fact in the facts line with a visible label AND a tooltip` |

Status: ✅ verified by maintainer 2026-11-02 (user's summary confirmation, without per-item results; README decision log 2026-11-02 and `plan/phase-5.md` T5.6)

### 008-C  The empty state and "Change tag" (S98, deep link since T7.1)

| Step | Expected | Coverage |
|------|----------|----------|
| C1. In Settings › Library configure a built-in, set a tag no note carries (for example `canon/none`) | The Codex shows "<Collection> — no entries", names `canon/none`, offers **Change tag** and **What are FileClasses?** | AUTO — `test/codex/codexTab.test.ts > names the heading after the collection and the tag it looked for`; `> offers a primary Change tag action…` |
| C2. Click **Change tag** | Settings opens on the Library tab with that collection's configure panel open and the Tag field focused | PARTIAL — `test/anvil/anvilLibrary.endToEnd.test.ts > S98's 'Change tag' opens the Library tab on that collection's configure panel` |
| C3. Click **What are FileClasses?** | The documentation opens | MANUAL |
| C4. Clear the Tag field and leave it | The shipped tag comes back (the Library never stores an empty tag); the Codex lists the collection again with no prompt | AUTO — `test/library/collectionStore.test.ts > an empty tag falls back to the default; a non-built-in id is refused` |

Status: ✅ verified by maintainer 2026-11-17

### 008-D  The editor pane: docks, fullscreen, Back (T5.6)

| Step | Expected | Coverage |
|------|----------|----------|
| D1. Click a character card | The pane opens below the grid with the full field set | AUTO — `test/editor/editorSections.test.ts > shows the full field set in the bottom dock` |
| D2. Dock right; resize the window | One card column beside the pane; the dock never changes on resize; the columns scroll independently, the pane header stays put | PARTIAL — `test/editor/editorPane.test.ts > never changes the dock on a window resize (ADR-33)`; scrolling is CSS (MANUAL) |
| D3. Fullscreen, then Back; then fullscreen and click a tab | Fills the tab body; Back returns to the previous dock; a tab click leaves fullscreen | PARTIAL — `test/editor/editorPane.test.ts > returns from fullscreen to the previous dock (%s) via Back`; `> leaves fullscreen when a tab is used…` |
| D4. Edit `status` in each dock, then check the note | Written as a plain Property; the card shows the new value | AUTO — `test/editor/fieldCommit.test.ts > calls the writer once and sets only the edited key`; `test/anvil/AnvilView.cardRefresh.test.ts > shows its new value on the note's card in the grid` |
| D5. Close | The full grid returns | AUTO — `test/editor/editorPane.test.ts > closes back to the full grid` |
| D6. Short fields two-up, list fields full width | Matches S102/S103 (native select chrome is a recorded divergence) | MANUAL |

Status: ✅ verified by maintainer 2026-11-02 (`plan/phase-5.md` T5.6, every real-vault box ticked; follow-ups `29fae14`, `7446d0a`)

### 008-E  Media fields and rename (T5.5, T6.1)

| Step | Expected | Coverage |
|------|----------|----------|
| E1. *Choose image…* on Mara Stoneway's `portrait` | Stores `[[95 Assets/…]]`; preview shows; a broken link shows the monogram | PARTIAL — `test/editor/mediaPicker.test.ts > resolves to a [[wikilink]] holding the full vault path` |
| E2. Rename the image file | The value follows the rename (Obsidian rewrites it, in the short form) | MANUAL |

Status: ✅ verified by maintainer 2026-11-02 (`plan/phase-5.md` T5.6; the rename re-run on a full-path value)

### 008-F  FileClass-driven fields and the demonstrated extension (T6.5, T8.1)

| Step | Expected | Coverage |
|------|----------|----------|
| F1. A hand-written `fc-character-custom1.md` with `extends: fc-character` | Its own labelled section, correct controls, two columns; `npm run schema:gen` leaves the file byte-identical | PARTIAL — `test/editor/editorSections.test.ts > gives it its own labelled section rather than appending its fields to ours`; `test/schema/schemaGenHandwritten.test.ts > leaves its bytes and mtime alone` |
| F2. `fc-organization.md` + `Organizations.base` imported through "+ Import from vault…" | An Organizations pill; Hero cards; the editor shows the Organization profile section; its Select offers the declared values; a commit writes a plain Property | PARTIAL — `test/integration/demonstrated-extension.test.ts > become a Codex collection whose entries open a typed, sectioned editor that writes plain Properties` |

Status: ✅ verified by maintainer — F1 2026-11-04 (README "Phase 6 closed"), F2 2026-11-17 (`plan/phase-8.md` T8.1)

### 008-G  The Workbench tabs (T7.1d3, T7.5)

| Step | Expected | Coverage |
|------|----------|----------|
| G1. Open the Workbench on a character | Tabs Codex, Navigator, then the collection tabs in Library order; the Codex tab's sections are the built-ins with Workbench on | AUTO — `test/views/SidebarView.library.test.ts > are Codex, Navigator, then workbenchTabs of the Library in Library order`; `> are the built-ins with Workbench on, in Library order, each listing only the note's links into it` |
| G2. Import a `.base`, turn its Anvil switch on and its Workbench switch off | It is a Codex pill and not a Workbench tab; removing it leaves nothing behind in either | PARTIAL — `test/anvil/anvilLibrary.endToEnd.test.ts > appears in the Anvil's Codex, draws through Bases, and leaves nothing behind once removed` |
| G3. A collection tab | Ends with a Source row (path · engine · provenance collection) | AUTO — `test/views/SidebarView.library.test.ts > names the path, the engine and the provenance, as L7b draws it` |

Status: ✅ verified by maintainer 2026-11-17 (README "Phase 7 complete", T7.5 walk). Tab order and visuals: issue #38

### 008-H  The Library: collections, Cards, import, Browse repo

| Step | Expected | Coverage |
|------|----------|----------|
| H1. Settings: root page with the Library and Entity tags pages; native setting groups (spec 013) | Every setting once, in the signed-off order | AUTO — `test/settings/libraryTab.test.ts > draws the header, then the settings and entries in the signed-off order, with no tab strip`; `test/settings/settingsGroups.test.ts > keeps every setting exactly once across the root and Library pages, and none outside a group on the root page` |
| H2. Configure a built-in: tag suggester, "Same as Scope", own excluded folders with folder suggester, live count | As L3a; the checkbox stays (approved deviation) | PARTIAL — `test/settings/suggest.test.ts`; `test/settings/libraryTab.test.ts > unchecking 'Same as Scope' reveals a list…` |
| H3. Cards list: Hero greyed and not disablable, Preview with Sample from | As L4/L5 | PARTIAL — `test/settings/libraryCards.test.ts > draws the Card being previewed, not always Hero (Table and Compact differ)` |
| H4. "+ Import from vault…": a `.base`, a DQL note, a DataviewJS note, a broken file | One-click Import for Bases and DQL; "Review and import…" for DataviewJS; the broken one listed as "Can't import" with a fix line; the modal stays open with "✓ Imported" | PARTIAL — `test/import/ImportPickerModal.test.ts`; `test/import/importEngineCoverage.test.ts` |
| H5. "+ Browse repo…": install "Scenes with this note" and "Characters by role"; edit one, then Update | Installs into the repo folder; an edited file is refused with "Not updated: …" | PARTIAL — `test/catalog/catalogDataview.test.ts`; `test/catalog/curatedBase.test.ts > refuses to update a file the user edited, and changes nothing` |
| H6. Remove an imported entry | Confirmation names its surfaces and says the file stays; no vault file changes | AUTO — `test/settings/libraryTab.test.ts > never touches the vault: no create, modify, delete or trash` |

Status: ✅ verified by maintainer — H1–H3 2026-11-12 (README "T7.1 live-test fixes accepted"), H4–H5 2026-11-13 (README "L10 catalog browser and L11 import modal pass the live test"), H6 2026-11-17 (T7.5 walk)

### 008-I  A DQL collection never drifts (88af278, decided 2026-11-17)

| Step | Expected | Coverage |
|------|----------|----------|
| I1. Hand-edit the query of an installed or imported DQL collection | It draws the new query in the Workbench, the Anvil and the Library with no prompt | AUTO — `test/anvil/anvilLibrary.test.ts > draws a hand-edited DQL query as it now is, with no re-consent prompt (DQL never drifts)` |
| I2. Hand-edit a consented DataviewJS script | It is held at re-consent | AUTO — `test/anvil/anvilLibrary.test.ts > still holds a hand-edited DataviewJS script at re-consent` |

Status: ✅ verified by maintainer 2026-11-17

### 008-J  The capability screen (T7.4, after the 2026-11-17 fixes)

| Step | Expected | Coverage |
|------|----------|----------|
| J1. Remove `capabilities` from `dismissedHints` in `data.json`; restart Obsidian with an Anvil or a Workbench restored | The screen opens once at startup; the console shows "[StoryForge] capability screen: opening (first run)" | PARTIAL — `test/main.capabilities.test.ts > opens from the layout-ready callback even while workspace.layoutReady still reads false there` |
| J2. Read the rows | Bases (core), Dataview and metadata-menu (community); each says what it adds and what is lost; the Bases row reads "Ships with Obsidian. Turn it on in *Settings › Core plugins › Bases*. Read when Story Forge loaded; after turning it on or off, restart Obsidian." | AUTO — `test/library/capabilityReport.test.ts > words each row as the mockup does (L12a)` |
| J3. Close with ✕ or Escape; restart | It does not come back | AUTO — `test/library/CapabilitiesModal.test.ts > never opens once dismissed` |
| J4. Library › "What Story Forge can use…" | Same screen with only Close; closing records nothing | AUTO — `test/main.capabilities.test.ts > opens the same screen with only Close, and closing it records nothing` |

Status: ✅ verified by maintainer 2026-11-17 (J1: the screen opened at startup after the dismissal was reset; J2–J4 seen during the T7.4 live test)

### 008-K  Degradation on desktop: Bases off, Dataview off (T8.2)

| Step | Expected | Coverage |
|------|----------|----------|
| K1. Turn core Bases off, restart | Built-ins draw natively; an imported `.base` shows "<name> needs Bases" in the Anvil; its Library row reads "○ Needs Bases" and "Needs the core Bases plugin, which is off." with the capability link (fix `95f7ed1`) | PARTIAL — `test/settings/libraryTab.test.ts > (c) engine missing on a .base: the Bases cause, never Dataview, with the capability link`; `test/integration/degradationMatrix.test.ts` |
| K2. Disable Dataview | Dataview rows read "○ Needs Dataview" with no install link; nowhere is the user told to install anything | AUTO — `test/integration/degradationMatrix.test.ts > never prompts for a community plugin, in the Anvil, the Workbench, the Library or a Notice` |
| K3. Disable metadata-menu | The editor still reads the FileClasses and commits | AUTO — `test/integration/degradationMatrix.test.ts > opens the editor from an entry, and a commit writes a plain value` |

Status: ✅ verified by maintainer 2026-11-17

### 008-L  Migration from 0.2.0 (T8.3)

| Step | Expected | Coverage |
|------|----------|----------|
| L1. Back up `data.json`; put the 0.2.0 capture in its place (`test/fixtures/legacy/dataJson.ts` holds it); reload the plugin | Library shows the two Dataview views as imported collections with Workbench on and Anvil off, plus the migration notice; their Workbench tabs draw with no consent prompt; no vault file changes | PARTIAL — `test/integration/legacyMigration.test.ts > turns every legacy view into a Workbench collection that runs, with no prompt and no vault write` |
| L2. Reload again | Nothing changes; `data.json` is identical | AUTO — `test/integration/legacyMigration.test.ts > is a no-op the second time: data.json stays byte-identical, nothing is saved or written` |

Accepted gap (README 2026-11-17): a 0.2.0 catalog-installed `.base` record is not migrated and appears on no surface.

Status: ✅ verified by maintainer 2026-11-17

### 008-M  Mobile (CON-9), if a device is available

| Step | Expected | Coverage |
|------|----------|----------|
| M1. Open the Anvil on mobile | Built-ins draw natively; the editor opens and commits | AUTO — `test/integration/degradationMatrix.test.ts` (12 mobile cells) |
| M2. An imported `.base` collection on mobile | "Not available on mobile"; nothing is handed to Bases | AUTO — same suite (mutation M3) |
| M3. Note whether Bases itself runs on mobile | Input for the T8.2 follow-up on CON-9's premise | MANUAL |

Status: not walked (no mobile device in this walk); covered by the 12 mobile cells of the T8.2 matrix; the CON-9 premise follow-up stays open

### 008-N  Truth preservation (PRD Success Metrics)

| Step | Expected | Coverage |
|------|----------|----------|
| N1. In the Anvil editor change one field of each type on a test note: text (`occupation`), Select (`status`), Number, Boolean, Date, a relation (add and remove a chip), Media (`portrait`) | Each write lands in the note | AUTO — `test/editor/fieldCommit.test.ts > commits a %s value without a validation error` |
| N2. Open the same note's core Properties panel | Every value shows with its own type (number as number, checkbox as checkbox, date as date, list as list, link as link), not as a quoted string | MANUAL |
| N3. Edit each of those values in the core Properties panel | The edit is accepted there, and the open editor pane shows it without a click | PARTIAL — `test/editor/fieldCommit.test.ts > updates a clean control when the note changes outside the plugin` |

Partly walked: `status` in all three docks, checked in the Properties UI, 2026-11-02 (T5.6). The other types are new here.

Status: ✅ verified by maintainer 2026-11-17

### Spec 008 — items still to walk

- [x] 008-A The Anvil and its tabs (A1–A6)
- [x] 008-C The empty state and Change tag (C1–C4)
- [x] 008-I A DQL collection never drifts (I1–I2)
- [x] 008-J The capability screen at startup (J1–J4) — 2026-11-17
- [x] 008-K Degradation on desktop (K1–K3)
- [x] 008-L Migration from 0.2.0 (L1–L2)
- [ ] 008-M Mobile, if a device is available (M1–M3)
- [x] 008-N Truth preservation (N1–N3)

## Spec 016 — Codex sections as catalog views

> **Vault:** `test/StoryForge/` · **Build:** `npm run dev` or `npm run build` (deploys into the vault's plugin folder)
> **Scope:** spec 016-catalog-sections, T5.3 live run (issue #11). **Mockups:** `docs/XDD/specs/016-catalog-sections/mockups.html` (C1–C8, signed off).
> **Writer guide:** [README › Codex sections](../README.md#codex-sections) · [Library › Sections](library.md#sections)

Same coverage key as above. Coverage cites test files; `test/integration/codex-sections-e2e.test.ts`
is the end-to-end suite of T5.1. Run every item with **Dataview on**, then the ones marked "off"
with **Dataview disabled**, then on **mobile emulation** (`app.emulateMobile(true)` in the
console). Record findings in the spec README decision log. Any divergence from a signed-off
mockup is raised, not silently fixed. Restore touched vault notes from git afterwards.

Preparation: run **Set up story files** with the **Codex sections** set ticked (C6), so the seven
section notes are in `00 Meta/Sections`. For C1/C2/C7, import the user-section example
`sf-views/timeline-here.md` (it stands in for the mockups' *Events here*).

### Spec 016 — automated live run (T5.3)

`test/live/codexSections.test.ts` drives most of this chapter in real Obsidian through the CDP
live harness: one launch, a journey on a temp COPY of `test/StoryForge` (the vault itself is never
written). Run it on the Mac host:

```bash
npm run build && STORY_FORGE_LIVE_PLUGINS=dataview npx vitest run --config vitest.live.config.ts test/live/codexSections.test.ts
```

- Dataview is added to the launch even without `STORY_FORGE_LIVE_PLUGINS`; it is copied from
  `test/StoryForge/.obsidian/plugins/dataview/` (its `main.js` must be there, else the run is skipped
  with that reason). Without an Obsidian binary every step is skipped and the run exits 0.
- `STORY_FORGE_LIVE_SCREENSHOTS=1` also captures the Workbench (desktop, light) at C1a, C1c, C3a,
  C7c, C5b and C2a into `test/live/output/screenshots-016-<ts>/`; a failed capture is logged, not failed.
- `STORY_FORGE_LIVE_KEEP=1` keeps the temp vault; `OBSIDIAN_BIN` points at another Obsidian.
- Results: `test/live/output/results-<ts>.log` and `live-<ts>.log`.
- The temp vault drops `00 Meta/Sections` (and the other story files), so **Set up story files**
  writes the seven section notes fresh. It adds `sf-views/live-list-cells.md`, a scene section whose
  cells hold a plain list (`rows.characters`) and a DataArray (`rows.file.link`) for C1f.

| Automated (in journey order) | How |
|---|---|
| C6a | Seven section notes exist after **Set up story files** (default ticks) |
| C1a, C1b | *The Salty Gull* in the Workbench Codex tab: *Scenes here* has the **View** label, `title` = `00 Meta/Sections/scenes-here.md`, headers Scene · Day · Status, count = rows, Day ascending, scenes = the vault's scenes at that location |
| C1d | Click a scene row → drilled (‹ Back shown), Back → the location; vault byte-identical |
| C3a | *Scene 2 - The Salty Gull*: *Plotlines* from `scene-plotlines.md` as link rows (*The Dying Light*) |
| C8a, C8b | Library › Sections › **+ Import from vault…**: the section notes are not listed; *Timeline here* and the list-cells fixture show "Shows on … notes. Change this in Library › Sections." and import with "Imported … It is in Library › Sections and shows on … notes." |
| C1c | *Timeline here* after *Scenes here*, **View** label, `title` = `sf-views/timeline-here.md` |
| C1f / X1 (DataArray) | No table cell shows `[[…]]`; list and DataArray cells hold two or more `data-sf-link` links |
| C7b, C7c, X2 | Library › Sections checkbox off/on and ↓/↑ with the location open: the Codex redraws live |
| C5b | `SORT` → `SORTT` in `scenes-here.md`: `Dataview: …` in *Scenes here* only, *Timeline here* still draws; restored afterwards |
| C5d, X3 | Six frontmatter writes 60 ms apart on the open scene: a MutationObserver sees no redraw while typing and none sooner than 200 ms after the first write, and fewer redraws than writes |
| C2a, C2b | `app.plugins.disablePlugin("dataview")`, reopen the location: native *Scenes here* (no View label, no table, sorted by name, same scenes), *Timeline here* gone, hint "1 section needs Dataview." + **Sections in the Library…** |
| C2d | Library › Sections: *Timeline here* **needs Dataview**, *Scenes here* **built-in list** |
| C2c, X4 | The hint's link opens Settings with the **Library** entry highlighted |
| X1 (stand-in) | `app.plugins.enablePlugin("dataview")`: the open Codex redraws from the views without any action (`dataview:index-ready`) |
| X7 (Dataview on) | `app.emulateMobile(true)` (reloads the window), reopen the location: *Scenes here* drawn from its view, no prompt. Last step |

Still manual: C1e, C3b, C4, C6b–C6f, C7a, C7d–C7f, C8c–C8f, X5 (AUTO in unit/integration tests,
not repeated live); C5a (transient skeleton, no stable assertion); C5c (needs the dialog's
Missing state); X1 true cold start (restart with a location open); X6 (a slow `data.json` read
cannot be forced from outside); X7 with Dataview off and on a real device; looking at the
screenshots. Timing caveat: C5d/X3 measures page-clock times on a busy host; a failure there is
re-run once before it counts.

### 016-C1  Location, Dataview on, views installed

| Step | Expected | Coverage |
|------|----------|----------|
| C1a. Open the location *The Salty Gull* (`30 Canon/32 Locations/The Salty Gull.md`) in the Codex tab | Tile, Facts, Within and the Characters collection section as before; *Scenes here* from `00 Meta/Sections/scenes-here.md` as a Scene · Day · Status table sorted by story day; header count = rows | PARTIAL — `test/sections/drawViewSection.test.ts`; `test/sections/shippedParity.test.ts`; `test/integration/codex-sections.test.ts` |
| C1b. Hover the **view** label | The title shows the note path | PARTIAL — `test/sections/drawViewSection.test.ts` |
| C1c. The imported *Timeline here* section | Drawn after *Scenes here* (Library order), with the **view** label | PARTIAL — `test/sections/sectionPlan.test.ts` |
| C1d. Click a scene row; then Cmd/Ctrl-click one | Click drills into the scene in the Workbench, ‹ Back returns; Cmd/Ctrl-click opens it in the editor; no note changes | PARTIAL — `test/sections/drawViewSection.test.ts`; `test/settings/linkClickAction.test.ts` |
| C1e. Open a character, an object, a lore note, a plotline, a book | *Appears in* marks "pov"; object *Appears in* matches the built-in list; lore *Referenced by* also lists non-scene notes that link in their text (recorded deviation); plotline and book *Scenes* sorted by story day | AUTO — `test/sections/shippedParity.test.ts` |
| C1f. Real `dvApi.query` cells holding lists (e.g. a scene with two `plotlines`) | Links inside list cells stay links, not text (DataArray vs plain array, T3.4 review) | MANUAL |

Status:

### 016-C2  The same location, Dataview off

| Step | Expected | Coverage |
|------|----------|----------|
| C2a. Disable Dataview, open the location *The Salty Gull* | *Scenes here* is the built-in list (sorted by name, no columns, no **view** label); *Timeline here* is not drawn | AUTO — `test/sections/sectionPlan.test.ts`; `test/sections/SectionSlots.test.ts` |
| C2b. The hint | One line "1 section needs Dataview." with the link **Sections in the Library…** | AUTO — `test/sections/SectionSlots.test.ts` |
| C2c. Select the link | Settings opens on the Library page (#75: the Library entry, not the Sections anchor; scroll to Sections) | MANUAL |
| C2d. Library › Sections | *Timeline here* reads **needs Dataview**; *Scenes here* reads **built-in list** | AUTO — `test/settings/SectionsList.test.ts` |

Status:

### 016-C3  Scene, Dataview on

| Step | Expected | Coverage |
|------|----------|----------|
| C3a. Open the scene *Scene 2 - The Salty Gull* (`10 Manuscript/…/Scene 2 - The Salty Gull.md`) | *Plotlines* from `scene-plotlines.md` as native link rows (LIST); POV, Characters, Location, Reading order unchanged | PARTIAL — `test/sections/drawViewSection.test.ts`; `test/panel/kindSectionsBaseline.test.ts` |
| C3b. Toggle edit mode ✎ | Edit mode behaves as before | AUTO — `test/integration/codex-sections.test.ts` |

Status:

### 016-C4  Empty view sections

| Step | Expected | Coverage |
|------|----------|----------|
| C4a. A section with `sf-empty: hide` and no rows (a location with no scenes, *Timeline here*) | The section is not drawn | AUTO — `test/sections/drawViewSection.test.ts` |
| C4b. Set `sf-empty: Not woven in yet.` on the installed `plotline-scenes.md`, open a plotline with no scenes | The section shows "Not woven in yet." | AUTO — `test/engines/NativeScopingEngine.sections.test.ts` (the installed note's `sf-empty`), `test/sections/sectionPlan.test.ts` |
| C4c. No `sf-empty` | The native empty text of that list ("No scenes in this plotline yet."), never Dataview's "No results to show" | AUTO — same file |

Status:

### 016-C5  Loading and a broken query

| Step | Expected | Coverage |
|------|----------|----------|
| C5a. Switch notes quickly between two locations | Slots keep the configured order; a running query shows the shimmer skeleton; no section shows the previous note's rows | PARTIAL — `test/sections/SectionSlots.test.ts` |
| C5b. Break the query in `scenes-here.md` (e.g. `SORT` → `SORTT`) | Dataview's error inside that section only; the other sections draw | PARTIAL — `test/sections/drawViewSection.test.ts` |
| C5c. Delete `scenes-here.md` | *Scenes here* is the built-in list; **Set up story files** offers it as **Missing** / **Set up again** | PARTIAL — `test/sections/sectionPlan.test.ts`; `test/artifacts/planSetup.test.ts` |
| C5d. Type in a scene's frontmatter while its location is open in the Codex tab | The panel updates debounced, without flicker | MANUAL |

Status:

### 016-C6  Set up story files — fourth set

| Step | Expected | Coverage |
|------|----------|----------|
| C6a. Fresh vault (or none of the section notes present), open the dialog | Fourth card **Codex sections**, 7 files, folder `00 Meta/Sections`, ticked; it opens collapsed and shows its description when expanded | AUTO — `test/artifacts/StoryFilesModal.test.ts` |
| C6b. Untick the set, confirm | No section note written; the Codex tab stays native | PARTIAL — `test/artifacts/StoryFilesModal.test.ts`; `test/integration/codex-sections-e2e.test.ts` (T5.1) |
| C6c. Reload Obsidian before confirming anything | No file written on load | AUTO — `test/integration/noWriteOnLoad.test.ts` |
| C6d. Edit a section note; simulate an update (older `sourceChecksum` in `data.json`) | The edited note reads **Not updated** and is kept | PARTIAL — `test/artifacts/planSetup.test.ts` |
| C6e. Rename the scene tag in Settings › Entity tags | Unedited section notes are rewritten with the new tag and still match | PARTIAL — `test/tags/planTagChange.test.ts`; `test/integration/codex-sections-e2e.test.ts` (T5.1) |
| C6f. **Sections folder** in Settings › Story Forge › Story files (T5.4) | Shows `00 Meta/Sections`; a changed folder is where the dialog plans the set | PARTIAL — `test/settings/storyFilesSettings.test.ts` |

Status:

### 016-C7  Library › Sections

| Step | Expected | Coverage |
|------|----------|----------|
| C7a. Open the Library | *Sections* after Collections and Cards; one group per kind; each row: checkbox · name · built-in / imported (with engine) · source · ↑/↓ · Remove (imported only) | AUTO — `test/settings/SectionsList.test.ts` |
| C7b. Turn *Appears in* (Objects) off with an object open in the Codex tab | It is gone at once, in neither form; the row reads **built-in list** or **view** as it would draw | AUTO — `test/settings/SectionsList.test.ts`; `test/views/sectionRedraw.test.ts` |
| C7c. Move *Timeline here* above *Scenes here* | The open Codex redraws live in the new order | AUTO — `test/views/sectionRedraw.test.ts` |
| C7d. Restart Obsidian | Order and on/off are kept | AUTO — `test/settings/codexSections.test.ts` |
| C7e. Remove *Timeline here* | Inline confirmation; it leaves the list and the panel; its note stays in the vault; a re-import starts at the end of the order | AUTO — `test/settings/SectionsList.test.ts` |
| C7f. Keyboard | Checkbox → ↑ → ↓ → Remove per row; each control names its row and kind | AUTO — `test/settings/SectionsList.test.ts` |

Status:

### 016-C8  Import from vault — section rules

| Step | Expected | Coverage |
|------|----------|----------|
| C8a. Open **+ Import from vault…**, select `timeline-here.md` | The picker shows "Shows on location notes. Change this in Library › Sections."; Import says "Imported Timeline here. It is in Library › Sections and shows on location notes." | AUTO — `test/import/sectionImport.test.ts`; `test/import/ImportPickerModal.test.ts` |
| C8b. The section notes in `00 Meta/Sections` | Not listed (installed by story files) | AUTO — `test/import/sectionImport.test.ts` |
| C8c. A note with `sf-placement: section` and a `dataviewjs` block; a `.base` with `sf-placement: section` | "… cannot be a section: sections must be Dataview queries (DQL). This note uses DataviewJS. …" / "This file uses Bases." | AUTO — `test/import/sectionImport.test.ts` |
| C8d. A `TASK` (or `CALENDAR`) query with `sf-placement: section` | "… sections must be TABLE or LIST queries. This note uses TASK. …" | AUTO — same file |
| C8e. `sf-kinds: vessel`; no `sf-kinds` | "… names the kind vessel, which Story Forge does not know. Known kinds: book, character, location, lore, object, plotline, scene." / "… it names no kind in sf-kinds. …" | AUTO — same file |
| C8f. `sf-kinds: [location, lore]` | Listed under Locations and Lore; drawn on both kinds' notes | AUTO — same file |

Status:

### 016-X  Extra live checks (T5.3)

| Step | Expected | Coverage |
|------|----------|----------|
| X1. Cold start: restart Obsidian with a location open in the Workbench | The panel first draws natively (user sections hidden behind the hint), then redraws from the views on `dataview:index-ready` without any action | PARTIAL — `test/views/sectionRedraw.test.ts` |
| X2. A Library toggle or move with the Codex tab open | The open Codex redraws live (see C7b/C7c) | AUTO — `test/views/sectionRedraw.test.ts` |
| X3. Typing in frontmatter (see C5d) | Debounced redraw, no flicker | MANUAL |
| X4. The hint link (see C2c) | Opens the Library page | MANUAL |
| X5. **needs Dataview** label with Dataview off (see C2d) | Shown on imported sections only | AUTO — `test/settings/SectionsList.test.ts` |
| X6. The first view-record read at startup | Bounded to 1 s: with a slow `data.json` read the panel still draws (natively) within about a second | PARTIAL — `test/main.sectionSources.test.ts` |
| X7. Mobile emulation, Dataview on and off | As desktop; DQL sections draw; no consent prompt | MANUAL |

Status:

### Spec 016 — items still to walk

- [ ] 016-C1 Location, Dataview on (C1a–C1f)
- [ ] 016-C2 Location, Dataview off (C2a–C2d)
- [ ] 016-C3 Scene (C3a–C3b)
- [ ] 016-C4 Empty sections (C4a–C4c)
- [ ] 016-C5 Loading and a broken query (C5a–C5d)
- [ ] 016-C6 Set up story files (C6a–C6f)
- [ ] 016-C7 Library › Sections (C7a–C7f)
- [ ] 016-C8 Import rules (C8a–C8f)
- [ ] 016-X Extra checks (X1–X7)

## Spec 018 — Board card fields (automated live run, T3.3, #33)

`test/live/kanbanCardFields.test.ts` checks the Anvil Board's scene cards in real Obsidian, on a temp
COPY of `test/StoryForge`. It launches twice: once on desktop, once with `emulateMobile(true)` (the
emulation reloads the window). Run it on the Mac host:

```bash
npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/kanbanCardFields.test.ts
```

- The copy edits three scenes (`fixtures.ts › kanbanCardFiles`): Scene 6 gets POV plus four others,
  one with no note (*Captain Vell*), and a subtitle too long for two lines. Scene 3 gets an unresolved
  POV and location (*The Salt Market*). Scene 4 loses its subtitle. The seed vault is not changed.
- On both devices: every scene card shows exactly the fields its frontmatter has, read from
  Obsidian's metadata cache (6 of 6, the PRD KPI).
- On desktop: the subtitle is two lines high and clamped. A real mouse hover on `+2` lists the hidden
  names. A click on a name drills into the Anvil's editor pane, opens no note and writes nothing.
  A click on `+2` inspects the scene. An unresolved name is dashed, not in link colour, and a click
  on it inspects the scene.
- On the phone: names take no pointer and are drawn in text colour. A touch tap on a name inspects
  the scene. A touch tap on `+2` opens no list and inspects the scene. The run checks that the page
  received the taps as `pointerType: touch`.
- `STORY_FORGE_LIVE_SCREENSHOTS=1` captures K1a, K4a, K4d, K5a (desktop) and K9a (phone), each dark
  and light, into `test/live/output/screenshots-018-<ts>/`. Compare them with
  `docs/XDD/specs/018-kanban-card-fields/mockups.html` by hand.

## Spec 020 — The scene FileClass's stage list (automated live run, T5.2, #15)

`test/live/sceneStages.test.ts` checks that the Board and Settings › Scene stages follow the scene
FileClass, in real Obsidian, on a temp COPY of `test/StoryForge`. It launches twice: once on
desktop, once with `emulateMobile(true)` (the emulation reloads the window). Run it on the Mac host:

```bash
npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/sceneStages.test.ts
```

- The three-stage case rewrites the copy's `00 Meta/FileClasses/fc-scene.md` through Obsidian
  (`vault.modify`) to `status: todo, writing, done`. Every scene of the book then holds `draft` or
  `outline`, which are not in the list. Each launch writes the shipped FileClass back at its end,
  also after a failed step, and checks its bytes against the seed. The repo's generated
  `fc-scene.md` is never edited.
- The copy's `data.json` stores `writtenFrom: "revised"`. Under three stages, that stage no longer
  exists (M7d).
- Desktop, in the book scope:
  - M1b: the shipped list draws six stage columns and No status, none marked as not in the list.
  - M2: the three stages come first, then `draft` and `outline` as `data-sf-col-unknown` columns
    ("· not in the list", no drop hint, an aria label saying so), then No status. Their cards carry
    the "Not in the stage list" badge. Only the FileClass is written.
  - M3b: a real mouse drag of a `draft` card over `outline` marks that column refused, outlines
    nothing, and the drop writes nothing.
  - M3a: a drag of The Salty Gull onto `writing` writes `status: writing` (and `order`), and one undo
    restores every note.
  - M7d/M7a: Settings › Scene stages shows the three stages, "From fc-scene · …", Open FileClass,
    and one fallback note. After two changes of "Counts as written from" there is never more than
    one `.sf-ss-fallback`, and none once the stored stage is in the list (Phase 4 drift review).
  - Restore: the Board and Settings follow the shipped list again.
- Phone: the three-stage Board (M9a) and the Scene stages group (M9b). Only the FileClass is
  written, and it is restored.
- `STORY_FORGE_LIVE_SCREENSHOTS=1` captures M1b, M2a, M3a, M3b, M7d and M7a (desktop) plus M9a and
  M9b (phone), each dark and light, into `test/live/output/screenshots-020-<ts>/`. `M2a` is the
  mockup's M2: the screenshot names need a letter. Its light shot is M10b.
- The theme switch before each shot waits for every window, not just the main one: on Obsidian
  1.15 Settings is its own window, and the theme reaches it later (#141). A switch that has not
  settled after 5 s is applied again by way of the other theme, up to 3 times; the log line
  `[live] <theme> theme not settled in every window` shows each retry.
- Still by hand: compare the screenshots with
  `docs/XDD/specs/020-management-view-config/mockups.html`, check the light-theme badge contrast by
  eye against M10, and check the not-allowed cursor of M3b (CDP screenshots draw no cursor). Also
  by hand: a touch drag on a real phone, and the Timeline, Plotgrid and Navigator under three stages
  (covered in jsdom by the spec 020 integration tests).

## Spec 021 — Visible columns and lanes (automated live run, T6.2, #147)

`test/live/viewLayouts.test.ts` checks the view layouts of the four management views in real
Obsidian, on a temp COPY of `test/StoryForge`. It launches three times: on desktop, on desktop again
for the restart, and with `emulateMobile(true)` (the emulation reloads the window). Run it on the Mac
host:

```bash
npm run build && npx vitest run --config vitest.live.config.ts test/live/viewLayouts.test.ts
npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/viewLayouts.test.ts
```

All steps run in the book scope (Wardens of Moonharbor, six scenes). The stages are the ones the
shipped `fc-scene.md` lists: idea, outline, draft, revised, done, final. The plan's `outline` and
`done` exist as named. Three scenes are `outline`, three are `draft`.

- Desktop:
  - Keyboard and panel (F10-1, F1-1, C2a, C3): the Board's "Columns" button gets the focus, and a
    trusted Enter opens the panel. The panel must sit directly under the button and inside the Anvil
    leaf (placeFixed works relative to the leaf). Tab reaches the outline checkbox and Space hides
    the column. The button then reads "Columns · 1 hidden" (name "Columns, 1 hidden"), the live
    region says "Column outline hidden, 3 scenes stay in it", and the chip "1 hidden column,
    3 scenes · Show…" sits between `final` and No status. Esc closes the panel and puts the focus
    back on the button.
  - Collapse and drop (F7-3, C4a, C9): the header chevron collapses Done to a strip ("done,
    collapsed, 0 scenes. Expand"). A real mouse drag of The Salty Gull onto the strip outlines it,
    writes only `status: done` (and `order`), and announces "Dropped in done, collapsed". One undo
    restores the note. Then ← on the card skips the hidden outline and moves it into idea ("Moved
    The Salty Gull to idea, position 1 of 1"). One undo restores that too.
  - Timeline, Plotgrid, Plotlines (F1-1, F1-2, T1a, P1, P2): in Rail mode there is no Lanes button
    and the "Group swimlanes by" label is dimmed. In Swimlane mode with Character there are five
    lanes, and the label is no longer dimmed. Mara Stoneway is in every scene, so hiding her lane
    alone leaves every scene visible in another lane, and no note appears. The run hides Jonas Kell
    as well, which gives two hidden lanes as in T1a and the note "1 scene only in a hidden lane ·
    Lanes…". The Plotgrid bar's "Columns" hides The Warden's Oath and shows no note (F5-4). The
    Plotlines bar's "Groups" hides The Dying Light and shows "3 scenes only in hidden groups ·
    Groups…". Each of the four panels must sit under its own button.
  - Display only (F9-1): after every layout step the vault diff (notes, FileClasses) is empty, and
    data.json is the only file that changed in the plugin folder.
  - Restart (F4-1): the vault copy, with the data.json the first run left, is launched again. All
    four views show the same layout as before, and `viewLayouts` in data.json is unchanged.
  - Reset all (F12, S1): Settings › View layouts › Reset… shows the confirm step. Cancel goes back
    with nothing cleared. Reset… › Reset all empties `viewLayouts`, the swimlane key stays
    `character`, and no note is written.
- Phone (F10-4, F10-5, C10a, C10b, P3b), measured at 390×844 on the Board grouped by Act:
  - The bar wraps and fits the screen.
  - The header chevron and "…" show without hover, are 32 px, and react to a tap up to 6 px outside
    their edge.
  - A collapsed strip is at least 44 px wide.
  - The panel is a bottom sheet over a scrim. It must be as wide as the Anvil leaf and sit on the
    leaf's bottom edge, not the window's: fixed elements are placed relative to the leaf in
    Obsidian, and on the phone the leaf ends above the navbar. Its height is at most 70 % of the
    window (`70vh`).
  - Rows, ▲/▼, Show all and Reset layout are at least 44 px.
  - A touch tap 4 px inside a row, outside the checkbox, toggles the checkbox (the label's `::before`
    covers the 44 px cell).
  - Esc returns the focus to the button.
  - The Plotgrid sheet opens the same way.
  - Only data.json is written.
- Focus with no rule: the spec does not say where the focus goes after the header chevron, after
  the collapsed strip, or when the settings Reset row returns to its first state. The run does not
  check this. It logs `document.activeElement` as `[live] focus after …`.
- `STORY_FORGE_LIVE_SCREENSHOTS=1` captures C2a, C3, C4a, C9, T1a, P1, P2 and S1 (the confirm step)
  (desktop) plus C10a, C10b and P3b (phone), each dark and light, into
  `test/live/output/screenshots-021-<ts>/`. A failed capture is logged and does not fail a step.
  Before each shot, the theme switch waits for every window (#141). The light shots stand in for L1.
- Still by hand:
  - Compare the screenshots with `docs/XDD/specs/021-visible-columns-lanes/mockups.html`. The
    mockups use other sample data (other counts, a "Ghost" lane, other plotlines), so compare the
    look, not the numbers.
  - Check by eye the light-theme contrast of the strip label and count, the chip, and the note text
    against L1. So far it has only been reasoned about.
  - On a real phone, do a touch drag onto a strip.
  - Check the screen reader speech: button names, row names, the strip name, the announcements.

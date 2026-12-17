# Research: 018 kanban-card-fields (#33)

Four research passes (requirements, technical, UX, extensibility), then a direct look at Storyline's
source on GitHub. Collected 2026-12-15.

## Storyline's board card (the reference model)

Source: `github.com/PixeroJan/obsidian-storyline` (MIT), default branch `main` as of 2026-12-14:
`components/SceneCard.ts` (`render`), `styles.css`, `settings.ts`, and the screenshots
`screenshots/01.Board.jpg` and `screenshots/kanban_dark.jpg`.

Top to bottom, a Kanban card shows:

1. **Header**: the scene number (`01-03`, setting `showSceneNumberOnCards`, default on) and a
   status icon with the status as its tooltip.
2. **Title.**
3. **`subtitle`** when set: italic, 11px, muted, directly under the title (`.scene-card-subtitle`).
   Always on; not affected by the compact setting.
4. **Preview** (optional): setting `cardPreviewSource` = none | synopsis | first lines of the draft |
   conflict, **default none**. Clipped at 220 characters and clamped to 4 lines.
5. **Footer**: the word count (setting `showWordCounts`, default on) and progress dots (●●○) that
   show the status as progress.
6. **Character pills**: `POV: <name>` first, then other `characters`, at most 3 pills, then `+N`.
   The pills are plain text (`span.scene-card-char-tag`), **not links**.
7. **Badges**: links found in the text that are not in frontmatter (`scan-search` icon and a
   count), custom scene fields, timeline mode for non-linear scenes, arc point.
8. **Left colour stripe** by colour mode: status (default), POV, emotion, act or tag.

**Storyline shows no location on the card.** Setting `compactCardView` (default off) keeps only the
header, title and subtitle.

The issue's description ("POV, location and a short synopsis") came from a live-test note
(`docs/live-testing.md:247`); the location part does not match Storyline.

## Story Forge today

- `renderCard` (`src/workspace/renderKanban.ts:325-356`): title link (`data-sf-link`, `role=link`),
  then one meta row: status badge, `Day N`, `Nw`. The card is `role=button`, `tabindex=0`,
  `aria-label="{title} — {status}"`; a body click inspects the scene.
- Card styles: `styles.css` `.sf-kb-card` (~l.3191), 13px title, 10px faint meta, about 50px tall.
  Columns are 160-220px wide. No kanban rules for `body.is-mobile` or `(hover: none)`.
- `SceneRow` (`src/workspace/workspaceModel.ts:30-55`) already carries `pov: Link|null`,
  `location: Link|null` and `characters: Link[]`, resolved by `mapSceneRow`
  (`src/workspace/sceneMapper.ts`). `Link.path === ""` means unresolved. **No `subtitle`.**
- `subtitle` is in `schema/scene.json` (text, "A short logline for the scene"); the sidebar panel
  already shows it (`src/panel/renderers/scene.ts:86-93`). There is no `synopsis` field.
- Timeline cards already show POV and location as links through a local `fieldLink`
  (`src/workspace/renderTimeline.ts:39-47, 75-84`): `data-sf-link`, `role=link`, `tabindex=0`,
  omitted when unresolved. CSS `.sf-tl-pov`, `.sf-tl-loc` (📍 via `::before`), `.sf-tl-flink`.
- Drag never starts from a `[data-sf-link]` target (`src/workspace/interactionHandler.ts:342`);
  a nearest `data-sf-link` wins over the card body on click (`AnvilView`, `navigationController`).
  A link click navigates and never writes.
- The board redraws on every `metadataCache` `changed`, `rename` and `deleted` (AnvilView, debounced),
  so names stay current. The extra cost per card is negligible.
- ~~Kanban can be grouped by `pov` or `location`~~ — **corrected 2026-12-16:** the board groups only by
  status (`AnvilView._renderKanban` → `kanbanModel(rows, STATUS_VOCAB)`). The `pov`/`location`
  grouping in `workspaceModel.ts:461-527, 585-597` is the Timeline swimlane. Storyline's board has a
  Group by (Act default, Chapter, Status, POV, custom dropdown fields; a drop writes the field) — #4.
- A name click in the Anvil follows `linkClickAction` (`drill` default = inspect in the pane,
  Cmd/Ctrl-click opens; `navigationController.resolveNameOutcome`). `mapSceneRow` sets `Link.name` to
  the note's basename, not the link's display text, and reads `pov` only from a single-link key.

## Extensibility

- The Board is a management tab: "deliberately opinionated — configurable, not user-authored"
  (`docs/gap-analysis.md:110-113, 212-217`; `docs/views-and-integration.md:38-41`). Its listed
  configuration axes are grouping, columns, vocabulary and scope, not card content.
- ADR-0002 (FileClass-driven editor) covers the editor, not cards. Codex Hero cards also pick
  their fields from a hardcoded `kindFields` (`src/panel/kindFields.ts`).
- No field-mapping mechanism exists yet (decided for Calendarium and Longform, not built).
- A fixed set fits the contract; configurable card fields would be one mechanism for the Kanban
  and Codex Hero cards, as its own follow-up.

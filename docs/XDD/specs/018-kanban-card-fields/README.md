# Specification: 018-kanban-card-fields

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-15 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-16 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-15 |
| solution.md | completed | ADR-1..5 + name-click rule, confirmed 2026-12-16 |
| research.md | completed | Four research passes plus Storyline's source on GitHub |
| plan/ | completed | Incremental tier: 3 phases, 13 tasks |
| mockups.html | completed | Signed off 2026-12-16 (K1–K11, K4d; P1–P5) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-15 | Spec scaffolded for #33 | User picked #33 after the spec 017 follow-ups. Part of epic #24 (Storyline fidelity). UI change, so mockups need sign-off before code. |
| 2026-12-15 | Research: Storyline's real card checked on GitHub | The issue named "POV, location, synopsis". Storyline's `SceneCard.ts` shows subtitle under the title and a pill row (`POV: X` first, up to 3 characters, `+N`); it shows no location, and a synopsis only by an opt-in setting (default off). Details in research.md. |
| 2026-12-15 | Card content: Storyline's card plus the location | User decision. Subtitle under the title, the character pill row as Storyline draws it, and the location. **Deviation from Storyline:** the location is added because it identifies a scene when scanning the board. |
| 2026-12-15 | POV, characters and location are links, as on our Timeline cards | User decision. A click opens the note and never writes; drag never starts from a link. **Deviation from Storyline**, whose pills are plain text: consistency inside Story Forge (Timeline). |
| 2026-12-15 | No compact setting now | User decision. Empty fields take no space; a compact card setting can follow if boards feel too long. |
| 2026-12-15 | Fixed field set; configurable card fields deferred | Research: the Board is an opinionated management view, so a fixed set fits the extensibility contract. Configurable card fields would serve the Kanban and Codex Hero cards together, as a follow-up issue. |
| 2026-12-15 | PRD approved; mockups before the SDD | User approved requirements.md (7 features, F7 Should) and chose mockups next. |
| 2026-12-16 | `+N` lists the hidden names on hover (desktop) | User request at mockup review (K4a). **Deviation from Storyline**, whose `+N` is plain text (`scene-card-char-more`): the hidden characters stay reachable from the board without opening the scene. Names in the list behave like names on the card (links, unresolved muted, no drag, never writes). Touch keeps `+N` as text. Mockup K4d, open point P5 (click on `+N`); requirements.md F2 updated. |
| 2026-12-16 | Mockups signed off | User approved K1–K11 and K4d. P1 location on its own line with 📍; P2 pills; P3 dashed muted unresolved pill with tooltip; P4 italic subtitle — all as recommended. **P5: the alternative** — a click on `+N` inspects the scene like the card body; the hidden-names list opens on hover only. |
| 2026-12-16 | F7 moved to #4; #4 broadened to Kanban Group by | Code check during SDD: the board groups only by status (`kanbanModel(rows, STATUS_VOCAB)`); the POV/location grouping in research.md was the Timeline swimlane (research corrected). User asked whether the board can group otherwise: Storyline has Group by Act/Chapter/Status/POV/custom fields with drop write-back. User decided: a Group by belongs in #4, and F7 goes with it. #4 retitled and rescoped; K7 kept in mockups as input for #4. |
| 2026-12-16 | Name clicks follow `linkClickAction` | User decision. Card and `+N`-list names behave as every Anvil name (default drill = inspect in the pane, Cmd/Ctrl-click opens), like Timeline names. PRD F4 and Rule 7 reworded from "opens the note". |
| 2026-12-16 | SDD: ADR-1..5 confirmed | ADR-1 `Link.label?` + `SceneRow.subtitle`, POV from a list (`Link.name` stays the grouping key); ADR-2 pure `cardPeople`/`cardAnnouncement`; ADR-3 `fieldLink` to `renderShared` with `tabStop`; ADR-4 touch by CSS only; ADR-5 `+N` list module mounted in the Anvil contentEl (board and zoom wrapper clip/transform), clicks via the existing router. |
| 2026-12-16 | Decomposition tier: Incremental | Classifier recommended Incremental (feature/6 Must features, 22 acceptance criteria; 1 new component `hiddenNamesList`). Accepted. |
| 2026-12-16 | Model tier: hard | Classifier recommended hard (novel_pattern=true: hover list mounted in the Anvil contentEl; adr_count=5; no High risks). Accepted. |
| 2026-12-16 | `+N` hover underline dotted via a border | Spec review of T2.3 found the hover underline solid instead of K4d's dotted (stylelint `no-unsupported-browser-features` rejects a dotted text-decoration). User decided: dotted `border-bottom`, transparent in the base rule so nothing shifts — matches K4d, no deviation (0a6d8ed). |
| 2026-12-16 | Model escalation: T2.3 opus → opus@max | Trigger: second review FAIL (spec review: dotted underline; code review: placement untested). |
| 2026-12-16 | Live run: `+N` list shifted, fixed | First host run: the list opened ~335 px right and ~55 px below `+N` — Obsidian's leaf is the containing block for `position: fixed`. `place` now subtracts that origin; the journey asserts the placement (885f054). Second run green, list at `+N`. No design change. |
| 2026-12-16 | Implementation complete | Branch spec/018-kanban-card-fields: card subtitle, character pills (POV first, cap 3, `+N` hover list), location, `cardAnnouncement`; hiddenNamesList module; 6502 unit tests, live journey green on desktop and phone emulation. Phase 3 drift check Good (3 doc warnings fixed). PR closes #33, notes #4. |

## Context

Issue #33: Kanban cards show the title, the status badge, and `storyDay` and `wordcount` when set (`renderCard`, `src/workspace/renderKanban.ts`). Storyline's board cards also show POV, location and a short synopsis, so the board is readable without opening every scene. The issue proposes a compact second line with POV, location and `subtitle` from frontmatter, and notes that which fields appear could later come from the FileClass (extensibility contract).

---
*This file is managed by the xdd-meta skill.*

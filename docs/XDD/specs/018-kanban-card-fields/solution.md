---
title: "Kanban card fields (#33)"
status: draft
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user**
- [x] Every interface has specification

### QUALITY CHECKS (Should Pass)

- [x] All context sources are listed with relevance ratings
- [x] Project commands are discovered from actual project files
- [x] Constraints → Strategy → Design → Implementation path is logical
- [x] Every component in diagram has directory mapping
- [x] Error handling covers all error types
- [x] Quality requirements are specific and measurable
- [x] Component names consistent across diagrams
- [x] A developer could implement from this design
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Output Schema

### SDD Status Report

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| specId | string | Yes | Spec identifier (NNN-name format) |
| architecture | ArchitectureSummary | Yes | Architecture overview |
| sections | SectionStatus[] | Yes | Status of each SDD section |
| adrs | ADRStatus[] | Yes | Architecture decision statuses |
| validationPassed | number | Yes | Validation items passed |
| validationPending | number | Yes | Validation items pending |
| nextSteps | string[] | Yes | Recommended next actions |

### ArchitectureSummary

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| pattern | string | Yes | Selected architecture pattern |
| keyComponents | string[] | Yes | Main system components |
| externalIntegrations | string[] | No | External services integrated |

### SectionStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | string | Yes | Section name |
| status | enum: `COMPLETE`, `NEEDS_DECISION`, `IN_PROGRESS` | Yes | Current state |
| detail | string | No | What decision is needed or what's in progress |

### ADRStatus

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string | Yes | ADR identifier (e.g., ADR-1) |
| name | string | Yes | Decision name |
| status | enum: `CONFIRMED`, `PENDING` | Yes | Confirmation state |

---

## Constraints

- **CON-1 Platform.** Obsidian plugin, TypeScript, DOM built with Obsidian's `createDiv`/`createSpan`
  helpers (no `innerHTML`). Popout windows: use the anchor's `ownerDocument`/`win`, never the global
  `document`/`window` (`activeDocument` only where the code already does). Tests: vitest + jsdom with
  `test/__mocks__/obsidian.ts`, which must match `obsidian.d.ts` (memory: obsidian mock must match the
  real API).
- **CON-2 Invariants.** Story data lives in frontmatter; the card only reads `SceneRow`. Clicks never
  write (memory: clicks must not mutate). No schema change: `subtitle`, `pov`, `characters`,
  `location` exist in `schema/scene.json`.
- **CON-3 Signed-off mockups.** `mockups.html` K1–K6, K8–K11 and K4d (signed off 2026-12-16, P1–P5)
  are the visual contract. K7 moved to #4 and is not built here. Divergence is raised before coding.
- **CON-4 Accessibility.** The card stays one Tab stop (`role=button`, `tabindex=0`); names inside are
  not Tab stops; the accessible name carries the content (F6).
- **CON-5 Touch.** Touch rules key on `body.is-mobile` and `@media (hover: none)`, the pattern spec 017
  set (`styles.css` ~l.4650): desktop mobile emulation sets `is-tablet`, never `is-phone`.

## Implementation Context

**IMPORTANT**: You MUST read and analyze ALL listed context sources to understand constraints, patterns, and existing architecture.

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/018-kanban-card-fields/requirements.md
  relevance: HIGH
  why: "F1–F6 acceptance criteria; F7 moved to #4"
- doc: docs/XDD/specs/018-kanban-card-fields/mockups.html
  relevance: HIGH
  why: "Signed-off states K1–K11 + K4d; line order, classes, sizes, P1–P5"
- doc: docs/XDD/specs/018-kanban-card-fields/research.md
  relevance: HIGH
  why: "Storyline's card anatomy; corrected grouping finding; linkClickAction; mapper gaps"
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: MEDIUM
  why: "ADR-28 click classification (name / cardBody), the router names and the +N body click reuse"
- doc: docs/XDD/specs/007-interactive-views/solution.md
  relevance: MEDIUM
  why: "ADR-14/15/17 Kanban drag model the card must keep"
- doc: docs/XDD/specs/017-relation-editing/solution.md
  relevance: LOW
  why: "Unresolved chip look and touch CSS pattern reused"
```

#### Code Context
```yaml
- file: src/workspace/renderKanban.ts
  relevance: HIGH
  why: "renderCard (l.325-356) is the card; KanbanDeps (l.77) gets the popover host"
- file: src/workspace/sceneMapper.ts
  relevance: HIGH
  why: "mapSceneRow: add subtitle, Link.label, POV from a list"
- file: src/workspace/workspaceModel.ts
  relevance: HIGH
  why: "SceneRow/Link types (l.24-55); home of the new pure cardPeople/cardAnnouncement"
- file: src/workspace/renderTimeline.ts
  relevance: HIGH
  why: "fieldLink (l.39-47) moves to renderShared; Timeline keeps its behaviour"
- file: src/workspace/renderShared.ts
  relevance: MEDIUM
  why: "Shared render helpers; receives fieldLink"
- file: src/workspace/interactionHandler.ts
  relevance: HIGH
  why: "Drag never starts from [data-sf-link] (l.342); pointerdown on the host (l.200-205)"
- file: src/anvil/AnvilView.ts
  relevance: HIGH
  why: "_renderKanban (l.1315); delegated click router on contentEl (l.558); name vs card-body resolution (l.1472-1490)"
- file: src/navigation/navigationController.ts
  relevance: MEDIUM
  why: "resolveNameOutcome: linkClickAction drill/open, modifier inverts"
- file: styles.css
  relevance: HIGH
  why: ".sf-kb-card (l.3191-3260), .sf-kb-board overflow-x (l.3120), .sf-zoom-* transform (l.3640), touch block (l.4650)"
- file: test/__mocks__/obsidian.ts
  relevance: MEDIUM
  why: "frontmatterLinks with displayText (l.2750) for mapper tests"
```

### Implementation Boundaries

- **Must Preserve:** the card's drag (pointer and keyboard), the title link, the card-body inspect
  click, `data-sf-card-*` attributes, the meta row, the Kanban write paths; Timeline's rendering and its
  name links (including their Tab stops); grouping and lane keys built from `Link.name`.
- **Can Modify:** `renderCard`, `mapSceneRow`, `SceneRow`, `Link`, `renderShared`, Kanban CSS.
- **Must Not Touch:** `kanbanModel` grouping, write paths (`frontmatterWriter`, undo journal), the
  schema, other views' DOM.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
  MC[Obsidian metadataCache] -->|frontmatter, frontmatterLinks| MAP[mapSceneRow]
  MAP -->|SceneRow| KM[kanbanModel]
  KM -->|Group[]| RK[renderKanban / renderCard]
  RK -->|cardPeople, cardAnnouncement| WM[workspaceModel pure fns]
  RK -->|attach| HN[hiddenNamesList]
  HN -->|list in| CE[Anvil contentEl]
  CE -->|click: name / cardBody| ROUTER[Anvil click router]
  ROUTER -->|drill or open| NAV[navigation / inspect]
```

#### Interface Specifications

```yaml
# Inbound
inbound:
  - name: "Board render"
    type: in-process
    format: "renderKanban(host, groups, deps, handler)"
    data_flow: "AnvilView passes SceneRows grouped by status; deps gains popoverHost"

# Outbound
outbound:
  - name: "Obsidian metadataCache"
    type: in-process API
    format: "getFileCache(file).frontmatter / frontmatterLinks[].displayText; getFirstLinkpathDest"
    data_flow: "read-only"
    criticality: HIGH

# Data
data:
  - name: "Scene frontmatter"
    type: Markdown frontmatter
    connection: metadataCache (read-only)
    data_flow: "subtitle (text), pov (link or list of links), characters (list of links), location (link)"
```

### Cross-Component Boundaries (if applicable)

- `workspaceModel` stays DOM-free and pure; `sceneMapper` is the only part touching `metadataCache`.
- `renderKanban` does not import the navigation layer: names are plain `data-sf-link` markers; the Anvil
  router acts on them.

### Project Commands

```bash
npm test              # vitest
npm run typecheck     # tsc --noEmit (also typecheck:test / typecheck:mock per package.json)
npm run lint          # eslint (obsidianmd) + stylelint
npm run build         # tsc check + esbuild production build
```

## Solution Strategy

- **Architecture pattern:** the existing three-step render pipeline — impure mapper → pure model →
  DOM renderer — extended at each step, plus one small DOM module for the `+N` list. Behaviour that is
  logic (who is shown, what is announced) lives in pure functions so it is unit-testable without DOM.
- **Integration approach:** names reuse the `data-sf-link` marker contract. The Anvil's delegated click
  router (spec 008 ADR-28) already classifies the nearest `data-sf-link` as a name and acts per
  `linkClickAction`; the drag handler already ignores `[data-sf-link]` targets. No new click or drag
  wiring is needed on the card.
- **Justification:** each step already exists and is tested; extending it keeps one source of truth per
  concern (mapper resolves links, model decides, renderer draws) and keeps Timeline unchanged.
- **Key decisions:** ADR-1 … ADR-5 below, all confirmed 2026-12-16.

## Building Block View

### Components

```mermaid
graph TD
  A[sceneMapper.mapSceneRow] -->|SceneRow + subtitle, Link.label| B[workspaceModel]
  B --> B1[cardPeople]
  B --> B2[cardAnnouncement]
  C[renderShared.fieldLink] --> D[renderKanban.renderCard]
  C --> E[renderTimeline]
  B1 --> D
  B2 --> D
  D -->|attachHiddenNames| F[hiddenNamesList]
```

| Component | Owns | PRD |
|---|---|---|
| `sceneMapper.mapSceneRow` | Reading `subtitle`; link display label; POV from a list | F1 data, F2 Rule 5, F2 edge "pov list" |
| `workspaceModel.cardPeople` | Who is shown: POV first, dedupe, cap 3, hidden rest | F2 Rules 1–4, 6 (count) |
| `workspaceModel.cardAnnouncement` | The card's accessible name | F6 |
| `renderShared.fieldLink` | One name element: link marker when resolved, muted text when not | F3, F4 (resolved/unresolved) |
| `renderKanban.renderCard` | Card DOM: line order, subtitle clamp + tooltip, pills, 📍 line, meta | F1, F2 (draw), F3, F5 |
| `hiddenNamesList` | The `+N` hover list on desktop | F2 `+N` criterion, K4d |
| `styles.css` (Kanban card block) | Look, clamp, ellipsis, touch rules (names inert on touch) | F1, F4 touch, K9, K10 |

### Directory Map

```
src/workspace/
├── sceneMapper.ts         # MODIFY: subtitle, Link.label, pov from list
├── workspaceModel.ts      # MODIFY: SceneRow.subtitle, Link.label?; NEW cardPeople, cardAnnouncement
├── renderShared.ts        # MODIFY: NEW fieldLink (moved from renderTimeline, + options)
├── renderTimeline.ts      # MODIFY: import fieldLink from renderShared (behaviour unchanged)
├── renderKanban.ts        # MODIFY: renderCard content; KanbanDeps.popoverHost
└── hiddenNamesList.ts     # NEW: +N hover list (desktop)
src/anvil/AnvilView.ts     # MODIFY: pass contentEl as popoverHost
styles.css                 # MODIFY: card lines, pills, +N list, touch rules
test/workspace/            # NEW/MODIFY tests per component; SceneRow builders gain subtitle
docs/anvil.md              # MODIFY: "## Board" — what a card shows (l.104)
```

### Interface Specifications

#### Interface Documentation References

```yaml
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: MEDIUM
  sections: [ADR-28]
  why: "Click classification the names and +N rely on"
```

#### Data Storage Changes

None. Read-only feature; no frontmatter, schema, `data.json` or index change.

#### Internal API Changes

```typescript
// workspaceModel.ts
export interface Link {
	name: string;   // unchanged: the note's basename (resolved) or raw link text — the GROUPING KEY
	path: string;   // unchanged: "" = unresolved
	/** The link's own display text ([[Note|Label]] → "Label"); absent when the link has none. */
	label?: string;
}
export interface SceneRow {
	// … unchanged fields …
	/** `subtitle` frontmatter, trimmed; "" when absent or not a string. */
	subtitle: string;
}

/** The name a card shows for a link: its display label, else its name. */
export function linkText(link: Link): string;

export interface CardPeople {
	pov: Link | null;     // shown first as "POV: …"
	shown: Link[];        // other characters drawn as pills (POV pill + shown ≤ 3)
	hidden: Link[];       // the rest, in stored order — the +N list
}
/** Who a card shows. Pure. */
export function cardPeople(scene: SceneRow, cap?: number /* default 3 */): CardPeople;

/** The card's accessible name (mockup K8). Pure. */
export function cardAnnouncement(scene: SceneRow, statusLabel: string): string;

// renderShared.ts — moved from renderTimeline.ts
export interface FieldLinkOptions {
	/** Make the link a Tab stop (Timeline: true; Kanban card: false). Default true. */
	tabStop?: boolean;
	/** Tooltip for an unresolved name. */
	unresolvedTitle?: string;
}
/** A name span: data-sf-link + role=link when path !== ""; plain muted text when "". */
export function fieldLink(parent: HTMLElement, cls: string, text: string, path: string,
	options?: FieldLinkOptions): HTMLElement;

// hiddenNamesList.ts
/** Wire the hover list onto a +N element. `host` is the Anvil contentEl. */
export function attachHiddenNames(moreEl: HTMLElement, hidden: Link[], host: HTMLElement): void;
/** Close any open list in `host` (called at the start of every board render). */
export function closeHiddenNames(host: HTMLElement): void;

// renderKanban.ts
export interface KanbanDeps {
	app: App;
	renumber?: (…) => Promise<void>;
	/** Where the +N list is mounted (the Anvil contentEl). Absent → +N has no list (tests, other hosts). */
	popoverHost?: HTMLElement;
}
```

#### Application Data Models

```pseudocode
ENTITY: Link (MODIFIED)
  FIELDS: name, path, + label?: string
  BEHAVIOURS: linkText(link) = label ?? name

ENTITY: SceneRow (MODIFIED)
  FIELDS: + subtitle: string

ENTITY: CardPeople (NEW, derived, never stored)
  FIELDS: pov, shown, hidden
```

`name` keeps its role as the grouping key (`laneKeysFor`, swimlane lanes, plotline membership).
`label` is presentation only (ADR-1).

#### Integration Points

```yaml
- from: renderKanban (+N list items, card names)
  to: AnvilView click router
  protocol: DOM marker data-sf-link inside contentEl
  data_flow: "nearest data-sf-link → TargetKind 'name' → linkClickAction (drill default, Cmd/Ctrl opens)"
- from: renderKanban (+N element)
  to: AnvilView click router
  protocol: no marker on +N; the nearest marker is the card's data-sf-card-body
  data_flow: "click on +N → 'cardBody' → inspect the scene (P5)"
- from: card names, +N list
  to: InteractionHandler
  protocol: target.closest('[data-sf-link]') guard (l.342); list is outside any card
  data_flow: "no drag starts"
```

### Implementation Examples

#### Example: cardPeople (traced)

**Why this example:** dedupe by note, display labels and the cap interact.

```typescript
export function cardPeople(scene: SceneRow, cap = 3): CardPeople {
	const same = (a: Link, b: Link): boolean =>
		a.path !== "" || b.path !== "" ? a.path === b.path : a.name === b.name;
	const pov = scene.pov;
	const others: Link[] = [];
	for (const c of scene.characters) {
		if (pov && same(c, pov)) continue;            // Rule 3: POV not repeated
		if (others.some((o) => same(o, c))) continue; // listed twice → once
		others.push(c);
	}
	const room = Math.max(0, cap - (pov ? 1 : 0));
	return { pov, shown: others.slice(0, room), hidden: others.slice(room) };
}
```

Trace — K4a, "The Gathering": `pov = Mara Stoneway (path M)`, `characters = [Jonas (J), [[Mara Stoneway|Mara]] (M, label "Mara"), Elke (E), Tomas (T), Captain Vell (path "")]`.
1. Jonas: not POV, new → others `[J]`.
2. Mara (path M): same path as POV → skipped (K4b: shown once, as the POV).
3. Elke → `[J, E]`; Tomas → `[J, E, T]`; Captain Vell (unresolved, name compared) → `[J, E, T, V]`.
4. `room = 3 − 1 = 2` → `shown = [J, E]`, `hidden = [T, V]` → pills `POV: Mara Stoneway`, `Jonas Kell`,
   `Elke Stoneway`, `+2`; the hover list shows `Tomas Reed` (link) and `Captain Vell` (muted). Matches K4a/K4d.

Edge: no POV, 3 characters → `room = 3`, all shown, no `+N`. No POV and no characters → empty, no row.

#### Example: mapSceneRow additions

```typescript
// label: frontmatterLinks[].displayText differs from the link text only for [[Note|Label]]
const toLink = (fl: FrontmatterLinkCache): Link | null => {
	const base = resolveLink(fl.link);                  // existing: {name, path}
	if (!base) return null;
	const label = fl.displayText && fl.displayText !== fl.link ? fl.displayText : undefined;
	return label ? { ...base, label } : base;
};
// pov: a single link (key "pov") or a list (keys "pov.0", "pov.1", …) → the first that resolves,
// else the first entry (unresolved), else null.
// subtitle: fmString(fm["subtitle"]).trim()
```

#### Example: cardAnnouncement (K8)

`"The Harbor Meeting — draft. POV Mara Stoneway, with Jonas Kell. At Moonharbor Docks. Mara learns the ledger was altered before the fire."`

Parts in order, each left out when empty: `{title} — {status || "no status"}` (today's label, unchanged);
`. POV {pov}` ; `, with {all others incl. hidden, joined ", "}` (or `. With …` when there is no POV);
`. At {location}`; `. {subtitle}`. Names use `linkText`. With nothing set it equals today's label
(K2a: "Interlude — idea").

#### Test Examples as Interface Documentation

```typescript
it("hides the 4th+ person behind +N and never repeats the POV", () => {
	const p = cardPeople(row({ pov: L("Mara", "M"), characters: [L("Jonas","J"), L("Mara","M"), L("Elke","E"), L("Tomas","T")] }));
	expect(p.shown.map(linkText)).toEqual(["Jonas", "Elke"]);
	expect(p.hidden.map(linkText)).toEqual(["Tomas"]);
});
```

## Runtime View

### Primary Flow

#### Primary Flow: board draws a card; the writer hovers +N and clicks a hidden name

1. AnvilView renders the Board: `renderKanban(scaledEl, kanbanModel(rows), { app, renumber, popoverHost: contentEl }, handler)`.
2. `renderKanban` first calls `closeHiddenNames(popoverHost)`, then draws each card:
   title → subtitle (if any) → pills row (if any) → 📍 location (if any) → meta row.
3. For `hidden.length > 0`, `renderCard` draws `+N` (`.sf-kb-card-more`, no marker) and calls
   `attachHiddenNames(moreEl, hidden, popoverHost)`.
4. Pointer (mouse) enters `+N` → the list opens under `+N` in `popoverHost`, positioned `fixed` from
   `moreEl.getBoundingClientRect()`; flips above when the space below in the window is too small;
   `left` is clamped to the window (`max(0, min(anchor.left, innerWidth − listWidth))`).
5. Pointer moves into the list (grace timer 150 ms bridges the gap) → stays open.
6. Click on "Tomas Reed" (`data-sf-link`) → the Anvil router classifies `name` → drill (default) or
   open; the list closes on that click. Nothing is written.

```mermaid
sequenceDiagram
  actor W as Writer
  participant C as Card (+N)
  participant L as hiddenNamesList
  participant R as Anvil click router
  W->>C: pointerenter (mouse)
  C->>L: open(hidden)
  W->>L: pointerenter (cancel close timer)
  W->>L: click "Tomas Reed" [data-sf-link]
  L->>L: close
  L-->>R: click bubbles in contentEl
  R->>R: name → linkClickAction
```

### Error Handling

- Missing or non-string `subtitle` → `""` → no line (F1). Non-link `pov`/`characters` → absent from
  `frontmatterLinks` → treated as unset.
- Unresolved names → `path ""` → muted text, `title="No note with this name yet"`, no marker, still
  counted in the cap.
- The board re-renders while the list is open (metadata change) → `closeHiddenNames` at render start
  removes it; the Anvil closing (`onClose`) calls `closeHiddenNames(contentEl)` too, so its document
  listeners go with the view; a list whose anchor is disconnected closes on its next pointer or key event.
- Esc while open → closes the list (keydown listener on the anchor's document, added on open, removed
  on close).
- `popoverHost` absent → `+N` renders with no list (degrades to plain text).

### Complex Logic (if applicable)

Covered by the `cardPeople` trace above.

## Deployment View

### Single Application Deployment

Ships in `main.js` and `styles.css`; no setting, no migration, no data change.

### Multi-Component Coordination (if applicable)

None.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
# Existing patterns used
- pattern: data-sf-link marker + delegated Anvil click router (spec 008 ADR-28)
  relevance: HIGH
  why: "Names and +N need no own click handling"
- pattern: impure mapper → pure model → renderer (spec 006 ADR-11)
  relevance: HIGH
  why: "Where each new piece goes"
- pattern: touch CSS via body.is-mobile + (hover: none) (spec 017 F6)
  relevance: MEDIUM
  why: "Names inert on touch"

# New patterns
- pattern: hover list mounted in the view's contentEl, position fixed
  relevance: MEDIUM
  why: "Escapes the board's overflow and the zoom transform while staying inside the click router"
```

### User Interface & UX (if applicable)

- **Line order (P1):** title, subtitle, pills, 📍 location, meta. Empty parts draw nothing (no gap).
- **Subtitle (P4):** italic, muted, `-webkit-line-clamp: 2`; `title` = full text (K3).
- **Pills (P2):** `.sf-kb-pill` rounded, `--background-modifier-hover` background, link colour for
  resolved names; `POV: ` prefix in faint colour; one line each with ellipsis, `title` = full name.
- **Unresolved (P3):** `.sf-kb-pill--unresolved` dashed `--text-faint` border, muted text, tooltip.
- **Location:** `.sf-kb-card-loc` with `📍` via `::before`, one line, ellipsis.
- **`+N` (P5):** `.sf-kb-card-more` faint text; click = card body (inspect); hover (mouse) = list.
- **Touch (K9):** under `body.is-mobile` and `(hover: none)`: names `pointer-events: none`,
  no link colour — pill names in normal text colour, the location muted, as K9 draws them (pills keep
  their shape), larger font per K9; the list
  never opens (pointerType ≠ mouse).

#### UI Visualization Guide

Signed-off mockups: `mockups.html` K1–K6, K8–K11, K4d.

### System-Wide Patterns

- **Security:** text only via `createSpan({ text })` / `setAttribute`; no HTML from frontmatter.
- **Performance:** O(characters) per card; no extra metadata lookups beyond `getFirstLinkpathDest`,
  already done today.
- **Accessibility:** see CON-4 and `cardAnnouncement`.

### Multi-Component Patterns (if applicable)

N/A.

## Architecture Decisions

- [x] **ADR-1 Data: `Link.label?` and `SceneRow.subtitle`; POV from a list** — confirmed 2026-12-16
  - Choice: the mapper adds `label` (from `frontmatterLinks[].displayText` when it differs from the link
    text) and `subtitle`; `pov` takes the first resolvable entry of `pov`/`pov.N`.
  - Rationale: `Link.name` is the grouping and lane key (`laneKeysFor`, `swimlaneModel`); changing it to
    the display text would split lanes (`Mara` vs `Mara Stoneway`). An optional field touches no caller.
  - Trade-offs: an optional field on a shared type; Timeline keeps showing `name` (unchanged, out of scope).
  - User confirmed: yes (2026-12-16)

- [x] **ADR-2 Pure `cardPeople` and `cardAnnouncement` in `workspaceModel`** — confirmed 2026-12-16
  - Choice: who is shown and what is announced are pure functions over `SceneRow`.
  - Rationale: the rules (dedupe by note, cap, `+N`, empty parts) are logic, testable without DOM, and
    reusable by a future Group by (#4).
  - Trade-offs: two more exports in an already large module.
  - User confirmed: yes

- [x] **ADR-3 `fieldLink` moves to `renderShared` with options** — confirmed 2026-12-16
  - Choice: one helper for Timeline and Kanban; `tabStop` (default true) and `unresolvedTitle`.
  - Rationale: one definition of "a name"; Kanban needs names without Tab stops (F4/CON-4) while Timeline
    keeps its Tab stops.
  - Trade-offs: Timeline gets touched (import only); its tests guard behaviour.
  - User confirmed: yes

- [x] **ADR-4 Touch by CSS only** — confirmed 2026-12-16
  - Choice: names are inert on touch via `pointer-events: none` under `body.is-mobile` and
    `(hover: none)`; the markup is the same on every platform.
  - Rationale: same pattern as spec 017; covers touch screens outside the mobile app; a tap falls through
    to the card body → inspect, as today.
  - Trade-offs: the marker stays in the DOM on touch; jsdom cannot evaluate the media query, so touch is
    verified by a CSS rule test plus the live run.
  - User confirmed: yes

- [x] **ADR-5 `+N` hover list as its own module, mounted in the Anvil contentEl** — confirmed 2026-12-16
  - Choice: `hiddenNamesList.ts`; list mounted `position: fixed` in `popoverHost` (the Anvil
    `contentEl`), items are `fieldLink` names; opens on `pointerenter` with `pointerType === "mouse"`;
    closes after a 150 ms grace when the pointer leaves `+N` and the list, on Esc, on a click in it, and
    at every board render.
  - Rationale: the board (`overflow-x: auto`) and the zoom wrapper (`overflow: auto`, `transform:
    scale`) would clip or mis-place a list mounted inside them (refines "in the board" from the
    confirmation: same decision, a host that does not clip); `contentEl` is inside the delegated click
    router, so names need no own handlers and follow `linkClickAction`. A native `title` cannot hold
    links; Obsidian's `Menu` opens on click, which P5 gives to inspect.
  - Trade-offs: a small lifecycle to own (timers, document keydown); the list does not scale with zoom
    (intended: it is chrome).
  - User confirmed: yes (P5 alternative: click on `+N` inspects)

- [x] **Name clicks follow `linkClickAction`** (PRD F4 reworded) — confirmed 2026-12-16
  - Choice: card and list names behave as every Anvil name (default drill/inspect, Cmd/Ctrl-click opens).
  - Rationale: consistency with Timeline names and the setting the user already controls.
  - User confirmed: yes

## Quality Requirements

- **Correctness:** every PRD acceptance criterion F1–F6 has a test (see Acceptance Criteria);
  each new test is mutation-checked (memory rule).
- **No regressions:** the existing `renderKanban`, `renderTimeline`, `interactionHandler` and AnvilView
  suites stay green; Timeline DOM unchanged (its tests pass without edits other than SceneRow builders).
- **Visual:** card matches the signed-off mockups at 160/200/220 px, dark and light theme, checked in
  the live run with screenshots of K1, K4a/K4d, K5, K9.
- **Lint:** `npm run lint` clean (stylelint for new CSS).

## Acceptance Criteria

| PRD | System-level criterion | Owner |
|---|---|---|
| F1 subtitle shown / clamped / absent | WHEN `subtitle` is non-empty THE card SHALL render `.sf-kb-card-subtitle` with `title` = full text, clamped to 2 lines; WHEN empty, no element | renderCard + CSS |
| F2 POV first | WHEN `pov` is set THE first pill SHALL read `POV: {linkText}` | cardPeople + renderCard |
| F2 order + no repeat | THE other pills SHALL follow `characters` order with POV and duplicates removed by note | cardPeople |
| F2 cap + `+N` | WHEN more than 3 people THE card SHALL draw 3 pills and `+{hidden.length}` | cardPeople + renderCard |
| F2 `+N` hover list | WHEN a mouse pointer enters `+N` THE list SHALL show `hidden` as names; click on a name → router, list closes; leave/Esc → closes | hiddenNamesList |
| F2 none | WHEN no POV and no characters THE pills row SHALL not exist | renderCard |
| F2 display name | WHEN a link has a label THE pill SHALL show it | sceneMapper + linkText |
| F3 location / none | WHEN `location` set THE card SHALL draw `.sf-kb-card-loc` after the pills; else nothing | renderCard |
| F4 click | Resolved names SHALL carry `data-sf-link` + `role=link`, no `tabindex`; the router applies `linkClickAction`; no write occurs | fieldLink + router |
| F4 unresolved | `path ""` SHALL render muted, no marker, tooltip | fieldLink |
| F4 no drag | pointerdown on a name SHALL not arm a drag | interactionHandler (existing guard) |
| F4 touch | Under touch rules names SHALL have `pointer-events: none` | CSS |
| F4 Tab | Names SHALL not be Tab stops | fieldLink `tabStop:false` |
| F5 keeps working | Title link, badge, day, words, drag, keyboard move, body click unchanged; empty scene = today's card | renderCard |
| F5 refresh | On rename/edit the board re-render shows new names (existing redraw) | AnvilView (existing) |
| F6 announcement | `aria-label` SHALL equal `cardAnnouncement(scene, status)` | cardAnnouncement |

## Risks and Technical Debt

### Known Technical Issues

- jsdom has no layout: the placement maths is unit-tested with stubbed sizes; the on-screen result and the
  2-line clamp are verified in the live run.
- Obsidian's workspace leaf is the containing block of fixed descendants, so `place` subtracts the list's
  origin (measured at `0,0`) from the viewport coordinates. The first live run caught the shift; the
  journey now asserts the list sits at `+N` (`listPlacementProblems`).
- Desktop mobile emulation reports hover; touch behaviour is checked on the phone emulation (`is-mobile`).

### Technical Debt

- Timeline still shows `Link.name`, not `label` (out of scope; one-line follow-up if wanted).
- Two hover/tooltip mechanisms on the card: native `title` (subtitle, long names) and the `+N` list.

### Implementation Gotchas

- `Link.name` must stay the basename: lanes and plotline membership match on it.
- Eleven test files build `SceneRow` literals (`rg -l "beatPath:" test`): all need `subtitle: ""`.
- `displayText` in the mock is set only when the test passes one (`test/__mocks__/obsidian.ts:2750`).
- The click that ends a drag must still not inspect (existing InteractionHandler guard) — the new
  elements must not swallow pointer events on desktop.
- `+N` must not carry `data-sf-link`: its click is the card body's (P5).
- Use the anchor's `ownerDocument` for the Esc listener (popout windows).

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| POV | Point-of-view character of a scene (`pov`) | First pill |
| Subtitle | One-line logline of a scene (`subtitle`) | Under the title |
| Unresolved name | A link with no note yet | Muted, not clickable |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| `data-sf-link` | Marker the Anvil router treats as a name | Names, list items |
| `data-sf-card-body` | Marker for a card body click → inspect | `+N` falls through to it |
| `linkClickAction` | Setting: `drill` (inspect) or `open`; modifier inverts | Name clicks |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `cardPeople` | Pure split into POV, shown, hidden | Pills and `+N` |
| `cardAnnouncement` | Pure accessible name builder | `aria-label` |
| `popoverHost` | Element the `+N` list is mounted in | `KanbanDeps` |

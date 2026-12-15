---
title: "Relation editing with kind-aware completion"
status: approved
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

- **CON-1 Frontmatter only, plain values.** Writes go through `frontmatterWriter.commit` (one
  `processFrontMatter` per call); values are `[[wikilinks]]` or plain strings a human could have typed
  (CLAUDE.md invariant; spec 008 F5).
- **CON-2 No add-on dependency.** No code path reads metadata-menu, meta-bind or Dataview; FileClass
  `dvQueryString` is not parsed (`docs/optional-plugins.md`; gap-analysis §1.4; README decision 2026-12-15).
- **CON-3 Kinds are not hardcoded.** Target kinds come from `schema/*.json` through `schema:gen`; tag →
  kind goes through `ScopingService.classify` (configurable entity tags, spec 011).
- **CON-4 A bare click does not mutate.** Workbench writes only on Save; Anvil writes on a deliberate add
  or ×, each one undo step (G9; spec 009).
- **CON-5 Mobile.** `isDesktopOnly: false`; no hover-only affordance; suggestions use Obsidian's own
  popover (`AbstractInputSuggest`), which handles mobile keyboards.
- **CON-6 Listener discipline.** Controls attach listeners only to elements they create (fieldControls
  CON-4); the Inspector keeps its delegated, AbortSignal-scoped listeners.
- **CON-7 TypeScript strict, no `any`**, TDD (`src/CLAUDE.md`); the mock must match `obsidian.d.ts`
  (memory: obsidian mock must match real API).
- **CON-8 Mockups are a gate.** `mockups.html` is signed off before any UI code.

## Implementation Context

**IMPORTANT**: You MUST read and analyze ALL listed context sources to understand constraints, patterns, and existing architecture.

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/017-relation-editing/requirements.md
  relevance: HIGH
  why: "Approved PRD — F1–F7 acceptance criteria this design traces to"
- doc: docs/XDD/specs/017-relation-editing/research.md
  relevance: HIGH
  why: "Code map of every seam this design touches, with line references"
- doc: docs/XDD/adr/0002-fileclass-driven-editor.md
  relevance: HIGH
  why: "FileClass chain drives fields; hints live in schema/*.json, compiled into src/"
- doc: docs/XDD/specs/008-codex-surface/solution.md
  relevance: HIGH
  why: "ADR-31/32 (FieldModel, ui hints), chip controls, FieldCommitter rules"
- doc: docs/XDD/specs/009-undo-journal/solution.md
  relevance: HIGH
  why: "One step per write, probes (ADR-39), undo key policy (ADR-37), refresh (ADR-42)"
- doc: docs/XDD/specs/011-configurable-entity-tags/requirements.md
  relevance: MEDIUM
  why: "E1c Enter rule for suggestion popovers; configurable kind tags"
- doc: docs/schema-change-runbook.md
  relevance: HIGH
  why: "Procedure for the plotlines schema change"
- doc: schema/README.md
  relevance: HIGH
  why: "Schema field shape; relation/list → File/MultiFile/Multi mapping; generated files"
- doc: docs/undo.md, docs/anvil.md, docs/workbench.md
  relevance: MEDIUM
  why: "User docs to update (F7)"
```

#### Code Context
```yaml
- file: src/editor/fieldControls.ts
  relevance: HIGH
  why: "chipControl/addEl/entryEl/chipEl/linkLabel/toWikilink — extracted into chipEditor"
- file: src/editor/fieldModel.ts
  relevance: HIGH
  why: "FieldDef gains targets; uiHints-by-FileClass precedent for keying"
- file: src/editor/fieldCommit.ts
  relevance: HIGH
  why: "Anvil commit path (immediate, restore on failure); specFor/SPEC_TYPE"
- file: src/inspector/InspectorController.ts
  relevance: HIGH
  why: "Workbench field state machine, draft/Save, read-only chip rendering"
- file: src/inspector/inspectorFieldsFromModel.ts, src/inspector/editableFields.ts
  relevance: HIGH
  why: "Workbench field specs and the editability rule"
- file: src/inspector/frontmatterWriter.ts
  relevance: MEDIUM
  why: "commit/validateField — already accepts lists; unchanged"
- file: src/settings/suggesters.ts
  relevance: HIGH
  why: "TagSuggest arrow-pick Enter rule to reuse"
- file: src/scoping/ScopingService.ts, src/scoping/folderScope.ts
  relevance: HIGH
  why: "classify(file) and inFolderScope/globalFolderScope for candidates"
- file: src/panel/assetResolver.ts
  relevance: HIGH
  why: "wikilinkTarget/stripLinkSuffix — the existing link parsing to consolidate"
- file: scripts/schema-ui-hints.mjs, scripts/schema-gen.mjs, scripts/schema-check.mjs, scripts/schema-artifacts.mjs
  relevance: HIGH
  why: "Generator precedent for generatedRelationTargets.ts"
- file: src/anvil/AnvilView.ts, src/views/SidebarView.ts
  relevance: MEDIUM
  why: "Hosts that build the FieldModel and wire the seams"
- file: test/__mocks__/obsidian.ts
  relevance: MEDIUM
  why: "AbstractInputSuggest, fileToLinktext, getFirstLinkpathDest mocks"
- file: styles.css
  relevance: MEDIUM
  why: ".sf-ed-chip*, .sf-inspector-chip* rules"
```

#### External APIs (if applicable)
```yaml
- service: Obsidian API
  doc: obsidian.d.ts (AbstractInputSuggest, MetadataCache.fileToLinktext, getFirstLinkpathDest, prepareFuzzySearch)
  relevance: HIGH
  why: "Popover, link text, link resolution, fuzzy matching"
```

### Implementation Boundaries

- **Must Preserve**: the Anvil's immediate commit + restore-on-failure (008); the Workbench's draft/Save/Retry
  state machine and its undo probe (005 F6, 009 ADR-39); `type` and `tags` handling (fieldModel);
  read-only for lists holding non-strings and maps; `frontmatterWriter` API; existing marker attributes
  (`data-sf-ed-chip-*`, `data-sf-inspector-*`).
- **Can Modify**: `fieldControls.ts` chip internals (extracted), `InspectorController` read-only chip
  helpers, `editableFields.ts`, `inspectorFieldsFromModel.ts`, `FieldDef`, `assetResolver.ts` link helpers
  (moved), schema generator scripts, `schema/scene.json`.
- **Must Not Touch**: undo journal internals (`src/undo/*`), Board/Timeline/Plotgrid write paths,
  panel renderers' reverse relations.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
    Writer((Writer)) -->|edit mode / + link / Save| SF[Story Forge editors]
    SF -->|processFrontMatter via frontmatterWriter| Vault[(Vault notes' frontmatter)]
    SF -->|getFiles, fileToLinktext, getFirstLinkpathDest, getFileCache| MC[Obsidian vault + metadataCache]
    SF -->|record step| UJ[Undo journal]
    Schema[schema/*.json] -->|npm run schema:gen| Gen[generatedRelationTargets.ts + FileClasses]
    Gen --> SF
```

#### Interface Specifications

```yaml
# Inbound Interfaces
inbound:
  - name: "Writer UI"
    type: DOM events (click, keydown, input) on chip editor and suggestion popover
    format: n/a
    data_flow: "add, remove, pick suggestion, Save, Retry"

# Outbound Interfaces
outbound:
  - name: "Obsidian metadataCache / vault"
    type: in-process API
    data_flow: "candidate files, link text, link resolution, frontmatter reads"
    criticality: HIGH
  - name: "frontmatterWriter.commit"
    type: in-process
    data_flow: "one field value per write"
    criticality: HIGH

# Data Interfaces
data:
  - name: "Note frontmatter"
    type: YAML Properties
    connection: processFrontMatter
    data_flow: "single link: string | null; list: string[]"
  - name: "generatedRelationTargets.ts"
    type: generated TypeScript constant
    connection: import
    data_flow: "FileClass → field → target kinds"
```

### Cross-Component Boundaries (if applicable)

- `src/editor/*` stays vault-free: anything needing `App` arrives as a seam (`LinkEditingSeams`), as
  `MediaSeams` do today.
- `src/links/*` is the only new place that touches `App` for links; both hosts construct it.
- Generated files are written only by `schema:gen`; `schema:check` gates drift.

### Project Commands

```bash
npm run build         # tsc check + esbuild production build
npm test              # vitest unit tests
npm run typecheck     # tsc --noEmit (also typecheck:test — vitest does not type-check)
npm run lint          # eslint (obsidianmd rules) + stylelint
npm run schema:gen    # regenerate vault artifacts + generated src files from schema/*.json
npm run schema:check  # drift gate
npm run test:live     # live journeys in real Obsidian (manual, not CI)
```

## Solution Strategy

- **Architecture pattern:** extend the existing layered editor — pure model (`fieldModel`) → vault-free
  controls (`src/editor`) with host-provided seams → hosts (`AnvilView`, `SidebarView`/`InspectorController`)
  → single write path (`frontmatterWriter`). One new vault-facing module (`src/links`) supplies candidates
  and link text through a seam.
- **Integration approach:** extract the Anvil's chip row into a shared `chipEditor` that reports the whole
  list on every change (`onChange(values)`) and knows nothing about saving. The Anvil maps `onChange` to its
  immediate commit; the Inspector maps it to its draft. Both get the same suggestions and the same
  unresolved styling.
- **Target kinds:** compiled from `schema/*.json` into `generatedRelationTargets.ts`, keyed by FileClass
  then field (same shape as `GENERATED_UI_HINTS`), and attached to `FieldDef.targets` by `buildFieldModel`.
- **Justification:** reuses every existing seam (writer, journal, probes, refresh, suggest pattern); the
  only behaviour difference between surfaces is the save model the PRD keeps on purpose.
- **Key decisions:** ADR-1 … ADR-8 below.

## Building Block View

### Components

```mermaid
graph TD
    S[schema/*.json] --> G[schema-relation-targets.mjs]
    G --> RT[generatedRelationTargets.ts]
    RT --> FM[fieldModel: FieldDef.targets]
    FM --> FC[fieldControls - Anvil]
    FM --> IF[inspectorFieldsFromModel - Workbench]
    FC --> CE[chipEditor]
    IF --> IC[InspectorController] --> CE
    CE --> WL[wikilinkText]
    CE -. seam .-> LS[linkSuggest]
    LS --> LC[linkCandidates]
    LC --> SC[ScopingService.classify + inFolderScope]
    FC --> FCm[FieldCommitter - immediate] --> W[frontmatterWriter]
    IC --> W
    W --> J[undo journal]
```

| # | Component | Responsibility | PRD |
|---|---|---|---|
| C1 | `scripts/schema-relation-targets.mjs` → `src/editor/generatedRelationTargets.ts` | Derive each FileClass field's target kinds from `schema/*.json` | F2 (targets) |
| C2 | `schema/scene.json` + regenerated artifacts | `plotlines` becomes `relation: plotline` | F5 |
| C3 | `src/editor/fieldModel.ts` | Attach `targets` to `FieldDef` | F2 |
| C4 | `src/links/wikilinkText.ts` (new; absorbs `wikilinkTarget`/`stripLinkSuffix`) | Parse stored link strings: target, display label, is-link, wrap typed text | F3 wrap, F4 |
| C5 | `src/links/linkCandidates.ts` (new) | Files of target kinds in folder scope, minus held links, matched against the query; link text for a picked file | F2 |
| C6 | `src/links/linkSuggest.ts` (new) | `AbstractInputSuggest<TFile>` on the chip entry box with the arrow-pick Enter rule | F2 keyboard, F3 Enter |
| C7 | `src/editor/chipEditor.ts` (new; extracted from `fieldControls.ts`) | Chip row: chips, ×, add box, max, unresolved styling; reports `onChange(values)` | F1 chips, F3 display, F6 |
| C8 | `src/editor/fieldControls.ts` + `AnvilView` wiring | Anvil uses C7, commits immediately (unchanged rule) | F2 (Anvil parity) |
| C9 | `src/inspector/*` + `SidebarView` wiring | Workbench edit mode uses C7 bound to the field draft; Save/Retry/discard | F1 |
| C10 | `styles.css` | Touch targets, unresolved chip in editors, Workbench chip row | F6 |
| C11 | `docs/*` | Guides and stale-doc fixes | F7 |

### Directory Map

**Component**: editor / links / inspector
```
.
├── schema/
│   └── scene.json                         # MODIFY: plotlines gets "relation": "plotline"
├── scripts/
│   ├── schema-relation-targets.mjs        # NEW: collect + render relation targets
│   ├── schema-gen.mjs                     # MODIFY: write generatedRelationTargets.ts
│   └── schema-check.mjs                   # MODIFY: drift-check it
├── src/
│   ├── links/
│   │   ├── wikilinkText.ts                # NEW: parse/label/wrap stored link strings
│   │   ├── linkCandidates.ts              # NEW: candidate files + link text
│   │   └── linkSuggest.ts                 # NEW: popover with arrow-pick Enter rule
│   ├── editor/
│   │   ├── generatedRelationTargets.ts    # NEW (generated): fc → field → kinds
│   │   ├── chipEditor.ts                  # NEW: shared chip row (extracted)
│   │   ├── fieldModel.ts                  # MODIFY: FieldDef.targets
│   │   └── fieldControls.ts               # MODIFY: chipControl → chipEditor; LinkEditingSeams
│   ├── inspector/
│   │   ├── inspectorFieldsFromModel.ts    # MODIFY: InspectorField.chips
│   │   ├── editableFields.ts              # MODIFY: isChipEditable
│   │   └── InspectorController.ts         # MODIFY: chip draft branch; read-only uses wikilinkText
│   ├── panel/assetResolver.ts             # MODIFY: import link helpers from links/wikilinkText
│   ├── settings/suggesters.ts             # MODIFY: arrow-pick rule shared with linkSuggest
│   ├── anvil/AnvilView.ts                 # MODIFY: pass targets map + LinkEditingSeams
│   └── views/SidebarView.ts               # MODIFY: pass targets map + LinkEditingSeams
├── styles.css                             # MODIFY: chip touch + unresolved + inspector chip row
├── test/StoryForge/00 Meta/…              # REGENERATED: fc-scene, scene template, Schema reference
└── docs/                                  # MODIFY: anvil.md, workbench.md, gap-analysis.md, views-and-integration.md
```

### Interface Specifications

#### Interface Documentation References

```yaml
- doc: docs/XDD/specs/008-codex-surface/solution.md
  sections: [ADR-31, ADR-32, Application Data Models]
  relevance: HIGH
- doc: docs/XDD/specs/009-undo-journal/solution.md
  sections: [ADR-37, ADR-39, ADR-42]
  relevance: HIGH
```

#### Data Storage Changes

No storage changes. Frontmatter shapes are unchanged:

| Field kind | Stored form | On last removal |
|---|---|---|
| single link (`File`) | `pov: "[[Mara Stoneway]]"` | `pov:` (null — key kept, empty) |
| link list (`MultiFile`) | `characters: ["[[Jonas Kell]]"]` | `characters: []` |
| free list (`Multi`) | `aliases: ["Mara"]` | `aliases: []` |

`plotlines` keeps its stored form (already `["[[The Salt Road]]"]`); only its FileClass type changes from
`Multi` to `MultiFile` with `dvQueryString: dv.pages("#planning/plotline")` (generated).

#### Internal API Changes

```typescript
// src/editor/generatedRelationTargets.ts (GENERATED)
export const GENERATED_RELATION_TARGETS: RelationTargetsByFileClass = {
	"fc-scene": { book: ["book"], pov: ["character"], location: ["location"], characters: ["character"],
	              prev: ["scene"], next: ["scene"], plotlines: ["plotline"] },
	"fc-lore": { related: ["character", "location", "object", "lore"] },
	// … one entry per FileClass with relation fields
};

// src/editor/fieldModel.ts
export type RelationTargetsByFileClass = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
export interface FieldDef { /* existing */ targets?: readonly string[] }   // kinds; absent = any note
export function buildFieldModel(chain, frontmatter, uiHints = {}, relationTargets: RelationTargetsByFileClass = {}): FieldModel;

// src/links/wikilinkText.ts
export function isWikilink(raw: string): boolean;               // /^!?\[\[.+\]\]$/ after trim
export function wikilinkTarget(raw: string): string | null;     // "[[A|b]]" -> "A"; "[[A#h]]" -> "A" (moved)
export function stripLinkSuffix(path: string): string;          // moved unchanged
export function wikilinkLabel(raw: string): string;             // "[[A|b]]" -> "b"; "[[A]]" -> "A"; else raw
export function toWikilink(typed: string): string;              // moved from fieldControls

// src/links/linkCandidates.ts
export interface LinkCandidateSource {
	/** Files matching `query`, of `targets` kinds (any kind when undefined), in folder scope, minus `held`. */
	candidates(query: string, targets: readonly string[] | undefined, held: readonly string[], sourcePath: string): TFile[];
	/** `[[shortest unambiguous link text]]` for `file` as seen from `sourcePath`. */
	linkTo(file: TFile, sourcePath: string): string;
	/** Whether `raw` resolves to an existing note from `sourcePath`. */
	resolves(raw: string, sourcePath: string): boolean;
}
export function createLinkCandidateSource(app: App, scoping: Pick<ScopingService, "classify">,
	folderScope: () => FolderScope, limit?: number): LinkCandidateSource;

// src/links/linkSuggest.ts
export function attachLinkSuggest(app: App, input: HTMLInputElement, opts: {
	source: LinkCandidateSource; targets?: readonly string[]; held: () => readonly string[];
	sourcePath: string; onPick: (link: string) => void;
}): void;

// src/editor/chipEditor.ts
export interface LinkEditingSeams {
	/** Attach completion to the entry box; omitted → plain box (tests, hosts without a vault). */
	readonly attachSuggest?: (input: HTMLInputElement, ctx: { targets?: readonly string[];
		held: () => readonly string[]; onPick: (link: string) => void }) => void;
	/** Whether a stored link resolves; omitted → every link chip drawn as resolved (today's behaviour). */
	readonly resolves?: (raw: string) => boolean;
}
export interface ChipEditorOptions extends LinkEditingSeams {
	readonly label: string;            // aria-label of the group (field name)
	readonly link: boolean;            // wikilink chips vs free chips
	readonly max?: number;             // 1 for a single link
	readonly targets?: readonly string[];
	readonly onChange: (values: readonly string[]) => void;   // the full list after every add/remove
}
export function renderChipEditor(host: HTMLElement, initial: readonly string[], opts: ChipEditorOptions): {
	values(): readonly string[];
};

// src/editor/fieldControls.ts
export interface FieldControlDeps extends MediaSeams, LinkEditingSeams { readonly onEdit?: (edit: FieldEdit) => void }

// src/inspector/inspectorFieldsFromModel.ts
export interface ChipSpec { readonly link: boolean; readonly max?: 1; readonly targets?: readonly string[] }
export type InspectorField = FieldSpec & { readonly chips?: ChipSpec };
export function inspectorFieldsFromModel(model: FieldModel): InspectorField[];

// src/inspector/editableFields.ts
export function isChipEditable(field: InspectorField): boolean;   // field.chips !== undefined

// src/inspector/InspectorController.ts
render(host, ctx, fields: InspectorField[], headings, seams?: LinkEditingSeams): void;
```

#### Application Data Models

```pseudocode
ENTITY: FieldDef (MODIFIED)
  FIELDS: name, type, values?, width, ui?, readOnly?
  + targets?: readonly EntityKind-name[]   // from generated targets; absent = any note
  BEHAVIORS: set only on chain sections (tier 1), never on tiers 2/3

ENTITY: InspectorField (NEW, Workbench view of FieldDef)
  = FieldSpec & { chips?: ChipSpec }
  chips present  ⇔ FieldDef type ∈ {File, MultiFile, Multi} and not readOnly
  ChipSpec.link  = type ≠ Multi
  ChipSpec.max   = 1 when type = File
  ChipSpec.targets = FieldDef.targets

ENTITY: FieldState (Inspector, MODIFIED semantics only)
  draftValue for a chip field: string[] (list) or string | null (single)
  status: clean ⇔ deepEqual(committedValue normalised, draftValue)
```

#### Integration Points

```yaml
- from: chipEditor
  to: host (Anvil FieldCommitter | InspectorController draft)
  protocol: callback onChange(values)
  data_flow: "full list after each add/remove"
- from: chipEditor
  to: linkSuggest via LinkEditingSeams.attachSuggest
  protocol: seam injected by host
  data_flow: "query → candidates → picked [[link]]"
- from: linkCandidates
  to: Obsidian vault + metadataCache, ScopingService, folderScope
  protocol: in-process API
  data_flow: "files, kinds, scope, link text, resolution"
```

### Implementation Examples

#### Example: Candidate selection (traced)

**Why this example**: combines kind filter, scope, held exclusion, matching and ranking.

```typescript
candidates(query, targets, held, sourcePath) {
	const heldTargets = new Set(held.map((raw) => this.resolvePath(raw, sourcePath)).filter(Boolean));
	const match = prepareFuzzySearch(query.trim());
	return app.vault.getMarkdownFiles()
		.filter((f) => inFolderScope(f.path, folderScope()))
		.filter((f) => targets === undefined || targets.includes(scoping.classify(f)))
		.filter((f) => !heldTargets.has(f.path))
		.map((f) => ({ f, m: query.trim() === "" ? { score: 0 } : match(f.basename) }))
		.filter((x) => x.m !== null)
		.sort((a, b) => b.m.score - a.m.score || a.f.basename.localeCompare(b.f.basename))
		.slice(0, limit)          // default 50
		.map((x) => x.f);
}
```

**Traced walkthrough** — field `pov` on `10 Manuscript/Scene 5.md`; `targets = ["character"]`; included
folders `["20 Canon", "10 Manuscript"]`, excluded `["00 Meta"]`; `held = []`; query `"ma"`.

| File | in scope | kind | held | match "ma" | result |
|---|---|---|---|---|---|
| `20 Canon/Characters/Mara Stoneway.md` | yes | character | no | yes | offered |
| `20 Canon/Locations/Moonharbor Market.md` | yes | location | — | — | dropped (kind) |
| `00 Meta/Templates/Character.md` | no | — | — | — | dropped (scope) |
| `20 Canon/Characters/Tomas Ferro.md` | yes | character | no | yes (fuzzy t-o-m-**a**…) | offered, lower score |
| `20 Canon/Characters/Jonas Kell.md` | yes | character | no | no | dropped (match) |

Picking *Mara Stoneway* → `linkTo` → `fileToLinktext(file, sourcePath, true)` = `"Mara Stoneway"` →
`"[[Mara Stoneway]]"`. With a second `Mara Stoneway.md` elsewhere, `fileToLinktext` returns the shortest
unambiguous path, e.g. `"Characters/Mara Stoneway"`.

#### Example: Enter rule (shared with TagSuggest, spec 011 E1c)

```typescript
// Enter on a merely highlighted first item belongs to the box, not the popover.
selectSuggestion(file, evt) {
	if (evt && "key" in evt && !this.picked) { this.close(); this.commitTyped(); return; } // F3 free text
	this.picked = false;
	this.onPick(this.source.linkTo(file, this.sourcePath));                                    // F2 pick
}
```
A mouse/tap selection (`evt` without `key`) always picks.

#### Example: Untouched values survive (F4)

`chipEditor` holds the raw stored strings and only `splice`s (remove) or `push`es (add); it never
re-serialises an existing item. Traced: stored `["[[Mara Stoneway|Mara]]", "[[Jonas Kell]]"]`; × on Jonas →
`onChange(["[[Mara Stoneway|Mara]]"])` → written verbatim. Chip label for item 1 is `wikilinkLabel` = `Mara`;
its link target is `wikilinkTarget` = `Mara Stoneway`.

#### Test Examples as Interface Documentation

```typescript
it("offers only characters in scope for pov, excluding held ones", () => {
	const source = createLinkCandidateSource(app, scoping, () => scope);
	expect(source.candidates("", ["character"], ["[[Mara Stoneway]]"], "10 Manuscript/Scene 5.md")
		.map((f) => f.basename)).toEqual(["Jonas Kell", "Tomas Ferro"]);
});

it("Workbench: add + remove then Save writes once, one undo step", async () => {
	// edit mode on Scene 5; remove Jonas, add Tomas; Save
	expect(processFrontMatter).toHaveBeenCalledTimes(1);
	expect(store["Scene 5.md"].characters).toEqual(["[[Mara Stoneway]]", "[[Tomas Ferro]]"]);
	expect(journal.steps()).toHaveLength(1);
});
```

## Runtime View

### Primary Flow

#### Primary Flow: Workbench — add a character and save

1. Writer turns edit mode on; `SidebarView` builds the FieldModel with `GENERATED_RELATION_TARGETS` and
   renders the Inspector with `LinkEditingSeams`.
2. `InspectorController._buildRow` sees `isChipEditable(field)` → `renderChipEditor(row, asList(draft), …)`.
3. Writer selects *+ link*; the entry box gets `attachSuggest` → `attachLinkSuggest`.
4. Writer types "jo", arrows to *Jonas Kell*, Enter → `onPick("[[Jonas Kell]]")` → chip added →
   `onChange(values)`.
5. Inspector sets `draftValue` (list, or `values[0] ?? null` for a single), status `dirty`, shows Save.
6. Writer selects Save → `_commitField` → `commit(app, file, "characters", draft, spec)` → one
   `processFrontMatter` → journal records one step → status `saved`.

```mermaid
sequenceDiagram
    actor W as Writer
    participant CE as chipEditor
    participant LS as linkSuggest
    participant IC as InspectorController
    participant FW as frontmatterWriter
    participant J as Undo journal
    W->>CE: + link, type "jo"
    CE->>LS: query
    LS-->>W: Jonas Kell (characters in scope)
    W->>LS: ArrowDown + Enter
    LS->>CE: onPick("[[Jonas Kell]]")
    CE->>IC: onChange([...])
    IC-->>W: field dirty, Save shown
    W->>IC: Save
    IC->>FW: commit(file, "characters", list)
    FW->>J: record(one step)
    FW-->>IC: ok
    IC-->>W: saved
```

**Anvil variant:** steps 1–4 identical except the host is `fieldControls.chipControl`; `onChange` → `report`
→ `FieldCommitter` commits immediately (existing behaviour, one step per add/remove).

### Error Handling

| Error | Workbench | Anvil |
|---|---|---|
| Write fails (`reason: "write"`) | status `error`, draft kept, Retry (existing) | previous chips restored, inline alert + Notice (existing) |
| Validation fails | cannot occur for string lists (writer accepts string/array) — kept generic | same |
| Outside change while dirty | ADR-42: dirty row protected, not overwritten | render corrects (008 l.71) |
| Undo while dirty | refused, "save your edit first" (probe `draft`) | n/a (no draft) |
| Leave note / edit mode off while dirty | draft discarded (014) | n/a |
| No metadata cache yet for a file | `classify` → `unknown` → not offered for kinded fields | same |
| Empty/space entry | ignored | ignored |

### Complex Logic (if applicable)

```
ALGORITHM: Inspector chip draft
INPUT: field (InspectorField with chips), committedValue (unknown from frontmatter)
1. initial = asList(committedValue)        // string → [string]; null/""/undefined → []; list of strings → list
2. render chipEditor(initial, max = chips.max)
3. on onChange(values):
     draft = chips.max === 1 ? (values[0] ?? null) : [...values]
     status = deepEqual(normalise(committedValue), draft) ? clean : dirty
       where normalise maps "" and undefined to null for single, and a scalar string to [s] for a list
4. on Save: commit(draft); a single field with no chip writes null (key kept)
```

Traced: `owner: ""` → initial `[]` → add Mara → draft `"[[Mara Stoneway]]"` → dirty → Save writes the
scalar. Remove it again before saving → draft `null`, committed `""` normalised to `null` → clean, Save
hidden.

## Deployment View

### Single Application Deployment
- Ships in `main.js` / `styles.css` like every release; no new settings, no migration.
- `plotlines` change reaches shipped vault artifacts through `schema:gen` (spec 010 bundling); existing
  vaults get the new FileClass type on the next *Set up story files* refresh — notes themselves are
  unchanged.

### Multi-Component Coordination (if applicable)
Not applicable.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
# Existing patterns used
- pattern: Host-provided seams for vault access (MediaSeams in fieldControls)
  relevance: HIGH
  why: "LinkEditingSeams follows it; src/editor stays testable without a vault"
- pattern: Generated-from-schema constants keyed by FileClass (GENERATED_UI_HINTS, ADR-32)
  relevance: HIGH
  why: "GENERATED_RELATION_TARGETS uses the same shape and gate"
- pattern: Arrow-pick Enter rule (TagSuggest, spec 011 E1c)
  relevance: HIGH
  why: "Enter on typed text must add the text, not the highlighted suggestion"

# New patterns
- pattern: chipEditor reports the full list; hosts decide when to write
  relevance: HIGH
  why: "One chip implementation, two save models"
```

### User Interface & UX (if applicable)

**Information Architecture:** no new views. Workbench: Codex tab → edit mode → field rows; Anvil: editor
pane field cells.

**Design System:** existing `.sf-ed-chip*` vocabulary (008 S102) for both surfaces; unresolved chips use
the muted M3 treatment (`unresolvedEl` look); suggestions use Obsidian's native suggestion popover.

**Interaction Design:**
- Workbench: chip change → field shows the existing dirty marker + Save; Save → saved; failure → error +
  Retry.
- Anvil: unchanged immediate write.
- Keyboard: Tab to *+ link*, Enter opens box, type, ↑/↓ picks, Enter adds (picked → suggestion, else typed
  text), Escape closes the popover first, then the box; × is a focusable button (Enter/Space).
- Accessibility: chip row `role="group"` with field name; × `aria-label="Remove <label>"`; unresolved chip
  announces "unresolved".

#### UI Visualization Guide

The states are drawn in `mockups.html` (sign-off gate). Planned state inventory (prefix **K**):

| ID | State | PRD |
|---|---|---|
| K1 | Workbench edit mode — scene with single + list relations, free list, read-only `type` | F1 |
| K2 | Workbench — suggestions open for `pov` (characters only) | F2 |
| K3 | Workbench — field dirty after add/remove, Save shown; other fields clean | F1 |
| K4 | Workbench — save failed, draft kept, Retry | F1 |
| K5 | Unresolved chip (free text) on both surfaces | F3 |
| K6 | Alias link `[[Mara Stoneway|Mara]]` shown as "Mara" | F4 |
| K7 | Anvil — suggestions in the editor pane (immediate write) | F2 |
| K8 | Phone — chips with tap targets, popover above keyboard | F6 |
| K9 | Lore `related` — suggestions across four kinds with kind hint | F2 |

### System-Wide Patterns

- **Security:** no new input surfaces beyond text; DOM built with `createElement`/`textContent` (no
  `innerHTML`).
- **Error handling:** per-surface rules unchanged (table above).
- **Performance:** candidates computed per keystroke over `getMarkdownFiles()` filtered by scope and kind;
  capped at 50 results. Kind lookups use the metadata cache (no file reads).
- **Logging:** none added.

### Multi-Component Patterns (if applicable)
Not applicable.

## Architecture Decisions

- [x] **ADR-1 Relation targets are generated into `src/` from `schema/*.json`.**
  - Choice: `scripts/schema-relation-targets.mjs` collects, per FileClass, each field's target kinds: the
    `relation` key, or — when a field has a `query` instead — the kinds named by its `{{sf:tag.<kind>}}`
    tokens (`lore.related` → character, location, object, lore). Emitted as `GENERATED_RELATION_TARGETS`,
    keyed `fc-<type>` → field, drift-checked by `schema:check`.
  - Rationale: README decision 2026-12-15; same mechanism as UI hints (ADR-32); no runtime parsing of
    metadata-menu's format; no schema change needed for `related`.
  - Trade-offs: a writer's own FileClass fields get no targets (all-notes fallback). A `query` without
    `sf:tag` tokens yields no targets (fallback) — acceptable, none exist today.
  - User confirmed: 2026-12-15

- [x] **ADR-2 One shared `chipEditor` that reports the full list; hosts own saving.**
  - Choice: extract `chipControl`/`chipEl`/`addEl`/`entryEl` from `fieldControls.ts` into
    `src/editor/chipEditor.ts` with `onChange(values)`. Anvil maps it to `report` (immediate commit);
    Inspector maps it to its draft.
  - Rationale: one chip behaviour (labels, max, ×, unresolved, suggestions) on both surfaces; the PRD keeps
    different save models on purpose.
  - Trade-offs: `fieldControls` tests for chips move/duplicate onto `chipEditor`; marker attributes stay
    as they are so live flows keep working.
  - User confirmed: 2026-12-15

- [x] **ADR-3 Candidates via a vault-facing `LinkCandidateSource`, injected as a seam.**
  - Choice: `src/links/linkCandidates.ts` filters `getMarkdownFiles()` by `inFolderScope(globalFolderScope)`,
    `ScopingService.classify` ∈ targets, not already held; matches with Obsidian's `prepareFuzzySearch` on
    the basename; caps at 50.
  - Rationale: the same kind and scope rules as every other surface (CON-3, PRD Rule 5); no new index;
    settings changes apply on the next keystroke.
  - Trade-offs: matching on basename only (not `aliases`); acceptable for v1, Could item if asked.
  - User confirmed: 2026-12-15

- [x] **ADR-4 Suggestions use `AbstractInputSuggest` with the arrow-pick Enter rule.**
  - Choice: `LinkSuggest extends AbstractInputSuggest<TFile>`; Enter takes a suggestion only after the
    writer moved with ↑/↓ since the last typed character; otherwise Enter adds the typed text. Tap/click
    always picks. The rule is factored out of `TagSuggest` so both share one implementation.
  - Rationale: spec 011 E1c precedent (live-tested); keeps free text (README decision); native popover is
    mobile-aware (CON-5).
  - Trade-offs: a writer who types "mar" and presses Enter gets `[[mar]]` (unresolved) rather than the top
    suggestion; mitigated by the unresolved styling and one-step undo.
  - User confirmed: 2026-12-15

- [x] **ADR-5 Picked links use `fileToLinktext(file, sourcePath, true)`.**
  - Choice: store `[[<shortest unambiguous link text>]]`, no `.md`, no alias.
  - Rationale: matches the seed vault (`[[Mara Stoneway]]`) and Obsidian's own link writing; survives
    renames through Obsidian's link updater.
  - Trade-offs: differs from the media picker, which stores full paths for Meta Bind (008); relations are
    not read by Meta Bind.
  - User confirmed: 2026-12-15

- [x] **ADR-6 One link-text module: `src/links/wikilinkText.ts`.**
  - Choice: move `wikilinkTarget`/`stripLinkSuffix` out of `assetResolver.ts`, add `wikilinkLabel` and
    `toWikilink`; `fieldControls`, `chipEditor`, `InspectorController`, `assetResolver` import from it.
    Resolution goes through `getFirstLinkpathDest(wikilinkTarget(raw), sourcePath)`.
  - Rationale: fixes F4 (alias/heading) in one place; three local regexes today disagree.
  - Trade-offs: touches `assetResolver` imports (media) — covered by its existing tests.
  - User confirmed: 2026-12-15

- [x] **ADR-7 Workbench chips are a draft per field, saved with the field's existing Save.**
  - Choice: `InspectorField.chips` marks chip-editable fields; `_buildRow` routes them to `chipEditor`;
    `onChange` sets `draftValue` + status via the existing `draftMatches`/`deepEqual`; Save/Retry/probe/
    refresh unchanged. A single link drafts `values[0] ?? null`.
  - Rationale: README decision 2026-12-15; reuses the state machine, undo probe and outside-change rule.
  - Trade-offs: the writer must press Save after chip changes in the sidebar (intended).
  - User confirmed: 2026-12-15

- [x] **ADR-8 `scene.plotlines` gets `"relation": "plotline"`.**
  - Choice: schema change via `docs/schema-change-runbook.md`; regenerate FileClasses, templates,
    Schema reference and generated src files; no note migration.
  - Rationale: README decision 2026-12-15; values are already `[[plotline]]` links.
  - Trade-offs: an existing vault keeps its old `fc-scene.md` (`plotlines: Multi`) until *Set up story
    files* refreshes it. Rule added so that vault works anyway: **a field with `targets` is a link field**
    (link chips, `toWikilink` on add) even when its FileClass still says `Multi` — the generated target is
    the stronger declaration. See Known Technical Issues.
  - User confirmed: 2026-12-15

## Quality Requirements

- **Correctness:** every PRD acceptance criterion has a unit or integration test; each new test is
  mutation-checked (the behaviour it guards removed → test fails) and the result reported.
- **Write discipline:** zero `processFrontMatter` calls from chip changes in the Workbench before Save;
  exactly one per Save; exactly one per Anvil add/remove.
- **Round trip:** untouched list items are byte-identical in the value passed to `commit`.
- **Responsiveness:** suggestion list for a 1,000-note vault computed in under 50 ms per keystroke on
  desktop (unit benchmark not gated — perf tests are noise here; verified once manually).
- **Mobile:** live run with `emulateMobile(true)` covers K8 journey; × and *+ link* targets at least 32 px
  on `.is-phone`.
- **Gates:** `npm run typecheck`, `typecheck:test`, `lint`, `test`, `schema:check` green.

## Acceptance Criteria

**F1 Workbench editing**
- [ ] WHEN edit mode shows a field with `chips`, THE SYSTEM SHALL render one chip per stored value with ×,
      and an add control unless `max` is reached
- [ ] WHEN a `Multi` field is shown in edit mode, THE SYSTEM SHALL render free (non-link) chips
- [ ] WHEN chips change and Save is not selected, THE SYSTEM SHALL NOT call `commit`, and SHALL mark the
      field dirty with Save
- [ ] WHEN Save is selected on a dirty chip field, THE SYSTEM SHALL call `commit` once with the full list
      (or scalar/null for a single link) and record one undo step
- [ ] WHEN the note changes or edit mode turns off with a dirty chip field, THE SYSTEM SHALL discard the
      draft without writing
- [ ] WHILE a chip field is dirty, THE SYSTEM SHALL refuse undo with the existing draft message
- [ ] IF the write fails, THEN THE SYSTEM SHALL keep the draft chips and offer Retry
- [ ] WHERE a field is `readOnly` (non-string list, map, `type`), THE SYSTEM SHALL keep it read-only

**F2 Suggestions**
- [ ] WHEN the writer types in the add box of a field with `targets`, THE SYSTEM SHALL list only in-scope
      notes whose `classify` kind is in `targets`, excluding notes already held
- [ ] WHEN a field has no `targets`, THE SYSTEM SHALL list all in-scope notes
- [ ] WHEN a suggestion is picked, THE SYSTEM SHALL add `[[fileToLinktext(file, source, true)]]`
- [ ] WHEN ↑/↓ moved the selection and Enter is pressed, THE SYSTEM SHALL add the selected suggestion;
      Escape SHALL close the list without adding
- [ ] WHEN the Anvil editor pane adds via a suggestion, THE SYSTEM SHALL commit immediately as one step
- [ ] WHEN entity tags or folder scope settings change, THE SYSTEM SHALL use the new values on the next
      query

**F3 Free text**
- [ ] WHEN Enter is pressed with no arrow-picked suggestion and non-blank text, THE SYSTEM SHALL add
      `toWikilink(text)` (link fields) or the text (free lists)
- [ ] WHEN a chip's link does not resolve, THE SYSTEM SHALL draw it with the unresolved style and no link
      marker, on both surfaces
- [ ] WHEN blank text is entered, THE SYSTEM SHALL add nothing

**F4 Alias/heading**
- [ ] WHEN a stored value is `[[T|D]]`, THE SYSTEM SHALL label the chip `D` and link it to `T`
- [ ] WHEN a stored value is `[[T#H]]`, THE SYSTEM SHALL resolve it to `T`
- [ ] WHEN another chip of the list changes, THE SYSTEM SHALL pass untouched items to `commit` unchanged

**F5 plotlines**
- [ ] WHEN `schema:gen` runs, THE SYSTEM SHALL emit `plotlines` as `MultiFile` with a plotline query in
      `fc-scene`, and `plotlines: ["plotline"]` in `GENERATED_RELATION_TARGETS`
- [ ] WHEN a scene with existing `plotlines` values is opened, THE SYSTEM SHALL show them as link chips with
      no note change

**F6 Touch**
- [ ] WHERE `body.is-phone` or `(hover: none)`, THE SYSTEM SHALL show × and add controls without hover,
      at least 32 px tall, not overlapping

**F7 Docs**
- [ ] WHEN the change ships, `docs/anvil.md`, `docs/workbench.md` SHALL describe relation editing, and
      `docs/gap-analysis.md` / `docs/views-and-integration.md` SHALL no longer call G14 open or delegate
      editing to add-ons

## Risks and Technical Debt

### Known Technical Issues
- An existing vault whose `fc-scene.md` predates ADR-8 still declares `plotlines` as `Multi`. Without a
  rule it would get free chips and store typed entries unbracketed. Rule (ADR-8): a field with `targets`
  is a link field regardless of `Multi`; `buildFieldModel` sets `type: "MultiFile"` for it. A user
  FileClass that *redeclares* a generated field name is keyed by its own FileClass name and gets no
  targets — untouched.
- Link history in the undo journal goes stale on rename (documented in `docs/undo.md`).

### Technical Debt
- `InspectorController` grows a third render branch; it is already ~800 lines. Not refactored here.
- Three link regexes are consolidated (ADR-6); `fieldModel.ts` `WIKILINK` stays (classification only).

### Implementation Gotchas
- Obsidian's keymap may consume Enter before the input sees it — commit typed text through the suggest's
  `selectSuggestion` path, as `TagSuggest` does.
- `AbstractInputSuggest` highlights the first item by default; the arrow-pick flag must reset on `input`.
- A × removes the focused element; focus must move deliberately (existing `cell.focus()` rule).
- `undoKeyPolicy`: the chip entry box has no `data-sf-inspector-input`, so Mod+Z inside it is text undo —
  intended.
- `getFirstLinkpathDest` needs the target without `|alias`/`#heading` (`wikilinkTarget`).
- vitest does not type-check; run `typecheck:test`.
- The mock's `fileToLinktext` returns the basename; add a case for the ambiguous-name path.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Relation field | A Property holding one or more `[[wikilinks]]` to other entity notes | `pov`, `characters`, … |
| Target kind | The entity kind(s) a relation field should point to | From `schema/*.json` |
| Free list | A list Property of plain strings (`aliases`) | `Multi` |
| Unresolved link | A `[[wikilink]]` whose target note does not exist | F3 |
| Anvil / Workbench | Main-window surface / sidebar surface | gap-analysis §1.3 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| FileClass | metadata-menu-format note declaring a kind's fields; read via metadataCache | ADR-0002 |
| FieldModel / FieldDef | Pure, ordered field layout built from the FileClass chain | `fieldModel.ts` |
| Draft | Workbench per-field unsaved value | `InspectorController` |
| Seam | Host-provided function that gives a vault-free module vault access | `MediaSeams`, `LinkEditingSeams` |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `AbstractInputSuggest` | Obsidian popover of suggestions under an input | `linkSuggest.ts` |
| `fileToLinktext` | Shortest unambiguous link text for a file | ADR-5 |
| `processFrontMatter` | Obsidian's atomic frontmatter edit | `frontmatterWriter` |

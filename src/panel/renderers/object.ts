/**
 * renderObject — Context-tab body renderer for object notes.
 *
 * Renders mockup state S37 using the shared T3.1 component library.
 * Pure DOM, XSS-safe: no innerHTML, only createEl/text content.
 *
 * Sections (in order):
 *   1. Image tile  (optional: only when frontmatter.image is set)
 *   2. Facts       (kind/aliases/first_appearance; absent fields skipped)
 *   3. Owner       (single entity where field==="owner"; unresolved → unresolvedEl;
 *                   absent → "Unowned.")
 *   4. Appears in  (backlinks where kind==="scene"; incl. fuzzy:true — ADR-8)
 *
 * @ref mockups.html S37
 * @ref SDD/ADR-8 (fuzzy backlinks included for object "appears in")
 */

import {
	section,
	linkRow,
	emptyLine,
	kindTileEl,
	profileRow,
	stringifyFieldValue,
	unresolvedEl,
} from "panel/components";
import { kindFields } from "panel/kindFields";
import { drawKindSections, renderFactsSection, tileFieldOf, tileImage } from "panel/renderers/shared";
import type { NoteContext, ResolvedEntity } from "scoping/NoteContext";
import type { PanelDeps } from "panel/renderPanel";
import { claimLinks } from "panel/collectionSections";

/**
 * Render the object context panel into `el`.
 *
 * @param ctx  The resolved note context for an object note.
 * @param el   The container element (already augmented with createEl).
 * @param deps Injected navigation + collapse dependencies.
 */
export function renderObject(
	ctx: NoteContext,
	el: HTMLElement,
	deps: PanelDeps,
): void {
	const { frontmatter, entities } = ctx;

	const tileField = tileFieldOf("object", deps);
	renderProfile(el, frontmatter, deps, tileField);
	renderFacts(el, frontmatter, tileField);
	// T7.1d3: an owner a Workbench-on built-in claims is drawn in its section, not here.
	const owner = entities.filter((e) => e.field === "owner").map((entity) => ({ entity, key: "owner" }));
	const stays = claimLinks(el, owner, deps.collections);
	renderOwner(el, entities.filter(stays), deps.collections !== undefined);
	drawKindSections(el, ctx, deps, drawObjectAppearsIn);
}

/** The native Appears in section (spec 016 built-in `object.appears-in`). */
export function drawObjectAppearsIn(el: HTMLElement, ctx: NoteContext, _deps: PanelDeps): void {
	renderAppearsIn(el, ctx.backlinks);
}

// ---------------------------------------------------------------------------
// Section renderers (each under 20 lines, single responsibility)
// ---------------------------------------------------------------------------

/**
 * Render the profile block (mockup S37): a kind tile (image or 🔮 placeholder
 * per D5) beside pinfo lead lines. Lead = object `kind`; second line = joined
 * aliases (when present).
 */
function renderProfile(el: HTMLElement, frontmatter: Record<string, unknown>, deps: PanelDeps, tileField: string | null): void {
	const tile = kindTileEl("object", tileImage(tileField, frontmatter, deps));

	const lines: string[] = [];
	const kind = stringifyFieldValue(frontmatter["kind"]);
	if (kind) lines.push(kind);
	const aliases = stringifyFieldValue(frontmatter["aliases"]);
	if (aliases) lines.push(aliases);

	profileRow(el, tile, lines);
}

function renderFacts(el: HTMLElement, frontmatter: Record<string, unknown>, tileField: string | null): void {
	renderFactsSection(el, kindFields("object").facts.filter((f) => f !== tileField), frontmatter);
}

function renderOwner(el: HTMLElement, entities: ResolvedEntity[], omitWhenEmpty: boolean): void {
	const ownerEntities = entities.filter((e) => e.field === "owner");
	if (omitWhenEmpty && ownerEntities.length === 0) return;
	const { bodyEl } = section(el, "Owner");

	if (ownerEntities.length === 0) {
		emptyLine(bodyEl, "Unowned.");
		return;
	}

	// Owner is a single entity (per schema); render the first one
	const owner = ownerEntities[0]!;
	if (owner.unresolved) {
		bodyEl.appendChild(unresolvedEl(owner.file.basename));
		return;
	}

	linkRow(bodyEl, owner.file.basename, { path: owner.file.path });
}

function renderAppearsIn(el: HTMLElement, backlinks: ResolvedEntity[]): void {
	// ADR-8: include fuzzy:true entries — objects appear in scenes via body links
	const scenes = backlinks.filter((b) => b.kind === "scene");
	const { bodyEl } = section(el, "Appears in", { count: scenes.length });

	if (scenes.length === 0) {
		emptyLine(bodyEl, "No scenes yet.");
		return;
	}

	for (const bl of scenes) {
		linkRow(bodyEl, bl.file.basename, { path: bl.file.path });
	}
}

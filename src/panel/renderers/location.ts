/**
 * renderLocation — Context-tab body renderer for location notes.
 *
 * Renders mockup state S36 using the shared T3.1 component library.
 * Pure DOM, XSS-safe: no innerHTML, only createEl/text content.
 *
 * Sections (in order):
 *   1. Image tile    (optional: only when frontmatter.image is set)
 *   2. Facts         (locationType/region/aliases/first_appearance; absent fields skipped)
 *   3. Within        (breadcrumb from entities[field==="world"]; omitted at top-level)
 *   4. Inhabitants   (outgoing entities[field==="inhabitants"]; count badge)
 *   5. Scenes here   (backlinks where kind==="scene" && field==="location"; count badge)
 *   6. Locations     (optional: child-location backlinks where kind==="location" && field==="world")
 *
 * DV-2: The Within breadcrumb is a single level — we do NOT recurse the world chain.
 * ADR-7: location renderer.
 *
 * @ref mockups.html S36
 * @ref SDD/ADR-7, DV-2
 */

declare const activeDocument: Document;

import {
	section,
	linkRow,
	emptyLine,
	kindTileEl,
	profileRow,
	stringifyFieldValue,
	unresolvedEl,
	stampLinkEl,
} from "panel/components";
import { kindFields } from "panel/kindFields";
import { drawKindSections, renderFactsSection, tileFieldOf, tileImage } from "panel/renderers/shared";
import type { NoteContext, ResolvedEntity } from "scoping/NoteContext";
import type { PanelDeps } from "panel/renderPanel";
import { claimLinks, type SectionCandidate } from "panel/collectionSections";

/**
 * Render the location context panel into `el`.
 *
 * @param ctx  The resolved note context for a location note.
 * @param el   The container element (already augmented with createEl).
 * @param deps Injected navigation + collapse dependencies.
 */
export function renderLocation(
	ctx: NoteContext,
	el: HTMLElement,
	deps: PanelDeps,
): void {
	const { frontmatter, entities, backlinks } = ctx;
	const basename = ctx.activeFile.basename;

	const tileField = tileFieldOf("location", deps);
	renderProfile(el, frontmatter, deps, tileField);
	renderFacts(el, frontmatter, tileField);
	renderWithin(el, basename, entities);
	// T7.1d3: the people and places a Workbench-on built-in claims are its sections, not these.
	const stays = claimLinks(el, linkCandidates(ctx), deps.collections);
	renderInhabitants(el, entities.filter(stays), deps.collections !== undefined);
	drawKindSections(el, ctx, deps, drawLocationScenesHere);
	renderLocations(el, backlinks.filter(stays));
}

/** The native Scenes here section (spec 016 built-in `location.scenes-here`). */
export function drawLocationScenesHere(el: HTMLElement, ctx: NoteContext, _deps: PanelDeps): void {
	renderScenesHere(el, ctx.backlinks);
}

/** The links to built-in collections this panel draws: inhabitants (outgoing) and child locations (backlinks). */
function linkCandidates(ctx: NoteContext): SectionCandidate[] {
	const inhabitants = ctx.entities.filter((e) => e.field === "inhabitants");
	const children = ctx.backlinks.filter((b) => b.kind === "location" && b.field === "world");
	return [
		...inhabitants.map((entity): SectionCandidate => ({ entity, key: "inhabitants" })),
		...children.map((entity): SectionCandidate => ({ entity, key: "world" })),
	];
}

// ---------------------------------------------------------------------------
// Section renderers (each under 20 lines, single responsibility)
// ---------------------------------------------------------------------------

/**
 * Render the profile block (mockup S36): a kind tile (image or 🏛 placeholder
 * per D5) beside pinfo lead lines. Lead = "locationType · region"; second line
 * = joined aliases (when present).
 */
function renderProfile(el: HTMLElement, frontmatter: Record<string, unknown>, deps: PanelDeps, tileField: string | null): void {
	const tile = kindTileEl("location", tileImage(tileField, frontmatter, deps));

	const lines: string[] = [];
	const lead = [stringifyFieldValue(frontmatter["locationType"]), stringifyFieldValue(frontmatter["region"])]
		.filter((p) => p !== "")
		.join(" · ");
	if (lead) lines.push(lead);
	const aliases = stringifyFieldValue(frontmatter["aliases"]);
	if (aliases) lines.push(aliases);

	profileRow(el, tile, lines);
}

function renderFacts(el: HTMLElement, frontmatter: Record<string, unknown>, tileField: string | null): void {
	renderFactsSection(el, kindFields("location").facts.filter((f) => f !== tileField), frontmatter);
}

function renderWithin(
	el: HTMLElement,
	basename: string,
	entities: ResolvedEntity[],
): void {
	const worldEntities = entities.filter((e) => e.field === "world");
	if (worldEntities.length === 0) return;

	const { bodyEl } = section(el, "Within");
	const parent = worldEntities[0]!;

	if (parent.unresolved) {
		bodyEl.appendChild(unresolvedEl(parent.file.basename));
		return;
	}

	renderBreadcrumb(bodyEl, parent.file.basename, parent.file.path, basename);
}

function renderBreadcrumb(
	bodyEl: HTMLElement,
	parentName: string,
	parentPath: string,
	currentName: string,
): void {
	const crumbEl = activeDocument.createElement("div");
	crumbEl.className = "sf-breadcrumb";

	crumbEl.appendChild(stampLinkEl(parentName, parentPath));

	const sepSpan = activeDocument.createElement("span");
	sepSpan.className = "sf-breadcrumb-sep";
	sepSpan.textContent = " › ";
	crumbEl.appendChild(sepSpan);

	const curSpan = activeDocument.createElement("span");
	curSpan.className = "sf-breadcrumb-cur";
	curSpan.textContent = currentName;
	crumbEl.appendChild(curSpan);

	bodyEl.appendChild(crumbEl);
}

function renderInhabitants(el: HTMLElement, entities: ResolvedEntity[], omitWhenEmpty: boolean): void {
	const inhabitants = entities.filter((e) => e.field === "inhabitants");
	if (omitWhenEmpty && inhabitants.length === 0) return;
	const { bodyEl } = section(el, "Inhabitants", { count: inhabitants.length });

	if (inhabitants.length === 0) {
		emptyLine(bodyEl, "No inhabitants yet.");
		return;
	}

	for (const e of inhabitants) {
		linkRow(bodyEl, e.file.basename, { path: e.file.path });
	}
}

function renderScenesHere(el: HTMLElement, backlinks: ResolvedEntity[]): void {
	const scenes = backlinks.filter(
		(b) => b.kind === "scene" && b.field === "location",
	);
	const { bodyEl } = section(el, "Scenes here", { count: scenes.length });

	if (scenes.length === 0) {
		emptyLine(bodyEl, "No scenes here yet.");
		return;
	}

	for (const bl of scenes) {
		linkRow(bodyEl, bl.file.basename, { path: bl.file.path });
	}
}

function renderLocations(el: HTMLElement, backlinks: ResolvedEntity[]): void {
	const children = backlinks.filter(
		(b) => b.kind === "location" && b.field === "world",
	);
	if (children.length === 0) return;

	const { bodyEl } = section(el, "Locations", { count: children.length });
	for (const bl of children) {
		linkRow(bodyEl, bl.file.basename, { path: bl.file.path });
	}
}

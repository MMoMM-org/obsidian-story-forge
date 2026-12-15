/**
 * SectionSlots — fill a kind's Codex sections in plan order (spec 016, SDD/ADR-6).
 *
 * Synchronous: native sections draw at once; each view section gets a loading slot (header +
 * skeleton, C5a) at its plan position and fills when its query returns, if the render it belongs
 * to is still current. A stale result is dropped. User sections hidden for lack of Dataview are
 * counted into one `role="status"` hint after the kind's sections (C2, P6), which links to the
 * Library's Sections list when the runner can open it (T4.2).
 *
 * Errors stay per section: a query that rejects is drawn as that section's error (C5b).
 *
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Primary Flow, ADR-6
 */

import type { DataviewApi, DataviewLink } from "types/dataview";
import type { PanelDeps } from "panel/renderPanel";
import type { NoteContext } from "scoping/NoteContext";
import type { PlannedSection } from "./sectionPlan";
import { DATAVIEW_MISSING_ERROR, type SectionResult } from "./SectionQuery";
import { drawLoadingSection, drawViewSection } from "./drawViewSection";

/** How a view section is run: the query, and the Dataview value helpers its result is drawn with. */
export interface SectionRunner {
	query: (viewPath: string, subjectPath: string) => Promise<SectionResult>;
	/** Absent when Dataview is not available; a successful result then draws as an error. */
	dv: DataviewApi["value"] | undefined;
	/** Opens Settings › Library, where the Sections list is (C2, P6). Absent: the hint has no link. */
	openSections?: () => void;
}

/** The hint's link text (mockups C2). */
export const SECTIONS_LINK_TEXT = "Sections in the Library…";

export function dataviewHintText(hidden: number): string {
	return hidden === 1 ? "1 section needs Dataview." : `${hidden} sections need Dataview.`;
}

/** Never drawn with: a result reaching a slot without Dataview is turned into an error first. */
const NO_DATAVIEW: DataviewApi["value"] = {
	isLink: (_val: unknown): _val is DataviewLink => false,
	toString: (field: unknown): string => String(field),
};

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** Replace the loading slot with the drawn result (nothing, for an empty `hide` section). */
function fillSlot(slot: HTMLElement, s: PlannedSection, r: SectionResult, runner: SectionRunner): void {
	const holder = slot.ownerDocument.createElement("div");
	const result: SectionResult = r.ok && runner.dv === undefined ? { ok: false, error: DATAVIEW_MISSING_ERROR } : r;
	drawViewSection(holder, s, result, runner.dv ?? NO_DATAVIEW);
	slot.replaceWith(...Array.from(holder.childNodes));
}

function startViewSlot(
	el: HTMLElement,
	ctx: NoteContext,
	s: PlannedSection,
	path: string,
	isCurrent: () => boolean,
	runner: SectionRunner,
): void {
	const slot = drawLoadingSection(el, s);
	runner
		.query(path, ctx.activeFile.path)
		.catch((err: unknown): SectionResult => ({ ok: false, error: errorMessage(err) }))
		.then((r) => {
			if (!isCurrent()) return;
			fillSlot(slot, s, r, runner);
		})
		.catch((err: unknown) => {
			console.debug("[StoryForge] section draw failed:", errorMessage(err));
		});
}

export function fillKindSections(
	el: HTMLElement,
	ctx: NoteContext,
	deps: PanelDeps,
	plan: PlannedSection[],
	isCurrent: () => boolean,
	runner: SectionRunner,
): void {
	let hidden = 0;
	for (const s of plan) {
		if (s.source.type === "native") {
			s.builtIn?.drawNative(el, ctx, deps);
		} else if (s.source.type === "view") {
			startViewSlot(el, ctx, s, s.source.path, isCurrent, runner);
		} else {
			hidden++;
		}
	}
	if (hidden > 0) drawDataviewHint(el, hidden, runner.openSections);
}

function drawDataviewHint(el: HTMLElement, hidden: number, openSections: (() => void) | undefined): void {
	const hint = el.createDiv({ cls: "sf-dv-hint", text: dataviewHintText(hidden), attr: { role: "status" } });
	if (!openSections) return;
	hint.appendText(" ");
	const link = hint.createEl("button", { cls: "sf-dv-hint-link", text: SECTIONS_LINK_TEXT, attr: { type: "button" } });
	link.addEventListener("click", () => openSections());
}

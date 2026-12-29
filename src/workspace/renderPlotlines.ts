/**
 * renderPlotlines — read-only list render of plotline groups (mockup S69).
 *
 * One collapsible `section` per plotline (colored dot + count), scene rows carrying the
 * drill `data-sf-link`. "Unassigned" comes last, "unresolved" groups are flagged — order
 * is produced by `plotlineModel`. The header carries `data-sf-group-key` so the host can
 * route collapse (the layout record from spec 021 T5.2 on). Subway mode is reserved for M6 (ADR-13).
 *
 * Spec 021: `groups` arrive filtered and ordered by `groupLayout` (ADR-1); with `deps.layout`
 * the note "2 scenes only in hidden groups · Groups…" sits above them and a stale layout that
 * hides every group draws "No groups shown." with Show all in place of the list. Without it the
 * output is unchanged (CON-6). Collapse stays `isCollapsed` (ADR-5; the source is the caller's).
 *
 * @ref docs/XDD/specs/006-declarative-views/solution.md — ADR-7, ADR-8, ADR-13
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — ADR-1, ADR-5, Error Handling; mockup P2
 */

import { section, stampLinkEl, emptyLine } from "../panel/components";
import { LAYOUT_NOTE_TEXT, PANEL_TEXT, noteText, type LayoutSummary } from "./layoutViews";
import { renderLayoutNote } from "./layoutPanel";
import { plotlineColor, type Group, type GroupKind } from "./workspaceModel";
import { NEUTRAL_DOT_COLOR, appendDot, rowColor } from "./renderShared";

export type PlotlinesMode = "list" | "subway";

/** The layout's plain data and callbacks; the renderer never reads settings (spec 021). */
export interface PlotlinesLayoutDeps {
	summary: LayoutSummary;
	/** The note's "Groups…" link. */
	openPanel(): void;
	/** The allHidden note's "Show all". */
	showAll(): void;
}

export interface PlotlinesDeps {
	isCollapsed: (groupKey: string) => boolean;
	layout?: PlotlinesLayoutDeps;
}

/** The separator between the note and its link is drawn here, not by CSS (mockup P2). */
const NOTE_SEPARATOR = " · ";

function dotColor(kind: GroupKind, label: string): string {
	if (kind === "plotline") return plotlineColor(label);
	if (kind === "unresolved") return "var(--text-muted)";
	return NEUTRAL_DOT_COLOR;
}

export function renderPlotlines(
	host: HTMLElement,
	groups: Group[],
	deps: PlotlinesDeps,
	mode: PlotlinesMode = "list",
): void {
	if (mode !== "list") {
		throw new Error(`Plotlines "${mode}" mode arrives in M6; M5 renders "list" only.`);
	}

	const layout = deps.layout;
	if (layout?.summary.allHidden === true) {
		renderLayoutNote(host, LAYOUT_NOTE_TEXT.plotlines.allHidden, PANEL_TEXT.showAll, () => layout.showAll());
		return;
	}
	if (groups.length === 0) {
		emptyLine(host, "No scenes to group.");
		return;
	}
	if (layout !== undefined) renderHiddenNote(host, layout);

	for (const group of groups) renderGroup(host, group, deps.isCollapsed(group.key));
}

/** One collapsible section: dotted header carrying `data-sf-group-key`, then the scene rows. */
function renderGroup(host: HTMLElement, group: Group, collapsed: boolean): void {
	const { sectionEl, bodyEl } = section(host, group.label, {
		collapsed,
		count: group.scenes.length,
	});

	const head = sectionEl.querySelector(".sf-sec-head");
	if (head?.instanceOf(HTMLElement)) {
		head.setAttribute("data-sf-group-key", group.key);
		if (group.kind === "unresolved") head.classList.add("sf-pl-unresolved");
		if (group.kind === "unassigned") head.classList.add("sf-pl-unassigned");
		const dot = appendDot(head, "sf-pl-dot", dotColor(group.kind, group.label));
		const label = head.querySelector(".sf-sec-label");
		if (label) head.insertBefore(dot, label);
	}

	for (const scene of group.scenes) {
		const rowEl = bodyEl.createDiv({ cls: "sf-pl-row" });
		appendDot(rowEl, "sf-pl-rowdot", rowColor(scene));
		if (scene.order !== null) rowEl.createSpan({ cls: "sf-pl-idx", text: String(scene.order) });
		rowEl.appendChild(stampLinkEl(scene.title, scene.file.path));
		if (scene.status !== "") rowEl.createSpan({ cls: "sf-trail", text: scene.status });
	}
}

/** "2 scenes only in hidden groups · Groups…"; nothing when no scene is shown nowhere (F5-3). */
function renderHiddenNote(host: HTMLElement, layout: PlotlinesLayoutDeps): void {
	const text = noteText("plotlines", layout.summary.hiddenScenes);
	const link = LAYOUT_NOTE_TEXT.plotlines.link;
	if (text === null || link === null) return;
	renderLayoutNote(host, `${text}${NOTE_SEPARATOR}`, link, () => layout.openPanel());
}

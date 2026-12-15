/**
 * drawViewSection — draw a Codex section's Dataview result with the panel's own components.
 *
 * A view section is a native section (header, count, rows that drill like native rows) plus a
 * small "view" label whose header `title` names the view note (P1). Links are drawn by us via
 * `stampLinkEl`, never via `value.toString` (which yields `[[path|display]]` markdown); every
 * other value goes through Dataview's `value.toString`.
 *
 * @ref spec 016 SDD/Implementation Examples — Drawing a TABLE result
 * @ref spec 016 mockups.html C1, C3, C4, C5
 */

import type { DataviewApi, DataviewDataArray } from "types/dataview";
import { emptyLine, linkRow, section, stampLinkEl } from "panel/components";
import type { PlannedSection } from "./sectionPlan";
import type { SectionResult } from "./SectionQuery";

type DvValue = DataviewApi["value"];

/** Empty text for a `native` empty rule on a user section (no native list to borrow from). */
export const USER_SECTION_EMPTY = "Nothing yet.";

/** Skeleton lines drawn while a view query runs (C5a). */
const SKELETON_LINES = 2;

/** Section header with the "view" label; `title` names the view note when there is one. */
function viewSection(el: HTMLElement, s: PlannedSection, count?: number): { sectionEl: HTMLElement; bodyEl: HTMLElement } {
	const handle = section(el, s.label, count === undefined ? {} : { count });
	const head = handle.sectionEl.querySelector(".sf-sec-head");
	if (head?.instanceOf(HTMLElement)) {
		// Lowercased by CSS to match the mockup; the text stays sentence case.
		head.createSpan({ cls: "sf-sec-view", text: "View" });
		if (s.source.type === "view") head.setAttribute("title", s.source.path);
	}
	return handle;
}

/** The file name without folder and `.md`, as native rows name links. */
function linkText(display: string | undefined, path: string): string {
	if (display) return display;
	const name = path.slice(path.lastIndexOf("/") + 1);
	return name.endsWith(".md") ? name.slice(0, -3) : name;
}

/**
 * A Dataview `DataArray` proxy. Dataview tells them apart by `instanceof DataArrayImpl`, which it
 * does not export, so the shape is checked: a backing `values` array and an `array()` function.
 * Its global `Array.isArray` patch is not relied on.
 */
function isDataArray(value: unknown): value is DataviewDataArray {
	if (typeof value !== "object" || value === null) return false;
	const candidate = value as Partial<DataviewDataArray>;
	return typeof candidate.array === "function" && Array.isArray(candidate.values);
}

/** Append one Dataview value: links as native link elements, arrays (and DataArrays) joined with ", ". */
function appendValue(parent: HTMLElement, value: unknown, dv: DvValue): void {
	if (dv.isLink(value)) {
		parent.appendChild(stampLinkEl(linkText(value.display, value.path), value.path));
		return;
	}
	const items = isDataArray(value) ? value.array() : value;
	if (Array.isArray(items)) {
		items.forEach((item: unknown, i) => {
			if (i > 0) parent.appendText(", ");
			appendValue(parent, item, dv);
		});
		return;
	}
	parent.appendText(value === null || value === undefined ? emptyValueText(dv) : dv.toString(value));
}

/**
 * Dataview's `renderNullAs` setting, as its own tables show it. The setting is markdown ("\-" by
 * default) and is drawn here as text, so its backslash escapes are read: "\-" shows "-".
 */
function emptyValueText(dv: DvValue): string {
	return dv.toString(null).replace(/\\(.)/g, "$1");
}

function drawTable(body: HTMLElement, headers: string[], rows: unknown[][], dv: DvValue): void {
	const table = body.createEl("table", { cls: "sf-vtable" });
	const headRow = table.createEl("thead").createEl("tr");
	for (const header of headers) headRow.createEl("th", { text: header, attr: { scope: "col" } });
	const tbody = table.createEl("tbody");
	for (const row of rows) {
		const tr = tbody.createEl("tr");
		for (const cell of row) appendValue(tr.createEl("td"), cell, dv);
	}
}

function drawList(body: HTMLElement, rows: unknown[], dv: DvValue): void {
	for (const row of rows) {
		if (dv.isLink(row)) {
			linkRow(body, linkText(row.display, row.path), { path: row.path });
		} else {
			appendValue(body.createDiv({ cls: "sf-lrow" }), row, dv);
		}
	}
}

function emptyText(s: PlannedSection): string {
	if (typeof s.empty === "object") return s.empty.text;
	return s.nativeEmpty ?? USER_SECTION_EMPTY;
}

/** Draw a section result (C1/C3 rows, C4 empty, C5b error) into `el`. */
export function drawViewSection(el: HTMLElement, s: PlannedSection, r: SectionResult, dv: DvValue): void {
	if (!r.ok) {
		viewSection(el, s).bodyEl.createDiv({ cls: "sf-sec-err", text: `Dataview: ${r.error}` });
		return;
	}
	if (r.rows.length === 0 && s.empty === "hide") return;

	const { bodyEl } = viewSection(el, s, r.rows.length);
	if (r.rows.length === 0) {
		emptyLine(bodyEl, emptyText(s));
	} else if (r.type === "table") {
		drawTable(bodyEl, r.headers, r.rows, dv);
	} else {
		drawList(bodyEl, r.rows, dv);
	}
}

/** Draw the header and a busy skeleton while the query runs (C5a); returns the section element. */
export function drawLoadingSection(el: HTMLElement, s: PlannedSection): HTMLElement {
	const { sectionEl, bodyEl } = viewSection(el, s);
	bodyEl.setAttribute("aria-busy", "true");
	for (let i = 0; i < SKELETON_LINES; i++) bodyEl.createDiv({ cls: "sf-skel" });
	return sectionEl;
}

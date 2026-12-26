/**
 * renderNavigator — read-only sidebar Navigator (mockup S59).
 *
 * A compact scene browser: a scene filter (spec 012, #42), a collapsible plotline filter list (colored dot +
 * name + count, with an "All" row), collapsible act-grouped scene rows (dot + order +
 * clickable title + `when`), and a status-tally progress bar. Scene titles carry the drill
 * `data-sf-link`; filter rows carry `data-sf-plotline`; collapsible headers carry
 * `data-sf-group-key`. The host (SidebarView tab) routes those in P4.
 *
 * The scene filter (mockups N1–N4) hides the scene rows whose title and `when` do not contain the
 * typed text, ignoring case, and highlights the match. An act without a match is hidden; one with
 * matches counts "n of m". The plotline list and the progress bar describe every scene in scope.
 * Typing filters the drawn rows in place, so the field keeps focus; the host keeps the text
 * (`onText`) and passes it back on the next render. Nothing is written.
 *
 * @ref docs/XDD/specs/006-declarative-views/solution.md — ADR-8, ADR-10
 * @ref docs/XDD/specs/012-navigator-filter/mockups.html — N1–N4
 * @ref docs/XDD/specs/020-management-view-config/solution.md — ADR-5, Internal API Changes (M6a, M6b)
 */

import { section, stampLinkEl, emptyLine } from "../panel/components";
import { plotlineColor, type Group, type GroupKind } from "./workspaceModel";
import { NEUTRAL_DOT_COLOR, appendDot, rowColor } from "./renderShared";

export interface NavigatorData {
	actGroups: Group[];
	plotlineGroups: Group[];
	tally: Record<string, number>;
	/** The stages that count as written (`writtenStages().written`, spec 020 ADR-5). */
	written: ReadonlySet<string>;
	/** The scene stage list, for the tally label order (`orderedTally`). */
	stages: readonly string[];
}

export interface NavigatorState {
	plotlineFilter: string | null;
	/** The scene filter's text (spec 012); defaults to none. */
	text?: string;
}

export interface NavigatorDeps {
	isCollapsed: (groupKey: string) => boolean;
	/** Told the scene filter's text on every change, so the next render can draw it again. */
	onText?: (text: string) => void;
}

/** One drawn scene row, with what the filter matches against. */
interface FilterRow {
	readonly rowEl: HTMLElement;
	readonly titleEl: HTMLElement;
	readonly whenEl: HTMLElement | null;
	readonly title: string;
	readonly when: string;
}

/** One drawn act section and its rows. */
interface FilterAct {
	readonly sectionEl: HTMLElement;
	readonly countEl: HTMLElement | null;
	readonly rows: FilterRow[];
}

/**
 * Tally label order (M6): list stages in list order (only those with scenes), then values not in the
 * list in code-unit order; "" (no status) left out of the label, as today. Pure.
 */
export function orderedTally(tally: Record<string, number>, stages: readonly string[]): [string, number][] {
	const present = Object.keys(tally);
	const listed = stages.filter((stage) => present.includes(stage));
	const unlisted = present
		.filter((value) => value !== "" && !stages.includes(value))
		.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
	return [...listed, ...unlisted].map((value): [string, number] => [value, tally[value] ?? 0]);
}

function dotColor(kind: GroupKind, label: string): string {
	if (kind === "plotline") return plotlineColor(label);
	if (kind === "unresolved") return "var(--text-muted)";
	return NEUTRAL_DOT_COLOR;
}

function stampGroupKey(sectionEl: HTMLElement, key: string): void {
	const head = sectionEl.querySelector(".sf-sec-head");
	if (head?.instanceOf(HTMLElement)) head.setAttribute("data-sf-group-key", key);
}

export function renderNavigator(
	host: HTMLElement,
	data: NavigatorData,
	state: NavigatorState,
	deps: NavigatorDeps,
): void {
	const box = host.createDiv({ cls: "sf-nav-filter" });
	const input = box.createEl("input", { type: "text", placeholder: "Filter scenes…", attr: { "aria-label": "Filter scenes" } });
	const clear = box.createSpan({ cls: "sf-nav-filter-clear", text: "✕", attr: { role: "button", tabindex: "0", "aria-label": "Clear the filter", title: "Clear the filter" } });

	if (data.actGroups.length === 0) {
		emptyLine(host, "No scenes in scope.");
		clear.hidden = true;
		return;
	}

	const total = Object.values(data.tally).reduce((a, b) => a + b, 0);

	// Plotline filter list (collapsible).
	const pl = section(host, "Plotlines", {
		collapsed: deps.isCollapsed("nav:plotlines"),
		count: data.plotlineGroups.length,
	});
	stampGroupKey(pl.sectionEl, "nav:plotlines");

	const addFilterRow = (label: string, count: number, color: string, plotline: string): void => {
		const r = pl.bodyEl.createDiv({ cls: "sf-nav-pl-row" });
		r.setAttribute("data-sf-plotline", plotline);
		if (state.plotlineFilter === (plotline === "" ? null : plotline)) r.classList.add("sf-nav-pl-row--sel");
		appendDot(r, "sf-nav-dot", color);
		r.createSpan({ cls: "sf-nav-pl-name", text: label });
		r.createSpan({ cls: "sf-nav-pl-count", text: String(count) });
	};

	addFilterRow("All", total, NEUTRAL_DOT_COLOR, "");
	for (const g of data.plotlineGroups) addFilterRow(g.label, g.scenes.length, dotColor(g.kind, g.label), g.label);

	// Act-grouped scene rows.
	const acts: FilterAct[] = [];
	for (const group of data.actGroups) {
		const { sectionEl, bodyEl } = section(host, group.label, {
			collapsed: deps.isCollapsed(group.key),
			count: group.scenes.length,
		});
		stampGroupKey(sectionEl, group.key);
		const act: FilterAct = { sectionEl, countEl: sectionEl.querySelector<HTMLElement>(".sf-count"), rows: [] };
		for (const scene of group.scenes) {
			const rowEl = bodyEl.createDiv({ cls: "sf-nav-sc-row" });
			appendDot(rowEl, "sf-nav-dot", rowColor(scene));
			if (scene.order !== null) rowEl.createSpan({ cls: "sf-nav-idx", text: String(scene.order) });
			const titleEl = stampLinkEl(scene.title, scene.file.path);
			rowEl.appendChild(titleEl);
			const whenEl = scene.when !== "" ? rowEl.createSpan({ cls: "sf-nav-when", text: scene.when }) : null;
			act.rows.push({ rowEl, titleEl, whenEl, title: scene.title, when: scene.when });
		}
		acts.push(act);
	}
	const noMatch = host.createDiv({ cls: "sf-nav-nomatch" });

	// Progress bar from the status tally.
	const prog = host.createDiv({ cls: "sf-nav-prog" });
	const fill = prog.createDiv({ cls: "sf-nav-prog-bar" }).createEl("i");
	const done = Object.entries(data.tally)
		.filter(([k]) => data.written.has(k))
		.reduce((a, [, v]) => a + v, 0);
	fill.setCssProps({ "--sf-nav-progress": `${total > 0 ? Math.round((done / total) * 100) : 0}%` });
	const summary = orderedTally(data.tally, data.stages)
		.map(([k, v]) => `${k} ${v}`)
		.join(" · ");
	prog.createSpan({ cls: "sf-nav-prog-label", text: summary === "" ? `${total} scenes` : summary });

	// The filter: applied to the drawn rows in place, so the field keeps focus while typing.
	const apply = (text: string): void => {
		clear.hidden = text === "";
		const shown = filterActs(acts, text);
		noMatch.hidden = text === "" || shown > 0;
		noMatch.textContent = noMatch.hidden ? "" : `No scene matches “${text}”.`;
	};
	const set = (text: string): void => {
		input.value = text;
		apply(text);
		deps.onText?.(text);
	};
	input.value = state.text ?? "";
	apply(input.value);
	// Plain listeners: the whole subtree is replaced on the next render (the same ADR-2 exception
	// as the Codex Card selector), so they go with it.
	input.addEventListener("input", () => { apply(input.value); deps.onText?.(input.value); });
	input.addEventListener("keydown", (e) => {
		if (e.key !== "Escape" || input.value === "") return;
		e.preventDefault();
		e.stopPropagation();
		set("");
	});
	clear.addEventListener("click", () => { set(""); input.focus(); });
	clear.addEventListener("keydown", (e) => {
		if (e.key !== "Enter" && e.key !== " ") return;
		e.preventDefault();
		set("");
		input.focus();
	});
}

/** Show the rows matching `text` (title or `when`, any case), hide the rest; returns how many show. */
function filterActs(acts: readonly FilterAct[], text: string): number {
	const needle = text.trim().toLowerCase();
	let shown = 0;
	for (const act of acts) {
		let inAct = 0;
		for (const r of act.rows) {
			const match = needle === "" || r.title.toLowerCase().includes(needle) || r.when.toLowerCase().includes(needle);
			r.rowEl.hidden = !match;
			highlight(r.titleEl, r.title, match ? needle : "");
			if (r.whenEl) highlight(r.whenEl, r.when, match ? needle : "");
			if (match) inAct++;
		}
		act.sectionEl.hidden = needle !== "" && inAct === 0;
		if (act.countEl) act.countEl.textContent = needle === "" ? String(act.rows.length) : `${inAct} of ${act.rows.length}`;
		shown += inAct;
	}
	return shown;
}

/** `el` shows `text` with the first occurrence of `needle` (lower case) in a `mark`. */
function highlight(el: HTMLElement, text: string, needle: string): void {
	const at = needle === "" ? -1 : text.toLowerCase().indexOf(needle);
	el.empty();
	if (at < 0) {
		el.appendText(text);
		return;
	}
	el.appendText(text.slice(0, at));
	el.createEl("mark", { text: text.slice(at, at + needle.length) });
	el.appendText(text.slice(at + needle.length));
}

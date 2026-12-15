/**
 * Spec 016 (Codex sections as catalog views) helpers for the live journey in
 * codexSections.test.ts: the Workbench Codex probe, the fixture section with list cells, and the
 * pure checks on what the probe returns. Unit-tested in test/live-unit/sections.test.ts (the probe
 * runs in jsdom there, as it runs in Obsidian over CDP).
 */
import type { Driver } from "./driver";
import { PAUSE } from "./driver";
import { SEL } from "./flows";
import { lit, snippet } from "./page";

export const SECTIONS_FOLDER = "00 Meta/Sections";
export const SCENES_HERE_PATH = `${SECTIONS_FOLDER}/scenes-here.md`;
export const SCENE_PLOTLINES_PATH = `${SECTIONS_FOLDER}/scene-plotlines.md`;
/** The seven section notes "Set up story files" writes with the Codex sections set (C6a). */
export const SECTION_NOTES = [
	"appears-in.md", "book-scenes.md", "object-appears-in.md", "plotline-scenes.md",
	"referenced-by.md", "scene-plotlines.md", "scenes-here.md",
].map((n) => `${SECTIONS_FOLDER}/${n}`);

export const LOCATION_PATH = "30 Canon/32 Locations/The Salty Gull.md";
export const SCENE_PATH = "10 Manuscript/Wardens of Moonharbor/Scene 2 - The Salty Gull.md";
/** The user-section example of the test vault (stands in for the mockups' *Events here*). */
export const TIMELINE_PATH = "sf-views/timeline-here.md";
export const TIMELINE_NAME = "Timeline here";

/** A scene section whose cells hold lists: a plain array (`rows.characters`) and a DataArray (`rows.file.link`). */
export const LIST_CELLS_PATH = "sf-views/live-list-cells.md";
export const LIST_CELLS_NAME = "Live list cells";

export function listCellsSection(): string {
	return [
		"---",
		"sf-view: true",
		"sf-version: 1",
		`sf-name: ${LIST_CELLS_NAME}`,
		"sf-engine: dataview-dql",
		"sf-placement: section",
		"sf-kinds: [scene]",
		"sf-description: Live test only. The scenes at the open scene's location, grouped, so the cells hold lists.",
		"---",
		"",
		"Live test fixture (spec 016 T5.3, X1): GROUP BY makes `rows.file.link` a Dataview DataArray;",
		"`rows.characters` holds the scenes' character lists.",
		"",
		"```dataview",
		"TABLE WITHOUT ID rows.file.link AS Scenes, rows.characters AS Cast",
		"FROM #manuscript/scene",
		"WHERE location = this.location",
		"GROUP BY location",
		"```",
		"",
	].join("\n");
}

/** The section note with its `SORT` broken (C5b); throws when the note has no SORT line. */
export function breakSort(text: string): string {
	if (!/^SORT /m.test(text)) throw new Error("the section note has no SORT line to break");
	return text.replace(/^SORT /m, "SORTT ");
}

// --- the Workbench Codex probe ------------------------------------------------------------

export interface ProbedCell {
	readonly text: string;
	/** `data-sf-link` of every link element in the cell. */
	readonly links: readonly string[];
}

export interface ProbedSection {
	readonly label: string;
	readonly count: number | null;
	/** The "View" label is drawn: the section comes from a view note. */
	readonly view: boolean;
	/** The header's `title`: the view note's path. */
	readonly viewTitle: string | null;
	readonly busy: boolean;
	readonly headers: readonly string[] | null;
	readonly rows: readonly (readonly ProbedCell[])[] | null;
	/** Native and LIST link rows (`.sf-lrow`). */
	readonly items: readonly ProbedCell[];
	readonly error: string | null;
	readonly empty: string | null;
}

export interface CodexProbe {
	readonly open: boolean;
	readonly title: string;
	readonly back: boolean;
	readonly tab: string;
	readonly sections: readonly ProbedSection[];
	readonly hint: { readonly text: string; readonly link: string } | null;
}

/**
 * What the Workbench shows. Deliberately not visibility-filtered: on mobile emulation the Workbench
 * sits in a closed drawer, and its DOM is still what was drawn.
 */
export function codexProbe(): string {
	return snippet(`
const leaf = __all(${lit(SEL.workbench)})[0];
if (!leaf) return { open: false, title: "", back: false, tab: "", sections: [], hint: null };
const cell = (el) => ({ text: __text(el), links: Array.from(el.querySelectorAll("[data-sf-link]")).map((a) => a.getAttribute("data-sf-link")) });
const sections = Array.from(leaf.querySelectorAll(".sf-section")).map((s) => {
	const head = s.querySelector(".sf-sec-head");
	const count = head?.querySelector(".sf-count");
	const table = s.querySelector("table.sf-vtable");
	const body = s.querySelector(".sf-sec-body");
	return {
		label: __text(head?.querySelector(".sf-sec-label")),
		count: count ? Number(__text(count)) : null,
		view: !!head?.querySelector(".sf-sec-view"),
		viewTitle: head?.getAttribute("title") ?? null,
		busy: body?.getAttribute("aria-busy") === "true",
		headers: table ? Array.from(table.querySelectorAll("thead th")).map(__text) : null,
		rows: table ? Array.from(table.querySelectorAll("tbody tr")).map((tr) => Array.from(tr.querySelectorAll("td")).map(cell)) : null,
		items: Array.from(s.querySelectorAll(".sf-lrow")).map(cell),
		error: s.querySelector(".sf-sec-err") ? __text(s.querySelector(".sf-sec-err")) : null,
		empty: s.querySelector(".sf-emptyline") ? __text(s.querySelector(".sf-emptyline")) : null,
	};
});
const hintEl = leaf.querySelector(".sf-dv-hint");
const back = leaf.querySelector(".sf-back");
return {
	open: true,
	title: __text(leaf.querySelector(".sf-title")),
	back: !!back && back.style.display !== "none" && !back.hidden,
	tab: __text(leaf.querySelector(".sf-tab[aria-selected='true']")),
	sections,
	hint: hintEl ? { text: (hintEl.firstChild?.textContent ?? "").trim(), link: __text(hintEl.querySelector(".sf-dv-hint-link")) } : null,
};`);
}

export function sectionNamed(p: CodexProbe, label: string): ProbedSection | undefined {
	return p.sections.find((s) => s.label === label);
}

export function labels(p: CodexProbe): string[] {
	return p.sections.map((s) => s.label);
}

/** True when no view section still shows its loading skeleton. */
export function settled(p: CodexProbe): boolean {
	return p.open && p.sections.every((s) => !s.busy);
}

/** The column's numbers top to bottom are in ascending order (blank cells skipped). */
export function ascendingColumn(rows: readonly (readonly ProbedCell[])[], column: number): boolean {
	const nums = rows.map((r) => r[column]?.text ?? "").filter((t) => t !== "" && t !== "-").map(Number);
	return nums.every((n, i) => !Number.isNaN(n) && (i === 0 || n >= (nums[i - 1] ?? n)));
}

/** Cells that show wikilink markdown instead of links (the DataArray bug of the T3.4 review). */
export function markdownCells(rows: readonly (readonly ProbedCell[])[]): string[] {
	return rows.flat().filter((c) => c.text.includes("[[")).map((c) => c.text);
}

// --- the debounce check (C5d, X3) ---------------------------------------------------------

export interface RedrawVerdict {
	/** Redraws while the edits were still coming (a flicker). */
	readonly during: readonly number[];
	/** Redraws sooner than `debounceMs` after the first edit. */
	readonly early: readonly number[];
	readonly count: number;
}

/** Judge redraw times against edit times (same clock, ms). */
export function redrawVerdict(edits: readonly number[], redraws: readonly number[], debounceMs: number): RedrawVerdict {
	const first = edits[0] ?? 0;
	const last = edits[edits.length - 1] ?? first;
	const after = redraws.filter((t) => t >= first);
	return {
		during: after.filter((t) => t <= last),
		early: after.filter((t) => t < first + debounceMs),
		count: after.length,
	};
}

/**
 * Count Workbench redraws from now on: one per mutation batch that adds a native (non-view) section,
 * since a render draws the native sections synchronously and fills view slots later.
 */
export function startRedrawCounter(): string {
	return `(() => {
window.__sfRedrawObs?.disconnect();
window.__sfRedraws = [];
const root = document.querySelector(${lit(SEL.workbench)});
if (!root) return false;
const isNative = (n) => n.nodeType === 1 && n.matches(".sf-section") && !n.querySelector(".sf-sec-view");
const obs = new MutationObserver((muts) => {
	for (const m of muts) for (const n of m.addedNodes) {
		if (isNative(n) || (n.nodeType === 1 && Array.from(n.querySelectorAll?.(".sf-section") ?? []).some(isNative))) { window.__sfRedraws.push(performance.now()); return; }
	}
});
obs.observe(root, { childList: true, subtree: true });
window.__sfRedrawObs = obs;
return true;
})()`;
}

export function stopRedrawCounter(): string {
	return `(() => { window.__sfRedrawObs?.disconnect(); window.__sfRedrawObs = undefined; return window.__sfRedraws ?? []; })()`;
}

/**
 * Change a frontmatter field `times` times, `gapMs` apart, as fast typing into a Properties field
 * saves it. Returns the page-clock time of each write.
 */
export function typeIntoFrontmatter(path: string, field: string, values: readonly string[], gapMs: number): string {
	return `(async () => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
if (!f) throw new Error("not in the vault: " + ${lit(path)});
const out = [];
for (const v of ${lit(values)}) {
	out.push(performance.now());
	await app.fileManager.processFrontMatter(f, (fm) => { fm[${lit(field)}] = v; });
	await new Promise((r) => setTimeout(r, ${lit(gapMs)}));
}
return out;
})()`;
}

// --- flows --------------------------------------------------------------------------------

/**
 * Open a note in a new tab and make it the active leaf, so the Workbench follows it
 * (`active-leaf-change`); older Markdown tabs are closed so the window stays at one note.
 */
export async function openFollowed(d: Driver, path: string): Promise<void> {
	const ok = await d.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
if (!f) return false;
const old = app.workspace.getLeavesOfType("markdown");
const leaf = app.workspace.getLeaf("tab");
await leaf.openFile(f, { active: true });
app.workspace.setActiveLeaf(leaf, { focus: true });
for (const l of old) if (l !== leaf) l.detach();
return true;
})()`);
	if (!ok) throw new Error(`cannot open ${path}: not in the vault`);
}

export async function untilCodex(d: Driver, accept: (p: CodexProbe) => boolean, what: string, timeoutMs = 20_000): Promise<CodexProbe> {
	return d.until<CodexProbe>(codexProbe(), (p) => settled(p) && accept(p), what, timeoutMs);
}

/** Open the Workbench on its Codex tab. */
export async function openCodexTab(d: Driver): Promise<void> {
	await d.command("story-forge:open-panel");
	await d.untilVisible(SEL.workbench);
	await d.click(`${SEL.workbench} .sf-tab[data-view-id="__context__"]`);
	await PAUSE(300);
}

export async function dataviewIndexed(d: Driver): Promise<boolean> {
	return d.eval<boolean>(`(() => { const p = app.plugins.plugins.dataview; return !!p?.api && (p.index?.initialized === true || p.api.index?.initialized === true); })()`);
}

/** Replace a note's text through Obsidian (`vault.process`). */
export async function writeNote(d: Driver, path: string, text: string): Promise<void> {
	const ok = await d.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
if (!f) return false;
await app.vault.process(f, () => ${lit(text)});
return true;
})()`);
	if (!ok) throw new Error(`cannot write ${path}: not in the vault`);
	await PAUSE(400);
}

export async function readNote(d: Driver, path: string): Promise<string> {
	return d.eval<string>(`(async () => app.vault.cachedRead(app.vault.getAbstractFileByPath(${lit(path)})))()`);
}

/** Scene notes whose `location` names `locationName`, by file name (as the Workbench lists them). */
export async function scenesAt(d: Driver, locationName: string): Promise<string[]> {
	return d.eval<string[]>(`(() => app.vault.getMarkdownFiles().filter((f) => {
const fm = app.metadataCache.getFileCache(f)?.frontmatter;
if (!fm) return false;
const tags = Array.isArray(fm.tags) ? fm.tags : [fm.tags];
const loc = [].concat(fm.location ?? []).map(String);
return tags.includes("manuscript/scene") && loc.some((l) => l.replace(/^\\[\\[|\\]\\]$/g, "").split("|")[0] === ${lit(locationName)});
}).map((f) => f.basename).sort())()`);
}

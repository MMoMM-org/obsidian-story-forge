/**
 * viewLayouts.integration.test.ts — spec 021 T6.1: view layouts across the four Anvil views.
 *
 * Two harnesses, as in sceneStages.integration.test.ts:
 *
 * 1. The plugin itself (main.ts as the composition root): its own Anvil, its FileClass cache
 *    reading an `fc-scene.md` in the mock vault, its writer and journal, and a persisting
 *    `data.json` blob. The PRD primary journey with a reload, the no-write sweep over every layout
 *    action in all four views (Reset all included), the W5 rename and the outside edit run here.
 * 2. The journal harness (test/undo/journalHarness): a real AnvilView with the real writer,
 *    journal and write recorder, `layouts` backed by a plain record (the main.ts stand-in). The
 *    drop matrix and the default parity run here; `teardownAndCheckUntouched` proves no body and
 *    no unrelated key was touched.
 *
 * Every view is driven through its own DOM: bar buttons, panel rows, header chevron and "…",
 * strips, section heads, pointer drags.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-6.md — T6.1
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Quality Requirements, Acceptance Criteria, Runtime View W1–W7
 * @ref docs/XDD/specs/021-visible-columns-lanes/requirements.md — Primary User Journey, Success Metrics (Quality), CON-6
 */

import { createHash } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	App,
	Menu,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	createMockTagCache,
	type TFile,
} from "../__mocks__/obsidian";
import { AnvilView, type AnvilLayout } from "anvil/AnvilView";
import { DEBOUNCE_MS, WORKSPACE_VIEW_TYPE } from "pluginConstants";
import { createFileClassCache, type OwnedFileClassCache } from "fileclass/fileClassVault";
import type { BoardGroupBy } from "workspace/boardGrouping";
import type { ViewLayouts } from "workspace/viewLayout";
import type { SwimlaneKey } from "workspace/workspaceModel";
import type { UndoJournal } from "undo/undoJournal";
import type { StoryForgeData } from "store/types";
import { generatedLookup } from "../helpers/generatedFileClasses";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// ---------------------------------------------------------------------------
// jsdom shims (as in the Kanban suites)
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}
/** What `elementFromPoint` returns: like the browser, only an element that is in the document. */
let underPointer: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => (underPointer?.isConnected === true ? underPointer : null),
	writable: true,
	configurable: true,
});

beforeAll(async () => {
	// The first import of `main` pulls in the whole plugin; pay for it once, not inside a test.
	await import("main");
}, 30_000);

type Notes = Record<string, Record<string, unknown>>;

// ---------------------------------------------------------------------------
// The vault: two books, two characters, a plotline note, fc-scene.md
//
// Book A (the active note): one scene per _forge stage plus one without, acts 1–4.
//   A1 idea · act 1 · Ada · [Arc]          A2 outline · act 1 · Ada, Bo · [Arc, Ghost]
//   A3 draft · act 2 · Bo · [Ghost]        A4 revised · act 2 · — · []
//   A5 done · act 3 · Ada · []             A6 final · act 4 · — · [Arc]
//   A7 no status · act 3 · — · []
// Book B: B1 outline · act 1, B2 final · act 2. Ghost has no note (an unresolved plotline).
// ---------------------------------------------------------------------------

const FC_FOLDER = "00 Meta/FileClasses";
const FC_PATH = `${FC_FOLDER}/fc-scene.md`;
const BOOK_A = "20 Planning/Book A.md";
const BOOK_B = "20 Planning/Book B.md";
const ARC = "20 Planning/Arc.md";
const ADA = "40 Canon/Ada.md";
const BO = "40 Canon/Bo.md";
const SCOPE_A = `book:${BOOK_A}`;
const SCOPE_B = `book:${BOOK_B}`;
const sceneA = (n: number): string => `30 Scenes/A${n}.md`;
const sceneB = (n: number): string => `30 Scenes/B${n}.md`;

const FORGE = ["idea", "outline", "draft", "revised", "done", "final"] as const;
const statusKeys = (stages: readonly string[]): string[] => stages.map((s) => `status:${s}`);

const scene = (book: string, title: string, fm: Record<string, unknown>): Record<string, unknown> =>
	({ type: "scene", title, book: `[[${book}]]`, ...fm });

/** The shipped `fc-scene.md` frontmatter, as `metadataCache` hands it over. */
function shippedFcScene(): Record<string, unknown> {
	const fm = generatedLookup.getFileClassFrontmatter("fc-scene");
	if (typeof fm !== "object" || fm === null) throw new Error("fc-scene.md has no frontmatter");
	return structuredClone(fm as Record<string, unknown>);
}

interface FcField { name: string; options?: { valuesList?: Record<string, string> } }

/** The shipped `fc-scene` with its `status` Select's values replaced by `values`. */
function fcSceneWith(values: readonly string[]): Record<string, unknown> {
	const fm = shippedFcScene();
	const status = (fm.fields as FcField[]).find((f) => f.name === "status");
	if (!status?.options) throw new Error("fc-scene.md declares no status options");
	status.options.valuesList = Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
	return fm;
}

const VAULT: Notes = {
	[BOOK_A]: {},
	[BOOK_B]: {},
	[ARC]: { type: "plotline" },
	[ADA]: { type: "character" },
	[BO]: { type: "character" },
	[FC_PATH]: shippedFcScene(),
	[sceneA(1)]: scene("Book A", "A1", { status: "idea", act: 1, order: 10, pov: "[[Ada]]", characters: ["[[Ada]]"], plotlines: ["[[Arc]]"] }),
	[sceneA(2)]: scene("Book A", "A2", { status: "outline", act: 1, order: 20, characters: ["[[Ada]]", "[[Bo]]"], plotlines: ["[[Arc]]", "[[Ghost]]"] }),
	[sceneA(3)]: scene("Book A", "A3", { status: "draft", act: 2, order: 30, characters: ["[[Bo]]"], plotlines: ["[[Ghost]]"] }),
	[sceneA(4)]: scene("Book A", "A4", { status: "revised", act: 2, order: 40, characters: [], plotlines: [] }),
	[sceneA(5)]: scene("Book A", "A5", { status: "done", act: 3, order: 50, characters: ["[[Ada]]"], plotlines: [] }),
	[sceneA(6)]: scene("Book A", "A6", { status: "final", act: 4, order: 60, plotlines: ["[[Arc]]"] }),
	[sceneA(7)]: scene("Book A", "A7", { act: 3, order: 70 }),
	[sceneB(1)]: scene("Book B", "B1", { status: "outline", act: 1, order: 10 }),
	[sceneB(2)]: scene("Book B", "B2", { status: "final", act: 2, order: 20 }),
};

const SCENES_A = [1, 2, 3, 4, 5, 6, 7].map(sceneA);
const SCENES = [...SCENES_A, sceneB(1), sceneB(2)];
const isScene = (p: string): boolean => p.startsWith("30 Scenes/");

const TAG_OF: Record<string, string> = {
	[BOOK_A]: "#planning/book",
	[BOOK_B]: "#planning/book",
	[ARC]: "#planning/plotline",
	[ADA]: "#canon/character",
	[BO]: "#canon/character",
};

const WIKILINK = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/;
const linkTarget = (v: unknown): string | null => {
	const m = typeof v === "string" ? WIKILINK.exec(v) : null;
	return m ? m[1]! : null;
};

/** The frontmatter links a scene's `book`, `pov`, `location`, `characters` and `plotlines` make. */
function sceneLinks(fm: Record<string, unknown>): ReturnType<typeof createMockFrontmatterLink>[] {
	const links: ReturnType<typeof createMockFrontmatterLink>[] = [];
	for (const key of ["book", "pov", "location"]) {
		const t = linkTarget(fm[key]);
		if (t !== null) links.push(createMockFrontmatterLink(key, t));
	}
	for (const key of ["characters", "plotlines"]) {
		const list = fm[key];
		if (!Array.isArray(list)) continue;
		list.forEach((v: unknown, i) => {
			const t = linkTarget(v);
			if (t !== null) links.push(createMockFrontmatterLink(`${key}.${i}`, t));
		});
	}
	return links;
}

/**
 * Point the metadata cache at the vault's own frontmatter store, so a write or an outside edit
 * reads back as in Obsidian. `files` is every note of the vault.
 */
function wireMetadata(app: App, files: readonly TFile[]): void {
	const byName = (name: string): TFile | null => files.find((f) => f.basename === name) ?? null;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		const tag = TAG_OF[f.path];
		if (tag !== undefined) return createMockCachedMetadata({ tags: [createMockTagCache(tag)], frontmatter });
		if (!isScene(f.path)) return createMockCachedMetadata({ frontmatter });
		return createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter,
			frontmatterLinks: sceneLinks(frontmatter),
		});
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => byName(l));
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([...files]);
	app.metadataCache.resolvedLinks = Object.fromEntries(files.filter((f) => isScene(f.path)).map((f) => {
		const book = linkTarget(app.fileManager._getFrontmatter(f.path)["book"]);
		const bookFile = book === null ? null : byName(book);
		return [f.path, bookFile ? { [bookFile.path]: 1 } : {}];
	}));
}

// ---------------------------------------------------------------------------
// Reading and driving an Anvil through its DOM (both harnesses)
// ---------------------------------------------------------------------------

type Bar = "kb" | "tl" | "pg" | "pl";

interface Driver {
	readonly view: AnvilView;
	tab(layout: AnvilLayout): void;
	mode(mode: "rail" | "swimlane"): void;
	pickGroupBy(groupBy: BoardGroupBy): void;
	pickSwimlane(key: SwimlaneKey): void;
	button(bar: Bar): HTMLButtonElement;
	openPanel(bar: Bar): void;
	panel(): HTMLElement | null;
	rowKeys(): string[];
	rowCount(key: string): string;
	setChecked(key: string, shown: boolean): void;
	moveUp(key: string): void;
	moveDown(key: string): void;
	altMove(key: string, key2: "ArrowUp" | "ArrowDown"): void;
	showAll(): void;
	resetLayout(): void;
	chip(): string | null;
	colKeys(): string[];
	collapsedCols(): string[];
	col(key: string): HTMLElement;
	colOrNull(key: string): HTMLElement | null;
	card(path: string): HTMLElement;
	cardsIn(key: string): string[];
	boardEl(): HTMLElement;
	toggleCollapse(key: string): void;
	expandStrip(key: string): void;
	menuItem(key: string, title: string): void;
	/** The section heads drawn (Rail acts, Plotlines groups): key → expanded. */
	sections(): Record<string, boolean>;
	toggleSection(key: string): void;
	laneHeads(): string[];
	pgCols(): string[];
	note(): string | null;
	live(): string;
	body(): string;
}

function query<T extends Element>(root: ParentNode, sel: string, pred: (el: T) => boolean = () => true): T {
	const el = [...root.querySelectorAll<T>(sel)].find(pred);
	if (!el) throw new Error(`no ${sel}`);
	return el;
}

const click = (el: Element): void => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };

function driver(view: AnvilView): Driver {
	const ce = view.contentEl;
	const row = (key: string): HTMLElement => query<HTMLElement>(ce, ".sf-lp-row", (r) => r.getAttribute("data-key") === key);
	const colOrNull = (key: string): HTMLElement | null =>
		[...ce.querySelectorAll<HTMLElement>(".sf-kb-col")].find((c) => c.getAttribute("data-sf-col-key") === key) ?? null;
	const col = (key: string): HTMLElement => {
		const el = colOrNull(key);
		if (!el) throw new Error(`no column ${key}`);
		return el;
	};
	const select = (bar: "kb" | "tl", value: string): void => {
		const s = query<HTMLSelectElement>(ce, `.sf-ws-${bar}bar select`);
		s.value = value;
		s.dispatchEvent(new Event("change", { bubbles: true }));
	};
	return {
		view,
		tab: (layout) => { view.setLayout(layout); },
		mode: (m) => { click(query(ce, `[data-ws-tlmode="${m}"]`)); },
		pickGroupBy: (g) => { select("kb", g); },
		pickSwimlane: (k) => { select("tl", k); },
		button: (bar) => query<HTMLButtonElement>(ce, `.sf-ws-head .sf-ws-${bar}bar button.sf-ws-layout-btn`),
		openPanel: (bar) => {
			if (ce.querySelector(".sf-lp") === null) query<HTMLButtonElement>(ce, `.sf-ws-head .sf-ws-${bar}bar button.sf-ws-layout-btn`).click();
		},
		panel: () => ce.querySelector<HTMLElement>(".sf-lp"),
		rowKeys: () => [...ce.querySelectorAll(".sf-lp-row")].map((r) => r.getAttribute("data-key") ?? ""),
		rowCount: (key) => row(key).querySelector(".sf-lp-count")?.textContent ?? "",
		setChecked: (key, shown) => {
			const c = row(key).querySelector<HTMLInputElement>("input.sf-lp-check")!;
			c.focus();
			c.checked = shown;
			c.dispatchEvent(new Event("change", { bubbles: true }));
		},
		moveUp: (key) => { row(key).querySelector<HTMLButtonElement>(".sf-lp-up")!.click(); },
		moveDown: (key) => { row(key).querySelector<HTMLButtonElement>(".sf-lp-down")!.click(); },
		altMove: (key, k) => {
			const c = row(key).querySelector<HTMLInputElement>("input.sf-lp-check")!;
			c.focus();
			c.dispatchEvent(new KeyboardEvent("keydown", { key: k, altKey: true, bubbles: true, cancelable: true }));
		},
		showAll: () => { query<HTMLButtonElement>(ce, ".sf-lp .sf-lp-show-all").click(); },
		resetLayout: () => { query<HTMLButtonElement>(ce, ".sf-lp .sf-lp-reset").click(); },
		chip: () => ce.querySelector(".sf-kb-hidden-chip .sf-kb-hidden-chip-text")?.textContent ?? null,
		colKeys: () => [...ce.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		collapsedCols: () => [...ce.querySelectorAll(".sf-kb-col.sf-kb-col--collapsed")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		col,
		colOrNull,
		card: (path) => query<HTMLElement>(ce, ".sf-kb-card", (c) => c.getAttribute("data-sf-card-path") === path),
		cardsIn: (key) => [...col(key).querySelectorAll(".sf-kb-card")].map((c) => c.getAttribute("data-sf-card-path") ?? ""),
		boardEl: () => query<HTMLElement>(ce, ".sf-kb-board"),
		toggleCollapse: (key) => { col(key).querySelector<HTMLButtonElement>(".sf-kb-col-tool--collapse")!.click(); },
		expandStrip: (key) => { col(key).click(); },
		menuItem: (key, title) => {
			const show = vi.spyOn(Menu.prototype, "showAtPosition");
			col(key).querySelector<HTMLButtonElement>(".sf-kb-col-tool--menu")!.click();
			const menu = show.mock.instances.at(-1) as unknown as Menu;
			show.mockRestore();
			const entry = menu._items.find((i) => i.title === title);
			if (!entry?.onClickFn) throw new Error(`no menu item ${title} on ${key}`);
			entry.onClickFn(new MouseEvent("click"));
		},
		sections: () => Object.fromEntries(
			[...ce.querySelectorAll(".sf-ws-body .sf-sec-head[data-sf-group-key]")]
				.map((e) => [e.getAttribute("data-sf-group-key") ?? "", e.getAttribute("aria-expanded") === "true"]),
		),
		toggleSection: (key) => { click(query(ce, `.sf-ws-body .sf-sec-head[data-sf-group-key="${key}"]`)); },
		laneHeads: () => [...ce.querySelectorAll(".sf-sw-lanehead")].map((e) => e.textContent ?? ""),
		pgCols: () => [...ce.querySelectorAll("[data-sf-plotline-col]")].map((e) => e.getAttribute("data-sf-plotline-col") ?? ""),
		note: () => ce.querySelector(".sf-ws-body .sf-lp-note-text")?.textContent ?? null,
		live: () => ce.querySelector(".sf-ws-live")?.textContent ?? "",
		body: () => query<HTMLElement>(ce, ".sf-ws-body").innerHTML,
	};
}

// ---- gestures ---------------------------------------------------------------

const pointer = (type: string, x: number): PointerEvent =>
	new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1 });

/** Press on `el` and move past the drag threshold: the drag is armed. */
function startDrag(el: HTMLElement): void {
	el.dispatchEvent(pointer("pointerdown", 100));
	window.dispatchEvent(pointer("pointermove", 120));
}

/** Release over `onto`. */
function endDrag(onto: Element): void {
	underPointer = onto;
	window.dispatchEvent(pointer("pointermove", 121));
	window.dispatchEvent(pointer("pointerup", 121));
}

function drag(el: HTMLElement, onto: Element): void {
	startDrag(el);
	endDrag(onto);
}

// ---------------------------------------------------------------------------
// Harness 1: the plugin (main.ts)
// ---------------------------------------------------------------------------

type Plugin = InstanceType<typeof import("main").default>;

interface Blob { data: StoryForgeData }

const live: Plugin[] = [];
const openViews: AnvilView[] = [];

/** A mock vault holding `notes`: files by path, frontmatter in the fileManager's store. */
function seed(app: App, notes: Notes): void {
	const files = new Map(Object.keys(notes).map((path) => {
		const name = path.slice(path.lastIndexOf("/") + 1);
		return [path, createMockTFile({ path, name, basename: name.replace(/\.md$/, "") })] as const;
	}));
	for (const [path, fm] of Object.entries(notes)) app.fileManager._setFrontmatter(path, structuredClone(fm));
	vi.mocked(app.vault.getFileByPath).mockImplementation((p: string) => files.get(p) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) => files.get(p) ?? null);
	wireMetadata(app, [...files.values()]);
	app.workspace.getActiveFile = vi.fn(() => files.get(BOOK_A)!);
}

/** The plugin on a fresh App holding `notes`, its data.json behind `blob`. */
async function loadPlugin(blob: Blob, notes: Notes = VAULT): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const app = new App();
	seed(app, notes);
	const plugin = new StoryForgePlugin(app) as Plugin;
	plugin.loadData.mockImplementation(async () => structuredClone(blob.data));
	plugin.saveData.mockImplementation(async (d: unknown) => { blob.data = structuredClone(d as StoryForgeData); });
	await plugin.onload();
	live.push(plugin);
	return plugin;
}

/** The plugin's own Anvil (its registered view factory), open on `layout`, and an open leaf. */
async function openPluginAnvil(plugin: Plugin, layout: AnvilLayout = "kanban"): Promise<Driver> {
	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === WORKSPACE_VIEW_TYPE);
	if (!call) throw new Error("WORKSPACE_VIEW_TYPE was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = plugin.app;
	const view = (call[1] as (leaf: WorkspaceLeaf) => AnvilView)(leaf);
	openViews.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	vi.mocked(plugin.app.workspace.getLeavesOfType).mockImplementation((type: string) =>
		type === WORKSPACE_VIEW_TYPE ? [{ view } as unknown as WorkspaceLeaf] : []);
	view.setLayout(layout);
	return driver(view);
}

/** Let fire-and-forget saves, debounced writes and the cache's notification land (real timers). */
const flush = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const settle = (): Promise<void> => flush(DEBOUNCE_MS * 2 + 50);

async function closePlugins(): Promise<void> {
	for (const view of openViews.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	for (const p of live.splice(0)) p._runCleanup();
}

/** Every note's frontmatter, from the plugin's vault. */
const notesOf = (app: App): Notes =>
	Object.fromEntries(Object.keys(VAULT).map((p) => [p, structuredClone(app.fileManager._getFrontmatter(p))]));

/** An edit made outside Story Forge: the frontmatter changes, then metadataCache "changed". */
function outsideEdit(app: App, path: string, patch: Record<string, unknown>): void {
	app.fileManager._setFrontmatter(path, { ...app.fileManager._getFrontmatter(path), ...patch });
	app.metadataCache.trigger("changed", app.vault.getFileByPath(path));
}

const storedLayouts = (blob: Blob): unknown =>
	((blob.data.settings ?? {}) as unknown as Record<string, unknown>).viewLayouts;

describe("spec 021 — view layouts through the plugin (main.ts)", () => {
	beforeEach(() => {
		underPointer = null;
		Notice._reset();
	});

	afterEach(async () => {
		await closePlugins();
		document.body.innerHTML = "";
		vi.restoreAllMocks();
	});

	// -------------------------------------------------------------------------
	// PRD Primary User Journey (F4-1)
	// -------------------------------------------------------------------------

	it("[F4-1 journey] hide two stages, collapse done, Act: reorder and hide Act 4; after a reload both groupings are as left, another book is natural", async () => {
		const blob: Blob = { data: {} as StoryForgeData };
		const first = await loadPlugin(blob);
		const a = await openPluginAnvil(first);
		expect(a.colKeys()).toEqual([...statusKeys(FORGE), "none"]);
		expect(a.button("kb").textContent).toBe("Columns");

		// Adoption: untick the two stages never used.
		a.openPanel("kb");
		a.setChecked("status:outline", false);
		a.setChecked("status:final", false);
		expect(a.colKeys()).toEqual([...statusKeys(["idea", "draft", "revised", "done"]), "none"]);
		expect(a.button("kb").textContent).toBe("Columns · 2 hidden");
		expect(a.chip()).toBe("2 hidden columns, 2 scenes");

		// Collapse Done to a strip; a card can still be dropped on it.
		a.toggleCollapse("status:done");
		expect(a.collapsedCols()).toEqual(["status:done"]);
		drag(a.card(sceneA(3)), a.col("status:done"));
		await settle();
		expect(first.app.fileManager._getFrontmatter(sceneA(3))).toMatchObject({ status: "done", order: 60 });
		expect(a.live()).toBe("Dropped in done, collapsed");
		expect(a.col("status:done").querySelector(".sf-kb-col-count")?.textContent).toBe("2");

		// Group by Act: reorder the acts (Act 4 is hidden below, after Status is checked).
		a.pickGroupBy("act");
		expect(a.colKeys()).toEqual(["act:1", "act:2", "act:3", "act:4", "new", "none"]);
		a.openPanel("kb");
		a.moveDown("act:1");
		expect(a.colKeys()).toEqual(["act:2", "act:1", "act:3", "act:4", "new", "none"]);

		// Status kept its own choices.
		a.pickGroupBy("status");
		expect(a.colKeys()).toEqual([...statusKeys(["idea", "draft", "revised", "done"]), "none"]);
		expect(a.collapsedCols()).toEqual(["status:done"]);
		a.pickGroupBy("act");
		await settle();
		// The last step is a layout action, so only the layout save can carry it to data.json (a
		// Group by pick saves the whole settings object, layouts included).
		a.openPanel("kb");
		a.setChecked("act:4", false);
		expect(a.colKeys()).toEqual(["act:2", "act:1", "act:3", "new", "none"]);
		expect(a.button("kb").textContent).toBe("Columns · 1 hidden");
		await settle();
		const saved = first.settings.viewLayouts;
		expect(storedLayouts(blob)).toEqual(saved);
		const vault = notesOf(first.app);
		await closePlugins();

		// Retention: restart Obsidian, open the same book.
		const second = await loadPlugin(blob, vault);
		expect(second.settings.viewLayouts).toEqual(saved);
		const b = await openPluginAnvil(second);
		expect(b.colKeys()).toEqual(["act:2", "act:1", "act:3", "new", "none"]);
		expect(b.button("kb").textContent).toBe("Columns · 1 hidden");
		b.pickGroupBy("status");
		expect(b.colKeys()).toEqual([...statusKeys(["idea", "draft", "revised", "done"]), "none"]);
		expect(b.collapsedCols()).toEqual(["status:done"]);
		expect(b.button("kb").textContent).toBe("Columns · 2 hidden");

		// In another book, nothing is hidden, nothing collapsed, natural order.
		second.app.workspace.getActiveFile = vi.fn(() => second.app.vault.getFileByPath(BOOK_B)!);
		b.tab("kanban");
		expect(b.colKeys()).toEqual([...statusKeys(FORGE), "none"]);
		expect(b.collapsedCols()).toEqual([]);
		expect(b.button("kb").textContent).toBe("Columns");
		expect(b.chip()).toBeNull();
		b.pickGroupBy("act");
		expect(b.colKeys()).toEqual(["act:1", "act:2", "new", "none"]);
		expect(Object.keys(second.settings.viewLayouts.board ?? {})).toEqual([SCOPE_A]);
	}, 30_000);

	// -------------------------------------------------------------------------
	// No write over every layout action in all four views (F9-1, F12-3)
	// -------------------------------------------------------------------------

	it("[F9-1 F12-3] every layout action in all four views, Reset all included, writes no note and no journal entry; data.json changes only in viewLayouts (and the sweep's own grouping picks)", async () => {
		const blob: Blob = { data: {} as StoryForgeData };
		const plugin = await loadPlugin(blob);
		await plugin.saveSettings();
		const a = await openPluginAnvil(plugin);
		const journal = (a.view as unknown as { _undo: UndoJournal })._undo;
		const peek = journal.peek();
		const openGroup = vi.spyOn(journal, "openGroup");
		const app = plugin.app;
		const before = notesOf(app);
		const writes = [
			app.fileManager.processFrontMatter, app.vault.create, app.vault.modify, app.vault.process,
			app.vault.delete, app.vault.trash, app.fileManager.renameFile, app.fileManager.trashFile,
		];
		for (const w of writes) vi.mocked(w).mockClear();

		// The natural DOM of every view, before any layout action.
		const natural = (): Record<string, string> => {
			const out: Record<string, string> = {};
			for (const g of ["status", "act"] as const) { a.tab("kanban"); a.pickGroupBy(g); out[`board-${g}`] = a.body(); }
			a.tab("timeline"); a.mode("rail"); out["rail"] = a.body();
			a.mode("swimlane");
			for (const k of ["plotline", "character"] as const) { a.pickSwimlane(k); out[`lanes-${k}`] = a.body(); }
			a.tab("plotgrid"); out["plotgrid"] = a.body();
			a.tab("plotlines"); out["plotlines"] = a.body();
			return out;
		};
		const start = natural();
		await flush();
		const baseline = structuredClone(blob.data);

		// Board, Status: panel hide, show, Show all, Reset layout; chevron, strip; menu Hide, Collapse, Expand.
		a.tab("kanban");
		a.pickGroupBy("status");
		a.openPanel("kb");
		a.setChecked("status:outline", false);
		a.setChecked("status:outline", true);
		a.setChecked("status:idea", false);
		a.showAll();
		a.setChecked("status:final", false);
		a.resetLayout();
		a.toggleCollapse("status:draft");
		a.expandStrip("status:draft");
		a.menuItem("status:revised", "Collapse");
		a.expandStrip("status:revised"); // a strip is one button: no "…" on it
		a.menuItem("status:outline", "Hide");
		click(a.view.contentEl.querySelector(".sf-kb-hidden-chip")!); // opens the panel, changes nothing
		// Board, Act: panel move up/down and Alt+↑/↓; menu Move left/right; collapse; hide.
		a.pickGroupBy("act");
		a.openPanel("kb");
		a.moveDown("act:1");
		a.moveUp("act:3");
		a.altMove("act:2", "ArrowDown");
		a.setChecked("act:4", false);
		a.menuItem("act:3", "Move right");
		a.menuItem("act:1", "Move left");
		a.toggleCollapse("act:1");
		a.toggleCollapse("none");
		expect(plugin.settings.viewLayouts.board?.[SCOPE_A]).toMatchObject({ act: { hidden: ["act:4"] }, status: { hidden: ["status:outline"] } });

		// Timeline: Rail section collapse and expand; lanes by Plotline and by Character: hide, move, Show all, Reset.
		a.tab("timeline");
		a.mode("rail");
		a.toggleSection("act:2");
		expect(a.sections()["act:2"]).toBe(false);
		a.toggleSection("act:2");
		expect(a.sections()["act:2"]).toBe(true);
		a.toggleSection("act:1");
		expect(a.sections()["act:1"]).toBe(false);
		a.mode("swimlane");
		a.pickSwimlane("plotline");
		a.openPanel("tl");
		a.setChecked("plotline:Arc", false);
		a.moveDown("unresolved:Ghost");
		a.showAll();
		a.resetLayout();
		a.setChecked("plotline:Arc", false);
		a.pickSwimlane("character");
		a.openPanel("tl");
		a.setChecked("character:Bo", false);
		a.moveUp("character:Bo"); // hidden, still movable
		a.moveDown("character:Ada");
		expect(a.laneHeads().some((h) => h.includes("Bo"))).toBe(false);

		// Plotgrid: hide, move, Show all, Reset layout, hide again.
		a.tab("plotgrid");
		a.openPanel("pg");
		a.setChecked("unresolved:Ghost", false);
		a.showAll();
		a.moveDown("plotline:Arc");
		a.setChecked("plotline:Arc", false);
		expect(a.pgCols()).toEqual(["Ghost"]);
		a.resetLayout();
		expect(a.pgCols()).toEqual(["Arc", "Ghost"]);
		a.setChecked("plotline:Arc", false);

		// Plotlines: section collapse and expand, hide, Show all, move, Reset layout, hide again.
		a.tab("plotlines");
		a.toggleSection("plotline:Arc");
		expect(a.sections()["plotline:Arc"]).toBe(false);
		a.toggleSection("plotline:Arc");
		expect(a.sections()["plotline:Arc"]).toBe(true);
		a.toggleSection("plotline:Arc");
		a.openPanel("pl");
		a.setChecked("unassigned", false);
		a.showAll();
		a.moveDown("plotline:Arc");
		a.resetLayout();
		expect(a.sections()["plotline:Arc"]).toBe(true);
		a.toggleSection("unresolved:Ghost");
		a.openPanel("pl");
		a.setChecked("unassigned", false);
		await flush();
		expect(Object.keys(plugin.settings.viewLayouts).sort()).toEqual(["board", "plotgrid", "plotlines", "timeline"]);

		// Settings › Reset all view layouts.
		await plugin.resetViewLayouts();
		await flush();
		expect(plugin.settings.viewLayouts).toEqual({});
		expect(storedLayouts(blob)).toEqual({});
		// F12-3: every view natural again.
		expect(natural()).toEqual(start);

		for (const w of writes) expect(w).not.toHaveBeenCalled();
		expect(openGroup).not.toHaveBeenCalled();
		expect(journal.peek()).toEqual(peek);
		expect(notesOf(app)).toEqual(before);
		const settingsWithout = (d: StoryForgeData): unknown => {
			const { viewLayouts: _v, boardGroupBy: _g, timelineSwimlaneBy: _s, ...rest } = (d.settings ?? {}) as unknown as Record<string, unknown>;
			return { ...d, settings: rest };
		};
		expect(settingsWithout(blob.data)).toEqual(settingsWithout(baseline));
		// The only other settings the sweep changes are its own Group by and swimlane picks.
		const stored = blob.data.settings as unknown as Record<string, unknown>;
		expect(stored.boardGroupBy).toEqual({ [SCOPE_A]: "act" });
		expect(stored.timelineSwimlaneBy).toEqual({ [SCOPE_A]: "character" });
	}, 30_000);

	// -------------------------------------------------------------------------
	// W5 — a stage renamed in the FileClass, end to end (F4-6)
	// -------------------------------------------------------------------------

	it("[F4-6 W5] after a rename in fc-scene.md the old hidden entry is ignored and the unknown column shows; renaming back hides it again", async () => {
		const layouts = { board: { [SCOPE_A]: { status: { hidden: ["status:outline"] } } } };
		const blob: Blob = { data: { settings: { viewLayouts: layouts } } as unknown as StoryForgeData };
		const plugin = await loadPlugin(blob);
		const a = await openPluginAnvil(plugin);
		expect(a.colKeys()).toEqual([...statusKeys(["idea", "draft", "revised", "done", "final"]), "none"]);
		expect(a.button("kb").textContent).toBe("Columns · 1 hidden");

		const RENAMED = ["idea", "plan", "draft", "revised", "done", "final"];
		const editStages = async (values: readonly string[]): Promise<void> => {
			plugin.app.fileManager._setFrontmatter(FC_PATH, fcSceneWith(values));
			plugin.app.metadataCache.trigger("changed", plugin.app.vault.getFileByPath(FC_PATH));
			await settle();
		};
		await editStages(RENAMED);

		// plan is a list column, shown and empty; A2 still holds outline: an unknown column, shown.
		expect(a.colKeys()).toEqual([...statusKeys(RENAMED), "status:outline", "none"]);
		expect(a.cardsIn("status:plan")).toEqual([]);
		expect(a.cardsIn("status:outline")).toEqual([sceneA(2)]);
		expect(a.col("status:outline").hasAttribute("data-sf-col-unknown")).toBe(true);
		expect(a.col("status:outline").querySelector(".sf-kb-col-nil")).not.toBeNull();
		expect(a.button("kb").textContent).toBe("Columns");
		expect(a.chip()).toBeNull();
		// The stored entry is untouched (stale entries are kept).
		expect(plugin.settings.viewLayouts).toEqual(layouts);

		await editStages(FORGE);
		expect(a.colKeys()).toEqual([...statusKeys(["idea", "draft", "revised", "done", "final"]), "none"]);
		expect(a.button("kb").textContent).toBe("Columns · 1 hidden");
		expect(a.chip()).toBe("1 hidden column, 1 scene");
		expect(plugin.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	}, 30_000);

	// -------------------------------------------------------------------------
	// An outside edit moves a scene into a hidden column (F5-5)
	// -------------------------------------------------------------------------

	it("[F5-5] an outside edit that moves a scene into a hidden column updates the chip, the button and the panel count", async () => {
		const blob: Blob = {
			data: { settings: { viewLayouts: { board: { [SCOPE_A]: { status: { hidden: ["status:outline"] } } } } } } as unknown as StoryForgeData,
		};
		const plugin = await loadPlugin(blob);
		const a = await openPluginAnvil(plugin);
		expect(a.chip()).toBe("1 hidden column, 1 scene");
		a.openPanel("kb");
		expect(a.rowCount("status:outline")).toBe("1");
		expect(a.cardsIn("status:draft")).toEqual([sceneA(3)]);

		outsideEdit(plugin.app, sceneA(3), { status: "outline" });
		await settle();

		expect(a.chip()).toBe("1 hidden column, 2 scenes");
		expect(a.button("kb").textContent).toBe("Columns · 1 hidden");
		expect(a.cardsIn("status:draft")).toEqual([]);
		expect(a.view.contentEl.querySelector(`.sf-kb-card[data-sf-card-path="${sceneA(3)}"]`)).toBeNull();
		a.openPanel("kb");
		expect(a.rowCount("status:outline")).toBe("2");
		expect(plugin.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	}, 30_000);
});

// ---------------------------------------------------------------------------
// Harness 2: a real AnvilView on the journal harness, `layouts` over a plain record
// ---------------------------------------------------------------------------

interface World {
	readonly h: Harness;
	readonly a: Driver;
	readonly record: { value: ViewLayouts };
}

const worlds: AnvilView[] = [];
const caches: OwnedFileClassCache[] = [];

async function openWorld(
	notes: Notes,
	opts: {
		groupBy?: BoardGroupBy; swimlaneBy?: SwimlaneKey; layouts?: ViewLayouts; book?: string;
		/** An fc-scene.md, read by the real FileClass cache: the stage list. Absent → the _forge default. */
		fcScene?: Record<string, unknown>;
	} = {},
): Promise<World> {
	if (opts.fcScene) notes = { ...notes, [FC_PATH]: opts.fcScene };
	const h = setup(notes);
	const files = Object.keys(notes).map((p) => h.app.vault.getFileByPath(p)!);
	wireMetadata(h.app, files);
	const book = opts.book ?? BOOK_A;
	h.app.workspace.getActiveFile = vi.fn(() => h.app.vault.getFileByPath(book));
	const record = { value: opts.layouts ?? {} };
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const fileClasses = opts.fcScene ? createFileClassCache(h.app, () => FC_FOLDER, () => {}) : undefined;
	if (fileClasses) caches.push(fileClasses);
	const view = new AnvilView(leaf, {
		editor: { getDock: () => "bottom", ...(fileClasses ? { fileClasses } : {}) },
		undo: h.journal,
		board: { getGroupBy: () => opts.groupBy ?? "status", onGroupByChange: () => {} },
		timeline: { getSwimlaneBy: () => opts.swimlaneBy ?? "plotline", onSwimlaneByChange: () => {} },
		layouts: { get: () => record.value, set: (next) => { record.value = next; } },
	});
	worlds.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout("kanban");
	return { h, a: driver(view), record };
}

async function closeWorlds(): Promise<void> {
	for (const view of worlds.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	for (const cache of caches.splice(0)) cache.dispose();
	teardownAndCheckUntouched();
}

/** The keys that differ from `before`, per note: the new value, or "<removed>". */
function changes(h: Harness, paths: readonly string[], before: Notes): Notes {
	const out: Notes = {};
	for (const p of paths) {
		const now = h.fm(p);
		const was = before[p]!;
		const diff: Record<string, unknown> = {};
		for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
			if (JSON.stringify(was[k]) === JSON.stringify(now[k])) continue;
			diff[k] = k in now ? now[k] : "<removed>";
		}
		if (Object.keys(diff).length > 0) out[p] = diff;
	}
	return out;
}

const snapshotOf = (h: Harness, paths: readonly string[]): Notes => Object.fromEntries(paths.map((p) => [p, h.fm(p)]));

describe("spec 021 — drops across every column pair under a layout (F2-3, F6-7, F9-2)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		underPointer = null;
		Notice._reset();
	});

	afterEach(async () => {
		await closeWorlds();
		document.body.querySelectorAll(".modal").forEach((m) => m.remove());
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	/** One scene per column; outline holds two at 10 and 11, so a drop before the second renumbers. */
	const M = (n: number): string => `30 Scenes/M${n}.md`;
	const matrixScene = (n: number, fm: Record<string, unknown>): Record<string, unknown> => scene("Book A", `M${n}`, fm);

	interface Matrix {
		readonly name: string;
		readonly groupBy: BoardGroupBy;
		readonly notes: Notes;
		readonly natural: readonly string[];
		/** One scene of each column, by column key (none for "new"). */
		readonly sourceOf: Readonly<Record<string, string>>;
		readonly layout: { order?: string[]; hidden: string[]; collapsed: string[] };
		/** The columns drawn under the layout, in order. */
		readonly drawn: readonly string[];
	}

	const STATUS_MATRIX: Matrix = {
		name: "Status",
		groupBy: "status",
		notes: {
			[BOOK_A]: {},
			[M(1)]: matrixScene(1, { status: "idea", order: 10 }),
			[M(2)]: matrixScene(2, { status: "outline", order: 10 }),
			[M(3)]: matrixScene(3, { status: "outline", order: 11 }),
			[M(4)]: matrixScene(4, { status: "draft", order: 10 }),
			[M(5)]: matrixScene(5, { status: "revised", order: 10 }),
			[M(6)]: matrixScene(6, { status: "done", order: 10 }),
			[M(7)]: matrixScene(7, { status: "final", order: 10 }),
			[M(8)]: matrixScene(8, { order: 10 }),
		},
		natural: [...statusKeys(FORGE), "none"],
		sourceOf: {
			"status:idea": M(1), "status:outline": M(3), "status:draft": M(4), "status:revised": M(5),
			"status:done": M(6), "status:final": M(7), none: M(8),
		},
		// A hidden column in the middle, a collapsed one.
		layout: { hidden: ["status:draft"], collapsed: ["status:done"] },
		drawn: [...statusKeys(["idea", "outline", "revised", "done", "final"]), "none"],
	};

	const ACT_MATRIX: Matrix = {
		name: "Act",
		groupBy: "act",
		notes: {
			[BOOK_A]: {},
			[M(1)]: matrixScene(1, { status: "draft", act: 1, order: 10 }),
			[M(2)]: matrixScene(2, { status: "draft", act: 1, order: 11 }),
			[M(3)]: matrixScene(3, { status: "draft", act: 2, order: 10 }),
			[M(4)]: matrixScene(4, { status: "draft", act: 3, order: 10 }),
			[M(5)]: matrixScene(5, { status: "draft", act: 4, order: 10 }),
			[M(6)]: matrixScene(6, { status: "draft", order: 10 }),
		},
		natural: ["act:1", "act:2", "act:3", "act:4", "new", "none"],
		sourceOf: { "act:1": M(2), "act:2": M(3), "act:3": M(4), "act:4": M(5), none: M(6) },
		// Reordered, a hidden column in the middle, a collapsed one.
		layout: { order: ["act:3", "act:1", "act:2", "act:4"], hidden: ["act:2"], collapsed: ["act:4"] },
		drawn: ["act:3", "act:1", "act:4", "new", "none"],
	};

	const record = (m: Matrix, layout: Matrix["layout"]): ViewLayouts =>
		({ board: { [SCOPE_A]: { [m.groupBy]: layout } } }) as ViewLayouts;

	/**
	 * Where a drop onto `to` lands: the first card of a drawn column with cards (a drop before it),
	 * else the column itself (an append; a strip is one element). A column not in the DOM is a gap
	 * in the board: the pointer is over the board.
	 */
	function dropPoint(a: Driver, to: string, append: boolean): Element {
		const el = a.colOrNull(to);
		if (el === null) return a.boardEl();
		const first = append ? null : el.querySelector(".sf-kb-card");
		return first ?? el;
	}

	/** Drag `from`'s scene onto `to` in a world laid out by `layout`, with `between` run while the card is held. */
	async function dropIn(
		m: Matrix, from: string, to: string, layout: Matrix["layout"] | null, append: boolean,
		between?: (w: World) => void,
	): Promise<{ changed: Notes; drawnAtDrop: boolean; writes: number }> {
		const w = await openWorld(m.notes, { groupBy: m.groupBy, ...(layout ? { layouts: record(m, layout) } : {}) });
		const paths = Object.keys(m.notes);
		const before = snapshotOf(w.h, paths);
		startDrag(w.a.card(m.sourceOf[from]!));
		between?.(w);
		const drawnAtDrop = w.a.colOrNull(to) !== null;
		endDrag(dropPoint(w.a, to, append));
		await vi.runAllTimersAsync();
		const writes = vi.mocked(w.h.app.fileManager.processFrontMatter).mock.calls.length;
		const changed = changes(w.h, paths, before);
		await closeWorlds();
		return { changed, drawnAtDrop, writes };
	}

	/** The keys a drop wrote on the dragged scene, for the hidden-target guard. */
	const targetValue = (m: Matrix, changed: Notes, from: string): unknown => changed[m.sourceOf[from]!]?.[m.groupBy];

	/** The value of column `key` as written into its field, for the hidden-target guard. */
	const valueOf = (m: Matrix, key: string): unknown => {
		const raw = key.slice(m.groupBy.length + 1);
		return m.groupBy === "act" ? Number(raw) : raw;
	};

	for (const m of [STATUS_MATRIX, ACT_MATRIX]) {
		const hiddenKeys = new Set(m.layout.hidden);
		const collapsedKeys = new Set(m.layout.collapsed);
		// A card can only be dragged from a column that draws its cards.
		const sources = Object.keys(m.sourceOf).filter((k) => !hiddenKeys.has(k) && !collapsedKeys.has(k));
		const pairs = sources.flatMap((from) => m.natural.map((to) => [from, to] as const));

		describe(`grouped by ${m.name}`, () => {
			it("draws the laid-out board the matrix assumes", async () => {
				const w = await openWorld(m.notes, { groupBy: m.groupBy, layouts: record(m, m.layout) });
				expect(w.a.colKeys()).toEqual(m.drawn);
				expect(w.a.collapsedCols()).toEqual(m.layout.collapsed);
			});

			it.each(pairs)("%s → %s: never writes into a hidden column; otherwise writes what the natural board writes", async (from, to) => {
				const append = collapsedKeys.has(to);
				const laid = await dropIn(m, from, to, m.layout, append);
				if (hiddenKeys.has(to)) {
					expect(laid.changed).toEqual({});
					expect(laid.writes).toBe(0);
					expect(laid.drawnAtDrop).toBe(false);
					return;
				}
				const natural = await dropIn(m, from, to, null, append);
				expect(laid.changed).toEqual(natural.changed);
				for (const k of m.layout.hidden) expect(targetValue(m, laid.changed, from)).not.toEqual(valueOf(m, k));
			});
		});
	}

	describe("with the layout changed between arm and drop (Status)", () => {
		const m = STATUS_MATRIX;
		const natSources = Object.keys(m.sourceOf);
		// Every column but the card's own can be hidden while it is held.
		const pairs = natSources.flatMap((from) => m.natural.filter((to) => to !== from && to !== "none").map((to) => [from, to] as const));

		it.each(pairs)("%s → %s hidden while held: nothing is written", async (from, to) => {
			const r = await dropIn(m, from, to, null, false, (w) => {
				w.a.openPanel("kb");
				w.a.setChecked(to, false);
			});
			expect(r.drawnAtDrop).toBe(false);
			expect(r.changed).toEqual({});
			expect(r.writes).toBe(0);
		});

		const collapsible = natSources.flatMap((from) => m.natural.filter((to) => to !== from).map((to) => [from, to] as const));

		it.each(collapsible)("%s → %s collapsed while held: writes what an append to the natural column writes", async (from, to) => {
			const r = await dropIn(m, from, to, null, true, (w) => { w.a.toggleCollapse(to); });
			expect(r.drawnAtDrop).toBe(true);
			const natural = await dropIn(m, from, to, null, true);
			expect(r.changed).toEqual(natural.changed);
		});

		const laidSources = natSources.filter((k) => k !== "status:draft" && k !== "status:done");

		it.each(laidSources)("%s → status:draft shown while held: the strategy armed under the layout still refuses it", async (from) => {
			const r = await dropIn(m, from, "status:draft", m.layout, false, (w) => {
				w.a.openPanel("kb");
				w.a.setChecked("status:draft", true);
			});
			expect(r.drawnAtDrop).toBe(true);
			expect(r.changed).toEqual({});
		});
	});

	describe("refused columns: an unknown stage after a rename (W2, W5)", () => {
		const m = STATUS_MATRIX;
		// outline renamed to plan in fc-scene.md: M2 and M3 still hold outline, an unknown column.
		const RENAMED = ["idea", "plan", "draft", "revised", "done", "final"];
		const UNKNOWN = "status:outline";
		const sources = ["status:idea", "status:draft", "status:revised", "status:done", "status:final", "none"];
		const collapsedUnknown = { hidden: [], collapsed: [`unknown:${UNKNOWN}`] };

		async function dropOnUnknown(from: string, layout: Matrix["layout"] | null, to = UNKNOWN): Promise<{ changed: Notes; el: Element }> {
			const w = await openWorld(m.notes, { fcScene: fcSceneWith(RENAMED), ...(layout ? { layouts: record(m, layout) } : {}) });
			const paths = Object.keys(m.notes);
			const before = snapshotOf(w.h, paths);
			const el = w.a.col(to);
			drag(w.a.card(m.sourceOf[from]!), el);
			await vi.runAllTimersAsync();
			const changed = changes(w.h, paths, before);
			await closeWorlds();
			return { changed, el };
		}

		it("draws outline as an unknown column after plan, and as an unknown strip when collapsed", async () => {
			const w = await openWorld(m.notes, { fcScene: fcSceneWith(RENAMED) });
			expect(w.a.colKeys()).toEqual([...statusKeys(RENAMED), UNKNOWN, "none"]);
			expect(w.a.col(UNKNOWN).hasAttribute("data-sf-col-unknown")).toBe(true);
			await closeWorlds();
			const c = await openWorld(m.notes, { fcScene: fcSceneWith(RENAMED), layouts: record(m, collapsedUnknown) });
			expect(c.a.collapsedCols()).toEqual([UNKNOWN]);
			expect(c.a.col(UNKNOWN).hasAttribute("data-sf-col-unknown")).toBe(true);
		});

		it.each(sources)("%s → the expanded unknown column writes nothing", async (from) => {
			expect((await dropOnUnknown(from, null)).changed).toEqual({});
		});

		it.each(sources)("%s → the collapsed unknown strip writes nothing", async (from) => {
			expect((await dropOnUnknown(from, collapsedUnknown)).changed).toEqual({});
		});

		it("control: the same drag onto the list column plan writes plan", async () => {
			const { changed } = await dropOnUnknown("status:idea", null, "status:plan");
			expect(changed[m.sourceOf["status:idea"]!]).toMatchObject({ status: "plan" });
		});

		// The DOM attribute refuses both drawn forms on its own; the model-side refusal shows when the
		// two disagree: the card was armed while outline was unknown, and the list is restored while it
		// is held, so the redrawn outline column carries no attribute (SDD W2: the strategy's columns
		// are frozen at render).
		it.each(sources)("%s → outline restored to the list while held: the strategy armed with it unknown refuses it", async (from) => {
			const w = await openWorld(m.notes, { fcScene: fcSceneWith(RENAMED) });
			const paths = Object.keys(m.notes);
			const before = snapshotOf(w.h, paths);
			startDrag(w.a.card(m.sourceOf[from]!));
			w.h.outsideEdit(FC_PATH, { fields: fcSceneWith(FORGE).fields });
			w.h.app.metadataCache.trigger("changed", w.h.app.vault.getFileByPath(FC_PATH));
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
			expect(w.a.colKeys()).toEqual([...statusKeys(FORGE), "none"]);
			expect(w.a.col(UNKNOWN).hasAttribute("data-sf-col-unknown")).toBe(false);
			endDrag(w.a.col(UNKNOWN));
			await vi.runAllTimersAsync();
			expect(changes(w.h, paths, before)).toEqual({});
		});
	});
});

// ---------------------------------------------------------------------------
// Default parity (CON-6)
// ---------------------------------------------------------------------------

/**
 * The parity fixture. With an empty record every view must draw what the pre-spec bundle drew,
 * except CON-6's additions (and the decision-logged "Group swimlanes by" label, spec README
 * 2026-12-29 T5.2).
 */
const PARITY: Notes = {
	[BOOK_A]: {},
	[ADA]: { type: "character" },
	[BO]: { type: "character" },
	[ARC]: { type: "plotline" },
	[sceneA(1)]: scene("Book A", "A1", { status: "idea", act: 1, chapter: "1", order: 10, pov: "[[Ada]]", characters: ["[[Ada]]", "[[Bo]]"], plotlines: ["[[Arc]]"] }),
	[sceneA(2)]: scene("Book A", "A2", { status: "outline", act: 1, chapter: "2", order: 20, pov: "[[Bo]]", characters: ["[[Bo]]"], plotlines: ["[[Arc]]", "[[Ghost]]"] }),
	[sceneA(3)]: scene("Book A", "A3", { status: "draft", act: 2, chapter: "3", order: 30, location: "[[Old Mill]]", characters: [], plotlines: [] }),
	[sceneA(4)]: scene("Book A", "A4", { status: "done", act: 3, order: 40, pov: "[[Ada]]", characters: ["[[Ada]]"], plotlines: ["[[Ghost]]"] }),
	[sceneA(5)]: scene("Book A", "A5", { act: 2, order: 50 }),
};

/** The CON-6 additions, removed before the comparison. */
const ADDITIONS = [
	".sf-ws-layout-btn", // the layout button in each bar
	".sf-ws-pgbar", ".sf-ws-plbar", // the two new bars
	".sf-kb-col-tools", // the Board header's collapse chevron and "…" button
	'option[value="character"]', // the Character option in the swimlane picker
	".sf-ws-tlkey-label", // decision log T5.2: the visible "Group swimlanes by" label …
].join(", ");

/** The DOM of `el` without the additions; the swimlane select loses its name (… which now names it). */
function withoutAdditions(el: Element): string {
	const copy = el.cloneNode(true) as Element;
	copy.querySelectorAll(ADDITIONS).forEach((x) => x.remove());
	copy.querySelectorAll("select.sf-ws-tlkey-select").forEach((s) => { s.removeAttribute("aria-label"); s.removeAttribute("aria-labelledby"); });
	// Label ids come from a module-wide sequence, so they depend on how many Anvils ran before.
	return copy.innerHTML.replace(/(id|aria-labelledby)="([a-z-]+?)-\d+"/g, '$1="$2-#"');
}

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

interface ParityCase {
	readonly name: string;
	readonly tab: AnvilLayout;
	readonly groupBy: BoardGroupBy;
	readonly swimlane: SwimlaneKey | null;
}

/**
 * SHA-256 of the head and body DOM the pre-spec bundle draws for PARITY. Derivation:
 *
 *   1. `git archive cf39b5c` (the commit before spec 021 code) into a temp dir, node_modules
 *      symlinked, dist/*.json copied in;
 *   2. this file copied in unchanged except for the assertion below, which instead appends the
 *      digests to a file; the 11 PARITY_CASES run there against the pre-spec src/ with the same
 *      fixture and the same AnvilView set-up;
 *   3. each `.sf-ws-head` / `.sf-ws-body` goes through `withoutAdditions` and then sha256, so the
 *      pre-spec DOM gets the same normalisation as HEAD (nothing to strip there; label ids and the
 *      swimlane select's name normalised alike).
 *
 * `node scripts/parity-digests.mjs [<ref>]` does exactly that and prints this object (not part of
 * `npm test`). The full strings were also compared against HEAD once; a digest keeps this file
 * free of a 66 KB snapshot. A deliberate DOM change in a later spec re-derives them from its own
 * pre-spec commit and says so in its decision log.
 */
const PRE_SPEC: Record<string, { head: string; body: string }> = {
	"board-status": {
		head: "fb36d75a69f0a9908c4a6cb26f931efb6da4f456cf187d16773f7de6d0ee0826",
		body: "4d0ec0115d174f2ba7b59f447c5e51b5653a3bff897e35cef4be1b9048274cb4",
	},
	"board-act": {
		head: "fb36d75a69f0a9908c4a6cb26f931efb6da4f456cf187d16773f7de6d0ee0826",
		body: "8f34e14ad093bb5042ff59b0e5e569076df737f57d6a0ab2706cb38a1091fb1e",
	},
	"board-chapter": {
		head: "fb36d75a69f0a9908c4a6cb26f931efb6da4f456cf187d16773f7de6d0ee0826",
		body: "313cbdd9ba1d0a7b9ab8bd484d2b8fe521af99c72d4d3e2e06a2e86cc3a9029f",
	},
	"board-pov": {
		head: "fb36d75a69f0a9908c4a6cb26f931efb6da4f456cf187d16773f7de6d0ee0826",
		body: "c4505b492cb8f41a831830996a6829bedd81c489c733794b1a3164fc4a788525",
	},
	"board-location": {
		head: "fb36d75a69f0a9908c4a6cb26f931efb6da4f456cf187d16773f7de6d0ee0826",
		body: "baed6321a19c2ae6011d1f2c7ab7b46b6081abf8acf4d1915734a823ffd9b34c",
	},
	"timeline-rail": {
		head: "8cfb0cc67d74b6c854cf7dd6e718d78d115df531840a435e53ff400e572ae456",
		body: "d1908c5eeb774e7927780ad949e305a9d6e435691791b0725400e82e9920a2af",
	},
	"timeline-swim-plotline": {
		head: "4e757a46dc08c71e9cea9fa40ed20c5dc6d5baf1fe657bfef2a755e34dc675bb",
		body: "f612923e2a541d985a9746340e9fe26ed9902520d6e29812cc92748b4f9c8c33",
	},
	"timeline-swim-pov": {
		head: "4e757a46dc08c71e9cea9fa40ed20c5dc6d5baf1fe657bfef2a755e34dc675bb",
		body: "cffaabdeac56860aed253e2eaf22006e9fb20981612fe5a118f535e27bb5b934",
	},
	"timeline-swim-location": {
		head: "4e757a46dc08c71e9cea9fa40ed20c5dc6d5baf1fe657bfef2a755e34dc675bb",
		body: "565e77653c41134f857639f0fd8da21c75004356f8e1d49225a9f9bb175893db",
	},
	"plotgrid": {
		head: "8a6346e19d2d71cd710c71281888873b4e4753a7d70f295ae64935724d4891c6",
		body: "053028777e0a700de8f03bffc86709c774efe113a4d381f2ee6041c3b25d1d6c",
	},
	"plotlines": {
		head: "b8affb0dff696c060754c94c19a7553a48fb2b2a5467ec05d6630f053df3da5f",
		body: "6689144bedae5fff4f89aa8896252042b0d841be817e5436f2e91ed39863f158",
	},
};

const PARITY_CASES: readonly ParityCase[] = [
	{ name: "board-status", tab: "kanban", groupBy: "status", swimlane: null },
	{ name: "board-act", tab: "kanban", groupBy: "act", swimlane: null },
	{ name: "board-chapter", tab: "kanban", groupBy: "chapter", swimlane: null },
	{ name: "board-pov", tab: "kanban", groupBy: "pov", swimlane: null },
	{ name: "board-location", tab: "kanban", groupBy: "location", swimlane: null },
	{ name: "timeline-rail", tab: "timeline", groupBy: "status", swimlane: null },
	{ name: "timeline-swim-plotline", tab: "timeline", groupBy: "status", swimlane: "plotline" },
	{ name: "timeline-swim-pov", tab: "timeline", groupBy: "status", swimlane: "pov" },
	{ name: "timeline-swim-location", tab: "timeline", groupBy: "status", swimlane: "location" },
	{ name: "plotgrid", tab: "plotgrid", groupBy: "status", swimlane: null },
	{ name: "plotlines", tab: "plotlines", groupBy: "status", swimlane: null },
];

describe("spec 021 — default parity with an empty record (CON-6)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		Notice._reset();
	});

	afterEach(async () => {
		await closeWorlds();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	async function render(c: ParityCase): Promise<World> {
		const w = await openWorld(PARITY, { groupBy: c.groupBy, swimlaneBy: c.swimlane ?? "plotline" });
		w.a.tab(c.tab);
		if (c.swimlane !== null) w.a.mode("swimlane");
		return w;
	}

	it.each(PARITY_CASES)("$name draws the pre-spec DOM, apart from the listed additions", async (c) => {
		const w = await render(c);
		const ce = w.a.view.contentEl;
		const head = withoutAdditions(ce.querySelector(".sf-ws-head")!);
		const body = withoutAdditions(ce.querySelector(".sf-ws-body")!);
		expect({ head: sha256(head), body: sha256(body) }, `${c.name}\nhead: ${head}\nbody: ${body}`).toEqual(PRE_SPEC[c.name]);
	});

	it.each(PARITY_CASES)("$name carries exactly the listed additions", async (c) => {
		const w = await render(c);
		const ce = w.a.view.contentEl;
		const shown = (sel: string): HTMLElement[] =>
			[...ce.querySelectorAll<HTMLElement>(`.sf-ws-head ${sel}`)].filter((e) => e.closest("[class$='bar--hidden'], [class*='bar--hidden ']") === null);
		// One layout button, in the bar of the tab shown; none in Timeline Rail mode (F1-1).
		const expectedBar = { kanban: "kb", timeline: c.swimlane === null ? null : "tl", plotgrid: "pg", plotlines: "pl" }[c.tab as "kanban"];
		expect(shown(".sf-ws-layout-btn").map((b) => b.closest("[class*='sf-ws-'][class*='bar']")!.classList[0])).toEqual(
			expectedBar === null ? [] : [`sf-ws-${expectedBar}bar`],
		);
		for (const b of ce.querySelectorAll(".sf-ws-layout-btn")) expect(b.textContent).toMatch(/^(Columns|Lanes|Groups)$/);
		expect(ce.querySelectorAll(".sf-ws-head .sf-ws-pgbar")).toHaveLength(1);
		expect(ce.querySelectorAll(".sf-ws-head .sf-ws-plbar")).toHaveLength(1);
		expect(ce.querySelectorAll('.sf-ws-tlbar option[value="character"]')).toHaveLength(1);
		// Board: every column but "+ New" has the chevron and "…"; nothing hidden, collapsed or chipped.
		const cols = [...ce.querySelectorAll<HTMLElement>(".sf-ws-body .sf-kb-col")];
		for (const col of cols) {
			const tools = [...col.querySelectorAll(".sf-kb-col-tools > *")].map((t) => t.className.split(" ").find((k) => k.startsWith("sf-kb-col-tool--")));
			expect(tools).toEqual(col.getAttribute("data-sf-col-key") === "new" ? [] : ["sf-kb-col-tool--collapse", "sf-kb-col-tool--menu"]);
		}
		expect(ce.querySelectorAll(".sf-kb-col--collapsed, .sf-kb-hidden-chip, .sf-lp-note")).toHaveLength(0);
	});
});

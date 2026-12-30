/**
 * main.viewLayouts.test.ts — spec 021 T5.4 (F4, F7-7, F9-1, F12).
 *
 * The construction site for the saved view layouts: the `layouts` options `main.ts` passes to
 * the AnvilView it builds (a copy of the `board`/`timeline` options), `_saveLayouts` with its
 * one-Notice-per-run-of-failures flag, and `resetViewLayouts`, which the settings row calls. The
 * plugin's own Anvil is driven through its DOM; data.json is a real, persisting blob.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-5.md — T5.4
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Integration Points, Error Handling, Runtime View W6
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	App,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	createMockTagCache,
	type CachedMetadata,
	type TFile,
} from "obsidian";
import { WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { AnvilLayout, AnvilView } from "anvil/AnvilView";
import type { UndoJournal } from "undo/undoJournal";
import type { ViewLayouts } from "workspace/viewLayout";
import type { StoryForgeData } from "store/types";

type Plugin = InstanceType<typeof import("main").default>;

async function makePlugin(blob: { data: StoryForgeData }): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const plugin = new StoryForgePlugin(new App()) as Plugin;
	plugin.loadData.mockImplementation(async () => structuredClone(blob.data));
	plugin.saveData.mockImplementation(async (d: unknown) => { blob.data = structuredClone(d as StoryForgeData); });
	return plugin;
}

const withSettings = (settings: Record<string, unknown>): { data: StoryForgeData } =>
	({ data: { settings } as unknown as StoryForgeData });

const storedSettings = (blob: { data: StoryForgeData }): Record<string, unknown> =>
	(blob.data.settings ?? {}) as unknown as Record<string, unknown>;

// ---------------------------------------------------------------------------
// Fixture: a book (the active note) with three scenes.
//   Scene 1: outline · act 1 · Alpha   Scene 2: draft · act 2 · Beta   Scene 3: draft · act 3 · —
// Alpha and Beta have no notes, so they are unresolved plotlines.
// ---------------------------------------------------------------------------

const BOOK_PATH = "20 Planning/Book.md";
const SCOPE = `book:${BOOK_PATH}`;
const book = createMockTFile({ basename: "Book", path: BOOK_PATH });
const SCENES: Array<{ status: string; act: number; plotlines: string[] }> = [
	{ status: "outline", act: 1, plotlines: ["Alpha"] },
	{ status: "draft", act: 2, plotlines: ["Beta"] },
	{ status: "draft", act: 3, plotlines: [] },
];
const sceneFiles = SCENES.map((_, i) => createMockTFile({ basename: `Scene ${i + 1}`, path: `30 Scenes/Scene ${i + 1}.md` }));

function seedVault(app: App): void {
	const caches = new Map<TFile, CachedMetadata>([
		[book, createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")] })],
		...sceneFiles.map((f, i): [TFile, CachedMetadata] => {
			const s = SCENES[i]!;
			return [f, createMockCachedMetadata({
				tags: [createMockTagCache("#manuscript/scene")],
				frontmatter: { type: "scene", title: f.basename, status: s.status, act: s.act, order: (i + 1) * 10, plotlines: s.plotlines },
				frontmatterLinks: [
					createMockFrontmatterLink("book", "Book"),
					...s.plotlines.map((p, n) => createMockFrontmatterLink(`plotlines.${n}`, p)),
				],
			})];
		}),
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => (l === "Book" ? book : null));
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => [book, ...sceneFiles].find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, ...sceneFiles]);
	app.metadataCache.resolvedLinks = Object.fromEntries(sceneFiles.map((f) => [f.path, { [BOOK_PATH]: 1 }]));
	app.workspace.getActiveFile = vi.fn(() => book);
}

// ---------------------------------------------------------------------------
// The plugin's own Anvil, driven through its DOM
// ---------------------------------------------------------------------------

interface Anvil {
	readonly view: AnvilView;
	tab(layout: AnvilLayout): void;
	/** Opens the layout panel of the shown bar (`kb`, `tl`, `pg`, `pl`). */
	openPanel(bar: "kb" | "tl" | "pg" | "pl"): void;
	setChecked(key: string, shown: boolean): void;
	showAll(): void;
	resetLayout(): void;
	moveDown(key: string): void;
	pickGroupBy(value: string): void;
	toggleCollapse(key: string): void;
	expandStrip(key: string): void;
	toggleSection(key: string): void;
	colKeys(): string[];
	collapsedCols(): string[];
	/** Section heads drawn (Rail acts, Plotlines groups): key → expanded. */
	sections(): Record<string, boolean>;
}

const opened: AnvilView[] = [];

async function openAnvil(plugin: Plugin, layout: AnvilLayout = "kanban"): Promise<Anvil> {
	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === WORKSPACE_VIEW_TYPE);
	if (!call) throw new Error("WORKSPACE_VIEW_TYPE was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = plugin.app;
	const view = (call[1] as (leaf: WorkspaceLeaf) => AnvilView)(leaf);
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout(layout);
	const ce = view.contentEl;
	const q = <T extends Element>(sel: string): T => {
		const el = ce.querySelector<T>(sel);
		if (!el) throw new Error(`no ${sel}`);
		return el;
	};
	const click = (el: Element): void => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); };
	const row = (key: string): HTMLElement => q<HTMLElement>(`.sf-lp-row[data-key="${key}"]`);
	const col = (key: string): HTMLElement => q<HTMLElement>(`.sf-kb-col[data-sf-col-key="${key}"]`);
	return {
		view,
		tab: (l) => { view.setLayout(l); },
		openPanel: (bar) => { q<HTMLButtonElement>(`.sf-ws-head .sf-ws-${bar}bar button.sf-ws-layout-btn`).click(); },
		setChecked: (key, shown) => {
			const c = row(key).querySelector<HTMLInputElement>("input.sf-lp-check")!;
			c.checked = shown;
			c.dispatchEvent(new Event("change", { bubbles: true }));
		},
		showAll: () => { q<HTMLButtonElement>(".sf-lp .sf-lp-show-all").click(); },
		resetLayout: () => { q<HTMLButtonElement>(".sf-lp .sf-lp-reset").click(); },
		moveDown: (key) => { row(key).querySelector<HTMLButtonElement>(".sf-lp-down")!.click(); },
		pickGroupBy: (value) => {
			const s = q<HTMLSelectElement>(".sf-ws-kbbar select");
			s.value = value;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		},
		toggleCollapse: (key) => { col(key).querySelector<HTMLButtonElement>(".sf-kb-col-tool--collapse")!.click(); },
		expandStrip: (key) => { col(key).click(); },
		toggleSection: (key) => { click(q(`.sf-ws-body .sf-sec-head[data-sf-group-key="${key}"]`)); },
		colKeys: () => [...ce.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		collapsedCols: () => [...ce.querySelectorAll(".sf-kb-col.sf-kb-col--collapsed")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		sections: () => Object.fromEntries(
			[...ce.querySelectorAll(".sf-ws-body .sf-sec-head[data-sf-group-key]")]
				.map((e) => [e.getAttribute("data-sf-group-key") ?? "", e.getAttribute("aria-expanded") === "true"]),
		),
	};
}

/** Make `views` the open Anvil leaves, beside one leaf whose view is not (yet) an AnvilView. */
function openLeaves(plugin: Plugin, views: AnvilView[]): void {
	vi.mocked(plugin.app.workspace.getLeavesOfType).mockImplementation((type: string) =>
		type === WORKSPACE_VIEW_TYPE
			? [...views.map((view) => ({ view })), { view: {} }] as unknown as WorkspaceLeaf[]
			: []);
}

const boardRecord = (byGrouping: Record<string, unknown>): ViewLayouts => ({ board: { [SCOPE]: byGrouping } }) as ViewLayouts;

const SAVE_FAILED = "Couldn't save the view layout. It shows now and is lost when Obsidian restarts.";
const notices = (): string[] => Notice._instances.map((n) => String(n._message));

/** Let the fire-and-forget layout save (or its rejection) settle. */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { Notice._reset(); });

afterEach(async () => {
	for (const view of opened.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Persistence (F4-1, F4-5, F7-7)
// ---------------------------------------------------------------------------

describe("main.ts — the layouts wiring (spec 021 T5.4)", () => {
	it("layouts.get reads the live settings.viewLayouts on every render", async () => {
		const plugin = await makePlugin({ data: {} as StoryForgeData });
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin);
		expect(a.colKeys()).toContain("status:outline");

		plugin.settings = { ...plugin.settings, viewLayouts: boardRecord({ status: { hidden: ["status:outline"] } }) };
		a.tab("kanban");

		expect(a.colKeys()).not.toContain("status:outline");
	});

	it("layouts.set replaces settings.viewLayouts and saves it through dataFile.update, not saveSettings", async () => {
		const blob = { data: {} as StoryForgeData };
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin);
		const update = vi.spyOn(plugin.dataFile, "update");
		const save = vi.spyOn(plugin, "saveSettings");
		const before = plugin.settings;

		a.openPanel("kb");
		a.setChecked("status:outline", false);
		await flush();

		const expected = boardRecord({ status: { hidden: ["status:outline"] } });
		expect(plugin.settings.viewLayouts).toEqual(expected);
		expect(plugin.settings).not.toBe(before);
		expect(update).toHaveBeenCalledTimes(1);
		expect(save).not.toHaveBeenCalled();
		expect(storedSettings(blob).viewLayouts).toEqual(expected);
	});

	it("a reload restores every view and grouping, Rail and Plotlines collapse included (F4-1, F7-7)", async () => {
		const blob = { data: {} as StoryForgeData };
		const first = await makePlugin(blob);
		seedVault(first.app);
		await first.onload();
		const a = await openAnvil(first);
		// Only layouts.set may carry a layout to data.json: a Group by pick would save the whole
		// settings object too, so the grouping is switched in memory and no other save may run.
		const saveSettings = vi.spyOn(first, "saveSettings");
		a.openPanel("kb");
		a.setChecked("status:outline", false);
		a.toggleCollapse("status:draft");
		first.settings = { ...first.settings, boardGroupBy: { [SCOPE]: "act" } };
		a.tab("kanban");
		a.openPanel("kb");
		a.moveDown("act:1");
		a.toggleCollapse("act:3");
		a.tab("timeline");
		a.toggleSection("act:2");
		a.tab("plotgrid");
		a.openPanel("pg");
		a.setChecked("unresolved:Beta", false);
		a.tab("plotlines");
		a.toggleSection("unresolved:Alpha");
		await flush();
		expect(saveSettings).not.toHaveBeenCalled();
		const saved = first.settings.viewLayouts;
		expect(Object.keys(saved).sort()).toEqual(["board", "plotgrid", "plotlines", "timeline"]);
		expect(Object.keys(saved.board?.[SCOPE] ?? {}).sort()).toEqual(["act", "status"]);
		first._runCleanup();
		await flush();

		const second = await makePlugin(blob);
		seedVault(second.app);
		await second.onload();
		expect(second.settings.viewLayouts).toEqual(saved);
		const b = await openAnvil(second, "kanban");
		expect(b.colKeys()).toEqual(["act:2", "act:1", "act:3", "new", "none"]);
		expect(b.collapsedCols()).toEqual(["act:3"]);
		b.pickGroupBy("status");
		expect(b.colKeys()).not.toContain("status:outline");
		expect(b.collapsedCols()).toEqual(["status:draft"]);
		b.tab("timeline");
		expect(b.sections()["act:2"]).toBe(false);
		b.tab("plotlines");
		expect(b.sections()["unresolved:Alpha"]).toBe(false);
	});

	it("a layout back to its default leaves no key in data.json (F4-5)", async () => {
		const blob = { data: {} as StoryForgeData };
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin);
		a.openPanel("kb");
		a.setChecked("status:outline", false);
		a.setChecked("status:outline", true);
		a.toggleCollapse("status:draft");
		a.expandStrip("status:draft");
		await flush();

		expect(storedSettings(blob).viewLayouts).toEqual({});
	});
});

// ---------------------------------------------------------------------------
// A rejected save (F4-10, SDD Error Handling)
// ---------------------------------------------------------------------------

describe("main.ts — a rejected layout save (spec 021 T5.4, F4-10)", () => {
	it("warns, shows one Notice per run of failures, and keeps the in-memory layout", async () => {
		const plugin = await makePlugin({ data: {} as StoryForgeData });
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const err = new Error("disk full");
		plugin.saveData.mockRejectedValue(err);

		a.openPanel("kb");
		a.setChecked("status:outline", false);
		await flush();

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith("[StoryForge] Couldn't save the view layout.", err);
		expect(notices()).toEqual([SAVE_FAILED]);
		expect(plugin.settings.viewLayouts).toEqual(boardRecord({ status: { hidden: ["status:outline"] } }));
		expect(a.colKeys()).not.toContain("status:outline");

		a.setChecked("status:idea", false);
		await flush();
		expect(warn).toHaveBeenCalledTimes(2);
		expect(notices()).toEqual([SAVE_FAILED]);
		expect(a.colKeys()).not.toContain("status:idea");
	});

	it("a good save ends the run: the next failure shows a Notice again", async () => {
		const plugin = await makePlugin({ data: {} as StoryForgeData });
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin);
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const ok = plugin.saveData.getMockImplementation()!;
		plugin.saveData.mockRejectedValue(new Error("disk full"));
		a.openPanel("kb");
		a.setChecked("status:outline", false);
		await flush();
		expect(notices()).toHaveLength(1);

		plugin.saveData.mockImplementation(ok);
		a.setChecked("status:outline", true);
		await flush();
		expect(notices()).toHaveLength(1);

		plugin.saveData.mockRejectedValue(new Error("disk full"));
		a.setChecked("status:idea", false);
		await flush();
		expect(notices()).toEqual([SAVE_FAILED, SAVE_FAILED]);
	});
});

// ---------------------------------------------------------------------------
// Display only (F9-1)
// ---------------------------------------------------------------------------

describe("main.ts — layout actions are display only (spec 021 T5.4, F9-1)", () => {
	it("hide, show, move, collapse, expand, Show all, Reset layout and Reset all write no note and leave undo alone", async () => {
		// Act grouping: every column can be hidden, moved and collapsed.
		const blob = withSettings({ boardGroupBy: { [SCOPE]: "act" } });
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		await plugin.saveSettings();
		const baseline = structuredClone(blob.data);
		const a = await openAnvil(plugin);
		openLeaves(plugin, [a.view]);
		const journal = (a.view as unknown as { _undo: UndoJournal })._undo;
		const peek = journal.peek();
		const openGroup = vi.spyOn(journal, "openGroup");
		const pfm = vi.mocked(plugin.app.fileManager.processFrontMatter);
		const modify = vi.mocked(plugin.app.vault.modify);
		pfm.mockClear();
		modify.mockClear();

		/** The in-memory record after a step, and the stored one once the save settled. */
		const expectLayout = async (act: Record<string, unknown> | null): Promise<void> => {
			const expected = act === null ? {} : boardRecord({ act });
			expect(plugin.settings.viewLayouts).toEqual(expected);
			await flush();
			expect(storedSettings(blob).viewLayouts).toEqual(expected);
		};

		a.openPanel("kb");
		a.setChecked("act:2", false);
		await expectLayout({ hidden: ["act:2"] });
		a.setChecked("act:2", true);
		await expectLayout(null);
		a.setChecked("act:3", false);
		await expectLayout({ hidden: ["act:3"] });
		a.showAll();
		await expectLayout(null);
		a.moveDown("act:1");
		await expectLayout({ order: ["act:2", "act:1", "act:3"] });
		a.resetLayout();
		await expectLayout(null);
		a.toggleCollapse("act:3");
		await expectLayout({ collapsed: ["act:3"] });
		a.expandStrip("act:3");
		await expectLayout(null);
		a.moveDown("act:1");
		await expectLayout({ order: ["act:2", "act:1", "act:3"] });
		await plugin.resetViewLayouts();
		await expectLayout(null);

		expect(pfm).not.toHaveBeenCalled();
		expect(modify).not.toHaveBeenCalled();
		expect(openGroup).not.toHaveBeenCalled();
		expect(journal.peek()).toEqual(peek);
		const withoutLayouts = (d: StoryForgeData): unknown => {
			const { viewLayouts: _layouts, ...rest } = (d.settings ?? {}) as unknown as Record<string, unknown>;
			return { ...d, settings: rest };
		};
		expect(withoutLayouts(blob.data)).toEqual(withoutLayouts(baseline));
	});
});

// ---------------------------------------------------------------------------
// Reset all (F12-1, F12-3, Runtime View W6)
// ---------------------------------------------------------------------------

describe("main.ts — resetViewLayouts (spec 021 T5.4, F12)", () => {
	const SETTINGS = {
		viewLayouts: {
			board: { [SCOPE]: { status: { hidden: ["status:outline"] } } },
			timeline: { [SCOPE]: { rail: { collapsed: ["act:2"] } } },
		},
		boardGroupBy: { [SCOPE]: "act" },
		timelineSwimlaneBy: { [SCOPE]: "pov" },
		writtenFrom: "done",
	};

	it("empties the record, saves, refreshes every open Anvil, keeps the grouping choices", async () => {
		const blob = withSettings(structuredClone(SETTINGS));
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin, "timeline");
		const b = await openAnvil(plugin, "timeline");
		openLeaves(plugin, [a.view, b.view]);
		const refreshA = vi.spyOn(a.view, "refreshLayouts");
		const refreshB = vi.spyOn(b.view, "refreshLayouts");
		expect(a.sections()["act:2"]).toBe(false);

		await plugin.resetViewLayouts();

		expect(plugin.settings.viewLayouts).toEqual({});
		expect(storedSettings(blob).viewLayouts).toEqual({});
		expect(refreshA).toHaveBeenCalledTimes(1);
		expect(refreshB).toHaveBeenCalledTimes(1);
		expect(a.sections()["act:2"]).toBe(true);
		expect(b.sections()["act:2"]).toBe(true);
		for (const s of [plugin.settings as unknown as Record<string, unknown>, storedSettings(blob)]) {
			expect(s.boardGroupBy).toEqual(SETTINGS.boardGroupBy);
			expect(s.timelineSwimlaneBy).toEqual(SETTINGS.timelineSwimlaneBy);
			expect(s.writtenFrom).toBe("done");
		}
		expect(plugin.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("a rejected save still refreshes the Anvils from the emptied record and shows the Notice", async () => {
		const plugin = await makePlugin(withSettings(structuredClone(SETTINGS)));
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openAnvil(plugin, "timeline");
		openLeaves(plugin, [a.view]);
		vi.spyOn(console, "warn").mockImplementation(() => {});
		plugin.saveData.mockRejectedValue(new Error("disk full"));

		await plugin.resetViewLayouts();

		expect(plugin.settings.viewLayouts).toEqual({});
		expect(a.sections()["act:2"]).toBe(true);
		expect(notices()).toEqual([SAVE_FAILED]);
	});
});

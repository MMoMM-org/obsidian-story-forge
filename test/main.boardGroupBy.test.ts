/**
 * main.boardGroupBy.test.ts — T3.1 (spec 019-kanban-group-by, Phase 3).
 *
 * The **construction site** for the Board grouping's persistence (ADR-5): the
 * `board` options `main.ts` passes to the AnvilView it builds. A replica of the
 * getter/callback pair in a unit test cannot prove that the grouping lands in
 * `PluginSettings.boardGroupBy` and survives a reload, so this file drives the
 * view the plugin's own `registerView` factory returns.
 *
 * The view is opened and driven through its real Board bar (T3.2): the active note
 * picks the scope, a select change stores the grouping, and the select reads it back.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-3.md — T3.1
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — Data Storage Changes, ADR-5
 */

import { describe, it, expect, vi } from "vitest";
import { App, WorkspaceLeaf, createMockCachedMetadata, createMockTFile, createMockTagCache, type TFile } from "obsidian";
import { WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { AnvilView } from "anvil/AnvilView";
import type { BoardGroupBy } from "workspace/boardGrouping";
import type { StoryForgeData } from "store/types";

type Plugin = InstanceType<typeof import("main").default>;

/** A plugin whose data.json is a real, persisting blob — what survives between loads. */
async function makePersistentPlugin(blob: { data: StoryForgeData }): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const plugin = new StoryForgePlugin(new App()) as Plugin;
	plugin.loadData.mockImplementation(async () => structuredClone(blob.data));
	plugin.saveData.mockImplementation(async (d: unknown) => { blob.data = structuredClone(d as StoryForgeData); });
	return plugin;
}

/** The AnvilView the plugin's own registerView factory builds. */
function buildAnvil(plugin: Plugin): AnvilView {
	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === WORKSPACE_VIEW_TYPE);
	if (!call) throw new Error("WORKSPACE_VIEW_TYPE was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = plugin.app;
	return (call[1] as (leaf: WorkspaceLeaf) => AnvilView)(leaf);
}

const BOOK_FILE = createMockTFile({ path: "10 Books/The Dying Light.md", basename: "The Dying Light" });
const PLOTLINE_FILE = createMockTFile({ path: "20 Plotlines/Heist.md", basename: "Heist" });
const TAG_OF = new Map<TFile, string>([[BOOK_FILE, "#planning/book"], [PLOTLINE_FILE, "#planning/plotline"]]);

/** The Board bar of an opened Anvil; `scope(file)` makes `file` the active note and re-renders. */
interface Bar {
	scope(file: TFile | null): void;
	get(): string;
	pick(groupBy: BoardGroupBy): void;
}

async function openBar(plugin: Plugin): Promise<Bar> {
	const app = plugin.app;
	app.metadataCache.getFileCache.mockImplementation((f: TFile) => {
		const tag = TAG_OF.get(f);
		return tag === undefined ? null : createMockCachedMetadata({ tags: [createMockTagCache(tag)] });
	});
	app.vault.getMarkdownFiles.mockReturnValue([BOOK_FILE, PLOTLINE_FILE]);
	const view = buildAnvil(plugin);
	await view.onOpen();
	view.setLayout("kanban");
	const select = (): HTMLSelectElement => {
		const el = view.contentEl.querySelector<HTMLSelectElement>(".sf-ws-kbbar select");
		if (!el) throw new Error("no Board bar");
		return el;
	};
	return {
		scope: (file) => {
			app.workspace.getActiveFile.mockReturnValue(file);
			view.setLayout("kanban");
		},
		get: () => select().value,
		pick: (groupBy) => {
			select().value = groupBy;
			select().dispatchEvent(new Event("change", { bubbles: true }));
		},
	};
}

const BOOK = "book:10 Books/The Dying Light.md";
const PLOTLINE = "plotline:20 Plotlines/Heist.md";

/** Let the fire-and-forget saveSettings write reach the blob. */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("main.ts — the Board grouping wiring (spec 019 T3.1, ADR-5)", () => {
	it("getGroupBy reads the stored grouping of a scope, and Status for a scope with none", async () => {
		const plugin = await makePersistentPlugin({ data: { settings: { boardGroupBy: { [BOOK]: "act" } } } as unknown as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);

		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("act");
		bar.scope(PLOTLINE_FILE);
		expect(bar.get()).toBe("status");
		bar.scope(null);
		expect(bar.get()).toBe("status");
	});

	it("getGroupBy reads the live setting, not a copy taken at construction", async () => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);

		plugin.settings = { ...plugin.settings, boardGroupBy: { [BOOK]: "pov" } };
		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("pov");
	});

	it("onGroupByChange stores a non-Status grouping for that scope only and saves", async () => {
		const plugin = await makePersistentPlugin({ data: { settings: { boardGroupBy: { [PLOTLINE]: "location" } } } as unknown as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);
		bar.scope(BOOK_FILE);
		const save = vi.spyOn(plugin, "saveSettings");
		const before = plugin.settings;

		bar.pick("chapter");

		expect(save).toHaveBeenCalledTimes(1);
		expect(plugin.settings.boardGroupBy).toEqual({ [BOOK]: "chapter", [PLOTLINE]: "location" });
		// Immutable update (CON-2), same convention as the dock and the Card choice.
		expect(plugin.settings).not.toBe(before);
		expect(before.boardGroupBy).toEqual({ [PLOTLINE]: "location" });
	});

	it("onGroupByChange to Status deletes the scope's entry instead of storing the default, and saves", async () => {
		const plugin = await makePersistentPlugin({ data: { settings: { boardGroupBy: { [BOOK]: "act", [PLOTLINE]: "pov" } } } as unknown as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);
		bar.scope(BOOK_FILE);
		const save = vi.spyOn(plugin, "saveSettings");

		bar.pick("status");

		expect(save).toHaveBeenCalledTimes(1);
		expect(plugin.settings.boardGroupBy).toEqual({ [PLOTLINE]: "pov" });
		expect(Object.prototype.hasOwnProperty.call(plugin.settings.boardGroupBy, BOOK)).toBe(false);
		expect(bar.get()).toBe("status");
	});

	it("a reload restores the grouping, and a Status choice stays absent from data.json", async () => {
		const blob = { data: {} as StoryForgeData };
		const first = await makePersistentPlugin(blob);
		await first.onload();
		const bar = await openBar(first);
		bar.scope(BOOK_FILE);
		bar.pick("act");
		bar.scope(PLOTLINE_FILE);
		bar.pick("pov");
		bar.pick("status");
		await flush();

		expect(blob.data.settings?.boardGroupBy).toEqual({ [BOOK]: "act" });
		// Unload like Obsidian does, and let the undo journal release its write recorder.
		first._runCleanup();
		await flush();

		const second = await makePersistentPlugin(blob);
		await second.onload();
		const reloaded = await openBar(second);
		reloaded.scope(BOOK_FILE);
		expect(reloaded.get()).toBe("act");
		reloaded.scope(PLOTLINE_FILE);
		expect(reloaded.get()).toBe("status");
	});

	it("a bad stored value falls back to Status after load", async () => {
		const plugin = await makePersistentPlugin({ data: { settings: { boardGroupBy: { [BOOK]: "scene", [PLOTLINE]: 4 } } } as unknown as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);

		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("status");
		bar.scope(PLOTLINE_FILE);
		expect(bar.get()).toBe("status");
		expect(plugin.settings.boardGroupBy).toEqual({});
	});

	it.each(["constructor", "toString", "__proto__"])("a scope key %s never reads a prototype member", async (key) => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const view = buildAnvil(plugin);
		// The scope key is the bar's input; no vault path produces these, so the getter is read directly.
		const get = view["getBoardGroupBy"];
		expect(get(key)).toBe("status");
	});
});

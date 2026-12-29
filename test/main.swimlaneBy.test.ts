/**
 * main.swimlaneBy.test.ts — spec 020 T3.3 (ADR-6).
 *
 * The construction site for the Timeline swimlane key's persistence: the `timeline` options
 * `main.ts` passes to the AnvilView it builds, a copy of the Board's `board` options
 * (test/main.boardGroupBy.test.ts). The view is driven through its real Timeline bar.
 *
 * Also the settings-save failure (SDD/Error Handling): the in-memory value stays and one
 * warning is logged per failed save — for the swimlane key and for `boardGroupBy`.
 *
 * @ref docs/XDD/specs/020-management-view-config/plan/phase-3.md — T3.3
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Secondary flow: swimlane key, Error Handling, ADR-6
 */

import { afterEach, describe, it, expect, vi } from "vitest";
import { App, WorkspaceLeaf, createMockCachedMetadata, createMockTFile, createMockTagCache, type TFile } from "obsidian";
import { WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { AnvilView } from "anvil/AnvilView";
import type { SwimlaneKey } from "workspace/workspaceModel";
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

const withSettings = (settings: Record<string, unknown>): { data: StoryForgeData } =>
	({ data: { settings } as unknown as StoryForgeData });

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
const BOOK = "book:10 Books/The Dying Light.md";
const PLOTLINE = "plotline:20 Plotlines/Heist.md";

/** A select of an opened Anvil; `scope(file)` makes `file` the active note and re-renders `layout`. */
interface Bar {
	scope(file: TFile | null): void;
	get(): string;
	pick(value: string): void;
}

async function openBar(plugin: Plugin, layout: "timeline" | "kanban" = "timeline"): Promise<Bar> {
	const app = plugin.app;
	app.metadataCache.getFileCache.mockImplementation((f: TFile) => {
		const tag = TAG_OF.get(f);
		return tag === undefined ? null : createMockCachedMetadata({ tags: [createMockTagCache(tag)] });
	});
	app.vault.getMarkdownFiles.mockReturnValue([BOOK_FILE, PLOTLINE_FILE]);
	const view = buildAnvil(plugin);
	await view.onOpen();
	view.setLayout(layout);
	const selector = layout === "timeline" ? ".sf-ws-tlbar select" : ".sf-ws-kbbar select";
	const select = (): HTMLSelectElement => {
		const el = view.contentEl.querySelector<HTMLSelectElement>(selector);
		if (!el) throw new Error(`no ${selector}`);
		return el;
	};
	return {
		scope: (file) => {
			app.workspace.getActiveFile.mockReturnValue(file);
			view.setLayout(layout);
		},
		get: () => select().value,
		pick: (value) => {
			select().value = value;
			select().dispatchEvent(new Event("change", { bubbles: true }));
		},
	};
}

/** Let the fire-and-forget saveSettings write (or its rejection) settle. */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

afterEach(() => { vi.restoreAllMocks(); });

describe("main.ts — the Timeline swimlane key wiring (spec 020 T3.3, ADR-6)", () => {
	it("getSwimlaneBy reads the stored key of a scope, and plotline for a scope with none", async () => {
		const plugin = await makePersistentPlugin(withSettings({ timelineSwimlaneBy: { [BOOK]: "location" } }));
		await plugin.onload();
		const bar = await openBar(plugin);

		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("location");
		bar.scope(PLOTLINE_FILE);
		expect(bar.get()).toBe("plotline");
		bar.scope(null);
		expect(bar.get()).toBe("plotline");
	});

	it("getSwimlaneBy reads the live setting, and an invalid live value means plotline", async () => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);

		plugin.settings = { ...plugin.settings, timelineSwimlaneBy: { [BOOK]: "pov" } };
		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("pov");

		plugin.settings = { ...plugin.settings, timelineSwimlaneBy: { [BOOK]: "act" as SwimlaneKey } };
		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("plotline");
	});

	it("onSwimlaneByChange stores a non-plotline key for that scope only and saves", async () => {
		const plugin = await makePersistentPlugin(withSettings({ timelineSwimlaneBy: { [PLOTLINE]: "pov" } }));
		await plugin.onload();
		const bar = await openBar(plugin);
		bar.scope(BOOK_FILE);
		const save = vi.spyOn(plugin, "saveSettings");
		const before = plugin.settings;

		bar.pick("location");

		expect(save).toHaveBeenCalledTimes(1);
		expect(plugin.settings.timelineSwimlaneBy).toEqual({ [BOOK]: "location", [PLOTLINE]: "pov" });
		expect(plugin.settings).not.toBe(before);
		expect(before.timelineSwimlaneBy).toEqual({ [PLOTLINE]: "pov" });
	});

	it("onSwimlaneByChange to plotline deletes the scope's entry instead of storing the default", async () => {
		const plugin = await makePersistentPlugin(withSettings({ timelineSwimlaneBy: { [BOOK]: "location", [PLOTLINE]: "pov" } }));
		await plugin.onload();
		const bar = await openBar(plugin);
		bar.scope(BOOK_FILE);
		const save = vi.spyOn(plugin, "saveSettings");

		bar.pick("plotline");

		expect(save).toHaveBeenCalledTimes(1);
		expect(plugin.settings.timelineSwimlaneBy).toEqual({ [PLOTLINE]: "pov" });
		expect(Object.prototype.hasOwnProperty.call(plugin.settings.timelineSwimlaneBy, BOOK)).toBe(false);
		expect(bar.get()).toBe("plotline");
	});

	it("a reload restores the key, and a plotline choice stays absent from data.json", async () => {
		const blob = { data: {} as StoryForgeData };
		const first = await makePersistentPlugin(blob);
		await first.onload();
		const bar = await openBar(first);
		bar.scope(BOOK_FILE);
		bar.pick("location");
		bar.scope(PLOTLINE_FILE);
		bar.pick("pov");
		bar.pick("plotline");
		await flush();

		expect(blob.data.settings?.timelineSwimlaneBy).toEqual({ [BOOK]: "location" });
		first._runCleanup();
		await flush();

		const second = await makePersistentPlugin(blob);
		await second.onload();
		const reloaded = await openBar(second);
		reloaded.scope(BOOK_FILE);
		expect(reloaded.get()).toBe("location");
		reloaded.scope(PLOTLINE_FILE);
		expect(reloaded.get()).toBe("plotline");
	});

	it("a stored character key loads and is kept beside an older key; unknown ones still drop (spec 021 T2.1)", async () => {
		const plugin = await makePersistentPlugin(withSettings({ timelineSwimlaneBy: { [BOOK]: "character", [PLOTLINE]: "pov", none: "characters" } }));
		await plugin.onload();
		const bar = await openBar(plugin);

		expect(plugin.settings.timelineSwimlaneBy).toEqual({ [BOOK]: "character", [PLOTLINE]: "pov" });
		const view = buildAnvil(plugin);
		expect(view["getSwimlaneBy"](BOOK)).toBe("character");
		bar.scope(PLOTLINE_FILE);
		expect(bar.get()).toBe("pov");
	});

	it("onSwimlaneByChange stores character for the scope and it survives a reload (spec 021 T2.1)", async () => {
		const blob = withSettings({});
		const plugin = await makePersistentPlugin(blob);
		await plugin.onload();
		buildAnvil(plugin)["onSwimlaneByChange"](BOOK, "character");
		await flush();
		expect(blob.data.settings?.timelineSwimlaneBy).toEqual({ [BOOK]: "character" });
		plugin._runCleanup();
		await flush();

		const reloaded = await makePersistentPlugin(blob);
		await reloaded.onload();
		expect(reloaded.settings.timelineSwimlaneBy).toEqual({ [BOOK]: "character" });
		expect(buildAnvil(reloaded)["getSwimlaneBy"](BOOK)).toBe("character");
	});

	it("a bad stored value falls back to plotline after load", async () => {
		const plugin = await makePersistentPlugin(withSettings({ timelineSwimlaneBy: { [BOOK]: "act", [PLOTLINE]: 4 } }));
		await plugin.onload();
		const bar = await openBar(plugin);

		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("plotline");
		bar.scope(PLOTLINE_FILE);
		expect(bar.get()).toBe("plotline");
		expect(plugin.settings.timelineSwimlaneBy).toEqual({});
	});

	it.each(["constructor", "toString", "__proto__"])("a scope key %s never reads a prototype member", async (key) => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const view = buildAnvil(plugin);
		const get = view["getSwimlaneBy"];
		expect(get(key)).toBe("plotline");
	});
});

describe("main.ts — a failed settings save keeps the in-memory value and warns once (spec 020 T3.3)", () => {
	const MESSAGE = "[StoryForge] Couldn't save the settings.";

	it("the swimlane key: one warning per failed save, and the views keep following the choice", async () => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin);
		bar.scope(BOOK_FILE);
		const err = new Error("disk full");
		vi.spyOn(plugin, "saveSettings").mockRejectedValue(err);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		bar.pick("location");
		await flush();

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(MESSAGE, err);
		expect(plugin.settings.timelineSwimlaneBy).toEqual({ [BOOK]: "location" });
		bar.scope(PLOTLINE_FILE);
		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("location");

		bar.pick("pov");
		await flush();
		expect(warn).toHaveBeenCalledTimes(2);
	});

	it("the Board grouping: one warning per failed save, and the Board keeps the choice", async () => {
		const plugin = await makePersistentPlugin({ data: {} as StoryForgeData });
		await plugin.onload();
		const bar = await openBar(plugin, "kanban");
		bar.scope(BOOK_FILE);
		const err = new Error("disk full");
		vi.spyOn(plugin, "saveSettings").mockRejectedValue(err);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		bar.pick("act");
		await flush();

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(MESSAGE, err);
		expect(plugin.settings.boardGroupBy).toEqual({ [BOOK]: "act" });
		bar.scope(PLOTLINE_FILE);
		bar.scope(BOOK_FILE);
		expect(bar.get()).toBe("act");
	});
});

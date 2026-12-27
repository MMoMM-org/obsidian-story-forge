/**
 * main.writtenFrom.test.ts — spec 020 T4.1 (ADR-4, ADR-5).
 *
 * The construction site for the Navigator's written threshold: the live `settings.writtenFrom`
 * getter `main.ts` passes to the SidebarView it builds, and `setWrittenFrom`, which the Scene
 * stages settings row calls: it saves (a failed save warns, the in-memory value stays) and
 * redraws the Navigator of every open Workbench. The views are the plugin's own, driven through
 * their DOM; data.json is a real, persisting blob.
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — main.ts setWrittenFrom, Error Handling
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	App,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	createMockTagCache,
	type CachedMetadata,
	type TFile,
} from "obsidian";
import { NAVIGATOR_TAB_ID, SIDEBAR_VIEW_TYPE } from "pluginConstants";
import type { SidebarView } from "views/SidebarView";
import type { SettingsTab } from "settings/SettingsTab";
import type { StoryForgeData } from "store/types";
import { openRoot } from "./helpers/settingsPages";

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

const book = createMockTFile({ basename: "Wardens", path: "20 Planning/Wardens.md" });
const scenes = ["revised", "draft", "done"].map((_, i) =>
	createMockTFile({ basename: `Scene ${i + 1}`, path: `10 Manuscript/Scene ${i + 1}.md` }));
const STATUSES = ["revised", "draft", "done"];

/** A book with three scenes (revised, draft, done); the book is the active note. */
function seedVault(app: App): void {
	const caches = new Map<TFile, CachedMetadata>([
		[book, createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")] })],
		...scenes.map((f, i): [TFile, CachedMetadata] => [f, createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter: { type: "scene", act: 1, order: i + 1, status: STATUSES[i] },
			frontmatterLinks: [createMockFrontmatterLink("book", "Wardens")],
		})]),
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => (l === "Wardens" ? book : null));
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => [book, ...scenes].find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, ...scenes]);
	app.metadataCache.resolvedLinks = Object.fromEntries(scenes.map((f) => [f.path, { [book.path]: 1 }]));
	app.workspace.getActiveFile = vi.fn(() => book);
}

/** The plugin's own Workbench, opened on its Navigator tab. */
async function openNavigator(plugin: Plugin): Promise<SidebarView> {
	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === SIDEBAR_VIEW_TYPE);
	if (!call) throw new Error("SIDEBAR_VIEW_TYPE was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = plugin.app;
	const view = (call[1] as (leaf: WorkspaceLeaf) => SidebarView)(leaf);
	await view.onOpen();
	view.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	return view;
}

const progress = (view: SidebarView): string =>
	view.contentEl.querySelector<HTMLElement>(".sf-nav-prog-bar i")!.style.getPropertyValue("--sf-nav-progress");

/** Make `views` the open Workbench leaves. */
function openLeaves(plugin: Plugin, views: SidebarView[]): void {
	vi.mocked(plugin.app.workspace.getLeavesOfType).mockImplementation((type: string) =>
		type === SIDEBAR_VIEW_TYPE ? views.map((view) => ({ view }) as unknown as WorkspaceLeaf) : []);
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

afterEach(() => { vi.restoreAllMocks(); });

describe("main.ts — the written threshold wiring (spec 020 T4.1)", () => {
	it("the Workbench reads the live settings.writtenFrom on every Navigator draw", async () => {
		const plugin = await makePlugin(withSettings({ writtenFrom: "done" }));
		seedVault(plugin.app);
		await plugin.onload();
		const view = await openNavigator(plugin);
		expect(progress(view)).toBe("33%");

		plugin.settings = { ...plugin.settings, writtenFrom: null };
		view.refreshNavigator();
		expect(progress(view)).toBe("67%");
	});

	it("setWrittenFrom saves the stage to data.json and redraws every open Workbench's Navigator", async () => {
		const blob = { data: {} as StoryForgeData };
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		const a = await openNavigator(plugin);
		const b = await openNavigator(plugin);
		openLeaves(plugin, [a, b]);
		expect(progress(a)).toBe("67%");

		await plugin.setWrittenFrom("done");

		expect(plugin.settings.writtenFrom).toBe("done");
		expect((blob.data.settings as { writtenFrom?: unknown }).writtenFrom).toBe("done");
		expect(progress(a)).toBe("33%");
		expect(progress(b)).toBe("33%");
		expect(plugin.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("a failed save warns once, keeps the in-memory value and still redraws the Navigators", async () => {
		const plugin = await makePlugin({ data: {} as StoryForgeData });
		seedVault(plugin.app);
		await plugin.onload();
		const view = await openNavigator(plugin);
		openLeaves(plugin, [view]);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		plugin.saveData.mockRejectedValueOnce(new Error("disk full"));

		await plugin.setWrittenFrom("done");

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0]?.[0]).toBe("[StoryForge] Couldn't save the settings.");
		expect(plugin.settings.writtenFrom).toBe("done");
		expect(progress(view)).toBe("33%");
	});

	it("the settings tab's Counts as written from row stores through setWrittenFrom; Open FileClass is absent without a claim", async () => {
		const blob = { data: {} as StoryForgeData };
		const plugin = await makePlugin(blob);
		seedVault(plugin.app);
		await plugin.onload();
		const tab = plugin.addSettingTab.mock.calls.at(-1)?.[0] as SettingsTab;
		document.body.appendChild(tab.containerEl);
		const root = await openRoot(tab);
		const select = root.querySelector<HTMLSelectElement>('[data-setting-name="Counts as written from"] select')!;
		expect(select.value).toBe("revised");

		select.value = "final";
		select.dispatchEvent(new Event("change"));
		await flush();

		expect((blob.data.settings as { writtenFrom?: unknown }).writtenFrom).toBe("final");
		expect(root.querySelector('[data-setting-name="Stages"] button')).toBeNull();
		document.body.innerHTML = "";
	});
});

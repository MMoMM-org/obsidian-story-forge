/**
 * Codex sections in the running plugin (spec 016 T3.5).
 *
 * Everything goes through the Workbench the plugin's own `registerView` factory builds, so the
 * claim covers the wiring in `main.ts`: the section plan reads the plugin's settings, view records
 * and artifact records, Dataview's readiness and the vault; the slots follow the view's render
 * generation; rows drill and open through the real `_onBodyActivate`.
 *
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Primary Flow, ADR-5, ADR-6
 * @ref docs/XDD/specs/016-catalog-sections/mockups.html — C1, C2, C5a
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
	App,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockDataviewApi,
	createMockFrontmatterLink,
	createMockTagCache,
	createMockTFile,
	wireDataviewApi,
	type TFile,
} from "obsidian";
import { SIDEBAR_VIEW_TYPE } from "pluginConstants";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import type { SidebarView } from "views/SidebarView";
import type { NoteContext } from "scoping/NoteContext";
import { DEFAULT_ARTIFACT_FOLDERS } from "artifacts/artifactTypes";

type Plugin = InstanceType<typeof import("main").default>;
type MockDataviewApi = ReturnType<typeof createMockDataviewApi>;

const VIEW_PATH = "00 Meta/Sections/scenes-here.md";
const VIEW_NOTE = "# Scenes here\n\n```dataview\nTABLE storyDay AS \"Day\" FROM #manuscript/scene WHERE location = [[this]]\n```\n";
const SHA = `sha256:${"a".repeat(64)}`;

const harbour = createMockTFile({ basename: "Old Harbour", path: "Places/Old Harbour.md" });
const watch = createMockTFile({ basename: "Night Watch", path: "Scenes/Night Watch.md" });
const gull = createMockTFile({ basename: "The Salty Gull", path: "Scenes/The Salty Gull.md" });
const viewNote = createMockTFile({ basename: "scenes-here", path: VIEW_PATH });

interface World { app: App; plugin: Plugin; dv: MockDataviewApi | null }

async function world(opts: { dataview: boolean; installed: boolean; indexReady?: boolean }): Promise<World> {
	const { default: StoryForgePlugin } = await import("main");
	const app = new App();
	const files = [harbour, watch, gull, ...(opts.installed ? [viewNote] : [])];
	const meta = new Map<string, ReturnType<typeof createMockCachedMetadata>>([
		[harbour.path, createMockCachedMetadata({ tags: [createMockTagCache("#canon/location")], frontmatter: { region: "North coast" } })],
		[watch.path, createMockCachedMetadata({ tags: [createMockTagCache("#manuscript/scene")], frontmatter: {}, frontmatterLinks: [createMockFrontmatterLink("location", "Old Harbour")] })],
		[gull.path, createMockCachedMetadata({ tags: [createMockTagCache("#manuscript/scene")], frontmatter: {}, frontmatterLinks: [createMockFrontmatterLink("location", "Old Harbour")] })],
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => meta.get(f.path) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => files.find((f) => f.basename === link || f.path === link) ?? null);
	app.metadataCache.resolvedLinks = { [watch.path]: { [harbour.path]: 1 }, [gull.path]: { [harbour.path]: 1 } };
	vi.mocked(app.vault.getMarkdownFiles).mockImplementation(() => files);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => files.find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.read).mockImplementation(async (f) => (f.path === VIEW_PATH ? VIEW_NOTE : ""));
	app.workspace.getActiveFile = vi.fn(() => harbour);
	app.workspace.openLinkText = vi.fn(async () => {});

	let dv: MockDataviewApi | null = null;
	if (opts.dataview) {
		dv = createMockDataviewApi({ initialized: opts.indexReady ?? true });
		const api = dv;
		vi.mocked(api.query).mockResolvedValue({
			successful: true,
			value: { type: "table", headers: ["Scene", "Day"], values: [[api.link(watch.path), 2], [api.link(gull.path), 1]] },
		});
		wireDataviewApi(app, api);
	}

	const plugin = new StoryForgePlugin(app) as Plugin;
	if (opts.installed) {
		const record = { path: VIEW_PATH, sourceChecksum: SHA, instanceChecksum: SHA, params: DEFAULT_ARTIFACT_FOLDERS, pluginVersion: "0.0.0" };
		plugin.loadData.mockResolvedValue({ artifacts: { "section/scenes-here": record } });
	}
	await plugin.onload();
	return { app, plugin, dv };
}

function factory<V>(plugin: Plugin, type: string): (leaf: WorkspaceLeaf) => V {
	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === type);
	if (!call) throw new Error(`${type} was never registered`);
	return call[1] as (leaf: WorkspaceLeaf) => V;
}

const opened: SidebarView[] = [];

afterEach(async () => {
	while (opened.length > 0) {
		const view = opened.pop();
		view?.contentEl.remove();
		await view?.onClose();
	}
});

/** The Workbench following the location note, once its Facts have drawn. */
async function openWorkbench(w: World, editMode = false): Promise<SidebarView> {
	const leaf = new WorkspaceLeaf();
	leaf.app = w.app;
	const view = factory<SidebarView>(w.plugin, SIDEBAR_VIEW_TYPE)(leaf);
	opened.push(view);
	if (editMode) (view as unknown as { _editMode: boolean })._editMode = true;
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	await vi.waitFor(() => {
		expect(view.contentEl.querySelector(".sf-engine-host")?.childElementCount).toBeGreaterThan(0);
	}, { interval: 1 });
	return view;
}

const host = (view: SidebarView): HTMLElement => view.contentEl.querySelector(".sf-engine-host") as HTMLElement;

function click(view: SidebarView, path: string, meta = false): void {
	const el = host(view).querySelector(`[data-sf-link="${path}"]`);
	if (!el) throw new Error(`no link for ${path}`);
	el.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: meta }));
}

describe("Codex sections — Dataview ready, section installed (C1)", () => {
	it("draws Scenes here as the view's table, querying with the subject as origin", async () => {
		const w = await world({ dataview: true, installed: true });
		const view = await openWorkbench(w);

		await vi.waitFor(() => { expect(host(view).querySelector(".sf-vtable")).not.toBeNull(); }, { interval: 1 });

		expect(w.dv?.query).toHaveBeenCalledWith(expect.stringContaining("[[Places/Old Harbour]]"), harbour.path);
		const labels = [...host(view).querySelectorAll(".sf-sec-label")].map((n) => n.textContent);
		expect(labels.at(-1)).toBe("Scenes here");
		expect(host(view).querySelector(".sf-sec-view")).not.toBeNull();
		expect(host(view).querySelectorAll(".sf-vtable tbody tr")).toHaveLength(2);
		expect(host(view).querySelector(".sf-dv-hint")).toBeNull();
	});

	it("a click on a view row drills into it; Cmd/Ctrl-click opens it in the editor", async () => {
		const w = await world({ dataview: true, installed: true });
		const view = await openWorkbench(w);
		await vi.waitFor(() => { expect(host(view).querySelector(".sf-vtable")).not.toBeNull(); }, { interval: 1 });

		click(view, watch.path, true);
		expect(w.app.workspace.openLinkText).toHaveBeenCalledWith(watch.path, harbour.path, false);

		await vi.waitFor(() => { expect(host(view).querySelector(".sf-vtable")).not.toBeNull(); }, { interval: 1 });
		click(view, watch.path);
		const subject = (view as unknown as { subject: { file: TFile | null; source: string } }).subject;
		expect(subject.file?.path).toBe(watch.path);
		expect(subject.source).toBe("drilled");
	});

	it("ties the sections to the Workbench's render generation", async () => {
		const w = await world({ dataview: true, installed: true });
		const leaf = new WorkspaceLeaf();
		leaf.app = w.app;
		const view = factory<SidebarView>(w.plugin, SIDEBAR_VIEW_TYPE)(leaf);
		opened.push(view);
		const internals = view as unknown as { nativeEngine: NativeScopingEngine; _renderGen: number };
		const render = vi.spyOn(internals.nativeEngine, "render");
		await view.onOpen();
		await vi.waitFor(() => { expect(render).toHaveBeenCalled(); }, { interval: 1 });

		const isCurrent = render.mock.calls[0]?.[3]?.isCurrent;
		expect(isCurrent?.()).toBe(true);
		internals._renderGen++;
		expect(isCurrent?.()).toBe(false);
	});

	it("edit mode is unchanged: the inspector draws and no section query runs", async () => {
		const w = await world({ dataview: true, installed: true });
		const view = await openWorkbench(w, true);

		expect(view.contentEl.querySelector("[data-sf-inspector-field-label], .sf-inspector")).not.toBeNull();
		expect(host(view).querySelector(".sf-vtable, .sf-sec-view")).toBeNull();
		expect(w.dv?.query).not.toHaveBeenCalled();
	});
});

describe("Codex sections — without Dataview (C2)", () => {
	it("draws the native list exactly as the panel without sections does, with no hint", async () => {
		const w = await world({ dataview: false, installed: true });
		const view = await openWorkbench(w);

		const ctx = (view as unknown as { currentCtx: NoteContext }).currentCtx;
		const before = document.createElement("div");
		await new NativeScopingEngine(w.app, undefined, () => w.plugin.library.snapshot()).render(null, ctx, before);

		expect(host(view).innerHTML).toBe(before.innerHTML);
		expect(host(view).querySelectorAll('[data-sf-link^="Scenes/"]')).toHaveLength(2);
		expect(host(view).querySelector(".sf-dv-hint")).toBeNull();
	});

	it("draws natively while Dataview's index is not ready", async () => {
		const w = await world({ dataview: true, installed: true, indexReady: false });
		const view = await openWorkbench(w);

		expect(host(view).querySelector(".sf-sec-view")).toBeNull();
		expect(host(view).querySelectorAll('[data-sf-link^="Scenes/"]')).toHaveLength(2);
		expect(w.dv?.query).not.toHaveBeenCalled();
	});

	it("draws natively when Dataview is ready but the section was never set up", async () => {
		const w = await world({ dataview: true, installed: false });
		const view = await openWorkbench(w);

		expect(host(view).querySelector(".sf-sec-view")).toBeNull();
		expect(host(view).querySelectorAll('[data-sf-link^="Scenes/"]')).toHaveLength(2);
		expect(w.dv?.query).not.toHaveBeenCalled();
	});
});

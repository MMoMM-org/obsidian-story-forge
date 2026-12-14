/**
 * main.codexSections.test.ts — the Codex sections as the running plugin wires them (spec 016).
 *
 * - The C2 hint "N sections need Dataview." carries its "Sections in the Library…" link, and the
 *   link opens the Library through the settings opener (#75: the Library entry, not an anchor).
 * - PRD F7 AC-2/3: toggling or reordering a section in Library › Sections redraws an open Codex tab
 *   at once, with no other trigger.
 * - Import from vault, as the plugin builds it, never lists a note a story file installed.
 *
 * Everything runs through the real `onload`: the Workbench is built by the plugin's own
 * `registerView` factory, and the Sections list is the settings tab's own. Obsidian and Dataview
 * are the mocks.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	App,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockDataviewApi,
	createMockTagCache,
	createMockTFile,
	wireDataviewApi,
	type TFile,
} from "obsidian";
import { SIDEBAR_VIEW_TYPE } from "pluginConstants";
import type { SidebarView } from "views/SidebarView";
import type { SectionsList } from "settings/SectionsList";
import type { StoryForgeData, ViewRecord } from "store/types";
import type { ViewImporter } from "import/ViewImporter";
import { DEFAULT_ARTIFACT_FOLDERS } from "artifacts/artifactTypes";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { SECTIONS_LINK_TEXT } from "sections/SectionSlots";

vi.mock("bases/BasesAdapter", () => ({
	registerCodexView: vi.fn(() => false),
	isBasesAvailable: vi.fn(() => false),
	getBasesCapability: vi.fn(() => "disabled"),
}));

const opener = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("library/openLibrary", async (importOriginal) => {
	const actual = await importOriginal<typeof import("library/openLibrary")>();
	return {
		...actual,
		openLibrarySettings: (...args: Parameters<typeof actual.openLibrarySettings>): void => {
			opener.calls.push(args);
			actual.openLibrarySettings(...args);
		},
	};
});

const importers = vi.hoisted(() => ({ built: [] as unknown[] }));
vi.mock("import/ViewImporter", async (importOriginal) => {
	const actual = await importOriginal<typeof import("import/ViewImporter")>();
	class CapturingViewImporter extends actual.ViewImporter {
		constructor(...args: ConstructorParameters<typeof actual.ViewImporter>) {
			super(...args);
			importers.built.push(this);
		}
	}
	return { ...actual, ViewImporter: CapturingViewImporter };
});

type Plugin = InstanceType<typeof import("main").default>;

const HARBOUR = createMockTFile({ basename: "Old Harbour", path: "Places/Old Harbour.md" });
const USER_PATH = "90 Views/Harbour rumours.md";
const RUMOURS: ViewRecord = {
	provenance: "imported",
	enabled: false,
	okayed: null,
	source: USER_PATH,
	engine: "dataview-dql",
	command: false,
	commandName: "Harbour rumours",
	kind: "section",
	sectionKinds: ["location"],
	sectionEmpty: "native",
	surfaces: { anvil: false, workbench: false },
};

const live: { plugin: Plugin; view: SidebarView }[] = [];
afterEach(async () => {
	for (const { plugin, view } of live.splice(0)) {
		await view.onClose();
		view.unload();
		plugin._runCleanup();
	}
	opener.calls.length = 0;
	importers.built.length = 0;
	document.body.innerHTML = "";
});

/** A plugin loaded over a data blob holding the user section, with the Workbench open on a location note. */
async function openWorkbench(opts: { dataviewReady: boolean }): Promise<{ plugin: Plugin; app: App; view: SidebarView }> {
	const { default: StoryForgePlugin } = await import("main");
	const app = new App();
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) =>
		f.path === HARBOUR.path
			? createMockCachedMetadata({ tags: [createMockTagCache("#canon/location")], frontmatter: {} })
			: null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) =>
		p === USER_PATH ? createMockTFile({ path: p }) : null);
	vi.mocked(app.vault.read).mockResolvedValue("```dataview\nLIST FROM #manuscript/scene\n```\n");
	app.workspace.getActiveFile = vi.fn(() => HARBOUR);
	if (opts.dataviewReady) {
		const dv = createMockDataviewApi({ initialized: true });
		vi.mocked(dv.query).mockResolvedValue({ successful: true, value: { type: "list", values: [dv.link("Scenes/Night Watch.md")] } });
		wireDataviewApi(app, dv);
	}

	let blob: StoryForgeData = { views: { rumours: RUMOURS } };
	const plugin = new StoryForgePlugin(app) as Plugin;
	plugin.loadData.mockImplementation(async () => structuredClone(blob));
	plugin.saveData.mockImplementation(async (d: unknown) => { blob = structuredClone(d as StoryForgeData); });
	await plugin.onload();

	const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === SIDEBAR_VIEW_TYPE);
	if (!call) throw new Error("the Workbench was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = app;
	const view = (call[1] as (l: WorkspaceLeaf) => SidebarView)(leaf);
	(leaf as unknown as { view: unknown }).view = view;
	live.push({ plugin, view });
	await view.onOpen();
	return { plugin, app, view };
}

/** The section labels the Codex tab shows, in order. */
function sectionLabels(view: SidebarView): string[] {
	return [...view.contentEl.querySelectorAll<HTMLElement>(".sf-sec-label")].map((el) => el.textContent ?? "");
}

/** The settings tab's own Library › Sections list, painted into a detached host. */
async function sectionsList(plugin: Plugin): Promise<HTMLElement> {
	const tab = plugin.addSettingTab.mock.calls[0]?.[0] as { sections: SectionsList } | undefined;
	if (!tab) throw new Error("no settings tab");
	const host = document.body.createDiv();
	await tab.sections.render(host);
	return host;
}

function row(host: HTMLElement, id: string): HTMLElement {
	const el = host.querySelector<HTMLElement>(`.sf-cs-group[data-kind="location"] .sf-cs-item[data-section-id="${id}"]`);
	if (!el) throw new Error(`no row ${id}`);
	return el;
}

describe("the C2 Dataview hint in the running plugin", () => {
	it("links to the Library, and the link opens it through the settings opener", async () => {
		const { plugin, app, view } = await openWorkbench({ dataviewReady: false });
		await vi.waitFor(() => expect(view.contentEl.querySelector(".sf-dv-hint")?.textContent).toContain("1 section needs Dataview."));

		const link = view.contentEl.querySelector<HTMLButtonElement>(".sf-dv-hint-link");
		expect(link?.textContent).toBe(SECTIONS_LINK_TEXT);
		link?.click();

		expect(opener.calls).toHaveLength(1);
		const [calledApp, pluginId, tab] = opener.calls[0] ?? [];
		expect(calledApp).toBe(app);
		expect(pluginId).toBe(plugin.manifest.id);
		expect(tab).toBe(plugin.addSettingTab.mock.calls[0]?.[0]);
	});
});

describe("Library › Sections changes reach an open Codex tab (PRD F7 AC-2/3)", () => {
	it("a section switched off is gone from the Codex tab at once, and back when switched on", async () => {
		const { plugin, view } = await openWorkbench({ dataviewReady: true });
		await vi.waitFor(() => expect(sectionLabels(view)).toContain("Harbour rumours"));
		expect(sectionLabels(view)).toContain("Scenes here");
		const host = await sectionsList(plugin);

		const box = row(host, "location.scenes-here").querySelector<HTMLInputElement>(".sf-lb-cb");
		if (!box) throw new Error("no checkbox");
		box.checked = false;
		box.dispatchEvent(new Event("change"));
		await vi.waitFor(() => expect(sectionLabels(view)).not.toContain("Scenes here"));
		expect(sectionLabels(view)).toContain("Harbour rumours");

		const again = row(host, "location.scenes-here").querySelector<HTMLInputElement>(".sf-lb-cb");
		if (!again) throw new Error("no checkbox");
		again.checked = true;
		again.dispatchEvent(new Event("change"));
		await vi.waitFor(() => expect(sectionLabels(view)).toContain("Scenes here"));
	});

	it("a reorder draws the new order at once", async () => {
		const { plugin, view } = await openWorkbench({ dataviewReady: true });
		await vi.waitFor(() => expect(sectionLabels(view)).toContain("Harbour rumours"));
		const order = (): string[] => sectionLabels(view).filter((l) => l === "Scenes here" || l === "Harbour rumours");
		expect(order()).toEqual(["Scenes here", "Harbour rumours"]);
		const host = await sectionsList(plugin);

		row(host, "location.scenes-here").querySelector<HTMLButtonElement>(".sf-cs-down")?.click();

		await vi.waitFor(() => expect(order()).toEqual(["Harbour rumours", "Scenes here"]));
	});

	it("a save that changes no section does not redraw the Codex tab", async () => {
		const { plugin, view } = await openWorkbench({ dataviewReady: true });
		await vi.waitFor(() => expect(sectionLabels(view)).toContain("Harbour rumours"));
		const drawn = view.contentEl.querySelector(".sf-sec-label");

		await plugin.saveSettings();
		await new Promise((r) => { setTimeout(r, 0); });

		expect(view.contentEl.querySelector(".sf-sec-label")).toBe(drawn);
	});
});

describe("Import from vault in the running plugin", () => {
	it("skips the section note a story file installed and lists a user section note", async () => {
		const shipped = "00 Meta/Sections/scenes-here.md";
		const user = "Views/Events here.md";
		const { default: StoryForgePlugin } = await import("main");
		const app = new App();
		const files = [createMockTFile({ path: shipped }), createMockTFile({ path: user })];
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) =>
			files.some((x) => x.path === f.path)
				? createMockCachedMetadata({ frontmatter: { "sf-view": true, "sf-version": 1, "sf-placement": "section", "sf-kinds": "location" } })
				: null);
		const blob: StoryForgeData = {
			views: {},
			artifacts: {
				"section/scenes-here": {
					path: shipped, sourceChecksum: `sha256:${"a".repeat(64)}`, instanceChecksum: `sha256:${"b".repeat(64)}`, params: DEFAULT_ARTIFACT_FOLDERS, pluginVersion: "0.0.0", tags: DEFAULT_ENTITY_TAGS,
				},
			},
		};
		const plugin = new StoryForgePlugin(app) as Plugin;
		plugin.loadData.mockImplementation(async () => structuredClone(blob));
		await plugin.onload();

		const importer = importers.built[0] as ViewImporter | undefined;
		if (!importer) throw new Error("the plugin built no importer");
		expect((await importer.scanVault()).map((f) => f.path)).toEqual([user]);
		plugin._runCleanup();
	});
});

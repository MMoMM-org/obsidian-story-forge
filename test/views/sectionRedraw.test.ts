/**
 * sectionRedraw.test.ts — when the Workbench redraws its Codex sections (spec 016 T4.3, SDD/ADR-8).
 *
 * - the subject's `changed` re-render is debounced, trailing, by DEBOUNCE_MS;
 * - `dataview:index-ready` and `dataview:api-ready` redraw the Codex tab (start-up redraw, PRD F3
 *   AC-4), and only the Codex tab; the listeners go with the view;
 * - a view-store change redraws only after the section view-record snapshot has refreshed;
 * - a settings save that changes `codexSections` redraws the Codex tab (PRD F7 AC-2/3), only that
 *   tab, and through the path that protects a field being edited (ADR-42).
 *
 * A REAL `SidebarView` over a REAL `NativeScopingEngine` with REAL section sources
 * (`wireSectionSources`) and a real `ViewStore`. Obsidian and Dataview are the mocks.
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
	type MockDataviewApi,
	type TFile,
} from "obsidian";
import { SidebarView } from "views/SidebarView";
import { DEBOUNCE_MS, NAVIGATOR_TAB_ID, SIDEBAR_VIEW_TYPE } from "pluginConstants";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import type { QueryEngine, EngineRegistry } from "engines/QueryEngine";
import type { ConsentGate } from "consent/ConsentGate";
import { ViewStore } from "store/ViewStore";
import type { PluginDataPort, StoryForgeData, ViewRecord } from "store/types";
import { wireSectionSources, type SectionSourcesWiring, type SectionViewsFeed } from "sections/sectionSources";
import type { ArtifactRecords } from "artifacts/artifactTypes";
import { DEFAULT_ARTIFACT_FOLDERS } from "artifacts/artifactTypes";
import { DEFAULT_SETTINGS, type PluginSettings } from "types/index";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";

const VIEW_PATH = "00 Meta/Sections/scenes-here.md";
const USER_PATH = "90 Views/Harbour rumours.md";
const HARBOUR = createMockTFile({ basename: "Old Harbour", path: "Places/Old Harbour.md" });
const LIGHTHOUSE = createMockTFile({ basename: "Lighthouse", path: "Places/Lighthouse.md" });
const NIGHT_WATCH = '[data-sf-link="Scenes/Night Watch.md"]';

const ARTIFACTS: ArtifactRecords = {
	"section/scenes-here": {
		path: VIEW_PATH, sourceChecksum: "", instanceChecksum: "", params: DEFAULT_ARTIFACT_FOLDERS, pluginVersion: "0", tags: DEFAULT_ENTITY_TAGS,
	},
};

const USER_SECTION: ViewRecord = {
	provenance: "imported",
	enabled: true,
	okayed: { version: 1, checksum: "sha256:abc" },
	source: USER_PATH,
	engine: "dataview-dql",
	command: false,
	commandName: "Harbour rumours",
	kind: "section",
	sectionKinds: ["location"],
	surfaces: { anvil: false, workbench: true },
};

interface World {
	readonly app: App;
	readonly dv: MockDataviewApi;
	readonly view: SidebarView;
	readonly store: ViewStore;
	readonly sections: SectionSourcesWiring;
	/** The view records the Codex sections were planned from, one entry per native render. */
	readonly plannedFrom: string[][];
	/** While set, the section snapshot's reads wait for it. */
	readonly snapshotGate: { hold: Promise<void> | null };
	/** The settings the sections plan from; Library › Sections edits them in place, then saves. */
	readonly settings: PluginSettings;
	/** How many of the view's feed listeners are subscribed now. */
	readonly feedListeners: () => number;
}

const opened: { view: SidebarView; sections: SectionSourcesWiring }[] = [];
afterEach(async () => {
	while (opened.length > 0) {
		const o = opened.pop();
		await o?.view.onClose();
		o?.view.unload();
		o?.sections.dispose();
	}
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const settle = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };

async function open(opts: { dataviewReady: boolean; frontmatter?: Record<string, unknown> }): Promise<World> {
	vi.useFakeTimers();
	const app = new App();
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) =>
		f.path === HARBOUR.path || f.path === LIGHTHOUSE.path
			? createMockCachedMetadata({ tags: [createMockTagCache("#canon/location")], frontmatter: { ...opts.frontmatter } })
			: null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) =>
		p === VIEW_PATH || p === USER_PATH ? createMockTFile({ path: p }) : null);
	vi.mocked(app.vault.read).mockResolvedValue("```dataview\nLIST FROM #manuscript/scene\n```\n");
	app.workspace.getActiveFile = vi.fn(() => HARBOUR);

	const dv = createMockDataviewApi({ initialized: opts.dataviewReady });
	vi.mocked(dv.query).mockResolvedValue({ successful: true, value: { type: "list", values: [dv.link("Scenes/Night Watch.md")] } });
	wireDataviewApi(app, dv);

	let data: StoryForgeData = { views: {}, settings: { ...DEFAULT_SETTINGS } };
	const port: PluginDataPort = {
		load: async () => structuredClone(data),
		save: async (d) => { data = structuredClone(d as StoryForgeData); },
	};
	const store = new ViewStore(port);
	const snapshotGate: { hold: Promise<void> | null } = { hold: null };
	const settings: PluginSettings = structuredClone(DEFAULT_SETTINGS);
	// The section snapshot reads the same store, but its reads can be held back.
	const sections = wireSectionSources(
		{
			getViews: async () => { await snapshotGate.hold; return store.getViews(); },
			subscribe: (cb) => store.subscribe(cb),
		},
		() => settings,
		() => ARTIFACTS,
	);
	await sections.ready;

	const native = new NativeScopingEngine(app, undefined, undefined, sections.sources);
	const plannedFrom: string[][] = [];
	const render = native.render.bind(native);
	vi.spyOn(native, "render").mockImplementation(async (...args) => {
		plannedFrom.push(Object.keys(sections.sources.views()));
		return render(...args);
	});
	const engine = (kind: QueryEngine["kind"]): QueryEngine => ({ kind, teardown: vi.fn(), render: vi.fn(async () => {}) });
	const registry = { get: (kind: QueryEngine["kind"]) => engine(kind) } as unknown as EngineRegistry;
	const gate = { evaluate: vi.fn(async () => ({ status: "consented" })) } as unknown as ConsentGate;

	let listening = 0;
	const countingFeed: SectionViewsFeed = {
		...sections.feed,
		onRefreshed: (listener) => {
			listening++;
			const off = sections.feed.onRefreshed(listener);
			let done = false;
			return () => { if (!done) { done = true; listening--; } off(); };
		},
	};

	const leaf = new WorkspaceLeaf();
	leaf.app = app;
	leaf.view.getViewType = vi.fn(() => SIDEBAR_VIEW_TYPE);
	const view = new SidebarView(
		leaf, registry, gate, native, store, () => "drill", undefined, undefined, undefined, undefined, undefined, undefined,
		countingFeed,
	);
	opened.push({ view, sections });
	await view.onOpen();
	await settle();
	return { app, dv, view, store, sections, plannedFrom, snapshotGate, settings, feedListeners: () => listening };
}

const renders = (w: World): number => w.plannedFrom.length;
const nightWatchRows = (w: World): number => w.view.contentEl.querySelectorAll(NIGHT_WATCH).length;

/** Enter edit mode and type `value` into the field `name`: it holds a draft, so it is protected (ADR-42). */
async function typeDraft(w: World, name: string, value: string): Promise<void> {
	if (!w.view.contentEl.querySelector(`[data-sf-inspector-input="${name}"]`)) {
		w.view.contentEl.querySelector<HTMLElement>(".sf-edit-btn")?.click();
		await settle();
	}
	const el = w.view.contentEl.querySelector<HTMLInputElement>(`[data-sf-inspector-input="${name}"]`);
	if (!el) throw new Error(`no input for ${name}`);
	el.value = value;
	el.dispatchEvent(new Event("input", { bubbles: true }));
}

function originInput(w: World): HTMLInputElement {
	const el = w.view.contentEl.querySelector<HTMLInputElement>('[data-sf-inspector-input="origin"]');
	if (!el) throw new Error("no input for origin");
	return el;
}

/** The editor moves to `file`, as Obsidian reports it (the follow is debounced too). */
function activate(w: World, file: TFile): void {
	const leaf = new WorkspaceLeaf();
	leaf.view.getViewType = vi.fn(() => "markdown");
	leaf.view.file = file;
	w.app.workspace._trigger("active-leaf-change", leaf);
}

function selectTab(w: World, id: string): void {
	const tab = w.view.contentEl.querySelector<HTMLElement>(`.sf-tab[data-view-id="${id}"]`);
	if (!tab) throw new Error(`no tab ${id}`);
	tab.click();
}

describe("subject changes (ADR-8): trailing debounce", () => {
	it("five `changed` events within the debounce window cause one re-render, after the last one settles", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);

		for (let i = 0; i < 5; i++) {
			w.app.metadataCache._trigger("changed", HARBOUR);
			await vi.advanceTimersByTimeAsync(40);
		}
		// The window restarts with every event: nothing has drawn yet, not even the first.
		expect(renders(w)).toBe(before);
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 40 - 1);
		expect(renders(w)).toBe(before);

		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(renders(w)).toBe(before + 1);

		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		expect(renders(w)).toBe(before + 1);
	});

	it("a change to another file does not re-render", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);
		w.app.metadataCache._trigger("changed", createMockTFile({ path: "Elsewhere.md" }));
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		expect(renders(w)).toBe(before);
	});

	it("a pending re-render is dropped when the subject moves on during the window", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);

		activate(w, LIGHTHOUSE);
		await vi.advanceTimersByTimeAsync(1);
		// Still on the Old Harbour: its change schedules a redraw that comes due after the follow.
		w.app.metadataCache._trigger("changed", HARBOUR);
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
		await settle();
		expect(renders(w)).toBe(before + 1); // the follow drew the Lighthouse

		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		await settle();
		// The Old Harbour's redraw came due on the Lighthouse: it draws nothing.
		expect(renders(w)).toBe(before + 1);
	});

	it("a `changed` while a field is protected draws nothing, then or after the window", async () => {
		const w = await open({ dataviewReady: true, frontmatter: { origin: "Coast" } });
		await typeDraft(w, "origin", "Highlands");
		const typedInto = originInput(w);
		const reads = vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length;

		w.app.metadataCache._trigger("changed", HARBOUR);
		// The redraw is owed (ADR-42): the editor and the context take the change, which reads the cache.
		expect(vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length).toBeGreaterThan(reads);

		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		await settle();
		// No redraw replaced the field, and the draft is still in it.
		expect(originInput(w)).toBe(typedInto);
		expect(typedInto.value).toBe("Highlands");
	});

	it("a field turning protected cancels the pending re-render: the owed redraw is the only one", async () => {
		const w = await open({ dataviewReady: true, frontmatter: { origin: "Coast" } });
		await typeDraft(w, "origin", "Coast"); // edit mode, no draft yet

		w.app.metadataCache._trigger("changed", HARBOUR); // clean: a redraw is scheduled
		await vi.advanceTimersByTimeAsync(10);
		await typeDraft(w, "origin", "Highlands");
		w.app.metadataCache._trigger("changed", HARBOUR); // protected: the redraw is owed instead
		await vi.advanceTimersByTimeAsync(10);
		const beforeOwed = originInput(w);
		// Typing the file's value back clears the guard, and the owed redraw runs at once.
		await typeDraft(w, "origin", "Coast");
		await settle();
		const afterOwed = originInput(w);
		expect(afterOwed).not.toBe(beforeOwed);

		// The redraw scheduled before the field turned protected was cancelled, not merely skipped at
		// its due time: the guard is gone by then, so it would redraw a second time.
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		await settle();
		expect(originInput(w)).toBe(afterOwed);
	});

	it("a pending re-render is dropped when the view closes", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);
		w.app.metadataCache._trigger("changed", HARBOUR);
		await w.view.onClose();
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
		expect(renders(w)).toBe(before);
	});
});

describe.each(["dataview:index-ready", "dataview:api-ready"])("%s (ADR-8, PRD F3 AC-4)", (event) => {
	it("redraws the Codex tab, drawing the view section where the native one was", async () => {
		const w = await open({ dataviewReady: false });
		expect(nightWatchRows(w)).toBe(0);
		const before = renders(w);

		w.dv.index.initialized = true;
		w.app.metadataCache.trigger(event);
		await settle();
		await settle();

		expect(renders(w)).toBe(before + 1);
		expect(nightWatchRows(w)).toBe(1);
	});

	it("does not redraw another tab", async () => {
		const w = await open({ dataviewReady: false });
		selectTab(w, NAVIGATOR_TAB_ID);
		await settle();
		const before = renders(w);
		// Any redraw, of any tab, resolves the subject again: it reads the metadata cache.
		const reads = vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length;

		w.dv.index.initialized = true;
		w.app.metadataCache.trigger(event);
		await settle();

		expect(renders(w)).toBe(before);
		expect(vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length).toBe(reads);
	});

	it("is registered with the view and released when it unloads", async () => {
		const w = await open({ dataviewReady: false });
		expect(w.app.metadataCache._eventRegistrations.get(event)?.length).toBe(1);

		await w.view.onClose();
		w.view.unload();

		expect(w.app.metadataCache._eventRegistrations.has(event)).toBe(false);
	});
});

describe("view-store changes: the panel plans from the refreshed section snapshot", () => {
	it("redraws only once the snapshot holds the new records, and draws the new section", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);
		let release: () => void = () => {};
		w.snapshotGate.hold = new Promise<void>((r) => { release = r; });

		await w.store.setRecord("rumours", USER_SECTION);
		await settle();
		await settle();
		// The panel's own read has landed; the snapshot's has not: no render may plan from the old records.
		expect(w.plannedFrom.slice(before).every((keys) => keys.includes("rumours"))).toBe(true);
		expect(w.view.contentEl.textContent).not.toContain("Harbour rumours");

		release();
		w.snapshotGate.hold = null;
		await settle();
		await settle();

		expect(renders(w)).toBe(before + 1);
		expect(w.plannedFrom.slice(before)).toEqual([["rumours"]]);
		expect(w.view.contentEl.textContent).toContain("Harbour rumours");
	});

	it("a store write that moves no section record does not redraw the Codex tab", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);
		await w.store.setRecord("skills", { ...USER_SECTION, kind: "collection", sectionKinds: undefined, source: "90 Views/Skills.md", commandName: "Skills" });
		await settle();
		await settle();
		expect(renders(w)).toBe(before);
	});
});

describe("settings saves: a `codexSections` change redraws the Codex tab (PRD F7 AC-2/3)", () => {
	/** As Library › Sections does it: edit the settings in place, then save. */
	function switchOff(w: World, id: string): void {
		w.settings.codexSections = { ...w.settings.codexSections, location: { order: [], off: [id] } };
		w.sections.settingsSaved();
	}

	it("a section switched off is gone without any other trigger", async () => {
		const w = await open({ dataviewReady: true });
		expect(nightWatchRows(w)).toBe(1);
		const before = renders(w);

		switchOff(w, "location.scenes-here");
		await settle();
		await settle();

		expect(renders(w)).toBe(before + 1);
		expect(nightWatchRows(w)).toBe(0);
	});

	it("a save that leaves `codexSections` as drawn does not redraw", async () => {
		const w = await open({ dataviewReady: true });
		const before = renders(w);
		w.settings.linkClickAction = "open";
		w.sections.settingsSaved();
		await settle();
		expect(renders(w)).toBe(before);
	});

	it("does not redraw another tab", async () => {
		const w = await open({ dataviewReady: true });
		selectTab(w, NAVIGATOR_TAB_ID);
		await settle();
		const before = renders(w);
		// Any redraw, of any tab, resolves the subject again: it reads the metadata cache.
		const reads = vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length;
		switchOff(w, "location.scenes-here");
		await settle();
		expect(renders(w)).toBe(before);
		expect(vi.mocked(w.app.metadataCache.getFileCache).mock.calls.length).toBe(reads);
	});

	it("while a field is protected the redraw is owed: the draft stays, the change draws once the field is clean", async () => {
		const w = await open({ dataviewReady: true, frontmatter: { origin: "Coast" } });
		await typeDraft(w, "origin", "Highlands");
		const typedInto = originInput(w);

		switchOff(w, "location.scenes-here");
		await settle();
		expect(originInput(w)).toBe(typedInto);
		expect(typedInto.value).toBe("Highlands");

		// Typing the file's value back clears the guard, and the owed redraw runs at once.
		await typeDraft(w, "origin", "Coast");
		await settle();
		await settle();
		expect(originInput(w)).not.toBe(typedInto);
	});

	it("the listener goes with the view: closing unsubscribes it", async () => {
		const w = await open({ dataviewReady: true });
		expect(w.feedListeners()).toBe(1);
		await w.view.onClose();
		expect(w.feedListeners()).toBe(0);
	});
});

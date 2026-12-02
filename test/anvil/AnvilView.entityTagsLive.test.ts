/**
 * AnvilView — an entity tag change re-renders every open Anvil once (spec 011, T3.4).
 *
 * A REAL `AnvilView`, built from the same `buildAnvilCodexOpts` the plugin uses, over a REAL
 * wired Library and a REAL `EntityTagRegistry`. One `registry.set` must reach each open Anvil as
 * one render, whichever layout it shows: not none (a layout that ignores the Library signal),
 * not two (the Library signal and a second path both drawing), not one per note.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-3.md — T3.4
 * @ref PRD/F2-AC5
 * @ref SDD/Quality Requirements (one re-render per registry change)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Plugin, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import { buildAnvilCodexOpts } from "anvil/anvilCodexOpts";
import { wireLibrary, type LibraryHost, type LibraryWiring } from "library/wireLibrary";
import { ViewStore } from "store/ViewStore";
import type { PluginDataPort, StoryForgeData } from "store/types";
import { DEFAULT_SETTINGS, normalizeSettings } from "types/index";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import { createFileClassCache } from "fileclass/fileClassVault";
import { DEFAULT_FILE_CLASSES_FOLDER } from "types/index";
import { draftInto, inputIn, mara, seedVault } from "../helpers/paneFixture";

const RENAMED: EntityTags = { ...DEFAULT_ENTITY_TAGS, scene: "draft/scene" };

const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const scenes = [1, 2, 3].map((n) => createMockTFile({ basename: `Scene ${n}`, path: `10 Manuscript/WoM/Scene ${n}.md` }));
const FILES = [book, ...scenes];

function sceneCache(): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#draft/scene")],
		frontmatter: { act: 1, order: 1, status: "draft", when: "Night 1" },
		frontmatterLinks: [createMockFrontmatterLink("book", "Wardens of Moonharbor")],
	});
}

function makeApp(): App {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>([
		[book, createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")] })],
		...scenes.map((s): [TFile, CachedMetadata] => [s, sceneCache()]),
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => (l === book.basename ? book : null));
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => FILES.find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(FILES);
	app.metadataCache.resolvedLinks = Object.fromEntries(scenes.map((s) => [s.path, { [book.path]: 1 }]));
	app.workspace.getActiveFile = vi.fn(() => book);
	return app;
}

interface World {
	readonly tags: EntityTagRegistry;
	readonly library: LibraryWiring;
	/** Library listeners the open Anvils hold right now. */
	readonly subscribers: { count: number };
	open(): Promise<AnvilView>;
	/** An Anvil in the document with the editor pane open on Mara (the pane fixture's vault). */
	openPane(): Promise<AnvilView>;
}

const opened: AnvilView[] = [];
afterEach(async () => {
	while (opened.length > 0) {
		const view = opened.pop();
		view?.contentEl.remove();
		await view?.onClose();
	}
	vi.restoreAllMocks();
});

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setTimeout(r, 0)); };

async function makeWorld(app: App = makeApp()): Promise<World> {
	let storedTags: unknown = {};
	const tags = new EntityTagRegistry({ read: () => storedTags, save: async (o) => { storedTags = o; } });
	let data: StoryForgeData = { views: {}, settings: { ...DEFAULT_SETTINGS } };
	const port: PluginDataPort = { load: async () => structuredClone(data), save: async (d) => { data = structuredClone(d as StoryForgeData); } };
	const views = new ViewStore(port);
	const host: LibraryHost = Object.assign(new Plugin(app), { settings: normalizeSettings({}), saveSettings: async (): Promise<void> => {} });
	const library = await wireLibrary(host, views, tags);
	const subscribers = { count: 0 };
	const codex = buildAnvilCodexOpts({
		library: {
			...library,
			onChange: (l) => {
				subscribers.count++;
				const off = library.onChange(l);
				return () => { subscribers.count--; off(); };
			},
		},
		getRecord: async (id) => (await views.getViews())[id],
		gate: { evaluate: vi.fn(), requestConsent: vi.fn(), requestReConsent: vi.fn() },
		createEngine: () => undefined,
		getCardByCollection: () => ({}),
		getDisabledCards: () => [],
		onCardSelect: () => {},
		openLibrary: () => {},
		openEntityTags: () => {},
	});
	const build = async (withPane: boolean): Promise<AnvilView> => {
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = app;
		const editor = withPane
			? { getDock: () => "bottom" as const, fileClasses: createFileClassCache(app, () => DEFAULT_FILE_CLASSES_FOLDER, () => {}) }
			: undefined;
		const view = new AnvilView(leaf, {
			drill: vi.fn(),
			codex,
			editor,
			settings: { getLinkClickAction: () => "drill", getEntityTags: () => tags.current() },
		});
		opened.push(view);
		await view.onOpen();
		return view;
	};
	return {
		tags, library, subscribers,
		open: async () => build(false),
		openPane: async () => {
			const view = await build(true);
			document.body.appendChild(view.contentEl);
			view.inspect(mara);
			return view;
		},
	};
}

const body = (view: AnvilView): HTMLElement => view.contentEl.querySelector<HTMLElement>(".sf-ws-body")!;
const timelineCards = (view: AnvilView): number => body(view).querySelectorAll(".sf-tl-card").length;

/** Renders of the layout: every render empties the body first. */
function countRenders(view: AnvilView): { readonly count: number } {
	const spy = vi.spyOn(body(view), "empty");
	return { get count() { return spy.mock.calls.length; } };
}

describe("AnvilView — an entity tag change", () => {
	it("re-renders the Timeline from the new scene tag, once and not once per note", async () => {
		const w = await makeWorld();
		const view = await w.open();
		view.setLayout("timeline");
		expect(timelineCards(view)).toBe(0);
		const renders = countRenders(view);

		await w.tags.set(RENAMED);
		await settle();

		expect(timelineCards(view)).toBe(scenes.length);
		expect(renders.count).toBe(1);
	});

	it("re-renders the Codex once, though the Library signal repaints it too", async () => {
		const w = await makeWorld();
		const view = await w.open();
		view.setLayout("codex");
		const renders = countRenders(view);

		await w.tags.set(RENAMED);
		await settle();

		expect(renders.count).toBe(1);
	});

	it("re-renders every open Anvil once", async () => {
		const w = await makeWorld();
		const first = await w.open();
		const second = await w.open();
		first.setLayout("timeline");
		second.setLayout("plotgrid");
		const renders = [countRenders(first), countRenders(second)];

		await w.tags.set(RENAMED);
		await settle();

		expect(renders.map((r) => r.count)).toEqual([1, 1]);
		expect(timelineCards(first)).toBe(scenes.length);
	});

	it("lets go of the signal on close: a later change reaches it no more", async () => {
		const w = await makeWorld();
		const view = await w.open();
		view.setLayout("timeline");
		expect(w.subscribers.count).toBe(1);

		await view.onClose();
		expect(w.subscribers.count).toBe(0);
		await expect(w.tags.set(RENAMED)).resolves.toBeUndefined();
		await settle();
	});
});

describe("AnvilView — an entity tag change while the editor pane holds an edit", () => {
	async function paneWorld(): Promise<{ readonly w: World; readonly view: AnvilView }> {
		const app = new App();
		seedVault(app);
		const w = await makeWorld(app);
		return { w, view: await w.openPane() };
	}

	it("keeps the draft box, its text and its focus: the redraw is owed, not run", async () => {
		const { w, view } = await paneWorld();
		const levelBox = draftInto(view.contentEl, "level", "5");
		const renders = countRenders(view);

		await w.tags.set(RENAMED);
		await settle();

		expect(inputIn(view.contentEl, "level")).toBe(levelBox);
		expect(levelBox.value).toBe("5");
		expect(document.activeElement).toBe(levelBox);
		expect(renders.count).toBe(0);
	});

	it("runs the owed redraw exactly once when focus leaves the field", async () => {
		const { w, view } = await paneWorld();
		const nameBox = inputIn(view.contentEl, "name");
		nameBox.focus();
		const renders = countRenders(view);

		await w.tags.set(RENAMED);
		await settle();
		expect(inputIn(view.contentEl, "name")).toBe(nameBox);
		expect(renders.count).toBe(0);

		nameBox.blur();
		await settle();

		expect(inputIn(view.contentEl, "name")).not.toBe(nameBox);
		expect(renders.count).toBe(1);
	});
});

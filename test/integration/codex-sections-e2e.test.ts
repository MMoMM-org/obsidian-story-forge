/**
 * Codex sections end to end (spec 016 T5.1, issue #11).
 *
 * One running plugin over a vault that holds the reference vault's story notes (`test/StoryForge/`,
 * `00 Meta` left out, so nothing is set up yet). Everything on the way is real: `onload`, the
 * "Set up story files" command and dialog, the bundled artifact index, the Workbench the plugin's
 * own `registerView` factory builds, Library › Sections from the plugin's settings tab, Import from
 * vault through its picker, the entity tag change through its dialog. Only Obsidian and Dataview are
 * mocks:
 *  - the in-memory vault, with a metadata cache, `resolvedLinks` and vault/cache events read from the
 *    same text (`indexNotes` in `test/helpers/referenceVault.ts`, as the parity test reads disk);
 *  - Dataview's `query`, answered by running the query in the test DQL evaluator
 *    (`test/helpers/dqlEvaluator.ts`) over the vault as it is at that moment, and handed back in the
 *    shapes Dataview ships (`{ successful, value: { type: "table" | "list", ... } }`, `Link` cells).
 *
 * Coverage of the SDD acceptance criteria (solution.md › Acceptance Criteria). "here" = this file.
 *
 * | Criterion | Covered by |
 * |-----------|------------|
 * | F1 AC-1 Scenes here from scenes-here.md, storyDay then name | here: "setup … draws the views"; test/sections/shippedParity.test.ts "sorts scene lists by story day, then name" |
 * | F1 AC-2 character: each scene once, pov marker | here: "setup … draws the views"; shippedParity "marks each row like the native section does" |
 * | F1 AC-3 object text links (scenes); lore text links (any note) | test/sections/shippedParity.test.ts "lists the native section's notes …", "lists lore notes referenced only in another note's text" |
 * | F1 AC-4 tag change re-tags unedited section notes | here: "a renamed scene tag …"; test/artifacts/planSetup.test.ts "retags exactly the section notes that use a changed tag" |
 * | F2 AC-1 Codex sections set, 7 files, 00 Meta/Sections, included | here: "setup …"; test/artifacts/StoryFilesModal.test.ts "a fresh vault lists four sets …" |
 * | F2 AC-2 unticked set writes no section note | test/artifacts/StoryFilesModal.test.ts "unticking the set drops its 7 files …" |
 * | F2 AC-3 an edited section note is kept (skip-edited) | here: "an edited section note is kept on update …"; planSetup "keeps an edited installed section note" |
 * | F2 AC-4 loading writes no section note | here: "setup …" (load step); test/integration/noWriteOnLoad.test.ts |
 * | F3 AC-1 installed + on + Dataview ready → view | here: "setup … draws the views"; test/integration/codex-sections.test.ts |
 * | F3 AC-2 missing / off / Dataview not ready → native, others unchanged | here: "Dataview removed …", "a section turned off …", "cold start …"; test/sections/sectionPlan.test.ts "the fallback is per section …" |
 * | F3 AC-3 results after a note switch discarded, order kept | test/sections/SectionSlots.test.ts "fillKindSections — stale results", "keeps plan order regardless of which query returns first" |
 * | F3 AC-4 api-ready / index-ready redraw the Codex tab | here: "cold start …"; test/views/sectionRedraw.test.ts |
 * | F3 AC-5 edit mode as before | test/integration/codex-sections.test.ts "edit mode is unchanged …" |
 * | F3 AC-6 tile, Facts, Fantasy, Reading order, Within, collections unchanged | test/panel/kindSectionsBaseline.test.ts; test/integration/codex-sections.test.ts "draws the native list exactly as …" |
 * | F4 AC-1 count N in the header | here: "setup … draws the views"; test/sections/drawViewSection.test.ts "draws the section label and a count …" |
 * | F4 AC-2 sf-empty: hide omits the section | test/sections/SectionSlots.test.ts "a section whose empty rule is hide removes its slot …" |
 * | F4 AC-3 empty text shown | test/sections/drawViewSection.test.ts "{text} → that text …" |
 * | F4 AC-4 no sf-empty → native empty text | test/sections/drawViewSection.test.ts "native → the built-in's native empty text …" |
 * | F5 AC-1 link click as a native row | test/integration/codex-sections.test.ts "a click on a view row drills into it …" |
 * | F5 AC-2 no write from a view section | here: "setup … draws the views" (drawing each kind's views writes nothing) |
 * | F6 AC-1 imported location section listed and drawn | here: "a user section imported …" |
 * | F6 AC-2 two kinds → both | here: "a user section imported …" (location and lore); test/sections/sectionPlan.test.ts "a user section for two kinds appears in both" |
 * | F6 AC-3 DataviewJS / Bases refused (C8) | test/import/sectionImport.test.ts "refuses a DataviewJS section …", "refuses a .base file …" |
 * | F6 AC-4 unknown kind refused, naming known kinds | test/import/sectionImport.test.ts "refuses an unknown kind, naming it and the known kinds (C8)" |
 * | F6 AC-5 Dataview absent → user sections hidden, one hint | here: "a user section imported …"; test/sections/SectionSlots.test.ts "Dataview hint" |
 * | F7 AC-1 grouped by kind, name, provenance, source | here: "a user section imported …"; test/settings/SectionsList.test.ts "groups", "a row" |
 * | F7 AC-2 turned off → neither form | here: "a section turned off …"; test/main.codexSections.test.ts |
 * | F7 AC-3 moved → new order | here: "a section turned off …, a move …"; test/main.codexSections.test.ts "a reorder draws the new order at once" |
 * | F7 AC-4 remove drops record and ids, keeps the note | here: "a user section imported …" (remove step); test/settings/SectionsList.test.ts "confirming deletes the record, keeps the note …" |
 * | F7 AC-5 order and on/off survive a restart | here: "a section turned off …" (restart step) |
 * | Import from vault skips story-files notes (decision log T4.1) | here: "Import from vault …"; test/import/sectionImport.test.ts "ViewImporter.scanVault — notes installed by story files" |
 *
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Acceptance Criteria
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	App,
	Notice,
	WorkspaceLeaf,
	createMockDataviewApi,
	wireMemoryVault,
	type MemoryVault,
	type MockDataviewApi,
	type TFile,
} from "obsidian";
import { implOf } from "../mockImpl";
import { SIDEBAR_VIEW_TYPE } from "pluginConstants";
import { STORY_FILES_COMMAND_ID } from "artifacts/storyFilesWiring";
import type { SidebarView } from "views/SidebarView";
import type { SectionsList } from "settings/SectionsList";
import type { StoryForgeData } from "store/types";
import { DqlLink, runDql, type DqlValue } from "../helpers/dqlEvaluator";
import { REFERENCE_VAULT, indexNotes, parseNote, type NoteIndex } from "../helpers/referenceVault";
import { note as noteText, split } from "../tags/fixtures/renameRig";

vi.mock("bases/BasesAdapter", () => ({
	registerCodexView: vi.fn(() => false),
	isBasesAvailable: vi.fn(() => false),
	getBasesCapability: vi.fn(() => "disabled"),
}));

type Plugin = InstanceType<typeof import("main").default>;

const SECTIONS = "00 Meta/Sections";
/** The reference vault's story folders: the notes a writer has before setting anything up. */
const STORY_FOLDERS = ["10 Manuscript", "20 Planning", "30 Canon", "40 Timeline"];

const SALTY_GULL = "30 Canon/32 Locations/The Salty Gull.md";
const MARA = "30 Canon/31 Characters/Mara Stoneway.md";
const SCENE_1 = "10 Manuscript/Wardens of Moonharbor/Scene 1 - The Extinguished Fire.md";
const SCENE_2 = "10 Manuscript/Wardens of Moonharbor/Scene 2 - The Salty Gull.md";
const SCENE_5 = "10 Manuscript/Wardens of Moonharbor/Scene 5 - A Message in Salt.md";
const DYING_LIGHT = "20 Planning/The Dying Light.md";
const MOONFIRE = "30 Canon/34 Lore/The Moonfire.md";

/** The four kinds the task names, each with its view section's label. */
const SUBJECTS: ReadonlyArray<{ path: string; label: string }> = [
	{ path: SALTY_GULL, label: "Scenes here" },
	{ path: MARA, label: "Appears in" },
	{ path: SCENE_1, label: "Plotlines" },
	{ path: DYING_LIGHT, label: "Scenes" },
];

const USER_PATH = "90 Views/Mentions.md";
const USER_NOTE = [
	"---",
	"sf-view: true",
	"sf-version: 1",
	"sf-name: Mentions",
	"sf-engine: dataview-dql",
	"sf-placement: section",
	"sf-kinds: [location, lore]",
	"---",
	"",
	"```dataview",
	"LIST FROM [[]] SORT file.name ASC",
	"```",
	"",
].join("\n");

// ---------------------------------------------------------------------------
// World: the in-memory vault, an Obsidian-like index, Dataview, the plugin
// ---------------------------------------------------------------------------

interface World {
	app: App;
	mem: MemoryVault;
	plugin: Plugin;
	blob: { data: StoryForgeData };
	/** Writes to notes so far, by path (create, process, processFrontMatter). */
	writes: string[];
	dv: MockDataviewApi | null;
}

const worlds: World[] = [];
const views: SidebarView[] = [];

afterEach(async () => {
	await closeViews();
	for (const w of worlds.splice(0)) w.plugin._runCleanup();
	document.body.innerHTML = "";
	Notice._reset();
	vi.restoreAllMocks();
});

function storyNotes(): Map<string, string> {
	const out = new Map<string, string>();
	const walk = (dir: string): void => {
		for (const name of readdirSync(dir)) {
			const full = join(dir, name);
			if (statSync(full).isDirectory()) walk(full);
			else if (name.endsWith(".md")) out.set(relative(REFERENCE_VAULT, full).split("\\").join("/"), readFileSync(full, "utf8"));
		}
	};
	for (const folder of STORY_FOLDERS) walk(join(REFERENCE_VAULT, folder));
	return out;
}

function addFolders(mem: MemoryVault, path: string): void {
	const parts = path.split("/").slice(0, -1);
	for (let i = 1; i <= parts.length; i++) mem.folders.add(parts.slice(0, i).join("/"));
}

/**
 * Do what Obsidian does around the memory vault: answer the metadata cache, `resolvedLinks` and the
 * file lists from the notes' text, and after a write fire the vault event, then `changed`.
 */
function wireIndex(app: App, mem: MemoryVault, writes: string[]): () => NoteIndex {
	let cached: { key: string; index: NoteIndex } | null = null;
	const index = (): NoteIndex => {
		const entries = [...mem.files].filter(([p]) => p.endsWith(".md")).sort(([a], [b]) => a.localeCompare(b));
		const key = entries.map(([p, t]) => `${p}\u0000${t}`).join("\u0001");
		if (cached?.key !== key) cached = { key, index: indexNotes(entries.map(([p, t]) => parseNote(p, t))) };
		return cached.index;
	};
	const v = app.vault;
	const mc = app.metadataCache;
	const changed = (file: TFile): void => {
		v._trigger("modify", file);
		mc._trigger("changed", file, mem.files.get(file.path) ?? "", index().cacheOf(file.path) ?? {});
	};
	const create = implOf(vi.mocked(v.create))!;
	vi.mocked(v.create).mockImplementation(async (path: string, data: string) => {
		const file = await create(path, data);
		writes.push(path);
		v._trigger("create", file);
		mc._trigger("changed", file, data, index().cacheOf(path) ?? {});
		return file;
	});
	const process = implOf(vi.mocked(v.process))!;
	vi.mocked(v.process).mockImplementation(async (file: TFile, fn: (data: string) => string) => {
		const before = mem.files.get(file.path);
		const next = await process(file, fn);
		if (next !== before) { writes.push(file.path); changed(file); }
		return next;
	});
	vi.mocked(app.fileManager.processFrontMatter).mockImplementation(async (file: TFile, fn: (fm: Record<string, unknown>) => void) => {
		const text = mem.files.get(file.path);
		if (text === undefined) throw new Error(`File not found: ${file.path}`);
		const { fm, body } = split(text);
		fn(fm);
		const next = noteText(fm, body);
		if (next !== text) { mem.files.set(file.path, next); writes.push(file.path); changed(file); }
	});
	vi.mocked(mc.getFileCache).mockImplementation((file: TFile) => index().cacheOf(file.path));
	vi.mocked(mc.getFirstLinkpathDest).mockImplementation((link: string) => index().resolveLink(link));
	Object.defineProperty(mc, "resolvedLinks", { configurable: true, get: () => index().resolvedLinks });
	const files = (): TFile[] => [...mem.files.keys()].map((p) => v.getFileByPath(p)).filter((f): f is TFile => f !== null);
	vi.mocked(v.getMarkdownFiles).mockImplementation(() => files().filter((f) => f.extension === "md"));
	vi.mocked(v.getFiles).mockImplementation(files);
	return index;
}

/** Dataview's `Link` for an evaluator link; lists stay lists. */
function asDataview(dv: MockDataviewApi, value: DqlValue): unknown {
	if (value instanceof DqlLink) return dv.link(value.path);
	if (Array.isArray(value)) return value.map((e) => asDataview(dv, e));
	return value;
}

/** Dataview, enabled, answering `query` over the vault as it is now. */
function enableDataview(w: World, index: () => NoteIndex, opts: { indexReady: boolean }): MockDataviewApi {
	const dv = createMockDataviewApi({ initialized: opts.indexReady });
	dv.query.mockImplementation(async (source: string, originFile?: string) => {
		try {
			const result = runDql(source, index().pages, originFile ?? "");
			return {
				successful: true as const,
				value: result.type === "list"
					? { type: "list" as const, values: result.values.map((x) => asDataview(dv, x)) }
					: { type: "table" as const, headers: result.headers, values: result.values.map((r) => r.map((x) => asDataview(dv, x))) },
			};
		} catch (err) {
			return { successful: false as const, error: err instanceof Error ? err.message : String(err) };
		}
	});
	const anyApp = w.app as unknown as { plugins: { plugins: Record<string, unknown> } };
	anyApp.plugins = { plugins: { dataview: { api: dv } } };
	w.dv = dv;
	return dv;
}

/** Dataview switched off: the plugin is gone from the app. */
function removeDataview(w: World): void {
	delete (w.app as unknown as { plugins?: unknown }).plugins;
	w.dv = null;
}

async function startPlugin(w: Omit<World, "plugin"> & { plugin?: Plugin }): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const plugin = new StoryForgePlugin(w.app) as Plugin;
	plugin.loadData.mockImplementation(async () => structuredClone(w.blob.data));
	plugin.saveData.mockImplementation(async (d: unknown) => { w.blob.data = structuredClone(d as StoryForgeData); });
	await plugin.onload();
	return plugin;
}

let indexOf: (() => NoteIndex) | null = null;

async function world(opts: { dataview: boolean; indexReady?: boolean } = { dataview: true }): Promise<World> {
	const app = new App();
	const mem = wireMemoryVault(app);
	for (const [path, text] of storyNotes()) { mem.files.set(path, text); addFolders(mem, path); }
	const writes: string[] = [];
	const index = wireIndex(app, mem, writes);
	indexOf = index;
	app.workspace.openLinkText = vi.fn(async () => {});
	const partial = { app, mem, blob: { data: {} as StoryForgeData }, writes, dv: null as MockDataviewApi | null };
	if (opts.dataview) enableDataview(partial as World, index, { indexReady: opts.indexReady ?? true });
	const plugin = await startPlugin(partial);
	const w: World = { ...partial, plugin };
	worlds.push(w);
	return w;
}

/** Unload the plugin and load it again over the same data.json and vault (a restart). */
async function restart(w: World): Promise<void> {
	await closeViews();
	w.plugin._runCleanup();
	worlds.splice(worlds.indexOf(w), 1);
	w.plugin = await startPlugin(w);
	worlds.push(w);
}

// ---------------------------------------------------------------------------
// Set up story files through the command and its dialog
// ---------------------------------------------------------------------------

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
	const el = root.querySelector<T>(sel);
	if (!el) throw new Error(`not found: ${sel}`);
	return el;
};

function runCommand(plugin: Plugin, id: string): void {
	const cmd = plugin.addCommand.mock.calls.map((c: unknown[]) => c[0] as { id: string; callback?: () => void }).find((c) => c.id === id);
	if (!cmd?.callback) throw new Error(`no command ${id}`);
	cmd.callback();
}

/**
 * How long a wait on the setup may poll. The setup plans and writes every story file through the
 * mock vault; on a loaded CI runner that took over vitest's 1 s default (main CI 2026-12-15).
 * The waits end as soon as their condition holds, so a larger budget only bounds a real failure.
 */
const SETUP_WAIT = { timeout: 10_000 } as const;

/** Open "Set up story files", wait for its plan, press the primary button; return the notice text. */
async function setUpStoryFiles(w: World, expectButton?: RegExp): Promise<string> {
	runCommand(w.plugin, STORY_FILES_COMMAND_ID);
	await vi.waitFor(() => expect(document.querySelectorAll(".sf-story-set")).toHaveLength(4), SETUP_WAIT);
	// Scoped to this dialog: the capability screen (a modal of its own) may be open too.
	const primary = (): HTMLButtonElement => {
		const dialog = $(".sf-story-set").closest<HTMLElement>(".modal");
		if (!dialog) throw new Error("the story files dialog is not open");
		return $<HTMLButtonElement>(".sf-picker-foot button.mod-cta", dialog);
	};
	await vi.waitFor(() => expect(primary().disabled).toBe(false), SETUP_WAIT);
	if (expectButton) expect(primary().textContent).toMatch(expectButton);
	const before = Notice._instances.length;
	primary().click();
	await vi.waitFor(() => expect(Notice._instances.length).toBeGreaterThan(before), SETUP_WAIT);
	return Notice._instances[before]?.messageEl.textContent ?? "";
}

// ---------------------------------------------------------------------------
// The Workbench and its Codex sections
// ---------------------------------------------------------------------------

async function closeViews(): Promise<void> {
	for (const view of views.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
		view.unload();
	}
}

interface DrawnSection {
	label: string;
	/** Drawn from a view (the "View" label), not the built-in list. */
	view: boolean;
	count: string | null;
	links: string[];
	text: string;
}

function drawnSections(view: SidebarView): DrawnSection[] {
	return [...view.contentEl.querySelectorAll<HTMLElement>(".sf-section")].map((s) => ({
		label: s.querySelector(".sf-sec-label")?.textContent ?? "",
		view: s.querySelector(":scope > .sf-sec-head > .sf-sec-view") !== null,
		count: s.querySelector(":scope > .sf-sec-head > .sf-count")?.textContent ?? null,
		links: [...new Set([...s.querySelectorAll(":scope > .sf-sec-body [data-sf-link]")].map((a) => a.getAttribute("data-sf-link") ?? ""))],
		text: s.querySelector(":scope > .sf-sec-body")?.textContent ?? "",
	}));
}

function sectionNamed(view: SidebarView, label: string): DrawnSection | undefined {
	return drawnSections(view).find((s) => s.label === label);
}

/** Every section drawn and no view section still loading. */
async function settled(view: SidebarView): Promise<void> {
	await vi.waitFor(() => {
		expect(view.contentEl.querySelector(".sf-engine-host")?.childElementCount).toBeGreaterThan(0);
		expect(view.contentEl.querySelector('.sf-sec-body[aria-busy="true"]')).toBeNull();
	}, { interval: 1 });
	await new Promise((r) => { setTimeout(r, 0); });
}

/** A Workbench on `path`, as the plugin's own view factory builds it, once its sections have drawn. */
async function codexOf(w: World, path: string): Promise<SidebarView> {
	await closeViews();
	const file = w.app.vault.getFileByPath(path);
	if (!file) throw new Error(`no note ${path}`);
	w.app.workspace.getActiveFile = vi.fn(() => file);
	const call = w.plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === SIDEBAR_VIEW_TYPE);
	if (!call) throw new Error("the Workbench was never registered");
	const leaf = new WorkspaceLeaf();
	leaf.app = w.app;
	const view = (call[1] as (l: WorkspaceLeaf) => SidebarView)(leaf);
	(leaf as unknown as { view: unknown }).view = view;
	views.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	await settled(view);
	return view;
}

/** The settings tab's own Library › Sections list, painted into a detached host. */
async function sectionsList(w: World): Promise<HTMLElement> {
	const tab = w.plugin.addSettingTab.mock.calls[0]?.[0] as { sections: SectionsList } | undefined;
	if (!tab) throw new Error("no settings tab");
	const host = document.body.createDiv();
	await tab.sections.render(host);
	return host;
}

function libraryRow(host: HTMLElement, kind: string, label: string): HTMLElement {
	const row = [...host.querySelectorAll<HTMLElement>(`.sf-cs-group[data-kind="${kind}"] .sf-cs-item`)]
		.find((r) => r.querySelector(".sf-lb-name")?.textContent === label);
	if (!row) throw new Error(`no Library row ${label} under ${kind}`);
	return row;
}

function toggle(row: HTMLElement, on: boolean): void {
	const box = $<HTMLInputElement>(".sf-lb-cb", row);
	box.checked = on;
	box.dispatchEvent(new Event("change"));
}

const storyDay = (path: string): number | null => {
	const value = indexOf?.().notes.find((n) => n.file.path === path)?.frontmatter["storyDay"];
	return typeof value === "number" ? value : null;
};

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

// Each test runs one or more setups (see SETUP_WAIT): give the file room above vitest's 5 s default.
vi.setConfig({ testTimeout: 30_000 });

describe("Codex sections end to end — a fresh vault", () => {
	it("loading writes nothing; setup installs the seven section notes; the Codex draws the views for location, character, scene and plotline", async () => {
		const w = await world();
		await new Promise((r) => { setTimeout(r, 0); });
		expect(w.writes).toEqual([]);
		expect(vi.mocked(w.app.vault.createFolder)).not.toHaveBeenCalled();

		// Before setup: every section is native.
		for (const { path, label } of SUBJECTS) {
			const s = sectionNamed(await codexOf(w, path), label);
			expect(s?.view, `${label} on ${path} before setup`).toBe(false);
		}

		await setUpStoryFiles(w);
		const installed = [...w.mem.files.keys()].filter((p) => p.startsWith(`${SECTIONS}/`)).sort();
		expect(installed).toEqual([
			"appears-in.md", "book-scenes.md", "object-appears-in.md", "plotline-scenes.md", "referenced-by.md", "scene-plotlines.md", "scenes-here.md",
		].map((f) => `${SECTIONS}/${f}`));
		for (const p of installed) expect(w.mem.files.get(p), p).not.toContain("{{sf:");

		const drawn = new Map<string, DrawnSection>();
		for (const { path, label } of SUBJECTS) {
			const writes = w.writes.length;
			const s = sectionNamed(await codexOf(w, path), label);
			expect(s?.view, `${label} on ${path} after setup`).toBe(true);
			expect(s?.links.length, `${label} on ${path} lists notes`).toBeGreaterThan(0);
			expect(w.writes.length, "drawing writes nothing").toBe(writes);
			drawn.set(path, s!);
		}

		// F1 AC-1: Scenes here, by storyDay (no day first), then name; F4 AC-1: the count is the rows.
		const here = drawn.get(SALTY_GULL)!;
		expect(here.links).toEqual([SCENE_5, SCENE_2]);
		expect(storyDay(SCENE_5)).toBeNull();
		expect(here.count).toBe("2");
		// F1 AC-2: each scene once, the pov marker where Mara tells it.
		const appears = drawn.get(MARA)!;
		expect(new Set(appears.links).size).toBe(appears.links.length);
		expect(appears.count).toBe(String(appears.links.length));
		expect(appears.text).toContain("pov");
		// The queries ran with the open note as origin.
		expect(w.dv?.query).toHaveBeenCalledWith(expect.any(String), SALTY_GULL);
	});
});

describe("Codex sections end to end — Dataview removed", () => {
	it("draws the same notes natively for every kind, and natively while Dataview's index is not ready", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		const fromView = new Map<string, string[]>();
		for (const { path, label } of SUBJECTS) {
			const s = sectionNamed(await codexOf(w, path), label);
			expect(s?.view).toBe(true);
			fromView.set(path, s!.links);
		}

		removeDataview(w);
		for (const { path, label } of SUBJECTS) {
			const s = sectionNamed(await codexOf(w, path), label);
			expect(s?.view, `${label} on ${path} without Dataview`).toBe(false);
			// The same notes; only the order may differ (recorded deviation: scene lists by storyDay).
			expect([...(s?.links ?? [])].sort(), `${label} on ${path}`).toEqual([...fromView.get(path)!].sort());
		}

		const dv = enableDataview(w, indexOf!, { indexReady: false });
		const s = sectionNamed(await codexOf(w, SALTY_GULL), "Scenes here");
		expect(s?.view).toBe(false);
		expect(dv.query).not.toHaveBeenCalled();
	});
});

describe("Codex sections end to end — a user section", () => {
	it("imported from the Library is listed and drawn for both its kinds; without Dataview it is hidden behind one hint; removed, it leaves its note", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		w.mem.files.set(USER_PATH, USER_NOTE);
		addFolders(w.mem, USER_PATH);

		// Library › Sections › + Import from vault… → the picker → Import.
		const host = await sectionsList(w);
		$<HTMLButtonElement>(".sf-cs-add button", host).click();
		const row = await vi.waitFor(() => {
			const rows = [...document.querySelectorAll<HTMLElement>(".sf-catalog-row")];
			const found = rows.find((r) => r.querySelector(".sf-picker-path")?.textContent === USER_PATH);
			if (!found) throw new Error("the picker lists no Mentions");
			return found;
		});
		row.click();
		$<HTMLButtonElement>(".sf-catalog-act button").click();
		await vi.waitFor(() => expect(Object.values(w.blob.data.views ?? {}).some((r) => r.source === USER_PATH)).toBe(true));

		// Listed in the Library under both kinds, imported, drawn from its view.
		const lib = await sectionsList(w);
		for (const kind of ["location", "lore"]) {
			const r = libraryRow(lib, kind, "Mentions");
			expect(r.querySelector(".sf-lb-prov")?.textContent).toBe("imported");
			expect(r.querySelector(".sf-cs-src")?.textContent).toBe("view");
		}
		expect(libraryRow(lib, "location", "Scenes here").querySelector(".sf-lb-prov")?.textContent).toBe("built-in");

		for (const path of [SALTY_GULL, MOONFIRE]) {
			const s = sectionNamed(await codexOf(w, path), "Mentions");
			expect(s?.view, path).toBe(true);
			expect(s?.links.length, path).toBeGreaterThan(0);
		}

		// Without Dataview: hidden, one hint, and the Library says it needs Dataview.
		removeDataview(w);
		const view = await codexOf(w, SALTY_GULL);
		expect(sectionNamed(view, "Mentions")).toBeUndefined();
		expect(view.contentEl.querySelectorAll(".sf-dv-hint")).toHaveLength(1);
		expect(view.contentEl.querySelector(".sf-dv-hint")?.textContent).toContain("1 section needs Dataview.");
		const offLib = await sectionsList(w);
		expect(libraryRow(offLib, "location", "Mentions").querySelector(".sf-cs-src")?.textContent).toBe("needs Dataview");
		expect(libraryRow(offLib, "location", "Scenes here").querySelector(".sf-cs-src")?.textContent).toBe("built-in list");

		// Remove: the record and its ids go, the note stays.
		enableDataview(w, indexOf!, { indexReady: true });
		const rmLib = await sectionsList(w);
		$<HTMLButtonElement>(".sf-lb-action.is-remove", libraryRow(rmLib, "location", "Mentions")).click();
		await vi.waitFor(() => $<HTMLButtonElement>(".sf-lb-btn.is-warn", libraryRow(rmLib, "location", "Mentions")).click());
		await vi.waitFor(() => expect(Object.values(w.blob.data.views ?? {}).some((r) => r.source === USER_PATH)).toBe(false));
		expect(w.mem.files.get(USER_PATH)).toBe(USER_NOTE);
		expect(JSON.stringify(w.blob.data.settings?.codexSections ?? {})).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
		expect(sectionNamed(await codexOf(w, SALTY_GULL), "Mentions")).toBeUndefined();
	});
});

describe("Codex sections end to end — Library toggles and moves", () => {
	it("a section turned off is gone in both forms, a move draws the new order, both redraw the open Codex live and survive a restart", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		w.mem.files.set(USER_PATH, USER_NOTE);
		addFolders(w.mem, USER_PATH);
		// Import through the picker, as above.
		$<HTMLButtonElement>(".sf-cs-add button", await sectionsList(w)).click();
		const pick = await vi.waitFor(() => {
			const found = [...document.querySelectorAll<HTMLElement>(".sf-catalog-row")].find((r) => r.querySelector(".sf-picker-path")?.textContent === USER_PATH);
			if (!found) throw new Error("not listed yet");
			return found;
		});
		pick.click();
		$<HTMLButtonElement>(".sf-catalog-act button").click();
		await vi.waitFor(() => expect(Object.values(w.blob.data.views ?? {}).some((r) => r.source === USER_PATH)).toBe(true));

		const view = await codexOf(w, SALTY_GULL);
		const order = (): string[] => drawnSections(view).map((s) => s.label).filter((l) => l === "Scenes here" || l === "Mentions");
		await vi.waitFor(() => expect(order()).toEqual(["Scenes here", "Mentions"]));

		// Move Scenes here down: the open Codex redraws in the new order, with no other trigger.
		const lib = await sectionsList(w);
		$<HTMLButtonElement>(".sf-cs-down", libraryRow(lib, "location", "Scenes here")).click();
		await vi.waitFor(() => expect(order()).toEqual(["Mentions", "Scenes here"]));
		await settled(view);

		// Turn Scenes here off: gone from the open Codex at once, in both forms.
		toggle(libraryRow(await sectionsList(w), "location", "Scenes here"), false);
		await vi.waitFor(() => expect(sectionNamed(view, "Scenes here")).toBeUndefined());
		expect(sectionNamed(view, "Mentions")).toBeDefined();
		removeDataview(w);
		const native = await codexOf(w, SALTY_GULL);
		expect(sectionNamed(native, "Scenes here")).toBeUndefined();

		// A restart keeps both: off stays off (both forms), the order stays.
		await restart(w);
		expect(sectionNamed(await codexOf(w, SALTY_GULL), "Scenes here")).toBeUndefined();
		enableDataview(w, indexOf!, { indexReady: true });
		expect(sectionNamed(await codexOf(w, SALTY_GULL), "Scenes here")).toBeUndefined();
		toggle(libraryRow(await sectionsList(w), "location", "Scenes here"), true);
		const back = await codexOf(w, SALTY_GULL);
		expect(drawnSections(back).map((s) => s.label).filter((l) => l === "Scenes here" || l === "Mentions")).toEqual(["Mentions", "Scenes here"]);
		expect(sectionNamed(back, "Scenes here")?.view).toBe(true);
	});
});

describe("Codex sections end to end — a renamed scene tag", () => {
	it("re-tags the unedited section notes through the story-files planner, and the views still list the same scenes", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		const before = new Map<string, string[]>();
		for (const { path, label } of SUBJECTS) before.set(path, sectionNamed(await codexOf(w, path), label)!.links);

		const result = w.plugin.tagChanges.request("scene", "story/scene", "entity-tags");
		const rename = await vi.waitFor(() => {
			const btn = [...document.querySelectorAll<HTMLButtonElement>(".sf-tag-foot button.mod-cta")][0];
			if (!btn) throw new Error("no tag change dialog");
			return btn;
		});
		expect(rename.textContent).toMatch(/^Rename in \d+ notes$/);
		rename.click();
		expect((await result).status).toBe("done");

		const usesScene = ["appears-in.md", "book-scenes.md", "object-appears-in.md", "plotline-scenes.md", "referenced-by.md", "scenes-here.md"];
		for (const f of usesScene) {
			const text = w.mem.files.get(`${SECTIONS}/${f}`)!;
			expect(text, f).toContain("#story/scene");
			expect(text, f).not.toContain("#manuscript/scene");
		}
		expect(w.mem.files.get(SCENE_2)).toContain("story/scene");
		expect(w.blob.data.artifacts?.["section/scenes-here"]?.tags?.scene).toBe("story/scene");

		for (const { path, label } of SUBJECTS) {
			const s = sectionNamed(await codexOf(w, path), label);
			expect(s?.view, `${label} on ${path}`).toBe(true);
			expect(s?.links, `${label} on ${path}`).toEqual(before.get(path));
		}
	});
});

describe("Codex sections end to end — a plugin update", () => {
	it("an edited section note is kept on update, an unedited one is updated, and the Codex draws the edit", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		const editedPath = `${SECTIONS}/scenes-here.md`;
		const edited = w.mem.files.get(editedPath)!.replace("SORT storyDay ASC, file.name ASC", "SORT file.name ASC");
		expect(edited).not.toContain("storyDay ASC");
		await w.app.vault.process(w.app.vault.getFileByPath(editedPath)!, () => edited);

		// The next release changes both scenes-here and appears-in.
		const { artifactIndex } = await import("artifacts/artifactIndex");
		const { computeChecksum } = await import("consent/checksum");
		const saved = artifactIndex.entries.slice();
		try {
			for (const [i, e] of artifactIndex.entries.entries()) {
				if (e.id !== "section/scenes-here" && e.id !== "section/appears-in") continue;
				const source = `${e.source}\n<!-- changed in the next release -->\n`;
				artifactIndex.entries[i] = { ...e, source, checksum: await computeChecksum(source) };
			}
			await setUpStoryFiles(w, /^Update 1 file$/);
		} finally {
			artifactIndex.entries.splice(0, artifactIndex.entries.length, ...saved);
		}

		expect(w.mem.files.get(editedPath)).toBe(edited);
		expect(w.mem.files.get(`${SECTIONS}/appears-in.md`)).toContain("changed in the next release");
		// The edit sorts by name only: Scene 2 before Scene 5 (the shipped sort puts Scene 5, no day, first).
		const s = sectionNamed(await codexOf(w, SALTY_GULL), "Scenes here");
		expect(s?.view).toBe(true);
		expect(s?.links).toEqual([SCENE_2, SCENE_5]);
	});
});

describe("Codex sections end to end — Import from vault", () => {
	it("does not list the section notes the story files installed, and lists a user section note", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		w.mem.files.set(USER_PATH, USER_NOTE);
		addFolders(w.mem, USER_PATH);

		$<HTMLButtonElement>(".sf-cs-add button", await sectionsList(w)).click();
		const listed = await vi.waitFor(() => {
			const paths = [...document.querySelectorAll<HTMLElement>(".sf-catalog-row .sf-picker-path")].map((p) => p.textContent ?? "");
			if (paths.length === 0) throw new Error("the picker lists nothing yet");
			return paths;
		});
		expect(listed).toEqual([USER_PATH]);
	});
});

describe("Codex sections end to end — a cold start", () => {
	it("draws natively while Dataview's index is not ready, then dataview:index-ready redraws the view sections", async () => {
		const w = await world();
		await setUpStoryFiles(w);
		const dv = enableDataview(w, indexOf!, { indexReady: false });
		await restart(w);

		const view = await codexOf(w, SALTY_GULL);
		expect(sectionNamed(view, "Scenes here")?.view).toBe(false);
		expect(dv.query).not.toHaveBeenCalled();

		dv.index.initialized = true;
		w.app.metadataCache._trigger("dataview:index-ready");
		await vi.waitFor(() => expect(sectionNamed(view, "Scenes here")?.view).toBe(true), { interval: 1 });
		await settled(view);
		expect(sectionNamed(view, "Scenes here")?.links).toEqual([SCENE_5, SCENE_2]);
	});
});

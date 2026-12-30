/**
 * T7.1b — the settings tab strip and the Library › Collections list (spec 008, Phase 7;
 * mockups-library.html L1, L2, L3, L8a, L9 and proposals P1, P4, P10–P14, P16, P17).
 *
 * The tab runs against a real `ViewStore` and a real `CollectionStore` over an in-memory
 * data blob, so "a click wrote something" is read back from the store, never from a spy alone.
 * The Cards list and the surfaces are T7.1c/T7.1d and are not exercised here.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { AbstractInputSuggest, App, Notice, TFile, wireMemoryVault } from "../__mocks__/obsidian";
import { computeChecksum } from "../../src/consent/checksum";
import { SettingsTab, type LibraryDeps } from "../../src/settings/SettingsTab";
import { ViewStore } from "../../src/store/ViewStore";
import type { PluginDataPort, StoryForgeData, ViewRecord } from "../../src/store/types";
import type { ConsentGate, ConsentDecision } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import type { IndexedNote } from "../../src/codex/collectionResolver";
import { CollectionStore } from "../../src/library/collectionStore";
import { createLibraryPort } from "../../src/library/settingsPort";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";
import { EntityTagRegistry } from "../../src/tags/EntityTagRegistry";
import { TagChangeService } from "../../src/tags/TagChangeService";
import type { TagChangeChoice, TagChangeOutcome } from "../../src/tags/applyTagChange";
import type { TagChangePlan } from "../../src/tags/planTagChange";
import { sentenceCaseViolations, visibleStrings } from "../helpers/sentenceCase";
import { closeSettings, openEntityTagsPage, openLibraryPage, openRoot, settle } from "../helpers/settingsPages";
import { DEFAULT_SETTINGS, LIBRARY_MIGRATED_HINT_ID, type PluginSettings } from "../../src/types/index";

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

const rec = (o: Partial<ViewRecord> = {}): ViewRecord => ({
	provenance: "imported",
	enabled: true,
	okayed: null,
	source: "30 Canon/Organizations/Organizations.base",
	engine: "bases",
	command: false,
	kind: "collection",
	surfaces: { anvil: true, workbench: false },
	...o,
});

/** The mockup's seed (L2a): Creatures from repo, Organizations a .base, Skills DQL, a DataviewJS script. */
function seedViews(): Record<string, ViewRecord> {
	return {
		creatures: rec({
			provenance: "curated",
			source: "00 Meta/Bases/Creatures.base",
			commandName: "Creatures",
			generated: {
				sourceChecksum: "s",
				params: { tag: "canon/creature", excludedFolders: ["00 Meta"] },
				instanceChecksum: "i",
				filePath: "00 Meta/Bases/Creatures.base",
				verify: true,
			},
		}),
		organizations: rec({ commandName: "Organizations" }),
		skills: rec({
			engine: "dataview-dql",
			source: "90 Views/Skills.md",
			commandName: "Skills",
			surfaces: { anvil: false, workbench: true },
			command: true,
			commandLabel: "Open skills",
		}),
		web: rec({
			engine: "dataviewjs",
			source: "90 Views/Relationship web.md",
			commandName: "Relationship web",
			okayed: { version: 2, checksum: "c" },
			surfaces: { anvil: false, workbench: true },
		}),
	};
}

const NOTES: IndexedNote[] = [
	{ path: "30 Canon/Characters/Mara.md", tags: ["canon/character"] },
	{ path: "30 Canon/Characters/Tobias.md", tags: ["canon/character"] },
	{ path: "30 Canon/Characters/Ilse.md", tags: ["canon/character"] },
	{ path: "00 Meta/Templates/Character.md", tags: ["canon/character"] },
	{ path: "30 Canon/Places/Harbor.md", tags: ["canon/location"] },
];

interface WorldOptions {
	views?: Record<string, ViewRecord>;
	settings?: Partial<PluginSettings>;
	/** Decision the gate returns for a record, by source path; the default is "consented". */
	decisions?: Record<string, ConsentDecision["status"]>;
	notes?: IndexedNote[];
	entityTags?: Readonly<EntityTags>;
	/** Notes a tag change plan finds: above zero the dialog (`confirm`) is asked. */
	planNotes?: number;
	/** The apply throws this message, after saving the tag when `afterSave` (E1f). */
	fail?: { readonly message: string; readonly afterSave: boolean };
	/** Leave the Entity tags wiring out: the host has no tag change service. */
	noTagChanges?: boolean;
}

function outcomeOf(plan: TagChangePlan, choice: TagChangeChoice): TagChangeOutcome {
	return {
		kind: plan.kind, from: plan.from, to: plan.to, choice, stepId: null, renamed: [], skipped: [], halfRenamed: [],
		tagsPropertyNotUpdated: [], stillCarry: 0, storyFiles: { written: [], skipped: [], failed: [] }, catalog: { updated: [], skipped: [] },
	};
}

/** The real registry and TagChangeService; plan, dialog and apply are its boundaries (spec 011 T8.5). */
function makeTagChanges(opts: WorldOptions) {
	let stored: unknown = { ...opts.entityTags };
	const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	const confirm = vi.fn(async (): Promise<TagChangeChoice | null> => "setting-only");
	const service = new TagChangeService({
		registry,
		plan: async (kind, from, to) => ({
			kind, from, to, notes: [], noteCount: opts.planNotes ?? 0, childCount: 0, mergeCount: 0, storyFiles: [], catalog: [], ownCollections: [],
		}),
		confirm,
		apply: async (plan, choice) => {
			if (opts.fail === undefined || opts.fail.afterSave) await registry.set({ ...registry.current(), [plan.kind]: plan.to });
			if (opts.fail !== undefined) throw new Error(opts.fail.message);
			return outcomeOf(plan, choice);
		},
	});
	return { registry, service, confirm };
}

function makeWorld(opts: WorldOptions = {}) {
	let data: StoryForgeData = { views: structuredClone(opts.views ?? seedViews()) };
	const port: PluginDataPort = {
		load: async () => structuredClone(data),
		save: async (d) => { data = structuredClone(d as StoryForgeData); },
	};
	const views = new ViewStore(port);
	const app = new App();
	const plugin = {
		app,
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" },
		settings: { ...DEFAULT_SETTINGS, ...opts.settings } as PluginSettings,
		saveSettings: vi.fn(async () => {}),
		// The real plugin always has its registry; read lazily, it is the one built below.
		entityTags: { current: () => registry.current() },
	};
	const { registry, service, confirm } = makeTagChanges(opts);
	const collections = new CollectionStore(createLibraryPort(views, plugin), () => registry.current());
	const gate = {
		evaluate: vi.fn(async (r: ViewRecord): Promise<ConsentDecision> => {
			const status = opts.decisions?.[r.source] ?? "consented";
			return status === "drift" ? { status, reason: "checksum" } : ({ status } as ConsentDecision);
		}),
		requestConsent: vi.fn(async () => true),
		requestReConsent: vi.fn(async () => true),
	};
	const importer = { scanVault: vi.fn(async () => []) };
	const registerCommand = vi.fn();
	const removeCommand = vi.fn();
	const openCapabilities = vi.fn();
	const browseRepo = vi.fn();
	const deps: LibraryDeps = {
		collections, notes: () => opts.notes ?? NOTES, openCapabilities, browseRepo,
		...(opts.noTagChanges ? {} : { entityTagFields: { tags: registry, changes: service, stillCarry: async () => null } }),
	};
	const noUndo = { setPersistence: async () => {}, clear: async () => {} };
	const tab = new SettingsTab(
		app, plugin as never, views, gate as unknown as ConsentGate, importer as unknown as ViewImporter, registerCommand, removeCommand, noUndo, deps,
	);
	return {
		tab, app, plugin, views, collections, gate, importer, registerCommand, removeCommand, openCapabilities, browseRepo,
		registry, service, confirm,
		stored: () => data.views ?? {},
	};
}

type World = ReturnType<typeof makeWorld>;

async function open(opts: WorldOptions = {}): Promise<World & { root: HTMLElement }> {
	const w = makeWorld(opts);
	document.body.appendChild(w.tab.containerEl);
	await openLibraryPage(w.tab);
	return { ...w, root: w.tab.containerEl };
}

afterEach(() => {
	document.body.innerHTML = "";
	Notice._reset();
	AbstractInputSuggest._byInput.clear();
});

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

const item = (root: ParentNode, id: string): HTMLElement => {
	const el = root.querySelector<HTMLElement>(`[data-collection-id="${id}"]`);
	if (!el) throw new Error(`no row for ${id}`);
	return el;
};
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel);
const text = (el: Element | null | undefined): string => (el?.textContent ?? "").trim();
const rowIds = (root: ParentNode): string[] =>
	[...root.querySelectorAll<HTMLElement>("[data-collection-id]")].map((e) => e.dataset["collectionId"] ?? "");
const switchOf = (root: ParentNode, id: string, surface: "Anvil" | "Workbench"): HTMLElement => {
	const el = [...item(root, id).querySelectorAll<HTMLElement>("[role=switch]")].find((s) => text(s).startsWith(surface));
	if (!el) throw new Error(`no ${surface} switch on ${id}`);
	return el;
};
const checkbox = (root: ParentNode, id: string): HTMLInputElement =>
	item(root, id).querySelector<HTMLInputElement>("input[type=checkbox]")!;
const button = (root: ParentNode, label: string): HTMLButtonElement | null =>
	[...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => text(b).replace(/\s*[▾▸]$/, "") === label) ?? null;
const flush = async (): Promise<void> => { await vi.waitFor(() => undefined); await new Promise((r) => setTimeout(r, 0)); };
async function click(el: Element | null): Promise<void> {
	if (!el) throw new Error("click target missing");
	el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	await flush();
}
async function configure(root: ParentNode, id: string): Promise<HTMLElement> {
	await click(button(item(root, id), "Configure"));
	const panel = q(item(root, id), "[role=region]");
	if (!panel) throw new Error(`configure panel for ${id} did not open`);
	return panel;
}
const settingNames = (el: ParentNode): string[] =>
	[...el.querySelectorAll("[data-setting-name]")].map((e) => e.getAttribute("data-setting-name") ?? "");

// ---------------------------------------------------------------------------
// (1) D1, D3, D5 (spec 013) — the root page, the Library page and the deep link
// ---------------------------------------------------------------------------

/** The root page's row named `name` (an entry or a setting). */
const rowNamed = (root: ParentNode, name: string): HTMLElement => {
	const row = [...root.querySelectorAll<HTMLElement>(".setting-item")].find((r) => text(r.querySelector(".setting-item-name")) === name);
	if (!row) throw new Error(`no row named ${name}`);
	return row;
};
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe("D1 · the root page", () => {
	it("draws the header, then the settings and entries in the signed-off order, with no tab strip", async () => {
		const w = makeWorld();
		const root = await openRoot(w.tab);
		expect(root.querySelector("[role=tablist]")).toBeNull();
		const header = q(root, ".sf-settings-header")!;
		expect(text(header)).toContain("Story Forge");
		expect(settingNames(root)).toEqual([
			"Link click action",
			"Open note from card title",
			"Library",
			"Entity tags",
			"FileClasses folder",
			"Included folders",
			"Excluded folders",
			"Stages",
			"Counts as written from",
			"Reset all view layouts",
			"Templates folder",
			"Schema reference folder",
			"Sections folder",
			"Set up story files",
			"Keep undo history across restarts",
			"Clear undo history",
		]);
		expect(header.compareDocumentPosition(rowNamed(root, "Link click action")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect([...root.querySelectorAll(".setting-item-heading")].map(text)).toEqual(["Vault folders", "Scene stages", "View layouts", "Story files", "Undo history"]);
		expect(w.tab.icon).toBe("hammer");
	});

	it("keeps the Library's rows off the root page, and its folder setting on the Library page", async () => {
		const w = makeWorld();
		const root = await openRoot(w.tab);
		expect(rowIds(root)).toHaveLength(0);
		expect(settingNames(root)).not.toContain("Folder for collections from the repo");
		const page = await openLibraryPage(w.tab);
		expect(rowIds(page)).toHaveLength(8);
		expect(settingNames(page).filter((n) => n === "Folder for collections from the repo")).toHaveLength(1);
		// Nothing of the old long page is left: no Views list, no Curated bases folder row.
		for (const gone of ["Views", "Curated bases folder"]) expect(settingNames(page)).not.toContain(gone);
	});

	// #154: the summaries are read at layout ready, so the first open draws them and does not redraw
	// (a redraw would throw away an open confirm step, focus or a half-typed field).
	it("summarises the Library from layout ready: the first open draws the counts without a second draw", async () => {
		const w = makeWorld();
		await new Promise((resolve) => setTimeout(resolve, 0)); // the layout-ready read, through the store's loads
		const update = vi.spyOn(w.tab, "update");
		const root = await openRoot(w.tab);
		await settle();
		const cards = (await w.collections.cards()).length;
		expect(text(q(rowNamed(root, "Library"), ".setting-item-value"))).toBe(`8 collections · ${cards} cards`);
		expect(update).toHaveBeenCalledTimes(1);
	});

	it("still redraws the entries when a summary changed since it was last read", async () => {
		const w = makeWorld();
		await new Promise((resolve) => setTimeout(resolve, 0));
		const cards = await w.collections.cards();
		vi.spyOn(w.collections, "cards").mockResolvedValue(cards.slice(1));
		const update = vi.spyOn(w.tab, "update");
		await openRoot(w.tab);
		await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2));
		const root = await openRoot(w.tab);
		expect(text(q(rowNamed(root, "Library"), ".setting-item-value"))).toBe(`8 collections · ${cards.length - 1} cards`);
	});

	it("keeps the note about a per-collection override on Excluded folders", async () => {
		const root = await openRoot(makeWorld().tab);
		expect(text(q(rowNamed(root, "Excluded folders"), ".setting-item-description"))).toContain("A collection can use its own list instead");
	});
});

describe("D5 · a deep link highlights the page's entry (#75)", () => {
	it("highlights the Library entry, and the page opens with the collection's panel expanded and its tag focused", async () => {
		const w = makeWorld();
		document.body.appendChild(w.tab.containerEl);
		const root = await openRoot(w.tab);
		w.tab.reveal("library", { configure: "character" });
		expect(rowNamed(root, "Library").classList.contains("sf-entry-highlight")).toBe(true);
		expect(rowNamed(root, "Entity tags").classList.contains("sf-entry-highlight")).toBe(false);
		const page = await openLibraryPage(w.tab);
		expect(q(item(page, "character"), "[role=region]")).not.toBeNull();
		expect((document.activeElement as HTMLInputElement | null)?.getAttribute("aria-label")).toBe("Tag for Characters");
	});

	it("looks again when the root page is not drawn yet", async () => {
		const w = makeWorld();
		w.tab.reveal("library");
		const root = await openRoot(w.tab);
		await wait(80);
		expect(rowNamed(root, "Library").classList.contains("sf-entry-highlight")).toBe(true);
	});

	it("the Configure panel's 'Entity tags' link highlights that entry; its page focuses and selects the Character field (E1d)", async () => {
		const w = await open();
		const panel = await configure(w.root, "character");
		await click(button(panel, "Entity tags"));
		const root = await openRoot(w.tab);
		await wait(80);
		expect(rowNamed(root, "Entity tags").classList.contains("sf-entry-highlight")).toBe(true);
		await openEntityTagsPage(w.tab);
		const focused = document.activeElement as HTMLInputElement | null;
		expect(focused?.getAttribute("aria-label")).toBe("Character tag");
		expect([focused?.selectionStart, focused?.selectionEnd]).toEqual([0, "canon/character".length]);
	});
});

// ---------------------------------------------------------------------------
// (2) L2 / P11 — rows and badges
// ---------------------------------------------------------------------------

describe("L2 · rows and badges", () => {
	it("lists the rows in store order", async () => {
		const w = await open();
		const expected = (await w.collections.collections()).map((c) => c.id);
		expect(rowIds(w.root)).toEqual(expected);
		expect(rowIds(w.root)).toEqual(["character", "location", "object", "lore", "creatures", "organizations", "skills", "web"]);
		expect([...w.root.querySelectorAll("[data-collection-id] .sf-lb-name")].map(text)).toEqual([
			"Characters", "Locations", "Objects", "Lore", "Creatures", "Organizations", "Skills", "Relationship web",
		]);
	});

	it("gives every row a provenance badge, and an engine badge to non-built-ins only", async () => {
		const { root } = await open();
		const prov = (id: string): string => text(q(item(root, id), ".sf-lb-prov"));
		const eng = (id: string): string | null => { const e = q(item(root, id), ".sf-lb-eng"); return e ? text(e) : null; };
		expect(["character", "lore", "creatures", "organizations", "skills", "web"].map(prov)).toEqual(
			["built-in", "built-in", "from repo", "imported", "imported", "imported"],
		);
		expect(["character", "lore"].map(eng)).toEqual([null, null]);
		expect(["creatures", "organizations", "skills", "web"].map(eng)).toEqual(["Bases", "Bases", "Dataview", "DataviewJS"]);
	});

	it("shows a status badge only when something blocks the entry, and no Active/Disabled pill", async () => {
		const w = await open({ decisions: { "90 Views/Relationship web.md": "drift", "90 Views/Skills.md": "engine-missing" } });
		const stat = (id: string): string | null => { const e = q(item(w.root, id), ".sf-lb-stat"); return e ? text(e) : null; };
		expect(stat("web")).toBe("▲ Consent required");
		expect(stat("skills")).toBe("○ Needs Dataview");
		expect(["character", "creatures", "organizations"].map(stat)).toEqual([null, null, null]);
		expect(w.root.textContent).not.toMatch(/\bActive\b/);
		expect(w.root.querySelectorAll(".sf-lb-stat")).toHaveLength(2);
	});

	it("words the other blocked states: DataviewJS disabled and not on mobile", async () => {
		const w = await open({ decisions: { "90 Views/Relationship web.md": "dvjs-off", "30 Canon/Organizations/Organizations.base": "platform-restricted" } });
		expect(text(q(item(w.root, "web"), ".sf-lb-stat"))).toBe("○ DataviewJS disabled");
		expect(text(q(item(w.root, "organizations"), ".sf-lb-stat"))).toBe("○ Not available on mobile");
	});

	it("does not call a Bases or DQL row 'Consent required' (consent is a DataviewJS gate)", async () => {
		const w = await open({ decisions: { "90 Views/Skills.md": "not-consented", "30 Canon/Organizations/Organizations.base": "not-consented" } });
		expect(q(item(w.root, "skills"), ".sf-lb-stat")).toBeNull();
		expect(q(item(w.root, "organizations"), ".sf-lb-stat")).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// (3) L2 / P1 / P4 — checkbox and switches
// ---------------------------------------------------------------------------

describe("L2 · the checkbox and the two switches", () => {
	it("the checkbox calls setEnabled and the row shows the stored state", async () => {
		const w = await open();
		const spy = vi.spyOn(w.collections, "setEnabled");
		await click(checkbox(w.root, "organizations"));
		expect(spy).toHaveBeenCalledWith("organizations", false);
		await vi.waitFor(() => expect(w.stored()["organizations"]?.enabled).toBe(false));
		expect(checkbox(w.root, "organizations").checked).toBe(false);
	});

	it("labels the checkbox and the switches with the row name (P4)", async () => {
		const { root } = await open();
		expect(checkbox(root, "organizations").getAttribute("aria-label")).toBe("Enable Organizations");
		const anvil = switchOf(root, "organizations", "Anvil");
		expect(anvil.getAttribute("aria-label")).toBe("Show Organizations in the Anvil");
		expect(switchOf(root, "organizations", "Workbench").getAttribute("aria-label")).toBe("Show Organizations in the Workbench");
		expect(text(anvil)).toBe("Anvil");
	});

	it("the switches are role=switch with aria-checked from the stored values", async () => {
		const { root } = await open();
		const state = (id: string): string[] =>
			(["Anvil", "Workbench"] as const).map((s) => switchOf(root, id, s).getAttribute("aria-checked") ?? "");
		expect(state("character")).toEqual(["true", "true"]);
		expect(state("organizations")).toEqual(["true", "false"]);
		expect(state("skills")).toEqual(["false", "true"]);
		expect(switchOf(root, "organizations", "Anvil").getAttribute("role")).toBe("switch");
	});

	it("a switch saves at once, and flips its own state only", async () => {
		const w = await open();
		const spy = vi.spyOn(w.collections, "setSurface");
		await click(switchOf(w.root, "organizations", "Workbench"));
		expect(spy).toHaveBeenCalledWith("organizations", "workbench", true);
		await vi.waitFor(() => expect(w.stored()["organizations"]?.surfaces).toEqual({ anvil: true, workbench: true }));
		expect(switchOf(w.root, "organizations", "Workbench").getAttribute("aria-checked")).toBe("true");
		expect(switchOf(w.root, "organizations", "Anvil").getAttribute("aria-checked")).toBe("true");
	});

	it("a built-in's switch writes to the settings, not to a record", async () => {
		const w = await open();
		await click(switchOf(w.root, "object", "Workbench"));
		await vi.waitFor(() => expect(w.plugin.settings.builtInCollections["object"]?.workbench).toBe(false));
		expect(w.plugin.saveSettings).toHaveBeenCalled();
	});

	it("while the checkbox is off the switches are aria-disabled, keep their values, and ignore clicks", async () => {
		const w = await open({ settings: { builtInCollections: { lore: { enabled: false, anvil: true, workbench: false } } } });
		const anvil = switchOf(w.root, "lore", "Anvil");
		const bench = switchOf(w.root, "lore", "Workbench");
		expect([anvil, bench].map((s) => s.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
		expect([anvil, bench].map((s) => s.getAttribute("aria-checked"))).toEqual(["true", "false"]);
		const spy = vi.spyOn(w.collections, "setSurface");
		await click(bench);
		expect(spy).not.toHaveBeenCalled();
		expect(checkbox(w.root, "lore").checked).toBe(false);
	});

	it("re-checking restores the kept switches", async () => {
		const w = await open({ settings: { builtInCollections: { lore: { enabled: false, anvil: true, workbench: false } } } });
		await click(checkbox(w.root, "lore"));
		await vi.waitFor(() => expect(checkbox(w.root, "lore").checked).toBe(true));
		expect(switchOf(w.root, "lore", "Anvil").getAttribute("aria-disabled")).not.toBe("true");
		expect(switchOf(w.root, "lore", "Anvil").getAttribute("aria-checked")).toBe("true");
	});

	it("enabled with both switches off says 'Shown nowhere' and stays checked", async () => {
		const w = await open({ views: { off: rec({ commandName: "Parked", surfaces: { anvil: false, workbench: false } }) } });
		expect(checkbox(w.root, "off").checked).toBe(true);
		expect(text(q(item(w.root, "off"), ".sf-lb-hint"))).toBe("Shown nowhere. Turn on Anvil or Workbench to see it.");
	});

	it("turning the last switch off writes it but does not uncheck the row", async () => {
		const w = await open();
		await click(switchOf(w.root, "skills", "Workbench"));
		await vi.waitFor(() => expect(text(q(item(w.root, "skills"), ".sf-lb-hint"))).toContain("Shown nowhere"));
		expect(w.stored()["skills"]?.enabled).toBe(true);
	});

	it("ticking an unconsented DataviewJS row opens the consent modal first; cancel leaves it unticked", async () => {
		const w = await open({
			views: { web: { ...seedViews()["web"]!, enabled: false, okayed: null } },
			decisions: { "90 Views/Relationship web.md": "not-consented" },
		});
		w.gate.requestConsent.mockResolvedValueOnce(false);
		await click(checkbox(w.root, "web"));
		expect(w.gate.requestConsent).toHaveBeenCalledWith("web", expect.objectContaining({ engine: "dataviewjs" }));
		await flush();
		expect(w.stored()["web"]?.enabled).toBe(false);
		expect(checkbox(w.root, "web").checked).toBe(false);
	});

	it("ticking a drifted DataviewJS row opens the re-consent modal", async () => {
		const w = await open({
			views: { web: { ...seedViews()["web"]!, enabled: false } },
			decisions: { "90 Views/Relationship web.md": "drift" },
		});
		await click(checkbox(w.root, "web"));
		expect(w.gate.requestReConsent).toHaveBeenCalledWith("web", expect.anything());
	});
});

// ---------------------------------------------------------------------------
// (4) provenance governs remove
// ---------------------------------------------------------------------------

describe("L2 · configure and remove by provenance", () => {
	it("a built-in offers configure and no remove; from-repo and imported offer both", async () => {
		const { root } = await open();
		const actions = (id: string): string[] =>
			[...item(root, id).querySelectorAll<HTMLButtonElement>(".sf-lb-row > button.sf-lb-action")].map((b) => text(b).replace(/\s*[▾▸]$/, ""));
		for (const id of ["character", "location", "object", "lore"]) expect(actions(id)).toEqual(["Configure"]);
		for (const id of ["creatures", "organizations", "skills", "web"]) expect(actions(id)).toEqual(["Configure", "Remove"]);
	});

	it("configure is a disclosure button wired to its panel", async () => {
		const { root } = await open();
		const btn = button(item(root, "character"), "Configure")!;
		expect(btn.getAttribute("aria-expanded")).toBe("false");
		await click(btn);
		const open1 = button(item(root, "character"), "Configure")!;
		expect(open1.getAttribute("aria-expanded")).toBe("true");
		const panel = q(item(root, "character"), "[role=region]")!;
		expect(open1.getAttribute("aria-controls")).toBe(panel.id);
		expect(panel.getAttribute("aria-label")).toBe("Configure Characters");
		await click(open1);
		expect(q(item(root, "character"), "[role=region]")).toBeNull();
	});

	it("several panels can stay open together, each toggling on its own", async () => {
		const { root } = await open();
		await configure(root, "character");
		await configure(root, "skills");
		expect(root.querySelectorAll("[role=region]")).toHaveLength(2);
		await click(button(item(root, "character"), "Configure"));
		expect(root.querySelectorAll("[role=region]")).toHaveLength(1);
	});
});

// ---------------------------------------------------------------------------
// (5) L3 — the configure panels
// ---------------------------------------------------------------------------

describe("L3a · a built-in", () => {
	it("shows the tag, 'Same as Scope' and a live count that excludes the Scope folders", async () => {
		const { root } = await open();
		const panel = await configure(root, "character");
		expect((q(panel, "input[aria-label='Tag for Characters']") as HTMLInputElement).value).toBe("canon/character");
		expect(text(panel)).toContain("Same as Scope (00 Meta)");
		expect((q(panel, "input[type=checkbox]") as HTMLInputElement).checked).toBe(true);
		expect(text(q(panel, ".sf-lb-count"))).toBe("3 notes match: tagged canon/character, outside 00 Meta.");
	});

	it("a Scope edit changes the open panel's live count, with no reselect", async () => {
		const w = await open();
		const panel = await configure(w.root, "character");
		expect(text(q(panel, ".sf-lb-count"))).toContain("3 notes match");

		await w.collections.setScope({ excluded: [] });
		await new Promise((r) => setTimeout(r, 0));

		const after = q(item(w.root, "character"), ".sf-lb-count");
		expect(text(after)).toBe("4 notes match: tagged canon/character.");
	});

	it("says 'No notes match this tag.' in the warning style when nothing matches, and 1 note in the singular", async () => {
		const w = await open();
		const lore = await configure(w.root, "lore");
		expect(text(q(lore, ".sf-lb-count"))).toBe("No notes match this tag.");
		expect(q(lore, ".sf-lb-count")?.classList.contains("is-warn")).toBe(true);
		const loc = await configure(w.root, "location");
		expect(text(q(loc, ".sf-lb-count"))).toBe("1 note matches: tagged canon/location, outside 00 Meta.");
		expect(q(loc, ".sf-lb-count")?.classList.contains("is-warn")).toBe(false);
	});

	it("unchecking 'Same as Scope' reveals a list prefilled with Scope's, saved on change, and the count follows", async () => {
		const w = await open();
		const panel = await configure(w.root, "character");
		await click(q(panel, "input[type=checkbox]"));
		const list = q<HTMLInputElement>(item(w.root, "character"), "input[aria-label='Excluded folders for Characters']")!;
		expect(list.value).toBe("00 Meta");
		list.value = "30 Canon/Characters, Drafts";
		list.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(w.plugin.settings.builtInCollections["character"]?.excludedFolders).toEqual(["30 Canon/Characters", "Drafts"]));
		expect(text(q(item(w.root, "character"), ".sf-lb-count"))).toBe(
			"1 note matches: tagged canon/character, outside 30 Canon/Characters, Drafts.",
		);
	});

	it("re-checking 'Same as Scope' drops the own list", async () => {
		const w = await open({ settings: { builtInCollections: { character: { excludedFolders: ["Drafts"] } } } });
		const panel = await configure(w.root, "character");
		const box = q<HTMLInputElement>(panel, "input[type=checkbox]")!;
		expect(box.checked).toBe(false);
		await click(box);
		await vi.waitFor(() => expect(w.plugin.settings.builtInCollections["character"]?.excludedFolders).toBeUndefined());
	});

	it("names Scope's Included folders in the count line, before the excluded ones (L1)", async () => {
		const notes = [...NOTES, { path: "Novels/Ashfall/Wren.md", tags: ["canon/character"] }];
		const w = await open({ notes, settings: { includedFolders: ["Novels/Ashfall"] } });
		const panel = await configure(w.root, "character");
		expect(text(q(panel, ".sf-lb-count"))).toBe("1 note matches: tagged canon/character, inside Novels/Ashfall, outside 00 Meta.");
	});

	it("names only the Included folders when nothing is excluded (L1)", async () => {
		const notes = [...NOTES, { path: "Novels/Ashfall/Wren.md", tags: ["canon/character"] }, { path: "Novels/Other/Kit.md", tags: ["canon/character"] }];
		const w = await open({ notes, settings: { includedFolders: ["Novels/Ashfall", "Novels/Other"], excludedFolders: [] } });
		const panel = await configure(w.root, "character");
		expect(text(q(panel, ".sf-lb-count"))).toBe("2 notes match: tagged canon/character, inside Novels/Ashfall, Novels/Other.");
	});

	it("explains that folders narrow the selection, and that a built-in is disabled, not removed or renamed (L1)", async () => {
		const { root } = await open();
		const panel = await configure(root, "character");
		expect(text(panel)).toContain("Selection is by tag; folders narrow it. A built-in can be disabled but not removed or renamed.");
		expect(text(panel)).not.toContain("folders only ever exclude");
		expect(text(panel)).toContain("A built-in can be disabled but not removed or renamed.");
		expect(q(panel, "input[aria-label='Name']")).toBeNull();
	});
});

describe("E2a · a built-in's Tag field edits the entity tag (spec 011 T8.5)", () => {
	const tagField = (root: ParentNode, label = "Characters"): HTMLInputElement =>
		q<HTMLInputElement>(root, `input[aria-label='Tag for ${label}']`)!;
	const tagMessage = (root: ParentNode): HTMLElement => q<HTMLElement>(item(root, "character"), ".sf-et-refusal")!;
	async function commit(input: HTMLInputElement, value: string): Promise<void> {
		input.value = value;
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		await flush();
	}
	const keydown = (el: HTMLElement, key: string): KeyboardEvent => {
		const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
		el.dispatchEvent(e);
		return e;
	};

	it("shows the character entity tag, editable, with the 'used everywhere' sentence (F1-AC2)", async () => {
		const w = await open({ entityTags: { ...DEFAULT_ENTITY_TAGS, character: "people" } });
		const panel = await configure(w.root, "character");
		const input = tagField(panel);
		expect(input.value).toBe("people");
		expect(input.readOnly).toBe(false);
		expect(text(q(panel, ".sf-lb-desc"))).toBe("This is the character tag Story Forge uses everywhere. Also in Entity tags.");
	});

	it("names each built-in's own kind in the sentence", async () => {
		const w = await open();
		const nouns: Array<[string, string]> = [["location", "location"], ["object", "object"], ["lore", "lore"]];
		for (const [id, noun] of nouns) {
			const panel = await configure(w.root, id);
			expect(text(q(panel, ".sf-lb-desc"))).toBe(`This is the ${noun} tag Story Forge uses everywhere. Also in Entity tags.`);
		}
	});

	it("offers the vault's tags, as the Entity tags field does", async () => {
		const notes: IndexedNote[] = [{ path: "a.md", tags: ["people"] }, { path: "b.md", tags: ["places"] }];
		const w = await open({ notes });
		const input = tagField(await configure(w.root, "character"));
		input.value = "pe";
		expect(await AbstractInputSuggest._byInput.get(input)?._suggest()).toEqual(["people"]);
	});

	it("commits through TagChangeService.request(kind, raw, 'configure'), never through the collection store", async () => {
		const w = await open();
		const request = vi.spyOn(w.service, "request");
		const configureBuiltIn = vi.spyOn(w.collections, "configureBuiltIn");
		const panel = await configure(w.root, "character");
		await commit(tagField(panel), "cast");
		expect(request).toHaveBeenCalledWith("character", "cast", "configure");
		expect(w.registry.current().character).toBe("cast");
		expect(configureBuiltIn).not.toHaveBeenCalled();
		expect(w.plugin.settings.builtInCollections).toEqual({});
	});

	it("after a change the field and the count line read the new tag from the registry", async () => {
		const notes: IndexedNote[] = [
			{ path: "30 Canon/Characters/Mara.md", tags: ["cast"] },
			{ path: "30 Canon/Characters/Tobias.md", tags: ["cast"] },
			{ path: "30 Canon/Characters/Ilse.md", tags: ["canon/character"] },
		];
		const w = await open({ notes });
		const panel = await configure(w.root, "character");
		expect(text(q(panel, ".sf-lb-count"))).toBe("1 note matches: tagged canon/character, outside 00 Meta.");
		await commit(tagField(panel), "cast");
		await vi.waitFor(() => expect(text(q(item(w.root, "character"), ".sf-lb-count"))).toBe("2 notes match: tagged cast, outside 00 Meta."));
		expect(tagField(w.root).value).toBe("cast");
	});

	it("follows a change made elsewhere (the Scope group) while the panel is open", async () => {
		const w = await open();
		await configure(w.root, "character");
		await w.registry.set({ ...w.registry.current(), character: "people" });
		await flush();
		await vi.waitFor(() => expect(tagField(w.root).value).toBe("people"));
		expect(text(q(item(w.root, "character"), ".sf-lb-count"))).toBe("No notes match this tag.");
	});

	it("Enter commits once, even when the change event follows", async () => {
		const w = await open({ planNotes: 2 });
		let answer: (c: TagChangeChoice | null) => void = () => {};
		w.confirm.mockImplementation(() => new Promise((r) => { answer = r; }));
		const request = vi.spyOn(w.service, "request");
		const panel = await configure(w.root, "character");
		const input = tagField(panel);
		input.value = "cast";
		const e = keydown(input, "Enter");
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(e.defaultPrevented).toBe(true);
		expect(request).toHaveBeenCalledTimes(1);
		answer("rename");
		await flush();
	});

	it("keeps the typed text while the dialog is open and shows the tag in force after Cancel (T8.4 decision)", async () => {
		const w = await open({ planNotes: 3 });
		let answer: (c: TagChangeChoice | null) => void = () => {};
		w.confirm.mockImplementation(() => new Promise((r) => { answer = r; }));
		const panel = await configure(w.root, "character");
		await commit(tagField(panel), "cast");
		expect(w.confirm).toHaveBeenCalledTimes(1);
		expect(tagField(w.root).value).toBe("cast");
		answer(null);
		await flush();
		await flush();
		expect(tagField(w.root).value).toBe("canon/character");
		expect(text(tagMessage(w.root))).toBe("");
		expect(w.registry.current().character).toBe("canon/character");
	});

	it("after Cancel a focused field showing the tag in force does not hold back the next repaint", async () => {
		const w = await open({ planNotes: 3 });
		let answer: (c: TagChangeChoice | null) => void = () => {};
		w.confirm.mockImplementation(() => new Promise((r) => { answer = r; }));
		const input = tagField(await configure(w.root, "character"));
		input.focus();
		await commit(input, "cast");
		answer(null);
		await flush();
		await flush();
		expect(document.activeElement).toBe(tagField(w.root));
		expect(tagField(w.root).value).toBe("canon/character");
		await w.registry.set({ ...w.registry.current(), character: "people" });
		await vi.waitFor(() => expect(tagField(w.root).value).toBe("people"));
	});

	it("shows a refusal under the field as in E1c: polite live region, typed text kept, nothing saved, no dialog", async () => {
		const w = await open({ planNotes: 3 });
		const panel = await configure(w.root, "character");
		const input = tagField(panel);
		await commit(input, "canon/location");
		const msg = tagMessage(w.root);
		expect(text(msg)).toBe("Location already uses canon/location. Each type needs its own tag.");
		expect(msg.getAttribute("role")).toBe("status");
		expect(msg.getAttribute("aria-live")).toBe("polite");
		expect(tagField(w.root).value).toBe("canon/location");
		expect(tagField(w.root).getAttribute("aria-invalid")).toBe("true");
		expect(tagField(w.root).classList.contains("is-invalid")).toBe(true);
		expect(w.confirm).not.toHaveBeenCalled();
		expect(w.registry.current().character).toBe("canon/character");
	});

	it("keeps a refusal across a repaint of the list", async () => {
		const w = await open();
		const panel = await configure(w.root, "character");
		await commit(tagField(panel), "canon/location");
		await w.collections.setScope({ excluded: [] });
		await flush();
		expect(tagField(w.root).value).toBe("canon/location");
		expect(text(tagMessage(w.root))).toBe("Location already uses canon/location. Each type needs its own tag.");
	});

	it("Escape puts the tag in force back and clears the refusal", async () => {
		const w = await open();
		const panel = await configure(w.root, "character");
		const input = tagField(panel);
		await commit(input, "canon/location");
		const e = keydown(tagField(w.root), "Escape");
		expect(e.defaultPrevented).toBe(true);
		expect(tagField(w.root).value).toBe("canon/character");
		expect(text(tagMessage(w.root))).toBe("");
		expect(tagField(w.root).hasAttribute("aria-invalid")).toBe(false);
	});

	it("forgets a refusal when the tab is hidden: reopening shows the tag in force and no message", async () => {
		const w = await open();
		await commit(tagField(await configure(w.root, "character")), "canon/location");
		expect(text(tagMessage(w.root))).toBe("Location already uses canon/location. Each type needs its own tag.");
		closeSettings(w.tab);
		await openLibraryPage(w.tab);
		// The row's configure panel stays open across a reopen; only the tag field's state is dropped.
		const panel = q(item(w.root, "character"), "[role=region]")!;
		expect(tagField(panel).value).toBe("canon/character");
		expect(text(tagMessage(w.root))).toBe("");
		expect(tagField(panel).hasAttribute("aria-invalid")).toBe(false);
	});

	it("shows a failed change under the field as in E1f, with the tag in force", async () => {
		const w = await open({ fail: { message: "Disk full.", afterSave: false } });
		const panel = await configure(w.root, "character");
		await commit(tagField(panel), "cast");
		expect(text(tagMessage(w.root))).toBe("The tag could not be changed: disk full. Nothing was changed.");
		expect(tagField(w.root).value).toBe("canon/character");
	});

	it("without a tag change service the field is read-only and nothing is written", async () => {
		const w = await open({ noTagChanges: true });
		const panel = await configure(w.root, "character");
		const input = tagField(panel);
		expect(input.readOnly).toBe(true);
		await commit(input, "cast");
		expect(w.registry.current().character).toBe("canon/character");
	});
});

describe("L3b · an imported .base", () => {
	it("shows the name, the file read-only and Open file, and no tag or folders", async () => {
		const w = await open();
		w.app.vault.getFileByPath.mockReturnValue(new TFile());
		const panel = await configure(w.root, "organizations");
		expect((q(panel, "input[aria-label='Name']") as HTMLInputElement).value).toBe("Organizations");
		expect(text(q(panel, ".sf-lb-file"))).toBe("30 Canon/Organizations/Organizations.base");
		expect(text(panel)).toContain("read from the file on every render");
		expect(text(panel)).toContain(
			"What it shows is decided by the file: edit it in Bases. Story Forge reads it and never changes it. " +
				"Its filters are used; its own views are not.",
		);
		expect(text(panel)).not.toContain("updates it when your tags or folders change");
		expect(q(panel, "input[aria-label^='Tag']")).toBeNull();
		expect(text(panel)).not.toContain("Same as Scope");
	});

	it("Open file opens the .base in a new tab", async () => {
		const w = await open();
		const panel = await configure(w.root, "organizations");
		await click(button(panel, "Open file"));
		expect(w.app.workspace.openLinkText).toHaveBeenCalledWith("30 Canon/Organizations/Organizations.base", "", true);
	});

	it("reports a missing file in the warning style", async () => {
		const w = await open();
		w.app.vault.getFileByPath.mockReturnValue(null);
		const panel = await configure(w.root, "organizations");
		const line = q(panel, ".sf-lb-count")!;
		expect(text(line)).toBe("File not found: 30 Canon/Organizations/Organizations.base");
		expect(line.classList.contains("is-warn")).toBe(true);
	});

	it("renaming saves the name as the pill text and the tab label", async () => {
		const w = await open();
		const panel = await configure(w.root, "organizations");
		const name = q<HTMLInputElement>(panel, "input[aria-label='Name']")!;
		name.value = "Guilds";
		name.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(w.stored()["organizations"]?.commandName).toBe("Guilds"));
		await vi.waitFor(() => expect(text(q(item(w.root, "organizations"), ".sf-lb-name"))).toBe("Guilds"));
	});

	it("a from-repo collection shows its template's tag and folders read-only, and its file path", async () => {
		const w = await open();
		const panel = await configure(w.root, "creatures");
		expect(text(q(panel, ".sf-lb-file"))).toBe("00 Meta/Bases/Creatures.base");
		expect((q(panel, "input[aria-label='Tag']") as HTMLInputElement).readOnly).toBe(true);
		expect((q(panel, "input[aria-label='Tag']") as HTMLInputElement).value).toBe("canon/creature");
		expect((q(panel, "input[aria-label='Excluded folders']") as HTMLInputElement).value).toBe("00 Meta");
	});
});

describe("L2–L4 · a curated Base's Folders line (spec 015)", () => {
	const PATH = "00 Meta/Bases/characters-by-role.base";
	const CONTENT = "filters:\n  and:\n    - file.hasTag(\"canon/character\")\n";
	const SCOPE = { includedFolders: ["Novels/Ashfall"], excludedFolders: ["00 Meta"] };

	async function curatedWorld(opts: {
		folders?: { included: string[]; excluded: string[] };
		onDisk?: string;
		checksum?: boolean;
		settings?: Partial<PluginSettings>;
	}) {
		const record = rec({
			provenance: "curated",
			source: PATH,
			catalogId: "characters-by-role",
			...(opts.checksum === false ? {} : { installedSourceChecksum: await computeChecksum(CONTENT) }),
			installedParams: opts.folders === undefined ? { tags: DEFAULT_ENTITY_TAGS } : { tags: DEFAULT_ENTITY_TAGS, folders: opts.folders },
		});
		const w = await open({ views: { cbr: record }, settings: opts.settings ?? SCOPE });
		const vault = wireMemoryVault(w.app);
		vault.files.set(PATH, opts.onDisk ?? CONTENT);
		return w;
	}

	/** The text of the cell after the panel's "Folders" label, once the edit check has settled. */
	async function foldersLine(panel: HTMLElement): Promise<string> {
		await flush();
		const label = [...panel.querySelectorAll("label")].find((l) => text(l) === "Folders");
		if (!label) throw new Error("no Folders field");
		return text(label.nextElementSibling);
	}

	it("L2: says 'Same as Scope' with both lists when the recorded folders are Scope's, between File and the count line", async () => {
		const w = await curatedWorld({ folders: { included: ["Novels/Ashfall"], excluded: ["00 Meta"] } });
		const panel = await configure(w.root, "cbr");
		expect(await foldersLine(panel)).toBe("Same as Scope: inside Novels/Ashfall, outside 00 Meta");
		const labels = [...panel.querySelectorAll("label")].map((l) => text(l));
		expect(labels.indexOf("Folders")).toBe(labels.indexOf("File") + 1);
		const folders = [...panel.querySelectorAll("label")].find((l) => text(l) === "Folders")!;
		expect(folders.compareDocumentPosition(q(panel, ".sf-lb-count")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("L2: omits an empty list, and says 'the whole vault' when both are empty", async () => {
		const outside = await curatedWorld({ folders: { included: [], excluded: ["00 Meta"] }, settings: { includedFolders: [], excludedFolders: ["00 Meta"] } });
		expect(await foldersLine(await configure(outside.root, "cbr"))).toBe("Same as Scope: outside 00 Meta");
		document.body.innerHTML = "";
		const whole = await curatedWorld({ folders: { included: [], excluded: [] }, settings: { includedFolders: [], excludedFolders: [] } });
		expect(await foldersLine(await configure(whole.root, "cbr"))).toBe("Same as Scope: the whole vault");
	});

	it("L3: without recorded folders says the file decides, and points to Browse repo…", async () => {
		const w = await curatedWorld({});
		expect(await foldersLine(await configure(w.root, "cbr"))).toBe("As written in the file. Update it from Browse repo… to follow Scope.");
	});

	it("L3: without an install checksum says the same, even with recorded folders", async () => {
		const w = await curatedWorld({ folders: { included: ["Novels/Ashfall"], excluded: ["00 Meta"] }, checksum: false });
		expect(await foldersLine(await configure(w.root, "cbr"))).toBe("As written in the file. Update it from Browse repo… to follow Scope.");
	});

	it("L4: when the file on disk differs from the install, says it is kept as edited", async () => {
		const w = await curatedWorld({ folders: { included: ["Novels/Ashfall"], excluded: ["00 Meta"] }, onDisk: `${CONTENT}# mine\n` });
		const panel = await configure(w.root, "cbr");
		// The edit check reads the file and hashes it asynchronously; one flush is not enough under CI load.
		await vi.waitFor(async () => expect(await foldersLine(panel)).toBe(
			"Edited since install: kept as you left it. Scope changes no longer reach this file.",
		));
	});

	it("names the recorded folders without 'Same as Scope' when they differ from Scope and the file is unedited", async () => {
		const w = await curatedWorld({ folders: { included: [], excluded: ["00 Meta"] } });
		expect(await foldersLine(await configure(w.root, "cbr"))).toBe("Recorded at install: outside 00 Meta");
	});

	it("says the file follows tag and folder changes until edited, not that it is never changed", async () => {
		const w = await curatedWorld({ folders: { included: ["Novels/Ashfall"], excluded: ["00 Meta"] } });
		const panel = await configure(w.root, "cbr");
		expect(text(panel)).toContain(
			"What it shows is decided by the file: edit it in Bases. Story Forge updates it when your tags or folders change, " +
				"until you edit it. Its filters are used; its own views are not.",
		);
		expect(text(panel)).not.toContain("never changes it");
	});

	it("a legacy generated Base keeps the 'never changes it' sentence", async () => {
		const w = await open();
		const panel = await configure(w.root, "creatures");
		expect(text(panel)).toContain("Story Forge reads it and never changes it");
		expect(text(panel)).not.toContain("updates it when your tags or folders change");
	});

	it("an imported .base has no Folders line", async () => {
		const w = await open();
		w.app.vault.getFileByPath.mockReturnValue(new TFile());
		const panel = await configure(w.root, "organizations");
		await flush();
		expect([...panel.querySelectorAll("label")].map((l) => text(l))).not.toContain("Folders");
	});
});

describe("L3c · a migrated Dataview entry", () => {
	it("shows name, source with Open file, and the command switch with its name; no consent row for DQL", async () => {
		const w = await open();
		const panel = await configure(w.root, "skills");
		expect((q(panel, "input[aria-label='Name']") as HTMLInputElement).value).toBe("Skills");
		expect(text(q(panel, ".sf-lb-file"))).toBe("90 Views/Skills.md");
		const sw = q(panel, "[role=switch]")!;
		expect(text(sw)).toBe("Add to command palette");
		expect(sw.getAttribute("aria-checked")).toBe("true");
		expect((q(panel, "input[aria-label='Command name']") as HTMLInputElement).value).toBe("Open skills");
		expect(text(panel)).not.toContain("Review consent");
	});

	it("Open file opens the source note", async () => {
		const w = await open();
		const panel = await configure(w.root, "skills");
		await click(button(panel, "Open file"));
		expect(w.app.workspace.openLinkText).toHaveBeenCalledWith("90 Views/Skills.md", "", true);
	});

	it("shows the Command name field only while the switch is on, and reconciles the palette command", async () => {
		const w = await open({ views: { skills: { ...seedViews()["skills"]!, command: false, commandLabel: undefined } } });
		const panel = await configure(w.root, "skills");
		expect(q(panel, "input[aria-label='Command name']")).toBeNull();
		await click(q(panel, "[role=switch]"));
		const field = q<HTMLInputElement>(item(w.root, "skills"), "input[aria-label='Command name']")!;
		expect(field.value).toBe("Skills");
		await vi.waitFor(() => expect(w.stored()["skills"]).toMatchObject({ command: true, commandLabel: "Skills" }));
		expect(w.removeCommand).toHaveBeenCalledWith("skills");
		expect(w.registerCommand).toHaveBeenCalledWith("skills", "Skills");

		field.value = "Open skills";
		field.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(w.registerCommand).toHaveBeenLastCalledWith("skills", "Open skills"));
		expect(w.stored()["skills"]?.commandLabel).toBe("Open skills");
	});

	it("switching the command off removes the palette entry", async () => {
		const w = await open();
		const panel = await configure(w.root, "skills");
		await click(q(panel, "[role=switch]"));
		await vi.waitFor(() => expect(w.stored()["skills"]?.command).toBe(false));
		expect(w.removeCommand).toHaveBeenCalledWith("skills");
		expect(w.registerCommand).not.toHaveBeenCalled();
	});

	it("a DataviewJS entry shows a consent line with Review consent…, and the button reopens the modal", async () => {
		const w = await open({ decisions: { "90 Views/Relationship web.md": "drift" } });
		const panel = await configure(w.root, "web");
		expect(text(panel)).toContain("The script changed since you approved v2.");
		await click(button(panel, "Review consent…"));
		expect(w.gate.requestReConsent).toHaveBeenCalledWith("web", expect.anything());
	});

	it("a never-approved DataviewJS entry offers the first consent instead", async () => {
		const w = await open({
			views: { web: { ...seedViews()["web"]!, okayed: null } },
			decisions: { "90 Views/Relationship web.md": "not-consented" },
		});
		const panel = await configure(w.root, "web");
		expect(text(panel)).toContain("You have not approved this script yet.");
		await click(button(panel, "Review consent…"));
		expect(w.gate.requestConsent).toHaveBeenCalledWith("web", expect.anything());
	});

	it("says the script is approved when consent is current", async () => {
		const w = await open();
		const panel = await configure(w.root, "web");
		expect(text(panel)).toContain("Approved v2.");
	});
});

describe("L3 · behaviour carried over from the old Views menu", () => {
	it("ticking a disabled, already-consented DataviewJS row re-enables it without opening a modal", async () => {
		const w = await open({ views: { web: { ...seedViews()["web"]!, enabled: false } } });
		await click(checkbox(w.root, "web"));
		await vi.waitFor(() => expect(w.stored()["web"]?.enabled).toBe(true));
		expect(w.gate.requestConsent).not.toHaveBeenCalled();
		expect(w.gate.requestReConsent).not.toHaveBeenCalled();
	});

	it("Review consent… is reachable for a consented DataviewJS entry and re-reviews it", async () => {
		const w = await open();
		const panel = await configure(w.root, "web");
		await click(button(panel, "Review consent…"));
		expect(w.gate.requestReConsent).toHaveBeenCalledWith("web", expect.anything());
		expect(w.gate.requestConsent).not.toHaveBeenCalled();
	});

	it("a blank name falls back to the source file's basename; an unchanged field writes nothing", async () => {
		const w = await open();
		const panel = await configure(w.root, "skills");
		const spy = vi.spyOn(w.views, "setRecord");
		const name = q<HTMLInputElement>(panel, "input[aria-label='Name']")!;
		name.value = "  ";
		name.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(w.stored()["skills"]?.commandName).toBeUndefined());
		await vi.waitFor(() => expect(text(q(item(w.root, "skills"), ".sf-lb-name"))).toBe("Skills"));
		spy.mockClear();
		await openLibraryPage(w.tab);
		expect(spy).not.toHaveBeenCalled();
	});

	it("a stale palette entry is cleared even when the record says there is no command", async () => {
		const w = await open({ views: { skills: { ...seedViews()["skills"]!, command: false } } });
		const panel = await configure(w.root, "skills");
		await click(q(panel, "[role=switch]"));
		await vi.waitFor(() => expect(w.removeCommand).toHaveBeenCalledWith("skills"));
		expect(w.removeCommand.mock.invocationCallOrder[0]).toBeLessThan(w.registerCommand.mock.invocationCallOrder[0]!);
	});
});

describe("L3 · the live count", () => {
	it("is taken from the injected note index and follows the tag", async () => {
		const w = await open({ notes: [{ path: "a.md", tags: ["canon/lore"] }, { path: "b.md", tags: ["canon/lore"] }] });
		const panel = await configure(w.root, "lore");
		expect(text(q(panel, ".sf-lb-count"))).toBe("2 notes match: tagged canon/lore, outside 00 Meta.");
	});
});

// ---------------------------------------------------------------------------
// (6) L8a — inline remove confirmation
// ---------------------------------------------------------------------------

describe("L8a · remove", () => {
	it("a bare click on remove opens a confirmation and writes nothing", async () => {
		const w = await open();
		const before = JSON.stringify(w.stored());
		const rm = vi.spyOn(w.collections, "remove");
		await click(button(item(w.root, "organizations"), "Remove"));
		expect(rm).not.toHaveBeenCalled();
		expect(JSON.stringify(w.stored())).toBe(before);
		expect(q(item(w.root, "organizations"), "[role=group]")).not.toBeNull();
		expect(w.removeCommand).not.toHaveBeenCalled();
	});

	it("names the surface that is on, the file, and states nothing is deleted", async () => {
		const w = await open();
		await click(button(item(w.root, "organizations"), "Remove"));
		const box = q(item(w.root, "organizations"), "[role=group]")!;
		expect(text(box)).toBe(
			"Remove Organizations from the Library? It leaves the Anvil now, and its Card choice is forgotten. " +
			"Your file 30 Canon/Organizations/Organizations.base stays in your vault. Nothing is deleted.RemoveCancel",
		);
	});

	it("builds the sentence from the row: Workbench and a command for Skills, and a note not a file", async () => {
		const w = await open();
		await click(button(item(w.root, "skills"), "Remove"));
		expect(text(q(item(w.root, "skills"), "[role=group] > div"))).toBe(
			"Remove Skills from the Library? It leaves the Workbench now, and its command is removed too. " +
			"Your note 90 Views/Skills.md stays in your vault. Nothing is deleted.",
		);
	});

	it("names both surfaces when both are on, and none when the row shows nowhere", async () => {
		const w = await open({
			views: {
				both: rec({ commandName: "Both", surfaces: { anvil: true, workbench: true } }),
				none: rec({ commandName: "None", surfaces: { anvil: false, workbench: false }, source: "n.base" }),
			},
		});
		await click(button(item(w.root, "both"), "Remove"));
		expect(text(q(item(w.root, "both"), "[role=group] > div"))).toContain("It leaves the Anvil and the Workbench now");
		await click(button(item(w.root, "none"), "Remove"));
		const none = text(q(item(w.root, "none"), "[role=group] > div"));
		expect(none).not.toContain("leaves");
		expect(none).toContain("Nothing is deleted.");
	});

	it("says a from-repo entry's installed file stays", async () => {
		const w = await open();
		await click(button(item(w.root, "creatures"), "Remove"));
		expect(text(q(item(w.root, "creatures"), "[role=group] > div"))).toContain("Your file 00 Meta/Bases/Creatures.base stays in your vault.");
	});

	it("puts focus on Cancel; Cancel and Escape close it without a write and return focus to remove", async () => {
		const w = await open();
		const rm = vi.spyOn(w.collections, "remove");
		await click(button(item(w.root, "organizations"), "Remove"));
		const box = q(item(w.root, "organizations"), "[role=group]")!;
		expect(document.activeElement).toBe(button(box, "Cancel"));
		await click(button(box, "Cancel"));
		expect(q(item(w.root, "organizations"), "[role=group]")).toBeNull();
		expect(document.activeElement).toBe(button(item(w.root, "organizations"), "Remove"));

		await click(button(item(w.root, "organizations"), "Remove"));
		q(item(w.root, "organizations"), "[role=group]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		await flush();
		expect(q(item(w.root, "organizations"), "[role=group]")).toBeNull();
		expect(rm).not.toHaveBeenCalled();
		expect(w.stored()["organizations"]).toBeDefined();
	});

	it("Remove calls the store, the command is removed, a notice repeats that the file stays, and focus moves on", async () => {
		const w = await open();
		const rm = vi.spyOn(w.collections, "remove");
		await click(button(item(w.root, "organizations"), "Remove"));
		await click(button(q(item(w.root, "organizations"), "[role=group]")!, "Remove"));
		expect(rm).toHaveBeenCalledWith("organizations");
		await vi.waitFor(() => expect(w.stored()["organizations"]).toBeUndefined());
		expect(rowIds(w.root)).not.toContain("organizations");
		expect(w.removeCommand).toHaveBeenCalledWith("organizations");
		expect(Notice._instances.map((n) => n.message)).toContain("Removed Organizations from the Library. The file is still in your vault.");
		expect(document.activeElement).toBe(checkbox(w.root, "skills"));
	});

	it("never touches the vault: no create, modify, delete or trash", async () => {
		const w = await open();
		await click(button(item(w.root, "organizations"), "Remove"));
		await click(button(q(item(w.root, "organizations"), "[role=group]")!, "Remove"));
		await flush();
		for (const fn of [w.app.vault.create, w.app.vault.modify]) expect(fn).not.toHaveBeenCalled();
	});

	it("removing the last row moves focus to + Browse repo… (P16)", async () => {
		const w = await open({ views: { only: rec({ commandName: "Only" }) } });
		await click(button(item(w.root, "only"), "Remove"));
		await click(button(q(item(w.root, "only"), "[role=group]")!, "Remove"));
		await vi.waitFor(() => expect(rowIds(w.root)).not.toContain("only"));
		expect(document.activeElement).toBe(button(w.root, "+ Browse repo…"));
	});

	it("a refused removal shows the reason and keeps the row", async () => {
		const w = await open();
		vi.spyOn(w.collections, "remove").mockResolvedValue({ ok: false, reason: "No collection \"organizations\"" });
		await click(button(item(w.root, "organizations"), "Remove"));
		await click(button(q(item(w.root, "organizations"), "[role=group]")!, "Remove"));
		expect(Notice._instances.map((n) => n.message)).toContain("No collection \"organizations\"");
		expect(w.removeCommand).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(document.activeElement).toBe(button(item(w.root, "organizations"), "Remove")));
	});
});

// ---------------------------------------------------------------------------
// (7) P13 — the migration notice
// ---------------------------------------------------------------------------

describe("P13 · the migration notice", () => {
	it("shows when views moved, with the count", async () => {
		const { root } = await open({ settings: { libraryMigratedCount: 2 } });
		const note = q(root, ".sf-lb-mig")!;
		expect(note.getAttribute("role")).toBe("status");
		expect(text(note)).toContain("Your views are now collections.");
		expect(text(note)).toContain("2 views moved here as imported collections and still show in the Workbench.");
	});

	it("uses the singular for one view", async () => {
		const { root } = await open({ settings: { libraryMigratedCount: 1 } });
		expect(text(q(root, ".sf-lb-mig"))).toContain("1 view moved here as an imported collection and still shows in the Workbench.");
	});

	it("is absent when nothing moved, and when it was dismissed", async () => {
		expect(q((await open()).root, ".sf-lb-mig")).toBeNull();
		const dismissed = await open({ settings: { libraryMigratedCount: 2, dismissedHints: [LIBRARY_MIGRATED_HINT_ID] } });
		expect(q(dismissed.root, ".sf-lb-mig")).toBeNull();
	});

	it("Dismiss calls dismissMigrationNotice, removes the line, and keeps it away", async () => {
		const w = await open({ settings: { libraryMigratedCount: 2 } });
		const spy = vi.spyOn(w.collections, "dismissMigrationNotice");
		await click(q(w.root, ".sf-lb-mig button[aria-label='Dismiss']"));
		expect(spy).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(q(w.root, ".sf-lb-mig")).toBeNull());
		expect(w.plugin.settings.dismissedHints).toContain(LIBRARY_MIGRATED_HINT_ID);
		await openLibraryPage(w.tab);
		expect(q(w.root, ".sf-lb-mig")).toBeNull();
	});

	it("a bare view of the tab does not migrate or dismiss anything", async () => {
		const w = await open({ settings: { libraryMigratedCount: 2 } });
		const migrate = vi.spyOn(w.collections, "migrate");
		const dismiss = vi.spyOn(w.collections, "dismissMigrationNotice");
		await openLibraryPage(w.tab);
		expect(migrate).not.toHaveBeenCalled();
		expect(dismiss).not.toHaveBeenCalled();
	});
});

// ---------------------------------------------------------------------------
// (8) P14 — curated folder and the capability link
// ---------------------------------------------------------------------------

describe("P14 · the curated folder and the capability link", () => {
	it("keeps the folder setting in the Library tab under the lists, renamed, and saves it", async () => {
		const w = await open({ settings: { curatedBasesFolder: "Custom/Bases" } });
		const lib = w.root;
		const row = q(lib, '[data-setting-name="Folder for collections from the repo"]')!;
		expect(text(row)).toContain("Where Browse repo… places the .base files and Dataview notes it installs. Default: 00 Meta/Bases");
		const input = q<HTMLInputElement>(row, "input")!;
		expect(input.value).toBe("Custom/Bases");
		expect(q(lib, ".sf-lb-list")!.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		input.value = "  ";
		input.dispatchEvent(new Event("input"));
		await vi.waitFor(() => expect(w.plugin.settings.curatedBasesFolder).toBe("00 Meta/Bases"));
		expect(w.plugin.saveSettings).toHaveBeenCalled();
	});

	it("shows 'What Story Forge can use…' at the foot of the Library and calls the T7.4 hook", async () => {
		const w = await open();
		const link = button(w.root, "What Story Forge can use…")!;
		const folder = q(w.root, '[data-setting-name="Folder for collections from the repo"]')!;
		expect(folder.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		await click(link);
		expect(w.openCapabilities).toHaveBeenCalledTimes(1);
	});

	it("is a no-op without a T7.4 hook (the screen does not exist yet)", async () => {
		const w = makeWorld();
		const bare = new SettingsTab(w.app, w.plugin as never, w.views, w.gate as unknown as ConsentGate, {} as ViewImporter, vi.fn(), vi.fn(), { setPersistence: async () => {}, clear: async () => {} }, { collections: w.collections, notes: () => [] });
		await openLibraryPage(bare);
		await expect(click(button(bare.containerEl, "What Story Forge can use…"))).resolves.toBeUndefined();
	});

	it("keeps a marked place for the Cards list between the collections and the folder", async () => {
		const { root } = await open();
		const slot = q(root, "[data-slot='cards']")!;
		expect(slot).not.toBeNull();
		expect(q(root, ".sf-lb-list")!.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(slot.compareDocumentPosition(q(root, '[data-setting-name="Folder for collections from the repo"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("adds through one add row per list, not through an icon button on a heading (2026-12-04)", async () => {
		const { root } = await open();
		expect(root.querySelectorAll(".sf-lb-add")).toHaveLength(2);
		expect(root.querySelectorAll(".extra-setting-button")).toHaveLength(0);
	});

	it("offers + Import from vault… and a live + Browse repo… that opens the catalog (T7.2, P18)", async () => {
		const { root, browseRepo } = await open();
		expect(button(root, "+ Import from vault…")).not.toBeNull();
		const browse = button(root, "+ Browse repo…")!;
		expect(browse.disabled).toBe(false);
		expect(browse.hasAttribute("aria-describedby")).toBe(false);
		expect(browseRepo).not.toHaveBeenCalled();
		browse.click();
		expect(browseRepo).toHaveBeenCalledTimes(1);
	});

});

// ---------------------------------------------------------------------------
// (9) L9 — edge states
// ---------------------------------------------------------------------------

describe("L9 · edge states", () => {
	it("(a) enabled and shown nowhere: a hint, still checked, the switches live", async () => {
		const w = await open({ views: { c: rec({ provenance: "curated", commandName: "Creatures", surfaces: { anvil: false, workbench: false } }) } });
		expect(text(q(item(w.root, "c"), ".sf-lb-hint"))).toBe("Shown nowhere. Turn on Anvil or Workbench to see it.");
		expect(checkbox(w.root, "c").checked).toBe(true);
		expect(switchOf(w.root, "c", "Anvil").getAttribute("aria-disabled")).not.toBe("true");
	});

	it("(b) disabled: the hint says where it will return, the switches are inert and keep their values", async () => {
		const w = await open({ settings: { builtInCollections: { lore: { enabled: false, anvil: true, workbench: false } } } });
		expect(text(q(item(w.root, "lore"), ".sf-lb-hint"))).toBe("Disabled. Enable it to choose where it shows; it will return to the Anvil.");
		expect(item(w.root, "lore").classList.contains("is-off")).toBe(true);
		expect(q(item(w.root, "character"), ".sf-lb-hint")).toBeNull();
	});

	it("(b) disabled with both kept values off keeps the hint short", async () => {
		const w = await open({ settings: { builtInCollections: { lore: { enabled: false, anvil: false, workbench: false } } } });
		expect(text(q(item(w.root, "lore"), ".sf-lb-hint"))).toBe("Disabled. Enable it to choose where it shows.");
	});

	// T7.4 S5 (mockups-capabilities.html L12e(b)): the cause and the capability screen, never an install.
	it("(c) engine missing: a neutral badge, the cause with a link to the capability screen, and the switches stay live", async () => {
		const w = await open({ decisions: { "90 Views/Skills.md": "engine-missing" } });
		const stat = q(item(w.root, "skills"), ".sf-lb-stat")!;
		expect(text(stat)).toBe("○ Needs Dataview");
		expect(stat.classList.contains("is-warn")).toBe(false);
		const hint = q(item(w.root, "skills"), ".sf-lb-hint")!;
		expect(hint.classList.contains("is-faint")).toBe(true);
		expect(text(hint)).toBe("Needs Dataview, which is not active. What Story Forge can use…");
		expect(hint.querySelectorAll("a")).toHaveLength(0);
		expect(text(hint)).not.toMatch(/install/i);
		const link = q<HTMLButtonElement>(hint, "button")!;
		expect(text(link)).toBe("What Story Forge can use…");
		expect(w.openCapabilities).not.toHaveBeenCalled();
		await click(link);
		expect(w.openCapabilities).toHaveBeenCalledTimes(1);
		expect(switchOf(w.root, "skills", "Workbench").getAttribute("aria-disabled")).not.toBe("true");
		await click(switchOf(w.root, "skills", "Anvil"));
		await vi.waitFor(() => expect(w.stored()["skills"]?.surfaces.anvil).toBe(true));
	});

	// T8.2 (degradation matrix finding, wording approved 2026-11-17): a `.base` whose engine is
	// missing needs Bases, the core plugin. It must never be blamed on Dataview.
	it("(c) engine missing on a .base: the Bases cause, never Dataview, with the capability link", async () => {
		const w = await open({ decisions: { "30 Canon/Organizations/Organizations.base": "engine-missing" } });
		const row = item(w.root, "organizations");
		const stat = q(row, ".sf-lb-stat")!;
		expect(text(stat)).toBe("○ Needs Bases");
		expect(stat.classList.contains("is-warn")).toBe(false);
		const hint = q(row, ".sf-lb-hint")!;
		expect(hint.classList.contains("is-faint")).toBe(true);
		expect(text(hint)).toBe("Needs the core Bases plugin, which is off. What Story Forge can use…");
		expect(text(row)).not.toMatch(/Dataview/);
		expect(hint.querySelectorAll("a")).toHaveLength(0);
		await click(q<HTMLButtonElement>(hint, "button"));
		expect(w.openCapabilities).toHaveBeenCalledTimes(1);
	});

	it("(c) engine missing on a Dataview row beside it keeps the S5 wording", async () => {
		const w = await open({ decisions: { "30 Canon/Organizations/Organizations.base": "engine-missing", "90 Views/Skills.md": "engine-missing" } });
		expect(text(q(item(w.root, "skills"), ".sf-lb-stat"))).toBe("○ Needs Dataview");
		expect(text(q(item(w.root, "skills"), ".sf-lb-hint"))).toBe("Needs Dataview, which is not active. What Story Forge can use…");
	});

	it("(c) the same row covers DataviewJS disabled and not on mobile", async () => {
		const w = await open({ decisions: { "90 Views/Relationship web.md": "dvjs-off", "90 Views/Skills.md": "platform-restricted" } });
		expect(text(q(item(w.root, "web"), ".sf-lb-hint"))).toBe("DataviewJS is disabled in Dataview settings.");
		expect(text(q(item(w.root, "skills"), ".sf-lb-hint"))).toBe("Not available on mobile.");
	});

	it("(b) wins over (c) on a disabled row: one hint only", async () => {
		const w = await open({
			views: { skills: { ...seedViews()["skills"]!, enabled: false } },
			decisions: { "90 Views/Skills.md": "engine-missing" },
		});
		expect(item(w.root, "skills").querySelectorAll(".sf-lb-hint")).toHaveLength(1);
		expect(text(q(item(w.root, "skills"), ".sf-lb-hint"))).toContain("Disabled.");
		expect(text(q(item(w.root, "skills"), ".sf-lb-stat"))).toBe("○ Needs Dataview");
	});

	it("an empty library shows only the built-ins and the add controls", async () => {
		const { root } = await open({ views: {} });
		expect(rowIds(root)).toEqual(["character", "location", "object", "lore"]);
		expect(button(root, "+ Import from vault…")).not.toBeNull();
	});
});

// ---------------------------------------------------------------------------
// (10) sentence case, over the rendered text (the lint rule covers the source literals)
// ---------------------------------------------------------------------------

describe("sentence case in the rendered text (test 10)", () => {
	async function everything(): Promise<string[]> {
		const w = await open({
			settings: { libraryMigratedCount: 2, builtInCollections: { lore: { enabled: false, anvil: true, workbench: false } } },
			decisions: { "90 Views/Relationship web.md": "drift", "90 Views/Skills.md": "engine-missing" },
		});
		w.app.vault.getFileByPath.mockReturnValue(null);
		for (const id of ["character", "creatures", "organizations", "skills", "web"]) await configure(w.root, id);
		await click(button(item(w.root, "organizations"), "Remove"));
		await w.collections.setSurface("creatures", "anvil", false);
		await w.collections.setSurface("creatures", "workbench", false);
		await openLibraryPage(w.tab);
		const library = visibleStrings(w.root);
		// The root page and the Entity tags page (spec 013 D1, D8).
		const root = visibleStrings(await openRoot(w.tab));
		const tags = visibleStrings(await openEntityTagsPage(w.tab));
		return [...library, ...root, ...tags];
	}

	it("covers the root page, both sub-pages, the badges, hints, panels and the confirmation", async () => {
		const strings = await everything();
		for (const expected of [
			"Folder for collections from the repo", "FileClasses folder", "Link click action", "Keep undo history across restarts",
			"built-in", "from repo", "Bases", "Disabled. Enable it to choose where it shows; it will return to the Anvil.",
			"Shown nowhere. Turn on Anvil or Workbench to see it.", "Open file", "Review consent…",
			"Fantasy characters use this tag too.",
		]) {
			expect(strings.some((t) => t.includes(expected)), expected).toBe(true);
		}
	});

	it("has no mid-sentence capital outside the mockup's proper nouns", async () => {
		const strings = await everything();
		// "Set up story files…" is the command's name, quoted in the Scope tab descriptions (spec 010 S1a).
		// "Entity tags" is the settings page's name, quoted in E2a (spec 011, spec 013 D8).
		// "Cards" names the Library's list in the Library entry's description (spec 013 D1).
		// "Included folders" is the setting's name, quoted in Excluded folders' description (spec 015 F1); the
		// whole sentence is the label, so stripping it leaves no stray full stop in front of "Default:".
		const labels = [
			"Relationship web", "Organizations", "Creatures", "Characters", "Skills", "Locations", "Objects", "Lore", "Set up story files…",
			"Entity tags", "Cards", "Excluded wins over Included folders.",
		];
		const offenders = strings.flatMap((t) => sentenceCaseViolations(t, labels).map((w) => `${w} in "${t}"`));
		expect(offenders).toEqual([]);
	});

	it("the checker itself flags a capitalised label (guards the guard)", () => {
		expect(sentenceCaseViolations("Open Note from card title", [])).toEqual(["Note"]);
		expect(sentenceCaseViolations("Open the Note's title", [])).toEqual(["Note's"]);
		expect(sentenceCaseViolations("Point Obsidian's Templates plugin", [])).toEqual([]);
		expect(sentenceCaseViolations("Shown nowhere. Turn on Anvil or Workbench.", [])).toEqual([]);
		expect(sentenceCaseViolations("▲ Consent required", [])).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// Preserved behaviour of the old Views section
// ---------------------------------------------------------------------------

describe("editing inside a configure panel", () => {
	/** A built-in with an own folder list: its editable text field (the Tag field is read-only). */
	async function ownList(): Promise<{ w: Awaited<ReturnType<typeof open>>; panel: HTMLElement; list: HTMLInputElement }> {
		const w = await open({ settings: { builtInCollections: { character: { excludedFolders: ["Drafts"] } } } });
		const panel = await configure(w.root, "character");
		return { w, panel, list: q<HTMLInputElement>(panel, "input[aria-label='Excluded folders for Characters']")! };
	}

	it("keeps focus on a live control after a field is committed and focus moves on", async () => {
		const { w, panel, list } = await ownList();
		list.focus();
		list.value = "Archive";
		list.dispatchEvent(new Event("change", { bubbles: true }));
		q<HTMLInputElement>(panel, "input[type=checkbox]")!.focus(); // the Tab that caused the change
		await vi.waitFor(() => expect(w.plugin.settings.builtInCollections["character"]?.excludedFolders).toEqual(["Archive"]));
		await flush();
		const active = document.activeElement as HTMLElement;
		expect(active).not.toBe(document.body);
		expect(active.isConnected).toBe(true);
		expect(item(w.root, "character").contains(active)).toBe(true);
		expect(active.dataset["focus"]).toBe("same:character");
	});

	it("keeps focus in the field itself when nothing else took it", async () => {
		const { w, list } = await ownList();
		list.focus();
		list.value = "Archive";
		list.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(w.plugin.settings.builtInCollections["character"]?.excludedFolders).toEqual(["Archive"]));
		await flush();
		expect((document.activeElement as HTMLElement).dataset["focus"]).toBe("folders:character");
	});

	/** Focus a name field, type without committing, then let another source repaint the list. */
	async function typeUnsaved(): Promise<{ w: World & { root: HTMLElement }; name: HTMLInputElement }> {
		const w = await open();
		const panel = await configure(w.root, "organizations");
		const name = q<HTMLInputElement>(panel, "input[aria-label='Name']")!;
		name.focus();
		name.value = "Gui";
		await w.views.setRecord("fresh", rec({ commandName: "Fresh", source: "f.base" }));
		await flush();
		return { w, name };
	}

	it("holds a repaint back while a field has an unsaved edit, instead of wiping it", async () => {
		const { w, name } = await typeUnsaved();
		expect(name.isConnected).toBe(true);
		expect(name.value).toBe("Gui");
		expect(document.activeElement).toBe(name);
		expect(rowIds(w.root)).not.toContain("fresh");
	});

	it("runs the held-back repaint once the edit is committed", async () => {
		const { w, name } = await typeUnsaved();
		name.value = "Guilds";
		name.dispatchEvent(new Event("change", { bubbles: true }));
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("fresh"));
		expect(text(q(item(w.root, "organizations"), ".sf-lb-name"))).toBe("Guilds");
	});

	it("runs the held-back repaint when the edit is abandoned and focus leaves", async () => {
		const { w, name } = await typeUnsaved();
		name.value = "Organizations"; // back to the committed value
		name.blur();
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("fresh"));
	});

	it("a held repaint waits for the click on the button focus moved to, so the click is not lost", async () => {
		const { w, name } = await typeUnsaved();
		const openFile = button(q(item(w.root, "organizations"), "[role=region]")!, "Open file")!;
		name.value = "Organizations"; // abandoned: back to the committed value
		// A mouse press: focus leaves the field for the button, and the click comes later.
		name.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: openFile }));
		await flush();
		expect(openFile.isConnected).toBe(true); // not repainted out from under the pointer
		expect(rowIds(w.root)).not.toContain("fresh");
		await click(openFile);
		expect(w.app.workspace.openLinkText).toHaveBeenCalledWith("30 Canon/Organizations/Organizations.base", "", true);
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("fresh"));
	});

	it("a held repaint runs at once when focus leaves the list, or moves on by keyboard", async () => {
		const first = await typeUnsaved();
		first.name.value = "Organizations";
		first.name.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
		await vi.waitFor(() => expect(rowIds(first.w.root)).toContain("fresh"));

		const second = await typeUnsaved();
		const open = button(q(item(second.w.root, "organizations"), "[role=region]")!, "Open file")!;
		second.name.value = "Organizations";
		second.name.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: open }));
		await flush();
		expect(rowIds(second.w.root)).not.toContain("fresh");
		open.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: checkbox(second.w.root, "skills") }));
		await vi.waitFor(() => expect(rowIds(second.w.root)).toContain("fresh"));
	});

	it("does not hold a repaint for a differing field that no longer has focus", async () => {
		const w = await open();
		const panel = await configure(w.root, "organizations");
		const name = q<HTMLInputElement>(panel, "input[aria-label='Name']")!;
		name.value = "Gui"; // never focused, never committed
		await w.views.setRecord("fresh", rec({ commandName: "Fresh", source: "f.base" }));
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("fresh"));
	});

	it("a pending read does not paint after the tab is hidden", async () => {
		const w = makeWorld();
		let release: () => void = () => {};
		const slow = new Promise<void>((r) => { release = r; });
		w.gate.evaluate.mockImplementationOnce(async () => { await slow; return { status: "consented" }; });
		const pending = openLibraryPage(w.tab);
		await flush();
		closeSettings(w.tab);
		release();
		await pending;
		await flush();
		expect(rowIds(w.tab.containerEl)).toHaveLength(0);
	});
});

describe("a stale or partial settings object", () => {
	it("still renders every row: the Library reads settings through the normaliser", async () => {
		const partial = { builtInCollections: undefined, excludedFolders: undefined, disabledCards: undefined } as unknown as Partial<PluginSettings>;
		const w = await open({ settings: partial });
		expect(rowIds(w.root)).toHaveLength(8);
		expect(checkbox(w.root, "character").checked).toBe(true);
	});
});

describe("the list stays live and re-entrant", () => {
	it("a store change repaints the list without a second display()", async () => {
		const w = await open();
		await w.views.setRecord("fresh", rec({ commandName: "Fresh", source: "f.base" }));
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("fresh"));
	});

	it("hide() unsubscribes, and re-opening subscribes exactly once", async () => {
		const w = await open();
		closeSettings(w.tab);
		await w.views.setRecord("late", rec({ commandName: "Late", source: "l.base" }));
		await flush();
		expect(rowIds(w.root)).not.toContain("late");
		await openLibraryPage(w.tab);
		expect(rowIds(w.root)).toContain("late");
		await w.views.setRecord("later", rec({ commandName: "Later", source: "l2.base" }));
		await vi.waitFor(() => expect(rowIds(w.root)).toContain("later"));
		expect(rowIds(w.root).filter((i) => i === "later")).toHaveLength(1);
	});

	it("two concurrent renders produce one row per collection", async () => {
		const w = makeWorld();
		await Promise.all([openLibraryPage(w.tab), openLibraryPage(w.tab), openLibraryPage(w.tab)]);
		expect(rowIds(w.tab.containerEl)).toHaveLength(8);
	});

	it("a slow older read never overwrites a newer paint", async () => {
		const w = await open();
		let release: () => void = () => {};
		const slow = new Promise<void>((r) => { release = r; });
		// The next evaluation (the older refresh) stalls; the refresh after it does not.
		w.gate.evaluate.mockImplementationOnce(async () => { await slow; return { status: "consented" }; });
		const older = openLibraryPage(w.tab);
		await flush();
		await w.views.deleteRecord("organizations");
		// The newer refresh paints 7 rows; the stalled older one has painted nothing yet.
		await vi.waitFor(() => expect(rowIds(w.root)).toHaveLength(7));
		release();
		await older;
		await flush();
		expect(rowIds(w.root)).toHaveLength(7);
		expect(rowIds(w.root)).not.toContain("organizations");
	});

	it("keeps an open panel across a re-render", async () => {
		const w = await open();
		await configure(w.root, "skills");
		await openLibraryPage(w.tab);
		expect(q(item(w.root, "skills"), "[role=region]")).not.toBeNull();
	});

	it("Import from vault… opens today's import picker and writes nothing itself", async () => {
		const w = await open();
		const before = JSON.stringify(w.stored());
		await click(button(w.root, "+ Import from vault…"));
		// The picker's onOpen scans the vault for importable notes.
		await vi.waitFor(() => expect(w.importer.scanVault).toHaveBeenCalledTimes(1));
		expect(JSON.stringify(w.stored())).toBe(before);
	});
});

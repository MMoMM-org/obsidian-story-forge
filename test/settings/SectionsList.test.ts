/**
 * T4.2 — Library › Sections (spec 016; mockups C7, P5; SDD ADR-4).
 *
 * The list runs against a real `ViewStore` over an in-memory data blob and a plain settings object,
 * so "a click wrote something" is read back from the store and the settings, never from a spy alone.
 *
 * Contract:
 *  - one group per kind, in `KIND_ORDER` filtered to `SCHEMA_KINDS`, only kinds with sections;
 *  - row = checkbox · name · provenance · (engine for imported) · source · ↑/↓ · remove (imported only);
 *  - source is what `planSections` says is drawn now: `view` (path in `title`), `built-in list`;
 *  - ↑ disabled on a kind's first row, ↓ on its last;
 *  - the checkbox writes `codexSections[kind].off` and saves; ↑/↓ write `order` and save;
 *  - remove asks inline; confirming deletes the record, never the note;
 *  - every control's accessible name carries the row and the kind.
 *
 * @ref docs/XDD/specs/016-catalog-sections/mockups.html C7; requirements.md F7 AC-1..4
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Notice, augmentEl, createMockDataviewApi, wireDataviewApi, wireMemoryVault } from "../__mocks__/obsidian";
import { SectionsList, type SectionsListDeps } from "../../src/settings/SectionsList";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { ViewStore } from "../../src/store/ViewStore";
import type { PluginDataPort, StoryForgeData, ViewRecord } from "../../src/store/types";
import { DEFAULT_ARTIFACT_FOLDERS, type ArtifactRecord, type ArtifactRecords } from "../../src/artifacts/artifactTypes";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
import { sentenceCaseViolations, visibleStrings } from "../helpers/sentenceCase";
import { openLibraryPage } from "../helpers/settingsPages";

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

const artifact = (path: string): ArtifactRecord => ({
	path,
	sourceChecksum: "sha256:s",
	instanceChecksum: "sha256:i",
	params: DEFAULT_ARTIFACT_FOLDERS,
	pluginVersion: "0.0.0",
	tags: DEFAULT_ENTITY_TAGS,
});

/** The shipped section views of C7: every one installed but book Scenes (its note was deleted). */
const INSTALLED: ArtifactRecords = {
	"section/appears-in": artifact("00 Meta/Sections/appears-in.md"),
	"section/scenes-here": artifact("00 Meta/Sections/scenes-here.md"),
	"section/object-appears-in": artifact("00 Meta/Sections/object-appears-in.md"),
	"section/referenced-by": artifact("00 Meta/Sections/referenced-by.md"),
	"section/plotline-scenes": artifact("00 Meta/Sections/plotline-scenes.md"),
	"section/book-scenes": artifact("00 Meta/Sections/book-scenes.md"),
	"section/scene-plotlines": artifact("00 Meta/Sections/scene-plotlines.md"),
};
const DELETED = new Set(["00 Meta/Sections/book-scenes.md"]);
const USER_NOTES = ["Notes/Views/events-here.md", "Notes/Views/harbour-log.md"];

/** An app whose vault holds the installed notes (minus the deleted one) and the user notes. */
function makeApp(dataviewReady: boolean): { app: App; files: Map<string, string> } {
	const app = new App();
	const { files } = wireMemoryVault(app);
	for (const a of Object.values(INSTALLED)) if (!DELETED.has(a.path)) files.set(a.path, "```dataview\nLIST\n```");
	for (const path of USER_NOTES) files.set(path, "```dataview\nLIST\n```");
	wireDataviewApi(app, createMockDataviewApi({ initialized: dataviewReady }));
	return { app, files };
}

const section = (o: Partial<ViewRecord> = {}): ViewRecord => ({
	provenance: "imported",
	enabled: true,
	okayed: null,
	source: "Notes/Views/events-here.md",
	engine: "dataview-dql",
	command: false,
	kind: "section",
	sectionKinds: ["location"],
	sectionEmpty: "native",
	commandName: "Events here",
	surfaces: { anvil: false, workbench: false },
	...o,
});

interface WorldOptions {
	views?: Record<string, ViewRecord>;
	settings?: Partial<PluginSettings>;
	dataviewReady?: boolean;
}

function makeWorld(opts: WorldOptions = {}) {
	let data: StoryForgeData = { views: structuredClone(opts.views ?? { "events-here": section() }) };
	const port: PluginDataPort = {
		load: async () => structuredClone(data),
		save: async (d) => { data = structuredClone(d as StoryForgeData); },
	};
	const views = new ViewStore(port);
	const settings: PluginSettings = { ...structuredClone(DEFAULT_SETTINGS), ...opts.settings };
	const save = vi.fn(async () => {});
	const { app, files } = makeApp(opts.dataviewReady ?? true);
	const importFromVault = vi.fn();
	const deps: SectionsListDeps = {
		app,
		settings: () => settings,
		save,
		views,
		artifacts: () => INSTALLED,
		importFromVault,
	};
	const list = new SectionsList(deps);
	return { list, app, files, views, settings, save, importFromVault, stored: () => data.views ?? {} };
}

async function open(opts: WorldOptions = {}) {
	const w = makeWorld(opts);
	const host = augmentEl(document.createElement("div"));
	document.body.appendChild(host);
	await w.list.render(host);
	return { ...w, host };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };

afterEach(() => {
	document.body.innerHTML = "";
	Notice._reset();
});

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

const groups = (host: ParentNode): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(".sf-cs-group")];
const headings = (host: ParentNode): string[] => groups(host).map((g) => g.querySelector(".sf-cs-kind")?.textContent ?? "");
const group = (host: ParentNode, kind: string): HTMLElement => {
	const g = host.querySelector<HTMLElement>(`.sf-cs-group[data-kind="${kind}"]`);
	if (!g) throw new Error(`no group ${kind}`);
	return g;
};
const rows = (host: ParentNode, kind: string): HTMLElement[] => [...group(host, kind).querySelectorAll<HTMLElement>(".sf-cs-item")];
const names = (host: ParentNode, kind: string): string[] => rows(host, kind).map((r) => r.querySelector(".sf-lb-name")?.textContent ?? "");
const row = (host: ParentNode, kind: string, id: string): HTMLElement => {
	const r = group(host, kind).querySelector<HTMLElement>(`.sf-cs-item[data-section-id="${id}"]`);
	if (!r) throw new Error(`no row ${kind}/${id}`);
	return r;
};
const checkbox = (r: HTMLElement): HTMLInputElement => r.querySelector<HTMLInputElement>("input[type=checkbox]")!;
const up = (r: HTMLElement): HTMLButtonElement => r.querySelector<HTMLButtonElement>("button.sf-cs-up")!;
const down = (r: HTMLElement): HTMLButtonElement => r.querySelector<HTMLButtonElement>("button.sf-cs-down")!;
const removeBtn = (r: HTMLElement): HTMLButtonElement | null => r.querySelector<HTMLButtonElement>("button.is-remove");
const source = (r: HTMLElement): HTMLElement => r.querySelector<HTMLElement>(".sf-cs-src")!;
const buttonByText = (root: ParentNode, text: string): HTMLButtonElement | null =>
	[...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text) ?? null;

// ---------------------------------------------------------------------------
// Groups and rows (F7 AC-1)
// ---------------------------------------------------------------------------

describe("SectionsList — groups (C7)", () => {
	it("draws one group per kind in KIND_ORDER, each headed by its plural label", async () => {
		const { host } = await open();
		expect(headings(host)).toEqual(["Characters", "Locations", "Objects", "Lore", "Scenes", "Plotlines", "Books"]);
		expect(groups(host).map((g) => g.dataset["kind"])).toEqual(["character", "location", "object", "lore", "scene", "plotline", "book"]);
	});

	it("names each group by its kind for assistive technology", async () => {
		const { host } = await open();
		const g = group(host, "location");
		expect(g.getAttribute("role")).toBe("group");
		expect(g.getAttribute("aria-label")).toBe("Locations");
	});

	it("lists the built-ins first, then the user sections of that kind", async () => {
		const { host } = await open();
		expect(names(host, "location")).toEqual(["Scenes here", "Events here"]);
		expect(names(host, "lore")).toEqual(["Referenced by"]);
	});

	it("lists a user section under every kind it names", async () => {
		const { host } = await open({ views: { "events-here": section({ sectionKinds: ["location", "lore"] }) } });
		expect(names(host, "location")).toEqual(["Scenes here", "Events here"]);
		expect(names(host, "lore")).toEqual(["Referenced by", "Events here"]);
	});

	it("ignores records that are not sections", async () => {
		const { host } = await open({
			views: { col: section({ kind: "collection", commandName: "Skills", sectionKinds: undefined }) },
		});
		expect(names(host, "location")).toEqual(["Scenes here"]);
	});
});

describe("SectionsList — a row (C7)", () => {
	it("shows a built-in's checkbox, name, provenance and source, and no remove", async () => {
		const { host } = await open();
		const r = row(host, "location", "location.scenes-here");
		expect(checkbox(r).checked).toBe(true);
		expect(r.querySelector(".sf-lb-name")?.textContent).toBe("Scenes here");
		const prov = r.querySelector(".sf-lb-prov")!;
		expect(prov.textContent).toBe("built-in");
		expect(prov.classList.contains("is-builtin")).toBe(true);
		expect(r.querySelector(".sf-lb-eng")).toBeNull();
		expect(source(r).textContent).toBe("view");
		expect(source(r).title).toBe("00 Meta/Sections/scenes-here.md");
		expect(removeBtn(r)).toBeNull();
	});

	it("shows an imported section's provenance, engine and its note path, with remove", async () => {
		const { host } = await open();
		const r = row(host, "location", "events-here");
		expect(r.querySelector(".sf-lb-prov")?.textContent).toBe("imported");
		expect(r.querySelector(".sf-lb-prov")?.classList.contains("is-builtin")).toBe(false);
		expect(r.querySelector(".sf-lb-eng")?.textContent).toBe("Dataview");
		expect(source(r).textContent).toBe("view");
		expect(source(r).title).toBe("Notes/Views/events-here.md");
		expect(removeBtn(r)?.textContent).toBe("Remove");
	});

	it("says built-in list when the view note is missing", async () => {
		const { host } = await open();
		const r = row(host, "book", "book.scenes");
		expect(source(r).textContent).toBe("built-in list");
		expect(source(r).hasAttribute("title")).toBe(false);
		expect(source(r).classList.contains("is-view")).toBe(false);
		expect(source(row(host, "scene", "scene.plotlines")).classList.contains("is-view")).toBe(true);
	});

	it("says built-in list for every built-in while Dataview is not ready, and needs Dataview for a user section", async () => {
		const { host } = await open({ dataviewReady: false });
		expect(source(row(host, "location", "location.scenes-here")).textContent).toBe("built-in list");
		expect(source(row(host, "location", "events-here")).textContent).toBe("needs Dataview");
	});

	it("keeps a switched-off row in the list, unticked and greyed, with its source", async () => {
		const { host } = await open({ settings: { codexSections: { object: { order: [], off: ["object.appears-in"] } } } });
		const r = row(host, "object", "object.appears-in");
		expect(checkbox(r).checked).toBe(false);
		expect(r.classList.contains("is-off")).toBe(true);
		expect(source(r).textContent).toBe("view");
	});
});

// ---------------------------------------------------------------------------
// On / off (F7 AC-2, ADR-4)
// ---------------------------------------------------------------------------

describe("SectionsList — on/off writes codexSections[kind].off", () => {
	it("turning a built-in off writes its id into off and saves", async () => {
		const { host, settings, save } = await open();
		const box = checkbox(row(host, "location", "location.scenes-here"));
		box.checked = false;
		box.dispatchEvent(new Event("change"));
		await flush();
		expect(settings.codexSections.location?.off).toEqual(["location.scenes-here"]);
		expect(save).toHaveBeenCalledTimes(1);
		expect(checkbox(row(host, "location", "location.scenes-here")).checked).toBe(false);
	});

	it("turning it on again removes it from off and saves", async () => {
		const { host, settings, save } = await open({ settings: { codexSections: { location: { order: ["events-here"], off: ["location.scenes-here"] } } } });
		const box = checkbox(row(host, "location", "location.scenes-here"));
		box.checked = true;
		box.dispatchEvent(new Event("change"));
		await flush();
		expect(settings.codexSections.location).toEqual({ order: ["events-here"], off: [] });
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("never touches the record's enabled flag (ADR-4)", async () => {
		const { host, stored } = await open();
		const box = checkbox(row(host, "location", "events-here"));
		box.checked = false;
		box.dispatchEvent(new Event("change"));
		await flush();
		expect(stored()["events-here"]?.enabled).toBe(true);
	});

	it("switches a section off in one kind only", async () => {
		const { host, settings } = await open({ views: { "events-here": section({ sectionKinds: ["location", "lore"] }) } });
		const box = checkbox(row(host, "lore", "events-here"));
		box.checked = false;
		box.dispatchEvent(new Event("change"));
		await flush();
		expect(settings.codexSections.lore?.off).toEqual(["events-here"]);
		expect(settings.codexSections.location).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Order (F7 AC-3)
// ---------------------------------------------------------------------------

describe("SectionsList — order", () => {
	it("disables ↑ on a kind's first row and ↓ on its last", async () => {
		const { host } = await open();
		const [first, last] = rows(host, "location");
		expect(up(first!).disabled).toBe(true);
		expect(down(first!).disabled).toBe(false);
		expect(up(last!).disabled).toBe(false);
		expect(down(last!).disabled).toBe(true);
		const [only] = rows(host, "lore");
		expect(up(only!).disabled).toBe(true);
		expect(down(only!).disabled).toBe(true);
	});

	it("moving a row up writes the kind's full order and saves", async () => {
		const { host, settings, save } = await open();
		up(row(host, "location", "events-here")).click();
		await flush();
		expect(settings.codexSections.location).toEqual({ order: ["events-here", "location.scenes-here"], off: [] });
		expect(save).toHaveBeenCalledTimes(1);
		expect(names(host, "location")).toEqual(["Events here", "Scenes here"]);
	});

	it("moving a row down keeps the off list and moves a switched-off row too", async () => {
		const { host, settings } = await open({ settings: { codexSections: { location: { order: [], off: ["location.scenes-here"] } } } });
		down(row(host, "location", "location.scenes-here")).click();
		await flush();
		expect(settings.codexSections.location).toEqual({ order: ["events-here", "location.scenes-here"], off: ["location.scenes-here"] });
	});

	it("keeps focus on the moved row's control", async () => {
		const { host } = await open({
			views: {
				"events-here": section(),
				"harbour-log": section({ source: "Notes/Views/harbour-log.md", commandName: "Harbour log" }),
			},
		});
		up(row(host, "location", "harbour-log")).click();
		await flush();
		expect(names(host, "location")).toEqual(["Scenes here", "Harbour log", "Events here"]);
		expect(document.activeElement).toBe(up(row(host, "location", "harbour-log")));
		// At the top ↑ is disabled: focus goes to the row's ↓.
		up(row(host, "location", "harbour-log")).click();
		await flush();
		expect(document.activeElement).toBe(down(row(host, "location", "harbour-log")));
	});
});

// ---------------------------------------------------------------------------
// Remove (F7 AC-4)
// ---------------------------------------------------------------------------

describe("SectionsList — remove", () => {
	it("asks inline first; the click alone deletes nothing", async () => {
		const { host, stored } = await open();
		removeBtn(row(host, "location", "events-here"))!.click();
		await flush();
		const confirm = row(host, "location", "events-here").querySelector(".sf-lb-confirm");
		expect(confirm).not.toBeNull();
		expect(confirm?.textContent).toContain("Remove Events here from the Library?");
		expect(confirm?.textContent).toContain("Notes/Views/events-here.md");
		expect(confirm?.textContent).toContain("stays in your vault. Nothing is deleted.");
		expect(stored()["events-here"]).toBeDefined();
	});

	it("cancel closes the question and keeps the record", async () => {
		const { host, stored } = await open();
		removeBtn(row(host, "location", "events-here"))!.click();
		await flush();
		buttonByText(row(host, "location", "events-here"), "Cancel")!.click();
		await flush();
		expect(host.querySelector(".sf-lb-confirm")).toBeNull();
		expect(stored()["events-here"]).toBeDefined();
	});

	it("confirming deletes the record, keeps the note, and the row leaves every kind", async () => {
		const { host, stored, files, app, settings } = await open({
			views: { "events-here": section({ sectionKinds: ["location", "lore"] }) },
			settings: { codexSections: { location: { order: ["events-here", "location.scenes-here"], off: [] }, lore: { order: [], off: ["events-here"] } } },
		});
		removeBtn(row(host, "location", "events-here"))!.click();
		await flush();
		const confirm = row(host, "location", "events-here").querySelector<HTMLElement>(".sf-lb-confirm")!;
		buttonByText(confirm, "Remove")!.click();
		await flush();
		expect(stored()["events-here"]).toBeUndefined();
		expect(names(host, "location")).toEqual(["Scenes here"]);
		expect(names(host, "lore")).toEqual(["Referenced by"]);
		// The vault note stays: nothing is trashed or deleted.
		expect(files.has("Notes/Views/events-here.md")).toBe(true);
		expect(app.fileManager.trashFile).not.toHaveBeenCalled();
		expect(app.vault.delete).not.toHaveBeenCalled();
		expect(app.vault.trash).not.toHaveBeenCalled();
		// Its ids leave the stored layout, so a later section with the same id does not inherit them.
		expect(settings.codexSections.location).toEqual({ order: ["location.scenes-here"], off: [] });
		expect(settings.codexSections.lore).toEqual({ order: [], off: [] });
		expect(Notice._instances.at(-1)?._message).toBe("Removed Events here from the Library. The note is still in your vault.");
	});
});

// ---------------------------------------------------------------------------
// Accessibility, wording
// ---------------------------------------------------------------------------

describe("SectionsList — accessible names carry row and kind (C7 note)", () => {
	it("names checkbox, ↑, ↓ and remove with the row and the kind", async () => {
		const { host } = await open();
		const r = row(host, "location", "events-here");
		expect(checkbox(r).getAttribute("aria-label")).toBe("Show Events here in Locations");
		expect(up(r).getAttribute("aria-label")).toBe("Move Events here up in Locations");
		expect(down(r).getAttribute("aria-label")).toBe("Move Events here down in Locations");
		expect(removeBtn(r)?.getAttribute("aria-label")).toBe("Remove Events here from Locations");
	});

	it("keeps the keyboard order checkbox → ↑ → ↓ → remove", async () => {
		const { host } = await open();
		const r = row(host, "location", "events-here");
		const order = [...r.querySelectorAll<HTMLElement>("input, button")];
		expect(order).toEqual([checkbox(r), up(r), down(r), removeBtn(r)]);
	});

	it("uses sentence case in every visible string", async () => {
		const { host } = await open();
		removeBtn(row(host, "location", "events-here"))!.click();
		await flush();
		// Section names and the kinds' headings are labels: a capital at their start is not mid-sentence.
		const labels = ["Scenes here", "Events here", "Appears in", "Referenced by", "Plotlines", "Scenes", "Characters", "Locations", "Objects", "Lore", "Books"];
		const offenders = visibleStrings(host).flatMap((t) => sentenceCaseViolations(t, labels).map((w) => `${w} in "${t}"`));
		expect(offenders).toEqual([]);
	});

	it("ends with + Import from vault…, which opens the import picker", async () => {
		const { host, importFromVault } = await open();
		const imp = buttonByText(host, "+ Import from vault…")!;
		expect(imp).not.toBeNull();
		imp.click();
		expect(importFromVault).toHaveBeenCalledTimes(1);
	});
});

describe("SectionsList — repaint", () => {
	it("refresh() shows a section imported after the first paint", async () => {
		const { host, list, views } = await open();
		await views.setRecord("harbour-log", section({ source: "Notes/Views/harbour-log.md", commandName: "Harbour log" }));
		await list.refresh();
		expect(names(host, "location")).toEqual(["Scenes here", "Events here", "Harbour log"]);
	});

	it("a suspended list does not paint a read still in flight", async () => {
		const { host, list, views } = await open();
		await views.setRecord("harbour-log", section({ source: "Notes/Views/harbour-log.md", commandName: "Harbour log" }));
		const pending = list.refresh();
		list.suspend();
		await pending;
		expect(names(host, "location")).toEqual(["Scenes here", "Events here"]);
	});
});

// ---------------------------------------------------------------------------
// Placement on the Library page (P5)
// ---------------------------------------------------------------------------

describe("Library page — Sections after Collections and Cards (P5)", () => {
	it("draws the Sections heading and list after the Cards list", async () => {
		const { app } = makeApp(true);
		let data: StoryForgeData = { views: { "events-here": section() } };
		const port: PluginDataPort = {
			load: async () => structuredClone(data),
			save: async (d) => { data = structuredClone(d as StoryForgeData); },
		};
		const views = new ViewStore(port);
		const plugin = {
			app,
			manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" },
			settings: structuredClone(DEFAULT_SETTINGS) as PluginSettings,
			saveSettings: vi.fn(async () => {}),
			artifactStore: { all: () => INSTALLED },
		};
		const gate = { evaluate: vi.fn(async () => ({ status: "consented" })), requestConsent: vi.fn(), requestReConsent: vi.fn() };
		const tab = new SettingsTab(
			app, plugin as never, views, gate as unknown as ConsentGate, { scanVault: vi.fn(async () => []) } as unknown as ViewImporter,
			vi.fn(), vi.fn(), { setPersistence: async () => {}, clear: async () => {} }, { notes: () => [], entityTags: () => DEFAULT_ENTITY_TAGS },
		);
		document.body.appendChild(tab.containerEl);
		const root = await openLibraryPage(tab);
		await flush();
		const cards = root.querySelector("[data-slot='cards']")!;
		const sections = root.querySelector("[data-slot='sections']")!;
		expect(sections).not.toBeNull();
		expect(cards.compareDocumentPosition(sections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(sections.querySelector(".setting-item-name")?.textContent).toBe("Sections");
		expect(sections.querySelector(".sf-cs-group[data-kind='location']")).not.toBeNull();
		expect(names(sections, "location")).toEqual(["Scenes here", "Events here"]);
	});
});

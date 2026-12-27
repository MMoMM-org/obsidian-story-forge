/**
 * T7.1 live-test fixes (B, C) — tag and folder suggesters on the settings fields
 * (spec 008 Phase 7; mockups-library.html L1, L3a). The drawn fields stay; a popover is added.
 * The mock's `AbstractInputSuggest` is driven through `_byInput` and `_suggest()`.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { AbstractInputSuggest, App, Notice, TFolder } from "../__mocks__/obsidian";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { openLibraryPage, openRoot } from "../helpers/settingsPages";
import { ViewStore } from "../../src/store/ViewStore";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import type { IndexedNote } from "../../src/codex/collectionResolver";
import { CollectionStore } from "../../src/library/collectionStore";
import { createLibraryPort } from "../../src/library/settingsPort";
import { attachTagSuggest } from "../../src/settings/suggesters";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
const NOTES: IndexedNote[] = [
	{ path: "30 Canon/Characters/Mara.md", tags: ["canon/character", "draft"] },
	{ path: "30 Canon/Places/Harbor.md", tags: ["canon/location"] },
];

const folder = (path: string): TFolder => Object.assign(new TFolder(), { path, name: path.split("/").pop() ?? path });

async function open() {
	const app = new App();
	app.vault.getAllFolders.mockReturnValue([folder("00 Meta"), folder("30 Canon"), folder("30 Canon/Characters"), folder("Archive")]);
	const data = { views: {} };
	const views = new ViewStore({ load: vi.fn(async () => data), save: vi.fn(async () => {}) });
	const plugin = {
		app,
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.12.7" },
		settings: { ...DEFAULT_SETTINGS } as PluginSettings,
		saveSettings: vi.fn(async () => {}),
		entityTags: { current: () => DEFAULT_ENTITY_TAGS },
	};
	const collections = new CollectionStore(createLibraryPort(views, plugin), () => DEFAULT_ENTITY_TAGS);
	const none = { setPersistence: async () => {}, clear: async () => {} };
	const tab = new SettingsTab(app, plugin as never, views, {} as unknown as ConsentGate, {} as unknown as ViewImporter, () => {}, () => {}, none, {
		collections, notes: () => NOTES,
	});
	document.body.appendChild(tab.containerEl);
	await openRoot(tab);
	return { tab, plugin, collections, root: tab.containerEl };
}

const flush = async (): Promise<void> => { await vi.waitFor(() => undefined); await new Promise((r) => setTimeout(r, 0)); };
const input = (root: ParentNode, sel: string): HTMLInputElement => {
	const el = root.querySelector<HTMLInputElement>(sel);
	if (!el) throw new Error(`no input ${sel}`);
	return el;
};
const settingInput = (root: ParentNode, name: string): HTMLInputElement => input(root, `[data-setting-name="${name}"] input`);
const suggesterOn = (el: HTMLElement) => AbstractInputSuggest._byInput.get(el);

async function configureCharacter(root: HTMLElement): Promise<HTMLElement> {
	const row = root.querySelector<HTMLElement>('[data-collection-id="character"]')!;
	const btn = [...row.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Configure")!;
	btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	await flush();
	// The list repaints on open, so read the row again.
	const panelEl = root.querySelector<HTMLElement>('[data-collection-id="character"] [role=region]');
	if (!panelEl) throw new Error("configure panel did not open");
	return panelEl;
}

afterEach(() => { document.body.innerHTML = ""; Notice._reset(); AbstractInputSuggest._byInput.clear(); });

describe("tag suggester (L3a)", () => {
	it("offers vault tags without '#', filtered by the typed text", async () => {
		const field = document.body.createEl("input");
		attachTagSuggest(new App(), field, () => NOTES.flatMap((n) => n.tags));
		const s = suggesterOn(field)!;
		expect(s).toBeDefined();
		field.value = "";
		expect(await s._suggest()).toEqual(["canon/character", "canon/location", "draft"]);
		field.value = "#LOC";
		expect(await s._suggest()).toEqual(["canon/location"]);
		field.value = "zzz";
		expect(await s._suggest()).toEqual([]);
	});

	// Live run 2026-12-01 (E2a): focusing a field that holds "people" opened a list of just "people".
	it("leaves out the tag the field already holds, in any case, so a field showing its tag offers nothing new", async () => {
		const field = document.body.createEl("input");
		attachTagSuggest(new App(), field, () => ["people", "people/minor", "draft"]);
		const s = suggesterOn(field)!;
		field.value = "People";
		expect(await s._suggest()).toEqual(["people/minor"]);
		field.value = "#people/minor";
		expect(await s._suggest()).toEqual([]);
	});

	it("is not attached to a built-in's Tag field, which is read-only until it edits the entity tag (spec 011, T8.5)", async () => {
		const { tab, collections } = await open();
		const spy = vi.spyOn(collections, "configureBuiltIn");
		const tag = input(await configureCharacter(await openLibraryPage(tab)), '[aria-label="Tag for Characters"]');
		expect(tag.readOnly).toBe(true);
		expect(suggesterOn(tag)).toBeUndefined();
		tag.value = "my/own-tag";
		tag.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(spy).not.toHaveBeenCalled();
	});
});

describe("folder suggester (L1, L3a)", () => {
	it("is attached to the comma lists and the repo folder; the single-folder settings use Obsidian's folder control (spec 013)", async () => {
		const { tab, root, collections } = await open();
		await collections.configureBuiltIn("character", { excludedFolders: ["Archive"] });
		for (const name of ["FileClasses folder", "Templates folder", "Schema reference folder", "Sections folder"]) {
			expect(settingInput(root, name).dataset["control"], name).toBe("folder");
		}
		expect(suggesterOn(settingInput(root, "Excluded folders"))).toBeDefined();
		const lib = await openLibraryPage(tab);
		const panelEl = await configureCharacter(lib);
		for (const f of [settingInput(lib, "Folder for collections from the repo"), input(panelEl, '[aria-label="Excluded folders for Characters"]')]) {
			expect(suggesterOn(f), f.getAttribute("aria-label") ?? f.placeholder).toBeDefined();
		}
	});

	it("offers vault folders filtered by the typed text, root excluded", async () => {
		const { tab } = await open();
		const f = settingInput(await openLibraryPage(tab), "Folder for collections from the repo");
		const s = suggesterOn(f)!;
		f.value = "30 can";
		expect(await s._suggest()).toEqual(["30 Canon", "30 Canon/Characters"]);
		f.value = "";
		expect((await s._suggest()).length).toBe(4);
		expect(tab.app.vault.getAllFolders).toHaveBeenCalledWith();
	});

	it("selecting for the single-folder field replaces the whole value and saves it", async () => {
		const { tab, plugin } = await open();
		const f = settingInput(await openLibraryPage(tab), "Folder for collections from the repo");
		suggesterOn(f)!.selectSuggestion("30 Canon", new MouseEvent("click"));
		await flush();
		expect(f.value).toBe("30 Canon");
		expect(plugin.settings.curatedBasesFolder).toBe("30 Canon");
	});

	it("in a comma list, suggests for and replaces only the segment being typed", async () => {
		const { root, plugin } = await open();
		const f = settingInput(root, "Excluded folders");
		const s = suggesterOn(f)!;
		f.value = "00 Meta, 30 Ca";
		expect(await s._suggest()).toEqual(["30 Canon", "30 Canon/Characters"]);
		s.selectSuggestion("30 Canon", new MouseEvent("click"));
		await flush();
		expect(f.value).toBe("00 Meta, 30 Canon");
		expect(plugin.settings.excludedFolders).toEqual(["00 Meta", "30 Canon"]);
	});

	it("in the built-in's own list, completes the segment and commits through configureBuiltIn", async () => {
		const { tab, collections } = await open();
		await collections.configureBuiltIn("character", { excludedFolders: ["00 Meta"] });
		const f = input(await configureCharacter(await openLibraryPage(tab)), '[aria-label="Excluded folders for Characters"]');
		f.value = "00 Meta, Arc";
		const spy = vi.spyOn(collections, "configureBuiltIn");
		const s = suggesterOn(f)!;
		expect(await s._suggest()).toEqual(["Archive"]);
		s.selectSuggestion("Archive", new MouseEvent("click"));
		await flush();
		expect(spy).toHaveBeenCalledWith("character", { excludedFolders: ["00 Meta", "Archive"] });
	});

	it("lets free text stand: a typed folder that is not in the vault still saves", async () => {
		const { root, plugin } = await open();
		const f = settingInput(root, "FileClasses folder");
		f.value = "Not/There";
		f.dispatchEvent(new Event("input", { bubbles: true }));
		await flush();
		expect(plugin.settings.fileClassesFolder).toBe("Not/There");
	});
});

describe("a chosen suggestion is not held as an unsaved edit", () => {
	it("lets the panel repaint with the committed value after a choice in a focused field", async () => {
		const { tab, collections } = await open();
		const root = await openLibraryPage(tab);
		await collections.configureBuiltIn("character", { excludedFolders: ["00 Meta"] });
		const sel = '[data-collection-id="character"] [aria-label="Excluded folders for Characters"]';
		const before = input(await configureCharacter(root), '[aria-label="Excluded folders for Characters"]');
		before.focus();
		before.value = "00 Meta, Arc";
		expect(document.activeElement).toBe(before);
		suggesterOn(before)!.selectSuggestion("Archive", new MouseEvent("click"));
		await flush();
		// A repaint from outside (the list follows every store write): it must not be held back.
		await collections.setScope({ excluded: ["Zed"] });
		await flush();
		const after = input(root, sel);
		expect(after).not.toBe(before);
		expect(after.value).toBe("00 Meta, Archive");
		const stored = (await collections.collections()).find((c) => c.id === "character");
		expect(stored?.excludedFolders).toEqual(["00 Meta", "Archive"]);
	});
});

/**
 * The root page and the Library page group their rows with Obsidian's native groups, as the core
 * settings do (spec 008 Phase 7 T7.1; spec 013 D1, D3). Every setting, label and description is
 * unchanged; only the container is new.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { App } from "../__mocks__/obsidian";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { ViewStore } from "../../src/store/ViewStore";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
import { CONFIRM_ROW, RESET_ROW } from "../../src/settings/viewLayoutsRow";
import { openLibraryPage, openRoot } from "../helpers/settingsPages";

afterEach(() => { document.body.innerHTML = ""; });

function makeTab(resetViewLayouts = vi.fn(async () => {})): SettingsTab {
	const app = new App();
	const data = { views: {} };
	const store = new ViewStore({ load: vi.fn(async () => data), save: vi.fn(async () => {}) });
	const plugin = {
		app,
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.12.7" },
		settings: { ...DEFAULT_SETTINGS } as PluginSettings,
		saveSettings: vi.fn(async () => {}),
		resetViewLayouts,
		entityTags: { current: () => DEFAULT_ENTITY_TAGS },
	};
	const none = { setPersistence: async () => {}, clear: async () => {} };
	const tab = new SettingsTab(app, plugin as never, store, {} as unknown as ConsentGate, {} as unknown as ViewImporter, () => {}, () => {}, none);
	document.body.appendChild(tab.containerEl);
	return tab;
}
const names = (el: ParentNode): string[] =>
	[...el.querySelectorAll("[data-setting-name]")].map((e) => e.getAttribute("data-setting-name") ?? "");
/** The groups of a tab as `[heading, setting names]`, in document order. */
const groups = (el: HTMLElement): Array<[string, string[]]> =>
	[...el.querySelectorAll<HTMLElement>(".setting-group")].map((g) => [
		g.querySelector(".setting-item-heading")?.textContent?.trim() ?? "",
		names(g.querySelector(".setting-items")!),
	]);

describe("settings groups (T7.1, spec 013 D1/D3)", () => {
	it("groups the root page: header, the link settings and the Library entry without headings, then five headed groups", async () => {
		const root = await openRoot(makeTab());
		expect(groups(root)).toEqual([
			["", []],
			["", ["Link click action", "Open note from card title"]],
			["", ["Library"]],
			["Vault folders", ["FileClasses folder", "Included folders", "Excluded folders"]],
			["Scene stages", ["Stages", "Counts as written from"]],
			["View layouts", [RESET_ROW.name]],
			["Story files", ["Templates folder", "Schema reference folder", "Sections folder", "Set up story files"]],
			["Undo history", ["Keep undo history across restarts", "Clear undo history"]],
		]);
	});

	it("puts the repo folder row in its own Library group, after the Collections and Cards lists", async () => {
		const lib = await openLibraryPage(makeTab());
		expect(groups(lib)).toEqual([["Collections from the repo", ["Folder for collections from the repo"]]]);
		const slot = lib.querySelector(".sf-lb-cards-slot")!;
		const group = lib.querySelector(".setting-group")!;
		expect(slot.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("keeps every setting exactly once across the root and Library pages, and none outside a group on the root page", async () => {
		const tab = makeTab();
		const root = await openRoot(tab);
		const onRoot = names(root);
		const rows = [...root.querySelectorAll(".setting-item[data-setting-name]")];
		expect(rows.every((r) => r.closest(".setting-group"))).toBe(true);
		const all = [...onRoot, ...names(await openLibraryPage(tab))];
		for (const name of [
			"Folder for collections from the repo", "FileClasses folder", "Included folders", "Excluded folders", "Templates folder",
			"Schema reference folder", "Sections folder", "Set up story files", "Link click action",
			"Open note from card title", "Keep undo history across restarts", "Clear undo history",
			"Stages", "Counts as written from", RESET_ROW.name,
		]) expect(all.filter((n) => n === name), name).toHaveLength(1);
	});

	it("wires the View layouts row's Reset all to plugin.resetViewLayouts (spec 021 T5.4, F12)", async () => {
		const reset = vi.fn(async () => {});
		const root = await openRoot(makeTab(reset));
		const row = (): HTMLElement => {
			const group = [...root.querySelectorAll<HTMLElement>(".setting-group")]
				.find((g) => g.querySelector(".setting-item-heading")?.textContent?.trim() === "View layouts");
			return group!.querySelector<HTMLElement>(".setting-items .setting-item")!;
		};
		const button = (text: string): HTMLButtonElement =>
			[...row().querySelectorAll("button")].find((b) => b.textContent === text)!;

		button(RESET_ROW.button).click();
		expect(reset).not.toHaveBeenCalled();
		button(CONFIRM_ROW.confirm).click();

		expect(reset).toHaveBeenCalledTimes(1);
	});
});

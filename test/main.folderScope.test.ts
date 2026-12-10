/**
 * main.folderScope.test.ts — spec 015 T4.1: the settings tab's folder fields commit through
 * `applyFolderScopeChange`, bound in main.ts to the plugin's catalog (re-resolving with the entity
 * tags in force and the new folders) and to the folder-change notice.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Notice } from "obsidian";
import { CatalogService } from "catalog/CatalogService";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { StoryForgeData } from "store/types";
import { openRoot } from "./helpers/settingsPages";
import type { SettingsTab } from "../src/settings/SettingsTab";

type Plugin = InstanceType<typeof import("main").default>;

async function makePlugin(): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const app = new App();
	app.workspace.getActiveFile = vi.fn(() => null);
	const plugin = new StoryForgePlugin(app) as Plugin;
	let data: StoryForgeData = {} as StoryForgeData;
	plugin.loadData.mockImplementation(async () => structuredClone(data));
	plugin.saveData.mockImplementation(async (d: unknown) => { data = structuredClone(d as StoryForgeData); });
	await plugin.onload();
	return plugin;
}

afterEach(() => {
	document.body.innerHTML = "";
	Notice._reset();
	vi.restoreAllMocks();
});

const BASE = "00 Meta/Bases/characters-by-role.base";

describe("main.ts — folder changes from the settings tab", () => {
	it("a committed Included folders edit re-resolves the catalog with the tags and new folders, and shows the notice", async () => {
		const plan = vi.spyOn(CatalogService.prototype, "planReresolve").mockResolvedValue([{ viewId: "roles", path: BASE, action: "retag" }]);
		vi.spyOn(CatalogService.prototype, "reresolve").mockResolvedValue({ updated: [], skipped: [{ path: BASE, reason: "missing" }] });
		vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const plugin = await makePlugin();
		const tab = plugin.addSettingTab.mock.calls.at(-1)?.[0] as SettingsTab;
		const root = await openRoot(tab);
		const field = root.querySelector<HTMLInputElement>('[data-setting-name="Included folders"] input')!;

		field.dispatchEvent(new FocusEvent("focus"));
		field.value = "Novels";
		field.dispatchEvent(new Event("input"));
		field.dispatchEvent(new Event("change"));

		await vi.waitFor(() => expect(Notice._instances.length).toBeGreaterThan(0));
		expect(plan).toHaveBeenCalledWith({ tags: DEFAULT_ENTITY_TAGS, folders: { included: ["Novels"], excluded: ["00 Meta"] } });
		const lines = [...Notice._instances.at(-1)!.messageEl.querySelectorAll(".sf-undo-notice-line")].map((l) => l.textContent);
		expect(lines).toEqual(["characters-by-role.base: the file was moved or deleted."]);
	});
});

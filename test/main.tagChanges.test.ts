/**
 * main.tagChanges.test.ts — spec 011 T8.2: the plugin exposes `tagChanges`, wired to its own
 * registry and undo journal.
 *
 * Until the tag change dialog lands (T8.3) the plugin's `confirm` cancels, so a change that needs
 * the dialog writes nothing; one with an empty plan skips the dialog (SDD Primary Flow step 5) and
 * lands as one undoable step on the plugin's journal.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, createMockTagCache, createMockTFile, type TFile } from "obsidian";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { TagChangeService } from "tags/TagChangeService";
import type { StoryForgeData } from "store/types";

type Plugin = InstanceType<typeof import("main").default>;

async function makePlugin(app = new App()): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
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
});

describe("main.ts — tag changes", () => {
	it("exposes a TagChangeService on the plugin", async () => {
		const plugin = await makePlugin();
		expect(plugin.tagChanges).toBeInstanceOf(TagChangeService);
	});

	it("an empty plan saves the tag through the plugin's registry as one step the plugin's undo reverts", async () => {
		const plugin = await makePlugin();

		const result = await plugin.tagChanges.request("character", "cast", "entity-tags");

		expect(result).toMatchObject({ status: "done", tag: "cast", outcome: { choice: "setting-only" } });
		expect(plugin.entityTags.current().character).toBe("cast");
		expect(plugin.settings.entityTags).toEqual({ character: "cast" });
		plugin._commands.get("story-forge:undo-last-change")?.callback?.();
		await vi.waitFor(() => expect(plugin.entityTags.current()).toEqual(DEFAULT_ENTITY_TAGS));
	});

	it("a change that needs the dialog is cancelled until the dialog exists: nothing is written", async () => {
		const app = new App();
		const file: TFile = createMockTFile({ path: "Mara.md" });
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([file]);
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue({ tags: [createMockTagCache(`#${DEFAULT_ENTITY_TAGS.character}`, 0)] });
		const plugin = await makePlugin(app);

		const result = await plugin.tagChanges.request("character", "cast", "entity-tags");

		expect(result).toEqual({ status: "cancelled", tag: DEFAULT_ENTITY_TAGS.character });
		expect(app.vault.process).not.toHaveBeenCalled();
		expect(plugin.entityTags.current()).toEqual(DEFAULT_ENTITY_TAGS);
	});
});

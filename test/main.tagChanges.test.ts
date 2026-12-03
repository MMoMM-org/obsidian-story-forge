/**
 * main.tagChanges.test.ts — spec 011 T8.2, T8.3: the plugin exposes `tagChanges`, wired to its own
 * registry and undo journal, the tag change dialog (mockups E3, E4) and the completion notice (E5).
 *
 * A change with an empty plan skips the dialog (SDD Primary Flow step 5, D8) and lands as one
 * undoable step on the plugin's journal, with the notice. A change that needs the dialog opens it;
 * cancel writes nothing; a choice applies inside the open dialog, which then closes to the notice.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Notice, createMockTagCache, createMockTFile, type TFile } from "obsidian";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { TagChangeService } from "tags/TagChangeService";
import type { StoryForgeData } from "store/types";
import { openEntityTagsPage } from "./helpers/settingsPages";
import { type SettingsTab } from "../src/settings/SettingsTab";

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
	Notice._reset();
});

/** A plugin whose vault has one note carrying the character tag. */
async function pluginWithNote(): Promise<{ plugin: Plugin; app: App }> {
	const app = new App();
	const file: TFile = createMockTFile({ path: "Mara.md" });
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([file]);
	vi.mocked(app.metadataCache.getFileCache).mockReturnValue({ tags: [createMockTagCache(`#${DEFAULT_ENTITY_TAGS.character}`, 0)] });
	return { plugin: await makePlugin(app), app };
}

const dialog = (): HTMLElement | null => document.body.querySelector(".sf-tag-modal");
const dialogButton = (label: string): HTMLButtonElement => {
	const found = Array.from(document.body.querySelectorAll<HTMLButtonElement>(".sf-tag-foot button")).find((b) => b.textContent === label);
	if (found === undefined) throw new Error(`no dialog button "${label}"`);
	return found;
};
const lastNotice = (): Notice | undefined => Notice._instances.at(-1);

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

	it("an empty plan shows the completion notice with Undo, without a dialog (D8)", async () => {
		const plugin = await makePlugin();
		await plugin.tagChanges.request("character", "cast", "entity-tags");
		expect(dialog()).toBeNull();
		expect(lastNotice()?.messageEl.querySelector(".sf-undo-notice-head")?.textContent).toBe("Character tag changed to #cast");
		expect(lastNotice()?.messageEl.querySelector("button")?.textContent).toBe("Undo");
		expect(lastNotice()?.timeout).toBe(0);
	});

	it("a change that needs the dialog opens it; cancel writes nothing and shows no notice", async () => {
		const { plugin, app } = await pluginWithNote();

		const pending = plugin.tagChanges.request("character", "cast", "entity-tags");
		await vi.waitFor(() => expect(dialog()).not.toBeNull());
		expect(dialog()?.querySelector(".modal-title")?.textContent).toBe("Change the character tag");
		dialogButton("Cancel").click();

		expect(await pending).toEqual({ status: "cancelled", tag: DEFAULT_ENTITY_TAGS.character });
		expect(app.vault.process).not.toHaveBeenCalled();
		expect(plugin.entityTags.current()).toEqual(DEFAULT_ENTITY_TAGS);
		expect(Notice._instances).toHaveLength(0);
	});

	it("Only change the setting applies inside the dialog, which closes to the notice with Undo bound to the step", async () => {
		const { plugin } = await pluginWithNote();

		const pending = plugin.tagChanges.request("character", "cast", "entity-tags");
		await vi.waitFor(() => expect(dialog()).not.toBeNull());
		dialogButton("Only change the setting").click();
		const result = await pending;

		expect(result).toMatchObject({ status: "done", tag: "cast", outcome: { choice: "setting-only", stillCarry: 1 } });
		expect(dialog()).toBeNull();
		const notice = lastNotice()!;
		expect(Array.from(notice.messageEl.querySelectorAll(".sf-undo-notice-line"), (e) => e.textContent)).toEqual([
			`No note was changed; 1 note still carries #${DEFAULT_ENTITY_TAGS.character}`,
		]);
		notice.messageEl.querySelector("button")!.click();
		await vi.waitFor(() => expect(plugin.entityTags.current()).toEqual(DEFAULT_ENTITY_TAGS));
	});

	it("remembers each kind's tag before a change, persisted with the settings (T8.4, E1b)", async () => {
		const plugin = await makePlugin();
		await plugin.tagChanges.request("character", "cast", "entity-tags");
		await vi.waitFor(() => expect(plugin.settings.previousEntityTags).toEqual({ character: DEFAULT_ENTITY_TAGS.character }));
		const saved = plugin.saveData.mock.calls.at(-1)?.[0] as { settings?: { previousEntityTags?: unknown } };
		expect(saved.settings?.previousEntityTags).toEqual({ character: DEFAULT_ENTITY_TAGS.character });
	});

	it("stops remembering previous tags once unloaded", async () => {
		const plugin = await makePlugin();
		plugin._runCleanup();
		await plugin.entityTags.set({ ...DEFAULT_ENTITY_TAGS, character: "cast" });
		for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
		expect(plugin.settings.previousEntityTags).toEqual({});
	});

	it("renameRemaining is wired: old → current renames the note still on the old tag, without changing the setting", async () => {
		const { plugin } = await pluginWithNote();
		await plugin.entityTags.set({ ...DEFAULT_ENTITY_TAGS, character: "cast" });

		const pending = plugin.tagChanges.renameRemaining("character", DEFAULT_ENTITY_TAGS.character, "entity-tags");
		await vi.waitFor(() => expect(dialog()).not.toBeNull());
		expect(Array.from(document.body.querySelectorAll(".sf-tag-foot button"), (b) => b.textContent)).toEqual(["Cancel", "Rename in 1 note"]);
		dialogButton("Cancel").click();

		expect(await pending).toEqual({ status: "cancelled", tag: "cast" });
		expect(plugin.entityTags.current().character).toBe("cast");
	});

	it("the settings' Entity tags page runs the change, then counts the notes still on the old tag (T8.4, E1b)", async () => {
		const { plugin } = await pluginWithNote();
		const tab = plugin.addSettingTab.mock.calls.at(-1)?.[0] as SettingsTab;
		document.body.appendChild(tab.containerEl);
		await openEntityTagsPage(tab);
		const row = () => tab.containerEl.querySelector<HTMLElement>('[data-setting-name="Character"]')!;
		const input = row().querySelector<HTMLInputElement>("input")!;
		expect(input.value).toBe(DEFAULT_ENTITY_TAGS.character);

		input.value = "cast";
		input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await vi.waitFor(() => expect(dialog()).not.toBeNull());
		dialogButton("Only change the setting").click();

		await vi.waitFor(() => expect(row().querySelector(".sf-et-carry")?.textContent)
			.toBe(`1 note still carries #${DEFAULT_ENTITY_TAGS.character} and is no longer tracked as a character. Rename them…`));
		expect(row().querySelector("input")!.value).toBe("cast");
	});
});

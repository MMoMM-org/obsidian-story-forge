/**
 * openLibrary — open Story Forge's settings for a sub-page (spec 008 T7.1d2, spec 011 E1d / T8.5,
 * spec 013 D5 / #75).
 *
 * `App.setting` is Obsidian's private settings modal: it is not in obsidian.d.ts, and the project's
 * mock App does not model it. Each test that needs it adds an explicit fake of that private API to a
 * mock App: `open()` shows the modal, `openTabById(id)` selects a plugin's tab in it.
 *
 * @ref src/library/openLibrary.ts
 */
import { describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import { openLibrarySettings, openPluginSettings } from "library/openLibrary";
import type { SettingsTab } from "settings/SettingsTab";

const PLUGIN_ID = "story-forge";

/** The calls in the order they were made, across the fake modal and the tab. */
function recorder() {
	const calls: string[] = [];
	const setting = {
		open: vi.fn(() => { calls.push("open"); }),
		openTabById: vi.fn((id: string) => { calls.push(`openTabById:${id}`); }),
	};
	const tab: Pick<SettingsTab, "reveal"> = {
		reveal: vi.fn((page: Parameters<SettingsTab["reveal"]>[0]) => { calls.push(`reveal:${page}`); }),
	};
	// Explicit fake of Obsidian's private `App.setting` (see the module docstring).
	const app = Object.assign(new App(), { setting });
	return { app, setting, tab, calls };
}

describe("openPluginSettings", () => {
	it("opens the modal, selects this plugin's tab, then highlights the requested page's entry with its options", () => {
		const { app, setting, tab, calls } = recorder();
		openPluginSettings(app, PLUGIN_ID, tab, "entity-tags", { focus: "character" });
		expect(calls).toEqual(["open", `openTabById:${PLUGIN_ID}`, "reveal:entity-tags"]);
		expect(setting.openTabById).toHaveBeenCalledWith(PLUGIN_ID);
		expect(tab.reveal).toHaveBeenCalledWith("entity-tags", { focus: "character" });
	});

	it("still highlights the entry when the app has no settings modal, and does not throw", () => {
		const { tab } = recorder();
		const app = new App();
		expect("setting" in app).toBe(false);
		expect(() => openPluginSettings(app, PLUGIN_ID, tab, "entity-tags", { focus: "character" })).not.toThrow();
		expect(tab.reveal).toHaveBeenCalledWith("entity-tags", { focus: "character" });
	});

	it("opens the modal and does not throw when there is no settings tab", () => {
		const { app, calls } = recorder();
		expect(() => openPluginSettings(app, PLUGIN_ID, null, "entity-tags", { focus: "character" })).not.toThrow();
		expect(calls).toEqual(["open", `openTabById:${PLUGIN_ID}`]);
	});
});

describe("openLibrarySettings", () => {
	it("opens the plugin's settings for the Library page with the collection to configure", () => {
		const { app, tab, calls } = recorder();
		openLibrarySettings(app, PLUGIN_ID, tab, { configure: "character" });
		expect(calls).toEqual(["open", `openTabById:${PLUGIN_ID}`, "reveal:library"]);
		expect(tab.reveal).toHaveBeenCalledWith("library", { configure: "character" });
	});

	it("reveals the Library page with no options when none are given", () => {
		const { app, tab } = recorder();
		openLibrarySettings(app, PLUGIN_ID, tab);
		expect(tab.reveal).toHaveBeenCalledWith("library", {});
	});
});

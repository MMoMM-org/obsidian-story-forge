/**
 * A settings tab a test left open keeps its async reads (the story-files status, the Library
 * stores) alive past the test, and past the file: a late answer then draws after jsdom is gone
 * ("document is not defined", main CI 2026-12-15). Obsidian calls hide() when Settings closes;
 * do the same after every test.
 */
import { afterEach } from "vitest";
import { PluginSettingTab } from "obsidian";

afterEach(() => {
	PluginSettingTab._closeAll();
});

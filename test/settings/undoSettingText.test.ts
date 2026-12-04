/**
 * SettingsTab — what the "Keep undo history across restarts" text says the journal holds
 * (spec 011 T9.1). Since spec 011 the journal also holds renamed tag tokens and SHA-256 hashes
 * of note text, never the note text itself (CON-6).
 *
 * @ref SDD/Quality Requirements (security/privacy)
 */
import { describe, expect, it, vi } from "vitest";
import { App } from "../__mocks__/obsidian";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { openRoot } from "../helpers/settingsPages";
import { ViewStore } from "../../src/store/ViewStore";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";

function makeTab(): SettingsTab {
	const store = new ViewStore({ load: vi.fn(async () => ({ views: {} })), save: vi.fn(async () => {}) });
	const plugin = {
		app: new App(),
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" },
		settings: { keepUndoHistory: true },
		saveSettings: vi.fn(async () => {}),
		entityTags: { current: () => DEFAULT_ENTITY_TAGS },
	};
	const undo = { setPersistence: vi.fn(async () => {}), clear: vi.fn(async () => {}) };
	return new SettingsTab(
		plugin.app, plugin as never, store, {} as unknown as ConsentGate, {} as unknown as ViewImporter, () => {}, () => {}, undo,
	);
}

async function keepHistoryText(): Promise<string> {
	const tab = makeTab();
	await openRoot(tab);
	const row = tab.containerEl.querySelector<HTMLElement>('[data-setting-name="Keep undo history across restarts"]');
	if (!row) throw new Error("no Keep undo history row");
	return row.querySelector(".setting-item-description")?.textContent ?? row.textContent ?? "";
}

describe("SettingsTab — undo setting text", () => {
	it("undo setting text mentions tag tokens and hashes, no note text", async () => {
		const text = await keepHistoryText();
		expect(text).toMatch(/field values from your notes/);
		expect(text).toMatch(/tags? (it|Story Forge) renamed/i);
		expect(text).toMatch(/hashes of note text/i);
		expect(text).toMatch(/never the body text of your notes/i);
	});
});

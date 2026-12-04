/**
 * Open Settings › Story Forge the way Obsidian's settings modal does (spec 013): the root page from
 * `getSettingDefinitions()`, or one of its sub-pages after a click on its entry. The mock's tab draws
 * the definitions (`_render`, `_openPage`); these helpers add the waiting the Library's lists need.
 */
import type { SettingsTab } from "../../src/settings/SettingsTab";
import { SETTINGS_PAGES } from "../../src/settings/SettingsTab";
import type { PluginSettingTab } from "../__mocks__/obsidian";

type MockTab = SettingsTab & Pick<PluginSettingTab, "_render" | "_openPage" | "_close">;

const mock = (tab: SettingsTab): MockTab => tab as MockTab;

/** Let the status reads and summaries started by a draw settle. */
export const settle = async (): Promise<void> => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** Open the root page (D1); returns the tab's container. */
export async function openRoot(tab: SettingsTab): Promise<HTMLElement> {
	mock(tab)._render();
	await settle();
	return tab.containerEl;
}

/**
 * Open the Library page (D3) and wait for its lists. The definitions are read (`update()`) but the
 * root page is not drawn first, so its rows start no reads of their own.
 */
export async function openLibraryPage(tab: SettingsTab): Promise<HTMLElement> {
	tab.update();
	const page = mock(tab)._openPage(SETTINGS_PAGES.library);
	await tab.libraryDrawn;
	await settle();
	return page.containerEl;
}

/** Open the Entity tags page (D8). */
export async function openEntityTagsPage(tab: SettingsTab): Promise<HTMLElement> {
	tab.update();
	const page = mock(tab)._openPage(SETTINGS_PAGES["entity-tags"]);
	await settle();
	return page.containerEl;
}

/** Close the settings modal: the open page is hidden, then the tab. */
export function closeSettings(tab: SettingsTab): void {
	mock(tab)._close();
}

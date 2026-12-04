/**
 * openLibrary — open Story Forge's settings for a sub-page: the Library, optionally with one
 * collection's configure panel ready (spec 008 T7.1d2: `+ Collection`'s "Manage in settings…"), or
 * Entity tags with one type's field ready (spec 011 E1d: S98's "Change tag").
 *
 * Obsidian has no public call to open a declarative settings page (#75), so the settings open on
 * Story Forge's root page with the page's entry highlighted (spec 013 D5); the panel or field is
 * ready once the user opens the page.
 *
 * Obsidian's `app.setting` is not in the public typings, so the one cast that reaches it lives here,
 * as it did in `main.ts`. `SettingsTab.reveal` is called last, once Obsidian shows the tab.
 */
import type { App } from "obsidian";
import type { RevealOptions, SettingsPageId, SettingsTab } from "settings/SettingsTab";

interface SettingsModal {
	setting?: { open?: () => void; openTabById?: (id: string) => void };
}

/** Open the settings modal on this plugin, then highlight `page`'s entry with `opts`. */
export function openPluginSettings(
	app: App,
	pluginId: string,
	tab: Pick<SettingsTab, "reveal"> | null,
	page: SettingsPageId,
	opts: RevealOptions = {},
): void {
	const { setting } = app as unknown as SettingsModal;
	setting?.open?.();
	setting?.openTabById?.(pluginId);
	tab?.reveal(page, opts);
}

export function openLibrarySettings(
	app: App,
	pluginId: string,
	tab: Pick<SettingsTab, "reveal"> | null,
	opts: { configure?: string } = {},
): void {
	openPluginSettings(app, pluginId, tab, "library", opts);
}

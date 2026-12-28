/**
 * Spec 015 T4.1 — the Included folders row and the folder-change commit (mockups F1-F3; SDD Runtime
 * View, Primary Flow). The field saves on every keystroke; a DOM `change` (Enter or leaving the
 * field) or closing the tab commits the change from the scope at focus as one undo step.
 *
 * @ref docs/XDD/specs/015-folder-scope/solution.md (Runtime View, Gotchas)
 * @ref docs/XDD/specs/015-folder-scope/mockups.html F1-F3
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { AbstractInputSuggest, App, TFolder } from "../__mocks__/obsidian";
import { SettingsTab, type LibraryDeps } from "../../src/settings/SettingsTab";
import { openRoot, closeSettings } from "../helpers/settingsPages";
import { ViewStore } from "../../src/store/ViewStore";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import { CollectionStore } from "../../src/library/collectionStore";
import { createLibraryPort } from "../../src/library/settingsPort";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
import type { FolderScope } from "../../src/scoping/folderScope";
import type { FolderScopeChangeResult } from "../../src/scoping/applyFolderScopeChange";

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

type Commit = NonNullable<LibraryDeps["commitFolderScope"]>;

const DONE: FolderScopeChangeResult = { rewritten: [], skipped: [], stepId: null };
const folder = (path: string): TFolder => Object.assign(new TFolder(), { path, name: path.split("/").pop() ?? path });

async function open(commit: Commit = vi.fn<Commit>(async () => DONE)) {
	const app = new App();
	app.vault.getAllFolders.mockReturnValue([folder("00 Meta"), folder("Novels"), folder("Novels/Ashfall"), folder("Shared")]);
	const data = { views: {} };
	const views = new ViewStore({ load: vi.fn(async () => data), save: vi.fn(async () => {}) });
	const plugin = {
		app,
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.12.7" },
		settings: { ...DEFAULT_SETTINGS, includedFolders: [], excludedFolders: ["00 Meta"] } as PluginSettings,
		saveSettings: vi.fn(async () => {}),
		entityTags: { current: () => DEFAULT_ENTITY_TAGS },
	};
	const collections = new CollectionStore(createLibraryPort(views, plugin), () => DEFAULT_ENTITY_TAGS);
	const none = { setPersistence: async () => {}, clear: async () => {} };
	const tab = new SettingsTab(app, plugin as never, views, {} as unknown as ConsentGate, {} as unknown as ViewImporter, () => {}, () => {}, none, {
		collections, notes: () => [], commitFolderScope: commit,
	});
	document.body.appendChild(tab.containerEl);
	await openRoot(tab);
	return { tab, plugin, collections, commit, root: tab.containerEl };
}

const row = (root: ParentNode, name: string): HTMLElement => {
	const el = root.querySelector<HTMLElement>(`[data-setting-name="${name}"]`);
	if (!el) throw new Error(`no row ${name}`);
	return el;
};
const field = (root: ParentNode, name: string): HTMLInputElement => row(root, name).querySelector("input")!;
const flush = async (): Promise<void> => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

const focus = (f: HTMLInputElement): void => { f.dispatchEvent(new FocusEvent("focus")); };
const type = (f: HTMLInputElement, value: string): void => { f.value = value; f.dispatchEvent(new Event("input")); };
const commitField = (f: HTMLInputElement): void => { f.dispatchEvent(new Event("change")); };
const pressEnter = (f: HTMLInputElement): void => { f.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); };

const scope = (included: string[], excluded: string[] = ["00 Meta"]): FolderScope => ({ included, excluded });

describe("Included folders row (F1-F3)", () => {
	it("shows the signed-off name, description and placeholder, with an empty field for the whole vault", async () => {
		const { root } = await open();
		const r = row(root, "Included folders");
		expect(r.querySelector(".setting-item-name")?.textContent).toBe("Included folders");
		expect(r.querySelector(".setting-item-description")?.textContent).toBe(
			"Comma-separated folders your story lives in. Leave empty for the whole vault. Subfolders count.",
		);
		expect(field(root, "Included folders").placeholder).toBe("Whole vault");
		expect(field(root, "Included folders").value).toBe("");
	});

	it("says on Excluded folders that excluded wins over included", async () => {
		const { root } = await open();
		expect(row(root, "Excluded folders").querySelector(".setting-item-description")?.textContent).toBe(
			"Comma-separated vault folders left out of every collection and scope view. Excluded wins over Included folders. " +
			"Default: 00 Meta. A collection can use its own list instead (Library › configure).",
		);
	});

	it("shows the saved list comma-separated", async () => {
		const { tab, plugin } = await open();
		plugin.settings.includedFolders = ["Novels/Ashfall", "Shared/World"];
		const root = await openRoot(tab);
		expect(field(root, "Included folders").value).toBe("Novels/Ashfall, Shared/World");
	});

	it("saves every keystroke through the collection store, normalised (F3: a stray slash is dropped)", async () => {
		const { root, plugin, collections } = await open();
		const setScope = vi.spyOn(collections, "setScope");
		const f = field(root, "Included folders");
		type(f, "Novels/Ash");
		type(f, "Novels/Ashfall/ , Shared/World,");
		await flush();
		expect(setScope.mock.calls).toEqual([[{ included: ["Novels/Ash"] }], [{ included: ["Novels/Ashfall", "Shared/World"] }]]);
		expect(plugin.settings.includedFolders).toEqual(["Novels/Ashfall", "Shared/World"]);
	});

	it("completes the comma segment being typed with vault folders (list mode)", async () => {
		const { root, plugin } = await open();
		const f = field(root, "Included folders");
		const s = AbstractInputSuggest._byInput.get(f)!;
		f.value = "Shared, Novels/Ash";
		expect(await s._suggest()).toEqual(["Novels/Ashfall"]);
		s.selectSuggestion("Novels/Ashfall", new MouseEvent("click"));
		await flush();
		expect(f.value).toBe("Shared, Novels/Ashfall");
		expect(plugin.settings.includedFolders).toEqual(["Shared", "Novels/Ashfall"]);
	});

	it("is found by searching the Library entry for it", async () => {
		const { tab } = await open();
		const library = tab.getSettingDefinitions()
			.flatMap((d) => ("items" in d ? d.items : [d]))
			.find((d) => d !== undefined && "type" in d && d.type === "page" && d.name === "Library");
		expect(library && "aliases" in library ? library.aliases : []).toContain("Included folders");
	});
});

describe("folder change commit (SDD Primary Flow steps 1-3)", () => {
	it("typing alone commits nothing; the DOM change commits once from the scope at focus", async () => {
		const { root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		type(f, "Novels/Ashfall");
		await flush();
		expect(commit).not.toHaveBeenCalled();
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		expect(commit).toHaveBeenCalledWith(scope([]), scope(["Novels/Ashfall"]));
	});

	it("an unchanged value commits nothing", async () => {
		const { root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		type(f, "");
		commitField(f);
		await flush();
		expect(commit).not.toHaveBeenCalled();
	});

	it("takes the 'from' scope on focus, not when the row was drawn", async () => {
		const { root, plugin, commit } = await open();
		plugin.settings.includedFolders = ["Shared"];
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Shared, Novels");
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledWith(scope(["Shared"]), scope(["Shared", "Novels"]));
	});

	it("a later focus takes the scope again, so a change made elsewhere (an Undo) is the next 'from'", async () => {
		const { tab, plugin, commit } = await open();
		const f = field(tab.containerEl, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		plugin.settings.includedFolders = [];
		const g = field(await openRoot(tab), "Included folders");
		focus(g);
		type(g, "Shared");
		commitField(g);
		await flush();
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Shared"]));
	});

	it("Excluded folders commits the same way", async () => {
		const { root, commit } = await open();
		const f = field(root, "Excluded folders");
		focus(f);
		type(f, "00 Meta, Novels/Ashfall/Drafts");
		await flush();
		expect(commit).not.toHaveBeenCalled();
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		expect(commit).toHaveBeenCalledWith(scope([]), scope([], ["00 Meta", "Novels/Ashfall/Drafts"]));
	});

	it("closing the tab with an uncommitted edit commits it once", async () => {
		const { tab, root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		expect(commit).toHaveBeenCalledWith(scope([]), scope(["Novels"]));
	});

	it("closing the tab after the change was committed does not commit it again", async () => {
		const { tab, root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("runs one commit at a time: the next waits for the one in flight", async () => {
		let release: (r: FolderScopeChangeResult) => void = () => {};
		const commit = vi.fn<Commit>()
			.mockImplementationOnce(() => new Promise((r) => { release = r; }))
			.mockResolvedValue(DONE);
		const { root } = await open(commit);
		const inc = field(root, "Included folders");
		focus(inc);
		type(inc, "Novels");
		commitField(inc);
		await flush();
		const exc = field(root, "Excluded folders");
		focus(exc);
		type(exc, "00 Meta, Shared");
		commitField(exc);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		release(DONE);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope(["Novels"]), scope(["Novels"], ["00 Meta", "Shared"]));
	});
});

describe("folder change commit — retry after a failure (N4, N7, N8)", () => {
	const failed: FolderScopeChangeResult = { rewritten: [], skipped: [{ path: "Bases/a.base", reason: "write failed: EACCES" }], stepId: null };
	const edited: FolderScopeChangeResult = { rewritten: [], skipped: [{ path: "Bases/a.base", reason: "edited" }], stepId: null };

	it("after a file could not be written, committing again retries from the scope the files were resolved for", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Novels"]));
	});

	it("after the change threw, committing again retries, and the tab does not throw", async () => {
		const commit = vi.fn<Commit>().mockRejectedValueOnce(new Error("disk full")).mockResolvedValue(DONE);
		vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		type(f, "Novels, Shared");
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Novels", "Shared"]));
	});

	it("after a success the baseline moves on: committing the same value again does nothing", async () => {
		const { root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("a Base kept because it was edited is not a failure: the baseline moves on", async () => {
		const commit = vi.fn<Commit>().mockResolvedValue(edited);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("a curated Base reported missing (moved or deleted, N9) is not a failure: nothing is retried", async () => {
		const missing: FolderScopeChangeResult = { rewritten: [], skipped: [{ path: "Bases/a.base", reason: "missing" }], stepId: null };
		const commit = vi.fn<Commit>().mockResolvedValue(missing);
		const { tab, root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		pressEnter(f);
		await flush();
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("editing back to the baseline after a failure clears it: the next focus takes the scope again", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { tab, plugin, root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		type(f, "");
		commitField(f);
		await flush();
		plugin.settings.includedFolders = ["Shared"];
		const g = field(await openRoot(tab), "Included folders");
		focus(g);
		type(g, "Shared, Novels");
		commitField(g);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope(["Shared"]), scope(["Shared", "Novels"]));
	});

	it("editing back to the baseline after a failure, then closing the settings, commits nothing more", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { tab, root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		type(f, "");
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("a focus while a failing commit runs does not move the baseline past it", async () => {
		let release: (r: FolderScopeChangeResult) => void = () => {};
		const commit = vi.fn<Commit>()
			.mockImplementationOnce(() => new Promise((r) => { release = r; }))
			.mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		release(failed);
		await flush();
		type(f, "Novels, Shared");
		commitField(f);
		await flush();
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Novels", "Shared"]));
	});
});

describe("folder change commit — Enter and closing the settings retry (owner decision 2026-12-09)", () => {
	const failed: FolderScopeChangeResult = { rewritten: [], skipped: [{ path: "Bases/a.base", reason: "write failed: EACCES" }], stepId: null };

	it("Enter on an unchanged field after a failed commit retries from the kept baseline (no DOM change fires)", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		pressEnter(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Novels"]));
	});

	it("Enter on Excluded folders retries the same way", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Excluded folders");
		focus(f);
		type(f, "00 Meta, Shared");
		commitField(f);
		await flush();
		focus(f);
		pressEnter(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope([], ["00 Meta", "Shared"]));
	});

	it("Enter after a changed value commits exactly once, even when the DOM change also fires", async () => {
		const commit = vi.fn<Commit>().mockResolvedValue(failed);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		pressEnter(f);
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		expect(commit).toHaveBeenCalledWith(scope([]), scope(["Novels"]));
	});

	it("a change after Enter and a new edit still commits (leaving the field)", async () => {
		const commit = vi.fn<Commit>().mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		pressEnter(f);
		await flush();
		type(f, "Novels");
		commitField(f);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
		expect(commit).toHaveBeenCalledWith(scope([]), scope(["Novels"]));
	});

	it("Enter with nothing changed and no failure pending does nothing", async () => {
		const { root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		pressEnter(f);
		await flush();
		expect(commit).not.toHaveBeenCalled();
	});

	it("closing the settings after a failed commit, with no new edit, retries once", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { tab, root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(2);
		expect(commit).toHaveBeenLastCalledWith(scope([]), scope(["Novels"]));
	});

	it("Enter that picks a folder in the popover commits the picked folder once, never the typed prefix", async () => {
		const commit = vi.fn<Commit>().mockResolvedValue(failed);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Nov");
		await flush();
		pressEnter(f);
		await Promise.resolve();
		AbstractInputSuggest._byInput.get(f)!.selectSuggestion("Novels/Ashfall", new KeyboardEvent("keydown", { key: "Enter" }));
		await flush();
		expect(commit.mock.calls).toEqual([[scope([]), scope(["Novels/Ashfall"])]]);
	});

	it("an Enter the popover already handled (default prevented) commits nothing", async () => {
		const commit = vi.fn<Commit>().mockResolvedValueOnce(failed).mockResolvedValue(DONE);
		const { root } = await open(commit);
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		focus(f);
		const evt = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
		evt.preventDefault();
		f.dispatchEvent(evt);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("closing the settings after a successful commit does nothing", async () => {
		const { tab, root, commit } = await open();
		const f = field(root, "Included folders");
		focus(f);
		type(f, "Novels");
		commitField(f);
		await flush();
		closeSettings(tab);
		await flush();
		expect(commit).toHaveBeenCalledTimes(1);
	});
});

describe("folder fields follow a change made elsewhere (an Undo while the settings are open)", () => {
	it("an Undo that restores the folders redraws both fields with the saved lists", async () => {
		const { root, collections } = await open();
		const inc = field(root, "Included folders");
		const exc = field(root, "Excluded folders");
		type(inc, "Novels");
		type(exc, "00 Meta, Archive");
		await flush();
		await collections.setScope({ included: [], excluded: ["00 Meta"] });
		await flush();
		expect(inc.value).toBe("");
		expect(exc.value).toBe("00 Meta");
	});

	it("leaves the field alone while the writer is typing in it", async () => {
		const { root, collections } = await open();
		const f = field(root, "Excluded folders");
		f.focus();
		f.value = "00 Meta, Arch";
		await collections.setScope({ excluded: ["00 Meta"] });
		await flush();
		expect(f.value).toBe("00 Meta, Arch");
	});

	it("keeps the writer's spelling when it means the saved list", async () => {
		const { root, collections } = await open();
		const f = field(root, "Excluded folders");
		f.value = "/00 Meta/,";
		await collections.setScope({ included: [] });
		await flush();
		expect(f.value).toBe("/00 Meta/,");
	});

	it("stops following once the settings are closed", async () => {
		const { tab, root, collections } = await open();
		const f = field(root, "Included folders");
		closeSettings(tab);
		f.value = "Novels";
		await collections.setScope({ included: [] });
		await flush();
		expect(f.value).toBe("Novels");
	});
});

/**
 * workbenchChips.integration.test.ts — spec 017 T4.3: the Workbench's chip rows suggest
 * the same notes the Anvil does, over the reference vault and its real FileClasses.
 *
 * A real `SidebarView` in edit mode on reference-vault notes (`test/StoryForge/`), with a
 * real `FileClassCache` over `00 Meta/FileClasses`: the relation targets reach the rows
 * through the shipped chain (`fc-scene` → `pov: character`), not a hand-made field list.
 * The folder scope is a live getter, as the plugin threads it.
 *
 * Save goes through the real writer to `processFrontMatter`; the mock fires
 * `metadataCache.changed` after the write, as Obsidian does, and an Anvil open on the
 * same note redraws from it. The Codex grid is Bases-driven and re-queries on its own
 * (not simulated headlessly — see write-back-fan-out.test.ts), so the Anvil stands in.
 *
 * @ref docs/XDD/specs/017-relation-editing/plan/phase-4.md — T4.3
 * Also the Workbench-level draft rules of T4.2: edit mode off discards the draft, a
 * single link caps at one chip, Save keeps stored links verbatim, and a view-mode link
 * click never writes.
 *
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F2 AC-1..AC-5, AC-9
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F1 AC-3, AC-7, AC-11; F4 AC-3
 * T5.3: an `fc-scene` predating ADR-8 (`plotlines: Multi`) still yields link chips with
 * plotline suggestions, on both surfaces.
 * @ref docs/XDD/specs/017-relation-editing/plan/phase-5.md — T5.3
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K2, K9
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, WorkspaceLeaf, type App, type TFile } from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import type { ConsentGate } from "consent/ConsentGate";
import { CHIP_ADD_ATTR, CHIP_INPUT_ATTR, CHIP_REMOVE_ATTR } from "editor/chipEditor";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import type { EngineRegistry } from "engines/QueryEngine";
import { createFileClassCache } from "fileclass/fileClassVault";
import type { LinkSuggestion } from "links/linkSuggest";
import { SIDEBAR_VIEW_TYPE } from "pluginConstants";
import type { FolderScope } from "scoping/folderScope";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";
import { DEFAULT_FILE_CLASSES_FOLDER } from "types/index";
import { SidebarView } from "views/SidebarView";
import { indexNotes, loadReferenceVault, type ReferenceVault } from "../helpers/referenceVault";

const SCENE = "10 Manuscript/Wardens of Moonharbor/Scene 5 - A Message in Salt.md";
const LORE = "30 Canon/34 Lore/The Moonfire.md";
const CHARACTERS = "30 Canon/31 Characters";
const MARA = `${CHARACTERS}/Mara Stoneway.md`;
const JONAS = `${CHARACTERS}/Jonas Kell.md`;
const TOBIAS = `${CHARACTERS}/Tobias Ferro.md`;

type Suggest = AbstractInputSuggest<LinkSuggestion> & { renderSuggestion(v: LinkSuggestion, el: HTMLElement): void };

let vault: ReferenceVault;
let app: App;
let folderScope: FolderScope;
const sidebars: SidebarView[] = [];
const anvils: AnvilView[] = [];

function fileAt(path: string): TFile {
	const file = vault.notes.find((n) => n.file.path === path)?.file;
	if (!file) throw new Error(`no reference-vault note at ${path}`);
	return file;
}

/** The reference vault as an App whose cache follows the writer's frontmatter store. */
function seed(): void {
	vault = loadReferenceVault();
	app = vault.app;
	for (const note of vault.notes) app.fileManager._setFrontmatter(note.file.path, note.frontmatter);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(vault.notes.map((n) => n.file));
	// What the cache reports is what the store holds, so a write is read back as Obsidian would.
	const current = (): ReturnType<typeof indexNotes> =>
		indexNotes(vault.notes.map((n) => ({ ...n, frontmatter: app.fileManager._getFrontmatter(n.file.path) })));
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((file: TFile) => current().cacheOf(file.path));
	app.workspace.getActiveFile = vi.fn(() => null);
	app.workspace.openLinkText = vi.fn(async () => {});
	folderScope = DEFAULT_FOLDER_SCOPE;
}

async function openSidebar(): Promise<SidebarView> {
	const leaf = new WorkspaceLeaf();
	leaf.app = app;
	leaf.view.getViewType = vi.fn(() => SIDEBAR_VIEW_TYPE);
	const registry = { get: vi.fn(() => undefined) } as unknown as EngineRegistry;
	const gate = { evaluate: vi.fn() } as unknown as ConsentGate;
	const fileClasses = createFileClassCache(app as never, () => DEFAULT_FILE_CLASSES_FOLDER, () => {});
	const view = new SidebarView(
		leaf, registry, gate, new NativeScopingEngine(app as never),
		undefined, undefined, () => folderScope, fileClasses,
	);
	sidebars.push(view);
	// In Obsidian the panel is on screen; the chip row drops callbacks from a detached box.
	document.body.appendChild(view.contentEl);
	await view.onOpen();
	(view as unknown as { _editMode: boolean })._editMode = true;
	return view;
}

/** Make `path` the active note and let the Workbench follow it. */
async function follow(path: string): Promise<void> {
	const leaf = new WorkspaceLeaf();
	leaf.view.getViewType = vi.fn(() => "markdown");
	leaf.view.file = fileAt(path);
	app.workspace._trigger("active-leaf-change", leaf);
	await vi.advanceTimersByTimeAsync(500);
}

async function workbenchOn(path: string): Promise<SidebarView> {
	const view = await openSidebar();
	await follow(path);
	return view;
}

function row(view: SidebarView, name: string): HTMLElement {
	const label = view.contentEl.querySelector(`[data-sf-inspector-field-label="${name}"]`);
	const fieldRow = label?.closest<HTMLElement>(".sf-inspector-field");
	if (!fieldRow) throw new Error(`no Workbench row for ${name}`);
	return fieldRow;
}

/** Select + link on the row and type `text`: the entry box's popover. */
function openEntry(view: SidebarView, name: string, text: string): Suggest {
	row(view, name).querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	const input = row(view, name).querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);
	if (!input) throw new Error(`no entry box for ${name}`);
	input.value = text;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest | undefined;
	if (!suggest) throw new Error(`no suggestion popover on ${name}'s entry box`);
	return suggest;
}

async function suggested(suggest: Suggest): Promise<string[]> {
	return ((await suggest._suggest()) as TFile[]).map((f) => f.path).sort();
}

/** The kind label each suggestion row shows (P1), by note name. */
async function kindLabels(suggest: Suggest): Promise<Record<string, string>> {
	const out: Record<string, string> = {};
	for (const value of await suggest._suggest()) {
		const el = document.createElement("div");
		suggest.renderSuggestion(value, el);
		const file = value as TFile;
		out[file.basename] = el.querySelector(".sf-link-suggest-kind")?.textContent ?? "";
	}
	return out;
}

/** The scene's pov holds Mara, and a single link offers no + link until its chip goes (draft only). */
function clearPov(view: SidebarView): void {
	row(view, "pov").querySelector<HTMLElement>(`[${CHIP_REMOVE_ATTR}="0"]`)
		?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function characterPaths(): string[] {
	return vault.notes.filter((n) => n.file.path.startsWith(`${CHARACTERS}/`)).map((n) => n.file.path).sort();
}

beforeEach(() => {
	vi.useFakeTimers();
	seed();
});

afterEach(async () => {
	while (sidebars.length > 0) await sidebars.pop()?.onClose();
	while (anvils.length > 0) await anvils.pop()?.onClose();
	document.body.innerHTML = "";
	AbstractInputSuggest._byInput.clear();
	vi.useRealTimers();
});

describe("the Workbench's chip rows suggest by kind (T4.3, F2)", () => {
	it("pov on a reference scene suggests characters only — through the shipped fc-scene chain", async () => {
		const view = await workbenchOn(SCENE);
		clearPov(view);
		const listed = await suggested(openEntry(view, "pov", ""));
		// Every character, never a location, a scene or the scene itself.
		expect(listed).toEqual(characterPaths());
	});

	it("characters leaves out the characters the scene already links", async () => {
		const view = await workbenchOn(SCENE);
		const listed = await suggested(openEntry(view, "characters", ""));
		expect(listed).toEqual(characterPaths().filter((p) => p !== MARA && p !== JONAS));
	});

	it("related on lore offers its kinds, each row labelled with its kind, but not the lore note itself", async () => {
		const view = await workbenchOn(LORE);
		// Both objects are held already: drop Shadow Lantern from the draft so an object can show.
		row(view, "related").querySelector<HTMLElement>(`[${CHIP_REMOVE_ATTR}="2"]`)
			?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		const labels = await kindLabels(openEntry(view, "related", ""));

		// The vault's only lore note is the one being edited (#104), so lore draws no row here.
		expect(new Set(Object.values(labels))).toEqual(new Set(["character", "location", "object"]));
		expect(labels["The Moonfire"]).toBeUndefined();
		expect(labels["Shadow Lantern"]).toBe("object");
		expect(labels["Tobias Ferro"]).toBe("character");
		expect(labels["Moonharbor Lighthouse"]).toBeUndefined();
	});

	it("a folder scope change applies to the next query, without a redraw", async () => {
		const view = await workbenchOn(SCENE);
		clearPov(view);
		const suggest = openEntry(view, "pov", "");
		expect(await suggested(suggest)).toContain(TOBIAS);

		folderScope = { ...DEFAULT_FOLDER_SCOPE, excluded: [...DEFAULT_FOLDER_SCOPE.excluded, CHARACTERS] };
		expect(await suggested(suggest)).toEqual([]);
	});
});

describe("the Workbench's Save fans out (T4.3)", () => {
	it("Save writes the picked link once, and an Anvil open on the scene shows it", async () => {
		const anvil = new AnvilView(Object.assign(new WorkspaceLeaf(), { app }), {
			drill: () => {},
			editor: { getDock: () => "bottom", fileClasses: createFileClassCache(app as never, () => DEFAULT_FILE_CLASSES_FOLDER, () => {}) },
		});
		anvils.push(anvil);
		document.body.appendChild(anvil.contentEl);
		await anvil.onOpen();
		anvil.inspect(fileAt(SCENE) as never);

		const view = await workbenchOn(SCENE);
		openEntry(view, "characters", "tob").selectSuggestion(fileAt(TOBIAS) as never, new MouseEvent("click"));
		expect(vi.mocked(app.fileManager.processFrontMatter)).not.toHaveBeenCalled();

		row(view, "characters").querySelector<HTMLElement>("[data-sf-inspector-commit='characters']")?.click();
		await vi.runAllTimersAsync();

		expect(vi.mocked(app.fileManager.processFrontMatter)).toHaveBeenCalledTimes(1);
		expect(app.fileManager._getFrontmatter(SCENE)["characters"]).toEqual(["[[Mara Stoneway]]", "[[Jonas Kell]]", "[[Tobias Ferro]]"]);
		const anvilChips = Array.from(anvil.contentEl.querySelectorAll('[data-sf-ed-field="characters"] .sf-ed-chip-label'))
			.map((el) => el.textContent);
		expect(anvilChips).toEqual(["Mara Stoneway", "Jonas Kell", "Tobias Ferro"]);
	});
});

/** The `+ link` control on a field's chip row, or null when the row offers none. */
function addControl(view: SidebarView, name: string): HTMLElement | null {
	return row(view, name).querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`);
}

function chipLabels(view: SidebarView, name: string): string[] {
	return Array.from(row(view, name).querySelectorAll(".sf-ed-chip-label"), (el) => el.textContent ?? "");
}

describe("the Workbench's chip draft and the edit-mode toggle (T4.2, F1 AC-7)", () => {
	it("turning edit mode off discards the chip draft: nothing is written, and edit mode reopens on the file's value", async () => {
		const view = await workbenchOn(SCENE);
		openEntry(view, "characters", "tob").selectSuggestion(fileAt(TOBIAS) as never, new MouseEvent("click"));
		expect(chipLabels(view, "characters")).toEqual(["Mara Stoneway", "Jonas Kell", "Tobias Ferro"]);

		view.toggleEditMode();
		await vi.runAllTimersAsync();
		expect(vi.mocked(app.fileManager.processFrontMatter)).not.toHaveBeenCalled();
		expect(view.contentEl.querySelector('[data-sf-inspector-field-label="characters"]')).toBeNull();

		view.toggleEditMode();
		await vi.runAllTimersAsync();
		expect(chipLabels(view, "characters")).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(view.contentEl.querySelector("[data-sf-inspector-commit='characters']")).toBeNull();
		expect(vi.mocked(app.fileManager.processFrontMatter)).not.toHaveBeenCalled();
	});
});

describe("a single-link field in the Workbench (T4.2, F1 AC-3)", () => {
	it("pov (max 1) offers no + link while it holds a link, and offers it again once the chip goes", async () => {
		const view = await workbenchOn(SCENE);
		expect(chipLabels(view, "pov")).toEqual(["Mara Stoneway"]);
		expect(addControl(view, "pov")).toBeNull();

		clearPov(view);
		expect(chipLabels(view, "pov")).toEqual([]);
		expect(addControl(view, "pov")).not.toBeNull();
		// The list field next to it is not capped.
		expect(addControl(view, "characters")).not.toBeNull();
	});
});

describe("the Workbench's Save keeps stored links verbatim (T4.2, F4 AC-3)", () => {
	it("removing Elke from allies writes the remaining aliased link byte-identical", async () => {
		app.fileManager._setFrontmatter(MARA, {
			...app.fileManager._getFrontmatter(MARA),
			allies: ["[[Tobias Ferro|Toby]]", "[[Elke Stoneway]]"],
		});
		const view = await workbenchOn(MARA);
		expect(chipLabels(view, "allies")).toEqual(["Toby", "Elke Stoneway"]);

		row(view, "allies").querySelector<HTMLElement>(`[${CHIP_REMOVE_ATTR}="1"]`)
			?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		row(view, "allies").querySelector<HTMLElement>("[data-sf-inspector-commit='allies']")?.click();
		await vi.runAllTimersAsync();

		expect(vi.mocked(app.fileManager.processFrontMatter)).toHaveBeenCalledTimes(1);
		expect(app.fileManager._getFrontmatter(MARA)["allies"]).toEqual(["[[Tobias Ferro|Toby]]"]);
	});
});

describe("a relation link in Workbench view mode (F1 AC-11)", () => {
	/** The view-mode link that names `name` (a fact value or a relation row). */
	function viewLink(view: SidebarView, name: string): HTMLElement {
		const found = Array.from(view.contentEl.querySelectorAll<HTMLElement>("[data-sf-link]"))
			.find((el) => el.textContent === name);
		if (!found) throw new Error(`no view-mode link reading ${name}`);
		return found;
	}

	async function viewModeOn(path: string): Promise<SidebarView> {
		const view = await openSidebar();
		(view as unknown as { _editMode: boolean })._editMode = false;
		await follow(path);
		return view;
	}

	it("a bare click inspects the linked note in place and writes nothing", async () => {
		const view = await viewModeOn(SCENE);
		expect(view.contentEl.querySelector("[data-sf-inspector-field-label]")).toBeNull();

		viewLink(view, "Mara Stoneway").dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await vi.runAllTimersAsync();

		expect((view as unknown as { subject: { file: TFile | null } }).subject.file?.path).toBe(MARA);
		expect(vi.mocked(app.fileManager.processFrontMatter)).not.toHaveBeenCalled();
	});

	it("a Cmd/Ctrl-click opens the linked note and writes nothing", async () => {
		const view = await viewModeOn(SCENE);

		viewLink(view, "Mara Stoneway").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true, metaKey: true }));
		await vi.runAllTimersAsync();

		expect(app.workspace.openLinkText).toHaveBeenCalledWith(MARA, SCENE, false);
		expect(vi.mocked(app.fileManager.processFrontMatter)).not.toHaveBeenCalled();
	});
});

/** The plotline notes, by their tag (independent of the scoping service), minus Scene 5's. */
function unheldPlotlines(): string[] {
	return vault.notes
		.filter((n) => !n.file.path.startsWith("00 Meta/"))
		.filter((n) => (n.frontmatter["tags"] as unknown[] | undefined)?.includes("planning/plotline"))
		.map((n) => n.file.path)
		.filter((p) => !p.endsWith("/The Warden's Oath.md"))
		.sort();
}

describe("plotlines through the shipped fc-scene (F5 AC-1..AC-3)", () => {
	it("shows the stored plotlines as link chips, suggests plotlines, and Save writes a picked one as [[link]]", async () => {
		const view = await workbenchOn(SCENE);
		const stored = app.fileManager._getFrontmatter(SCENE)["plotlines"];
		expect(row(view, "plotlines").querySelector('.sf-ed-chip-label[data-sf-link="The Warden\'s Oath"]')).not.toBeNull();

		const suggest = openEntry(view, "plotlines", "");
		const listed = await suggested(suggest);
		expect(listed).toEqual(unheldPlotlines());
		const picked = fileAt(listed[0]!);
		suggest.selectSuggestion(picked as never, new MouseEvent("click"));
		row(view, "plotlines").querySelector<HTMLElement>("[data-sf-inspector-commit='plotlines']")?.click();
		await vi.runAllTimersAsync();

		expect(app.fileManager._getFrontmatter(SCENE)["plotlines"]).toEqual([...(stored as string[]), `[[${picked.basename}]]`]);
	});
});

describe("a stale fc-scene that still declares plotlines as Multi (T5.3, ADR-8)", () => {
	const FC_SCENE = "00 Meta/FileClasses/fc-scene.md";

	/** fc-scene as written before ADR-8: `plotlines` a free `Multi`, everything else as shipped. */
	function makeFcSceneStale(): void {
		const fm = app.fileManager._getFrontmatter(FC_SCENE);
		const fields = (fm["fields"] as Array<Record<string, unknown>>).map((f) =>
			f["name"] === "plotlines" ? { ...f, type: "Multi", options: {} } : f);
		app.fileManager._setFrontmatter(FC_SCENE, { ...fm, fields });
	}

	it("the Workbench still draws plotlines as link chips suggesting plotlines", async () => {
		makeFcSceneStale();
		const view = await workbenchOn(SCENE);
		expect(chipLabels(view, "plotlines")).toEqual(["The Warden's Oath", "The Broken Lens"]);

		const listed = await suggested(openEntry(view, "plotlines", ""));
		expect(listed).toEqual(unheldPlotlines());
		expect(listed.length).toBeGreaterThan(0);
	});

	it("the Anvil still draws plotlines as link chips suggesting plotlines", async () => {
		makeFcSceneStale();
		const anvil = new AnvilView(Object.assign(new WorkspaceLeaf(), { app }), {
			drill: () => {},
			editor: { getDock: () => "bottom", fileClasses: createFileClassCache(app as never, () => DEFAULT_FILE_CLASSES_FOLDER, () => {}) },
		});
		anvils.push(anvil);
		document.body.appendChild(anvil.contentEl);
		await anvil.onOpen();
		anvil.inspect(fileAt(SCENE) as never);

		const cell = anvil.contentEl.querySelector<HTMLElement>('[data-sf-ed-field="plotlines"]');
		if (!cell) throw new Error("no plotlines cell");
		cell.querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		const input = cell.querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);
		if (!input) throw new Error("no plotlines entry box");
		expect(input.getAttribute(CHIP_INPUT_ATTR)).toBe("link");
		input.dispatchEvent(new Event("input", { bubbles: true }));
		const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest | undefined;
		if (!suggest) throw new Error("no suggestion popover on plotlines");
		expect(await suggested(suggest)).toEqual(unheldPlotlines());
	});
});

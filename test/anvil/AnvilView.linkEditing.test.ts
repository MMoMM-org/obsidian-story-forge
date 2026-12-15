/**
 * AnvilView.linkEditing.test.ts — spec 017 T3.2: the Anvil's relation fields suggest
 * notes of the field's kinds and keep writing immediately, one undo step per change.
 *
 * A real `AnvilView` over the real writer and a real undo journal (`journalHarness`):
 * the model is built with `GENERATED_RELATION_TARGETS`, so `pov` on an `fc-scene` note
 * accepts characters only; the view builds its `LinkCandidateSource` and hands the link
 * seams to the controls with the note's path as `sourcePath`.
 *
 * @ref docs/XDD/specs/017-relation-editing/plan/phase-3.md — T3.2
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F2 AC-8
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K7, P4
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, WorkspaceLeaf, createMockCachedMetadata, type TFile } from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import { CHIP_ADD_ATTR, CHIP_INPUT_ATTR, CHIP_REMOVE_ATTR, UNRESOLVED_CHIP_CLASS } from "editor/chipEditor";
import { createFileClassCache } from "fileclass/fileClassVault";
import type { LinkSuggestion } from "links/linkSuggest";
import { DEFAULT_FILE_CLASSES_FOLDER } from "types/index";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

const SCENE = "10 Manuscript/Scene 5.md";
const MARA = "20 Canon/Characters/Mara Stoneway.md";
const TOBIAS = "20 Canon/Characters/Tobias Ferro.md";
const MARKET = "20 Canon/Locations/Moonharbor Market.md";
const FC_SCENE = `${DEFAULT_FILE_CLASSES_FOLDER}/fc-scene.md`;

const FC_SCENE_DEF = {
	fieldsOrder: ["f-pov", "f-characters", "f-moods"],
	fields: [
		{ id: "f-pov", name: "pov", type: "File" },
		{ id: "f-characters", name: "characters", type: "MultiFile" },
		{ id: "f-moods", name: "moods", type: "Multi" },
	],
};

let h: Harness;
const views: AnvilView[] = [];

function fileAt(path: string): TFile {
	const file = h.app.vault.getFileByPath(path);
	if (!file) throw new Error(`no file at ${path}`);
	return file;
}

function seed(): void {
	h = setup({
		[SCENE]: { tags: ["manuscript/scene"], fileClass: "fc-scene", characters: ["[[Tobias Ferro]]", "[[Ghost of Nobody]]"] },
		[MARA]: { tags: ["canon/character"] },
		[TOBIAS]: { tags: ["canon/character"] },
		[MARKET]: { tags: ["canon/location"] },
		[FC_SCENE]: {},
	});
	const files = [SCENE, MARA, TOBIAS, MARKET, FC_SCENE].map(fileAt);
	vi.mocked(h.app.metadataCache.getFileCache).mockImplementation((file) =>
		createMockCachedMetadata({ frontmatter: file.path === FC_SCENE ? FC_SCENE_DEF : h.app.fileManager._getFrontmatter(file.path) }),
	);
	vi.mocked(h.app.vault.getMarkdownFiles).mockReturnValue(files);
	vi.mocked(h.app.metadataCache.getFirstLinkpathDest).mockImplementation(
		(link) => files.find((f) => f.basename === link) ?? null,
	);
	h.app.workspace.getActiveFile = vi.fn(() => null);
	h.app.workspace.openLinkText = vi.fn(async () => {});
}

async function openPane(): Promise<AnvilView> {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: unknown }).app = h.app;
	const view: AnvilView = new AnvilView(leaf, {
		drill: (f) => { view.inspect(f); },
		undo: h.journal,
		editor: {
			getDock: () => "bottom",
			fileClasses: createFileClassCache(h.app as never, () => DEFAULT_FILE_CLASSES_FOLDER, () => {}),
		},
	});
	views.push(view);
	// In Obsidian the pane is on screen; the chip row drops callbacks from a detached box.
	document.body.appendChild(view.contentEl);
	await view.onOpen();
	view.inspect(fileAt(SCENE) as never);
	return view;
}

function cell(view: AnvilView, name: string): HTMLElement {
	const el = view.contentEl.querySelector<HTMLElement>(`[data-sf-ed-field="${name}"]`);
	if (!el) throw new Error(`no cell for ${name}`);
	return el;
}

type Suggest = AbstractInputSuggest<LinkSuggestion> & { renderSuggestion(v: LinkSuggestion, el: HTMLElement): void };

/** Click the field's add affordance and type `text`: the entry box and its popover. */
function openEntry(view: AnvilView, name: string, text: string): { input: HTMLInputElement; suggest: Suggest } {
	cell(view, name).querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	const input = cell(view, name).querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);
	if (!input) throw new Error(`no entry box for ${name}`);
	input.value = text;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest | undefined;
	if (!suggest) throw new Error(`no suggestion popover on ${name}'s entry box`);
	return { input, suggest };
}

function chipLabels(view: AnvilView, name: string): string[] {
	return Array.from(cell(view, name).querySelectorAll(".sf-ed-chip-label")).map((l) => l.textContent ?? "");
}

/** How many steps the undo stack holds, as last saved. */
function undoSteps(): number {
	return h.lastSave().undo.length;
}

beforeEach(() => {
	vi.useFakeTimers();
	seed();
});

afterEach(async () => {
	while (views.length > 0) await views.pop()?.onClose();
	document.body.innerHTML = "";
	AbstractInputSuggest._byInput.clear();
	vi.useRealTimers();
	teardownAndCheckUntouched();
});

describe("the Anvil's relation fields — suggestions (T3.2)", () => {
	it("a pov entry box suggests characters only, never the location", async () => {
		const view = await openPane();
		const { suggest } = openEntry(view, "pov", "");
		const listed = (await suggest._suggest()) as TFile[];
		expect(listed.map((f) => f.path).sort()).toEqual([MARA, TOBIAS]);
	});

	it("a list field's box leaves out the links it already holds", async () => {
		const view = await openPane();
		const { suggest } = openEntry(view, "characters", "");
		const listed = (await suggest._suggest()) as TFile[];
		expect(listed.map((f) => f.path)).toEqual([MARA]);
	});
});

describe("the Anvil's free lists — no link suggestions", () => {
	it("a Multi field's entry box gets no note popover and adds the typed text on Enter", async () => {
		const view = await openPane();
		cell(view, "moods").querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		const input = cell(view, "moods").querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);
		if (!input) throw new Error("no entry box for moods");
		expect(AbstractInputSuggest._byInput.has(input)).toBe(false);

		input.value = "The Warden";
		input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await vi.runAllTimersAsync();
		expect(h.fm(SCENE)["moods"]).toEqual(["The Warden"]);
	});
});

describe("the Anvil's relation fields — immediate writes, one step each (T3.2)", () => {
	it("picking Mara writes pov: \"[[Mara Stoneway]]\" with one write and one undo step", async () => {
		const view = await openPane();
		const { suggest } = openEntry(view, "pov", "ma");
		suggest.selectSuggestion(fileAt(MARA) as never, new MouseEvent("click"));
		await vi.runAllTimersAsync();

		expect(vi.mocked(h.app.fileManager.processFrontMatter)).toHaveBeenCalledTimes(1);
		expect(h.fm(SCENE)["pov"]).toBe("[[Mara Stoneway]]");
		expect(undoSteps()).toBe(1);
	});

	it("× on a list chip writes once, one step, and keeps the other link verbatim", async () => {
		const view = await openPane();
		cell(view, "characters").querySelector<HTMLElement>(`[${CHIP_REMOVE_ATTR}="0"]`)
			?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await vi.runAllTimersAsync();

		expect(vi.mocked(h.app.fileManager.processFrontMatter)).toHaveBeenCalledTimes(1);
		expect(h.fm(SCENE)["characters"]).toEqual(["[[Ghost of Nobody]]"]);
		expect(undoSteps()).toBe(1);
	});

	it("a failed write restores the previous chips, still with the link seams", async () => {
		const view = await openPane();
		vi.mocked(h.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("disk is full"));
		cell(view, "characters").querySelector<HTMLElement>(`[${CHIP_REMOVE_ATTR}="0"]`)
			?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await vi.runAllTimersAsync();

		expect(chipLabels(view, "characters")).toEqual(["Tobias Ferro", "Ghost of Nobody"]);
		expect(h.fm(SCENE)["characters"]).toEqual(["[[Tobias Ferro]]", "[[Ghost of Nobody]]"]);
		expect(undoSteps()).toBe(0);
		// The rebuilt control is the Anvil's, not a bare one: unresolved look and suggestions survive.
		expect(cell(view, "characters").querySelectorAll(`.${UNRESOLVED_CHIP_CLASS}`)).toHaveLength(1);
		const { suggest } = openEntry(view, "characters", "");
		expect(((await suggest._suggest()) as TFile[]).map((f) => f.path)).toEqual([MARA]);
	});
});

describe("the Anvil's relation fields — unresolved links (P4)", () => {
	it("a stored link to no note renders with the unresolved look; a resolving one does not", async () => {
		const view = await openPane();
		const chips = Array.from(cell(view, "characters").querySelectorAll<HTMLElement>(".sf-ed-chip"));
		expect(chips.map((c) => c.classList.contains(UNRESOLVED_CHIP_CLASS))).toEqual([false, true]);
	});
});

/**
 * kanbanCardFields.integration.test.ts — spec 018 T3.2: the Board's card fields end to end.
 *
 * The layers below have their own tests (sceneMapper, cardPeople, renderKanban, the
 * navigation controller). What only the Anvil proves is the chain between them: the
 * metadata cache → `mapSceneRow` → the card DOM → the delegated click router and the
 * InteractionHandler, and the debounced redraw when the cache changes.
 *
 * Scenes 1, 2 and 6 are read from the test vault (`test/StoryForge`) and their frontmatter
 * links are derived the way Obsidian's cache lists them (`key` / `key.N`, with display
 * text). "Scene 7 - Fog" is authored here: the vault has no display-name link, list POV or
 * unresolved name, which are the cases F2/F3 add.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/plan/phase-3.md — T3.2
 * @ref docs/XDD/specs/018-kanban-card-fields/requirements.md — F4 AC-1, F5 AC-2, F5 AC-4
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, parseYaml, type FrontmatterLinkCache, type TFile } from "obsidian";
import { createMockCachedMetadata, createMockTagCache, createMockTFile, type CachedMetadata } from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";

// jsdom has no layout: the drop target under the pointer is steered here, as in anvilKanbanDrag.
let dropUnderPointer: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => dropUnderPointer,
	writable: true,
	configurable: true,
});

const VAULT = path.resolve(__dirname, "../StoryForge");
const MANUSCRIPT = "10 Manuscript/Wardens of Moonharbor";
const BOOK_PATH = "20 Planning/Wardens of Moonharbor.md";
const SCENE_1 = `${MANUSCRIPT}/Scene 1 - The Extinguished Fire.md`;
const SCENE_2 = `${MANUSCRIPT}/Scene 2 - The Salty Gull.md`;
const SCENE_6 = `${MANUSCRIPT}/Scene 6 - The Long Watch.md`;
const SCENE_7 = `${MANUSCRIPT}/Scene 7 - Fog.md`;
const CHARACTERS = "30 Canon/31 Characters";
const LOCATIONS = "30 Canon/32 Locations";

type Fm = Record<string, unknown>;

const WIKILINK = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/;

/** Frontmatter links as Obsidian's cache lists them: `key` or `key.N`, displayText always set. */
function frontmatterLinksOf(fm: Fm): FrontmatterLinkCache[] {
	const out: FrontmatterLinkCache[] = [];
	const add = (key: string, value: unknown): void => {
		if (typeof value !== "string") return;
		const m = WIKILINK.exec(value);
		if (!m) return;
		const link = m[1]!;
		out.push({ key, link, original: value, displayText: m[2] ?? link });
	};
	for (const [key, value] of Object.entries(fm)) {
		if (Array.isArray(value)) value.forEach((v, i) => { add(`${key}.${i}`, v); });
		else add(key, value);
	}
	return out;
}

function readVaultFrontmatter(rel: string): Fm {
	const text = readFileSync(path.join(VAULT, rel), "utf8");
	const match = /^---\n([\s\S]*?)\n---/.exec(text);
	if (!match) throw new Error(`no frontmatter in ${rel}`);
	return parseYaml(match[1]!) as Fm;
}

const FOG_FM: Fm = {
	type: "scene",
	title: "Fog",
	subtitle: "Nobody sees the cape.",
	book: "[[Wardens of Moonharbor]]",
	act: 2,
	order: 7,
	storyDay: 5,
	status: "outline",
	// A list POV whose first entry does not resolve: the first resolvable one wins.
	pov: ["[[Captain Vell]]", "[[Jonas Kell|Jonas]]"],
	characters: ["[[Jonas Kell|Jonas]]", "[[Elke Stoneway|Elke]]", "[[Captain Vell]]"],
	location: "[[Moonharbor|the harbour]]",
};

function makeFixture() {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>();
	const byPath = new Map<string, TFile>();
	const byLink = new Map<string, TFile>();
	const all: TFile[] = [];
	const reg = (filePath: string, cache: CachedMetadata): TFile => {
		const basename = path.basename(filePath, ".md");
		const file = createMockTFile({ basename, path: filePath, name: `${basename}.md`, extension: "md" });
		caches.set(file, cache);
		byPath.set(filePath, file);
		byLink.set(basename, file);
		all.push(file);
		return file;
	};
	const tagged = (tag: string): CachedMetadata => createMockCachedMetadata({ tags: [createMockTagCache(tag)] });

	const book = reg(BOOK_PATH, tagged("#planning/book"));
	for (const f of readdirSync(path.join(VAULT, CHARACTERS))) reg(`${CHARACTERS}/${f}`, tagged("#canon/character"));
	for (const f of readdirSync(path.join(VAULT, LOCATIONS))) reg(`${LOCATIONS}/${f}`, tagged("#canon/location"));

	const sceneCache = (fm: Fm): CachedMetadata => createMockCachedMetadata({
		tags: [createMockTagCache("#manuscript/scene")],
		frontmatter: fm,
		frontmatterLinks: frontmatterLinksOf(fm),
	});
	const resolvedLinks: Record<string, Record<string, number>> = {};
	const scenes = new Map<string, TFile>();
	const scene = (p: string, fm: Fm): void => {
		app.fileManager._setFrontmatter(p, { ...fm });
		resolvedLinks[p] = { [book.path]: 1 };
		scenes.set(p, reg(p, sceneCache(fm)));
	};
	for (const p of [SCENE_1, SCENE_2, SCENE_6]) scene(p, readVaultFrontmatter(p));
	scene(SCENE_7, FOG_FM);

	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(all);
	app.metadataCache.resolvedLinks = resolvedLinks;
	app.workspace.getActiveFile = vi.fn(() => book);
	app.workspace.openLinkText = vi.fn(async () => {});

	const fileAt = (p: string): TFile => {
		const f = byPath.get(p);
		if (!f) throw new Error(`no file ${p}`);
		return f;
	};
	/** An edit to a scene's frontmatter, as the cache reports it: new links, then "changed". */
	const editScene = (p: string, patch: Fm): void => {
		const file = fileAt(p);
		const fm = { ...caches.get(file)!.frontmatter, ...patch };
		caches.set(file, sceneCache(fm));
		app.metadataCache._trigger("changed", file);
	};
	/**
	 * Obsidian's rename of a linked note: the TFile is renamed in place, the vault fires
	 * "rename", and every note linking to it is rewritten (new link text), each reported
	 * as "changed".
	 */
	const renameNote = (oldPath: string, newBasename: string): TFile => {
		const file = fileAt(oldPath);
		const oldBasename = file.basename;
		const newPath = `${path.dirname(oldPath)}/${newBasename}.md`;
		file.path = newPath;
		file.basename = newBasename;
		file.name = `${newBasename}.md`;
		byPath.delete(oldPath);
		byPath.set(newPath, file);
		byLink.delete(oldBasename);
		byLink.set(newBasename, file);
		app.vault._trigger("rename", file, oldPath);
		for (const [sp, sf] of scenes) {
			const text = JSON.stringify(caches.get(sf)!.frontmatter);
			if (!text.includes(`[[${oldBasename}`)) continue;
			editScene(sp, JSON.parse(text.split(`[[${oldBasename}`).join(`[[${newBasename}`)) as Fm);
		}
		return file;
	};
	return { app, fileAt, editScene, renameNote };
}

function pointer(type: string, target: EventTarget, x: number, buttons: number): void {
	target.dispatchEvent(new PointerEvent(type, {
		bubbles: true, cancelable: true, clientX: x, clientY: 100,
		button: 0, buttons, pointerId: 1, isPrimary: true,
	}));
}

describe("Board card fields in the Anvil (spec 018 T3.2)", () => {
	let fx: ReturnType<typeof makeFixture>;
	let view: AnvilView;
	let drill: ReturnType<typeof vi.fn<(file: TFile) => void>>;

	beforeEach(async () => {
		vi.useFakeTimers();
		fx = makeFixture();
		drill = vi.fn<(file: TFile) => void>();
		const leaf = new WorkspaceLeaf();
		leaf.app = fx.app;
		view = new AnvilView(leaf, { settings: { getLinkClickAction: () => "drill" }, drill });
		await view.onOpen();
		view.setLayout("kanban");
	});
	afterEach(async () => {
		await view.onClose();
		dropUnderPointer = null;
		vi.useRealTimers();
	});

	const card = (p: string): HTMLElement => {
		const el = view.contentEl.querySelector<HTMLElement>(`.sf-kb-card[data-sf-card-path="${p}"]`);
		if (!el) throw new Error(`no card for ${p}`);
		return el;
	};
	const pillTexts = (p: string): string[] =>
		Array.from(card(p).querySelectorAll(".sf-kb-card-pills .sf-kb-pill")).map((e) => e.textContent ?? "");
	const pillLinks = (p: string): (string | null)[] =>
		Array.from(card(p).querySelectorAll(".sf-kb-pill-name")).map((e) => e.getAttribute("data-sf-link"));
	const location = (p: string): HTMLElement => card(p).querySelector(".sf-kb-card-loc") as HTMLElement;
	const nameOn = (p: string, text: string): HTMLElement => {
		const el = Array.from(card(p).querySelectorAll<HTMLElement>(".sf-kb-pill-name")).find((e) => e.textContent === text);
		if (!el) throw new Error(`no name ${text} on ${p}`);
		return el;
	};
	const writes = (): ReturnType<typeof vi.mocked<App["fileManager"]["processFrontMatter"]>> =>
		vi.mocked(fx.app.fileManager.processFrontMatter);

	it("cards show subtitle, POV, characters and location from frontmatter", () => {
		expect(card(SCENE_1).querySelector(".sf-kb-card-subtitle")?.textContent).toBe("Mara finds the lens gone cold.");
		expect(pillTexts(SCENE_1)).toEqual(["POV: Mara Stoneway", "Tobias Ferro"]);
		expect(pillLinks(SCENE_1)).toEqual([`${CHARACTERS}/Mara Stoneway.md`, `${CHARACTERS}/Tobias Ferro.md`]);
		expect(location(SCENE_1).textContent).toBe("Moonharbor Lighthouse");
		expect(location(SCENE_1).getAttribute("data-sf-link")).toBe(`${LOCATIONS}/Moonharbor Lighthouse.md`);

		expect(card(SCENE_2).querySelector(".sf-kb-card-subtitle")?.textContent).toBe("A rumour points to the west cape.");
		expect(pillTexts(SCENE_2)).toEqual(["POV: Mara Stoneway", "Jonas Kell", "Elke Stoneway"]);
		expect(location(SCENE_2).textContent).toBe("The Salty Gull");

		// A POV that is not first in `characters` still leads the pills, and is not repeated.
		expect(pillTexts(SCENE_6)).toEqual(["POV: Elke Stoneway", "Mara Stoneway"]);
		expect(location(SCENE_6).textContent).toBe("The Black Cliffs");
	});

	it("a display-name link and a list POV show as on the card", () => {
		// The list POV's first entry (Captain Vell) does not resolve; Jonas does, under his display name.
		expect(pillTexts(SCENE_7)).toEqual(["POV: Jonas", "Elke", "Captain Vell"]);
		expect(nameOn(SCENE_7, "Jonas").getAttribute("data-sf-link")).toBe(`${CHARACTERS}/Jonas Kell.md`);
		expect(nameOn(SCENE_7, "Elke").getAttribute("data-sf-link")).toBe(`${CHARACTERS}/Elke Stoneway.md`);
		expect(location(SCENE_7).textContent).toBe("the harbour");
		expect(location(SCENE_7).getAttribute("data-sf-link")).toBe(`${LOCATIONS}/Moonharbor.md`);
		expect(card(SCENE_7).getAttribute("aria-label")).toContain("POV Jonas, with Elke, Captain Vell. At the harbour");
	});

	it("an unresolved name is muted and not a link", () => {
		const vell = nameOn(SCENE_7, "Captain Vell");
		expect(vell.parentElement?.classList.contains("sf-kb-pill--unresolved")).toBe(true);
		expect(vell.hasAttribute("data-sf-link")).toBe(false);
		expect(vell.getAttribute("role")).toBeNull();
		// Resolved pills on the same card are not muted.
		expect(nameOn(SCENE_7, "Elke").parentElement?.classList.contains("sf-kb-pill--unresolved")).toBe(false);

		// A click on it falls through to the card body (inspects the scene), never a person, and writes nothing.
		vell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		expect(drill).toHaveBeenCalledOnce();
		expect(drill.mock.calls[0]?.[0]).toBe(fx.fileAt(SCENE_7));
		expect(fx.app.workspace.openLinkText).not.toHaveBeenCalled();
		expect(writes()).not.toHaveBeenCalled();
	});

	it("renaming a referenced note shows the new name after the board refreshes", async () => {
		expect(pillTexts(SCENE_1)).toContain("Tobias Ferro");

		const tobias = fx.renameNote(`${CHARACTERS}/Tobias Ferro.md`, "Tobias Vane");
		await vi.runAllTimersAsync();

		expect(pillTexts(SCENE_1)).toEqual(["POV: Mara Stoneway", "Tobias Vane"]);
		expect(nameOn(SCENE_1, "Tobias Vane").getAttribute("data-sf-link")).toBe(tobias.path);
		expect(view.contentEl.textContent).not.toContain("Tobias Ferro");
		expect(writes()).not.toHaveBeenCalled();
	});

	it("editing a scene's characters redraws its pills", async () => {
		expect(pillTexts(SCENE_2)).toEqual(["POV: Mara Stoneway", "Jonas Kell", "Elke Stoneway"]);

		fx.editScene(SCENE_2, { characters: ["[[Mara Stoneway]]", "[[Lyra Tidecall]]", "[[Jonas Kell]]"] });
		await vi.runAllTimersAsync();

		expect(pillTexts(SCENE_2)).toEqual(["POV: Mara Stoneway", "Lyra Tidecall", "Jonas Kell"]);
		expect(nameOn(SCENE_2, "Lyra Tidecall").getAttribute("data-sf-link")).toBe(`${CHARACTERS}/Lyra Tidecall.md`);
		expect(writes()).not.toHaveBeenCalled();
	});

	it("a name click drills by default and writes nothing", async () => {
		nameOn(SCENE_2, "Jonas Kell").dispatchEvent(new MouseEvent("click", { bubbles: true }));
		await vi.runAllTimersAsync();

		expect(drill).toHaveBeenCalledOnce();
		expect(drill.mock.calls[0]?.[0]).toBe(fx.fileAt(`${CHARACTERS}/Jonas Kell.md`));
		expect(fx.app.workspace.openLinkText).not.toHaveBeenCalled();
		expect(writes()).not.toHaveBeenCalled();
	});

	it.each([["Cmd", { metaKey: true }], ["Ctrl", { ctrlKey: true }]] as const)(
		"Cmd/Ctrl-click on a name opens the note and writes nothing (%s)",
		async (_label, modifier) => {
			location(SCENE_2).dispatchEvent(new MouseEvent("click", { bubbles: true, ...modifier }));
			await vi.runAllTimersAsync();

			expect(fx.app.workspace.openLinkText).toHaveBeenCalledOnce();
			expect(fx.app.workspace.openLinkText).toHaveBeenCalledWith(`${LOCATIONS}/The Salty Gull.md`, "", false);
			expect(drill).not.toHaveBeenCalled();
			expect(writes()).not.toHaveBeenCalled();
		},
	);

	it("drag and keyboard move still write status and order", async () => {
		// Drag Fog (outline) onto the draft column.
		const draftCol = view.contentEl.querySelector<HTMLElement>(".sf-kb-col[data-sf-status='draft']");
		expect(draftCol).not.toBeNull();
		pointer("pointerdown", card(SCENE_7), 100, 1);
		pointer("pointermove", window, 140, 1);
		dropUnderPointer = draftCol;
		pointer("pointerup", window, 140, 0);
		await vi.runAllTimersAsync();

		await vi.waitFor(() => { expect(writes()).toHaveBeenCalledOnce(); });
		expect((writes().mock.calls[0]![0] as TFile).path).toBe(SCENE_7);
		const fog = fx.app.fileManager._getFrontmatter(SCENE_7);
		expect(fog["status"]).toBe("draft");
		expect(typeof fog["order"]).toBe("number");
		expect(fog["order"]).not.toBe(7);
		expect(fog["pov"]).toEqual(FOG_FM["pov"]);

		// Move Scene 1 one column right with the keyboard.
		const statuses = Array.from(view.contentEl.querySelectorAll(".sf-kb-col[data-sf-status]"))
			.map((c) => c.getAttribute("data-sf-status"));
		const next = statuses[statuses.indexOf("draft") + 1];
		expect(next).toBeTruthy();
		card(SCENE_1).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
		await vi.runAllTimersAsync();

		await vi.waitFor(() => { expect(writes()).toHaveBeenCalledTimes(2); });
		expect((writes().mock.calls[1]![0] as TFile).path).toBe(SCENE_1);
		const s1 = fx.app.fileManager._getFrontmatter(SCENE_1);
		expect(s1["status"]).toBe(next);
		expect(typeof s1["order"]).toBe("number");
		expect(s1["pov"]).toBe("[[Mara Stoneway]]");
	});
});

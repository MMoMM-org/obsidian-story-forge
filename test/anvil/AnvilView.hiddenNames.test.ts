/**
 * AnvilView — the +N hover list on the Board (spec 018 T2.3).
 *
 * The Anvil hands its contentEl to the Board as the list's popover host, so the
 * list sits outside the zoom wrapper and the scrolling board (ADR-5), and a name
 * in it goes through the Anvil's delegated click router like any card name.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/plan/phase-2.md — T2.3
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-5, Runtime View
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTagCache,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";

function makeFixture() {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>();
	const byPath = new Map<string, TFile>();
	const byLink = new Map<string, TFile>();
	const all: TFile[] = [];
	const reg = (basename: string, path: string, cache: CachedMetadata): TFile => {
		const file = createMockTFile({ basename, path });
		caches.set(file, cache);
		byPath.set(path, file);
		byLink.set(basename, file);
		all.push(file);
		return file;
	};
	const tag = (t: string): CachedMetadata => createMockCachedMetadata({ tags: [createMockTagCache(t)] });

	const book = reg("Wardens of Moonharbor", "20 Planning/Wardens of Moonharbor.md", tag("#planning/book"));
	const people = ["Mara Stoneway", "Jonas Kell", "Elke Stoneway", "Tomas Reed"];
	const [tomas] = people.slice(3).map((n) => reg(n, `30 Canon/${n}.md`, tag("#canon/character")));
	const scenePath = "10 Manuscript/WoM/The Gathering.md";
	reg("The Gathering", scenePath, createMockCachedMetadata({
		tags: [createMockTagCache("#manuscript/scene")],
		frontmatter: { type: "scene", title: "The Gathering", act: 1, order: 10, status: "draft" },
		frontmatterLinks: [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("pov", "Mara Stoneway"),
			createMockFrontmatterLink("characters.0", "Jonas Kell"),
			createMockFrontmatterLink("characters.1", "Elke Stoneway"),
			createMockFrontmatterLink("characters.2", "Tomas Reed"),
			createMockFrontmatterLink("characters.3", "Captain Vell"),
		],
	}));
	for (const n of people.slice(0, 3)) reg(n, `30 Canon/${n}.md`, tag("#canon/character"));

	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(all);
	app.metadataCache.resolvedLinks = { [scenePath]: { [book.path]: 1 } };
	app.workspace.getActiveFile = vi.fn(() => book);
	app.workspace.openLinkText = vi.fn(async () => {});
	return { app, tomas: tomas as TFile };
}

describe("AnvilView — the +N hover list (spec 018 T2.3)", () => {
	let fx: ReturnType<typeof makeFixture>;
	let view: AnvilView;
	let drill: ReturnType<typeof vi.fn<(file: TFile) => void>>;

	beforeEach(async () => {
		fx = makeFixture();
		drill = vi.fn<(file: TFile) => void>();
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = fx.app;
		view = new AnvilView(leaf, { settings: { getLinkClickAction: () => "drill" }, drill });
		await view.onOpen();
		document.body.appendChild(view.contentEl);
		view.setLayout("kanban");
	});

	afterEach(async () => {
		await view.onClose();
		view.contentEl.remove();
		vi.restoreAllMocks();
	});

	const openList = (): HTMLElement => {
		const more = view.contentEl.querySelector(".sf-kb-card-more") as HTMLElement;
		expect(more.textContent).toBe("+2");
		more.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
		const list = view.contentEl.querySelector(".sf-kb-more-list") as HTMLElement;
		expect(list).not.toBeNull();
		return list;
	};

	it("AnvilView mounts the +N list in its contentEl", () => {
		const list = openList();
		expect(list.parentElement).toBe(view.contentEl);
		expect(list.closest(".sf-zoom-scaled")).toBeNull();
		expect(list.closest(".sf-kb-board")).toBeNull();
		expect(Array.from(list.children).map((c) => c.textContent)).toEqual(["Tomas Reed", "Captain Vell"]);
	});

	it("clicking a list name drills by default and writes nothing", () => {
		const list = openList();
		const tomas = list.querySelector(`[data-sf-link="${fx.tomas.path}"]`) as HTMLElement;
		tomas.dispatchEvent(new MouseEvent("click", { bubbles: true }));

		expect(drill).toHaveBeenCalledTimes(1);
		expect(drill.mock.calls[0]?.[0]).toBe(fx.tomas);
		expect(fx.app.workspace.openLinkText).not.toHaveBeenCalled();
		expect(fx.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(view.contentEl.querySelector(".sf-kb-more-list")).toBeNull();
	});

	it("closing the view closes the list and removes its document listeners", async () => {
		const add = vi.spyOn(document, "addEventListener");
		const remove = vi.spyOn(document, "removeEventListener");
		openList();
		const listenerFor = (type: string): unknown => {
			const adds = add.mock.calls.filter((c) => c[0] === type);
			expect(adds).toHaveLength(1);
			return adds[0]?.[1];
		};
		const onKey = listenerFor("keydown");
		const onMove = listenerFor("pointermove");

		await view.onClose();

		expect(document.querySelector(".sf-kb-more-list")).toBeNull();
		// Removed with the view, not left waiting for the next key or pointer move.
		expect(remove).toHaveBeenCalledWith("keydown", onKey);
		expect(remove).toHaveBeenCalledWith("pointermove", onMove);
	});
});

/**
 * AnvilView.sceneStages.test.ts — the Anvil's Board follows the scene stage list of the
 * FileClass (spec 020 T2.3), and its Timeline and Plotgrid badges do too (T3.1).
 *
 * A real `AnvilView` on the journal harness's mock vault (as AnvilView.boardGroupBy), with a
 * plain-data `FileClassCache` standing in for the plugin's: it claims the scene tag with an
 * `fc-scene` whose `status` values the test edits, and its `subscribe` is fired by hand, as the
 * real cache does once per burst. A spy on `processFrontMatter` checks that drawing never writes.
 *
 * @ref docs/XDD/specs/020-management-view-config/plan/phase-2.md — T2.3
 * @ref docs/XDD/specs/020-management-view-config/plan/phase-3.md — T3.1
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Integration Points; Acceptance Criteria F1 no restart (Anvil), F1 no write
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createMockTagCache,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	type App,
	type TFile,
} from "../__mocks__/obsidian";
import { AnvilView, type AnvilLayout } from "anvil/AnvilView";
import type { BoardGroupBy } from "workspace/boardGrouping";
import { FORGE_STAGES } from "workspace/sceneStages";
import type { Claimants, FileClassCache } from "fileclass/fileClassVault";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// ---------------------------------------------------------------------------
// jsdom shims (as in the Kanban suites)
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}
let dropTarget: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => dropTarget,
	writable: true,
	configurable: true,
});

// ---------------------------------------------------------------------------
// Fixture: a book with three scenes on one plotline (so the Plotgrid fills a cell per scene);
// Scene 3 sits in a stage the FileClass does not list.
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const ARC = "20 Planning/Arc.md";
const S1 = "30 Scenes/Scene 1.md";
const S2 = "30 Scenes/Scene 2.md";
const S3 = "30 Scenes/Scene 3.md";
const SCENE_TAG = "manuscript/scene";
const FC_PATH = "00 Meta/FileClasses/fc-scene.md";

const NOTES = {
	[BOOK]: {},
	[ARC]: { type: "plotline" },
	[S1]: { type: "scene", title: "Scene 1", status: "rough", order: 10, plotlines: ["[[Arc]]"] },
	[S2]: { type: "scene", title: "Scene 2", status: "polished", order: 20, plotlines: ["[[Arc]]"] },
	[S3]: { type: "scene", title: "Scene 3", status: "draft", order: 30, plotlines: ["[[Arc]]"] },
};

function wireMetadata(app: App): void {
	const paths = Object.keys(NOTES);
	const files = paths.map((p) => app.vault.getFileByPath(p)!);
	const book = files.find((f) => f.path === BOOK)!;
	const arc = files.find((f) => f.path === ARC)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		if (f.path === BOOK) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")], frontmatter });
		if (f.path === ARC) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")], frontmatter });
		return createMockCachedMetadata({
			tags: [createMockTagCache(`#${SCENE_TAG}`)],
			frontmatter,
			frontmatterLinks: [createMockFrontmatterLink("book", "Book"), createMockFrontmatterLink("plotlines.0", "Arc")],
		});
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => (l === "Book" ? book : l === "Arc" ? arc : null));
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
	app.metadataCache.resolvedLinks = Object.fromEntries(
		paths.filter((p) => p !== BOOK && p !== ARC).map((p) => [p, { [BOOK]: 1, [ARC]: 1 }]),
	);
	app.workspace.getActiveFile = vi.fn(() => book);
}

/** The raw frontmatter of an `fc-scene` whose `status` is a Select over `values`. */
function fcScene(values: readonly string[]): Record<string, unknown> {
	const valuesList = Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
	return { fields: [{ name: "status", type: "Select", options: { sourceType: "ValuesList", valuesList }, path: "", id: "f-status" }] };
}

interface FakeFileClasses {
	readonly cache: FileClassCache;
	/** Replace the `fc-scene` status values (the vault edit; no notification). */
	edit(values: readonly string[]): void;
	/** Tell the subscribers, as the real cache does after a burst. */
	fire(): void;
	readonly claimants: ReturnType<typeof vi.fn<(tag: string, scenePaths: () => readonly string[]) => Claimants>>;
}

/**
 * A `FileClassCache` over one `fc-scene`. `claim` decides how it claims scenes: by the scene tag,
 * or by folder (it then reads `scenePaths` and claims when a scene sits under "30 Scenes/").
 */
function fakeFileClasses(values: readonly string[], claim: "tag" | "folder" = "tag"): FakeFileClasses {
	let frontmatter = fcScene(values);
	const listeners = new Set<() => void>();
	const fc = { name: "fc-scene", path: FC_PATH };
	const claimants = vi.fn((tag: string, scenePaths: () => readonly string[]): Claimants => {
		if (claim === "tag") return { byTag: tag === SCENE_TAG ? [fc] : [], byFolder: [] };
		return { byTag: [], byFolder: scenePaths().some((p) => p.startsWith("30 Scenes/")) ? [fc] : [] };
	});
	const cache: FileClassCache = {
		lookup: { getFileClassFrontmatter: (name) => (name === "fc-scene" ? frontmatter : undefined) },
		nameFor: () => undefined,
		claimants,
		pathOf: (name) => (name === "fc-scene" ? FC_PATH : undefined),
		subscribe: (listener) => {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
	};
	return {
		cache,
		claimants,
		edit: (next) => { frontmatter = fcScene(next); },
		fire: () => { for (const l of listeners) l(); },
	};
}

interface Anvil {
	readonly h: Harness;
	readonly view: AnvilView;
	colKeys(): string[];
	card(path: string): HTMLElement;
	col(key: string): HTMLElement;
	body(): HTMLElement;
}

const opened: AnvilView[] = [];

async function openAnvil(fileClasses: FileClassCache | undefined, layout: AnvilLayout = "kanban"): Promise<Anvil> {
	const h = setup(NOTES);
	wireMetadata(h.app);
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const view = new AnvilView(leaf, {
		editor: { getDock: () => "bottom", fileClasses },
		undo: h.journal,
		board: { getGroupBy: (): BoardGroupBy => "status", onGroupByChange: () => {} },
	});
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout(layout);
	const all = (sel: string): HTMLElement[] => [...view.contentEl.querySelectorAll<HTMLElement>(sel)];
	const find = (sel: string, attr: string, value: string): HTMLElement => {
		const el = all(sel).find((e) => e.getAttribute(attr) === value);
		if (!el) throw new Error(`no ${sel}[${attr}=${value}]`);
		return el;
	};
	return {
		h,
		view,
		colKeys: () => all(".sf-kb-col").map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		card: (path) => find(".sf-kb-card", "data-sf-card-path", path),
		col: (key) => find(".sf-kb-col", "data-sf-col-key", key),
		body: () => view.contentEl.querySelector<HTMLElement>(".sf-ws-body")!,
	};
}

function drag(card: HTMLElement, onto: Element): void {
	const ev = (type: string, x: number): PointerEvent =>
		new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons: 1, pointerId: 1 });
	card.dispatchEvent(ev("pointerdown", 100));
	window.dispatchEvent(ev("pointermove", 110));
	dropTarget = onto;
	window.dispatchEvent(ev("pointerup", 110));
}

const fmWrites = (h: Harness): number => vi.mocked(h.app.fileManager.processFrontMatter).mock.calls.length;
const statusKeys = (stages: readonly string[]): string[] => stages.map((s) => `status:${s}`);

beforeEach(() => {
	vi.useFakeTimers();
	dropTarget = null;
	Notice._reset();
});

afterEach(async () => {
	for (const view of opened.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	document.body.querySelectorAll(".modal").forEach((m) => m.remove());
	vi.useRealTimers();
	teardownAndCheckUntouched();
});

// ---------------------------------------------------------------------------
// The columns
// ---------------------------------------------------------------------------

describe("the Board's columns", () => {
	it("are the FileClass's stages, then the value outside them, then No status", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache);
		expect(a.colKeys()).toEqual([...statusKeys(["rough", "polished"]), "status:draft", "none"]);
		expect(a.col("status:draft").hasAttribute("data-sf-col-unknown")).toBe(true);
	});

	it("are the six _forge stages without an editor cache", async () => {
		const a = await openAnvil(undefined);
		expect(a.colKeys()).toEqual([...statusKeys(FORGE_STAGES), "status:polished", "status:rough", "none"]);
	});

	it("follow a folder claim, read from the Anvil's scene notes", async () => {
		const fc = fakeFileClasses(["rough", "polished"], "folder");
		const a = await openAnvil(fc.cache);
		expect(a.colKeys()).toEqual([...statusKeys(["rough", "polished"]), "status:draft", "none"]);
		const scenePaths = fc.claimants.mock.calls.at(-1)![1];
		expect([...scenePaths()].sort()).toEqual([S1, S2, S3]);
	});
});

// ---------------------------------------------------------------------------
// F1 no restart (Anvil)
// ---------------------------------------------------------------------------

describe("a FileClass change", () => {
	it("redraws the Board with the new list when the cache tells its subscribers", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache);
		fc.edit(["rough", "draft", "polished"]);
		fc.fire();
		expect(a.colKeys()).toEqual([...statusKeys(["rough", "draft", "polished"]), "none"]);
	});

	it.each<AnvilLayout>(["timeline", "plotgrid"])("redraws the %s too", async (layout) => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache, layout);
		const drawn = a.body().firstElementChild;
		expect(drawn).not.toBeNull();
		fc.edit(["rough", "draft", "polished"]);
		fc.fire();
		expect(drawn!.isConnected).toBe(false);
		expect(a.body().firstElementChild).not.toBeNull();
	});

	type BadgeView = "timeline" | "swimlane" | "plotgrid";
	/** The badge class of each scene, as the view draws it, keyed by scene path. */
	const badgeClasses: Record<BadgeView, (a: Anvil) => Record<string, string>> = {
		timeline: (a) => Object.fromEntries(
			[...a.body().querySelectorAll<HTMLElement>(".sf-tl-card")].map((c) => [
				c.getAttribute("data-sf-link") ?? "",
				c.querySelector(".sf-tl-st")?.className ?? "",
			]),
		),
		swimlane: (a) => Object.fromEntries(
			[...a.body().querySelectorAll<HTMLElement>(".sf-sw-mini")].map((c) => [
				c.querySelector(".sf-sw-mini-title")?.getAttribute("data-sf-link") ?? "",
				c.querySelector(".sf-tl-st")?.className ?? "",
			]),
		),
		plotgrid: (a) => Object.fromEntries(
			[...a.body().querySelectorAll<HTMLElement>(".sf-pg-cell--filled")].map((c) => [
				c.getAttribute("data-sf-scene") ?? "",
				c.querySelector(".sf-pg-cell-status")?.className ?? "",
			]),
		),
	};
	const extra: Record<BadgeView, string> = { timeline: "", swimlane: "", plotgrid: " sf-pg-cell-status" };

	it.each<BadgeView>(["timeline", "swimlane", "plotgrid"])("draws the %s badges from the new list after the change", async (view) => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache, view === "plotgrid" ? "plotgrid" : "timeline");
		if (view === "swimlane") {
			a.view.contentEl.querySelector('[data-ws-tlmode="swimlane"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		}
		const x = extra[view];
		expect(badgeClasses[view](a)).toEqual({
			[S1]: `sf-tl-st sf-st sf-st--neutral${x}`,
			[S2]: `sf-tl-st sf-st sf-st--neutral${x}`,
			[S3]: `sf-tl-st sf-st sf-st--neutral sf-st--unknown${x}`,
		});
		fc.edit(["rough", "draft"]);
		fc.fire();
		expect(badgeClasses[view](a)).toEqual({
			[S1]: `sf-tl-st sf-st sf-st--neutral${x}`,
			[S2]: `sf-tl-st sf-st sf-st--neutral sf-st--unknown${x}`,
			[S3]: `sf-tl-st sf-st sf-st--draft${x}`,
		});
	});

	it("is checked at drop time, before any redraw: a stage the FileClass dropped writes nothing", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache);
		fc.edit(["rough"]); // no fire: the Board still shows the old columns
		const before = fmWrites(a.h);
		drag(a.card(S1), a.col("status:polished"));
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(before);
		expect(a.h.fm(S1).status).toBe("rough");
	});

	it("is not needed for a drop onto a listed stage: it writes the status", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache);
		drag(a.card(S1), a.col("status:polished"));
		await vi.runAllTimersAsync();
		expect(a.h.fm(S1).status).toBe("polished");
	});
});

// ---------------------------------------------------------------------------
// F1 no write
// ---------------------------------------------------------------------------

describe("drawing", () => {
	it("writes no frontmatter on open, redraw or a FileClass change, in any layout", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const a = await openAnvil(fc.cache);
		for (const layout of ["timeline", "plotgrid", "kanban"] as const) a.view.setLayout(layout);
		fc.edit(["idea"]);
		fc.fire();
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// "New chapter" with a FileClass stage list
// ---------------------------------------------------------------------------

describe("New chapter", () => {
	it("still writes chapter and order", async () => {
		const fc = fakeFileClasses(["rough", "polished"]);
		const h = setup(NOTES);
		wireMetadata(h.app);
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = h.app;
		const view = new AnvilView(leaf, {
			editor: { getDock: () => "bottom", fileClasses: fc.cache },
			undo: h.journal,
			board: { getGroupBy: (): BoardGroupBy => "chapter", onGroupByChange: () => {} },
		});
		opened.push(view);
		await view.onOpen();
		document.body.appendChild(view.contentEl);
		view.setLayout("kanban");
		const pick = (sel: string, attr: string, v: string): HTMLElement =>
			[...view.contentEl.querySelectorAll<HTMLElement>(sel)].find((e) => e.getAttribute(attr) === v)!;
		drag(pick(".sf-kb-card", "data-sf-card-path", S1), pick(".sf-kb-col", "data-sf-col-key", "new"));
		await vi.runAllTimersAsync();
		const modal = document.body.querySelector<HTMLElement>(".sf-chapter-modal")!;
		[...modal.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Create")!.click();
		await vi.advanceTimersByTimeAsync(1);
		expect(h.fm(S1).chapter).toBe("1");
		expect(h.fm(S1).order).toBe(10);
		expect(h.fm(S1).status).toBe("rough");
	});
});

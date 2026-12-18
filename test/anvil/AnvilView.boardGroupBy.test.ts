/**
 * AnvilView.boardGroupBy.test.ts — the Board bar, the grouped rendering and the
 * "New chapter" write in the Anvil (spec 019 T3.2).
 *
 * The REAL journal, writer and recorder run (journalHarness), as in AnvilView.undo; the Anvil
 * is a real view on the harness's mock vault, and the "New chapter" prompt is the real
 * ChapterNameModal mounted into document.body.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-3.md — T3.2
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — User Interface & UX, ADR-4, ADR-12, Secondary flow: New chapter
 * @ref docs/XDD/specs/019-kanban-group-by/mockups.html — G1, G5
 */

import { implOf } from "../mockImpl";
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
import { AnvilView } from "anvil/AnvilView";
import { ANVIL_TABS } from "anvil/anvilTabs";
import { BOARD_GROUP_BY, BOARD_GROUP_LABEL, STATUS_VOCAB, type BoardGroupBy } from "workspace/boardGrouping";
import { GROUP_TIMEOUT_MS } from "undo/undoJournal";
import { resolveEntityScope } from "scoping/workspaceScope";
import { MARA, setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// The real resolveEntityScope, observed: a Board render scans for the entities its grouping needs only.
vi.mock("scoping/workspaceScope", async (importOriginal) => {
	const real = await importOriginal<typeof import("scoping/workspaceScope")>();
	return { ...real, resolveEntityScope: vi.fn(real.resolveEntityScope) };
});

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
// Fixture: a book with scenes in chapters 1 and 2, Scene 4 without a chapter;
// Mara (a character) and the Harbor (a location) that no scene references.
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const HARBOR = "20 Locations/Harbor.md";
const scenePath = (n: number): string => `30 Scenes/Scene ${n}.md`;
const S1 = scenePath(1);
const S2 = scenePath(2);
const S3 = scenePath(3);
const S4 = scenePath(4);

const scene = (n: number, extra: Record<string, unknown>): Record<string, unknown> =>
	({ type: "scene", title: `Scene ${n}`, status: "draft", ...extra });

/** Chapter 2 holds Scene 2 (10) then Scene 3 (no order): appending after Scene 3 renumbers. */
const NOTES = {
	[BOOK]: {},
	[S1]: scene(1, { chapter: "1", order: 10 }),
	[S2]: scene(2, { chapter: "2", order: 10 }),
	[S3]: scene(3, { chapter: "2" }),
	[S4]: scene(4, { order: 35 }),
	[MARA]: { status: "alive" },
	[HARBOR]: {},
};

const TAG_OF: Record<string, string> = { [BOOK]: "#planning/book", [MARA]: "#canon/character", [HARBOR]: "#canon/location" };

/** Point the metadata cache at the writer's own store, so a write reads back as in Obsidian. */
function wireMetadata(app: App, paths: readonly string[]): { book: TFile } {
	const files = paths.map((p) => app.vault.getFileByPath(p)!);
	const book = files.find((f) => f.path === BOOK)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		const tag = TAG_OF[f.path];
		if (tag !== undefined) return createMockCachedMetadata({ tags: [createMockTagCache(tag)], frontmatter });
		if (!f.path.startsWith("30 Scenes/")) return createMockCachedMetadata({ frontmatter });
		return createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter,
			frontmatterLinks: [createMockFrontmatterLink("book", "Book")],
		});
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => (l === "Book" ? book : null));
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
	app.metadataCache.resolvedLinks = Object.fromEntries(
		paths.filter((p) => p.startsWith("30 Scenes/")).map((p) => [p, { [BOOK]: 1 }]),
	);
	app.workspace.getActiveFile = vi.fn(() => book);
	return { book };
}

interface Anvil {
	readonly h: Harness;
	readonly view: AnvilView;
	readonly book: TFile;
	/** The grouping store the `board` options read and write (stands in for main.ts). */
	readonly stored: Map<string, BoardGroupBy>;
	readonly onChange: ReturnType<typeof vi.fn<(scopeKey: string, groupBy: BoardGroupBy) => void>>;
	bar(): HTMLElement;
	select(): HTMLSelectElement;
	pick(groupBy: BoardGroupBy): void;
	colKeys(): string[];
	card(path: string): HTMLElement;
	col(key: string): HTMLElement;
}

const opened: AnvilView[] = [];

async function openAnvil(stored = new Map<string, BoardGroupBy>()): Promise<Anvil> {
	const h = setup(NOTES);
	const { book } = wireMetadata(h.app, Object.keys(NOTES));
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const onChange = vi.fn((scopeKey: string, groupBy: BoardGroupBy): void => {
		if (groupBy === "status") stored.delete(scopeKey);
		else stored.set(scopeKey, groupBy);
	});
	const view: AnvilView = new AnvilView(leaf, {
		editor: { getDock: () => "bottom" },
		undo: h.journal,
		board: { getGroupBy: (k) => stored.get(k) ?? "status", onGroupByChange: onChange },
	});
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout("kanban");
	const q = <T extends HTMLElement>(sel: string): T => {
		const el = view.contentEl.querySelector<T>(sel);
		if (!el) throw new Error(`no ${sel}`);
		return el;
	};
	return {
		h,
		view,
		book,
		stored,
		onChange,
		bar: () => q(".sf-ws-kbbar"),
		select: () => q<HTMLSelectElement>(".sf-ws-kbbar select"),
		pick: (groupBy) => {
			const s = q<HTMLSelectElement>(".sf-ws-kbbar select");
			s.value = groupBy;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		},
		colKeys: () => [...view.contentEl.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		card: (path) => {
			const el = [...view.contentEl.querySelectorAll<HTMLElement>(".sf-kb-card")].find((c) => c.getAttribute("data-sf-card-path") === path);
			if (!el) throw new Error(`no card for ${path}`);
			return el;
		},
		col: (key) => {
			const el = [...view.contentEl.querySelectorAll<HTMLElement>(".sf-kb-col")].find((c) => c.getAttribute("data-sf-col-key") === key);
			if (!el) throw new Error(`no column ${key}`);
			return el;
		},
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

/** The open "New chapter" dialog, driven through its own DOM. */
function dialog(): {
	el: HTMLElement;
	input: HTMLInputElement;
	button(label: string): HTMLButtonElement;
	type(text: string): void;
	hint(): string;
} {
	const el = document.body.querySelector<HTMLElement>(".sf-chapter-modal");
	if (!el) throw new Error("no New chapter dialog");
	const input = el.querySelector<HTMLInputElement>("input")!;
	return {
		el,
		input,
		button: (label) => {
			const b = [...el.querySelectorAll<HTMLButtonElement>("button")].find((x) => x.textContent === label);
			if (!b) throw new Error(`no button ${label}`);
			return b;
		},
		type: (text) => {
			input.value = text;
			input.dispatchEvent(new Event("input"));
		},
		hint: () => el.querySelector(".sf-chapter-hint")?.textContent ?? "",
	};
}

const fmWrites = (h: Harness): number => vi.mocked(h.app.fileManager.processFrontMatter).mock.calls.length;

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
// The bar (G1, ADR-12)
// ---------------------------------------------------------------------------

describe("the Board bar", () => {
	it("has the Group by label, named by aria-labelledby, and the five options in G1b order", async () => {
		const a = await openAnvil();
		const label = a.bar().querySelector<HTMLElement>(".sf-ws-kbbar-label")!;
		expect(label.textContent).toBe("Group by");
		expect(label.id).not.toBe("");
		const select = a.select();
		expect(select.classList.contains("sf-ws-kbkey-select")).toBe(true);
		expect(select.getAttribute("aria-labelledby")).toBe(label.id);
		expect([...select.options].map((o) => o.value)).toEqual([...BOARD_GROUP_BY]);
		expect([...select.options].map((o) => o.textContent)).toEqual(BOARD_GROUP_BY.map((g) => BOARD_GROUP_LABEL[g]));
		expect(select.value).toBe("status");
	});

	it("is a sibling of the Timeline bar", async () => {
		const a = await openAnvil();
		const tl = a.view.contentEl.querySelector(".sf-ws-tlbar")!;
		expect(a.bar().parentElement).toBe(tl.parentElement);
	});

	it("label ids differ between two Anvils", async () => {
		const a = await openAnvil();
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = a.h.app;
		const second = new AnvilView(leaf, { editor: { getDock: () => "bottom" } });
		opened.push(second);
		await second.onOpen();
		const other = second.contentEl.querySelector(".sf-ws-kbbar select")!;
		expect(other.getAttribute("aria-labelledby")).not.toBe(a.select().getAttribute("aria-labelledby"));
	});

	it.each(ANVIL_TABS)("on the %s tab: shown only on the Board, the Timeline bar only on the Timeline (G1c)", async (tab) => {
		const a = await openAnvil();
		a.view.setLayout(tab);
		const tl = a.view.contentEl.querySelector(".sf-ws-tlbar")!;
		expect(a.bar().classList.contains("sf-ws-kbbar--hidden")).toBe(tab !== "kanban");
		expect(tl.classList.contains("sf-ws-tlbar--hidden")).toBe(tab !== "timeline");
	});
});

// ---------------------------------------------------------------------------
// Changing the grouping (F1)
// ---------------------------------------------------------------------------

describe("changing the grouping", () => {
	it("calls onGroupByChange with the scope key and re-renders with that grouping's columns, writing nothing", async () => {
		const a = await openAnvil();
		expect(a.colKeys()).toEqual([...STATUS_VOCAB.map((s) => `status:${s}`), "none"]);
		const before = fmWrites(a.h);

		a.pick("chapter");

		expect(a.onChange).toHaveBeenCalledTimes(1);
		expect(a.onChange).toHaveBeenCalledWith(`book:${BOOK}`, "chapter");
		expect(a.colKeys()).toEqual(["chapter:1", "chapter:2", "new", "none"]);
		expect(a.select().value).toBe("chapter");
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(before);
		expect(a.h.journal.peek().undo).toBeNull();
	});

	it("status columns come from the single STATUS_VOCAB", async () => {
		const a = await openAnvil();
		const statuses = [...a.view.contentEl.querySelectorAll(".sf-kb-col[data-sf-status]")]
			.map((c) => c.getAttribute("data-sf-status"))
			.filter((s) => s !== "");
		expect(statuses).toEqual([...STATUS_VOCAB]);
	});
});

// ---------------------------------------------------------------------------
// Scope switching (ADR-5)
// ---------------------------------------------------------------------------

describe("scope switching", () => {
	it("shows each scope's grouping; a scope never grouped shows Status", async () => {
		const a = await openAnvil();
		a.pick("act");
		expect(a.select().value).toBe("act");

		// Leave the book: the vault-wide scope was never grouped.
		a.h.app.workspace.getActiveFile = vi.fn(() => null);
		a.view.setLayout("kanban");
		expect(a.select().value).toBe("status");
		expect(a.colKeys()).toContain("status:draft");

		// Back in the book: its grouping returns.
		a.h.app.workspace.getActiveFile = vi.fn(() => a.book);
		a.view.setLayout("kanban");
		expect(a.select().value).toBe("act");
		expect(a.colKeys()).toContain("new");
		expect(a.colKeys()).not.toContain("status:draft");
	});
});

// ---------------------------------------------------------------------------
// BoardContext: entity columns (ADR-6)
// ---------------------------------------------------------------------------

describe("BoardContext", () => {
	it("characters come from resolveEntityScope: Mara has a column though no scene names her", async () => {
		const a = await openAnvil(new Map([[`book:${BOOK}`, "pov"]]));
		expect(a.colKeys()).toEqual(["pov:Mara Stoneway", "none"]);
	});

	it.each([
		["status", []],
		["act", []],
		["chapter", []],
		["pov", ["character"]],
		["location", ["location"]],
	] as const)("under %s, a render resolves only the entities its columns need", async (groupBy, kinds) => {
		const a = await openAnvil(new Map([[`book:${BOOK}`, groupBy]]));
		const calls = vi.mocked(resolveEntityScope);
		calls.mockClear();
		a.view.setLayout("kanban");
		expect(calls.mock.calls.map((c) => c[3])).toEqual(kinds);
	});

	it("locations come from resolveEntityScope: the Harbor has a column though no scene names it", async () => {
		const a = await openAnvil(new Map([[`book:${BOOK}`, "location"]]));
		expect(a.colKeys()).toEqual(["location:Harbor", "none"]);
	});
});

// ---------------------------------------------------------------------------
// "New chapter" (ADR-4, PRD/F4 AC-2)
// ---------------------------------------------------------------------------

describe("New chapter", () => {
	async function onChapterBoard(): Promise<Anvil> {
		return openAnvil(new Map([[`book:${BOOK}`, "chapter"]]));
	}

	it("a drop opens the dialog prefilled with max + 1 and writes nothing yet", async () => {
		const a = await onChapterBoard();
		const before = fmWrites(a.h);
		drag(a.card(S4), a.col("new"));
		await vi.runAllTimersAsync();
		expect(dialog().input.value).toBe("3");
		expect(dialog().el.textContent).toContain("Move “Scene 4” to a new chapter.");
		expect(fmWrites(a.h)).toBe(before);
	});

	it("existing holds raw chapter values: typing 2 says it exists", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		dialog().type("2");
		expect(dialog().hint()).toBe("Chapter 2 already exists. The scene joins it.");
		expect(dialog().button("Move to chapter 2")).toBeDefined();
	});

	it("Create writes chapter and order (10 in the new, empty column), as one undo step", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		dialog().button("Create").click();
		await vi.advanceTimersByTimeAsync(1);

		expect(a.h.fm(S4).chapter).toBe("3");
		expect(a.h.fm(S4).order).toBe(10);
		expect(a.colKeys()).toEqual(["chapter:1", "chapter:2", "chapter:3", "new", "none"]);
		expect(a.h.journal.peek().undo?.label).toBe("2 changes in Scene 4");

		const o = await a.h.journal.undo();
		expect(o.kind).toBe("applied");
		expect("chapter" in a.h.fm(S4)).toBe(false);
		expect(a.h.fm(S4).order).toBe(35);
	});

	/** Scene 3's order and Scene 4's chapter and order; Scene 2 keeps 10, so it is no change. */
	const STEP_LABEL = "3 changes in 2 notes";

	it("joining an existing chapter places the scene at its end through placeInColumn and renumber; one ↶ reverts all", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		dialog().type("2");
		dialog().button("Move to chapter 2").click();
		// Let the writes land, but stay far below the journal's force-commit timeout: the
		// step must be committed because the view closed its group, not because time ran out.
		await vi.advanceTimersByTimeAsync(1);
		expect(a.h.journal.peek()).toEqual({
			undo: { id: expect.any(String), label: STEP_LABEL, fieldCount: 3, noteCount: 2 },
			redo: null,
		});
		await vi.advanceTimersByTimeAsync(GROUP_TIMEOUT_MS * 2);
		expect(a.h.journal.peek().undo?.label).toBe(STEP_LABEL);

		// Scene 3 has no order, so the end of chapter 2 renumbers: Scene 2 10, Scene 3 20, Scene 4 30.
		expect([a.h.fm(S2).order, a.h.fm(S3).order]).toEqual([10, 20]);
		expect([a.h.fm(S4).chapter, a.h.fm(S4).order]).toEqual(["2", 30]);
		expect(a.h.journal.peek().undo).not.toBeNull();

		const o = await a.h.journal.undo();
		expect(o.kind).toBe("applied");
		expect(a.h.journal.peek().undo).toBeNull();
		expect("order" in a.h.fm(S3)).toBe(false);
		expect("chapter" in a.h.fm(S4)).toBe(false);
		expect(a.h.fm(S4).order).toBe(35);
	});

	it("a failed card write writes no siblings, and the failure is surfaced", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		dialog().type("2");
		// Scene 4's write is refused (e.g. the note went away while the dialog was open).
		const fm = vi.mocked(a.h.app.fileManager.processFrontMatter);
		const real = implOf(fm)!;
		fm.mockImplementation((file: TFile, fn: (fm: Record<string, unknown>) => void, options?: unknown) =>
			file.path === S4 ? Promise.reject(new Error("gone")) : real(file, fn, options));
		dialog().button("Move to chapter 2").click();
		await vi.runAllTimersAsync();

		// Joining chapter 2 would renumber (Scene 3 has no order), but nothing may land.
		expect(a.h.fm(S2).order).toBe(10);
		expect("order" in a.h.fm(S3)).toBe(false);
		expect(Notice._instances).toHaveLength(1);
		expect(a.h.journal.peek().undo).toBeNull();
	});

	it("places the scene by the vault at confirm time, not by the board the dialog opened on", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		dialog().type("2");
		// While the dialog is open, Scene 3 gets an order: chapter 2 now has room at its end.
		a.h.outsideEdit(S3, { order: 50 });
		dialog().button("Move to chapter 2").click();
		await vi.runAllTimersAsync();

		expect([a.h.fm(S4).chapter, a.h.fm(S4).order]).toEqual(["2", 60]);
		expect([a.h.fm(S2).order, a.h.fm(S3).order]).toEqual([10, 50]);
	});

	it("a scene that joined the new chapter while the dialog was open is ordered before the moved one", async () => {
		const a = await onChapterBoard();
		drag(a.card(S4), a.col("new"));
		expect(dialog().input.value).toBe("3");
		// While the dialog is open, Scene 1 moves into chapter 3 at order 40.
		a.h.outsideEdit(S1, { chapter: "3", order: 40 });
		dialog().button("Create").click();
		await vi.runAllTimersAsync();

		expect([a.h.fm(S4).chapter, a.h.fm(S4).order]).toEqual(["3", 50]);
		expect(a.h.fm(S1).order).toBe(40);
	});

	it.each([
		["Cancel", (): void => { dialog().button("Cancel").click(); }],
		["✕ (as Escape)", (): void => { dialog().el.querySelector<HTMLElement>(".modal-close-button")!.click(); }],
	])("%s writes nothing", async (_name, dismiss) => {
		const a = await onChapterBoard();
		const before = fmWrites(a.h);
		drag(a.card(S4), a.col("new"));
		dismiss();
		await vi.runAllTimersAsync();
		expect(document.body.querySelector(".sf-chapter-modal")).toBeNull();
		expect(fmWrites(a.h)).toBe(before);
		expect(a.h.journal.peek().undo).toBeNull();
		expect(a.h.fm(S4)).toMatchObject(NOTES[S4]!);
		expect("chapter" in a.h.fm(S4)).toBe(false);
	});
});

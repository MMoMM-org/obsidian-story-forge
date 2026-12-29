/**
 * AnvilView.layout.test.ts — the Anvil as the layout host for the Board (spec 021 T5.1).
 *
 * The REAL journal, writer and recorder run (journalHarness), so `teardownAndCheckUntouched`
 * proves no layout action wrote a note (F9-1). The `layouts` options stand in for main.ts: a
 * plain record behind `get` and a spied `set`. Every entry point — panel, header chevron, strip,
 * header menu, chip — is driven through its own DOM.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-5.md — T5.1
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Primary Flow, Error Handling
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C1, C2a, C3, C6, C7a
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	Menu,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTagCache,
	type App,
	type TFile,
} from "../__mocks__/obsidian";
import { AnvilView, type AnvilViewOpts } from "anvil/AnvilView";
import { DEBOUNCE_MS } from "pluginConstants";
import type { BoardGroupBy } from "workspace/boardGrouping";
import { ANNOUNCE, MENU_TEXT } from "workspace/layoutViews";
import type { ViewLayouts } from "workspace/viewLayout";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// ---------------------------------------------------------------------------
// Fixture: a book; Status columns idea…final + "No status"; Acts 1–3.
//   outline: Scene 1 (act 1), Scene 2 (act 2)   draft: Scene 3 (act 2), Scene 4 (act 3)
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const SCOPE = `book:${BOOK}`;
const scenePath = (n: number): string => `30 Scenes/Scene ${n}.md`;

const scene = (n: number, status: string, act: number): Record<string, unknown> =>
	({ type: "scene", title: `Scene ${n}`, status, act, order: n * 10 });

const NOTES = {
	[BOOK]: {},
	[scenePath(1)]: scene(1, "outline", 1),
	[scenePath(2)]: scene(2, "outline", 2),
	[scenePath(3)]: scene(3, "draft", 2),
	[scenePath(4)]: scene(4, "draft", 3),
};

const STATUS_KEYS = ["idea", "outline", "draft", "revised", "done", "final"].map((s) => `status:${s}`);

function wireMetadata(app: App, paths: readonly string[]): TFile {
	const files = paths.map((p) => app.vault.getFileByPath(p)!);
	const book = files.find((f) => f.path === BOOK)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		if (f.path === BOOK) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")], frontmatter });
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
	return book;
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

/** The `layouts` options' backing record: `get` reads it, `set` replaces it (main.ts stand-in). */
interface Store {
	record: ViewLayouts;
	readonly set: ReturnType<typeof vi.fn<(next: ViewLayouts) => void>>;
}

function store(initial: ViewLayouts = {}): Store {
	const s: Store = {
		record: initial,
		set: vi.fn((next: ViewLayouts): void => { s.record = next; }),
	};
	return s;
}

interface Anvil {
	readonly h: Harness;
	readonly view: AnvilView;
	readonly book: TFile;
	button(): HTMLButtonElement;
	pick(groupBy: BoardGroupBy): void;
	/** Drawn columns and strips, in order. */
	colKeys(): string[];
	col(key: string): HTMLElement;
	panel(): HTMLElement | null;
	row(key: string): HTMLElement;
	check(key: string): HTMLInputElement;
	uncheck(key: string): void;
	live(): string;
	chip(): HTMLButtonElement | null;
	boardEl(): Element | null;
}

const opened: AnvilView[] = [];

async function openAnvil(layouts?: Store): Promise<Anvil> {
	const h = setup(NOTES);
	const book = wireMetadata(h.app, Object.keys(NOTES));
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const groupBy = new Map<string, BoardGroupBy>();
	const opts: AnvilViewOpts = {
		editor: { getDock: () => "bottom" },
		undo: h.journal,
		board: {
			getGroupBy: (k) => groupBy.get(k) ?? "status",
			onGroupByChange: (k, g) => void groupBy.set(k, g),
		},
		...(layouts ? { layouts: { get: () => layouts.record, set: layouts.set } } : {}),
	};
	const view = new AnvilView(leaf, opts);
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout("kanban");
	const ce = view.contentEl;
	const q = <T extends Element>(sel: string): T => {
		const el = ce.querySelector<T>(sel);
		if (!el) throw new Error(`no ${sel}`);
		return el;
	};
	const row = (key: string): HTMLElement => {
		const el = [...ce.querySelectorAll<HTMLElement>(".sf-lp-row")].find((r) => r.getAttribute("data-key") === key);
		if (!el) throw new Error(`no panel row ${key}`);
		return el;
	};
	const check = (key: string): HTMLInputElement => row(key).querySelector<HTMLInputElement>("input.sf-lp-check")!;
	return {
		h,
		view,
		book,
		button: () => q<HTMLButtonElement>(".sf-ws-head .sf-ws-kbbar button.sf-ws-layout-btn"),
		pick: (g) => {
			const s = q<HTMLSelectElement>(".sf-ws-kbbar select");
			s.value = g;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		},
		colKeys: () => [...ce.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		col: (key) => {
			const el = [...ce.querySelectorAll<HTMLElement>(".sf-kb-col")].find((c) => c.getAttribute("data-sf-col-key") === key);
			if (!el) throw new Error(`no column ${key}`);
			return el;
		},
		panel: () => ce.querySelector<HTMLElement>(".sf-lp"),
		row,
		check,
		uncheck: (key) => {
			const c = check(key);
			c.focus();
			c.checked = false;
			c.dispatchEvent(new Event("change", { bubbles: true }));
		},
		live: () => ce.querySelector(".sf-ws-live")?.textContent ?? "",
		chip: () => ce.querySelector<HTMLButtonElement>(".sf-kb-hidden-chip"),
		boardEl: () => ce.querySelector(".sf-kb-board"),
	};
}

const fmWrites = (h: Harness): number => vi.mocked(h.app.fileManager.processFrontMatter).mock.calls.length;

/** The layout of the book scope, as the record stores it. */
const bookRecord = (byGrouping: Record<string, unknown>): ViewLayouts => ({ board: { [SCOPE]: byGrouping } }) as ViewLayouts;

beforeEach(() => {
	vi.useFakeTimers();
	Notice._reset();
});

afterEach(async () => {
	for (const view of opened.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	vi.useRealTimers();
	teardownAndCheckUntouched();
});

// ---------------------------------------------------------------------------
// The Columns button (F1-1, F5-1, C1)
// ---------------------------------------------------------------------------

describe("the Columns button", () => {
	it("is a native button right after Group by, labelled from buttonText", async () => {
		const a = await openAnvil(store());
		const button = a.button();
		const select = a.view.contentEl.querySelector(".sf-ws-kbbar select")!;
		expect(select.nextElementSibling).toBe(button);
		expect(button.tagName).toBe("BUTTON");
		expect(button.textContent).toBe("Columns");
		expect(button.getAttribute("aria-label")).toBe("Columns");
		expect(button.getAttribute("aria-expanded")).toBe("false");
	});

	it("counts hidden columns in its text and accessible name (C3)", async () => {
		const a = await openAnvil(store(bookRecord({ status: { hidden: ["status:outline", "status:final"] } })));
		expect(a.button().textContent).toBe("Columns · 2 hidden");
		expect(a.button().getAttribute("aria-label")).toBe("Columns, 2 hidden");
	});

	it("opens the panel with the Board's columns and moves focus to the first checkbox (C2a)", async () => {
		const a = await openAnvil(store());
		a.button().click();
		const panel = a.panel();
		expect(panel).not.toBeNull();
		expect(panel!.querySelector(".sf-lp-title")?.textContent).toBe("Board columns");
		const keys = [...panel!.querySelectorAll(".sf-lp-row")].map((r) => r.getAttribute("data-key"));
		expect(keys).toEqual([...STATUS_KEYS, "none"]);
		expect(document.activeElement).toBe(a.check("status:idea"));
		expect(a.button().getAttribute("aria-expanded")).toBe("true");
	});

	it("closes the panel when activated again", async () => {
		const a = await openAnvil(store());
		a.button().click();
		a.button().click();
		expect(a.panel()).toBeNull();
		expect(a.button().getAttribute("aria-expanded")).toBe("false");
	});
});

// ---------------------------------------------------------------------------
// Panel actions (F1-4, F1-5, F1-6, F6-1, F6-2)
// ---------------------------------------------------------------------------

describe("panel actions", () => {
	it("a checkbox change saves once, redraws without the column, keeps the panel and focus, announces", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.button().click();
		a.uncheck("status:outline");

		expect(s.set).toHaveBeenCalledTimes(1);
		expect(s.set).toHaveBeenCalledWith(bookRecord({ status: { hidden: ["status:outline"] } }));
		expect(a.colKeys()).not.toContain("status:outline");
		expect(a.panel()).not.toBeNull();
		expect(a.check("status:outline").checked).toBe(false);
		expect(document.activeElement).toBe(a.check("status:outline"));
		expect(a.live()).toBe(ANNOUNCE.hidden("column", "outline", 2));
		expect(a.button().textContent).toBe("Columns · 1 hidden");
	});

	it("ticking a hidden column shows it again and announces it", async () => {
		const s = store(bookRecord({ status: { hidden: ["status:final"] } }));
		const a = await openAnvil(s);
		a.button().click();
		const c = a.check("status:final");
		c.checked = true;
		c.dispatchEvent(new Event("change", { bubbles: true }));
		expect(s.set).toHaveBeenCalledWith({});
		expect(a.colKeys()).toContain("status:final");
		expect(a.live()).toBe(ANNOUNCE.shown("column", "final"));
	});

	it("Show all clears the hidden columns, keeps collapse, announces", async () => {
		const s = store(bookRecord({ status: { hidden: ["status:outline", "status:draft"], collapsed: ["status:idea"] } }));
		const a = await openAnvil(s);
		a.button().click();
		const showAll = a.panel()!.querySelector<HTMLButtonElement>(".sf-lp-show-all")!;
		showAll.focus();
		showAll.click();
		expect(s.set).toHaveBeenCalledTimes(1);
		expect(s.set).toHaveBeenCalledWith(bookRecord({ status: { collapsed: ["status:idea"] } }));
		expect(a.colKeys()).toEqual([...STATUS_KEYS, "none"]);
		expect(a.live()).toBe(ANNOUNCE.allShown("columns"));
		expect(document.activeElement).toBe(a.panel()!.querySelector(".sf-lp-show-all"));
	});

	it("Reset layout clears this grouping only and announces", async () => {
		const s = store(bookRecord({ status: { hidden: ["status:outline"] }, act: { hidden: ["act:1"] } }));
		const a = await openAnvil(s);
		a.button().click();
		a.panel()!.querySelector<HTMLButtonElement>(".sf-lp-reset")!.click();
		expect(s.set).toHaveBeenCalledWith(bookRecord({ act: { hidden: ["act:1"] } }));
		expect(a.colKeys()).toContain("status:outline");
		expect(a.live()).toBe(ANNOUNCE.reset());
	});

	it("a move button reorders, announces the new position and keeps focus (Act grouping, C6)", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.pick("act");
		a.button().click();
		const down = a.row("act:1").querySelector<HTMLButtonElement>(".sf-lp-down")!;
		down.focus();
		down.click();
		expect(s.set).toHaveBeenCalledWith(bookRecord({ act: { order: ["act:2", "act:1", "act:3"] } }));
		expect(a.colKeys()).toEqual(["act:2", "act:1", "act:3", "new", "none"]);
		const label = a.row("act:1").querySelector(".sf-lp-label")!.textContent!;
		expect(a.live()).toBe(ANNOUNCE.moved(label, 2, 3));
		expect(document.activeElement).toBe(a.row("act:1").querySelector(".sf-lp-down"));
	});

	it("Alt+ArrowUp on a row moves like the button and keeps focus (F6-2)", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.pick("act");
		a.button().click();
		const c = a.check("act:3");
		c.focus();
		c.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true }));
		expect(a.colKeys()).toEqual(["act:1", "act:3", "act:2", "new", "none"]);
		const label = a.row("act:3").querySelector(".sf-lp-label")!.textContent!;
		expect(a.live()).toBe(ANNOUNCE.moved(label, 2, 3));
		expect(document.activeElement).toBe(a.check("act:3"));
	});

	it("writes no note and leaves the undo journal alone (F9-1)", async () => {
		const a = await openAnvil(store());
		const before = fmWrites(a.h);
		a.button().click();
		a.uncheck("status:outline");
		a.panel()!.querySelector<HTMLButtonElement>(".sf-lp-show-all")!.click();
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(before);
		expect(a.h.journal.peek().undo).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// The last-visible rule from fresh state (F1-8, SDD Error Handling)
// ---------------------------------------------------------------------------

describe("the last-visible rule", () => {
	it("refuses a hide when another writer hid every other column since the render", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.button().click();
		// Another window hides every column but draft; this Anvil has not redrawn.
		s.record = bookRecord({ status: { hidden: STATUS_KEYS.filter((k) => k !== "status:draft") } });
		const board = a.boardEl();

		a.uncheck("status:draft");

		expect(s.set).not.toHaveBeenCalled();
		expect(a.boardEl()).toBe(board);
		expect(a.live()).toBe(ANNOUNCE.lastVisible());
	});
});

// ---------------------------------------------------------------------------
// Board entry points: chevron, strip, header menu, chip (F7-2, F11-1, F5-2)
// ---------------------------------------------------------------------------

/** Opens a column's "…" menu and returns the shown Menu. */
function openMenu(a: Anvil, key: string): Menu {
	const show = vi.spyOn(Menu.prototype, "showAtPosition");
	a.col(key).querySelector<HTMLButtonElement>(".sf-kb-col-tool--menu")!.click();
	const menu = show.mock.instances.at(-1) as unknown as Menu;
	show.mockRestore();
	return menu;
}

function runItem(menu: Menu, title: string): void {
	const entry = menu._items.find((i) => i.title === title);
	if (!entry?.onClickFn) throw new Error(`no menu item ${title}`);
	entry.onClickFn(new MouseEvent("click"));
}

describe("Board entry points", () => {
	it("the header chevron collapses a column into a strip, and the strip expands it", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.col("status:draft").querySelector<HTMLButtonElement>(".sf-kb-col-tool--collapse")!.click();
		expect(s.set).toHaveBeenLastCalledWith(bookRecord({ status: { collapsed: ["status:draft"] } }));
		expect(a.col("status:draft").classList.contains("sf-kb-col--collapsed")).toBe(true);
		expect(a.live()).toBe(ANNOUNCE.collapsed("draft"));

		a.col("status:draft").click();
		expect(s.set).toHaveBeenLastCalledWith({});
		expect(a.col("status:draft").classList.contains("sf-kb-col--collapsed")).toBe(false);
		expect(a.live()).toBe(ANNOUNCE.expanded("draft"));
	});

	it("the header menu's Hide hides the column", async () => {
		const s = store();
		const a = await openAnvil(s);
		runItem(openMenu(a, "status:outline"), MENU_TEXT.hide);
		expect(s.set).toHaveBeenCalledWith(bookRecord({ status: { hidden: ["status:outline"] } }));
		expect(a.colKeys()).not.toContain("status:outline");
		expect(a.live()).toBe(ANNOUNCE.hidden("column", "outline", 2));
	});

	it("the header menu's Move right skips a hidden neighbour", async () => {
		const s = store(bookRecord({ act: { hidden: ["act:2"] } }));
		const a = await openAnvil(s);
		a.pick("act");
		runItem(openMenu(a, "act:1"), MENU_TEXT.moveRight);
		expect(s.set).toHaveBeenCalledWith(bookRecord({ act: { hidden: ["act:2"], order: ["act:3", "act:2", "act:1"] } }));
		expect(a.colKeys()).toEqual(["act:3", "act:1", "new", "none"]);
	});

	it("the chip counts the hidden scenes and opens the panel", async () => {
		const a = await openAnvil(store(bookRecord({ status: { hidden: ["status:draft"] } })));
		expect(a.chip()?.textContent).toContain("1 hidden column, 2 scenes");
		a.chip()!.click();
		expect(a.panel()).not.toBeNull();
		expect(a.button().getAttribute("aria-expanded")).toBe("true");
	});
});

// ---------------------------------------------------------------------------
// Scope and grouping (F4-2, F4-3)
// ---------------------------------------------------------------------------

describe("scope and grouping", () => {
	it("another scope shows the natural Board; switching back restores the first", async () => {
		const a = await openAnvil(store(bookRecord({ status: { hidden: ["status:outline"] } })));
		expect(a.colKeys()).not.toContain("status:outline");

		a.h.app.workspace.getActiveFile = vi.fn(() => null);
		a.view.setLayout("kanban");
		expect(a.colKeys()).toContain("status:outline");
		expect(a.button().textContent).toBe("Columns");

		a.h.app.workspace.getActiveFile = vi.fn(() => a.book);
		a.view.setLayout("kanban");
		expect(a.colKeys()).not.toContain("status:outline");
	});

	it("Status → Act → Status keeps each grouping's layout", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.button().click();
		a.uncheck("status:outline");
		a.pick("act");
		a.button().click();
		a.uncheck("act:1");
		a.pick("status");
		expect(a.colKeys()).not.toContain("status:outline");
		expect(a.colKeys()).toContain("status:draft");
		a.pick("act");
		expect(a.colKeys()).toEqual(["act:2", "act:3", "new", "none"]);
		expect(s.record).toEqual(bookRecord({ status: { hidden: ["status:outline"] }, act: { hidden: ["act:1"] } }));
	});
});

// ---------------------------------------------------------------------------
// Panel lifecycle (SDD Error Handling: panel anchor gone)
// ---------------------------------------------------------------------------

describe("the panel closes", () => {
	it("when the grouping changes", async () => {
		const a = await openAnvil(store());
		a.button().click();
		a.pick("act");
		expect(a.panel()).toBeNull();
		expect(a.button().getAttribute("aria-expanded")).toBe("false");
	});

	it("when the scope changes", async () => {
		const a = await openAnvil(store());
		a.button().click();
		a.h.app.workspace.getActiveFile = vi.fn(() => null);
		a.view.setLayout("kanban");
		expect(a.panel()).toBeNull();
	});

	it("on a tab switch", async () => {
		const a = await openAnvil(store());
		a.button().click();
		a.view.setLayout("timeline");
		expect(a.panel()).toBeNull();
		expect(a.button().getAttribute("aria-expanded")).toBe("false");
	});

	it("on onClose", async () => {
		const a = await openAnvil(store());
		a.button().click();
		const button = a.button();
		const removed = vi.spyOn(document, "removeEventListener");
		opened.splice(opened.indexOf(a.view), 1);
		await a.view.onClose();
		// The panel's capture pointerdown listener goes with the view, not at the next pointerdown.
		expect(removed).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
		expect(button.getAttribute("aria-expanded")).toBe("false");
		expect(() => document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))).not.toThrow();
	});

	it("stays open and follows a redraw of the same view, scope and grouping", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.button().click();
		s.record = bookRecord({ status: { hidden: ["status:final"] } });
		a.view.setLayout("kanban");
		expect(a.panel()).not.toBeNull();
		expect(a.check("status:final").checked).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// Outside edits (F5-5)
// ---------------------------------------------------------------------------

describe("an outside edit", () => {
	it("moving a scene into a hidden column updates button and chip on the next redraw", async () => {
		const a = await openAnvil(store(bookRecord({ act: { hidden: ["act:4"] } })));
		a.pick("act");
		expect(a.button().textContent).toBe("Columns");
		expect(a.chip()).toBeNull();

		a.h.outsideEdit(scenePath(4), { act: 4 });
		a.h.app.metadataCache._trigger("changed", a.h.app.vault.getFileByPath(scenePath(4)));
		await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 10);

		expect(a.button().textContent).toBe("Columns · 1 hidden");
		expect(a.chip()?.textContent).toContain("1 hidden column, 1 scene");
		expect(a.colKeys()).not.toContain("act:4");
	});
});

// ---------------------------------------------------------------------------
// Without opts.layouts
// ---------------------------------------------------------------------------

describe("without opts.layouts", () => {
	it("keeps the layout in memory for the life of the view", async () => {
		const a = await openAnvil();
		a.button().click();
		a.uncheck("status:outline");
		a.view.setLayout("timeline");
		a.view.setLayout("kanban");
		expect(a.colKeys()).not.toContain("status:outline");

		// A second Anvil starts from its own, empty record.
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = a.h.app;
		const second = new AnvilView(leaf, { editor: { getDock: () => "bottom" } });
		opened.push(second);
		await second.onOpen();
		second.setLayout("kanban");
		const keys = [...second.contentEl.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key"));
		expect(keys).toContain("status:outline");
	});
});

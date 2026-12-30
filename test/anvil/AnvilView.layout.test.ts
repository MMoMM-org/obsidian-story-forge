/**
 * AnvilView.layout.test.ts — the Anvil as the layout host (spec 021 T5.1 Board; T5.2 Timeline,
 * Plotgrid, Plotlines, section collapse, Character lanes).
 *
 * The REAL journal, writer and recorder run (journalHarness), so `teardownAndCheckUntouched`
 * proves no layout action wrote a note (F9-1). The `layouts` options stand in for main.ts: a
 * plain record behind `get` and a spied `set`. Every entry point — panel, header chevron, strip,
 * header menu, chip — is driven through its own DOM.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-5.md — T5.1, T5.2
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Primary Flow, Error Handling
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C1, C2a, C3, C6, C7a, T1a, T1b, P1, P2, P3a
 */

import { readFileSync } from "node:fs";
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
import { AnvilView, type AnvilLayout, type AnvilViewOpts } from "anvil/AnvilView";
import { DEBOUNCE_MS } from "pluginConstants";
import type { BoardGroupBy } from "workspace/boardGrouping";
import { ANNOUNCE, MENU_TEXT } from "workspace/layoutViews";
import type { ViewLayouts } from "workspace/viewLayout";
import { CollapseStore } from "workspace/collapseStore";
import type { SwimlaneKey } from "workspace/workspaceModel";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// ---------------------------------------------------------------------------
// Fixture: a book; Status columns idea…final + "No status"; Acts 1–3.
//   outline: Scene 1 (act 1), Scene 2 (act 2)   draft: Scene 3 (act 2), Scene 4 (act 3)
// Characters (Ada is a note, Ghost is not) and plotlines (Alpha, Beta: no notes, so unresolved):
//   Scene 1: Ada · Alpha   Scene 2: Ada, Ghost · Alpha, Beta   Scene 3: — · Beta   Scene 4: Ghost · —
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const SCOPE = `book:${BOOK}`;
const scenePath = (n: number): string => `30 Scenes/Scene ${n}.md`;

const ADA = "40 Canon/Ada.md";

const scene = (n: number, status: string, act: number, characters: string[], plotlines: string[]): Record<string, unknown> =>
	({ type: "scene", title: `Scene ${n}`, status, act, order: n * 10, characters, plotlines });

const NOTES = {
	[BOOK]: {},
	[ADA]: { type: "character" },
	[scenePath(1)]: scene(1, "outline", 1, ["Ada"], ["Alpha"]),
	[scenePath(2)]: scene(2, "outline", 2, ["Ada", "Ghost"], ["Alpha", "Beta"]),
	[scenePath(3)]: scene(3, "draft", 2, [], ["Beta"]),
	[scenePath(4)]: scene(4, "draft", 3, ["Ghost"], []),
};

/** The frontmatter links a scene's `book`, `characters` and `plotlines` make. */
function sceneLinks(frontmatter: Record<string, unknown>): ReturnType<typeof createMockFrontmatterLink>[] {
	const list = (field: string): ReturnType<typeof createMockFrontmatterLink>[] => {
		const values = frontmatter[field];
		return Array.isArray(values) ? values.map((v, i) => createMockFrontmatterLink(`${field}.${i}`, String(v))) : [];
	};
	return [createMockFrontmatterLink("book", "Book"), ...list("characters"), ...list("plotlines")];
}

const STATUS_KEYS = ["idea", "outline", "draft", "revised", "done", "final"].map((s) => `status:${s}`);

function wireMetadata(app: App, paths: readonly string[]): TFile {
	const files = paths.map((p) => app.vault.getFileByPath(p)!);
	const book = files.find((f) => f.path === BOOK)!;
	const ada = files.find((f) => f.path === ADA)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		if (f.path === BOOK) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")], frontmatter });
		if (f.path === ADA) return createMockCachedMetadata({ tags: [createMockTagCache("#canon/character")], frontmatter });
		return createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter,
			frontmatterLinks: sceneLinks(frontmatter ?? {}),
		});
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => (l === "Book" ? book : l === "Ada" ? ada : null));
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
	/** The swimlane key per scope, as main.ts would keep it; the spy sees every choice. */
	readonly swimlaneBy: Map<string, SwimlaneKey>;
	readonly onSwimlaneByChange: ReturnType<typeof vi.fn<(scope: string, key: SwimlaneKey) => void>>;
	readonly groupBy: Map<string, BoardGroupBy>;
	/** The layout button in a bar (`tl`, `kb`, `pg`, `pl`), or null when none is drawn there. */
	barButton(bar: "tl" | "kb" | "pg" | "pl"): HTMLButtonElement | null;
	bar(bar: "tl" | "kb" | "pg" | "pl"): HTMLElement;
	/** Clicks Rail or Swimlane. */
	mode(mode: "rail" | "swimlane"): void;
	swimPick(key: SwimlaneKey): void;
	laneHeads(): string[];
	pgCols(): string[];
	/** The section heads drawn (Rail acts, Plotlines groups): key → expanded. */
	sections(): Record<string, boolean>;
	toggleSection(key: string): void;
}

const opened: AnvilView[] = [];

/** Shared by a reopen: the same notes, the same saved view settings (main.ts keeps them across). */
interface Reopen {
	h: Harness;
	book: TFile;
	swimlaneBy: Map<string, SwimlaneKey>;
	groupBy: Map<string, BoardGroupBy>;
}

async function openAnvil(layouts?: Store, tab: AnvilLayout = "kanban", reopen?: Reopen): Promise<Anvil> {
	const h = reopen?.h ?? setup(NOTES);
	const book = reopen?.book ?? wireMetadata(h.app, Object.keys(NOTES));
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const groupBy = reopen?.groupBy ?? new Map<string, BoardGroupBy>();
	const swimlaneBy = reopen?.swimlaneBy ?? new Map<string, SwimlaneKey>();
	const onSwimlaneByChange = vi.fn((k: string, key: SwimlaneKey): void => void swimlaneBy.set(k, key));
	const opts: AnvilViewOpts = {
		editor: { getDock: () => "bottom" },
		undo: h.journal,
		board: {
			getGroupBy: (k) => groupBy.get(k) ?? "status",
			onGroupByChange: (k, g) => void groupBy.set(k, g),
		},
		timeline: { getSwimlaneBy: (k) => swimlaneBy.get(k) ?? "plotline", onSwimlaneByChange },
		...(layouts ? { layouts: { get: () => layouts.record, set: layouts.set } } : {}),
	};
	const view = new AnvilView(leaf, opts);
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout(tab);
	const ce = view.contentEl;
	const click = (el: Element | null): void => {
		if (!el) throw new Error("nothing to click");
		el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	};
	const sectionHead = (key: string): HTMLElement => {
		const el = ce.querySelector<HTMLElement>(`.sf-ws-body .sf-sec-head[data-sf-group-key="${key}"]`);
		if (!el) throw new Error(`no section ${key}`);
		return el;
	};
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
		swimlaneBy,
		onSwimlaneByChange,
		groupBy,
		barButton: (bar) => ce.querySelector<HTMLButtonElement>(`.sf-ws-head .sf-ws-${bar}bar button.sf-ws-layout-btn`),
		bar: (bar) => q<HTMLElement>(`.sf-ws-head .sf-ws-${bar}bar`),
		mode: (m) => { click(ce.querySelector(`[data-ws-tlmode="${m}"]`)); },
		swimPick: (key) => {
			const s = q<HTMLSelectElement>(".sf-ws-tlbar select");
			s.value = key;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		},
		laneHeads: () => [...ce.querySelectorAll(".sf-sw-lanehead")].map((e) => e.textContent ?? ""),
		pgCols: () => [...ce.querySelectorAll("[data-sf-plotline-col]")].map((e) => e.getAttribute("data-sf-plotline-col") ?? ""),
		sections: () => Object.fromEntries(
			[...ce.querySelectorAll(".sf-ws-body .sf-sec-head[data-sf-group-key]")]
				.map((e) => [e.getAttribute("data-sf-group-key") ?? "", e.getAttribute("aria-expanded") === "true"]),
		),
		toggleSection: (key) => { click(sectionHead(key)); },
	};
}

/** The same notes and view settings, opened in a second Anvil (a close and reopen). */
const reopenOf = (a: Anvil): Reopen => ({ h: a.h, book: a.book, swimlaneBy: a.swimlaneBy, groupBy: a.groupBy });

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

	// #150: the redraw replaces the activated control, so focus moves to its successor.
	it("focus follows the column: chevron → its strip, strip → the column's chevron", async () => {
		const s = store();
		const a = await openAnvil(s);
		const chevron = a.col("status:draft").querySelector<HTMLButtonElement>(".sf-kb-col-tool--collapse")!;
		chevron.focus();
		chevron.click();
		expect(document.activeElement).toBe(a.col("status:draft"));
		expect(a.col("status:draft").classList.contains("sf-kb-col--collapsed")).toBe(true);

		a.col("status:draft").click();
		expect(document.activeElement).toBe(a.col("status:draft").querySelector(".sf-kb-col-tool--collapse"));
	});

	it("the header menu's Collapse also lands focus on the strip", async () => {
		const s = store();
		const a = await openAnvil(s);
		runItem(openMenu(a, "status:idea"), MENU_TEXT.collapse);
		expect(document.activeElement).toBe(a.col("status:idea"));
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

// ===========================================================================
// T5.2 — Timeline, Plotgrid and Plotlines; section collapse; Character lanes
// ===========================================================================

/** The layout of the book scope under one view, as the record stores it. */
const viewRecord = (view: "timeline" | "plotgrid" | "plotlines" | "board", byGrouping: Record<string, unknown>): ViewLayouts =>
	({ [view]: { [SCOPE]: byGrouping } }) as ViewLayouts;

/** An Anvil on the Timeline in Swimlane mode, lanes by `key`. */
async function swimlane(s: Store, key: SwimlaneKey): Promise<Anvil> {
	const a = await openAnvil(s, "timeline");
	a.mode("swimlane");
	a.swimPick(key);
	return a;
}

describe("the swimlane picker (F8-1)", () => {
	it("lists POV, Location, Plotline and Character, in SWIMLANE_KEYS order", async () => {
		const a = await openAnvil(store(), "timeline");
		const options = [...a.bar("tl").querySelectorAll<HTMLOptionElement>("select option")];
		expect(options.map((o) => o.value)).toEqual(["pov", "location", "plotline", "character"]);
		expect(options.map((o) => o.textContent)).toEqual(["POV", "Location", "Plotline", "Character"]);
	});

	it("is named by a visible \"Group swimlanes by\" label between the mode toggle and the select (T1a)", async () => {
		const a = await openAnvil(store(), "timeline");
		a.mode("swimlane");
		const label = a.bar("tl").querySelector<HTMLElement>(".sf-ws-tlkey-label");
		const select = a.bar("tl").querySelector("select")!;
		expect(label?.textContent).toBe("Group swimlanes by");
		expect(label?.previousElementSibling?.classList.contains("sf-ws-tlmode")).toBe(true);
		expect(label?.nextElementSibling).toBe(select);
		expect(label?.classList.contains("sf-ws-tlkey-label--disabled")).toBe(false);
		expect(label?.id).not.toBe("");
		expect(select.getAttribute("aria-labelledby")).toBe(label?.id);
		expect(select.hasAttribute("aria-label")).toBe(false);
	});

	it("dims the label with the select in Rail mode, and keeps both drawn (T1b)", async () => {
		const a = await openAnvil(store(), "timeline");
		const label = a.bar("tl").querySelector<HTMLElement>(".sf-ws-tlkey-label");
		expect(label?.textContent).toBe("Group swimlanes by");
		expect(label?.classList.contains("sf-ws-tlkey-label--disabled")).toBe(true);
		expect(a.bar("tl").querySelector("select")?.classList.contains("sf-ws-tlkey-select--disabled")).toBe(true);
		const css = readFileSync("styles.css", "utf8");
		expect(css).toMatch(/\.sf-ws-tlkey-label--disabled\s*\{\s*opacity: 0\.5;/);
	});

	it("gives each Anvil its own label id", async () => {
		const a = await openAnvil(store(), "timeline");
		const b = await openAnvil(store(), "timeline", reopenOf(a));
		const id = (x: Anvil): string | undefined => x.bar("tl").querySelector(".sf-ws-tlkey-label")?.id;
		expect(id(a)).not.toBe(id(b));
	});

	it("choosing Character stores it for the scope and draws Character lanes", async () => {
		const a = await swimlane(store(), "character");
		expect(a.onSwimlaneByChange).toHaveBeenLastCalledWith(SCOPE, "character");
		expect(a.laneHeads()).toEqual(["Ada", "Ghost", "No characters"]);
	});

	it("draws a hidden Character lane nowhere and keeps every scene row", async () => {
		const s = store(viewRecord("timeline", { character: { hidden: ["character:Ada"] } }));
		const a = await swimlane(s, "character");
		expect(a.laneHeads()).toEqual(["Ghost", "No characters"]);
		expect(a.view.contentEl.querySelectorAll(".sf-sw-seq")).toHaveLength(4);
		expect(a.barButton("tl")?.textContent).toBe("Lanes · 1 hidden");
	});
});

describe("the Lanes button (F1-1, F1-9)", () => {
	it("is drawn after the picker in Swimlane mode, and not at all in Rail mode (T1b)", async () => {
		const a = await openAnvil(store(), "timeline");
		expect(a.barButton("tl")).toBeNull();
		a.mode("swimlane");
		const button = a.barButton("tl");
		expect(button?.textContent).toBe("Lanes");
		expect(a.bar("tl").querySelector("select")?.nextElementSibling).toBe(button);
		a.mode("rail");
		expect(a.barButton("tl")).toBeNull();
	});

	it("opens the Timeline lanes panel for the scope and key", async () => {
		const a = await swimlane(store(), "character");
		a.barButton("tl")!.click();
		expect(a.panel()?.querySelector(".sf-lp-title")?.textContent).toBe("Timeline lanes");
		const keys = [...a.panel()!.querySelectorAll(".sf-lp-row")].map((r) => r.getAttribute("data-key"));
		expect(keys).toEqual(["character:Ada", "unresolved:Ghost", "neutral"]);
	});

	it("closes its panel when the mode goes to Rail", async () => {
		const a = await swimlane(store(), "character");
		a.barButton("tl")!.click();
		a.mode("rail");
		expect(a.panel()).toBeNull();
	});
});

describe("lane choices are kept (F4-3, F8-5)", () => {
	it("Rail → Swimlane → Rail → Swimlane keeps the key and its lanes, and the mode switch writes nothing", async () => {
		const s = store();
		const a = await swimlane(s, "character");
		a.barButton("tl")!.click();
		a.uncheck("character:Ada");
		const writes = s.set.mock.calls.length;
		const choices = a.onSwimlaneByChange.mock.calls.length;

		a.mode("rail");
		a.mode("swimlane");
		a.mode("rail");
		a.mode("swimlane");

		expect(s.set).toHaveBeenCalledTimes(writes);
		expect(a.onSwimlaneByChange).toHaveBeenCalledTimes(choices);
		expect(a.bar("tl").querySelector("select")?.value).toBe("character");
		expect(a.laneHeads()).toEqual(["Ghost", "No characters"]);
		expect(s.record).toEqual(viewRecord("timeline", { character: { hidden: ["character:Ada"] } }));
	});

	it("each swimlane key has its own layout", async () => {
		const s = store();
		const a = await swimlane(s, "character");
		a.barButton("tl")!.click();
		a.uncheck("character:Ada");
		a.swimPick("plotline");
		expect(a.laneHeads()).toEqual(["Alpha", "Beta", "Unassigned"]);
		a.swimPick("character");
		expect(a.laneHeads()).toEqual(["Ghost", "No characters"]);
	});

	it("Reset layout clears the lanes only and keeps the swimlane key and the Board grouping", async () => {
		const s = store({
			...viewRecord("timeline", { character: { hidden: ["character:Ada"] }, plotline: { hidden: ["unresolved:Beta"] } }),
		});
		const a = await swimlane(s, "character");
		a.groupBy.set(SCOPE, "act");
		a.barButton("tl")!.click();
		a.panel()!.querySelector<HTMLButtonElement>(".sf-lp-reset")!.click();
		expect(s.record).toEqual(viewRecord("timeline", { plotline: { hidden: ["unresolved:Beta"] } }));
		expect(a.swimlaneBy.get(SCOPE)).toBe("character");
		expect(a.groupBy.get(SCOPE)).toBe("act");
		expect(a.laneHeads()).toEqual(["Ada", "Ghost", "No characters"]);
	});

	it("Reset all (refreshLayouts on an emptied record) keeps the swimlane key and the Board grouping", async () => {
		const s = store(viewRecord("timeline", { character: { hidden: ["character:Ada"] } }));
		const a = await swimlane(s, "character");
		a.groupBy.set(SCOPE, "act");
		s.record = {};
		a.view.refreshLayouts();
		expect(a.laneHeads()).toEqual(["Ada", "Ghost", "No characters"]);
		expect(a.bar("tl").querySelector("select")?.value).toBe("character");
		expect(a.swimlaneBy.get(SCOPE)).toBe("character");
		expect(a.groupBy.get(SCOPE)).toBe("act");
	});
});

describe("the Plotgrid and Plotlines bars (F1-1, F1-2, F5-4)", () => {
	it("each tab shows its own bar only, by the --hidden class", async () => {
		const a = await openAnvil(store(), "plotgrid");
		const shown = (bar: "tl" | "kb" | "pg" | "pl"): boolean => !a.bar(bar).classList.contains(`sf-ws-${bar}bar--hidden`);
		expect([shown("tl"), shown("kb"), shown("pg"), shown("pl")]).toEqual([false, false, true, false]);
		a.view.setLayout("plotlines");
		expect([shown("tl"), shown("kb"), shown("pg"), shown("pl")]).toEqual([false, false, false, true]);
		a.view.setLayout("codex");
		expect([shown("pg"), shown("pl")]).toEqual([false, false]);
		expect(a.bar("pg").hidden).toBe(false);
		expect(a.bar("pl").hidden).toBe(false);
	});

	it("the Plotgrid's Columns button counts hidden columns only; its rows stay", async () => {
		const a = await openAnvil(store(viewRecord("plotgrid", { plotlines: { hidden: ["unresolved:Beta"] } })), "plotgrid");
		expect(a.barButton("pg")?.textContent).toBe("Columns · 1 hidden");
		expect(a.pgCols()).toEqual(["Alpha"]);
		// Scene 3's only plotline is hidden; its row is still drawn (F5-4), and no note or chip.
		expect(a.view.contentEl.querySelector(".sf-ws-body")?.textContent).toContain("Scene 3");
		expect(a.view.contentEl.querySelector(".sf-ws-body .sf-lp-note")).toBeNull();
	});

	it("the Plotgrid panel hides a column through the record", async () => {
		const s = store();
		const a = await openAnvil(s, "plotgrid");
		a.barButton("pg")!.click();
		expect(a.panel()?.querySelector(".sf-lp-title")?.textContent).toBe("Plotgrid columns");
		a.uncheck("unresolved:Alpha");
		expect(s.record).toEqual(viewRecord("plotgrid", { plotlines: { hidden: ["unresolved:Alpha"] } }));
		expect(a.pgCols()).toEqual(["Beta"]);
	});

	it("the Plotlines Groups button opens its panel and hides a group", async () => {
		const s = store();
		const a = await openAnvil(s, "plotlines");
		expect(a.barButton("pl")?.textContent).toBe("Groups");
		a.barButton("pl")!.click();
		expect(a.panel()?.querySelector(".sf-lp-title")?.textContent).toBe("Plotlines groups");
		a.uncheck("unresolved:Beta");
		expect(s.record).toEqual(viewRecord("plotlines", { groups: { hidden: ["unresolved:Beta"] } }));
		expect(Object.keys(a.sections())).toEqual(["unresolved:Alpha", "unassigned"]);
		expect(a.barButton("pl")?.textContent).toBe("Groups · 1 hidden");
	});

	it("hiding a plotline in the Timeline leaves the Plotgrid and Plotlines unchanged (F4-4)", async () => {
		const s = store();
		const a = await swimlane(s, "plotline");
		a.barButton("tl")!.click();
		a.uncheck("unresolved:Alpha");
		expect(a.laneHeads()).toEqual(["Beta", "Unassigned"]);
		a.view.setLayout("plotgrid");
		expect(a.pgCols()).toEqual(["Alpha", "Beta"]);
		a.view.setLayout("plotlines");
		expect(Object.keys(a.sections())).toContain("unresolved:Alpha");
		expect(s.record).toEqual(viewRecord("timeline", { plotline: { hidden: ["unresolved:Alpha"] } }));
	});

	it("bars wrap at phone width (F10-5)", async () => {
		const a = await openAnvil(store(), "plotgrid");
		for (const bar of ["tl", "kb", "pg", "pl"] as const) expect(a.bar(bar).classList.contains(`sf-ws-${bar}bar`)).toBe(true);
		const css = readFileSync("styles.css", "utf8");
		const rule = /body\.is-mobile \.sf-ws-kbbar,\s*body\.is-mobile \.sf-ws-tlbar,\s*body\.is-mobile \.sf-ws-pgbar,\s*body\.is-mobile \.sf-ws-plbar\s*\{\s*flex-wrap: wrap;/;
		expect(css).toMatch(rule);
	});
});

describe("section collapse in the record (F4-11, F7-9, ADR-5)", () => {
	it("a Rail section toggle writes collapsed of timeline/rail for the scope, and survives a reopen", async () => {
		const s = store();
		const a = await openAnvil(s, "timeline");
		a.toggleSection("act:2");
		expect(s.record).toEqual(viewRecord("timeline", { rail: { collapsed: ["act:2"] } }));
		expect(a.sections()).toEqual({ "act:1": true, "act:2": false, "act:3": true });
		expect(a.live()).toBe(ANNOUNCE.collapsed("Act 2"));

		const b = await openAnvil(s, "timeline", reopenOf(a));
		expect(b.sections()["act:2"]).toBe(false);
		b.toggleSection("act:2");
		expect(s.record).toEqual({});
	});

	it("a Rail collapse is not a hidden lane", async () => {
		const s = store(viewRecord("timeline", { rail: { collapsed: ["act:2"] } }));
		const a = await openAnvil(s, "timeline");
		a.mode("swimlane");
		expect(a.barButton("tl")?.textContent).toBe("Lanes");
		expect(a.laneHeads()).toEqual(["Alpha", "Beta", "Unassigned"]);
	});

	it("a Plotlines section toggle writes collapsed of plotlines/groups, survives a reopen, never counts as hidden", async () => {
		const s = store();
		const a = await openAnvil(s, "plotlines");
		a.toggleSection("unresolved:Alpha");
		expect(s.record).toEqual(viewRecord("plotlines", { groups: { collapsed: ["unresolved:Alpha"] } }));
		expect(a.sections()["unresolved:Alpha"]).toBe(false);
		expect(a.barButton("pl")?.textContent).toBe("Groups");

		const b = await openAnvil(s, "plotlines", reopenOf(a));
		expect(b.sections()["unresolved:Alpha"]).toBe(false);
		b.barButton("pl")!.click();
		expect(b.check("unresolved:Alpha").checked).toBe(true);
	});

	it("collapse is per scope", async () => {
		const s = store(viewRecord("timeline", { rail: { collapsed: ["act:2"] } }));
		const a = await openAnvil(s, "timeline");
		a.h.app.workspace.getActiveFile = vi.fn(() => null);
		a.view.setLayout("timeline");
		expect(Object.values(a.sections()).every((expanded) => expanded)).toBe(true);
	});

	it("Board act:2 and Rail act:2 collapse independently (F7-9)", async () => {
		const s = store();
		const a = await openAnvil(s);
		a.pick("act");
		a.col("act:2").querySelector<HTMLButtonElement>(".sf-kb-col-tool--collapse")!.click();
		a.view.setLayout("timeline");
		expect(a.sections()["act:2"]).toBe(true);
		a.toggleSection("act:1");
		a.view.setLayout("kanban");
		expect(a.col("act:2").classList.contains("sf-kb-col--collapsed")).toBe(true);
		expect(a.col("act:1").classList.contains("sf-kb-col--collapsed")).toBe(false);
		expect(s.record).toEqual({
			board: { [SCOPE]: { act: { collapsed: ["act:2"] } } },
			timeline: { [SCOPE]: { rail: { collapsed: ["act:1"] } } },
		});
	});

	it("the Anvil no longer uses CollapseStore", async () => {
		const toggle = vi.spyOn(CollapseStore.prototype, "toggle");
		const isCollapsed = vi.spyOn(CollapseStore.prototype, "isCollapsed");
		const a = await openAnvil(store(), "timeline");
		a.toggleSection("act:2");
		a.view.setLayout("plotlines");
		a.toggleSection("unassigned");
		expect(toggle).not.toHaveBeenCalled();
		expect(isCollapsed).not.toHaveBeenCalled();
		toggle.mockRestore();
		isCollapsed.mockRestore();
	});

	it("writes no note (F9-1)", async () => {
		const a = await openAnvil(store(), "timeline");
		const before = fmWrites(a.h);
		a.toggleSection("act:2");
		a.view.setLayout("plotlines");
		a.toggleSection("unassigned");
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(before);
	});
});

describe("refreshLayouts", () => {
	it("closes an open panel and redraws from the record", async () => {
		const s = store(viewRecord("plotgrid", { plotlines: { hidden: ["unresolved:Beta"] } }));
		const a = await openAnvil(s, "plotgrid");
		a.barButton("pg")!.click();
		expect(a.panel()).not.toBeNull();
		s.record = {};
		a.view.refreshLayouts();
		expect(a.panel()).toBeNull();
		expect(a.pgCols()).toEqual(["Alpha", "Beta"]);
		expect(a.barButton("pg")?.textContent).toBe("Columns");
		expect(a.barButton("pg")?.getAttribute("aria-expanded")).toBe("false");
	});
});

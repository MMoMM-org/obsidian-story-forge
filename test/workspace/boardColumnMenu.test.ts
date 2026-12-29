/**
 * boardColumnMenu.test.ts — spec 021 Phase 3, T3.3: the Board column header "…" menu.
 *
 * `openColumnMenu(anchor, caps, actions)` builds an Obsidian `Menu` from `ColumnMenuCaps`
 * (three-state Hide: enabled, absent, disabled with the reason in its title) and shows it
 * at the anchor. Built against the repo `Menu` mock, which carries only the members shared
 * with obsidian.d.ts; caps come from the real `boardLayout` + `columnCaps` (mockups C5a–c).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes (boardColumnMenu), ADR-3, Implementation Gotchas (Menu mock)
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-3.md (T3.3)
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu, MenuItem } from "obsidian";
import { createMockTFile, type MenuItemEntry } from "../__mocks__/obsidian";
import { boardModel, type BoardColumn, type BoardGroupBy } from "workspace/boardGrouping";
import { openColumnMenu } from "workspace/boardColumnMenu";
import { MENU_TEXT, boardKey, boardLayout, columnCaps, type ColumnMenuCaps } from "workspace/layoutViews";
import { EMPTY_LAYOUT, type ViewLayout } from "workspace/viewLayout";
import type { SceneRow } from "workspace/workspaceModel";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(title: string, status: string, act: number): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `${title}.md` }),
		title, act, actText: "", chapter: "", order: null, storyDay: null, when: "", status,
		pov: null, location: null, characters: [], plotline: null, plotlines: [],
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

const STAGES = ["idea", "outline", "draft", "revised", "done", "final"];
const rows = () => [row("S1", "idea", 1), row("S2", "outline", 2), row("S3", "draft", 3)];
const columnsFor = (groupBy: BoardGroupBy): BoardColumn[] =>
	boardModel(rows(), groupBy, { statuses: STAGES, characters: [], locations: [] });

function layout(parts: Partial<ViewLayout> = {}): ViewLayout {
	return { order: [], hidden: [], collapsed: [], ...parts };
}

/** Caps exactly as production builds them: boardLayout(...).laid + boardKey(column). */
function capsFor(groupBy: BoardGroupBy, columnKey: string, lay: ViewLayout = EMPTY_LAYOUT): ColumnMenuCaps {
	const laid = boardLayout(columnsFor(groupBy), groupBy, lay, "book:B");
	const column = laid.columns.find((c) => c.key === columnKey);
	if (column === undefined) throw new Error(`no column ${columnKey}`);
	return columnCaps(laid.laid, boardKey(column), lay);
}

const actions = () => ({ hide: vi.fn(), toggleCollapsed: vi.fn(), move: vi.fn() });

function anchorAt(rect: Partial<DOMRect>): HTMLElement {
	const el = document.createElement("button");
	document.body.appendChild(el);
	el.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}), ...rect });
	return el;
}

/** Opens the menu and returns the shown Menu instance (captured from showAtPosition). */
function open(caps: ColumnMenuCaps, acts = actions(), anchor = anchorAt({ left: 10, bottom: 40, width: 24 })) {
	const show = vi.spyOn(Menu.prototype, "showAtPosition");
	openColumnMenu(anchor, caps, acts);
	const menu = show.mock.instances[0] as unknown as Menu & { _items: MenuItemEntry[]; _entries: unknown[] };
	return { menu, show, acts, anchor };
}

const titles = (menu: { _items: MenuItemEntry[] }) => menu._items.map((i) => i.title);
const entry = (menu: { _items: MenuItemEntry[] }, title: string): MenuItemEntry => {
	const found = menu._items.find((i) => i.title === title || (typeof i.title === "string" && i.title.startsWith(`${title} (`)));
	if (found === undefined) throw new Error(`no item ${title}`);
	return found;
};

afterEach(() => {
	vi.restoreAllMocks();
	document.body.innerHTML = "";
});

// ---------------------------------------------------------------------------
// Items per column (C5a–c)
// ---------------------------------------------------------------------------

describe("openColumnMenu items", () => {
	it("Status value column: Hide, Collapse; no Move items (C5a)", () => {
		const { menu } = open(capsFor("status", "status:draft"));
		expect(titles(menu)).toEqual(["Hide", "Collapse"]);
		expect(menu._items.every((i) => !i.disabled)).toBe(true);
	});

	it("Act column: Hide, Collapse, Move left, Move right (C5b)", () => {
		const { menu } = open(capsFor("act", "act:2"));
		expect(titles(menu)).toEqual(["Hide", "Collapse", "Move left", "Move right"]);
		expect(menu._items.every((i) => !i.disabled)).toBe(true);
	});

	it("Act column at the ends: Move left / Move right disabled per caps", () => {
		const first = open(capsFor("act", "act:1")).menu;
		expect([entry(first, "Move left").disabled, entry(first, "Move right").disabled]).toEqual([true, false]);
		vi.restoreAllMocks();
		const last = open(capsFor("act", "act:3")).menu;
		expect([entry(last, "Move left").disabled, entry(last, "Move right").disabled]).toEqual([false, true]);
	});

	it("fixed 'No status': Collapse only, no Hide (C5c, P7)", () => {
		const { menu } = open(capsFor("status", "none"));
		expect(titles(menu)).toEqual(["Collapse"]);
	});

	it("a collapsed column shows Expand", () => {
		const { menu } = open(capsFor("act", "act:2", layout({ collapsed: ["act:2"] })));
		expect(titles(menu)).toEqual(["Hide", "Expand", "Move left", "Move right"]);
	});

	it("the last shown column's Hide is disabled with the reason in its title (F1-8)", () => {
		const hidden = ["status:idea", "status:outline", "status:revised", "status:done", "status:final"];
		const { menu } = open(capsFor("status", "status:draft", layout({ hidden })));
		expect(titles(menu)).toEqual(["Hide (at least one stays visible)", "Collapse"]);
		expect(entry(menu, "Hide").disabled).toBe(true);
	});

	it("a column that cannot collapse gets no Collapse item", () => {
		const caps: ColumnMenuCaps = { canHide: true, canCollapse: false, collapsed: false, canMoveLeft: true, canMoveRight: true, showMove: true };
		expect(titles(open(caps).menu)).toEqual(["Hide", "Move left", "Move right"]);
	});

	it("uses the item texts from layoutViews", () => {
		expect(MENU_TEXT).toEqual({ hide: "Hide", collapse: "Collapse", expand: "Expand", moveLeft: "Move left", moveRight: "Move right" });
	});
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

describe("openColumnMenu actions", () => {
	it("each enabled item's onClick calls its action", () => {
		const { menu, acts } = open(capsFor("act", "act:2"));
		const click = (title: string) => entry(menu, title).onClickFn?.(new MouseEvent("click"));
		click("Hide");
		expect(acts.hide).toHaveBeenCalledTimes(1);
		click("Collapse");
		expect(acts.toggleCollapsed).toHaveBeenCalledTimes(1);
		click("Move left");
		expect(acts.move).toHaveBeenLastCalledWith(-1);
		click("Move right");
		expect(acts.move).toHaveBeenLastCalledWith(1);
		expect(acts.move).toHaveBeenCalledTimes(2);
	});

	it("Expand also calls toggleCollapsed", () => {
		const { menu, acts } = open(capsFor("act", "act:2", layout({ collapsed: ["act:2"] })));
		entry(menu, "Expand").onClickFn?.(new MouseEvent("click"));
		expect(acts.toggleCollapsed).toHaveBeenCalledTimes(1);
	});

	it("disabled items carry no action", () => {
		const hidden = ["status:idea", "status:outline", "status:revised", "status:done", "status:final"];
		const { menu } = open(capsFor("status", "status:draft", layout({ hidden })));
		expect(entry(menu, "Hide").onClickFn).toBeUndefined();
		vi.restoreAllMocks();
		const first = open(capsFor("act", "act:1")).menu;
		expect(entry(first, "Move left").onClickFn).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Showing, shared API only
// ---------------------------------------------------------------------------

describe("openColumnMenu showing", () => {
	it("shows at the anchor's rect, in the anchor's document", () => {
		const { show, anchor } = open(capsFor("act", "act:2"), actions(), anchorAt({ left: 12, bottom: 48, width: 20 }));
		expect(show).toHaveBeenCalledTimes(1);
		expect(show).toHaveBeenCalledWith({ x: 12, y: 48, width: 20 }, anchor.ownerDocument);
	});

	it("uses only Menu/MenuItem members shared with obsidian.d.ts", () => {
		expect("setChecked" in MenuItem.prototype).toBe(false);
		const { menu } = open(capsFor("act", "act:2"));
		expect(menu.addItem).toHaveBeenCalledTimes(4);
		expect(menu.addSeparator).not.toHaveBeenCalled();
		for (const i of menu._items) expect(i.item.setTitle).toHaveBeenCalledTimes(1);
	});
});

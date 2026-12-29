/**
 * layoutViews.test.ts — spec 021 Phase 2, T2.2: the Board adapter, the panel model, the
 * header-menu caps and every layout text.
 *
 * `boardLayout` lays the Board's columns out with `applyLayout` (keys from `boardKey`,
 * `reorderable` from `canReorder`), keeps every column in the array with `hidden` and
 * `collapsed` flags, and builds the panel rows whose flags come from `setHidden` and
 * `moveItem` refusing a change. Fixtures follow the SDD traced walkthroughs (W1, W4, W5).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples (Board adapter), Runtime View W1/W4/W5, Complex Logic (counts, texts), Implementation Gotchas
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-2.md (T2.2)
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import { boardModel, type BoardColumn, type BoardGroupBy } from "workspace/boardGrouping";
import {
	ANNOUNCE,
	PANEL_TEXT,
	boardKey,
	boardLayout,
	buttonText,
	chipText,
	columnCaps,
	noteText,
	type PanelItem,
} from "workspace/layoutViews";
import { EMPTY_LAYOUT, moveItem, type ViewLayout } from "workspace/viewLayout";
import type { Link, SceneRow } from "workspace/workspaceModel";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ basename: o.title, path: `${o.title}.md` }),
		title: o.title,
		act: o.act ?? null,
		actText: o.actText ?? "",
		chapter: o.chapter ?? "",
		order: o.order ?? null,
		storyDay: o.storyDay ?? null,
		when: o.when ?? "",
		status: o.status ?? "",
		pov: o.pov ?? null,
		location: o.location ?? null,
		characters: o.characters ?? [],
		plotline: o.plotline ?? null,
		plotlines: o.plotlines ?? [],
		beat: o.beat ?? "",
		beatName: o.beatName ?? "",
		beatPath: o.beatPath ?? "",
		wordcount: o.wordcount ?? null,
		subtitle: o.subtitle ?? "",
	};
}

const STAGES = ["idea", "outline", "draft", "revised", "done", "final"];
const ctx = (statuses: readonly string[] = STAGES) => ({ statuses, characters: [] as Link[], locations: [] as Link[] });

/** SDD "Common data": S1 idea, S2 S3 outline, S4 draft, S5 final, S6 no status. */
function wRows(): SceneRow[] {
	return [
		row({ title: "S1", status: "idea", act: 1 }),
		row({ title: "S2", status: "outline", act: 1 }),
		row({ title: "S3", status: "outline", act: 2 }),
		row({ title: "S4", status: "draft", act: 3 }),
		row({ title: "S5", status: "final", act: 4 }),
		row({ title: "S6" }),
	];
}

const statusColumns = (rows = wRows(), statuses: readonly string[] = STAGES) => boardModel(rows, "status", ctx(statuses));
const actColumns = () => boardModel(wRows(), "act", ctx());

function layout(parts: Partial<ViewLayout> = {}): ViewLayout {
	return { order: [], hidden: [], collapsed: [], ...parts };
}

const rowOf = (items: PanelItem[], key: string): PanelItem => {
	const found = items.find((i) => i.key === key);
	if (found === undefined) throw new Error(`no row ${key}`);
	return found;
};

/** The Laid production builds: boardLayout(...).laid. */
const laidBoard = (columns: BoardColumn[], groupBy: BoardGroupBy, lay: ViewLayout) =>
	boardLayout(columns, groupBy, lay, "book:B").laid;

// ---------------------------------------------------------------------------
// boardKey
// ---------------------------------------------------------------------------

describe("boardKey", () => {
	it("prefixes a column of role unknown with unknown:", () => {
		const [unknown] = statusColumns([row({ title: "X", status: "outline" })], ["idea"]).filter((c) => c.role === "unknown");
		expect(unknown?.key).toBe("status:outline");
		expect(boardKey(unknown as BoardColumn)).toBe("unknown:status:outline");
	});

	it("returns the column key for every other role", () => {
		expect(actColumns().map(boardKey)).toEqual(["act:1", "act:2", "act:3", "act:4", "new", "none"]);
	});
});

// ---------------------------------------------------------------------------
// boardLayout — columns
// ---------------------------------------------------------------------------

describe("boardLayout columns", () => {
	it("keeps every column, flagging hidden ones instead of removing them", () => {
		const { columns } = boardLayout(statusColumns(), "status", layout({ hidden: ["status:outline"] }), "book:B");
		expect(columns.map((c) => c.key)).toEqual([
			"status:idea", "status:outline", "status:draft", "status:revised", "status:done", "status:final", "none",
		]);
		expect(columns.filter((c) => c.hidden).map((c) => c.key)).toEqual(["status:outline"]);
		expect(columns.every((c) => c.hidden !== undefined && c.collapsed !== undefined)).toBe(true);
	});

	it("leaves boardModel's columns without layout flags (parity)", () => {
		const model = statusColumns();
		boardLayout(model, "status", layout({ hidden: ["status:idea"], collapsed: ["none"] }), "book:B");
		expect(model.some((c) => "hidden" in c || "collapsed" in c)).toBe(false);
	});

	it("orders Act columns by the layout, new before none last (W4)", () => {
		const { columns } = boardLayout(actColumns(), "act", layout({ order: ["act:1", "act:3", "act:2", "act:4"] }), "book:B");
		expect(columns.map((c) => c.key)).toEqual(["act:1", "act:3", "act:2", "act:4", "new", "none"]);
	});

	it("ignores a stored order under Status (reorderable from canReorder)", () => {
		const { columns } = boardLayout(statusColumns(), "status", layout({ order: ["status:final", "status:idea"] }), "book:B");
		expect(columns.map((c) => c.key).slice(0, 2)).toEqual(["status:idea", "status:outline"]);
	});

	it("collapses none but never new (F7-6)", () => {
		const { columns } = boardLayout(actColumns(), "act", layout({ collapsed: ["new", "none", "act:2"] }), "book:B");
		expect(columns.filter((c) => c.collapsed).map((c) => c.key)).toEqual(["act:2", "none"]);
	});
});

// ---------------------------------------------------------------------------
// W1 — hide a column with scenes, button and chip
// ---------------------------------------------------------------------------

describe("W1 hidden counts, button and chip (F5-1, F5-2)", () => {
	const step = (hidden: string[]) => {
		const { summary } = boardLayout(statusColumns(), "status", layout({ hidden }), "book:B");
		return { summary, button: buttonText("board", summary.hiddenCount).text, chip: chipText(summary.hiddenCount, summary.hiddenScenes) };
	};

	it.each([
		[[], 0, 0, "Columns", null],
		[["status:outline"], 1, 2, "Columns · 1 hidden", "1 hidden column, 2 scenes"],
		[["status:outline", "status:final"], 2, 3, "Columns · 2 hidden", "2 hidden columns, 3 scenes"],
		[["status:outline"], 1, 2, "Columns · 1 hidden", "1 hidden column, 2 scenes"],
		[["status:outline", "status:revised"], 2, 2, "Columns · 2 hidden", "2 hidden columns, 2 scenes"],
		[["status:revised"], 1, 0, "Columns · 1 hidden", null],
	] as const)("hidden %j → count %i, scenes %i, %s, chip %s", (hidden, count, scenes, button, chip) => {
		const s = step([...hidden]);
		expect(s.summary.hiddenCount).toBe(count);
		expect(s.summary.hiddenScenes).toBe(scenes);
		expect(s.button).toBe(button);
		expect(s.chip).toBe(chip);
		expect(s.summary.allHidden).toBe(false);
	});

	it("does not count a stale hidden key", () => {
		expect(step(["status:gone", "status:outline"]).summary.hiddenCount).toBe(1);
	});

	it("counts scenes by distinct path, never appearances", () => {
		const s2 = row({ title: "S2", status: "outline" });
		const col: BoardColumn = { key: "pov:Ada", label: "Ada", role: "value", value: null, scenes: [s2, s2, row({ title: "S3" })] };
		const none: BoardColumn = { key: "none", label: "No POV", role: "none", value: null, scenes: [] };
		const other: BoardColumn = { key: "pov:Bo", label: "Bo", role: "value", value: null, scenes: [] };
		const laid = boardLayout([col, other, none], "pov", layout({ hidden: ["pov:Ada"] }), "book:B");
		expect(laid.summary.hiddenScenes).toBe(2);
		expect(rowOf(laid.panel.items, "pov:Ada").count).toBe(2);
	});

	it("puts the summary on the panel too", () => {
		const laid = boardLayout(statusColumns(), "status", layout({ hidden: ["status:outline"] }), "book:B");
		expect(laid.panel.summary).toEqual(laid.summary);
	});
});

// ---------------------------------------------------------------------------
// Panel model
// ---------------------------------------------------------------------------

describe("boardLayout panel", () => {
	it("names the panel and its noun, with a (view, scope, grouping) id", () => {
		const { panel } = boardLayout(statusColumns(), "status", EMPTY_LAYOUT, "book:B");
		expect(panel.id).toBe("board|book:B|status");
		expect(panel.title).toBe("Board columns");
		expect(panel.noun).toEqual({ one: "column", many: "columns" });
	});

	it("lists rows in display order with label, distinct count and shown state", () => {
		const { panel } = boardLayout(statusColumns(), "status", layout({ hidden: ["status:outline"] }), "book:B");
		expect(panel.items.map((i) => [i.label, i.count, i.shown])).toEqual([
			["idea", 1, true], ["outline", 2, false], ["draft", 1, true], ["revised", 0, true],
			["done", 0, true], ["final", 1, true], ["No status", 1, true],
		]);
	});

	it("W4 Status: no position, no moves, the FileClass note (F6-5)", () => {
		const { panel } = boardLayout(statusColumns(), "status", EMPTY_LAYOUT, "book:B");
		expect(panel.orderNote).toBe("The order follows the scene FileClass.");
		for (const i of panel.items) {
			expect(i.canUp).toBe(false);
			expect(i.canDown).toBe(false);
			expect(i.position).toBeUndefined();
			expect(i.of).toBeUndefined();
		}
	});

	it("W4 Act: movable rows have positions; first Up and last movable Down are off (F6-3, F6-4)", () => {
		const { panel } = boardLayout(actColumns(), "act", layout({ hidden: ["act:4"] }), "book:B");
		expect(panel.orderNote).toBeNull();
		expect(panel.items.map((i) => [i.key, i.position, i.of, i.canUp, i.canDown])).toEqual([
			["act:1", 1, 4, false, true],
			["act:2", 2, 4, true, true],
			["act:3", 3, 4, true, true],
			["act:4", 4, 4, true, false],
			["new", undefined, undefined, false, false],
			["none", undefined, undefined, false, false],
		]);
	});

	it("W4 Act: a move up gives the new order, new and none stay last", () => {
		const cols = actColumns();
		const laid = laidBoard(cols, "act", EMPTY_LAYOUT);
		const next = moveItem(EMPTY_LAYOUT, laid, "act:3", -1);
		expect(next.order).toEqual(["act:1", "act:3", "act:2", "act:4"]);
		expect(boardLayout(cols, "act", next, "book:B").columns.map((c) => c.key)).toEqual([
			"act:1", "act:3", "act:2", "act:4", "new", "none",
		]);
	});

	it("fixed rows: shown, no toggle with their reason, no move (F2-2)", () => {
		const { panel } = boardLayout(actColumns(), "act", layout({ hidden: ["new", "none"] }), "book:B");
		const none = rowOf(panel.items, "none");
		const fresh = rowOf(panel.items, "new");
		expect([none.shown, none.canToggle, none.whyNot, none.kind]).toEqual([true, false, "Keeps clearing a field by drag", "fixed"]);
		expect([fresh.shown, fresh.canToggle, fresh.whyNot]).toEqual([true, false, "Keeps creating a group reachable"]);
		expect([fresh.label, none.label]).toEqual(["+ New act", "No act"]);
	});

	it("the last shown value column cannot be toggled, with its reason (F1-8)", () => {
		const hidden = ["status:idea", "status:outline", "status:revised", "status:done", "status:final"];
		const { panel } = boardLayout(statusColumns(), "status", layout({ hidden }), "book:B");
		const draft = rowOf(panel.items, "status:draft");
		expect([draft.canToggle, draft.whyNot]).toEqual([false, "At least one stays visible"]);
		expect(rowOf(panel.items, "status:idea").canToggle).toBe(true);
		expect(rowOf(panel.items, "status:idea").whyNot).toBeUndefined();
		expect(rowOf(panel.items, "none").whyNot).toBe("Keeps clearing a field by drag");
	});

	it("a shown column with others shown can be toggled, without a reason", () => {
		const { panel } = boardLayout(statusColumns(), "status", EMPTY_LAYOUT, "book:B");
		expect(rowOf(panel.items, "status:outline").canToggle).toBe(true);
		expect(rowOf(panel.items, "status:outline").whyNot).toBeUndefined();
	});

	it("flags unknown rows not in the list and unresolved rows unresolved", () => {
		const unknown = boardLayout(statusColumns(wRows(), ["idea", "draft"]), "status", EMPTY_LAYOUT, "book:B");
		expect(rowOf(unknown.panel.items, "unknown:status:outline").flag).toBe("not in the list");
		expect(rowOf(unknown.panel.items, "status:idea").flag).toBeUndefined();
		const pov = boardModel([row({ title: "A", pov: { name: "Ghost", path: "" } })], "pov", ctx());
		const laid = boardLayout(pov, "pov", EMPTY_LAYOUT, "book:B");
		expect(laid.panel.items.find((i) => i.label === "Ghost")?.flag).toBe("unresolved");
	});

	it("an empty scope under Status lists every stage with count 0 (F1-10)", () => {
		const { panel } = boardLayout(statusColumns([]), "status", EMPTY_LAYOUT, "book:B");
		expect(panel.items.map((i) => [i.label, i.count])).toEqual([
			["idea", 0], ["outline", 0], ["draft", 0], ["revised", 0], ["done", 0], ["final", 0], ["No status", 0],
		]);
	});

	it("a model with no items: no rows, isDefault true (F1-7)", () => {
		const laid = boardLayout([], "status", EMPTY_LAYOUT, "book:B");
		expect(laid.columns).toEqual([]);
		expect(laid.panel.items).toEqual([]);
		expect(laid.panel.isDefault).toBe(true);
		expect(laid.summary).toEqual({ hiddenCount: 0, hiddenScenes: 0, allHidden: false });
	});

	it("isDefault is false once anything is stored, stale entries included", () => {
		expect(boardLayout(statusColumns(), "status", layout({ collapsed: ["none"] }), "book:B").panel.isDefault).toBe(false);
		expect(boardLayout(statusColumns(), "status", layout({ hidden: ["status:gone"] }), "book:B").panel.isDefault).toBe(false);
	});

	it("reports allHidden for a stale layout hiding every value column", () => {
		const { summary } = boardLayout(statusColumns(), "status", layout({ hidden: STAGES.map((s) => `status:${s}`) }), "book:B");
		expect(summary.allHidden).toBe(true);
		expect(summary.hiddenCount).toBe(6);
	});
});

// ---------------------------------------------------------------------------
// W5 — a stage renamed in the FileClass
// ---------------------------------------------------------------------------

describe("W5 unknown column keys (F2-1)", () => {
	const renamed = ["idea", "plan", "draft", "revised", "done", "final"];

	it("a stored status:outline hide does not hide the unknown status:outline column", () => {
		const { columns, summary } = boardLayout(statusColumns(wRows(), renamed), "status", layout({ hidden: ["status:outline"] }), "book:B");
		const unknown = columns.find((c) => c.role === "unknown");
		expect(unknown?.key).toBe("status:outline");
		expect(unknown?.hidden).toBe(false);
		expect(summary.hiddenCount).toBe(0);
	});

	it("hiding the unknown column uses the unknown: key", () => {
		const { columns, summary } = boardLayout(statusColumns(wRows(), renamed), "status", layout({ hidden: ["unknown:status:outline"] }), "book:B");
		expect(columns.find((c) => c.role === "unknown")?.hidden).toBe(true);
		expect(summary.hiddenScenes).toBe(2);
	});

	it("the list column of the same name is not hidden by the unknown: key", () => {
		const { columns } = boardLayout(statusColumns(), "status", layout({ hidden: ["unknown:status:outline"] }), "book:B");
		expect(columns.find((c) => c.key === "status:outline")?.hidden).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// columnCaps — the header "…" menu (F11-1)
// ---------------------------------------------------------------------------

describe("columnCaps", () => {
	it("Status column: Hide and Collapse, no Move", () => {
		const laid = laidBoard(statusColumns(), "status", EMPTY_LAYOUT);
		expect(columnCaps(laid, "status:draft", EMPTY_LAYOUT)).toEqual({
			canHide: true, canCollapse: true, collapsed: false, canMoveLeft: false, canMoveRight: false, showMove: false,
		});
	});

	it("fixed column: no Hide (no reason), no Move; none collapsible, new not", () => {
		const laid = laidBoard(actColumns(), "act", layout({ collapsed: ["none"] }));
		expect(columnCaps(laid, "none", layout({ collapsed: ["none"] }))).toEqual({
			canHide: false, canCollapse: true, collapsed: true, canMoveLeft: false, canMoveRight: false, showMove: false,
		});
		expect(columnCaps(laid, "new", layout({ collapsed: ["none"] })).canCollapse).toBe(false);
	});

	it("last shown column: Hide disabled with the reason", () => {
		const lay = layout({ hidden: ["act:1", "act:2", "act:4"] });
		const caps = columnCaps(laidBoard(actColumns(), "act", lay), "act:3", lay);
		expect([caps.canHide, caps.whyNotHide]).toEqual([false, "At least one stays visible"]);
	});

	it("Act: Move left/right skip hidden neighbours and stop at the shown ends", () => {
		const lay = layout({ hidden: ["act:2"] });
		const laid = laidBoard(actColumns(), "act", lay);
		const c1 = columnCaps(laid, "act:1", lay);
		const c3 = columnCaps(laid, "act:3", lay);
		const c4 = columnCaps(laid, "act:4", lay);
		expect([c1.showMove, c1.canMoveLeft, c1.canMoveRight]).toEqual([true, false, true]);
		expect([c3.canMoveLeft, c3.canMoveRight]).toEqual([true, true]);
		expect([c4.canMoveLeft, c4.canMoveRight]).toEqual([true, false]);
		const onlyHiddenLeft = layout({ hidden: ["act:1", "act:2"] });
		expect(columnCaps(laidBoard(actColumns(), "act", onlyHiddenLeft), "act:3", onlyHiddenLeft).canMoveLeft).toBe(false);
	});

	it("an already-hidden column: Hide not applicable, without the last-visible reason", () => {
		const lay = layout({ hidden: ["act:2"] });
		const caps = columnCaps(laidBoard(actColumns(), "act", lay), "act:2", lay);
		expect(caps.canHide).toBe(false);
		expect(caps.whyNotHide).toBeUndefined();
	});

	it("takes the laid that boardLayout returns, reorderable from canReorder", () => {
		expect(boardLayout(statusColumns(), "status", EMPTY_LAYOUT, "book:B").laid.reorderable).toBe(false);
		expect(boardLayout(actColumns(), "act", EMPTY_LAYOUT, "book:B").laid.reorderable).toBe(true);
	});

	it("an unknown key offers nothing", () => {
		const laid = laidBoard(actColumns(), "act", EMPTY_LAYOUT);
		expect(columnCaps(laid, "act:9", EMPTY_LAYOUT)).toEqual({
			canHide: false, canCollapse: false, collapsed: false, canMoveLeft: false, canMoveRight: false, showMove: false,
		});
	});
});

// ---------------------------------------------------------------------------
// Texts
// ---------------------------------------------------------------------------

describe("texts", () => {
	it("buttonText per view, with and without a hidden count", () => {
		expect(buttonText("board", 2)).toEqual({ text: "Columns · 2 hidden", label: "Columns, 2 hidden" });
		expect(buttonText("board", 0)).toEqual({ text: "Columns", label: "Columns" });
		expect(buttonText("timeline", 1)).toEqual({ text: "Lanes · 1 hidden", label: "Lanes, 1 hidden" });
		expect(buttonText("plotgrid", 2).text).toBe("Columns · 2 hidden");
		expect(buttonText("plotlines", 1).text).toBe("Groups · 1 hidden");
	});

	it("chipText singular, plural, and null with no scene", () => {
		expect(chipText(1, 1)).toBe("1 hidden column, 1 scene");
		expect(chipText(5, 3)).toBe("5 hidden columns, 3 scenes");
		expect(chipText(1, 0)).toBeNull();
		expect(chipText(0, 0)).toBeNull();
	});

	it("noteText for lanes and groups, singular, plural, null at 0", () => {
		expect(noteText("timeline", 1)).toBe("1 scene only in a hidden lane");
		expect(noteText("timeline", 3)).toBe("3 scenes only in hidden lanes");
		expect(noteText("plotlines", 1)).toBe("1 scene only in a hidden group");
		expect(noteText("plotlines", 2)).toBe("2 scenes only in hidden groups");
		expect(noteText("timeline", 0)).toBeNull();
	});

	it("ANNOUNCE entries", () => {
		expect(ANNOUNCE.hidden("column", "outline", 3)).toBe("Column outline hidden, 3 scenes stay in it");
		expect(ANNOUNCE.hidden("lane", "Bo", 1)).toBe("Lane Bo hidden, 1 scene stays in it");
		expect(ANNOUNCE.hidden("column", "revised", 0)).toBe("Column revised hidden");
		expect(ANNOUNCE.shown("column", "outline")).toBe("Column outline shown");
		expect(ANNOUNCE.moved("Act 2", 1, 4)).toBe("Act 2 moved to position 1 of 4");
		expect(ANNOUNCE.allShown("columns")).toBe("All columns shown");
		expect(ANNOUNCE.reset()).toBe("Layout reset");
		expect(ANNOUNCE.collapsed("Draft")).toBe("Draft collapsed");
		expect(ANNOUNCE.expanded("Draft")).toBe("Draft expanded");
		expect(ANNOUNCE.dropped("Draft")).toBe("Dropped in Draft, collapsed");
		expect(ANNOUNCE.lastVisible()).toBe("At least one stays visible");
	});

	it("panel texts", () => {
		expect(PANEL_TEXT).toEqual({
			footer: "Display only. Your notes are not changed.",
			showAll: "Show all",
			resetLayout: "Reset layout",
			nothingToReset: "Nothing to reset",
			chipAction: "Show…",
		});
	});
});

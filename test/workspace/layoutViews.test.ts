/**
 * layoutViews.test.ts — spec 021 Phase 2, T2.2: the Board adapter, the panel model, the
 * header-menu caps and every layout text; T2.3: the lane, Plotgrid and group adapters.
 *
 * `boardLayout` lays the Board's columns out with `applyLayout` (keys from `boardKey`,
 * `reorderable` from `canReorder`), keeps every column in the array with `hidden` and
 * `collapsed` flags, and builds the panel rows whose flags come from `setHidden` and
 * `moveItem` refusing a change. Fixtures follow the SDD traced walkthroughs (W1, W4, W5).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples (Board adapter), Runtime View W1/W4/W5, Complex Logic (counts, texts), Implementation Gotchas
 * T2.3 adds the lane, Plotgrid and group adapters: hidden items filtered out of the
 * renderer's input, tail items (neutral lane, "Unassigned") last and never moved, and
 * every count distinct by scene path (W7, the Heist case).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-2.md (T2.2, T2.3)
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import { boardModel, type BoardColumn, type BoardGroupBy } from "workspace/boardGrouping";
import {
	ANNOUNCE,
	BOARD_TEXT,
	LAYOUT_NOTE_TEXT,
	NOTE_SEPARATOR,
	PANEL_TEXT,
	ROW_TEXT,
	boardKey,
	boardLayout,
	buttonText,
	chipText,
	columnCaps,
	groupLayout,
	laneLayout,
	noteText,
	plotgridLayout,
	type PanelItem,
} from "workspace/layoutViews";
import { EMPTY_LAYOUT, moveItem, type ViewLayout } from "workspace/viewLayout";
import {
	plotgridModelFromScope,
	plotlineModel,
	swimlaneGrid,
	type Link,
	type LinkResolver,
	type SceneRow,
} from "workspace/workspaceModel";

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

	it("the '+ New' row has no count; 'No act' keeps its 0 (mockup C6)", () => {
		// Without S6, so "No act" is empty and still counts it: 0.
		const columns = boardModel(wRows().filter((r) => r.title !== "S6"), "act", ctx());
		const { panel } = boardLayout(columns, "act", EMPTY_LAYOUT, "book:B");
		expect(rowOf(panel.items, "new").count).toBeUndefined();
		expect("count" in rowOf(panel.items, "new")).toBe(false);
		expect(rowOf(panel.items, "none").count).toBe(0);
		expect(rowOf(panel.items, "act:1").count).toBeGreaterThan(0);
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
		expect(NOTE_SEPARATOR).toBe(" · ");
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
			nothingToShow: "Nothing to show",
			alreadyFirst: "Already first",
			alreadyLast: "Already last",
		});
	});

	it("panel row texts", () => {
		expect(ROW_TEXT.name("Draft", 3, true)).toBe("Draft, 3 scenes, shown");
		expect(ROW_TEXT.name("outline", 1, false)).toBe("outline, 1 scene, hidden");
		expect(ROW_TEXT.name("Salt Pact", 0, true, "unresolved")).toBe("Salt Pact, unresolved, 0 scenes, shown");
		expect(ROW_TEXT.name("+ New act", undefined, true)).toBe("+ New act, shown");
		expect(ROW_TEXT.flag("not in the list")).toBe("· not in the list");
		expect(ROW_TEXT.moveUp("Draft")).toBe("Move Draft up");
		expect(ROW_TEXT.moveDown("Draft")).toBe("Move Draft down");
		expect([ROW_TEXT.up, ROW_TEXT.down]).toEqual(["▲", "▼"]);
	});

	it("per-view fallback lines and note links (C7b, T1a, P2; SDD Error Handling)", () => {
		expect(LAYOUT_NOTE_TEXT).toEqual({
			board: { allHidden: "No columns shown.", link: null },
			timeline: { allHidden: "No lanes shown.", link: "Lanes…" },
			plotgrid: { allHidden: "No plotline columns shown.", link: null },
			plotlines: { allHidden: "No groups shown.", link: "Groups…" },
		});
	});

	it("Board texts: header tools, strip, collapsed key move (C1, C4a/b, C9, P5)", () => {
		expect(BOARD_TEXT.collapse("Draft")).toBe("Collapse Draft");
		expect(BOARD_TEXT.options("Act 2")).toBe("Options for Act 2");
		expect(BOARD_TEXT.strip("Revised", 0)).toBe("Revised, collapsed, 0 scenes. Expand");
		expect(BOARD_TEXT.strip("outline", 1, "not in the list")).toBe("outline · not in the list, collapsed, 1 scene. Expand");
		expect(BOARD_TEXT.stripTitle("outline", "not in the list")).toBe("outline · not in the list");
		expect(BOARD_TEXT.collapsedMove).toBe(", collapsed");
		expect([BOARD_TEXT.collapseGlyph, BOARD_TEXT.expandGlyph, BOARD_TEXT.menuGlyph]).toEqual(["▾", "▸", "…"]);
	});
});

// ---------------------------------------------------------------------------
// T2.3 fixtures
// ---------------------------------------------------------------------------

/** Resolves the plotline names given; anything else is unresolved. */
const resolverOf = (...names: string[]): LinkResolver => (text) => (names.includes(text) ? { basename: text } : null);

const persons = (...names: string[]): Link[] => names.map((n) => ({ name: n, path: `Characters/${n}.md` }));

/** SDD W7: P1 [Heist, Romance], P2 [Heist], P3 []. */
function w7Rows(): SceneRow[] {
	return [
		row({ title: "P1", act: 1, plotlines: ["[[Heist]]", "[[Romance]]"] }),
		row({ title: "P2", act: 1, plotlines: ["[[Heist]]"] }),
		row({ title: "P3", act: 2 }),
	];
}

const w7Grid = () => swimlaneGrid(w7Rows(), "plotline", resolverOf("Heist", "Romance"));

// ---------------------------------------------------------------------------
// laneLayout
// ---------------------------------------------------------------------------

describe("laneLayout", () => {
	const POVS = ["Ada", "Bo", "Cy", "Di", "Ed", "Fi", "Gu", "Hal"];
	const povGrid = () =>
		swimlaneGrid(POVS.map((n, i) => row({ title: `S${i}`, act: 1, pov: persons(n)[0] ?? null })), "pov");

	it("eight POV lanes, five hidden: three lanes drawn, 'Lanes · 5 hidden' (F3-1)", () => {
		const hidden = ["pov:Ada", "pov:Bo", "pov:Cy", "pov:Di", "pov:Ed"];
		const laid = laneLayout(povGrid(), "pov", layout({ hidden }), "book:B");
		expect(laid.grid.lanes.map((l) => l.key)).toEqual(["pov:Fi", "pov:Gu", "pov:Hal"]);
		expect(buttonText("timeline", laid.summary.hiddenCount).text).toBe("Lanes · 5 hidden");
		expect(laid.panel.items).toHaveLength(8);
	});

	it("keeps the grid's rows and laneOf, only filtering and ordering lanes", () => {
		const grid = povGrid();
		const laid = laneLayout(grid, "pov", layout({ order: ["pov:Hal"], hidden: ["pov:Ada"] }), "book:B");
		expect(laid.grid.actRows).toBe(grid.actRows);
		expect(laid.grid.laneOf).toBe(grid.laneOf);
		expect(laid.grid.lanes.map((l) => l.key).slice(0, 2)).toEqual(["pov:Hal", "pov:Bo"]);
		expect(grid.lanes).toHaveLength(8);
	});

	it("lists neutral and unresolved lanes; neutral is a tail item, last, hideable (F3-2, F6-6)", () => {
		const rows = [
			row({ title: "A", act: 1, pov: persons("Ada")[0] ?? null }),
			row({ title: "B", act: 1, pov: { name: "Ghost", path: "" } }),
			row({ title: "C", act: 1 }),
		];
		const laid = laneLayout(swimlaneGrid(rows, "pov"), "pov", layout({ order: ["neutral", "unresolved:Ghost"] }), "book:B");
		expect(laid.panel.items.map((i) => [i.key, i.kind, i.flag])).toEqual([
			["unresolved:Ghost", "movable", "unresolved"],
			["pov:Ada", "movable", undefined],
			["neutral", "tail", undefined],
		]);
		const neutral = rowOf(laid.panel.items, "neutral");
		expect([neutral.label, neutral.canToggle, neutral.canUp, neutral.canDown, neutral.position]).toEqual([
			"No POV", true, false, false, undefined,
		]);
		const hid = laneLayout(swimlaneGrid(rows, "pov"), "pov", layout({ hidden: ["neutral"] }), "book:B");
		expect(hid.grid.lanes.map((l) => l.key)).toEqual(["pov:Ada", "unresolved:Ghost"]);
	});

	it.each([
		[["plotline:Heist"], 1, "1 scene only in a hidden lane"],
		[["plotline:Heist", "plotline:Romance"], 2, "2 scenes only in hidden lanes"],
		[["plotline:Romance"], 0, null],
	] as const)("W7 hidden %j → %i scenes only in hidden lanes (F5-3)", (hidden, scenes, note) => {
		const laid = laneLayout(w7Grid(), "plotline", layout({ hidden: [...hidden] }), "book:B");
		expect(laid.summary.hiddenScenes).toBe(scenes);
		expect(noteText("timeline", laid.summary.hiddenScenes)).toBe(note);
	});

	it("W7: hiding the last shown lane is refused", () => {
		const laid = laneLayout(w7Grid(), "plotline", layout({ hidden: ["plotline:Heist", "plotline:Romance"] }), "book:B");
		const unassigned = rowOf(laid.panel.items, "neutral");
		expect([unassigned.shown, unassigned.canToggle, unassigned.whyNot]).toEqual([true, false, "At least one stays visible"]);
	});

	it("the Heist case: [[Heist]] + [[Heist|H]] count once in the row and in the note", () => {
		const rows = [row({ title: "P1", act: 1, plotlines: ["[[Heist]]", "[[Heist|H]]"] }), row({ title: "P2", act: 1 })];
		const grid = swimlaneGrid(rows, "plotline", resolverOf("Heist"));
		const laid = laneLayout(grid, "plotline", layout({ hidden: ["plotline:Heist"] }), "book:B");
		expect(rowOf(laid.panel.items, "plotline:Heist").count).toBe(1);
		expect(laid.summary.hiddenScenes).toBe(1);
	});

	it("does not count a stale hidden key", () => {
		const laid = laneLayout(w7Grid(), "plotline", layout({ hidden: ["plotline:Gone", "plotline:Heist"] }), "book:B");
		expect(laid.summary.hiddenCount).toBe(1);
	});

	it("Character lanes use their own grouping key and are reorderable (F8-5)", () => {
		const rows = [row({ title: "A", act: 1, characters: persons("Ada", "Bo") })];
		const laid = laneLayout(swimlaneGrid(rows, "character"), "character", EMPTY_LAYOUT, "book:B");
		expect(laid.panel.id).toBe("timeline|book:B|character");
		expect(laid.laid.reorderable).toBe(true);
		expect(rowOf(laid.panel.items, "character:Ada").canDown).toBe(true);
	});

	it("lanes never collapse (no collapsed field stored for lanes)", () => {
		const laid = laneLayout(w7Grid(), "plotline", layout({ collapsed: ["plotline:Heist"] }), "book:B");
		expect(laid.laid.items.every((i) => !i.collapsible && !i.collapsed)).toBe(true);
	});

	it("names the panel 'Timeline lanes', noun lane(s)", () => {
		const { panel } = laneLayout(w7Grid(), "plotline", EMPTY_LAYOUT, "book:B");
		expect([panel.title, panel.noun, panel.orderNote]).toEqual(["Timeline lanes", { one: "lane", many: "lanes" }, null]);
	});
});

// ---------------------------------------------------------------------------
// plotgridLayout
// ---------------------------------------------------------------------------

describe("plotgridLayout", () => {
	const scope: Link[] = [
		{ name: "Heist", path: "Plotlines/Heist.md" },
		{ name: "Old Debt", path: "Plotlines/Old Debt.md" },
		{ name: "Romance", path: "Plotlines/Romance.md" },
	];
	const rows = () => [
		row({ title: "P1", plotlines: ["[[Heist]]", "[[Heist|H]]", "[[Romance]]"] }),
		row({ title: "P2", plotlines: ["[[Heist]]", "[[Salt Pact]]"] }),
		row({ title: "P3" }),
	];
	const model = () => plotgridModelFromScope(rows(), scope, resolverOf("Heist", "Old Debt", "Romance"));

	it("filters and orders columns, keeps every row (F3-6)", () => {
		const m = model();
		const laid = plotgridLayout(m, layout({ order: ["plotline:Romance"], hidden: ["plotline:Heist"] }), "book:B");
		expect(laid.model.plotlines.map((p) => p.name)).toEqual(["Romance", "Old Debt", "Salt Pact"]);
		expect(laid.model.scenes).toBe(m.scenes);
		expect(laid.model.has(0, { name: "Romance", path: "" })).toBe(true);
		expect(m.plotlines).toHaveLength(4);
	});

	it("keys an unresolved column unresolved:<name>, flagged, hideable, counted in hiddenCount", () => {
		const laid = plotgridLayout(model(), layout({ hidden: ["unresolved:Salt Pact"] }), "book:B");
		const salt = rowOf(laid.panel.items, "unresolved:Salt Pact");
		expect([salt.flag, salt.shown, salt.canToggle, salt.count]).toEqual(["unresolved", false, true, 1]);
		expect(laid.summary.hiddenCount).toBe(1);
		expect(laid.model.plotlines.map((p) => p.name)).not.toContain("Salt Pact");
	});

	it("does not compute hiddenScenes (rows are unaffected, F5-4)", () => {
		const laid = plotgridLayout(model(), layout({ hidden: ["plotline:Heist", "plotline:Romance"] }), "book:B");
		expect(laid.summary.hiddenCount).toBe(2);
		expect(laid.summary.hiddenScenes).toBe(0);
	});

	it("lists an empty plotline column with count 0, counts scenes once", () => {
		const { panel } = plotgridLayout(model(), EMPTY_LAYOUT, "book:B");
		expect(panel.items.map((i) => [i.key, i.count])).toEqual([
			["plotline:Heist", 2], ["plotline:Old Debt", 0], ["plotline:Romance", 1], ["unresolved:Salt Pact", 1],
		]);
	});

	it("names the panel 'Plotgrid columns', reorderable, no collapse", () => {
		const laid = plotgridLayout(model(), layout({ collapsed: ["plotline:Heist"] }), "book:B");
		expect([laid.panel.title, laid.panel.noun.many, laid.panel.id]).toEqual(["Plotgrid columns", "plotline columns", "plotgrid|book:B|plotlines"]);
		expect(laid.laid.reorderable).toBe(true);
		expect(laid.laid.items.some((i) => i.collapsed || i.collapsible)).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// groupLayout
// ---------------------------------------------------------------------------

describe("groupLayout", () => {
	const resolve = resolverOf("Heist", "Old Debt", "Romance");
	const groups = () =>
		plotlineModel(
			[
				row({ title: "G1", plotlines: ["[[Heist]]", "[[Old Debt]]"] }),
				row({ title: "G2", plotlines: ["[[Old Debt]]"] }),
				row({ title: "G3", plotlines: ["[[Old Debt]]", "[[Old Debt|OD]]"] }),
				row({ title: "G4", plotlines: ["[[Romance]]"] }),
				row({ title: "G5" }),
			],
			resolve,
		);

	it("removes hidden groups, keeps unassigned as a tail item, last (F3-7, F6-6)", () => {
		const laid = groupLayout(groups(), layout({ order: ["unassigned", "plotline:Romance"], hidden: ["plotline:Heist"] }), "book:B");
		expect(laid.groups.map((g) => g.key)).toEqual(["plotline:Romance", "plotline:Old Debt", "unassigned"]);
		const unassigned = rowOf(laid.panel.items, "unassigned");
		expect([unassigned.kind, unassigned.canUp, unassigned.canDown, unassigned.position, unassigned.canToggle]).toEqual([
			"tail", false, false, undefined, true,
		]);
	});

	it("counts scenes whose groups are all hidden, distinct (F5-3)", () => {
		const one = groupLayout(groups(), layout({ hidden: ["plotline:Old Debt"] }), "book:B");
		expect(one.summary.hiddenScenes).toBe(2);
		expect(noteText("plotlines", one.summary.hiddenScenes)).toBe("2 scenes only in hidden groups");
		const two = groupLayout(groups(), layout({ hidden: ["plotline:Old Debt", "plotline:Heist"] }), "book:B");
		expect(two.summary.hiddenScenes).toBe(3);
	});

	it("counts a group's scenes by distinct path", () => {
		const { panel } = groupLayout(groups(), EMPTY_LAYOUT, "book:B");
		expect(rowOf(panel.items, "plotline:Old Debt").count).toBe(3);
	});

	it("a collapsed group is still listed and drawn, and counts in no hidden total (F4-11)", () => {
		const laid = groupLayout(groups(), layout({ collapsed: ["plotline:Heist", "plotline:Romance"] }), "book:B");
		expect(laid.groups.map((g) => g.key)).toContain("plotline:Heist");
		expect(rowOf(laid.panel.items, "plotline:Heist").shown).toBe(true);
		expect(laid.summary).toEqual({ hiddenCount: 0, hiddenScenes: 0, allHidden: false });
		expect(laid.laid.items.find((i) => i.key === "plotline:Heist")?.collapsed).toBe(true);
	});

	it("names the panel 'Plotlines groups', noun group(s)", () => {
		const { panel } = groupLayout(groups(), EMPTY_LAYOUT, "book:B");
		expect([panel.title, panel.noun, panel.id]).toEqual(["Plotlines groups", { one: "group", many: "groups" }, "plotlines|book:B|groups"]);
	});
});

// ---------------------------------------------------------------------------
// Rename case (F4-9)
// ---------------------------------------------------------------------------

describe("rename case across the plotline views and Character lanes (F4-9)", () => {
	const stored = layout({ order: ["plotline:Heist", "plotline:Romance"], hidden: ["plotline:Heist"] });
	const renamedRows = () => [
		row({ title: "P1", act: 1, plotlines: ["[[Heist Two]]", "[[Romance]]"] }),
		row({ title: "P2", act: 1, plotlines: ["[[Alpha]]"] }),
	];
	const resolve = resolverOf("Heist Two", "Romance", "Alpha");

	it("lanes: the renamed plotline is shown, in natural order, the stale entry not counted", () => {
		const laid = laneLayout(swimlaneGrid(renamedRows(), "plotline", resolve), "plotline", stored, "book:B");
		expect(laid.grid.lanes.map((l) => l.key)).toEqual(["plotline:Romance", "plotline:Alpha", "plotline:Heist Two"]);
		expect(laid.summary.hiddenCount).toBe(0);
	});

	it("Plotgrid: the renamed column is shown, the stale entry not counted", () => {
		const scope: Link[] = ["Alpha", "Heist Two", "Romance"].map((n) => ({ name: n, path: `Plotlines/${n}.md` }));
		const laid = plotgridLayout(plotgridModelFromScope(renamedRows(), scope, resolve), stored, "book:B");
		expect(laid.model.plotlines.map((p) => p.name)).toEqual(["Romance", "Alpha", "Heist Two"]);
		expect(laid.summary.hiddenCount).toBe(0);
	});

	it("Plotlines: the renamed group is shown, the stale entry not counted", () => {
		const laid = groupLayout(plotlineModel(renamedRows(), resolve), stored, "book:B");
		expect(laid.groups.map((g) => g.key)).toEqual(["plotline:Romance", "plotline:Alpha", "plotline:Heist Two"]);
		expect(laid.summary.hiddenCount).toBe(0);
	});

	it("Character lanes: character:Ada stored, the note renamed to Ada Lind", () => {
		const rows = [row({ title: "A", act: 1, characters: persons("Ada Lind", "Bo") })];
		const lay = layout({ order: ["character:Ada", "character:Bo"], hidden: ["character:Ada"] });
		const laid = laneLayout(swimlaneGrid(rows, "character"), "character", lay, "book:B");
		expect(laid.grid.lanes.map((l) => l.key)).toEqual(["character:Bo", "character:Ada Lind"]);
		expect(laid.summary.hiddenCount).toBe(0);
	});
});

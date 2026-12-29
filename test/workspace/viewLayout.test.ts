/**
 * viewLayout.test.ts — spec 021 Phase 1, T1.1 (RED first).
 *
 * The pure layout step: one `applyLayout` puts any view's items in display order
 * (ordered movable + unmentioned movable + tail + fixed) and marks them hidden and
 * collapsed. `LAYOUT_FIELDS` is the one source of what a (view, grouping) may store.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples, Complex Logic, ADR-1, ADR-2, ADR-4
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-1.md (T1.1)
 */

import { describe, it, expect } from "vitest";
import { BOARD_GROUP_BY, type BoardColumn } from "workspace/boardGrouping";
import {
	applyLayout,
	canReorder,
	EMPTY_LAYOUT,
	isDefaultLayout,
	LAYOUT_FIELDS,
	LAYOUT_VIEWS,
	type ItemKind,
	type LayoutSubject,
	type ViewLayout,
} from "workspace/viewLayout";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

interface Item {
	key: string;
	kind: ItemKind;
	collapsible?: boolean;
}

function layout(parts: Partial<ViewLayout> = {}): ViewLayout {
	return { order: [], hidden: [], collapsed: [], ...parts };
}

function subjectOf(items: readonly Item[], reorderable = true): LayoutSubject<Item> {
	return {
		items,
		keyOf: (i) => i.key,
		kindOf: (i) => i.kind,
		reorderable,
		collapsible: (i) => i.collapsible ?? true,
	};
}

const mv = (key: string): Item => ({ key, kind: "movable" });
const tl = (key: string): Item => ({ key, kind: "tail" });
const fx = (key: string, collapsible?: boolean): Item => ({ key, kind: "fixed", collapsible });

const keysOf = (laid: { items: { key: string }[] }): string[] => laid.items.map((i) => i.key);

// ---------------------------------------------------------------------------
// SDD test examples
// ---------------------------------------------------------------------------

describe("applyLayout (SDD examples)", () => {
	const cols = ["status:idea", "status:outline", "status:draft", "none"].map(
		(key) => ({ key, role: key === "none" ? "none" : "value" }) as BoardColumn,
	);
	const subject = (reorderable: boolean): LayoutSubject<BoardColumn> => ({
		items: cols,
		keyOf: (c) => c.key,
		kindOf: (c) => (c.role === "none" ? "fixed" : "movable"),
		reorderable,
	});

	it("puts ordered items first, unseen ones after in natural order, fixed ones last", () => {
		const laid = applyLayout(subject(true), layout({ order: ["status:draft", "status:gone"] }));
		expect(keysOf(laid)).toEqual(["status:draft", "status:idea", "status:outline", "none"]);
	});

	it("ignores a stored order for a grouping that is not reorderable (Status)", () => {
		const laid = applyLayout(subject(false), layout({ order: ["status:draft"] }));
		expect(keysOf(laid)).toEqual(["status:idea", "status:outline", "status:draft", "none"]);
		expect(laid.reorderable).toBe(false);
	});

	it("reports allHidden and no lastShownKey for a stale layout that hides every item", () => {
		const laid = applyLayout(
			subject(true),
			layout({ hidden: ["status:idea", "status:outline", "status:draft", "none"] }),
		);
		expect(laid.allHidden).toBe(true);
		expect(laid.lastShownKey).toBeNull();
		expect(laid.shownHideable).toBe(0);
		expect(laid.items.find((i) => i.key === "none")?.hidden).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

describe("applyLayout (rules)", () => {
	it("matches nothing with stale or repeated order keys (F4-6)", () => {
		const items = [mv("a"), mv("b"), mv("c")];
		const laid = applyLayout(subjectOf(items), layout({ order: ["gone", "c", "c", "a", "gone", "a"] }));
		expect(keysOf(laid)).toEqual(["c", "a", "b"]);
	});

	it("hides nothing for a stale hidden key and never throws (F4-6)", () => {
		const items = [mv("a"), mv("b")];
		const laid = applyLayout(subjectOf(items), layout({ hidden: ["gone"], collapsed: ["gone"] }));
		expect(laid.items.every((i) => !i.hidden && !i.collapsed)).toBe(true);
		expect(laid.shownHideable).toBe(2);
	});

	it("keeps tail items after the movable ones in model order, never reordered, but hideable (F6-6)", () => {
		const items = [tl("neutral"), mv("a"), tl("unassigned"), mv("b")];
		const laid = applyLayout(subjectOf(items), layout({ order: ["unassigned", "b", "neutral"], hidden: ["neutral"] }));
		expect(keysOf(laid)).toEqual(["b", "a", "neutral", "unassigned"]);
		expect(laid.items.find((i) => i.key === "neutral")?.hidden).toBe(true);
		expect(laid.items.find((i) => i.key === "neutral")?.kind).toBe("tail");
		expect(laid.natural).toEqual(["a", "b"]);
	});

	it("keeps fixed items last in model order and never hides them", () => {
		const items = [fx("new"), mv("a"), fx("none"), mv("b")];
		const laid = applyLayout(subjectOf(items), layout({ order: ["none", "b"], hidden: ["new", "none"] }));
		expect(keysOf(laid)).toEqual(["b", "a", "new", "none"]);
		expect(laid.items.filter((i) => i.kind === "fixed").every((i) => !i.hidden)).toBe(true);
		expect(laid.hideable).toBe(2);
	});

	it("marks an item both hidden and collapsed, so it returns collapsed (F7-8)", () => {
		const items = [mv("a"), mv("b")];
		const laid = applyLayout(subjectOf(items), layout({ hidden: ["a"], collapsed: ["a"] }));
		const a = laid.items.find((i) => i.key === "a");
		expect(a?.hidden).toBe(true);
		expect(a?.collapsed).toBe(true);
		expect(laid.items.find((i) => i.key === "b")?.collapsed).toBe(false);
	});

	it("ignores a stored collapse for an item that is not collapsible (new)", () => {
		const items = [mv("a"), fx("new", false), fx("none")];
		const laid = applyLayout(subjectOf(items), layout({ collapsed: ["new", "none", "a"] }));
		expect(laid.items.find((i) => i.key === "new")?.collapsed).toBe(false);
		expect(laid.items.find((i) => i.key === "none")?.collapsed).toBe(true);
		expect(laid.items.find((i) => i.key === "a")?.collapsed).toBe(true);
	});

	it("treats every item as collapsible when the subject has no collapsible()", () => {
		const subject: LayoutSubject<Item> = { items: [fx("none")], keyOf: (i) => i.key, kindOf: (i) => i.kind, reorderable: true };
		expect(applyLayout(subject, layout({ collapsed: ["none"] })).items[0]?.collapsed).toBe(true);
	});

	it("keeps the item and kind on each laid item", () => {
		const a = mv("a");
		const laid = applyLayout(subjectOf([a]), EMPTY_LAYOUT);
		expect(laid.items[0]).toEqual({ item: a, key: "a", kind: "movable", hidden: false, collapsed: false });
	});
});

describe("applyLayout (counts)", () => {
	const items = [mv("a"), mv("b"), tl("t"), fx("none")];

	it("counts movable and tail as hideable, fixed not", () => {
		const laid = applyLayout(subjectOf(items), EMPTY_LAYOUT);
		expect(laid.hideable).toBe(3);
		expect(laid.shownHideable).toBe(3);
		expect(laid.lastShownKey).toBeNull();
		expect(laid.allHidden).toBe(false);
	});

	it("names the one shown hideable item as lastShownKey (a tail item counts)", () => {
		const laid = applyLayout(subjectOf(items), layout({ hidden: ["a", "b"] }));
		expect(laid.shownHideable).toBe(1);
		expect(laid.lastShownKey).toBe("t");
		expect(laid.allHidden).toBe(false);
	});

	it("has no lastShownKey at two shown", () => {
		const laid = applyLayout(subjectOf(items), layout({ hidden: ["a"] }));
		expect(laid.shownHideable).toBe(2);
		expect(laid.lastShownKey).toBeNull();
	});

	it("is not allHidden when there is nothing hideable", () => {
		const laid = applyLayout(subjectOf([fx("none")]), layout({ hidden: ["none"] }));
		expect(laid.hideable).toBe(0);
		expect(laid.allHidden).toBe(false);
		expect(laid.lastShownKey).toBeNull();
	});

	it("is not allHidden when one hideable item is shown", () => {
		const laid = applyLayout(subjectOf(items), layout({ hidden: ["a", "b"] }));
		expect(laid.allHidden).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// Property test (seeded, deterministic)
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const KINDS: readonly ItemKind[] = ["movable", "tail", "fixed"];

function randomCase(rnd: () => number): { items: Item[]; lay: ViewLayout; reorderable: boolean } {
	const n = Math.floor(rnd() * 9);
	const items = Array.from({ length: n }, (_, i) => ({ key: `k${i}`, kind: KINDS[Math.floor(rnd() * 3)]! }));
	const pool = [...items.map((i) => i.key), "stale1", "stale2"];
	const pick = (): string[] => Array.from({ length: Math.floor(rnd() * 8) }, () => pool[Math.floor(rnd() * pool.length)]!);
	return { items, lay: layout({ order: pick(), hidden: pick(), collapsed: pick() }), reorderable: rnd() < 0.5 };
}

describe("applyLayout (property)", () => {
	const rnd = mulberry32(21021);
	const cases = Array.from({ length: 500 }, () => randomCase(rnd));

	it("holds exactly the input items, none lost or duplicated", () => {
		for (const c of cases) {
			const laid = applyLayout(subjectOf(c.items, c.reorderable), c.lay);
			expect(laid.items.map((i) => i.item).sort((x, y) => x.key.localeCompare(y.key))).toEqual(
				[...c.items].sort((x, y) => x.key.localeCompare(y.key)),
			);
		}
	});

	it("never hides a fixed item, and hides exactly the hideable items the layout names", () => {
		for (const c of cases) {
			const laid = applyLayout(subjectOf(c.items, c.reorderable), c.lay);
			for (const i of laid.items) expect(i.hidden).toBe(i.kind !== "fixed" && c.lay.hidden.includes(i.key));
		}
	});

	it("puts movable, then tail, then fixed, tail and fixed in model order", () => {
		for (const c of cases) {
			const laid = applyLayout(subjectOf(c.items, c.reorderable), c.lay);
			const rank = { movable: 0, tail: 1, fixed: 2 } as const;
			const ranks = laid.items.map((i) => rank[i.kind]);
			expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
			for (const kind of ["tail", "fixed"] as const) {
				expect(laid.items.filter((i) => i.kind === kind).map((i) => i.key)).toEqual(
					c.items.filter((i) => i.kind === kind).map((i) => i.key),
				);
			}
		}
	});

	it("keeps model order for a non-reorderable subject", () => {
		for (const c of cases.filter((x) => !x.reorderable)) {
			const laid = applyLayout(subjectOf(c.items, false), c.lay);
			const movable = c.items.filter((i) => i.kind === "movable").map((i) => i.key);
			expect(laid.items.filter((i) => i.kind === "movable").map((i) => i.key)).toEqual(movable);
		}
	});

	it("puts ordered movable items first in layout order, unmentioned ones after in model order", () => {
		for (const c of cases.filter((x) => x.reorderable)) {
			const laid = applyLayout(subjectOf(c.items, true), c.lay);
			const movable = c.items.filter((i) => i.kind === "movable").map((i) => i.key);
			const ordered = [...new Set(c.lay.order)].filter((k) => movable.includes(k));
			const unmentioned = movable.filter((k) => !ordered.includes(k));
			expect(laid.items.filter((i) => i.kind === "movable").map((i) => i.key)).toEqual([...ordered, ...unmentioned]);
			expect(laid.natural).toEqual(movable);
		}
	});

	it("reports counts, lastShownKey and allHidden that agree with the marks", () => {
		for (const c of cases) {
			const laid = applyLayout(subjectOf(c.items, c.reorderable), c.lay);
			const hideable = laid.items.filter((i) => i.kind !== "fixed");
			const shown = hideable.filter((i) => !i.hidden);
			expect(laid.hideable).toBe(hideable.length);
			expect(laid.shownHideable).toBe(shown.length);
			expect(laid.lastShownKey).toBe(shown.length === 1 ? shown[0]!.key : null);
			expect(laid.allHidden).toBe(hideable.length > 0 && shown.length === 0);
		}
	});
});

// ---------------------------------------------------------------------------
// LAYOUT_FIELDS, canReorder, defaults
// ---------------------------------------------------------------------------

describe("LAYOUT_FIELDS", () => {
	it("has exactly the SDD rows", () => {
		expect(LAYOUT_FIELDS).toEqual({
			board: {
				status: ["hidden", "collapsed"],
				act: ["hidden", "order", "collapsed"],
				chapter: ["hidden", "order", "collapsed"],
				pov: ["hidden", "order", "collapsed"],
				location: ["hidden", "order", "collapsed"],
			},
			timeline: {
				pov: ["hidden", "order"],
				location: ["hidden", "order"],
				plotline: ["hidden", "order"],
				character: ["hidden", "order"],
				rail: ["collapsed"],
			},
			plotgrid: { plotlines: ["hidden", "order"] },
			plotlines: { groups: ["hidden", "order", "collapsed"] },
		});
	});

	it("lists every view, in LAYOUT_VIEWS order", () => {
		expect(LAYOUT_VIEWS).toEqual(["board", "timeline", "plotgrid", "plotlines"]);
		expect(Object.keys(LAYOUT_FIELDS)).toEqual([...LAYOUT_VIEWS]);
	});

	it("pins the board grouping ids to BOARD_GROUP_BY", () => {
		expect(Object.keys(LAYOUT_FIELDS.board)).toEqual([...BOARD_GROUP_BY]);
	});
});

describe("canReorder", () => {
	it("is false for board/status and true for every other board grouping", () => {
		expect(canReorder("board", "status")).toBe(false);
		for (const g of BOARD_GROUP_BY.filter((x) => x !== "status")) expect(canReorder("board", g)).toBe(true);
	});

	it("is false for timeline/rail and true for the timeline lanes, plotgrid and plotlines", () => {
		expect(canReorder("timeline", "rail")).toBe(false);
		for (const g of ["pov", "location", "plotline", "character"]) expect(canReorder("timeline", g)).toBe(true);
		expect(canReorder("plotgrid", "plotlines")).toBe(true);
		expect(canReorder("plotlines", "groups")).toBe(true);
	});

	it("is false for an unknown grouping, including prototype member names", () => {
		expect(canReorder("board", "nope")).toBe(false);
		expect(canReorder("board", "constructor")).toBe(false);
		expect(canReorder("plotgrid", "__proto__")).toBe(false);
	});
});

describe("EMPTY_LAYOUT and isDefaultLayout", () => {
	it("EMPTY_LAYOUT is frozen and empty", () => {
		expect(Object.isFrozen(EMPTY_LAYOUT)).toBe(true);
		expect(Object.isFrozen(EMPTY_LAYOUT.order)).toBe(true);
		expect(Object.isFrozen(EMPTY_LAYOUT.hidden)).toBe(true);
		expect(Object.isFrozen(EMPTY_LAYOUT.collapsed)).toBe(true);
		expect(EMPTY_LAYOUT).toEqual({ order: [], hidden: [], collapsed: [] });
	});

	it("is true only for three empty arrays", () => {
		expect(isDefaultLayout(EMPTY_LAYOUT)).toBe(true);
		expect(isDefaultLayout(layout())).toBe(true);
		expect(isDefaultLayout(layout({ order: ["a"] }))).toBe(false);
		expect(isDefaultLayout(layout({ hidden: ["a"] }))).toBe(false);
		expect(isDefaultLayout(layout({ collapsed: ["a"] }))).toBe(false);
	});
});

/**
 * viewLayout.test.ts — spec 021 Phase 1, T1.1 and T1.2.
 *
 * T1.1, the pure layout step: one `applyLayout` puts any view's items in display order
 * (ordered movable + unmentioned movable + tail + fixed) and marks them hidden and
 * collapsed. `LAYOUT_FIELDS` is the one source of what a (view, grouping) may store.
 *
 * T1.2, the mutations (`setHidden`, `moveItem`, `toggleCollapsed`, `showAll`,
 * `resetLayout`; a refused change returns the same object) and the record helpers
 * (`layoutOf`, `withLayout`: immutable, own keys only, canonical form, pruning).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples, Complex Logic, Runtime View W6, Error Handling, ADR-1, ADR-2, ADR-4
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-1.md (T1.1, T1.2)
 */

import { describe, it, expect } from "vitest";
import { BOARD_GROUP_BY, type BoardColumn } from "workspace/boardGrouping";
import { SWIMLANE_KEYS } from "workspace/workspaceModel";
import {
	applyLayout,
	canReorder,
	EMPTY_LAYOUT,
	isDefaultLayout,
	LAYOUT_FIELDS,
	LAYOUT_VIEWS,
	layoutOf,
	moveItem,
	resetLayout,
	setHidden,
	showAll,
	toggleCollapsed,
	withLayout,
	type ItemKind,
	type LayoutSubject,
	type ViewLayout,
	type ViewLayouts,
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
		expect(laid.items[0]).toEqual({ item: a, key: "a", kind: "movable", hidden: false, collapsed: false, collapsible: true });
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

	it("pins the timeline grouping ids to SWIMLANE_KEYS plus rail (spec 021 T2.1)", () => {
		expect(Object.keys(LAYOUT_FIELDS.timeline)).toEqual([...SWIMLANE_KEYS, "rail"]);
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

// ---------------------------------------------------------------------------
// T1.2 — mutations
// ---------------------------------------------------------------------------

const laidOf = (items: readonly Item[], lay: ViewLayout = EMPTY_LAYOUT, reorderable = true) =>
	applyLayout(subjectOf(items, reorderable), lay);

describe("setHidden", () => {
	const items = [mv("a"), mv("b"), tl("t"), fx("none")];

	it("hides and shows an item, keeping order and collapsed", () => {
		const start = layout({ order: ["b", "a"], collapsed: ["a"] });
		const hid = setHidden(start, laidOf(items, start), "a", true);
		expect(hid).toEqual(layout({ order: ["b", "a"], hidden: ["a"], collapsed: ["a"] }));
		const shown = setHidden(hid, laidOf(items, hid), "a", false);
		expect(shown).toEqual(start);
	});

	it("keeps stale hidden keys when showing an item", () => {
		const start = layout({ hidden: ["gone", "a"] });
		expect(setHidden(start, laidOf(items, start), "a", false).hidden).toEqual(["gone"]);
	});

	it("refuses the last shown hideable item, a tail item counting (same object)", () => {
		const start = layout({ hidden: ["a", "b"] });
		expect(setHidden(start, laidOf(items, start), "t", true)).toBe(start);
		const twoShown = layout({ hidden: ["a"] });
		expect(setHidden(twoShown, laidOf(items, twoShown), "t", true).hidden).toEqual(["a", "t"]);
		expect(setHidden(twoShown, laidOf(items, twoShown), "b", true).hidden).toEqual(["a", "b"]);
	});

	it("refuses from the layout passed in, not from a stale laid (F1-8)", () => {
		const staleLaid = laidOf(items, EMPTY_LAYOUT);
		const fresh = layout({ hidden: ["a", "t"] });
		expect(setHidden(fresh, staleLaid, "b", true)).toBe(fresh);
	});

	it("refuses a fixed key, an unknown key, and a no-op (same object)", () => {
		const start = layout();
		const laid = laidOf(items, start);
		expect(setHidden(start, laid, "none", true)).toBe(start);
		expect(setHidden(start, laid, "gone", true)).toBe(start);
		expect(setHidden(start, laid, "a", false)).toBe(start);
		const hid = layout({ hidden: ["a"] });
		expect(setHidden(hid, laidOf(items, hid), "a", true)).toBe(hid);
	});
});

describe("moveItem", () => {
	const items = [mv("a"), mv("b"), mv("c"), tl("t"), fx("none")];

	it("swaps by one among movable items", () => {
		expect(moveItem(EMPTY_LAYOUT, laidOf(items), "a", 1).order).toEqual(["b", "a", "c"]);
		expect(moveItem(EMPTY_LAYOUT, laidOf(items), "c", -1).order).toEqual(["a", "c", "b"]);
	});

	it("moves past hidden items by default (the panel lists them)", () => {
		const start = layout({ hidden: ["b"] });
		const next = moveItem(start, laidOf(items, start), "a", 1);
		expect(next.order).toEqual(["b", "a", "c"]);
		expect(next.hidden).toEqual(["b"]);
	});

	it("stores no order after moving and moving back", () => {
		const once = moveItem(EMPTY_LAYOUT, laidOf(items), "b", -1);
		const back = moveItem(once, laidOf(items, once), "b", 1);
		expect(back.order).toEqual([]);
	});

	it("refuses at the ends, for an unknown, tail or fixed key (same object)", () => {
		const laid = laidOf(items);
		expect(moveItem(EMPTY_LAYOUT, laid, "a", -1)).toBe(EMPTY_LAYOUT);
		expect(moveItem(EMPTY_LAYOUT, laid, "c", 1)).toBe(EMPTY_LAYOUT);
		expect(moveItem(EMPTY_LAYOUT, laid, "gone", 1)).toBe(EMPTY_LAYOUT);
		expect(moveItem(EMPTY_LAYOUT, laid, "t", -1)).toBe(EMPTY_LAYOUT);
		expect(moveItem(EMPTY_LAYOUT, laid, "none", -1)).toBe(EMPTY_LAYOUT);
	});

	it("refuses when the subject is not reorderable (Status)", () => {
		expect(moveItem(EMPTY_LAYOUT, laidOf(items, EMPTY_LAYOUT, false), "a", 1)).toBe(EMPTY_LAYOUT);
	});

	it("with skipHidden swaps with the nearest shown neighbour", () => {
		const start = layout({ hidden: ["b"] });
		expect(moveItem(start, laidOf(items, start), "a", 1, true).order).toEqual(["c", "b", "a"]);
		expect(moveItem(start, laidOf(items, start), "c", -1, true).order).toEqual(["c", "b", "a"]);
	});

	it("with skipHidden refuses when no shown neighbour exists in that direction", () => {
		const start = layout({ hidden: ["b", "c"] });
		expect(moveItem(start, laidOf(items, start), "a", 1, true)).toBe(start);
	});

	it("drops a stale order key on the next move, keeping stale hidden and collapsed (F6-4)", () => {
		const start = layout({ order: ["gone", "c"], hidden: ["old"], collapsed: ["old"] });
		const next = moveItem(start, laidOf(items, start), "a", 1);
		expect(next).toEqual(layout({ order: ["c", "b", "a"], hidden: ["old"], collapsed: ["old"] }));
	});
});

describe("toggleCollapsed", () => {
	const items = [mv("a"), fx("new", false), fx("none")];

	it("collapses and expands an item, including a fixed collapsible one", () => {
		const once = toggleCollapsed(EMPTY_LAYOUT, laidOf(items), "none");
		expect(once.collapsed).toEqual(["none"]);
		expect(toggleCollapsed(once, laidOf(items, once), "none").collapsed).toEqual([]);
	});

	it("reports collapsible on each laid item", () => {
		expect(laidOf(items).items.map((i) => i.collapsible)).toEqual([true, false, true]);
	});

	it("refuses a non-collapsible item and an unknown key (same object)", () => {
		expect(toggleCollapsed(EMPTY_LAYOUT, laidOf(items), "new")).toBe(EMPTY_LAYOUT);
		expect(toggleCollapsed(EMPTY_LAYOUT, laidOf(items), "gone")).toBe(EMPTY_LAYOUT);
	});

	it("keeps stale collapsed keys", () => {
		const start = layout({ collapsed: ["old", "a"] });
		expect(toggleCollapsed(start, laidOf(items, start), "a").collapsed).toEqual(["old"]);
	});
});

describe("showAll and resetLayout", () => {
	const items = [mv("a"), mv("b"), tl("t")];

	it("showAll clears the hidden keys of present items, keeps stale ones, order and collapsed (F1-5)", () => {
		const start = layout({ order: ["b"], hidden: ["a", "gone", "t"], collapsed: ["a"] });
		expect(showAll(start, laidOf(items, start))).toEqual(layout({ order: ["b"], hidden: ["gone"], collapsed: ["a"] }));
	});

	it("resetLayout returns EMPTY_LAYOUT (F1-6)", () => {
		expect(resetLayout()).toBe(EMPTY_LAYOUT);
	});
});

// ---------------------------------------------------------------------------
// T1.2 — record helpers
// ---------------------------------------------------------------------------

function deepFreeze<T>(o: T): T {
	if (o !== null && typeof o === "object") {
		for (const v of Object.values(o)) deepFreeze(v);
		Object.freeze(o);
	}
	return o;
}

/** The W6 record (SDD Runtime View). */
function w6(): ViewLayouts {
	return {
		board: {
			"book:B": {
				status: { hidden: ["status:outline", "status:final"], collapsed: ["status:done"] },
				act: { order: ["act:3", "act:2", "act:1"], hidden: ["act:4"] },
			},
		},
		timeline: { "book:B": { rail: { collapsed: ["act:2"] }, pov: { hidden: ["pov:Bo"] } } },
		plotlines: { "book:B": { groups: { hidden: ["unassigned"], collapsed: ["plotline:Heist"] } } },
	};
}

describe("layoutOf", () => {
	it("returns EMPTY_LAYOUT when absent at any level", () => {
		const r = w6();
		expect(layoutOf({}, "board", "book:B", "act")).toBe(EMPTY_LAYOUT);
		expect(layoutOf(r, "plotgrid", "book:B", "plotlines")).toBe(EMPTY_LAYOUT);
		expect(layoutOf(r, "board", "book:A", "act")).toBe(EMPTY_LAYOUT);
		expect(layoutOf(r, "board", "book:B", "pov")).toBe(EMPTY_LAYOUT);
	});

	it("reads a stored layout with absent fields as empty arrays", () => {
		expect(layoutOf(w6(), "board", "book:B", "act")).toEqual(
			layout({ order: ["act:3", "act:2", "act:1"], hidden: ["act:4"] }),
		);
	});

	it("returns arrays that do not alias the stored record", () => {
		const r = w6();
		const read = layoutOf(r, "board", "book:B", "act");
		expect(read.order).not.toBe(r.board?.["book:B"]?.act?.order);
		(read.hidden as string[]).push("act:9");
		expect(r.board?.["book:B"]?.act?.hidden).toEqual(["act:4"]);
	});

	it("keeps the same key under two groupings or views apart (F4-9, F8-5)", () => {
		const r = w6();
		expect(layoutOf(r, "timeline", "book:B", "rail").collapsed).toEqual(["act:2"]);
		expect(layoutOf(r, "board", "book:B", "act").collapsed).toEqual([]);
		expect(layoutOf(r, "timeline", "book:B", "pov").hidden).toEqual(["pov:Bo"]);
		expect(layoutOf(r, "board", "book:B", "pov")).toBe(EMPTY_LAYOUT);
	});

	it("reads own keys only (__proto__, constructor as scope or grouping)", () => {
		const r = w6();
		expect(layoutOf(r, "board", "__proto__", "act")).toBe(EMPTY_LAYOUT);
		expect(layoutOf(r, "board", "constructor", "act")).toBe(EMPTY_LAYOUT);
		expect(layoutOf(r, "board", "book:B", "constructor")).toBe(EMPTY_LAYOUT);
		const own: ViewLayouts = { board: Object.fromEntries([["__proto__", { act: { hidden: ["act:1"] } }]]) };
		expect(layoutOf(own, "board", "__proto__", "act").hidden).toEqual(["act:1"]);
	});
});

describe("withLayout", () => {
	it("does not change the input record", () => {
		const r = deepFreeze(w6());
		const next = withLayout(r, "board", "book:B", "act", layout({ hidden: ["act:9"] }), []);
		expect(r).toEqual(w6());
		expect(next.board?.["book:B"]?.act).toEqual({ hidden: ["act:9"] });
	});

	it("Reset layout of board/status deletes only that entry (W6, F1-6)", () => {
		const next = withLayout(w6(), "board", "book:B", "status", EMPTY_LAYOUT, []);
		const expected = w6();
		delete expected.board?.["book:B"]?.status;
		expect(next).toEqual(expected);
	});

	it("prunes empty grouping, scope and view maps (F4-5)", () => {
		const r: ViewLayouts = { plotgrid: { "book:B": { plotlines: { hidden: ["plotline:A"] } } }, board: w6().board };
		expect(withLayout(r, "plotgrid", "book:B", "plotlines", EMPTY_LAYOUT, [])).toEqual({ board: w6().board });
		expect(withLayout({}, "plotgrid", "book:B", "plotlines", EMPTY_LAYOUT, [])).toEqual({});
	});

	it("stores an order equal to natural as absent", () => {
		const next = withLayout({}, "board", "none", "act", layout({ order: ["act:1", "act:2"], hidden: ["act:2"] }), ["act:1", "act:2"]);
		expect(next).toEqual({ board: { none: { act: { hidden: ["act:2"] } } } });
		const moved = withLayout({}, "board", "none", "act", layout({ order: ["act:2", "act:1"] }), ["act:1", "act:2"]);
		expect(moved).toEqual({ board: { none: { act: { order: ["act:2", "act:1"] } } } });
	});

	it("writes only the fields LAYOUT_FIELDS allows (no order for Status, no hidden for Rail)", () => {
		const all = layout({ order: ["x:2", "x:1"], hidden: ["x:1"], collapsed: ["x:2"] });
		expect(withLayout({}, "board", "none", "status", all, ["x:1", "x:2"])).toEqual({
			board: { none: { status: { hidden: ["x:1"], collapsed: ["x:2"] } } },
		});
		expect(withLayout({}, "timeline", "none", "rail", all, ["x:1", "x:2"])).toEqual({
			timeline: { none: { rail: { collapsed: ["x:2"] } } },
		});
		expect(withLayout({}, "board", "none", "nope", all, [])).toEqual({});
	});

	it("keeps board/act and timeline/rail collapse of act:2 as separate entries (F7-9)", () => {
		const a = withLayout({}, "board", "book:B", "act", layout({ collapsed: ["act:2"] }), []);
		const b = withLayout(a, "timeline", "book:B", "rail", layout({ collapsed: ["act:2"] }), []);
		const c = withLayout(b, "board", "book:B", "act", EMPTY_LAYOUT, []);
		expect(c).toEqual({ timeline: { "book:B": { rail: { collapsed: ["act:2"] } } } });
	});

	it("leaves other scopes and views untouched (F4-2, F4-3, F4-4)", () => {
		const r = w6();
		const next = withLayout(r, "board", "book:A", "act", layout({ hidden: ["act:1"] }), []);
		expect(next.board?.["book:B"]).toEqual(w6().board?.["book:B"]);
		expect(next.timeline).toEqual(w6().timeline);
		expect(next.plotlines).toEqual(w6().plotlines);
		expect(next.board?.["book:A"]).toEqual({ act: { hidden: ["act:1"] } });
	});

	it("stores __proto__ and constructor scopes as own data properties", () => {
		const next = withLayout({}, "board", "__proto__", "act", layout({ hidden: ["act:1"] }), []);
		expect(Object.prototype.hasOwnProperty.call(next.board, "__proto__")).toBe(true);
		expect(layoutOf(next, "board", "__proto__", "act").hidden).toEqual(["act:1"]);
		expect(layoutOf(next, "board", "constructor", "act")).toBe(EMPTY_LAYOUT);
	});

	it("does not share arrays with the layout passed in", () => {
		const hidden = ["act:1"];
		const next = withLayout({}, "board", "none", "act", layout({ hidden }), []);
		hidden.push("act:2");
		expect(next.board?.none?.act?.hidden).toEqual(["act:1"]);
	});
});

describe("rename case (F4-9)", () => {
	it.each([
		["plotline:Heist", "plotline:Heist Two"],
		["character:Ada", "character:Ada Lind"],
	])("a stored %s matches nothing after the note becomes %s, and is kept", (oldKey, newKey) => {
		const stored = layout({ order: ["x", oldKey], hidden: [oldKey] });
		const items = [mv(newKey), mv("x"), mv("y")];
		const laid = laidOf(items, stored);
		expect(laid.items.find((i) => i.key === newKey)?.hidden).toBe(false);
		expect(keysOf(laid)).toEqual(["x", newKey, "y"]);
		const record = withLayout({}, "timeline", "none", "plotline", stored, laid.natural);
		expect(layoutOf(record, "timeline", "none", "plotline").hidden).toEqual([oldKey]);
		expect(showAll(stored, laid)).toBe(stored);
	});
});

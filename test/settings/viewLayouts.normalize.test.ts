/**
 * viewLayouts.normalize.test.ts — T1.3 (spec 021, Phase 1)
 *
 * `normalizeViewLayouts` is the fail-closed read of `settings.viewLayouts`: each SDD rule is a
 * test, plus prototype-key safety, a seeded fuzz over arbitrary JSON, idempotence, freshness and
 * the old/newer data cases (PRD F4-8). The allow-list keeps `board/status` without `order` (F6-5).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Data Storage Changes, Internal API Changes (normalizeViewLayouts), ADR-2
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-1.md §T1.3
 */

import { describe, it, expect } from "vitest";
import { normalizeViewLayouts } from "../../src/types/index";
import { LAYOUT_FIELDS, LAYOUT_VIEWS, type LayoutView } from "../../src/workspace/viewLayout";

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** One valid layout under board/act for scope "none", wrapped in `extra` siblings. */
function boardAct(layout: unknown): unknown {
	return { board: { none: { act: layout } } };
}

// ---------------------------------------------------------------------------
// SDD rules
// ---------------------------------------------------------------------------

describe("normalizeViewLayouts — shape rules", () => {
	it("falls back to {} for a non-object", () => {
		for (const v of [null, undefined, "board", 0, 3, true, [], [{ board: {} }]]) expect(normalizeViewLayouts(v)).toEqual({});
	});

	it("keeps a valid record for every view and grouping unchanged", () => {
		const stored = {
			board: { none: { status: { hidden: ["done"], collapsed: ["draft"] }, act: { order: ["2", "1"], hidden: ["3"], collapsed: ["1"] } } },
			timeline: { "book:B.md": { pov: { order: ["Ann", "Bo"], hidden: ["Cy"] }, rail: { collapsed: ["unplaced"] } } },
			plotgrid: { "plotline:P.md": { plotlines: { order: ["P/A.md"], hidden: ["P/B.md"] } } },
			plotlines: { none: { groups: { order: ["g1"], hidden: ["g2"], collapsed: ["g1"] } } },
		};
		expect(normalizeViewLayouts(stored)).toEqual(stored);
	});

	it("drops an unknown view and keeps the known ones", () => {
		const out = normalizeViewLayouts({ kanban: { none: { act: { hidden: ["1"] } } }, ...(boardAct({ hidden: ["1"] }) as object) });
		expect(out).toEqual({ board: { none: { act: { hidden: ["1"] } } } });
	});

	it("drops a non-object scope map", () => {
		for (const scopes of [null, "none", 3, ["none"], [{ act: { hidden: ["1"] } }]]) {
			expect(normalizeViewLayouts({ board: scopes, plotgrid: { none: { plotlines: { hidden: ["x"] } } } })).toEqual({
				plotgrid: { none: { plotlines: { hidden: ["x"] } } },
			});
		}
	});

	it("drops a non-object grouping map", () => {
		for (const groupings of [null, "act", 3, [{ act: { hidden: ["1"] } }]]) {
			expect(normalizeViewLayouts({ board: { a: groupings, b: { act: { hidden: ["1"] } } } })).toEqual({ board: { b: { act: { hidden: ["1"] } } } });
		}
	});

	it("drops a grouping the view does not have", () => {
		const out = normalizeViewLayouts({ board: { none: { rail: { collapsed: ["x"] }, scene: { hidden: ["x"] }, act: { hidden: ["1"] } } } });
		expect(out).toEqual({ board: { none: { act: { hidden: ["1"] } } } });
	});

	it("drops a non-object layout", () => {
		for (const layout of [null, "1", 3, [["1"]]]) {
			expect(normalizeViewLayouts({ board: { none: { act: layout, pov: { hidden: ["Ann"] } } } })).toEqual({ board: { none: { pov: { hidden: ["Ann"] } } } });
		}
	});

	it("keeps only the fields the (view, grouping) allows", () => {
		expect(normalizeViewLayouts({ timeline: { none: { pov: { order: ["a"], hidden: ["b"], collapsed: ["c"], pinned: ["d"] } } } })).toEqual({
			timeline: { none: { pov: { order: ["a"], hidden: ["b"] } } },
		});
		expect(normalizeViewLayouts({ timeline: { none: { rail: { order: ["a"], hidden: ["b"], collapsed: ["c"] } } } })).toEqual({
			timeline: { none: { rail: { collapsed: ["c"] } } },
		});
		expect(normalizeViewLayouts({ plotgrid: { none: { plotlines: { order: ["a"], collapsed: ["c"] } } } })).toEqual({
			plotgrid: { none: { plotlines: { order: ["a"] } } },
		});
	});

	it("strips a hand-edited board/status order (F6-5)", () => {
		const out = normalizeViewLayouts({ board: { none: { status: { order: ["done", "draft"], hidden: ["idea"] } } } });
		expect(out).toEqual({ board: { none: { status: { hidden: ["idea"] } } } });
		expect(normalizeViewLayouts({ board: { none: { status: { order: ["done", "draft"] } } } })).toEqual({});
	});

	it("drops a field that is not an array", () => {
		for (const field of ["1", 1, null, { 0: "1" }, true]) {
			expect(normalizeViewLayouts(boardAct({ order: field, hidden: ["2"] }))).toEqual(boardAct({ hidden: ["2"] }));
		}
	});

	it("filters entries to non-empty strings", () => {
		const out = normalizeViewLayouts(boardAct({ hidden: ["1", "", 2, null, ["3"], { k: "4" }, true, "5"] }));
		expect(out).toEqual(boardAct({ hidden: ["1", "5"] }));
	});

	it("de-duplicates entries, first occurrence wins", () => {
		const out = normalizeViewLayouts(boardAct({ order: ["3", "1", "3", "2", "1"] }));
		expect(out).toEqual(boardAct({ order: ["3", "1", "2"] }));
	});

	it("drops an empty field, then an empty layout, scope and view", () => {
		expect(normalizeViewLayouts(boardAct({ order: [], hidden: ["", 3], collapsed: ["1"] }))).toEqual(boardAct({ collapsed: ["1"] }));
		expect(normalizeViewLayouts(boardAct({ order: [], hidden: [""] }))).toEqual({});
		expect(normalizeViewLayouts({ board: { none: {} }, timeline: {}, plotgrid: { a: { plotlines: {} } } })).toEqual({});
		expect(normalizeViewLayouts({ board: { a: { act: {} }, b: { act: { hidden: ["1"] } } } })).toEqual({ board: { b: { act: { hidden: ["1"] } } } });
	});
});

// ---------------------------------------------------------------------------
// Own keys and prototype keys
// ---------------------------------------------------------------------------

describe("normalizeViewLayouts — own keys only", () => {
	it("keeps scope keys __proto__ and constructor as data properties", () => {
		const raw: unknown = JSON.parse('{"board":{"__proto__":{"act":{"hidden":["1"]}},"constructor":{"pov":{"order":["Ann"]}}}}');
		const board = normalizeViewLayouts(raw).board ?? {};
		expect(Object.getPrototypeOf(board)).toBe(Object.prototype);
		expect(hasOwn(board, "__proto__")).toBe(true);
		expect(hasOwn(board, "constructor")).toBe(true);
		expect(Object.keys(board).sort()).toEqual(["__proto__", "constructor"]);
		expect(Object.getOwnPropertyDescriptor(board, "__proto__")?.value).toEqual({ act: { hidden: ["1"] } });
		expect(Object.getOwnPropertyDescriptor(board, "constructor")?.value).toEqual({ pov: { order: ["Ann"] } });
	});

	it("never reads a prototype member as a scope, grouping or field", () => {
		const raw = { board: { none: { constructor: { hidden: ["x"] }, toString: { hidden: ["y"] }, act: { hidden: ["1"] } } } };
		expect(normalizeViewLayouts(raw)).toEqual({ board: { none: { act: { hidden: ["1"] } } } });
		expect(normalizeViewLayouts({ board: { none: { hasOwnProperty: {} } } })).toEqual({});
	});

	it("ignores inherited views, scopes, groupings and fields", () => {
		const inheritedLayout = Object.create({ order: ["9"] }) as Record<string, unknown>;
		inheritedLayout.hidden = ["1"];
		const groupings = Object.create({ pov: { hidden: ["Ann"] } }) as Record<string, unknown>;
		groupings.act = inheritedLayout;
		const scopes = Object.create({ "book:Inherited.md": { act: { hidden: ["2"] } } }) as Record<string, unknown>;
		scopes.none = groupings;
		const root = Object.create({ timeline: { none: { pov: { hidden: ["Bo"] } } } }) as Record<string, unknown>;
		root.board = scopes;
		expect(normalizeViewLayouts(root)).toEqual({ board: { none: { act: { hidden: ["1"] } } } });
	});
});

// ---------------------------------------------------------------------------
// Fuzz, idempotence, freshness
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32) so the fuzz is reproducible. */
function rng(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const KEY_POOL = [
	...LAYOUT_VIEWS, "none", "book:B.md", "status", "act", "pov", "rail", "plotlines", "groups",
	"order", "hidden", "collapsed", "pinned", "__proto__", "constructor", "toString", "", "1", "a",
];

/** Arbitrary JSON, biased towards the record's own key names so deep paths are reached. */
function randomJson(r: () => number, depth: number): unknown {
	const pick = r();
	if (depth <= 0 || pick < 0.2) {
		const leaves: unknown[] = [null, true, false, 0, -1, 2.5, "", "1", "a", KEY_POOL[Math.floor(r() * KEY_POOL.length)]];
		return leaves[Math.floor(r() * leaves.length)];
	}
	const n = Math.floor(r() * 5);
	if (pick < 0.5) return Array.from({ length: n }, () => randomJson(r, depth - 1));
	return Object.fromEntries(Array.from({ length: n }, () => [KEY_POOL[Math.floor(r() * KEY_POOL.length)], randomJson(r, depth - 1)]));
}

/** Asserts the canonical stored form: allowed fields only, non-empty unique strings, no empty containers. */
function expectCanonical(out: Record<string, unknown>, label: string): void {
	for (const view of Object.keys(out)) {
		expect(LAYOUT_VIEWS, label).toContain(view);
		const scopes = out[view] as Record<string, Record<string, Record<string, unknown>>>;
		expect(Object.keys(scopes).length, label).toBeGreaterThan(0);
		for (const scope of Object.keys(scopes)) {
			const groupings = Object.getOwnPropertyDescriptor(scopes, scope)?.value as Record<string, Record<string, unknown>>;
			expect(Object.keys(groupings).length, label).toBeGreaterThan(0);
			for (const grouping of Object.keys(groupings)) {
				const allowed = LAYOUT_FIELDS[view as LayoutView][grouping];
				expect(allowed, `${label} ${view}/${grouping}`).toBeDefined();
				const layout = groupings[grouping] ?? {};
				expect(Object.keys(layout).length, label).toBeGreaterThan(0);
				for (const field of Object.keys(layout)) {
					expect(allowed, label).toContain(field);
					const entries = layout[field] as unknown[];
					expect(entries.length, label).toBeGreaterThan(0);
					expect(entries.every((e) => typeof e === "string" && e !== ""), label).toBe(true);
					expect(new Set(entries).size, label).toBe(entries.length);
				}
			}
		}
	}
}

/** A structurally-valid random record, so idempotence is also checked on non-empty outputs. */
function randomRecord(r: () => number): unknown {
	const entry = (): unknown => (r() < 0.8 ? ["1", "2", "", "1", "x", 3][Math.floor(r() * 6)] : null);
	const layout = (): unknown => ({
		order: Array.from({ length: Math.floor(r() * 4) }, entry),
		hidden: Array.from({ length: Math.floor(r() * 4) }, entry),
		collapsed: Array.from({ length: Math.floor(r() * 4) }, entry),
	});
	return Object.fromEntries(
		LAYOUT_VIEWS.filter(() => r() < 0.7).map((view) => [
			view,
			Object.fromEntries(["none", "__proto__", "book:B.md"].filter(() => r() < 0.6).map((scope) => [
				scope,
				Object.fromEntries(Object.keys(LAYOUT_FIELDS[view]).filter(() => r() < 0.5).map((g) => [g, layout()])),
			])),
		]),
	);
}

describe("normalizeViewLayouts — properties", () => {
	it("never throws on arbitrary JSON and always yields the canonical form (500 seeds)", () => {
		for (let seed = 1; seed <= 500; seed++) {
			const raw = randomJson(rng(seed), 6);
			const out = normalizeViewLayouts(raw) as Record<string, unknown>;
			expectCanonical(out, `seed ${seed}`);
		}
	});

	it("is idempotent (500 random records and 500 arbitrary values)", () => {
		for (let seed = 1; seed <= 500; seed++) {
			for (const raw of [randomRecord(rng(seed)), randomJson(rng(seed), 6)]) {
				const once = normalizeViewLayouts(raw);
				expect(normalizeViewLayouts(once), `seed ${seed}`).toEqual(once);
				expectCanonical(once as Record<string, unknown>, `seed ${seed}`);
			}
		}
	});

	it("reaches non-empty outputs in the random records (guards a vacuous property)", () => {
		let nonEmpty = 0;
		for (let seed = 1; seed <= 100; seed++) if (Object.keys(normalizeViewLayouts(randomRecord(rng(seed)))).length > 0) nonEmpty++;
		expect(nonEmpty).toBeGreaterThan(50);
	});

	it("returns a fresh object: mutating the output leaves the input unchanged", () => {
		const stored = { board: { none: { act: { order: ["2", "1"], hidden: ["3"] } } } };
		const snapshot = JSON.parse(JSON.stringify(stored)) as unknown;
		const out = normalizeViewLayouts(stored);
		expect(out).not.toBe(stored);
		const act = out.board?.none?.act;
		act?.order?.push("9");
		act?.hidden?.splice(0);
		if (act) act.collapsed = ["x"];
		if (out.board?.none) out.board.none.pov = { hidden: ["Ann"] };
		if (out.board) out.board["book:B.md"] = {};
		out.timeline = {};
		expect(stored).toEqual(snapshot);
	});
});

// ---------------------------------------------------------------------------
// Old and newer data (PRD F4-8)
// ---------------------------------------------------------------------------

describe("normalizeViewLayouts — old and newer data (F4-8)", () => {
	it("loads old data without the key as {}", () => {
		expect(normalizeViewLayouts(undefined)).toEqual({});
	});

	it("loads the readable parts of newer data with unknown views, groupings and fields", () => {
		const newer = {
			board: { none: { act: { hidden: ["1"], pinned: ["2"], width: { 1: 300 } }, arc: { order: ["a"] } } },
			outline: { none: { chapters: { hidden: ["c1"] } } },
			timeline: { none: { pov: { order: ["Ann"], density: "compact" } }, "book:B.md": { lanes: { hidden: ["x"] } } },
			version: 2,
		};
		expect(normalizeViewLayouts(newer)).toEqual({
			board: { none: { act: { hidden: ["1"] } } },
			timeline: { none: { pov: { order: ["Ann"] } } },
		});
	});
});

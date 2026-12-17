/**
 * placeInColumn.test.ts — spec 019 T1.3: the single order decision (ADR-8).
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-1.md — T1.3
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-8, CON-5
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import type { SceneRow } from "workspace/workspaceModel";
import type { BoardColumn } from "workspace/boardGrouping";
import { placeInColumn } from "workspace/placeInColumn";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(title: string, order: number | null): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `${title}.md` }),
		title,
		act: null,
		actText: "",
		chapter: "",
		order,
		storyDay: null,
		when: "",
		status: "draft",
		pov: null,
		location: null,
		characters: [],
		plotline: null,
		plotlines: [],
		beat: "",
		beatName: "",
		beatPath: "",
		wordcount: null,
		subtitle: "",
	};
}

/** A value column holding the given scenes, already in board order. */
function column(scenes: SceneRow[]): BoardColumn {
	return {
		key: "status:draft",
		label: "Draft",
		role: "value",
		value: { kind: "text", text: "draft" },
		scenes,
	};
}

const p = (title: string): string => `${title}.md`;

// ---------------------------------------------------------------------------
// Gap available: one write, no renumber
// ---------------------------------------------------------------------------

describe("placeInColumn — gap available", () => {
	it("inserts before a card with a gap at the midpoint, without renumber", () => {
		const c = column([row("A", 10), row("B", 20), row("C", 30)]);
		expect(placeInColumn(c, p("X"), p("C"))).toEqual({ order: 25, renumber: [] });
	});

	it("inserts before the first card at its order - 10", () => {
		const c = column([row("A", 30), row("B", 40)]);
		expect(placeInColumn(c, p("X"), p("A"))).toEqual({ order: 20, renumber: [] });
	});

	it("appends at the end as last + 10", () => {
		const c = column([row("A", 10), row("B", 20)]);
		expect(placeInColumn(c, p("X"), null)).toEqual({ order: 30, renumber: [] });
	});

	it("places into an empty column at 10", () => {
		expect(placeInColumn(column([]), p("X"), null)).toEqual({ order: 10, renumber: [] });
	});

	it("treats a beforePath that is not in the column as the end", () => {
		const c = column([row("A", 10), row("B", 20)]);
		expect(placeInColumn(c, p("X"), p("Elsewhere"))).toEqual({ order: 30, renumber: [] });
	});

	it("renumbers an all-null column when a card is dropped after its first card", () => {
		const c = column([row("A", null), row("B", null)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({
			order: 20,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 30 },
			],
		});
	});
});

// ---------------------------------------------------------------------------
// No gap: renumber the post-drop sequence 10, 20, …
// ---------------------------------------------------------------------------

describe("placeInColumn — no gap renumbers", () => {
	it("renumbers the whole post-drop sequence, the moved card excluded from renumber", () => {
		const c = column([row("A", 10), row("B", 11), row("C", 12)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({
			order: 20,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 30 },
				{ path: p("C"), order: 40 },
			],
		});
	});

	it("gives null-order cards fresh orders like the rest on renumber", () => {
		const c = column([row("A", 10), row("B", 11), row("C", null)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({
			order: 20,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 30 },
				{ path: p("C"), order: 40 },
			],
		});
	});
});

// ---------------------------------------------------------------------------
// Moved card already in the column (same-column move)
// ---------------------------------------------------------------------------

describe("placeInColumn — same-column move", () => {
	it("returns the current order and no renumber when dropped before its own successor", () => {
		const c = column([row("A", 10), row("B", 20), row("C", 30)]);
		expect(placeInColumn(c, p("B"), p("C"))).toEqual({ order: 20, renumber: [] });
	});

	it("keeps the current order when it differs from the neighbours' midpoint", () => {
		const c = column([row("A", 10), row("B", 15), row("C", 30)]);
		expect(placeInColumn(c, p("B"), p("C"))).toEqual({ order: 15, renumber: [] });
	});

	it("does not renumber a card that stays in its slot between tight neighbours", () => {
		// Without B the neighbours A (10) and C (11) have no gap, yet B does not move.
		const c = column([row("A", 10), row("B", 11), row("C", 11)]);
		expect(placeInColumn(c, p("B"), p("C"))).toEqual({ order: 11, renumber: [] });
	});

	it("returns the current order and no renumber when the last card is dropped at the end", () => {
		const c = column([row("A", 10), row("B", 20), row("C", 30)]);
		expect(placeInColumn(c, p("C"), null)).toEqual({ order: 30, renumber: [] });
	});

	it("returns the current order and no renumber when dropped onto itself", () => {
		const c = column([row("A", 10), row("B", 20), row("C", 30)]);
		expect(placeInColumn(c, p("B"), p("B"))).toEqual({ order: 20, renumber: [] });
	});

	it("does not count the moved card as its own neighbour", () => {
		// Moving A to the end: neighbours are C (30) and the end → 40, not after A's own 10.
		const c = column([row("A", 10), row("B", 20), row("C", 30)]);
		expect(placeInColumn(c, p("A"), null)).toEqual({ order: 40, renumber: [] });
	});

	it("skips the moved card when finding the card before the drop slot", () => {
		// Moving A before C: neighbours are B (20) and C (21) → no gap, renumber.
		const c = column([row("A", 10), row("B", 20), row("C", 21)]);
		expect(placeInColumn(c, p("A"), p("C"))).toEqual({
			order: 20,
			renumber: [
				{ path: p("B"), order: 10 },
				{ path: p("C"), order: 30 },
			],
		});
	});

	it("renumbers without the moved card counted twice", () => {
		const c = column([row("A", 10), row("B", 11), row("C", 12)]);
		const place = placeInColumn(c, p("C"), p("B"));
		expect(place).toEqual({
			order: 20,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 30 },
			],
		});
	});
});

// ---------------------------------------------------------------------------
// Null and zero orders: renumber whenever insertOrder cannot place the card
// ---------------------------------------------------------------------------

/** Non-null orders in `orders` (board order) are strictly ascending, i.e. no ties. */
function strictlyAscending(orders: (number | null)[]): boolean {
	const nums = orders.filter((o): o is number => o !== null);
	return nums.every((o, i) => i === 0 || nums[i - 1]! < o);
}

/**
 * Applies a placement and returns the column's paths in board order (order asc,
 * null last, then title). When the column's orders had no ties, asserts that the
 * result has none either.
 */
function afterPlacement(c: BoardColumn, movedPath: string, beforePath: string | null, label = ""): string[] {
	const place = placeInColumn(c, movedPath, beforePath);
	const orders = new Map<string, number | null>();
	for (const s of c.scenes) orders.set(s.file.path, s.order);
	for (const r of place.renumber) orders.set(r.path, r.order);
	orders.set(movedPath, place.order);
	const sorted = [...orders.entries()]
		.sort(([pa, oa], [pb, ob]) => {
			if (oa !== ob) {
				if (oa === null) return 1;
				if (ob === null) return -1;
				return oa - ob;
			}
			return pa.localeCompare(pb);
		});
	if (strictlyAscending(c.scenes.map((s) => s.order))) {
		expect(strictlyAscending(sorted.map(([, o]) => o)), `${label} tied orders ${JSON.stringify(sorted)}`).toBe(true);
	}
	return sorted.map(([path]) => path);
}

describe("placeInColumn — null and zero orders", () => {
	it("renumbers when a null-order card precedes the end slot", () => {
		const c = column([row("A", 10), row("B", null)]);
		expect(afterPlacement(c, p("X"), null)).toEqual([p("A"), p("B"), p("X")]);
		expect(placeInColumn(c, p("X"), null)).toEqual({
			order: 30,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 20 },
			],
		});
	});

	it("renumbers when a null-order card precedes the slot among null-order cards", () => {
		const c = column([row("A", 10), row("B", null), row("C", null)]);
		expect(afterPlacement(c, p("X"), p("C"))).toEqual([p("A"), p("B"), p("X"), p("C")]);
	});

	it("places ahead of null-order cards without renumber when only numeric cards precede", () => {
		const c = column([row("A", 10), row("B", null)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({ order: 20, renumber: [] });
	});

	it("places first in an all-null column at 10 without renumber", () => {
		// 10 already sorts ahead of every null-order card: slot 0 needs no sibling write.
		const c = column([row("A", null), row("B", null)]);
		expect(placeInColumn(c, p("X"), p("A"))).toEqual({ order: 10, renumber: [] });
	});

	it("renumbers rather than tie a fractional neighbour (floor of the midpoint)", () => {
		// insertOrder(1, 2.5) = floor(1.75) = 1, a tie with A.
		const c = column([row("A", 1), row("B", 2.5)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({
			order: 20,
			renumber: [
				{ path: p("A"), order: 10 },
				{ path: p("B"), order: 30 },
			],
		});
	});

	it("renumbers rather than tie a first card at order 0", () => {
		const c = column([row("B", 0), row("C", 10)]);
		expect(afterPlacement(c, p("X"), p("B"))).toEqual([p("X"), p("B"), p("C")]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({
			order: 10,
			renumber: [
				{ path: p("B"), order: 20 },
				{ path: p("C"), order: 30 },
			],
		});
	});
});

// ---------------------------------------------------------------------------
// Property: the moved card lands at the slot, the others keep their sequence
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32) so a failure reproduces. */
function prng(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("placeInColumn — property", () => {
	it("puts the moved card at the slot and keeps the others' sequence", () => {
		const rand = prng(19);
		const pick = (n: number): number => Math.floor(rand() * n);
		for (let run = 0; run < 2000; run++) {
			const size = pick(6);
			const numbers = Array.from({ length: size }, () => (rand() < 0.3 ? null : pick(4) * pick(12) + (rand() < 0.3 ? 0.5 : 0)));
			const scenes = numbers
				.map((o, i) => row(`S${i}`, o))
				.sort((a, b) => {
					if (a.order !== b.order) {
						if (a.order === null) return 1;
						if (b.order === null) return -1;
						return a.order - b.order;
					}
					return a.title.localeCompare(b.title);
				});
			const c = column(scenes);
			const fromColumn = size > 0 && rand() < 0.5;
			const moved = fromColumn ? scenes[pick(size)]!.file.path : p("X");
			const others = scenes.map((s) => s.file.path).filter((path) => path !== moved);
			const choice = pick(others.length + 2);
			const beforePath = choice < others.length ? others[choice]! : choice === others.length ? null : moved;
			const slot =
				beforePath === null
					? others.length
					: beforePath === moved
						? fromColumn
							? scenes.findIndex((s) => s.file.path === moved)
							: others.length
						: others.indexOf(beforePath);
			const expected = [...others.slice(0, slot), moved, ...others.slice(slot)];
			const label = `run ${run}: ${JSON.stringify(numbers)} moved ${moved} before ${String(beforePath)}`;
			expect(afterPlacement(c, moved, beforePath, label), label).toEqual(expected);
		}
	});
});

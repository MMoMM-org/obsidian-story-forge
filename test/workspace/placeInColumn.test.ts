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

	it("follows insertOrder for null-order neighbours (null, null → 10)", () => {
		const c = column([row("A", null), row("B", null)]);
		expect(placeInColumn(c, p("X"), p("B"))).toEqual({ order: 10, renumber: [] });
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

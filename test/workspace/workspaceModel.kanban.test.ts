/**
 * workspaceModel.kanban.test.ts — RED tests for T1.1 (M6 Phase 1)
 *
 * Covers the status board — boardModel(…, "status", …), re-pointed from kanbanModel
 * by spec 019 T1.2 — and insertOrder (sparse-int gap math).
 * No DOM, no Obsidian runtime beyond a mock TFile.
 *
 * @ref docs/XDD/specs/007-interactive-views/plan/phase-1.md — T1.1
 * @ref docs/XDD/specs/007-interactive-views/solution.md — kanbanModel / insertOrder / ADR-17
 * @ref schema/scene.json — status enum: idea | outline | draft | revised | done | final
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import {
	insertOrder,
	RENUMBER,
	type SceneRow,
} from "workspace/workspaceModel";
import { boardModel, STATUS_VOCAB, type BoardColumn, type BoardContext } from "workspace/boardGrouping";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ basename: o.title, path: `${o.title}.md` }),
		title: o.title,
		act: o.act ?? null,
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
		chapter: "",
		actText: "",
		wordcount: o.wordcount ?? null,
		subtitle: "",
	};
}

function titles(scenes: SceneRow[]): string[] {
	return scenes.map((s) => s.title);
}

// ---------------------------------------------------------------------------
// boardModel(…, "status", …) — the status board (re-pointed from kanbanModel, spec 019 ADR-1)
// ---------------------------------------------------------------------------

const CTX: BoardContext = { statuses: STATUS_VOCAB, characters: [], locations: [] };
const statusBoard = (rows: SceneRow[]): BoardColumn[] => boardModel(rows, "status", CTX);

describe("boardModel — status grouping (kanban parity)", () => {
	it("returns one column per status in the supplied statuses order", () => {
		const rows = [
			row({ title: "S1", status: "draft", order: 1 }),
			row({ title: "S2", status: "idea", order: 1 }),
		];
		const groups = statusBoard(rows);
		const labels = groups.filter((g) => g.scenes.length > 0).map((g) => g.label);
		// idea column appears before draft column
		expect(labels.indexOf("idea")).toBeLessThan(labels.indexOf("draft"));
	});

	it("produces a column for every status in the list, even if empty", () => {
		const rows = [row({ title: "A", status: "draft", order: 1 })];
		const groups = statusBoard(rows);
		// all 6 vocab statuses should appear as columns
		const keys = groups.map((g) => g.key);
		for (const s of STATUS_VOCAB) {
			expect(keys).toContain(`status:${s}`);
		}
	});

	it("sorts scenes within a column by order ascending", () => {
		const rows = [
			row({ title: "Second", status: "draft", order: 20 }),
			row({ title: "First", status: "draft", order: 10 }),
		];
		const groups = statusBoard(rows);
		const draftGroup = groups.find((g) => g.key === "status:draft")!;
		expect(titles(draftGroup.scenes)).toEqual(["First", "Second"]);
	});

	it("tiebreaks scenes with equal order by title", () => {
		const rows = [
			row({ title: "Zulu", status: "draft", order: 5 }),
			row({ title: "Alpha", status: "draft", order: 5 }),
		];
		const groups = statusBoard(rows);
		const draftGroup = groups.find((g) => g.key === "status:draft")!;
		expect(titles(draftGroup.scenes)).toEqual(["Alpha", "Zulu"]);
	});

	it("collects scenes with null order in a column (order treated as +∞ → sort last by title)", () => {
		const rows = [
			row({ title: "Unordered", status: "draft", order: null }),
			row({ title: "Ordered", status: "draft", order: 5 }),
		];
		const groups = statusBoard(rows);
		const draftGroup = groups.find((g) => g.key === "status:draft")!;
		// Ordered comes first (5 < ∞), Unordered last
		expect(titles(draftGroup.scenes)[0]).toBe("Ordered");
		expect(titles(draftGroup.scenes)[1]).toBe("Unordered");
	});

	it("never drops a scene with a status absent from the vocab", () => {
		const rows = [
			row({ title: "Known", status: "draft", order: 1 }),
			row({ title: "Unknown", status: "published", order: 2 }),
		];
		const groups = statusBoard(rows);
		const allScenes = groups.flatMap((g) => g.scenes);
		expect(titles(allScenes)).toContain("Unknown");
	});

	it("puts out-of-vocab scenes in their own column after the list, before the trailing 'none' (spec 020)", () => {
		const rows = [
			row({ title: "Orphan", status: "published", order: 1 }),
		];
		const groups = statusBoard(rows);
		const own = groups.find((g) => g.key === "status:published");
		expect(own).toBeDefined();
		expect(titles(own!.scenes)).toEqual(["Orphan"]);
		expect(own!.role).toBe("unknown");
		expect(groups.findIndex((g) => g.key === "status:published")).toBe(STATUS_VOCAB.length);
		const neutral = groups.find((g) => g.key === "none");
		expect(neutral!.scenes).toEqual([]);
		expect(neutral!.label).toBe("No status");
		// neutral column must be last
		expect(groups[groups.length - 1]!.key).toBe("none");
	});

	it("puts scenes with empty status in the neutral column", () => {
		const rows = [row({ title: "NoStatus", status: "", order: 1 })];
		const groups = statusBoard(rows);
		const neutral = groups.find((g) => g.key === "none");
		expect(neutral).toBeDefined();
		expect(titles(neutral!.scenes)).toContain("NoStatus");
	});

	it("keeps the neutral column, empty, when all scenes have a valid status (spec 019: always present)", () => {
		const rows = [
			row({ title: "A", status: "idea", order: 1 }),
			row({ title: "B", status: "draft", order: 1 }),
		];
		const groups = statusBoard(rows);
		expect(groups.find((g) => g.key === "none")?.scenes).toEqual([]);
	});

	it("returns empty columns + an empty neutral column for an empty rows array", () => {
		const groups = statusBoard([]);
		// All vocab columns present, then the neutral column
		expect(groups.length).toBe(STATUS_VOCAB.length + 1);
		expect(groups.every((g) => g.scenes.length === 0)).toBe(true);
		expect(groups[groups.length - 1]!.key).toBe("none");
	});

	it("list columns have role 'value', a value not in the list 'unknown', the neutral column 'none'", () => {
		const rows = [row({ title: "X", status: "weird", order: 1 })];
		const groups = statusBoard(rows);
		const statusCols = groups.filter((g) => STATUS_VOCAB.some((s) => g.key === `status:${s}`));
		expect(statusCols).toHaveLength(STATUS_VOCAB.length);
		expect(statusCols.every((g) => g.role === "value")).toBe(true);
		expect(groups.find((g) => g.key === "status:weird")?.role).toBe("unknown");
		const neutral = groups.find((g) => g.key === "none")!;
		expect(neutral.role).toBe("none");
	});
});

// ---------------------------------------------------------------------------
// insertOrder
// ---------------------------------------------------------------------------

describe("insertOrder", () => {
	it("returns the midpoint when both neighbours present with gap ≥ 2", () => {
		// floor((10 + 20) / 2) = 15
		expect(insertOrder(10, 20)).toBe(15);
	});

	it("returns before+10 for an open end (after is null)", () => {
		expect(insertOrder(30, null)).toBe(40);
	});

	it("returns after-10 for an open start (before is null)", () => {
		expect(insertOrder(null, 20)).toBe(10);
	});

	it("returns 10 when both are null (empty column)", () => {
		expect(insertOrder(null, null)).toBe(10);
	});

	it("returns RENUMBER sentinel when gap is exactly 1 (no integer between)", () => {
		const result = insertOrder(5, 6);
		expect(result).toBe(RENUMBER);
	});

	it("RENUMBER is exported and is null", () => {
		expect(RENUMBER).toBeNull();
	});

	it("returns an integer (floored) for non-integer-friendly neighbours", () => {
		// floor((10 + 13) / 2) = 11
		const result = insertOrder(10, 13);
		expect(result).toBe(11);
		// Should be an integer (or RENUMBER)
		if (result !== null) {
			expect(Number.isInteger(result)).toBe(true);
		}
	});

	it("returns RENUMBER when gap is exactly 1 (adjacent integers)", () => {
		expect(insertOrder(99, 100)).toBe(RENUMBER);
		expect(insertOrder(0, 1)).toBe(RENUMBER);
	});

	it("handles large numbers correctly", () => {
		// floor((1000 + 2000) / 2) = 1500
		expect(insertOrder(1000, 2000)).toBe(1500);
	});

	// Fix 2: insertOrder open-start clamp to 0
	it("clamps open-start result to 0 when after ≤ 10 (e.g. after=5 → max(0, 5-10)=0)", () => {
		expect(insertOrder(null, 5)).toBe(0);
	});

	// Fix 6: edge cases — gap=0 and inverted → RENUMBER sentinel
	it("returns RENUMBER when gap is 0 (before === after)", () => {
		expect(insertOrder(5, 5)).toBe(RENUMBER);
	});

	it("returns RENUMBER when inverted (before > after)", () => {
		expect(insertOrder(20, 10)).toBe(RENUMBER);
	});
});

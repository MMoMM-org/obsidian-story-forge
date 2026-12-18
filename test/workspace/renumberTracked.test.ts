/**
 * renumberTracked — the Board's one sibling-write call (spec 019 ADR-8, CON-5): the drag strategy
 * and the Anvil's "New chapter" write both renumber through it.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-8, CON-5, Error Handling
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import { renumberTracked, type RenumberWrite } from "workspace/renderKanban";
import type { JournalGroup } from "undo/journalTypes";

const WRITES: RenumberWrite[] = [{ file: createMockTFile({ path: "S.md" }), order: 20 }];

function fakeGroup(): JournalGroup & { tracked: Promise<unknown>[] } {
	const tracked: Promise<unknown>[] = [];
	return {
		id: "g",
		tracked,
		join: vi.fn(),
		track: <T>(p: Promise<T>): Promise<T> => { tracked.push(p); return p; },
		close: vi.fn(),
		settled: Promise.resolve(),
	} as unknown as JournalGroup & { tracked: Promise<unknown>[] };
}

afterEach(() => { vi.restoreAllMocks(); });

describe("renumberTracked", () => {
	it("passes the writes and the group to renumber, and the group tracks the result", async () => {
		const renumber = vi.fn((_w: RenumberWrite[], _g: JournalGroup | null): Promise<void> => Promise.resolve());
		const group = fakeGroup();
		const done = renumberTracked(renumber, WRITES, group);
		expect(renumber).toHaveBeenCalledWith(WRITES, group);
		expect(group.tracked).toEqual([done]);
		await expect(done).resolves.toBeUndefined();
	});

	it("without a group it still renumbers", async () => {
		const renumber = vi.fn((): Promise<void> => Promise.resolve());
		await renumberTracked(renumber, WRITES, null);
		expect(renumber).toHaveBeenCalledWith(WRITES, null);
	});

	it("a failure is logged with the Kanban warning and the result resolves", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const err = new Error("disk full");
		const group = fakeGroup();
		const done = renumberTracked((): Promise<void> => Promise.reject(err), WRITES, group);
		await expect(done).resolves.toBeUndefined();
		expect(warn).toHaveBeenCalledWith("[StoryForge] Kanban: renumbering the column failed.", err);
		await expect(group.tracked[0]).resolves.toBeUndefined();
	});
});

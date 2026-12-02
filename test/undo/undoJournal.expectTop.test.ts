/**
 * UndoJournal — undo bound to one step (spec 011 T6.3, ADR-65): `undo({ expectTop })` undoes that
 * step only while it is on top; `peek()` names the top step's id; `onUndoStack` says whether a step
 * is anywhere on the undo stack.
 */
import { afterEach, describe, expect, it } from "vitest";
import { MARA, SCENE_4, setup, teardownAndCheckUntouched } from "./journalHarness";

afterEach(teardownAndCheckUntouched);

const E5C = "Undo the later change first\nA newer change is on top of the undo history. Undo it, then undo this change.";

describe("UndoJournal — peek names the step", () => {
	it("peek() carries the id of the step on top of each stack", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		expect(h.journal.peek().undo?.id).toBe(id);
		await h.journal.undo();
		expect(h.journal.peek().redo?.id).toBe(id);
	});
});

describe("UndoJournal — onUndoStack", () => {
	it("is true for a step under a newer one, and false once the step is undone", async () => {
		const h = setup({ [MARA]: { status: "alive" }, [SCENE_4]: { mood: "calm" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		await h.write(SCENE_4, "mood", "tense");
		expect(h.journal.onUndoStack(id)).toBe(true);
		await h.journal.undo();
		await h.journal.undo();
		expect(h.journal.onUndoStack(id)).toBe(false);
		expect(h.journal.peek().redo?.id).toBe(id);
	});

	it("is false for an id the journal never held", () => {
		const h = setup({});
		expect(h.journal.onUndoStack("u-9-9")).toBe(false);
	});
});

describe("UndoJournal — undo({ expectTop })", () => {
	it("undoes exactly the named step when it is on top", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		const o = await h.journal.undo({ expectTop: id });
		expect(o).toMatchObject({ kind: "applied", step: { id } });
		expect(h.fm(MARA).status).toBe("alive");
	});

	it("with a newer step on top it refuses, changes nothing and says to undo the later change first", async () => {
		const h = setup({ [MARA]: { status: "alive" }, [SCENE_4]: { mood: "calm" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		await h.write(SCENE_4, "mood", "tense");
		const saves = h.store.saves.length;
		const before = h.journal.peek();
		const o = await h.journal.undo({ expectTop: id });
		expect(o).toMatchObject({ kind: "blocked", direction: "undo", step: { id } });
		expect(h.fm(MARA).status).toBe("dead");
		expect(h.fm(SCENE_4).mood).toBe("tense");
		expect(h.journal.peek()).toEqual(before);
		expect(h.store.saves).toHaveLength(saves);
		expect(h.notices).toEqual([E5C]);
	});

	it("a step no longer on the undo stack is nothing to undo", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		await h.journal.undo();
		const o = await h.journal.undo({ expectTop: id });
		expect(o).toEqual({ kind: "empty", direction: "undo" });
		expect(h.journal.peek().redo?.id).toBe(id);
	});

	it("without expectTop undo takes the top step, as before", async () => {
		const h = setup({ [MARA]: { status: "alive" }, [SCENE_4]: { mood: "calm" } });
		await h.write(MARA, "status", "dead");
		await h.write(SCENE_4, "mood", "tense");
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.fm(SCENE_4).mood).toBe("calm");
		expect(h.fm(MARA).status).toBe("dead");
	});
});

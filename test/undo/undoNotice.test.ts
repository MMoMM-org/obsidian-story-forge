/**
 * undoNotice — the notice with an Undo button bound to one step (spec 011 T6.3, ADR-65, mockups
 * E5/E5c, D5) and the drawing of multi-line undo notices (E6).
 *
 * The journal is the real one (journalHarness); only its notice sink collects strings.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Notice } from "obsidian";
import type { RestoreFn } from "inspector/frontmatterWriter";
import type { FieldEntry, UndoOutcome } from "undo/journalTypes";
import { showStepNotice, showUndoNotice, type StepUndoJournal } from "undo/undoNotice";
import { fakeStore, MARA, present, SCENE_4, SCENE_5, setup, stepOf, teardownAndCheckUntouched } from "./journalHarness";

afterEach(() => {
	teardownAndCheckUntouched();
	Notice._reset();
});

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const button = (n: Notice): HTMLButtonElement => n.messageEl.querySelector("button")!;
const texts = (n: Notice, sel: string): string[] => Array.from(n.messageEl.querySelectorAll(sel), (el) => el.textContent ?? "");

const change = (path: string, key: string, before: unknown, after: unknown): FieldEntry =>
	({ kind: "field", path, changes: [{ key, before: present(before), after: present(after) }] });

/** Fail the restore of one path; the others run for real. */
const failing = (path: string) => (real: RestoreFn): RestoreFn =>
	(file, ops) => (file.path === path ? Promise.reject(new Error("disk full")) : real(file, ops));

/** A fake journal holding step `u-1-0` while `state.held`; the test can see and call its listeners. */
function fakeJournal(undo: StepUndoJournal["undo"]) {
	const listeners = new Set<() => void>();
	const state = { held: true };
	const journal: StepUndoJournal = {
		undo,
		onUndoStack: (id) => state.held && id === "u-1-0",
		subscribe: (l) => { listeners.add(l); return () => void listeners.delete(l); },
	};
	return { journal, listeners, state, change: () => { for (const l of [...listeners]) l(); } };
}

describe("showStepNotice", () => {
	it("draws the heading, the lines and an Undo button, and stays until closed (D5)", () => {
		const h = setup({});
		const n = showStepNotice(h.journal, "u-1-0", { head: "Character tag changed to #cast", lines: ["28 notes renamed"] });
		expect(n.timeout).toBe(0);
		expect(texts(n, ".sf-undo-notice-head")).toEqual(["Character tag changed to #cast"]);
		expect(texts(n, ".sf-undo-notice-line")).toEqual(["28 notes renamed"]);
		expect(button(n).textContent).toBe("Undo");
		expect(button(n).type).toBe("button");
	});

	it("its Undo undoes exactly its step and closes the notice", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		const n = showStepNotice(h.journal, id, { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		const undo = vi.spyOn(h.journal, "undo");
		button(n).click();
		await flush();
		expect(undo).toHaveBeenCalledWith({ expectTop: id });
		expect(h.fm(MARA).status).toBe("alive");
		expect(hide).toHaveBeenCalledTimes(1);
	});

	it("with a newer step on top it changes nothing, says so, and the notice stays", async () => {
		const h = setup({ [MARA]: { status: "alive" }, [SCENE_4]: { mood: "calm" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		await h.write(SCENE_4, "mood", "tense");
		const n = showStepNotice(h.journal, id, { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		button(n).click();
		await flush();
		expect(h.fm(MARA).status).toBe("dead");
		expect(h.fm(SCENE_4).mood).toBe("tense");
		expect(h.notices.at(-1)).toMatch(/^Undo the later change first\n/);
		expect(hide).not.toHaveBeenCalled();
		expect(button(n).disabled).toBe(false);
	});

	it("a click does not reach the notice, so Obsidian's click-to-close leaves it open", () => {
		const h = setup({});
		const n = showStepNotice(h.journal, "u-1-0", { head: "Done" });
		const reached = vi.fn();
		n.messageEl.addEventListener("click", reached);
		button(n).click();
		expect(reached).not.toHaveBeenCalled();
	});

	it("ignores a second click while the first undo runs", async () => {
		let release: (o: UndoOutcome) => void = () => undefined;
		const { journal } = fakeJournal(vi.fn(() => new Promise<UndoOutcome>((r) => { release = r; })));
		const n = showStepNotice(journal, "u-1-0", { head: "Done" });
		button(n).click();
		button(n).click();
		expect(journal.undo).toHaveBeenCalledTimes(1);
		release({ kind: "empty", direction: "undo" });
		await flush();
	});

	it("a rejected undo is logged, shows the unexpected-error notice, and the button works again", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { journal } = fakeJournal(vi.fn(() => Promise.reject(new Error("boom"))));
		const n = showStepNotice(journal, "u-1-0", { head: "Done" });
		button(n).click();
		await flush();
		expect(warn).toHaveBeenCalled();
		expect(Notice._instances.at(-1)?.message).toBe("Couldn't undo: an unexpected error occurred. See the developer console for details.");
		expect(button(n).disabled).toBe(false);
	});

	it("after a partial failure its step stays on the stack, so the notice stays and the button works again", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const step = stepOf("multi", [change(SCENE_4, "order", 10, 20), change(SCENE_5, "order", 11, 30)]);
		const h = setup({ [SCENE_4]: { order: 20 }, [SCENE_5]: { order: 30 } }, { store: fakeStore({ undo: [step], redo: [] }), wrapRestore: failing(SCENE_4) });
		await h.journal.load();
		const n = showStepNotice(h.journal, "multi", { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		const undo = vi.spyOn(h.journal, "undo");
		button(n).click();
		await flush();
		await expect(undo.mock.results[0]!.value).resolves.toMatchObject({ kind: "applied", failedPaths: [SCENE_4] });
		expect(h.journal.onUndoStack("multi")).toBe(true);
		expect(hide).not.toHaveBeenCalled();
		expect(button(n).disabled).toBe(false);
	});

	it("closes once its step has left the stack, whatever the outcome says", async () => {
		const f = fakeJournal(vi.fn(async () => {
			f.state.held = false;
			return { kind: "applied", direction: "undo", step: stepOf("u-1-0", []), conflicts: [], failedPaths: [SCENE_4], vanishedPaths: [], changeCounts: {} } as UndoOutcome;
		}));
		const n = showStepNotice(f.journal, "u-1-0", { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		button(n).click();
		await flush();
		expect(hide).toHaveBeenCalledTimes(1);
		expect(f.listeners.size).toBe(0);
	});

	it("closes when its step is undone another way (Mod+Z, the palette)", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		const n = showStepNotice(h.journal, id, { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		await h.journal.undo();
		expect(h.fm(MARA).status).toBe("alive");
		expect(hide).toHaveBeenCalledTimes(1);
	});

	it("stays when a newer step lands on top, since its own step is still on the stack (ADR-65)", async () => {
		const h = setup({ [MARA]: { status: "alive" }, [SCENE_4]: { mood: "calm" } });
		await h.write(MARA, "status", "dead");
		const id = h.lastSave().undo[0]!.id;
		const n = showStepNotice(h.journal, id, { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		await h.write(SCENE_4, "mood", "tense");
		expect(h.journal.peek().undo?.id).not.toBe(id);
		expect(hide).not.toHaveBeenCalled();
	});

	it("stays while a journal change keeps its step, then stops listening once closed", () => {
		const f = fakeJournal(vi.fn());
		const n = showStepNotice(f.journal, "u-1-0", { head: "Done" });
		const hide = vi.spyOn(n, "hide");
		const held = vi.spyOn(f.journal, "onUndoStack");
		f.change();
		expect(hide).not.toHaveBeenCalled();
		f.state.held = false;
		f.change();
		expect(hide).toHaveBeenCalledTimes(1);
		expect(f.listeners.size).toBe(0);
		held.mockClear();
		f.change();
		expect(held).not.toHaveBeenCalled();
	});
});

describe("showUndoNotice", () => {
	it("shows a one-line notice as plain text, as spec 009 did", () => {
		showUndoNotice("Undo: status in Mara");
		expect(Notice._instances.at(-1)?._message).toBe("Undo: status in Mara");
	});

	it("draws a multi-line notice as a heading and one line per span", () => {
		showUndoNotice("Undid: change the character tag to #cast\n28 notes restored\n1 note left as it is because it changed since the rename: Ann");
		const n = Notice._instances.at(-1)!;
		expect(texts(n, ".sf-undo-notice-head")).toEqual(["Undid: change the character tag to #cast"]);
		expect(texts(n, ".sf-undo-notice-line")).toEqual(["28 notes restored", "1 note left as it is because it changed since the rename: Ann"]);
	});
});

/**
 * UndoJournal — undo and redo refuse while an explicit step is open (spec 011 T8.2, Phase 6 note).
 *
 * A tag change holds its step open while it writes the vault. An undo or redo pressed then would act
 * on the step below (the open one is not on the stack yet), so it refuses with `busy`, writes
 * nothing and says why. Once the step is committed or discarded, undo works as before.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { SettingEntry } from "undo/journalTypes";
import { outcomeNotice } from "undo/stepLabel";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { MARA, setup, teardownAndCheckUntouched } from "./journalHarness";

afterEach(() => {
	teardownAndCheckUntouched();
});

const setting: SettingEntry = { kind: "setting", key: "entityTags", before: { ...DEFAULT_ENTITY_TAGS }, after: { ...DEFAULT_ENTITY_TAGS, character: "cast" } };

describe("UndoJournal — busy while an explicit step is open", () => {
	it("undo refuses with busy and writes nothing while the step is open", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		h.journal.beginStep({ policy: "skip-changed" });

		const outcome = await h.journal.undo();

		expect(outcome).toEqual({ kind: "busy", direction: "undo" });
		expect(h.fm(MARA).status).toBe("dead");
		expect(h.journal.peek().undo).not.toBeNull();
		expect(h.notices).toEqual([outcomeNotice(outcome)]);
	});

	it("redo refuses with busy while the step is open", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		await h.journal.undo();
		h.journal.beginStep({ policy: "skip-changed" });

		expect(await h.journal.redo()).toEqual({ kind: "busy", direction: "redo" });
		expect(h.fm(MARA).status).toBe("alive");
	});

	it("the step-bound undo refuses with busy too", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const top = h.journal.peek().undo!.id;
		h.journal.beginStep({ policy: "skip-changed" });

		expect(await h.journal.undo({ expectTop: top })).toEqual({ kind: "busy", direction: "undo" });
	});

	it("after commit, undo acts on the committed step", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const id = h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry({ kind: "field", path: MARA, changes: [{ key: "status", before: { present: true, value: "dead" }, after: { present: true, value: "dead" } }] });
		h.journal.commitStep();

		const outcome = await h.journal.undo();

		expect(outcome.kind).toBe("applied");
		expect(outcome.kind === "applied" && outcome.step.id).toBe(id);
	});

	it("after discard, undo acts on the step below", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		h.journal.discardStep();

		expect((await h.journal.undo()).kind).toBe("applied");
		expect(h.fm(MARA).status).toBe("alive");
	});

	it("busy names the running step's label, so the notice can say which change runs", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const label = { kind: "rescope", from: { included: [], excluded: [] }, to: { included: ["Novels"], excluded: [] } } as const;
		h.journal.beginStep({ policy: "skip-changed", label });

		expect(await h.journal.undo()).toEqual({ kind: "busy", direction: "undo", label });
		h.journal.discardStep();
	});

	it("says a tag change is still running", () => {
		expect(outcomeNotice({ kind: "busy", direction: "undo" })).toBe("A tag change is still running. Undo once it has finished.");
		expect(outcomeNotice({ kind: "busy", direction: "redo" })).toBe("A tag change is still running. Redo once it has finished.");
	});
});

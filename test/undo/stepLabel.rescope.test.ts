/**
 * stepLabel — the folder change step's label and its undo notice (spec 015 T3.3, mockup N5 as
 * revised 2026-12-09: the spec 011 E6 builder, only the label and two phrases are new).
 */
import { describe, expect, it } from "vitest";
import type { Entry, SkippedEntry, Step, UndoOutcome } from "undo/journalTypes";
import { FOLDER_SCOPE_SETTING_NAME } from "undo/journalEntries";
import { controlTitle, outcomeNotice, stepLabel } from "undo/stepLabel";

const BEFORE = { included: [], excluded: ["00 Meta"] };
const AFTER = { included: ["Novels"], excluded: ["00 Meta"] };
const RESCOPE = { kind: "rescope", from: BEFORE, to: AFTER } as const;
const SETTING: Entry = { kind: "setting", key: "folderScope", before: BEFORE, after: AFTER };
const COLLECTION: Entry = {
	kind: "managed", path: "Story Forge/Characters by role.base", store: "views", id: "characters-by-role",
	text: { before: "a", after: "b" }, record: { before: null, after: null },
};

const rescopeStep = (entries: readonly Entry[]): Step => ({ id: "u-1-0", at: 1, persist: true, policy: "skip-changed", label: RESCOPE, entries });
const applied = (entries: readonly Entry[], over: Partial<Extract<UndoOutcome, { kind: "applied" }>> = {}): UndoOutcome => ({
	kind: "applied", direction: "undo", step: rescopeStep(entries), conflicts: [], failedPaths: [], vanishedPaths: [], changeCounts: {}, ...over,
});
const lines = (o: UndoOutcome): string[] => outcomeNotice(o).split("\n");
const SKIPPED_SETTING: SkippedEntry = { kind: "setting", name: FOLDER_SCOPE_SETTING_NAME, reason: "changed" };

describe("stepLabel — rescope", () => {
	it("reads change the story folders", () => {
		expect(stepLabel(rescopeStep([SETTING, COLLECTION]))).toBe("change the story folders");
	});

	it("is what the undo control's tooltip names", () => {
		expect(controlTitle("undo", stepLabel(rescopeStep([SETTING])))).toBe("Undo: change the story folders");
	});
});

describe("outcomeNotice — undo of a folder change (N5)", () => {
	it("names the step, then the setting and the collection restored", () => {
		expect(lines(applied([SETTING, COLLECTION]))).toEqual(["Undid: change the story folders", "the setting and 1 collection restored"]);
	});

	it("a redo says Redid and reapplied", () => {
		expect(lines(applied([SETTING, COLLECTION], { direction: "redo" }))).toEqual(["Redid: change the story folders", "the setting and 1 collection reapplied"]);
	});

	it("says the story folders stay when they were changed again since", () => {
		expect(lines(applied([COLLECTION], { skipped: [SKIPPED_SETTING] }))).toEqual([
			"Undid: change the story folders",
			"1 collection restored",
			"The story folders were changed again since, so they stay as they are.",
		]);
	});

	it("names a collection changed since the folder change", () => {
		const skipped: SkippedEntry = { kind: "managed", name: "Story Forge/characters-by-role", reason: "changed", store: "views" };
		expect(lines(applied([SETTING], { skipped: [skipped] }))[2])
			.toBe("1 collection left as it is because it changed since the folder change: characters-by-role");
	});

	it("an undo that skipped everything names what was left, with the folder change wording", () => {
		const o: UndoOutcome = { kind: "skipped", direction: "undo", skipped: [SKIPPED_SETTING], vanishedPaths: [], changeCounts: {}, label: RESCOPE };
		expect(lines(o)).toEqual(["Nothing to undo", "The story folders were changed again since, so they stay as they are."]);
	});

	it("a redo names collections changed since the undo", () => {
		const skipped: SkippedEntry = { kind: "managed", name: "x/characters-by-role", reason: "changed", store: "views" };
		expect(lines(applied([SETTING], { direction: "redo", skipped: [skipped] }))[2])
			.toBe("1 collection left as it is because it changed since the undo: characters-by-role");
	});
});

describe("outcomeNotice — refusals while or after a folder change (decision 2026-12-09)", () => {
	it("the step-bound Undo says to undo the later change first, then the folder change", () => {
		const o: UndoOutcome = { kind: "blocked", direction: "undo", step: rescopeStep([SETTING, COLLECTION]) };
		expect(lines(o)).toEqual([
			"Undo the later change first",
			"A newer change is on top of the undo history. Undo it, then undo the folder change.",
		]);
	});

	it("says a folder change is still running while its step is open", () => {
		expect(outcomeNotice({ kind: "busy", direction: "undo", label: RESCOPE })).toBe("A folder change is still running. Undo once it has finished.");
		expect(outcomeNotice({ kind: "busy", direction: "redo", label: RESCOPE })).toBe("A folder change is still running. Redo once it has finished.");
	});

	it("keeps the tag change wording for a running tag change", () => {
		const label = { kind: "retag", entityKind: "character", from: "canon/character", to: "cast" } as const;
		expect(outcomeNotice({ kind: "busy", direction: "undo", label })).toBe("A tag change is still running. Undo once it has finished.");
	});
});

/**
 * stepLabel — the tag change step's label and its undo notice (spec 011 T6.3, mockups E5c/E6,
 * signed off 2026-11-22; PRD F6-AC1/AC2, ADR-65).
 *
 * The notice is a heading and lines, joined by "\n"; the wiring draws one line per span.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
import type { Entry, SkippedEntry, Step, UndoOutcome } from "../../src/undo/journalTypes";
import { controlTitle, outcomeNotice, stepLabel } from "../../src/undo/stepLabel";

const present = (value: unknown) => ({ present: true as const, value });
const RETAG = { kind: "retag", entityKind: "character", from: "canon/character", to: "cast" } as const;

const noteEntries = (n: number): Entry[] => Array.from({ length: n }, (_, i): Entry[] => {
	const path = `20 Characters/N${i}.md`;
	return [
		{ kind: "tokens", path, beforeHash: "0".repeat(64), afterHash: "1".repeat(64), edits: [] },
		{ kind: "field", path, changes: [{ key: "tags", before: present(["canon/character"]), after: present(["cast"]) }] },
	];
}).flat();
const managed = (store: "artifacts" | "views", n: number): Entry[] => Array.from({ length: n }, (_, i) => ({
	kind: "managed", path: `00 Meta/${store}-${i}.md`, store, id: `${store}-${i}`,
	text: { before: "a", after: "b" }, record: { before: null, after: null },
}));
const SETTING: Entry = { kind: "setting", key: "entityTags", before: { ...DEFAULT_ENTITY_TAGS }, after: { ...DEFAULT_ENTITY_TAGS, character: "cast" } };

const retagStep = (entries: readonly Entry[]): Step => ({ id: "u-1-0", at: 1, persist: true, policy: "skip-changed", label: RETAG, entries });
const FULL = (): Entry[] => [...noteEntries(28), SETTING, ...managed("artifacts", 3), ...managed("views", 1)];

const appliedRetag = (entries: readonly Entry[], over: Partial<Extract<UndoOutcome, { kind: "applied" }>> = {}): UndoOutcome => ({
	kind: "applied", direction: "undo", step: retagStep(entries), conflicts: [], failedPaths: [], vanishedPaths: [], changeCounts: {}, ...over,
});
const skippedNote = (name: string): SkippedEntry => ({ kind: "tokens", name: `20 Characters/${name}.md`, reason: "changed" });
const lines = (o: UndoOutcome): string[] => outcomeNotice(o).split("\n");

describe("stepLabel — retag", () => {
	it("reads change the <kind> tag to #<tag> (E6)", () => {
		expect(stepLabel(retagStep(FULL()))).toBe("change the character tag to #cast");
	});

	it("is what the undo control's tooltip names", () => {
		expect(controlTitle("undo", stepLabel(retagStep(FULL())))).toBe("Undo: change the character tag to #cast");
	});
});

describe("outcomeNotice — undo of a tag change (E6)", () => {
	it("E6a: names the step, then counts notes, the setting, story files and collections", () => {
		expect(outcomeNotice(appliedRetag(FULL()))).toBe(
			"Undid: change the character tag to #cast\n28 notes, the setting, 3 story files and 1 collection restored",
		);
	});

	it("uses the singular for one and leaves out what the step did not restore", () => {
		const o = appliedRetag([...noteEntries(1), ...managed("artifacts", 1)]);
		expect(lines(o)).toEqual(["Undid: change the character tag to #cast", "1 note and 1 story file restored"]);
	});

	it("counts several collections and no story file", () => {
		expect(lines(appliedRetag(managed("views", 2)))[1]).toBe("2 collections restored");
	});

	it("E6b: names the notes left as they are", () => {
		const o = appliedRetag(noteEntries(25), { skipped: ["Ann", "Bob", "Chapter 7"].map(skippedNote) });
		expect(lines(o)).toEqual([
			"Undid: change the character tag to #cast",
			"25 notes restored",
			"3 notes left as they are because they changed since the rename: Ann, Bob, Chapter 7",
		]);
	});

	it("names one note left as it is in the singular", () => {
		expect(lines(appliedRetag(noteEntries(2), { skipped: [skippedNote("Ann")] }))[2])
			.toBe("1 note left as it is because it changed since the rename: Ann");
	});

	it("names the first five skipped notes, then and N more", () => {
		const o = appliedRetag(noteEntries(2), { skipped: ["A", "B", "C", "D", "E", "F", "G"].map(skippedNote) });
		expect(lines(o)[2]).toBe("7 notes left as they are because they changed since the rename: A, B, C, D, E and 2 more");
	});

	it("names exactly five skipped notes without and more", () => {
		const o = appliedRetag(noteEntries(2), { skipped: ["A", "B", "C", "D", "E"].map(skippedNote) });
		expect(lines(o)[2]).toBe("5 notes left as they are because they changed since the rename: A, B, C, D, E");
	});

	it("names a note once when both its entries were skipped", () => {
		const o = appliedRetag(noteEntries(2), { skipped: [skippedNote("Ann"), { kind: "field", name: "20 Characters/Ann.md", reason: "changed" }] });
		expect(lines(o)[2]).toBe("1 note left as it is because it changed since the rename: Ann");
	});

	it("says the setting stays when the tag was changed again since", () => {
		const kept: SkippedEntry = { kind: "setting", name: "entity tags setting", reason: "changed", kept: { entityKind: "character", tag: "people" } };
		expect(lines(appliedRetag(noteEntries(28), { skipped: [kept] }))).toEqual([
			"Undid: change the character tag to #cast",
			"28 notes restored",
			"The character tag was changed again since, so it stays #people.",
		]);
	});

	it("names story files and collections left as they are", () => {
		const o = appliedRetag(noteEntries(1), {
			skipped: [
				{ kind: "managed", name: "00 Meta/Templates/Character.md", reason: "changed", store: "artifacts" },
				{ kind: "managed", name: "Codex.base", reason: "changed", store: "views" },
			],
		});
		expect(lines(o).slice(2)).toEqual([
			"1 story file left as it is because it changed since the rename: Character",
			"1 collection left as it is because it changed since the rename: Codex.base",
		]);
	});

	it("an undo that skipped everything says nothing was undone and names what was left", () => {
		const o: UndoOutcome = { kind: "skipped", direction: "undo", skipped: [skippedNote("Ann")], vanishedPaths: [], changeCounts: {}, label: RETAG };
		expect(lines(o)).toEqual(["Nothing to undo", "1 note left as it is because it changed since the rename: Ann"]);
	});

	it("a redo says Redid and reapplied, and names notes changed since the undo", () => {
		const o = appliedRetag(noteEntries(2), { direction: "redo", skipped: [skippedNote("Ann")] });
		expect(lines(o)).toEqual([
			"Redid: change the character tag to #cast",
			"2 notes reapplied",
			"1 note left as it is because it changed since the undo: Ann",
		]);
	});

	it("a failed undo of the step names what was left too", () => {
		const o: UndoOutcome = { kind: "failed", direction: "undo", step: retagStep(noteEntries(1)), vanishedPaths: [], changeCounts: {}, skipped: [skippedNote("Ann")] };
		expect(lines(o)).toHaveLength(2);
		expect(lines(o).at(-1)).toBe("1 note left as it is because it changed since the rename: Ann");
	});
});

describe("outcomeNotice — the step-bound Undo refused (E5c)", () => {
	it("tells the user to undo the later change first", () => {
		const o: UndoOutcome = { kind: "blocked", direction: "undo", step: retagStep(FULL()) };
		expect(lines(o)).toEqual([
			"Undo the later change first",
			"A newer change is on top of the undo history. Undo it, then undo the tag change.",
		]);
	});
});

/**
 * T7.2 — bodyTagEditor: the inline tag edit inside `vault.process` (spec 011, ADR-61,
 * PRD F3-AC2/AC7, SDD AC F3 items 2-3).
 *
 * Only cached offsets change; every token is verified before anything is edited and any offset
 * that no longer holds its token gives `{ mismatch: true }`. Edits come back in the journal's
 * convention (offsets in the AFTER text), so `tokenEdits` undoes and redoes them byte for byte.
 */
import { describe, expect, it } from "vitest";
import { editBody, type BodyEdit } from "../../src/tags/bodyTagEditor";
import type { InlineTagOccurrence } from "../../src/tags/findTagOccurrences";
import { offsetsInBefore, redoTokenEdits, undoTokenEdits } from "../../src/undo/tokenEdits";
import type { TokenEdit } from "../../src/undo/journalTypes";
import { buildNote, CORPUS_FROM, CORPUS_TO, TAG_CORPUS } from "./fixtures/tagCorpus";

type Edited = Exclude<BodyEdit, { mismatch: true }>;

function edited(result: BodyEdit): Edited {
	if ("mismatch" in result) throw new Error("expected an edit, got a mismatch");
	return result;
}

function occ(offset: number, tag: string, match: InlineTagOccurrence["match"] = "exact"): InlineTagOccurrence {
	return { offset, end: offset + tag.length, tag, match };
}

/**
 * Everything outside the edited ranges is byte-identical: the gaps between edits in the BEFORE
 * text equal the gaps in the AFTER text, and each range holds exactly its `before`/`after` token.
 */
function expectOnlyEditedRangesChanged(before: string, after: string, edits: readonly TokenEdit[]): void {
	const inBefore = offsetsInBefore(edits);
	let b = 0;
	let a = 0;
	edits.forEach((e, i) => {
		const bo = inBefore[i]?.offset ?? -1;
		expect(after.slice(a, e.offset)).toBe(before.slice(b, bo));
		expect(before.slice(bo, bo + e.before.length)).toBe(e.before);
		expect(after.slice(e.offset, e.offset + e.after.length)).toBe(e.after);
		b = bo + e.before.length;
		a = e.offset + e.after.length;
	});
	expect(after.slice(a)).toBe(before.slice(b));
}

describe("editBody on the tag corpus", () => {
	describe.each(TAG_CORPUS)("$name", (note) => {
		it("gives the expected text", () => {
			expect(edited(editBody(note.text, note.occurrences, CORPUS_FROM, CORPUS_TO)).text).toBe(note.expected);
		});

		it("edits one token per cached occurrence and changes nothing outside them", () => {
			const { text, edits } = edited(editBody(note.text, note.occurrences, CORPUS_FROM, CORPUS_TO));
			expect(edits).toHaveLength(note.occurrences.length);
			expectOnlyEditedRangesChanged(note.text, text, edits);
		});

		// A shrinking and a growing new tag: either way the offsets must be in the AFTER text.
		it.each([CORPUS_TO, "story/people/main-cast"])("round-trips through undo and redo (to %s)", (to) => {
			const { text, edits } = edited(editBody(note.text, note.occurrences, CORPUS_FROM, to));
			expect(undoTokenEdits(text, edits)).toBe(note.text);
			expect(redoTokenEdits(note.text, edits)).toBe(text);
		});
	});
});

describe("editBody results", () => {
	// The SDD trace: tokens at 5–21 and 26–49.
	const TEXT = "Meet #canon/character and #Canon/Character/villain.\n";
	const OCCURRENCES = [occ(5, "#canon/character"), occ(26, "#Canon/Character/villain", "child")];

	it("returns the edits in ascending order with offsets in the AFTER text", () => {
		const result = edited(editBody(TEXT, OCCURRENCES, CORPUS_FROM, CORPUS_TO));
		expect(result.text).toBe("Meet #cast and #cast/villain.\n");
		expect(result.edits).toEqual([
			{ offset: 5, before: "#canon/character", after: "#cast" },
			{ offset: 15, before: "#Canon/Character/villain", after: "#cast/villain" },
		]);
	});

	it("returns the text unchanged and no edits when there are no occurrences", () => {
		expect(editBody(TEXT, [], CORPUS_FROM, CORPUS_TO)).toEqual({ text: TEXT, edits: [] });
	});

	it("does not depend on the order the occurrences come in", () => {
		const reversed = [...OCCURRENCES].reverse();
		expect(editBody(TEXT, reversed, CORPUS_FROM, CORPUS_TO)).toEqual(editBody(TEXT, OCCURRENCES, CORPUS_FROM, CORPUS_TO));
	});

	it("accepts old and new tags written with a leading #", () => {
		expect(edited(editBody(TEXT, OCCURRENCES, `#${CORPUS_FROM}`, "#cast")).text).toBe("Meet #cast and #cast/villain.\n");
	});

	it("writes the new tag as given, keeping the writer's suffix casing", () => {
		expect(edited(editBody(TEXT, OCCURRENCES, CORPUS_FROM, "Cast")).text).toBe("Meet #Cast and #Cast/villain.\n");
	});

	it("refuses an empty old or new tag", () => {
		expect(() => editBody(TEXT, OCCURRENCES, "#", CORPUS_TO)).toThrow(/old tag is empty/);
		expect(() => editBody(TEXT, OCCURRENCES, CORPUS_FROM, "  ")).toThrow(/new tag is empty/);
	});
});

describe("editBody leaves occurrences of other tags alone", () => {
	// The editor matches the token it finds against `from` itself; it does not trust `match`.
	it("skips a tag that only shares the prefix, and an unrelated tag", () => {
		const text = "#canon/characters #canon/character #canon/location\n";
		const occurrences = [occ(0, "#canon/characters"), occ(18, "#canon/character"), occ(35, "#canon/location")];
		const result = edited(editBody(text, occurrences, CORPUS_FROM, CORPUS_TO));
		expect(result.text).toBe("#canon/characters #cast #canon/location\n");
		expect(result.edits).toEqual([{ offset: 18, before: "#canon/character", after: "#cast" }]);
	});

	it("skips a parent tag of the old tag", () => {
		const text = "#canon and #canon/character\n";
		const result = edited(editBody(text, [occ(0, "#canon"), occ(11, "#canon/character")], CORPUS_FROM, CORPUS_TO));
		expect(result.text).toBe("#canon and #cast\n");
	});
});

describe("editBody when lower-casing changes the length", () => {
	// "İ" is one code unit; its lower case "i̇" is two. The suffix must be cut where the prefix ends.
	it.each([
		["İstanbul", "i̇stanbul"],
		["i̇stanbul", "İstanbul"],
	])("renames the child tag #%s/Old for the old tag %s", (written, from) => {
		const note = buildNote("dotted capital I", `Go «#${written}/Old» and «#${written}».\n`, "Go #city/Old and #city.\n", from);
		const result = edited(editBody(note.text, note.occurrences, from, "city"));
		expect(result.text).toBe(note.expected);
		expect(undoTokenEdits(result.text, result.edits)).toBe(note.text);
		expect(redoTokenEdits(note.text, result.edits)).toBe(result.text);
	});
});

describe("editBody refuses a note whose cached offsets are stale", () => {
	const TEXT = "A #canon/character B #canon/character/villain C\n";
	const FIRST = occ(2, "#canon/character");
	const SECOND = occ(21, "#canon/character/villain", "child");
	const GOOD = [FIRST, SECOND];

	it("accepts the token in a different casing than cached", () => {
		const occurrences = [occ(2, "#CANON/character"), SECOND];
		expect(edited(editBody(TEXT, occurrences, CORPUS_FROM, CORPUS_TO)).text).toBe("A #cast B #cast/villain C\n");
	});

	it("takes the token and its suffix from the text, not the cached spelling", () => {
		const occurrences = [FIRST, occ(21, "#CANON/CHARACTER/VILLAIN", "child")];
		const result = edited(editBody(TEXT, occurrences, CORPUS_FROM, CORPUS_TO));
		expect(result.edits[1]).toEqual({ offset: 10, before: "#canon/character/villain", after: "#cast/villain" });
		expect(undoTokenEdits(result.text, result.edits)).toBe(TEXT);
	});

	it.each<[string, InlineTagOccurrence[]]>([
		["an offset shifted by one", [occ(3, "#canon/character"), SECOND]],
		["a different token at the offset", [occ(2, "#canon/location"), SECOND]],
		["only the last token stale (nothing is edited partially)", [FIRST, occ(22, "#canon/character/villain", "child")]],
		["only the first token stale", [occ(1, "#canon/character"), SECOND]],
		["an end that does not fit the token", [{ ...FIRST, end: FIRST.end + 1 }, SECOND]],
		["an offset past the end of the text", [FIRST, occ(TEXT.length, "#canon/character")]],
		["a negative offset", [occ(-1, "#canon/character"), SECOND]],
		["overlapping occurrences", [FIRST, occ(2, "#canon/character")]],
	])("returns { mismatch: true } for %s", (_label, occurrences) => {
		expect(editBody(TEXT, occurrences, CORPUS_FROM, CORPUS_TO)).toEqual({ mismatch: true });
	});

	// `slice` counts a negative start from the end, so this range would read back the token itself.
	it("returns { mismatch: true } for a negative offset that slices back to the token", () => {
		const token = "#canon/character";
		const occurrence = { offset: -token.length, end: token.length, tag: token, match: "exact" as const };
		expect(editBody(token, [occurrence], CORPUS_FROM, CORPUS_TO)).toEqual({ mismatch: true });
	});

	it("returns { mismatch: true } for an end past the text, even when the clamped range reads the token", () => {
		const token = "#canon/character";
		const occurrence = { offset: 0, end: token.length + 3, tag: token, match: "exact" as const };
		expect(editBody(token, [occurrence], CORPUS_FROM, CORPUS_TO)).toEqual({ mismatch: true });
	});

	// `TagCache.tag` always starts with `#`; without it, dropping the first character would eat text.
	it("returns { mismatch: true } for a cached token without its #", () => {
		const text = "xcanon/character\n";
		const occurrence = { offset: 0, end: 16, tag: "xcanon/character", match: "exact" as const };
		expect(editBody(text, [occurrence], CORPUS_FROM, CORPUS_TO)).toEqual({ mismatch: true });
	});

	it("checks occurrences of other tags too", () => {
		const occurrences = [...GOOD, occ(46, "#canon/location")];
		expect(editBody(TEXT, occurrences, CORPUS_FROM, CORPUS_TO)).toEqual({ mismatch: true });
	});
});

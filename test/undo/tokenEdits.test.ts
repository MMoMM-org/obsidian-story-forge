/**
 * tokenEdits — undo and redo of the inline edits of a `tokens` entry (spec 011, SDD Complex Logic).
 *
 * Offsets are stored for the AFTER text. Each fixture mixes edits that shrink and grow the text,
 * so an edit applied front to back, or an offset used unmapped on the BEFORE text, lands wrong.
 */
import { describe, expect, it } from "vitest";
import { offsetsInBefore, redoTokenEdits, sha256Hex, undoTokenEdits } from "undo/tokenEdits";
import type { TokenEdit } from "undo/journalTypes";

const BEFORE = "Mara #canon/character meets #canon/character/villain and #x.";
const AFTER = "Mara #cast meets #cast/villain and #longer-x.";

/** The edits of BEFORE → AFTER, offsets in AFTER. */
const EDITS: readonly TokenEdit[] = [
	{ offset: AFTER.indexOf("#cast "), before: "#canon/character", after: "#cast" },
	{ offset: AFTER.indexOf("#cast/"), before: "#canon/character", after: "#cast" },
	{ offset: AFTER.indexOf("#longer-x"), before: "#x", after: "#longer-x" },
];

describe("undoTokenEdits", () => {
	it("turns the AFTER text back into the BEFORE text, whatever order the edits are stored in", () => {
		expect(undoTokenEdits(AFTER, EDITS)).toBe(BEFORE);
		expect(undoTokenEdits(AFTER, [...EDITS].reverse())).toBe(BEFORE);
	});

	it("with no edits returns the text unchanged", () => {
		expect(undoTokenEdits(AFTER, [])).toBe(AFTER);
	});
});

describe("redoTokenEdits", () => {
	it("maps the AFTER offsets to the BEFORE text and reproduces the AFTER text", () => {
		expect(redoTokenEdits(BEFORE, EDITS)).toBe(AFTER);
		expect(redoTokenEdits(BEFORE, [...EDITS].reverse())).toBe(AFTER);
	});

	it("offsetsInBefore subtracts the growth of every earlier edit", () => {
		expect(offsetsInBefore(EDITS).map((e) => e.offset)).toEqual([
			BEFORE.indexOf("#canon/character "),
			BEFORE.indexOf("#canon/character/"),
			BEFORE.indexOf("#x."),
		]);
	});
});

describe("sha256Hex", () => {
	it("is the lower-case hex SHA-256 of the UTF-8 text, without the checksum prefix", async () => {
		expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	});
});

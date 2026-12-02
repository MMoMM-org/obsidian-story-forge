/**
 * frontmatterTagTokens + editNoteTags — the frontmatter half of a tag rename, written as text so
 * the note's YAML keeps its form: flow or block lists, quotes, comments (spec 011, live run
 * 2026-12-01; amends CON-5 for renames). A form the scanner does not know is `unsupported`, and the
 * renamer falls back to `processFrontMatter`.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — CON-5, ADR-61
 */
import { describe, expect, it } from "vitest";
import { editNoteTags } from "tags/bodyTagEditor";
import { scanFrontmatterTags } from "tags/frontmatterTagTokens";
import { redoTokenEdits, undoTokenEdits } from "undo/tokenEdits";

const FROM = "canon/character";
const TO = "cast";

const fm = (yaml: string, body = "Body.\n"): string => `---\n${yaml}\n---\n${body}`;

function renamed(text: string): string {
	const r = editNoteTags(text, [], FROM, TO);
	if ("mismatch" in r) throw new Error("mismatch");
	return r.text;
}

describe("editNoteTags — frontmatter tags renamed as text, the YAML form kept", () => {
	it.each([
		["a flow list", "tags: [canon/character, draft]", "tags: [cast, draft]"],
		["a flow list with quotes", `tags: ["canon/character", 'canon/character/villain']`, `tags: ["cast", 'cast/villain']`],
		["a quoted value with #", `tags: ["#canon/character"]`, `tags: ["#cast"]`],
		["a block list with a comment", "tags:\n  - canon/character # main\n  - other", "tags:\n  - cast # main\n  - other"],
		["a block list without indent", "tags:\n- canon/character\n- canon/character/villain", "tags:\n- cast\n- cast/villain"],
		["a scalar", "tags: canon/character", "tags: cast"],
		["a comma list in a scalar", "tags: canon/character, draft", "tags: cast, draft"],
		["the legacy key, quoted, space separated", `tag: "canon/character other"`, `tag: "cast other"`],
		["the key in another case", "Tags: [Canon/Character]", "Tags: [cast]"],
		["a merge: the new tag already there", "tags: [cast, canon/character]", "tags: [cast, cast]"],
		["a comment after a flow list", "tags: [canon/character] # people", "tags: [cast] # people"],
	])("%s", (_name, before, after) => {
		expect(renamed(fm(`type: character\n${before}\nheight: 184              # cm`))).toBe(fm(`type: character\n${after}\nheight: 184              # cm`));
	});

	it("leaves other keys, nested keys, comments and look-alikes alone", () => {
		const text = fm([
			"aliases: [canon/character]",
			"related: canon/character",
			"# tags: canon/character",
			"meta:",
			"  tags: [canon/character]",
			"tags: [canon/characters, canon/character]",
		].join("\n"));
		expect(renamed(text)).toBe(text.replace("tags: [canon/characters, canon/character]", "tags: [canon/characters, cast]"));
	});

	it("keeps CRLF line endings", () => {
		const text = "---\r\ntags:\r\n  - canon/character\r\n---\r\nBody\r\n";
		expect(renamed(text)).toBe("---\r\ntags:\r\n  - cast\r\n---\r\nBody\r\n");
	});

	it("renames the frontmatter and the inline tags in one pass; the edits undo and redo byte for byte", () => {
		const body = "Mara #canon/character here.\n";
		const text = fm("tags: [canon/character] # people", body);
		const at = text.indexOf("#canon/character here");
		const r = editNoteTags(text, [{ offset: at, end: at + "#canon/character".length, tag: "#canon/character", match: "exact" }], FROM, TO);
		if ("mismatch" in r) throw new Error("mismatch");
		expect(r.text).toBe(fm("tags: [cast] # people", "Mara #cast here.\n"));
		expect(r.frontmatter).toBe("renamed");
		expect(r.edits.map((e) => [e.before, e.after])).toEqual([["canon/character", "cast"], ["#canon/character", "#cast"]]);
		expect(undoTokenEdits(r.text, r.edits)).toBe(text);
		expect(redoTokenEdits(text, r.edits)).toBe(r.text);
	});

	it("reports frontmatter it did not touch, and a note without frontmatter", () => {
		const untouched = editNoteTags(fm("tags: [draft]"), [], FROM, TO);
		expect(untouched).toMatchObject({ frontmatter: "untouched", edits: [] });
		expect(editNoteTags("No frontmatter.\n", [], FROM, TO)).toMatchObject({ frontmatter: "untouched", edits: [] });
	});

	it("an unsupported form is reported and left for processFrontMatter; inline tags are still renamed", () => {
		const body = "#canon/character\n";
		const text = fm("tags: |\n  canon/character", body);
		const at = text.lastIndexOf("#canon/character");
		const r = editNoteTags(text, [{ offset: at, end: at + 16, tag: "#canon/character", match: "exact" }], FROM, TO);
		if ("mismatch" in r) throw new Error("mismatch");
		expect(r.frontmatter).toBe("unsupported");
		expect(r.text).toBe(fm("tags: |\n  canon/character", "#cast\n"));
	});
});

describe("scanFrontmatterTags — forms it does not edit as text", () => {
	it.each([
		["a flow list over two lines", "tags: [canon/character,\n  draft]"],
		["a literal block scalar", "tags: |\n  canon/character"],
		["a folded block scalar", "tags: >\n  canon/character"],
		["an anchor", "tags: &t [canon/character]"],
		["an alias", "tags: *t"],
		["a type tag", "tags: !!seq [canon/character]"],
		["a flow mapping", "tags: {a: canon/character}"],
		["an escape in double quotes", `tags: ["canon/char\\"acter"]`],
		["a doubled quote in single quotes", "tags: ['it''s']"],
		["a block item with a space", "tags:\n  - canon/character draft"],
		["a block item continued on the next line", "tags:\n  - canon/character\n    more"],
		["an unclosed quote", `tags: "canon/character`],
	])("%s", (_name, yaml) => {
		expect(scanFrontmatterTags(fm(yaml))).toHaveProperty("unsupported");
	});

	it("finds no token for an empty key, an empty list and an empty string", () => {
		for (const yaml of ["tags:", "tags: []", `tags: ""`, "tags:\nother: x"]) {
			expect(scanFrontmatterTags(fm(yaml))).toEqual({ tokens: [] });
		}
	});

	it("each token's offsets cover exactly its value, quotes and comment left out", () => {
		const text = fm(`tags: ["#a", b] # c`);
		const scan = scanFrontmatterTags(text);
		if ("unsupported" in scan) throw new Error(scan.unsupported);
		expect(scan.tokens.map((t) => text.slice(t.offset, t.end))).toEqual(["#a", "b"]);
	});
});

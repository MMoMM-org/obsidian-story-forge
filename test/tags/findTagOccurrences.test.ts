/**
 * T7.1 — findTagOccurrences: the metadata-cache scan behind a tag rename
 * (spec 011, PRD F3-AC1/AC6/AC8/AC10, ADR-61, SDD Quality Requirements).
 *
 * Every fixture is built to the real `CachedMetadata` shape: inline tags are
 * `TagCache` entries whose `tag` includes the `#` and whose `position` holds
 * the token's start and end offsets in the note text; frontmatter tags are
 * the raw `frontmatter` values (string, list or the legacy `tag` key).
 */

import { describe, expect, it } from "vitest";
import { createMockTFile, type CachedMetadata, type TagCache, type TFile } from "obsidian";
import { findTagOccurrences } from "../../src/tags/findTagOccurrences";

const FROM = "canon/character";
const TO = "cast";
const NONE: ReadonlySet<string> = new Set();

/** Inline `TagCache` entries for every `#token` found in `text`, positioned as Obsidian does. */
function inlineTags(text: string, tokens: readonly string[]): TagCache[] {
	let from = 0;
	return tokens.map((token) => {
		const offset = text.indexOf(token, from);
		if (offset < 0) throw new Error(`fixture: ${token} not in text`);
		from = offset + token.length;
		const line = text.slice(0, offset).split("\n").length - 1;
		const col = offset - (text.lastIndexOf("\n", offset - 1) + 1);
		const end = offset + token.length;
		return {
			tag: token,
			position: { start: { line, col, offset }, end: { line, col: col + token.length, offset: end } },
		};
	});
}

interface NoteFixture {
	path: string;
	text?: string;
	inline?: readonly string[];
	frontmatter?: Record<string, unknown>;
}

function vault(notes: readonly NoteFixture[]): { files: TFile[]; cacheOf: (file: TFile) => CachedMetadata | null } {
	const caches = new Map<string, CachedMetadata>();
	for (const note of notes) {
		const cache: CachedMetadata = {};
		if (note.inline) cache.tags = inlineTags(note.text ?? "", note.inline);
		if (note.frontmatter) cache.frontmatter = note.frontmatter;
		caches.set(note.path, cache);
	}
	return {
		files: notes.map((n) => createMockTFile({ path: n.path })),
		cacheOf: (file) => caches.get(file.path) ?? null,
	};
}

function scan(notes: readonly NoteFixture[], excludedPaths: ReadonlySet<string> = NONE, to = TO) {
	const { files, cacheOf } = vault(notes);
	return findTagOccurrences(files, cacheOf, { from: FROM, to, excludedPaths });
}

describe("findTagOccurrences — inline tags", () => {
	it("returns each cached inline token with its offsets, cached text and match kind", () => {
		const text = "Meet #canon/character and #Canon/Character/villain.\n";
		const result = scan([{ path: "a.md", text, inline: ["#canon/character", "#Canon/Character/villain"] }]);
		expect(result.notes).toEqual([
			{
				path: "a.md",
				inline: [
					{ offset: 5, end: 21, tag: "#canon/character", match: "exact" },
					{ offset: 26, end: 50, tag: "#Canon/Character/villain", match: "child" },
				],
				inFrontmatter: false,
				child: true,
			},
		]);
	});

	it("ignores tags that only share the old tag's prefix and unrelated tags (F3-AC8)", () => {
		const text = "#canon/characters #canon/character-x #planning/beat\n";
		const result = scan([{ path: "a.md", text, inline: ["#canon/characters", "#canon/character-x", "#planning/beat"] }]);
		expect(result.notes).toEqual([]);
		expect(result.noteCount).toBe(0);
	});

	it("keeps only the matching tokens of a note that mixes matching and other tags", () => {
		const text = "#planning/beat #CANON/CHARACTER #canon/characters\n";
		const result = scan([{ path: "a.md", text, inline: ["#planning/beat", "#CANON/CHARACTER", "#canon/characters"] }]);
		expect(result.notes[0]?.inline).toEqual([{ offset: 15, end: 31, tag: "#CANON/CHARACTER", match: "exact" }]);
	});

	it("returns inline tokens in ascending offset order whatever the cache order", () => {
		const text = "#canon/character then #canon/character/a\n";
		const { files } = vault([{ path: "a.md" }]);
		const cache: CachedMetadata = { tags: inlineTags(text, ["#canon/character", "#canon/character/a"]).reverse() };
		const result = findTagOccurrences(files, () => cache, { from: FROM, to: TO, excludedPaths: NONE });
		expect(result.notes[0]?.inline.map((o) => o.offset)).toEqual([0, 22]);
	});

	it("skips a cached tag without a position, since it cannot be edited at an offset", () => {
		const { files } = vault([{ path: "a.md" }]);
		const cache: CachedMetadata = { tags: [{ tag: "#canon/character" }] };
		const result = findTagOccurrences(files, () => cache, { from: FROM, to: TO, excludedPaths: NONE });
		expect(result.notes).toEqual([]);
	});
});

describe("findTagOccurrences — frontmatter tags", () => {
	it("finds the tag in a list, case-insensitively, with or without '#'", () => {
		const result = scan([
			{ path: "list.md", frontmatter: { tags: ["planning/beat", "Canon/Character"] } },
			{ path: "hash.md", frontmatter: { tags: ["#canon/character"] } },
		]);
		expect(result.notes.map((n) => [n.path, n.inFrontmatter, n.child, n.inline])).toEqual([
			["list.md", true, false, []],
			["hash.md", true, false, []],
		]);
	});

	it("finds the tag in a single string, split on commas and spaces", () => {
		const result = scan([
			{ path: "one.md", frontmatter: { tags: "canon/character" } },
			{ path: "many.md", frontmatter: { tags: "planning/beat, canon/character/villain other" } },
		]);
		expect(result.notes.map((n) => [n.path, n.child])).toEqual([["one.md", false], ["many.md", true]]);
	});

	it("reads the legacy 'tag' key", () => {
		const result = scan([{ path: "legacy.md", frontmatter: { tag: ["canon/character"] } }]);
		expect(result.notes.map((n) => n.path)).toEqual(["legacy.md"]);
	});

	it("skips non-string entries without failing", () => {
		const result = scan([
			{ path: "mixed.md", frontmatter: { tags: [42, null, { a: 1 }, ["canon/character"], "canon/character"] } },
			{ path: "number.md", frontmatter: { tags: 42 } },
			{ path: "nested.md", frontmatter: { tags: [["canon/character"]] } },
		]);
		expect(result.notes.map((n) => n.path)).toEqual(["mixed.md"]);
	});

	it("ignores the prefix-sharing tag and other keys in frontmatter (F3-AC8)", () => {
		const result = scan([
			{ path: "a.md", frontmatter: { tags: ["canon/characters"], aliases: ["canon/character"] } },
		]);
		expect(result.notes).toEqual([]);
	});

	it("reports a note carrying the tag inline and in frontmatter once, with both", () => {
		const text = "---\ntags: [canon/character]\n---\nSee #canon/character\n";
		const result = scan([{ path: "a.md", text, inline: ["#canon/character"], frontmatter: { tags: ["canon/character"] } }]);
		expect(result.notes).toHaveLength(1);
		expect(result.notes[0]?.inFrontmatter).toBe(true);
		expect(result.notes[0]?.inline).toHaveLength(1);
		expect(result.noteCount).toBe(1);
	});
});

describe("findTagOccurrences — managed files (F3-AC10)", () => {
	it("excludes artifact- and catalog-record paths from notes and every count", () => {
		const excluded = new Set(["00 Meta/fc-character.md", "Views/catalog.md"]);
		const result = scan(
			[
				{ path: "00 Meta/fc-character.md", frontmatter: { tags: ["canon/character/villain", "cast"] } },
				{ path: "Views/catalog.md", frontmatter: { tags: ["cast"] } },
				{ path: "Mara.md", frontmatter: { tags: ["canon/character"] } },
			],
			excluded,
		);
		expect(result.notes.map((n) => n.path)).toEqual(["Mara.md"]);
		expect([result.noteCount, result.childCount, result.mergeCount]).toEqual([1, 0, 0]);
	});

	it("skips files with no cache", () => {
		const { files } = vault([{ path: "a.md" }]);
		const result = findTagOccurrences(files, () => null, { from: FROM, to: TO, excludedPaths: NONE });
		expect([result.notes, result.noteCount, result.mergeCount]).toEqual([[], 0, 0]);
	});
});

describe("findTagOccurrences — counts (F3-AC1, F3-AC6)", () => {
	const notes: NoteFixture[] = [
		{ path: "exact.md", frontmatter: { tags: ["canon/character"] } },
		{ path: "child.md", frontmatter: { tags: ["canon/character/villain"] } },
		{ path: "both.md", text: "#canon/character/hero", inline: ["#canon/character/hero"], frontmatter: { tags: ["canon/character"] } },
		{ path: "merge.md", frontmatter: { tags: ["canon/character", "Cast"] } },
		{ path: "only-new.md", frontmatter: { tags: ["cast/extra"] } },
		{ path: "other.md", frontmatter: { tags: ["casting", "canon/characters"] } },
	];

	it("counts the notes carrying the old tag and those carrying it through a child tag", () => {
		const result = scan(notes);
		expect(result.noteCount).toBe(4);
		expect(result.childCount).toBe(2);
		expect(result.notes.filter((n) => n.child).map((n) => n.path)).toEqual(["child.md", "both.md"]);
	});

	it("counts every note already carrying the new tag or a child of it as the merge count", () => {
		expect(scan(notes).mergeCount).toBe(2);
	});

	it("counts an inline occurrence of the new tag towards the merge count", () => {
		const result = scan([{ path: "a.md", text: "#CAST is here", inline: ["#CAST"] }]);
		expect([result.noteCount, result.mergeCount]).toEqual([0, 1]);
	});
});

describe("findTagOccurrences — performance (SDD Quality Requirements)", () => {
	it("scans a 2,000-note vault well under the 1 s planning budget", () => {
		const fixtures: NoteFixture[] = Array.from({ length: 2000 }, (_, i) => {
			const text = `Body ${i} #canon/character/villain #planning/beat #cast and #canon/characters\n`;
			return {
				path: `notes/${i}.md`,
				text,
				inline: ["#canon/character/villain", "#planning/beat", "#cast", "#canon/characters"],
				frontmatter: { tags: ["canon/character", "planning/beat", 7], status: "draft" },
			};
		});
		const { files, cacheOf } = vault(fixtures);
		const started = performance.now();
		const result = findTagOccurrences(files, cacheOf, { from: FROM, to: TO, excludedPaths: NONE });
		const elapsed = performance.now() - started;
		expect(result.noteCount).toBe(2000);
		expect(elapsed).toBeLessThan(1000);
	});
});

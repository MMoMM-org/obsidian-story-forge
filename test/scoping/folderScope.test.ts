/**
 * folderScope.test.ts — spec 015 Phase 1 (T1.1).
 *
 * The folder-scope value object: membership rule, list normalisation, equality, and the
 * YAML filter items that replace `{{sf:folderScope}}` in catalog .base sources.
 *
 * @ref docs/XDD/specs/015-folder-scope/plan/phase-1.md (T1.1)
 * @ref SDD/Implementation Examples; PRD/F2 AC 2-4,7; PRD/F4
 */

import { describe, expect, it } from "vitest";
import { parseYaml } from "obsidian";
import {
	folderScopeFilterItems,
	globalFolderScope,
	inFolderScope,
	normalizeFolderList,
	sameFolderScope,
	type FolderScope,
} from "scoping/folderScope";

const scope = (included: string[], excluded: string[]): FolderScope => ({ included, excluded });

describe("inFolderScope", () => {
	const ashfall = scope(["Novels/Ashfall"], ["Novels/Ashfall/Drafts"]);

	it.each([
		["Novels/Ashfall/Cast/Ada.md", true],
		["Novels/Ashfall/Drafts/s1.md", false],
		["Novels/Ashfallen/x.md", false],
		["Journal/Ada.md", false],
	])("SDD walkthrough: %s -> %s", (path, expected) => {
		expect(inFolderScope(path, ashfall)).toBe(expected);
	});

	it("treats an empty included list as the whole vault", () => {
		const s = scope([], ["00 Meta"]);
		expect(inFolderScope("Journal/Ada.md", s)).toBe(true);
		expect(inFolderScope("Top.md", s)).toBe(true);
		expect(inFolderScope("00 Meta/fc-character.md", s)).toBe(false);
	});

	it("lets excluded win over included", () => {
		expect(inFolderScope("Novels/x.md", scope(["Novels"], ["Novels"]))).toBe(false);
	});

	it("matches on the path-segment boundary for included folders", () => {
		expect(inFolderScope("Novels/Ashfall/a.md", scope(["Novels/Ash"], []))).toBe(false);
		expect(inFolderScope("Novels/Ash/a.md", scope(["Novels/Ash"], []))).toBe(true);
	});

	it("matches on the path-segment boundary for excluded folders", () => {
		const s = scope([], ["00 Meta"]);
		expect(inFolderScope("00 Metadata/a.md", s)).toBe(true);
	});

	it("puts nothing in scope when the only included folder does not exist", () => {
		const s = scope(["Missing"], []);
		expect(inFolderScope("Novels/a.md", s)).toBe(false);
		expect(inFolderScope("Top.md", s)).toBe(false);
	});

	it("puts everything in scope when both lists are empty", () => {
		expect(inFolderScope("anything/at/all.md", scope([], []))).toBe(true);
	});
});

describe("normalizeFolderList", () => {
	it("trims whitespace and strips leading and trailing slashes", () => {
		expect(normalizeFolderList(["  Novels  ", "/00 Meta/", "//a/b//"])).toEqual(["Novels", "00 Meta", "a/b"]);
	});

	it("drops blanks, including entries that are only slashes", () => {
		expect(normalizeFolderList(["", "   ", "/", "Novels"])).toEqual(["Novels"]);
	});

	it("dedupes after normalisation, keeping first-occurrence order", () => {
		expect(normalizeFolderList(["B", "A", "/B/", " A", "C"])).toEqual(["B", "A", "C"]);
	});

	it("returns an empty list for an empty input", () => {
		expect(normalizeFolderList([])).toEqual([]);
	});
});

describe("sameFolderScope", () => {
	it("is true for scopes equal after normalisation", () => {
		expect(sameFolderScope(scope(["/Novels/", "Novels"], [" 00 Meta"]), scope(["Novels"], ["00 Meta"]))).toBe(true);
	});

	it("is order-sensitive", () => {
		expect(sameFolderScope(scope(["A", "B"], []), scope(["B", "A"], []))).toBe(false);
	});

	it("distinguishes included from excluded", () => {
		expect(sameFolderScope(scope(["A"], []), scope([], ["A"]))).toBe(false);
	});

	it("distinguishes lists of different length", () => {
		expect(sameFolderScope(scope(["A"], []), scope(["A", "B"], []))).toBe(false);
	});
});

/** Re-indent emitted items under an `and:` list and parse, as Phase 3 will splice them. */
function parseItems(lines: string[]): unknown {
	const body = lines.map((l) => `    ${l}`).join("\n");
	return parseYaml(`filters:\n  and:\n${body}\n`);
}

const expr = (name: string): string => `file.inFolder(${JSON.stringify(name)})`;

describe("folderScopeFilterItems", () => {
	it("emits nothing when both lists are empty", () => {
		expect(folderScopeFilterItems(scope([], []))).toEqual([]);
	});

	it("emits a not: block for excluded only", () => {
		const lines = folderScopeFilterItems(scope([], ["00 Meta"]));
		expect(lines).toEqual(["- not:", `    - 'file.inFolder("00 Meta")'`]);
		expect(parseItems(lines)).toEqual({ filters: { and: [{ not: [expr("00 Meta")] }] } });
	});

	it("emits or: then not: for included and excluded", () => {
		const lines = folderScopeFilterItems(scope(["Novels"], ["00 Meta"]));
		expect(lines).toEqual([
			"- or:",
			`    - 'file.inFolder("Novels")'`,
			"- not:",
			`    - 'file.inFolder("00 Meta")'`,
		]);
		expect(parseItems(lines)).toEqual({
			filters: { and: [{ or: [expr("Novels")] }, { not: [expr("00 Meta")] }] },
		});
	});

	it("doubles single quotes inside the YAML scalar", () => {
		const lines = folderScopeFilterItems(scope(["It's: #1"], []));
		expect(lines).toEqual(["- or:", `    - 'file.inFolder("It''s: #1")'`]);
	});

	it("lists every folder under one or:/not: block", () => {
		const lines = folderScopeFilterItems(scope(["A", "B"], ["C", "D"]));
		expect(parseItems(lines)).toEqual({
			filters: { and: [{ or: [expr("A"), expr("B")] }, { not: [expr("C"), expr("D")] }] },
		});
	});

	it.each([
		"With Space",
		"Colon: here",
		"Hash #tag",
		"It's",
		'Say "hi"',
		"Back\\slash",
		`All: #'"\\ of them`,
	])("round-trips folder name %s exactly through YAML", (name) => {
		const parsed = parseItems(folderScopeFilterItems(scope([name], [name])));
		expect(parsed).toEqual({ filters: { and: [{ or: [expr(name)] }, { not: [expr(name)] }] } });
	});
});

describe("globalFolderScope", () => {
	it("builds the global scope from the settings' folder lists", () => {
		expect(globalFolderScope({ includedFolders: ["Novels"], excludedFolders: ["00 Meta"] }))
			.toEqual({ included: ["Novels"], excluded: ["00 Meta"] });
	});

	it("normalises both lists, so the scope honours the FolderScope contract", () => {
		expect(globalFolderScope({ includedFolders: ["/Novels/", " ", "Novels"], excludedFolders: [" 00 Meta/"] }))
			.toEqual({ included: ["Novels"], excluded: ["00 Meta"] });
	});

	it("does not share arrays with the settings", () => {
		const settings = { includedFolders: ["Novels"], excludedFolders: ["00 Meta"] };
		const built = globalFolderScope(settings);
		expect(built.included).not.toBe(settings.includedFolders);
		expect(built.excluded).not.toBe(settings.excludedFolders);
	});
});

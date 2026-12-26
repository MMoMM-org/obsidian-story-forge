/**
 * fileClassReader tests — T1.2 (RED first).
 *
 * Behaviour under test (via the public `resolveFileClassChain` API only):
 *  - a single class (no `extends`) parses
 *  - `extends` produces a base-first chain
 *  - a cycle truncates at the first repeat
 *  - a malformed class is skipped and the rest of the chain still parses
 *  - an unknown `type` maps to "Unknown"
 *  - `fieldsOrder` resolves through ids, not names
 *  - a class with empty `tagNames`/`filesPaths` is still reachable via `extends`
 *  - defensive degradation: missing/non-object frontmatter never throws
 *  - one unusable field entry is skipped without affecting its valid siblings
 *  - a declared field omitted from fieldsOrder still renders, appended last
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { resolveFileClassChain } from "fileclass/fileClassReader";
import type { FileClassLookup } from "fileclass/fileClassTypes";
import { FC_CHARACTER, FC_CHARACTER_FANTASY } from "./fixtures";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a FileClassLookup over a plain name → frontmatter map. */
function makeLookup(entries: Record<string, unknown>): FileClassLookup {
	return {
		getFileClassFrontmatter(name: string): unknown {
			return entries[name];
		},
	};
}

// ---------------------------------------------------------------------------
// resolveFileClassChain
// ---------------------------------------------------------------------------

describe("resolveFileClassChain", () => {
	it("parses a single class with no extends", () => {
		const lookup = makeLookup({ "fc-character": FC_CHARACTER });

		const chain = resolveFileClassChain("fc-character", lookup);

		expect(chain).toHaveLength(1);
		expect(chain[0]?.name).toBe("fc-character");
		expect(chain[0]?.fields.map((f) => f.name)).toEqual([
			"type",
			"name",
			"role",
			"status",
			"age",
			"portrait",
		]);
	});

	it("produces a base-first chain when a class extends another", () => {
		const lookup = makeLookup({
			"fc-character": FC_CHARACTER,
			"fc-character-fantasy": FC_CHARACTER_FANTASY,
		});

		const chain = resolveFileClassChain("fc-character-fantasy", lookup);

		expect(chain.map((c) => c.name)).toEqual(["fc-character", "fc-character-fantasy"]);
	});

	it("resolves fieldsOrder through ids, not names, using the real fc-character-fantasy shape", () => {
		const lookup = makeLookup({
			"fc-character": FC_CHARACTER,
			"fc-character-fantasy": FC_CHARACTER_FANTASY,
		});

		const chain = resolveFileClassChain("fc-character-fantasy", lookup);
		const fantasySection = chain.find((c) => c.name === "fc-character-fantasy");

		expect(fantasySection?.fields.map((f) => f.id)).toEqual([
			"g-species",
			"g-combat_skills",
			"g-other_skills",
		]);
		expect(fantasySection?.fields.map((f) => f.name)).toEqual([
			"species",
			"combat_skills",
			"other_skills",
		]);
	});

	it("is still reachable via extends when tagNames/filesPaths are empty", () => {
		// FC_CHARACTER_FANTASY carries tagNames: [""] / filesPaths: [""], exactly
		// like the real generated file — the reader must not use them at all.
		const lookup = makeLookup({
			"fc-character": FC_CHARACTER,
			"fc-character-fantasy": FC_CHARACTER_FANTASY,
		});

		const chain = resolveFileClassChain("fc-character-fantasy", lookup);

		expect(chain.map((c) => c.name)).toContain("fc-character-fantasy");
	});

	it("truncates a cycle at the first repeat", () => {
		const lookup = makeLookup({
			"fc-a": { fieldsOrder: ["a-1"], fields: [{ id: "a-1", name: "one", type: "Input" }], extends: "fc-b" },
			"fc-b": { fieldsOrder: ["b-1"], fields: [{ id: "b-1", name: "two", type: "Input" }], extends: "fc-a" },
		});

		const chain = resolveFileClassChain("fc-a", lookup);

		// Each of fc-a / fc-b renders once; no infinite loop, no duplicate section.
		const names = chain.map((c) => c.name);
		expect(names).toEqual(["fc-b", "fc-a"]);
		expect(new Set(names).size).toBe(names.length);
	});

	it("skips a malformed class but still parses the rest of the chain via its extends", () => {
		const lookup = makeLookup({
			"fc-character": FC_CHARACTER,
			// fc-broken sits between fc-character-fantasy and fc-character: its
			// `fields` is not an array (malformed), but `extends` is still a
			// plain, readable string.
			"fc-broken": { extends: "fc-character", fieldsOrder: ["x-1"], fields: "not-an-array" },
			"fc-leaf": { extends: "fc-broken", fieldsOrder: ["l-1"], fields: [{ id: "l-1", name: "leaf", type: "Input" }] },
		});

		const chain = resolveFileClassChain("fc-leaf", lookup);

		expect(chain.map((c) => c.name)).toEqual(["fc-character", "fc-leaf"]);
	});

	it("maps an unrecognised type to Unknown", () => {
		const lookup = makeLookup({
			"fc-weird": {
				fieldsOrder: ["w-1", "w-2"],
				fields: [
					{ id: "w-1", name: "computed", type: "Lookup" },
					{ id: "w-2", name: "mystery", type: "SomeFutureType" },
				],
			},
		});

		const chain = resolveFileClassChain("fc-weird", lookup);

		expect(chain[0]?.fields.map((f) => f.type)).toEqual(["Unknown", "Unknown"]);
	});

	it("degrades to an empty chain, never throws, when the starting class is missing", () => {
		const lookup = makeLookup({});

		expect(() => resolveFileClassChain("fc-does-not-exist", lookup)).not.toThrow();
		expect(resolveFileClassChain("fc-does-not-exist", lookup)).toEqual([]);
	});

	it("degrades to an empty chain, never throws, when frontmatter is not an object", () => {
		const lookup = makeLookup({ "fc-null": null, "fc-string": "not frontmatter" });

		expect(() => resolveFileClassChain("fc-null", lookup)).not.toThrow();
		expect(resolveFileClassChain("fc-null", lookup)).toEqual([]);
		expect(resolveFileClassChain("fc-string", lookup)).toEqual([]);
	});

	it("reads selectable values from options.valuesList for a Select field", () => {
		const lookup = makeLookup({ "fc-character-fantasy": FC_CHARACTER_FANTASY });

		const chain = resolveFileClassChain("fc-character-fantasy", lookup);
		const species = chain[0]?.fields.find((f) => f.id === "g-species");

		expect(species?.values).toEqual([
			"Human",
			"HighElf",
			"DarkElf",
			"WoodElf",
			"Dwarf",
			"Halfling",
			"Orc",
			"Ogre",
		]);
	});

	it("omits values for a Multi field sourced from another note (empty valuesList)", () => {
		const lookup = makeLookup({ "fc-character-fantasy": FC_CHARACTER_FANTASY });

		const chain = resolveFileClassChain("fc-character-fantasy", lookup);
		const combatSkills = chain[0]?.fields.find((f) => f.id === "g-combat_skills");

		expect(combatSkills?.values).toBeUndefined();
	});

	it("carries options.sourceType as valuesSource when present, and omits it otherwise (spec 020 ADR-1)", () => {
		const lookup = makeLookup({
			"fc-sourced": {
				fields: [
					{ id: "s-1", name: "status", type: "Select", options: { sourceType: "ValuesList", valuesList: { 1: "idea", 2: "draft" } } },
					{ id: "s-2", name: "mood", type: "Select", options: { sourceType: "ValuesFromDVQuery", valuesList: {} } },
					{ id: "s-3", name: "plain", type: "Select", options: { valuesList: { 1: "a" } } },
					{ id: "s-4", name: "odd", type: "Select", options: { sourceType: 3 } },
					{ id: "s-5", name: "bare", type: "Input" },
				],
			},
		});

		const fields = resolveFileClassChain("fc-sourced", lookup)[0]?.fields ?? [];

		expect(fields).toEqual([
			{ id: "s-1", name: "status", type: "Select", values: ["idea", "draft"], valuesSource: "ValuesList" },
			{ id: "s-2", name: "mood", type: "Select", valuesSource: "ValuesFromDVQuery" },
			{ id: "s-3", name: "plain", type: "Select", values: ["a"] },
			{ id: "s-4", name: "odd", type: "Select" },
			{ id: "s-5", name: "bare", type: "Input" },
		]);
		expect(fields.map((f) => "valuesSource" in f)).toEqual([true, true, false, false, false]);
	});

	it("skips one unusable field entry but keeps its valid siblings", () => {
		const lookup = makeLookup({
			"fc-mixed": {
				fieldsOrder: ["m-1", "m-2", "m-3"],
				fields: [
					{ id: "m-1", name: "good_one", type: "Input" },
					// unusable: blank id — cannot be addressed by fieldsOrder at all
					{ id: "  ", name: "no_id", type: "Input" },
					// unusable: not an object
					"not-a-field-object",
					{ id: "m-3", name: "good_two", type: "Number" },
				],
			},
		});

		const chain = resolveFileClassChain("fc-mixed", lookup);

		expect(chain[0]?.fields.map((f) => f.id)).toEqual(["m-1", "m-3"]);
		expect(chain[0]?.fields.map((f) => f.name)).toEqual(["good_one", "good_two"]);
	});

	it("renders declared fields omitted from fieldsOrder, appended last in declaration order", () => {
		// Two fields (a-3, a-2) are both omitted from fieldsOrder, and a-3 is
		// declared BEFORE a-2 in `fields`. Asserting the full sequence pins
		// declaration order for the appended set — with only one omitted
		// field there would be nothing to distinguish "declaration order"
		// from any other ordering of the appended siblings.
		const lookup = makeLookup({
			"fc-partial-order": {
				fieldsOrder: ["a-1"],
				fields: [
					{ id: "a-1", name: "ordered", type: "Input" },
					{ id: "a-3", name: "unordered_first", type: "Input" },
					{ id: "a-2", name: "unordered_second", type: "Input" },
				],
			},
		});

		const chain = resolveFileClassChain("fc-partial-order", lookup);

		expect(chain[0]?.fields.map((f) => f.id)).toEqual(["a-1", "a-3", "a-2"]);
	});
});

// ---------------------------------------------------------------------------
// Diagnosable skip — one console.warn per FileClass name and content
// ---------------------------------------------------------------------------

describe("resolveFileClassChain — a malformed FileClass says so, once", () => {
	afterEach(() => { vi.restoreAllMocks(); });

	const warnSpy = () => vi.spyOn(console, "warn").mockImplementation(() => {});

	it("warns, naming the FileClass, when its fields are not a list", () => {
		const warn = warnSpy();

		resolveFileClassChain("fc-warn-fields", makeLookup({ "fc-warn-fields": { fields: "nope" } }));

		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain("fc-warn-fields");
	});

	it("warns when the FileClass has no readable frontmatter", () => {
		const warn = warnSpy();

		resolveFileClassChain("fc-warn-missing", makeLookup({}));

		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain("fc-warn-missing");
	});

	it("does not warn again on a re-render of the same content", () => {
		const warn = warnSpy();
		const lookup = makeLookup({ "fc-warn-once": { fields: 1 } });

		resolveFileClassChain("fc-warn-once", lookup);
		resolveFileClassChain("fc-warn-once", makeLookup({ "fc-warn-once": { fields: 1 } }));

		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("warns again when the file changed and is still malformed", () => {
		const warn = warnSpy();

		resolveFileClassChain("fc-warn-changed", makeLookup({ "fc-warn-changed": { fields: 1 } }));
		resolveFileClassChain("fc-warn-changed", makeLookup({ "fc-warn-changed": { fields: 2 } }));

		expect(warn).toHaveBeenCalledTimes(2);
	});

	it("stays quiet for a well-formed FileClass", () => {
		const warn = warnSpy();

		resolveFileClassChain("fc-character", makeLookup({ "fc-character": FC_CHARACTER }));

		expect(warn).not.toHaveBeenCalled();
	});
});

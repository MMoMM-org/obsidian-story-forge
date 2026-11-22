/**
 * T2.1 — entityTags: the one entity-tag registry value (spec 011, ADR-55/57).
 * Pure data — no Obsidian instance required.
 */

import { describe, expect, it } from "vitest";
import {
	DEFAULT_ENTITY_TAGS,
	KIND_ORDER,
	kindOfTag,
	normalizeEntityTags,
	requireTagArgument,
	sameEntityTags,
	isFrontmatterTagKey,
	tagMatches,
	tagSuffix,
	type EntityTags,
} from "../../src/tags/entityTags";

const PRD_DEFAULTS: EntityTags = {
	character: "canon/character",
	location: "canon/location",
	object: "canon/object",
	lore: "canon/lore",
	scene: "manuscript/scene",
	plotline: "planning/plotline",
	book: "planning/book",
};

describe("DEFAULT_ENTITY_TAGS", () => {
	it("holds exactly the seven PRD default tags", () => {
		expect(DEFAULT_ENTITY_TAGS).toEqual(PRD_DEFAULTS);
	});

	it("is frozen so no consumer can corrupt the shared default", () => {
		expect(Object.isFrozen(DEFAULT_ENTITY_TAGS)).toBe(true);
	});
});

describe("KIND_ORDER", () => {
	it("lists the seven tag-carrying kinds in classification order", () => {
		expect(KIND_ORDER).toEqual(["character", "location", "object", "lore", "scene", "plotline", "book"]);
	});
});

describe("normalizeEntityTags", () => {
	it("returns the full default map for a non-object", () => {
		for (const raw of [undefined, null, "canon/character", 42, ["people"]]) {
			expect(normalizeEntityTags(raw)).toEqual(PRD_DEFAULTS);
		}
	});

	it("fills missing kinds from the defaults and keeps overrides", () => {
		expect(normalizeEntityTags({ character: "people" })).toEqual({ ...PRD_DEFAULTS, character: "people" });
	});

	it("drops unknown keys, including character-fantasy and unknown", () => {
		const result = normalizeEntityTags({ "character-fantasy": "fantasy", unknown: "x", villain: "y" });
		expect(Object.keys(result).sort()).toEqual([...KIND_ORDER].sort());
		expect(result).toEqual(PRD_DEFAULTS);
	});

	it("strips a leading '#'", () => {
		expect(normalizeEntityTags({ lore: "#world/lore", book: "##planning/novel" })).toEqual({
			...PRD_DEFAULTS,
			lore: "world/lore",
			book: "planning/novel",
		});
	});

	it("ignores non-string and empty values, keeping the default", () => {
		expect(normalizeEntityTags({ character: 7, location: null, object: ["x"], lore: "", scene: "#", plotline: "  " }))
			.toEqual(PRD_DEFAULTS);
	});

	it("returns a fresh object, never the default singleton", () => {
		expect(normalizeEntityTags(undefined)).not.toBe(DEFAULT_ENTITY_TAGS);
	});
});

describe("kindOfTag", () => {
	it("maps each default tag to its kind", () => {
		for (const kind of KIND_ORDER) {
			expect(kindOfTag(PRD_DEFAULTS[kind], PRD_DEFAULTS)).toBe(kind);
		}
	});

	it("matches case-insensitively in both directions", () => {
		expect(kindOfTag("Canon/Character", PRD_DEFAULTS)).toBe("character");
		expect(kindOfTag("people", { ...PRD_DEFAULTS, character: "People" })).toBe("character");
	});

	it("resolves fantasy characters through the character tag, never character-fantasy (F1-AC8)", () => {
		const custom = { ...PRD_DEFAULTS, character: "cast" };
		expect(kindOfTag("cast", custom)).toBe("character");
		expect(kindOfTag("canon/character", custom)).toBeNull();
		expect(kindOfTag("canon/character-fantasy", PRD_DEFAULTS)).toBeNull();
	});

	it("returns null for child tags, prefixes and unknown tags", () => {
		expect(kindOfTag("canon/character/villain", PRD_DEFAULTS)).toBeNull();
		expect(kindOfTag("canon", PRD_DEFAULTS)).toBeNull();
		expect(kindOfTag("planning/beat", PRD_DEFAULTS)).toBeNull();
	});
});

describe("tagMatches", () => {
	it("returns exact for the same tag, ignoring case", () => {
		expect(tagMatches("canon/character", "canon/character")).toBe("exact");
		expect(tagMatches("Canon/CHARACTER", "canon/character")).toBe("exact");
		expect(tagMatches("people", "People")).toBe("exact");
	});

	it("returns child for a nested tag below the entity tag, ignoring case", () => {
		expect(tagMatches("canon/character/villain", "canon/character")).toBe("child");
		expect(tagMatches("Canon/Character/Villain/old", "canon/character")).toBe("child");
		expect(tagMatches("people/villain", "People")).toBe("child");
	});

	it("never matches a tag that only shares a prefix without '/' (F3-AC8)", () => {
		expect(tagMatches("canon/characters", "canon/character")).toBeNull();
		expect(tagMatches("canon/character-fantasy", "canon/character")).toBeNull();
	});

	it("returns null for a parent or unrelated tag", () => {
		expect(tagMatches("canon", "canon/character")).toBeNull();
		expect(tagMatches("canon/location", "canon/character")).toBeNull();
	});
});

describe("tagSuffix", () => {
	it("returns an empty suffix for the same tag, ignoring case", () => {
		expect(tagSuffix("Canon/Character", "canon/character")).toBe("");
	});

	it("returns the child suffix as written, with its '/'", () => {
		expect(tagSuffix("Canon/Character/Villain/old", "canon/character")).toBe("/Villain/old");
	});

	it("returns null for a shared prefix, a parent or an unrelated tag", () => {
		expect(tagSuffix("canon/characters", "canon/character")).toBeNull();
		expect(tagSuffix("canon", "canon/character")).toBeNull();
		expect(tagSuffix("canon/location", "canon/character")).toBeNull();
	});

	// "İ" (1 code unit) lower-cases to "i̇" (2 code units): cutting at the old tag's length goes wrong.
	it("cuts after the matching prefix when lower-casing changes the length", () => {
		expect(tagSuffix("İstanbul/Old", "i\u0307stanbul")).toBe("/Old");
		expect(tagSuffix("i\u0307stanbul/old", "İstanbul")).toBe("/old");
	});
});

describe("sameEntityTags", () => {
	it("is true for two maps giving every kind the same tag", () => {
		expect(sameEntityTags(DEFAULT_ENTITY_TAGS, { ...PRD_DEFAULTS })).toBe(true);
	});

	it.each(KIND_ORDER)("is false when only %s differs", (kind) => {
		expect(sameEntityTags(DEFAULT_ENTITY_TAGS, { ...DEFAULT_ENTITY_TAGS, [kind]: "other" })).toBe(false);
	});
});

describe("isFrontmatterTagKey", () => {
	it("accepts tags and the legacy tag key in any casing", () => {
		for (const key of ["tags", "tag", "Tags", "TAG", "tAgS"]) expect(isFrontmatterTagKey(key)).toBe(true);
	});

	it("rejects keys that only contain or extend tags", () => {
		for (const key of ["tagline", "mytags", "tags2", " tags", "ta", ""]) expect(isFrontmatterTagKey(key)).toBe(false);
	});
});

describe("requireTagArgument", () => {
	it.each([
		["canon/character", "canon/character"],
		["  #canon/character ", "canon/character"],
		["##Cast", "Cast"],
	])("%j → %j", (raw, bare) => {
		expect(requireTagArgument(raw, "old", "caller")).toBe(bare);
	});

	it.each(["", "   ", "#", " ## "])("refuses %j, naming the caller and the role", (raw) => {
		expect(() => requireTagArgument(raw, "new", "renameTags")).toThrow("[StoryForge] renameTags: the new tag is empty.");
	});
});

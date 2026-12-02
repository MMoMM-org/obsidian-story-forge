/**
 * T2.2 — validateEntityTag: grammar and cross-kind rules for an entity tag
 * (spec 011, PRD F1-AC4..AC7). Refusal wording follows mockups.html E1c.
 * Pure data — no Obsidian instance required.
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";
import { validateEntityTag } from "../../src/tags/validateEntityTag";

const DEFAULTS: Readonly<EntityTags> = DEFAULT_ENTITY_TAGS;
const OVERLAP_HINT = "Choose a tag that is not a parent or child of another type's tag.";

function reasonOf(result: ReturnType<typeof validateEntityTag>): string {
	if (result.ok) throw new Error(`expected a refusal, got ok with ${result.tag}`);
	return result.reason;
}

describe("validateEntityTag — accepted values", () => {
	it("accepts a free tag and returns it", () => {
		expect(validateEntityTag("people", "character", DEFAULTS)).toEqual({ ok: true, tag: "people" });
	});

	it("strips one or more leading # signs", () => {
		expect(validateEntityTag("#people", "character", DEFAULTS)).toEqual({ ok: true, tag: "people" });
		expect(validateEntityTag("##cast/main", "character", DEFAULTS)).toEqual({ ok: true, tag: "cast/main" });
	});

	it("trims surrounding whitespace", () => {
		expect(validateEntityTag("  #people \t", "character", DEFAULTS)).toEqual({ ok: true, tag: "people" });
	});

	it("restores the kind's default when the value is empty after trimming", () => {
		const current = { ...DEFAULTS, lore: "world" };
		expect(validateEntityTag("   ", "lore", current)).toEqual({ ok: true, tag: "canon/lore" });
		expect(validateEntityTag("#", "scene", current)).toEqual({ ok: true, tag: "manuscript/scene" });
	});

	it("accepts the kind's unchanged tag without comparing it with itself, keeping its casing", () => {
		const current = { ...DEFAULTS, character: "Canon/Character" };
		expect(validateEntityTag("Canon/Character", "character", current))
			.toEqual({ ok: true, tag: "Canon/Character" });
	});

	it("keeps the writer's casing of a new tag", () => {
		expect(validateEntityTag("Cast/Main", "character", DEFAULTS)).toEqual({ ok: true, tag: "Cast/Main" });
	});

	it("accepts -, _, digits mixed with letters, and unicode letters", () => {
		expect(validateEntityTag("my-world_2/orte", "location", DEFAULTS).ok).toBe(true);
		expect(validateEntityTag("2024/plot", "plotline", DEFAULTS).ok).toBe(true);
		expect(validateEntityTag("Schauplätze/日本", "location", DEFAULTS).ok).toBe(true);
	});

	it("accepts a sibling that merely shares a prefix with another kind's tag", () => {
		expect(validateEntityTag("canon/characters", "lore", DEFAULTS).ok).toBe(true);
	});

	it("accepts a prefix of another kind's tag that is not a whole level", () => {
		expect(validateEntityTag("canon/char", "lore", DEFAULTS).ok).toBe(true);
		expect(validateEntityTag("manu", "lore", DEFAULTS).ok).toBe(true);
	});
});

describe("validateEntityTag — grammar refusals", () => {
	it("refuses spaces", () => {
		expect(reasonOf(validateEntityTag("main cast", "character", DEFAULTS)))
			.toBe("A tag cannot contain spaces. Use - or _ instead, or / for nesting.");
	});

	it("refuses a space left between # and the tag", () => {
		expect(reasonOf(validateEntityTag("# cast", "character", DEFAULTS)))
			.toBe("A tag cannot contain spaces. Use - or _ instead, or / for nesting.");
	});

	it.each([
		["cast.main", "."],
		["cast,main", ","],
		["who?", "?"],
		["a#b", "#"],
		["[cast]", "["],
		["cast&crew", "&"],
		["cast\u2014main", "\u2014"],
		["cast\u2e2amain", "\u2e2a"],
	])("refuses %s naming the offending character", (raw, char) => {
		expect(reasonOf(validateEntityTag(raw, "character", DEFAULTS))).toBe(`A tag cannot contain ${char}.`);
	});

	it("names the first offending character", () => {
		expect(reasonOf(validateEntityTag("a:b!c", "character", DEFAULTS))).toBe("A tag cannot contain :.");
	});

	it("refuses a tag of only digits, also across levels", () => {
		const reason = "A tag needs at least one letter; a tag of only digits is not allowed.";
		expect(reasonOf(validateEntityTag("1984", "book", DEFAULTS))).toBe(reason);
		expect(reasonOf(validateEntityTag("19/84", "book", DEFAULTS))).toBe(reason);
	});

	it("refuses a leading or trailing /", () => {
		const reason = "A tag cannot start or end with /.";
		expect(reasonOf(validateEntityTag("/cast", "character", DEFAULTS))).toBe(reason);
		expect(reasonOf(validateEntityTag("cast/", "character", DEFAULTS))).toBe(reason);
	});

	it("refuses an empty level", () => {
		expect(reasonOf(validateEntityTag("cast//main", "character", DEFAULTS)))
			.toBe("A tag cannot contain an empty level (//).");
	});
});

describe("validateEntityTag — refusals against other kinds", () => {
	it("refuses the tag another kind uses, naming that kind and its tag", () => {
		expect(reasonOf(validateEntityTag("canon/location", "character", DEFAULTS)))
			.toBe("Location already uses canon/location. Each type needs its own tag.");
	});

	it("compares with another kind's tag case-insensitively, quoting that tag as stored", () => {
		expect(reasonOf(validateEntityTag("CANON/LOCATION", "character", DEFAULTS)))
			.toBe("Location already uses canon/location. Each type needs its own tag.");
	});

	it("compares with the other kinds' current tags, not their defaults", () => {
		const current = { ...DEFAULTS, plotline: "arcs" };
		expect(reasonOf(validateEntityTag("Arcs", "book", current)))
			.toBe("Plotline already uses arcs. Each type needs its own tag.");
		expect(validateEntityTag("planning/plotline", "book", current).ok).toBe(true);
	});

	it("refuses a parent of one kind's tag, naming that kind", () => {
		expect(reasonOf(validateEntityTag("manuscript", "lore", DEFAULTS)))
			.toBe(`manuscript is a parent of the Scene tag. ${OVERLAP_HINT}`);
	});

	it("refuses a parent of two kinds' tags, joining them with and", () => {
		expect(reasonOf(validateEntityTag("planning", "scene", DEFAULTS)))
			.toBe(`planning is a parent of the Plotline and Book tags. ${OVERLAP_HINT}`);
	});

	it("lists every overlapping kind in kind order, excluding the kind itself", () => {
		expect(reasonOf(validateEntityTag("#canon", "object", DEFAULTS)))
			.toBe(`canon is a parent of the Character, Location and Lore tags. ${OVERLAP_HINT}`);
	});

	it("detects a parent case-insensitively", () => {
		expect(reasonOf(validateEntityTag("Manuscript", "lore", DEFAULTS)))
			.toBe(`Manuscript is a parent of the Scene tag. ${OVERLAP_HINT}`);
	});

	it("refuses a child of another kind's tag, naming that kind", () => {
		expect(reasonOf(validateEntityTag("Canon/Lore/magic", "object", DEFAULTS)))
			.toBe(`Canon/Lore/magic is a child of the Lore tag. ${OVERLAP_HINT}`);
	});

	it("refuses restoring a default that another kind currently uses, naming that kind", () => {
		const current = { ...DEFAULTS, lore: "manuscript/scene", scene: "chapters" };
		expect(reasonOf(validateEntityTag("", "scene", current)))
			.toBe("Lore already uses manuscript/scene. Each type needs its own tag.");
	});

	it("refuses restoring a default that is a parent or child of another kind's current tag", () => {
		const parentCase = { ...DEFAULTS, lore: "manuscript/scene/draft", scene: "chapters" };
		expect(reasonOf(validateEntityTag("#", "scene", parentCase)))
			.toBe(`manuscript/scene is a parent of the Lore tag. ${OVERLAP_HINT}`);
		const childCase = { ...DEFAULTS, lore: "manuscript", scene: "chapters" };
		expect(reasonOf(validateEntityTag("  ", "scene", childCase)))
			.toBe(`manuscript/scene is a child of the Lore tag. ${OVERLAP_HINT}`);
	});

	it("allows a child of the kind's own tag", () => {
		expect(validateEntityTag("canon/lore/magic", "lore", DEFAULTS).ok).toBe(true);
	});
});

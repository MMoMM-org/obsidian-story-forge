/**
 * Tests for the engine-free NoteContext guards (isEntityKind, isNoteContext)
 * and the tag→kind classifier (classifyEntityKind, spec 011 F2).
 * Pure data — no Obsidian instance required.
 */

import { describe, expect, it } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import {
	classifyEntityKind,
	isEntityKind,
	isNoteContext,
	TRACKED_ENTITY_KINDS,
	type NoteContext,
} from "../../src/scoping/NoteContext";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags } from "../../src/tags/entityTags";

/** The default map with one kind's tag replaced — a setting-only change. */
function withTag(kind: keyof EntityTags, tag: string): EntityTags {
	return { ...DEFAULT_ENTITY_TAGS, [kind]: tag };
}

describe("classifyEntityKind", () => {
	it("classifies every default tag as its kind", () => {
		for (const kind of KIND_ORDER) {
			expect(classifyEntityKind([DEFAULT_ENTITY_TAGS[kind]], undefined, DEFAULT_ENTITY_TAGS)).toBe(kind);
		}
	});

	it("classifies a note by the configured tag, case-insensitively (F2-AC1)", () => {
		const tags = withTag("character", "people");
		expect(classifyEntityKind(["People", "planning/beat"], undefined, tags)).toBe("character");
	});

	it("matches a configured tag stored with capitals against a lower-case note tag", () => {
		const tags = withTag("scene", "Story/Scene");
		expect(classifyEntityKind(["story/scene"], undefined, tags)).toBe("scene");
	});

	it("no longer classifies a note by the old default tag after a setting-only change (F2-AC6)", () => {
		const tags = withTag("character", "people");
		expect(classifyEntityKind(["canon/character"], undefined, tags)).toBe("unknown");
	});

	it("falls back to `type` when no configured tag matches (F2-AC4)", () => {
		const tags = withTag("character", "people");
		expect(classifyEntityKind(["canon/character"], "character", tags)).toBe("character");
		expect(classifyEntityKind([], "location", DEFAULT_ENTITY_TAGS)).toBe("location");
	});

	it("ignores a `type` that names no kind", () => {
		expect(classifyEntityKind([], "banana", DEFAULT_ENTITY_TAGS)).toBe("unknown");
		expect(classifyEntityKind([], 42, DEFAULT_ENTITY_TAGS)).toBe("unknown");
	});

	it("prefers a matching tag over a conflicting `type`", () => {
		expect(classifyEntityKind(["manuscript/scene"], "character", DEFAULT_ENTITY_TAGS)).toBe("scene");
	});

	it("does not classify by a child tag", () => {
		expect(classifyEntityKind(["canon/character/villain"], undefined, DEFAULT_ENTITY_TAGS)).toBe("unknown");
	});

	it("breaks a tie between kinds sharing a tag by KIND_ORDER", () => {
		const shared = { ...DEFAULT_ENTITY_TAGS, character: "shared", book: "shared" };
		expect(classifyEntityKind(["shared"], undefined, shared)).toBe("character");
	});

	it("picks the earlier kind in KIND_ORDER when a note carries two kinds' tags", () => {
		expect(classifyEntityKind(["planning/book", "canon/character"], undefined, DEFAULT_ENTITY_TAGS)).toBe("character");
	});

	it("classifies a fantasy character (type `character`) as a character, as today", () => {
		const tags = withTag("character", "people");
		expect(classifyEntityKind(["People"], "character", tags)).toBe("character");
		expect(classifyEntityKind(["canon/character"], "character", tags)).toBe("character");
	});
});

describe("TRACKED_ENTITY_KINDS", () => {
	it("lists the tag-carrying kinds in classification order", () => {
		expect(TRACKED_ENTITY_KINDS).toEqual(KIND_ORDER);
	});
});

describe("isEntityKind", () => {
	it("accepts every valid EntityKind", () => {
		for (const kind of [
			"character",
			"location",
			"object",
			"lore",
			"scene",
			"plotline",
			"book",
			"unknown",
		]) {
			expect(isEntityKind(kind)).toBe(true);
		}
	});

	it("rejects unknown strings and non-strings", () => {
		expect(isEntityKind("banana")).toBe(false);
		expect(isEntityKind("")).toBe(false);
		expect(isEntityKind(42)).toBe(false);
		expect(isEntityKind(null)).toBe(false);
		expect(isEntityKind(undefined)).toBe(false);
	});
});

describe("isNoteContext", () => {
	function validContext(): NoteContext {
		return {
			activeFile: createMockTFile({ path: "scene.md" }),
			activeKind: "scene",
			entities: [],
			backlinks: [],
			frontmatter: {},
			resolvedAt: 1234,
		};
	}

	it("returns true for a valid NoteContext (happy path)", () => {
		expect(isNoteContext(validContext())).toBe(true);
	});

	it("rejects a context with an invalid activeKind", () => {
		const ctx = { ...validContext(), activeKind: "banana" };
		expect(isNoteContext(ctx)).toBe(false);
	});

	it("rejects a context with a missing activeFile", () => {
		const ctx = { ...validContext(), activeFile: undefined };
		expect(isNoteContext(ctx)).toBe(false);
	});

	it("rejects non-object values", () => {
		expect(isNoteContext(null)).toBe(false);
		expect(isNoteContext("nope")).toBe(false);
		expect(isNoteContext(undefined)).toBe(false);
	});

	it("rejects a context with non-array entities/backlinks or bad resolvedAt", () => {
		expect(isNoteContext({ ...validContext(), entities: "no" })).toBe(false);
		expect(isNoteContext({ ...validContext(), backlinks: null })).toBe(false);
		expect(isNoteContext({ ...validContext(), resolvedAt: "soon" })).toBe(
			false,
		);
	});

	it("rejects a context with a null or non-object frontmatter", () => {
		expect(isNoteContext({ ...validContext(), frontmatter: null })).toBe(false);
		expect(isNoteContext({ ...validContext(), frontmatter: "not-an-object" })).toBe(false);
	});
});

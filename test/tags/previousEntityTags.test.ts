/**
 * previousEntityTags — the tag each kind had before its last change, and the notes still carrying
 * it (spec 011 T8.4, mockup E1b, PRD F3-AC3, SDD Error Handling "Interruption").
 *
 * The record is operational state (CLAUDE.md: the plugin directory is fine), kept so the "still
 * carry" line survives a restart and an interrupted rename. The count runs the real
 * `findTagOccurrences` over the mock vault and metadata cache.
 */
import { describe, expect, it, vi } from "vitest";
import { App, createMockTFile, type CachedMetadata, type TFile } from "obsidian";
import { EntityTagRegistry } from "../../src/tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";
import {
	countStillCarrying,
	normalizePreviousEntityTags,
	recordPreviousEntityTags,
	staleEntityTag,
	trackPreviousEntityTags,
} from "../../src/tags/previousEntityTags";
import type { ViewRecord } from "../../src/store/types";
import { defaultSurfaces } from "../../src/store/types";

const OLD = DEFAULT_ENTITY_TAGS.character;
const NOW: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "people" };

describe("normalizePreviousEntityTags", () => {
	it("keeps a clean tag per known kind, strips '#', drops the rest", () => {
		expect(normalizePreviousEntityTags({ character: " #canon/character ", scene: "", lore: 7, unknown: "x" }))
			.toEqual({ character: "canon/character" });
	});

	it("is empty for anything that is not an object", () => {
		expect(normalizePreviousEntityTags(null)).toEqual({});
		expect(normalizePreviousEntityTags("canon")).toEqual({});
	});
});

describe("recordPreviousEntityTags", () => {
	it("records the tag before the change for every kind that changed, and keeps the others", () => {
		const prev = { ...DEFAULT_ENTITY_TAGS };
		const next = { ...DEFAULT_ENTITY_TAGS, character: "people", scene: "story/scene" };
		expect(recordPreviousEntityTags({ lore: "old/lore" }, next, prev))
			.toEqual({ lore: "old/lore", character: OLD, scene: DEFAULT_ENTITY_TAGS.scene });
	});

	it("overwrites an older record of the same kind", () => {
		const prev = { ...DEFAULT_ENTITY_TAGS, character: "people" };
		const next = { ...DEFAULT_ENTITY_TAGS, character: "cast" };
		expect(recordPreviousEntityTags({ character: OLD }, next, prev)).toEqual({ character: "people" });
	});
});

describe("trackPreviousEntityTags", () => {
	it("saves the tag a kind had before each registry change, and stops when unsubscribed", async () => {
		let stored: unknown = {};
		const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
		let previous: unknown = {};
		const save = vi.fn(async (p: Partial<EntityTags>) => { previous = p; });
		const off = trackPreviousEntityTags(registry, { read: () => previous, save });

		await registry.set(NOW);
		expect(save).toHaveBeenCalledTimes(1);
		expect(previous).toEqual({ character: OLD });

		off();
		await registry.set({ ...NOW, character: "cast" });
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("a save that fails is logged with console.debug, not thrown", async () => {
		let stored: unknown = {};
		const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
		const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		trackPreviousEntityTags(registry, { read: () => ({}), save: async () => { throw new Error("disk full"); } });
		await registry.set(NOW);
		await vi.waitFor(() => expect(debug).toHaveBeenCalled());
		debug.mockRestore();
	});
});

describe("staleEntityTag", () => {
	it("is the kind's previous tag when it no longer names any type", () => {
		expect(staleEntityTag("character", { character: OLD }, NOW)).toBe(OLD);
	});

	it("is null when the kind has no previous tag", () => {
		expect(staleEntityTag("location", { character: OLD }, NOW)).toBeNull();
	});

	it("is null when the previous tag is the tag in force, in any case", () => {
		expect(staleEntityTag("character", { character: "PEOPLE" }, NOW)).toBeNull();
	});

	it("is null when another type now uses the previous tag (its notes are tracked again)", () => {
		const now = { ...NOW, location: OLD };
		expect(staleEntityTag("character", { character: OLD }, now)).toBeNull();
	});

	it("is null when the previous tag is a parent or a child of a tag in force", () => {
		expect(staleEntityTag("character", { character: "canon" }, NOW)).toBeNull();
		expect(staleEntityTag("character", { character: "people/hero" }, NOW)).toBeNull();
	});
});

// --- the count -----------------------------------------------------------------

interface NoteFixture { path: string; tags: readonly string[] }

function vault(notes: readonly NoteFixture[]): App {
	const app = new App();
	const caches = new Map<string, CachedMetadata>(notes.map((n) => [n.path, { frontmatter: { tags: [...n.tags] } }]));
	vi.mocked(app.vault.getMarkdownFiles).mockImplementation(() => notes.map((n) => createMockTFile({ path: n.path })));
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((file: TFile) => caches.get(file.path) ?? null);
	return app;
}

function install(source: string): ViewRecord {
	return {
		provenance: "curated", catalogId: "chars", enabled: true, okayed: null, source, engine: "bases",
		command: false, kind: "collection", surfaces: defaultSurfaces("bases"),
	};
}

describe("countStillCarrying", () => {
	const notes: NoteFixture[] = [
		{ path: "Mara.md", tags: [OLD] },
		{ path: "Tom.md", tags: [`${OLD}/villain`] },
		{ path: "Ann.md", tags: ["people"] },
		{ path: "Meta/fc-character.md", tags: [OLD] },
		{ path: "Meta/Characters.base.md", tags: [OLD] },
	];
	const deps = (previous: Partial<EntityTags>) => ({
		tags: () => NOW,
		previous: () => previous,
		artifactRecords: () => ({ "fileclasses/fc-character.md": { path: "Meta/fc-character.md" } }),
		views: async () => ({ chars: install("Meta/Characters.base.md") }),
	});

	it("counts the notes still carrying the previous tag or a child, leaving out managed files", async () => {
		const app = vault(notes);
		expect(await countStillCarrying(app, "character", deps({ character: OLD }))).toEqual({ tag: OLD, count: 2 });
	});

	it("is null when there is no stale previous tag, without scanning", async () => {
		const app = vault(notes);
		expect(await countStillCarrying(app, "character", deps({}))).toBeNull();
		expect(app.vault.getMarkdownFiles).not.toHaveBeenCalled();
	});

	it("is a zero count when no note carries the previous tag any more", async () => {
		const app = vault([{ path: "Ann.md", tags: ["people"] }]);
		expect(await countStillCarrying(app, "character", deps({ character: OLD }))).toEqual({ tag: OLD, count: 0 });
	});
});

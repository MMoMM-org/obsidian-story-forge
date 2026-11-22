/**
 * wireLibrary — an entity tag change is a Library change (spec 011, T3.4).
 *
 * A built-in collection's tag is its kind's entity tag (ADR-56). When the registry changes, the
 * Library re-reads its rows so the built-ins carry the new tag, then fires its change signal:
 * the one signal every view already follows, so one registry change reaches each view once.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-3.md — T3.4
 * @ref PRD/F2-AC5
 */
import { describe, expect, it, vi } from "vitest";
import { App, Plugin } from "obsidian";
import { wireLibrary, type LibraryHost } from "library/wireLibrary";
import { ViewStore } from "store/ViewStore";
import type { PluginDataPort, StoryForgeData } from "store/types";
import { DEFAULT_SETTINGS, normalizeSettings } from "types/index";
import { EntityTagRegistry, type EntityTagSource } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setTimeout(r, 0)); };

interface World {
	readonly host: Plugin & LibraryHost;
	readonly tags: EntityTagRegistry;
	/** Registry listeners the Library holds right now. */
	readonly listening: { count: number };
	readonly source: EntityTagSource;
}

function makeWorld(): World {
	let stored: unknown = {};
	const tags = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	const listening = { count: 0 };
	const source: EntityTagSource = {
		current: () => tags.current(),
		onChange: (l) => {
			listening.count++;
			const off = tags.onChange(l);
			return () => { listening.count--; off(); };
		},
	};
	const host = Object.assign(new Plugin(new App()), { settings: normalizeSettings({}), saveSettings: async (): Promise<void> => {} });
	return { host, tags, listening, source };
}

async function wire(w: World) {
	let data: StoryForgeData = { views: {}, settings: { ...DEFAULT_SETTINGS } };
	const port: PluginDataPort = { load: async () => structuredClone(data), save: async (d) => { data = structuredClone(d as StoryForgeData); } };
	return wireLibrary(w.host, new ViewStore(port), w.source);
}

const tagOf = (rows: ReadonlyArray<{ id: string; tag: string }>, id: string): string | undefined => rows.find((r) => r.id === id)?.tag;

describe("wireLibrary — an entity tag change", () => {
	it("re-derives the built-in rows from the new tags, then fires the change signal once", async () => {
		const w = makeWorld();
		const library = await wire(w);
		const changed = vi.fn();
		library.onChange(changed);
		expect(tagOf(library.snapshot(), "character")).toBe(DEFAULT_ENTITY_TAGS.character);

		await w.tags.set({ ...DEFAULT_ENTITY_TAGS, character: "cast" });
		await settle();

		expect(tagOf(library.snapshot(), "character")).toBe("cast");
		expect(tagOf(library.builtIns(), "character")).toBe("cast");
		expect(changed).toHaveBeenCalledTimes(1);
	});

	it("listens to the registry while loaded and lets go on unload", async () => {
		const w = makeWorld();
		const library = await wire(w);
		expect(w.listening.count).toBe(1);

		w.host._runCleanup();
		expect(w.listening.count).toBe(0);
		await w.tags.set({ ...DEFAULT_ENTITY_TAGS, character: "cast" });
		await settle();
		expect(tagOf(library.snapshot(), "character")).toBe(DEFAULT_ENTITY_TAGS.character);
	});
});

/**
 * T2.3 — EntityTagRegistry: the one entity-tag source per plugin load (spec 011, ADR-55).
 * The registry reads the stored (partial) overrides live and writes only overrides back.
 */

import { describe, expect, it, vi } from "vitest";
import { EntityTagRegistry, type EntityTagStore } from "../../src/tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags } from "../../src/tags/entityTags";
import type { EntityTagOverrides } from "../../src/tags/entityTagOverrides";

interface Harness {
	registry: EntityTagRegistry;
	save: ReturnType<typeof vi.fn<(o: EntityTagOverrides) => Promise<void>>>;
	stored: () => unknown;
}

function makeHarness(initial: unknown = {}): Harness {
	let stored: unknown = initial;
	const save = vi.fn(async (o: EntityTagOverrides) => { stored = o; });
	const port: EntityTagStore = { read: () => stored, save };
	return { registry: new EntityTagRegistry(port), save, stored: () => stored };
}

const withTag = (kind: keyof EntityTags, tag: string): EntityTags => ({ ...DEFAULT_ENTITY_TAGS, [kind]: tag });

describe("EntityTagRegistry.current", () => {
	it("always has the seven kinds, defaults when nothing is stored", () => {
		const { registry } = makeHarness();
		expect(Object.keys(registry.current()).sort()).toEqual([...KIND_ORDER].sort());
		expect(registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
	});

	it("fills the stored overrides into the defaults, and reads them live", () => {
		let stored: unknown = { character: "people" };
		const registry = new EntityTagRegistry({ read: () => stored, save: async () => {} });
		expect(registry.current()).toEqual(withTag("character", "people"));
		stored = { lore: "world" };
		expect(registry.current()).toEqual(withTag("lore", "world"));
	});

	it("returns a fresh object, so a caller cannot corrupt the registry", () => {
		const { registry } = makeHarness();
		registry.current().character = "broken";
		expect(registry.current().character).toBe("canon/character");
	});
});

describe("EntityTagRegistry.set", () => {
	it("normalises, saves only the overrides, once", async () => {
		const h = makeHarness();
		await h.registry.set({ ...withTag("character", "#people"), scene: " story/scene " });
		expect(h.save).toHaveBeenCalledTimes(1);
		expect(h.stored()).toEqual({ character: "people", scene: "story/scene" });
		expect(h.registry.current()).toEqual({ ...withTag("character", "people"), scene: "story/scene" });
	});

	it("restoring a default removes its override", async () => {
		const h = makeHarness({ character: "people", lore: "world" });
		await h.registry.set(withTag("lore", "world"));
		expect(h.stored()).toEqual({ lore: "world" });
	});

	it("notifies each listener once with (next, prev)", async () => {
		const h = makeHarness({ lore: "world" });
		const a = vi.fn();
		const b = vi.fn();
		h.registry.onChange(a);
		h.registry.onChange(b);
		await h.registry.set(withTag("character", "people"));
		const next = withTag("character", "people");
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith(next, withTag("lore", "world"));
		expect(b).toHaveBeenCalledWith(next, withTag("lore", "world"));
	});

	it("notifies after the save, so a listener reads the new map", async () => {
		const h = makeHarness();
		let seen: EntityTags | null = null;
		h.registry.onChange(() => { seen = h.registry.current(); });
		await h.registry.set(withTag("object", "item"));
		expect(seen).toEqual(withTag("object", "item"));
	});

	it("a no-op set neither saves nor notifies", async () => {
		const h = makeHarness({ character: "people" });
		const listener = vi.fn();
		h.registry.onChange(listener);
		await h.registry.set(withTag("character", "#people"));
		expect(h.save).not.toHaveBeenCalled();
		expect(listener).not.toHaveBeenCalled();
	});

	it("a change of casing alone is a change (written tags keep the writer's casing, ADR-57)", async () => {
		const h = makeHarness();
		const listener = vi.fn();
		h.registry.onChange(listener);
		await h.registry.set(withTag("character", "Canon/Character"));
		expect(h.stored()).toEqual({ character: "Canon/Character" });
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("does not notify when the save fails, and rejects with the save error", async () => {
		const registry = new EntityTagRegistry({ read: () => ({}), save: async () => { throw new Error("disk full"); } });
		const listener = vi.fn();
		registry.onChange(listener);
		await expect(registry.set(withTag("character", "people"))).rejects.toThrow("disk full");
		expect(listener).not.toHaveBeenCalled();
	});
});

describe("EntityTagRegistry.onChange", () => {
	it("the returned function unsubscribes that listener only", async () => {
		const h = makeHarness();
		const gone = vi.fn();
		const kept = vi.fn();
		const off = h.registry.onChange(gone);
		h.registry.onChange(kept);
		off();
		await h.registry.set(withTag("character", "people"));
		expect(gone).not.toHaveBeenCalled();
		expect(kept).toHaveBeenCalledTimes(1);
	});

	it("a throwing listener does not stop the others, nor fail the set", async () => {
		const h = makeHarness();
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const after = vi.fn();
		h.registry.onChange(() => { throw new Error("boom"); });
		h.registry.onChange(after);
		await expect(h.registry.set(withTag("character", "people"))).resolves.toBeUndefined();
		expect(after).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it("gives each listener its own copies, so one listener cannot corrupt another's (next, prev)", async () => {
		const h = makeHarness({ lore: "world" });
		h.registry.onChange((next, prev) => { next.character = "broken"; prev.lore = "broken"; });
		const after = vi.fn();
		h.registry.onChange(after);
		await h.registry.set(withTag("character", "people"));
		expect(after).toHaveBeenCalledWith(withTag("character", "people"), withTag("lore", "world"));
		expect(h.registry.current()).toEqual(withTag("character", "people"));
	});

	it("a listener changing the subscriptions mid-notify affects only the next change", async () => {
		const h = makeHarness();
		const late = vi.fn();
		const first = vi.fn(() => { off(); h.registry.onChange(late); });
		const off = h.registry.onChange(first);
		const second = vi.fn();
		h.registry.onChange(second);
		await h.registry.set(withTag("character", "people"));
		expect(first).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledTimes(1);
		expect(late).not.toHaveBeenCalled();
		await h.registry.set(withTag("character", "cast"));
		expect(first).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledTimes(2);
		expect(late).toHaveBeenCalledTimes(1);
	});
});

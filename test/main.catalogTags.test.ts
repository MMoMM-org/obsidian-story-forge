/**
 * main.catalogTags.test.ts — spec 011 T5.2 (ADR-60)
 *
 * The production wiring: the catalog browser's CatalogService reads the entity
 * tags in force from the plugin's registry, so an install resolves with them.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { StoryForgeData } from "store/types";
import type { CatalogServiceDeps } from "catalog/CatalogService";

const serviceDeps = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("catalog/CatalogService", async (importOriginal) => {
	const actual = await importOriginal<typeof import("catalog/CatalogService")>();
	class CapturingCatalogService extends actual.CatalogService {
		constructor(...args: ConstructorParameters<typeof actual.CatalogService>) {
			super(...args);
			serviceDeps.calls.push(args[1]);
		}
	}
	return { ...actual, CatalogService: CapturingCatalogService };
});

type Plugin = InstanceType<typeof import("main").default>;

async function makePlugin(): Promise<Plugin> {
	const { default: StoryForgePlugin } = await import("main");
	const app = new App();
	app.workspace.getActiveFile = vi.fn(() => null);
	const plugin = new StoryForgePlugin(app) as Plugin;
	let data: StoryForgeData = {} as StoryForgeData;
	plugin.loadData.mockImplementation(async () => structuredClone(data));
	plugin.saveData.mockImplementation(async (d: unknown) => { data = structuredClone(d as StoryForgeData); });
	await plugin.onload();
	return plugin;
}

afterEach(() => {
	document.body.innerHTML = "";
	serviceDeps.calls.length = 0;
});

describe("main.ts — the catalog installs with the entity tags in force", () => {
	it("gives the catalog service the registry's current tags, read live", async () => {
		const plugin = await makePlugin();
		plugin._commands.get("story-forge:browse-official")?.callback?.();
		const deps = serviceDeps.calls.at(-1) as CatalogServiceDeps | undefined;
		expect(deps?.tags?.()).toEqual(DEFAULT_ENTITY_TAGS);
		await plugin.entityTags.set({ ...DEFAULT_ENTITY_TAGS, character: "people" });
		expect(deps?.tags?.()).toEqual({ ...DEFAULT_ENTITY_TAGS, character: "people" });
	});
});

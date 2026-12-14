/**
 * main.sectionSources.test.ts — plugin load never waits on a hanging view-record read for the
 * Codex sections (spec 016 T3.5). The sections plan from an empty snapshot until the read lands.
 */
import { describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import type { SectionSourcesWiring } from "sections/sectionSources";
import type { ViewRecord } from "store/types";

const hanging = vi.hoisted(() => ({
	release: (_v: Record<string, unknown>) => {},
	wired: null as SectionSourcesWiring | null,
}));

vi.mock("bases/BasesAdapter", () => ({
	registerCodexView: vi.fn(() => false),
	isBasesAvailable: vi.fn(() => false),
	getBasesCapability: vi.fn(() => "disabled"),
}));

// Only the sections' own read hangs; every other store read main.ts awaits stays real.
vi.mock("sections/sectionSources", async (importOriginal) => {
	const actual = await importOriginal<typeof import("sections/sectionSources")>();
	return {
		...actual,
		wireSectionSources: (...args: Parameters<typeof actual.wireSectionSources>): SectionSourcesWiring => {
			const [store, settings, artifacts] = args;
			const read = new Promise<Record<string, ViewRecord>>((r) => {
				hanging.release = r as (v: Record<string, unknown>) => void;
			});
			const wired = actual.wireSectionSources(
				{ getViews: () => read, subscribe: (cb) => store.subscribe(cb) },
				settings,
				artifacts,
				{ readyTimeoutMs: 20 },
			);
			hanging.wired = wired;
			return wired;
		},
	};
});

describe("StoryForgePlugin.onload — Codex section sources", () => {
	it("completes while the first view-record read hangs, and the snapshot fills once it lands", async () => {
		const { default: StoryForgePlugin } = await import("main");
		const plugin = new StoryForgePlugin(new App());

		const loaded = await Promise.race([
			plugin.onload().then(() => "loaded"),
			new Promise((r) => { setTimeout(() => { r("hung"); }, 2000); }),
		]);

		expect(loaded).toBe("loaded");
		expect(hanging.wired?.sources.views()).toEqual({});

		hanging.release({ late: { kind: "section", source: "late.md" } });
		await new Promise((r) => { setTimeout(r, 0); });
		expect(Object.keys(hanging.wired?.sources.views() ?? {})).toEqual(["late"]);
	});
});

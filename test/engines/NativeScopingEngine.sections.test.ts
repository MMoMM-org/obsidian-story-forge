/**
 * NativeScopingEngine — Codex kind sections wiring (spec 016 T3.5, SDD/ADR-6).
 *
 * With section sources the engine wires `kindSections`; a view section's result lands only while
 * the render it belongs to is current: the host's `isCurrent`, and no newer render or teardown.
 */
import { describe, expect, it, vi } from "vitest";
import { App, augmentEl, createMockDataviewApi, createMockTFile, wireDataviewApi } from "../__mocks__/obsidian";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import type { SectionSources } from "sections/sectionSources";
import type { NoteContext } from "scoping/NoteContext";
import type { DataviewQueryResult, DataviewResult } from "types/dataview";
import { DEFAULT_ARTIFACT_FOLDERS } from "artifacts/artifactTypes";
import { DEFAULT_SETTINGS } from "types/index";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";

const VIEW_PATH = "00 Meta/Sections/scenes-here.md";
const subject = createMockTFile({ basename: "Old Harbour", path: "Places/Old Harbour.md" });
const viewNote = createMockTFile({ basename: "scenes-here", path: VIEW_PATH });
const ctx: NoteContext = { activeFile: subject, activeKind: "location", entities: [], backlinks: [], frontmatter: {}, resolvedAt: 0 };

const SOURCES: SectionSources = {
	settings: () => DEFAULT_SETTINGS,
	views: () => ({}),
	artifacts: () => ({
		"section/scenes-here": { path: VIEW_PATH, sourceChecksum: "", instanceChecksum: "", params: DEFAULT_ARTIFACT_FOLDERS, pluginVersion: "0", tags: DEFAULT_ENTITY_TAGS },
	}),
};

type QueryResult = DataviewResult<DataviewQueryResult, string>;

function setup(): { engine: NativeScopingEngine; release: () => void } {
	const app = new App();
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => (p === VIEW_PATH ? viewNote : null));
	vi.mocked(app.vault.read).mockResolvedValue("```dataview\nLIST FROM #manuscript/scene\n```\n");
	const dv = createMockDataviewApi();
	let release: () => void = () => {};
	vi.mocked(dv.query).mockImplementation(() => new Promise<QueryResult>((resolve) => {
		release = () => { resolve({ successful: true, value: { type: "list", values: [dv.link("Scenes/Night Watch.md")] } }); };
	}));
	wireDataviewApi(app, dv);
	return { engine: new NativeScopingEngine(app, undefined, undefined, SOURCES), release: () => { release(); } };
}

const settle = async (): Promise<void> => { await new Promise((r) => setTimeout(r, 0)); };
const rows = (el: HTMLElement): number => el.querySelectorAll('[data-sf-link="Scenes/Night Watch.md"]').length;

describe("NativeScopingEngine — Codex sections", () => {
	it("fills the view section while the render is current", async () => {
		const { engine, release } = setup();
		const el = augmentEl(document.createElement("div"));
		await engine.render(null, ctx, el, { isCurrent: () => true });
		await settle();
		release();
		await settle();
		expect(rows(el)).toBe(1);
	});

	it("drops the result once the host's isCurrent turns false", async () => {
		const { engine, release } = setup();
		const el = augmentEl(document.createElement("div"));
		let current = true;
		await engine.render(null, ctx, el, { isCurrent: () => current });
		await settle();
		current = false;
		release();
		await settle();
		expect(rows(el)).toBe(0);
		expect(el.querySelector('.sf-sec-body[aria-busy="true"]')).not.toBeNull();
	});

	it("drops the result after a teardown", async () => {
		const { engine, release } = setup();
		const el = augmentEl(document.createElement("div"));
		const kept = augmentEl(document.createElement("div"));
		await engine.render(null, ctx, el);
		await settle();
		// Keep the slot attached elsewhere, so only the generation can stop the fill.
		kept.append(...Array.from(el.childNodes));
		engine.teardown();
		release();
		await settle();
		expect(rows(kept)).toBe(0);
	});

	it("reads the installed note's sf-empty for a built-in: hide drops the empty section, text replaces the native one (C4a/C4b)", async () => {
		const draw = async (sfEmpty: string): Promise<HTMLElement> => {
			const app = new App();
			vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => (p === VIEW_PATH ? viewNote : null));
			vi.mocked(app.vault.read).mockResolvedValue("```dataview\nLIST FROM #manuscript/scene\n```\n");
			vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => (f === viewNote ? { frontmatter: { "sf-empty": sfEmpty } } : null));
			const dv = createMockDataviewApi();
			vi.mocked(dv.query).mockResolvedValue({ successful: true, value: { type: "list", values: [] } });
			wireDataviewApi(app, dv);
			const el = augmentEl(document.createElement("div"));
			await new NativeScopingEngine(app, undefined, undefined, SOURCES).render(null, ctx, el, { isCurrent: () => true });
			await settle();
			await settle();
			return el;
		};
		const label = (el: HTMLElement): string[] => [...el.querySelectorAll(".sf-sec-label")].map((n) => n.textContent ?? "");
		expect(label(await draw("hide"))).not.toContain("Scenes here");
		const own = await draw("Not woven in yet.");
		expect(label(own)).toContain("Scenes here");
		expect(own.textContent).toContain("Not woven in yet.");
		expect(own.textContent).not.toContain("No scenes here yet.");
	});

	it("without section sources draws the native section inline (no hook)", async () => {
		const app = new App();
		const engine = new NativeScopingEngine(app);
		const el = augmentEl(document.createElement("div"));
		await engine.render(null, ctx, el);
		expect(engine._lastDeps?.kindSections).toBeUndefined();
		const labels = [...el.querySelectorAll(".sf-sec-label")].map((n) => n.textContent);
		expect(labels).toContain("Scenes here");
	});

	it("links the Dataview hint to the Library when given a way to open it (T4.2, P6)", async () => {
		const app = new App();
		const openSections = vi.fn();
		const sources: SectionSources = {
			...SOURCES,
			views: () => ({
				"events-here": {
					provenance: "imported", enabled: true, okayed: null, source: "Notes/Views/events-here.md", engine: "dataview-dql",
					command: false, kind: "section", sectionKinds: ["location"], sectionEmpty: "native", surfaces: { anvil: false, workbench: false },
				},
			}),
		};
		const engine = new NativeScopingEngine(app, undefined, undefined, sources, openSections);
		const el = augmentEl(document.createElement("div"));
		await engine.render(null, ctx, el);
		const link = el.querySelector<HTMLButtonElement>(".sf-dv-hint button");
		expect(link?.textContent).toBe("Sections in the Library…");
		link?.click();
		expect(openSections).toHaveBeenCalledTimes(1);
	});
});

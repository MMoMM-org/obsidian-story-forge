/**
 * AnvilView — scenes picked by the configured scene tag (spec 011, T3.2).
 *
 * The Anvil's Timeline, Board, Plotlines and Plotgrid select notes through `resolveWorkspaceScope` /
 * `resolvePlotlineScope`. With `settings.getEntityTags` returning a renamed scene and
 * plotline tag, notes carrying only the renamed tags (no frontmatter `type`) must show;
 * under the shipped defaults they must not. The getter is read per render.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-3.md — T3.2
 * @ref PRD/F2-AC3
 */

import { describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";

const RENAMED: EntityTags = { ...DEFAULT_ENTITY_TAGS, scene: "draft/scene", plotline: "draft/arc" };

const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const arc = createMockTFile({ basename: "The Dying Light", path: "20 Planning/The Dying Light.md" });
/** Tagged with the renamed plotline tag but referenced by no scene: its column comes only from the scope. */
const orphan = createMockTFile({ basename: "Orphan Arc", path: "20 Planning/Orphan Arc.md" });
const s1 = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
const s2 = createMockTFile({ basename: "Scene 2", path: "10 Manuscript/WoM/Scene 2.md" });

function sceneCache(): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#Draft/Scene")],
		frontmatter: { act: 1, order: 1, status: "draft", when: "Night 1" },
		frontmatterLinks: [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("plotlines.0", "The Dying Light"),
		],
	});
}

function makeFixture(): App {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>([
		[book, createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")] })],
		[arc, createMockCachedMetadata({ tags: [createMockTagCache("#draft/arc")] })],
		[orphan, createMockCachedMetadata({ tags: [createMockTagCache("#DRAFT/ARC")] })],
		[s1, sceneCache()],
		[s2, sceneCache()],
	]);
	const byLink = new Map<string, TFile>([["Wardens of Moonharbor", book], ["The Dying Light", arc]]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation(
		(p) => [book, arc, orphan, s1, s2].find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, arc, orphan, s1, s2]);
	const links = { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 };
	app.metadataCache.resolvedLinks = { [s1.path]: links, [s2.path]: links };
	app.workspace.getActiveFile = vi.fn(() => book);
	return app;
}

function makeView(app: App, getEntityTags?: () => Readonly<EntityTags>): AnvilView {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = app;
	return new AnvilView(leaf, { drill: vi.fn(), settings: { getLinkClickAction: () => "drill", getEntityTags } });
}

function body(view: AnvilView): HTMLElement {
	return view.contentEl.querySelector(".sf-ws-body") as HTMLElement;
}

describe("AnvilView — configured entity tags", () => {
	it("Timeline: picks scenes by the configured scene tag", async () => {
		const view = makeView(makeFixture(), () => RENAMED);
		await view.onOpen();
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(2);
	});

	it("Timeline: under the default tags the renamed-tag notes are not scenes", async () => {
		const view = makeView(makeFixture());
		await view.onOpen();
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(0);
	});

	it("Plotgrid: plotline columns come from the configured plotline tag", async () => {
		const view = makeView(makeFixture(), () => RENAMED);
		await view.onOpen();
		view.setLayout("plotgrid");
		expect(body(view).querySelector('[data-sf-plotline-col="Orphan Arc"]')).not.toBeNull();
	});

	it("Board: the scene cards are the notes with the configured scene tag", async () => {
		const view = makeView(makeFixture(), () => RENAMED);
		await view.onOpen();
		view.setLayout("kanban");
		const cards = [...body(view).querySelectorAll(".sf-kb-card")].map((c) => c.getAttribute("data-sf-card-path"));
		expect(cards).toEqual([s1.path, s2.path]);
	});

	it("Board: under the default tags the renamed-tag notes are not scenes", async () => {
		const view = makeView(makeFixture());
		await view.onOpen();
		view.setLayout("kanban");
		// No scene in scope: the empty-state line, not empty columns (spec 019, decided 2026-12-18).
		expect(body(view).querySelector(".sf-kb-board")).toBeNull();
		expect(body(view).querySelector(".sf-emptyline")?.textContent).toBe("No scenes in scope.");
		expect(body(view).querySelectorAll(".sf-kb-card")).toHaveLength(0);
	});

	it("Plotlines: the configured-tag scenes are grouped under their plotline", async () => {
		const view = makeView(makeFixture(), () => RENAMED);
		await view.onOpen();
		view.setLayout("plotlines");
		const head = body(view).querySelector('[data-sf-group-key] .sf-sec-label');
		expect(head?.textContent).toBe("The Dying Light");
		const rows = [...body(view).querySelectorAll(".sf-pl-row [data-sf-link]")].map((r) => r.getAttribute("data-sf-link"));
		expect(rows).toEqual([s1.path, s2.path]);
	});

	it("Plotlines: under the default tags there are no scenes to group", async () => {
		const view = makeView(makeFixture());
		await view.onOpen();
		view.setLayout("plotlines");
		expect(body(view).querySelectorAll(".sf-pl-row")).toHaveLength(0);
		expect(body(view).textContent).toContain("No scenes to group.");
	});
});

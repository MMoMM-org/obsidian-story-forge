/**
 * AnvilView.excludedFolders.test.ts — code-review fix (spec 008-codex-surface, T3.5).
 *
 * Regression coverage for the `getFolderScope` seam (was `getExcludedFolders`): AnvilView reads the getter on
 * every render and threads it into both `resolveWorkspaceScope` (Timeline) and
 * `resolvePlotlineScope` (Plotgrid). Before this test, nothing asserted that the
 * argument actually reaches those calls — reverting `AnvilView.ts` to
 * `resolveWorkspaceScope(this.app, f)` (dropping the third argument) would pass every
 * other suite.
 *
 * The fixture places a scene and a plotline under "99 Archive", a folder NOT covered by
 * the shipped default (`DEFAULT_EXCLUDED_FOLDERS = ["00 Meta"]`). A view constructed
 * with the default getter must still include them; a view constructed with a custom
 * `getFolderScope` excluding `99 Archive` (or including only the other folders) must drop them. Only threading the
 * live getter through to the resolve calls can produce that difference.
 *
 * @ref docs/XDD/specs/008-codex-surface/plan/phase-3.md §T3.5
 * @ref src/scoping/workspaceScope.ts — resolveWorkspaceScope / resolvePlotlineScope
 * @ref src/anvil/AnvilView.ts:125,297,331 — the getFolderScope seam
 * @ref docs/XDD/specs/015-folder-scope/plan/phase-2.md §T2.1
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import type { FolderScope } from "scoping/folderScope";

const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const plKept = createMockTFile({ basename: "The Dying Light", path: "20 Planning/The Dying Light.md" });
const plArchived = createMockTFile({ basename: "Archived Plot", path: "99 Archive/Archived Plot.md" });
const sKept = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
const sArchived = createMockTFile({ basename: "Scene 2", path: "99 Archive/Scene 2.md" });

function tag(t: string): CachedMetadata {
	return createMockCachedMetadata({ tags: [createMockTagCache(t)] });
}

function sceneCache(plotline: string): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#manuscript/scene")],
		frontmatter: { type: "scene", act: 1, order: 1, status: "draft", when: "Night 1" },
		frontmatterLinks: [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("plotlines.0", plotline),
		],
	});
}

function makeFixture(): App {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>([
		[book, tag("#planning/book")],
		[plKept, tag("#planning/plotline")],
		[plArchived, tag("#planning/plotline")],
		[sKept, sceneCache("The Dying Light")],
		[sArchived, sceneCache("Archived Plot")],
	]);
	const byPath = new Map<string, TFile>(
		[book, plKept, plArchived, sKept, sArchived].map((f) => [f.path, f]),
	);
	const byLink = new Map<string, TFile>([
		["Wardens of Moonharbor", book],
		["The Dying Light", plKept],
		["Archived Plot", plArchived],
	]);

	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, plKept, plArchived, sKept, sArchived]);
	app.metadataCache.resolvedLinks = {
		"10 Manuscript/WoM/Scene 1.md": {
			"20 Planning/Wardens of Moonharbor.md": 1,
			"20 Planning/The Dying Light.md": 1,
		},
		"99 Archive/Scene 2.md": {
			"20 Planning/Wardens of Moonharbor.md": 1,
			"99 Archive/Archived Plot.md": 1,
		},
	};
	app.workspace.getActiveFile = vi.fn(() => book);
	return app;
}

function makeView(app: App, getFolderScope?: () => FolderScope): AnvilView {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = app;
	return new AnvilView(leaf, { drill: vi.fn(), settings: { getLinkClickAction: () => "drill", getFolderScope } });
}

const ARCHIVE_EXCLUDED = (): FolderScope => ({ included: [], excluded: ["99 Archive"] });
const ARCHIVE_NOT_INCLUDED = (): FolderScope => ({ included: ["10 Manuscript", "20 Planning"], excluded: [] });

function body(view: AnvilView): HTMLElement {
	return view.contentEl.querySelector(".sf-ws-body") as HTMLElement;
}

describe("AnvilView — getFolderScope seam (T3.5 regression, spec 015 T2.1)", () => {
	let app: App;

	beforeEach(() => {
		app = makeFixture();
	});

	it("Timeline: the default getter includes a scene under a non-excluded custom folder", async () => {
		const view = makeView(app);
		await view.onOpen();
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(2);
	});

	it("Timeline: a custom getFolderScope excludes the scene under that folder", async () => {
		const view = makeView(app, ARCHIVE_EXCLUDED);
		await view.onOpen();
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(1);
	});

	it("Plotgrid: the default getter includes a plotline column under a non-excluded custom folder", async () => {
		const view = makeView(app);
		await view.onOpen();
		view.setLayout("plotgrid");
		expect(body(view).querySelectorAll("[data-sf-plotline-col]")).toHaveLength(2);
		expect(body(view).querySelector('[data-sf-plotline-col="Archived Plot"]')).not.toBeNull();
	});

	it("Plotgrid: a custom getFolderScope drops the plotline column under that folder", async () => {
		const view = makeView(app, ARCHIVE_EXCLUDED);
		await view.onOpen();
		view.setLayout("plotgrid");
		expect(body(view).querySelectorAll("[data-sf-plotline-col]")).toHaveLength(1);
		expect(body(view).querySelector('[data-sf-plotline-col="Archived Plot"]')).toBeNull();
	});

	it("Timeline: included folders drop the scene outside them", async () => {
		const view = makeView(app, ARCHIVE_NOT_INCLUDED);
		await view.onOpen();
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(1);
	});

	it("Plotgrid: included folders drop the plotline column outside them", async () => {
		const view = makeView(app, ARCHIVE_NOT_INCLUDED);
		await view.onOpen();
		view.setLayout("plotgrid");
		expect(body(view).querySelectorAll("[data-sf-plotline-col]")).toHaveLength(1);
		expect(body(view).querySelector('[data-sf-plotline-col="Archived Plot"]')).toBeNull();
	});
});

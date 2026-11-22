/**
 * SidebarView — Navigator scenes by the configured scene tag (spec 011, T3.2).
 *
 * The Navigator resolves scenes through `resolveWorkspaceScope`; the view's
 * `getEntityTags` getter must reach that call and the view's own ScopingService,
 * which classifies the followed note for the Codex panel.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-3.md — T3.2
 * @ref PRD/F2-AC3
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { SidebarView } from "views/SidebarView";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import { SIDEBAR_VIEW_TYPE, NAVIGATOR_TAB_ID } from "pluginConstants";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";

const RENAMED: EntityTags = { ...DEFAULT_ENTITY_TAGS, scene: "draft/scene", character: "story/hero" };

const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const s1 = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
const s2 = createMockTFile({ basename: "Scene 2", path: "10 Manuscript/WoM/Scene 2.md" });

function sceneCache(): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#DRAFT/scene")],
		frontmatter: { act: 1, order: 1, status: "draft", when: "Night 1" },
		frontmatterLinks: [createMockFrontmatterLink("book", "Wardens of Moonharbor")],
	});
}

function makeFixture(): App {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>([
		[book, createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")] })],
		[s1, sceneCache()],
		[s2, sceneCache()],
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation(
		(l) => (l === "Wardens of Moonharbor" ? book : null));
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation(
		(p) => [book, s1, s2].find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, s1, s2]);
	const links = { "20 Planning/Wardens of Moonharbor.md": 1 };
	app.metadataCache.resolvedLinks = { [s1.path]: links, [s2.path]: links };
	app.workspace.getActiveFile = vi.fn(() => book);
	return app;
}

function makeView(app: App, getEntityTags?: () => Readonly<EntityTags>): SidebarView {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = app;
	leaf.view.getViewType = vi.fn(() => SIDEBAR_VIEW_TYPE);
	return new SidebarView(
		leaf, undefined, undefined, new NativeScopingEngine(app), undefined,
		() => "drill", undefined, undefined, undefined, undefined, undefined, getEntityTags,
	);
}

async function navigatorRows(view: SidebarView): Promise<number> {
	await view.onOpen();
	const tab = view.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`) as HTMLElement;
	tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	return view.contentEl.querySelectorAll(".sf-body .sf-nav-sc-row").length;
}

describe("SidebarView Navigator — configured entity tags", () => {
	it("lists scenes carrying the configured scene tag", async () => {
		expect(await navigatorRows(makeView(makeFixture(), () => RENAMED))).toBe(2);
	});

	it("under the default tags the renamed-tag notes are not scenes", async () => {
		expect(await navigatorRows(makeView(makeFixture()))).toBe(0);
	});
});

describe("SidebarView Codex panel — configured entity tags", () => {
	afterEach(() => { vi.useRealTimers(); });

	async function badgeFor(getEntityTags?: () => Readonly<EntityTags>): Promise<string | null | undefined> {
		vi.useFakeTimers();
		const app = makeFixture();
		const hero = createMockTFile({ basename: "Mara", path: "30 Canon/Mara.md" });
		vi.mocked(app.metadataCache.getFileCache).mockImplementation(
			(f) => (f === hero ? createMockCachedMetadata({ tags: [createMockTagCache("#story/hero")] }) : null));
		const view = makeView(app, getEntityTags);
		await view.onOpen();
		const leaf = new WorkspaceLeaf();
		leaf.view.getViewType = vi.fn(() => "markdown");
		leaf.view.file = hero;
		app.workspace._trigger("active-leaf-change", leaf);
		vi.advanceTimersByTime(300);
		const badge = view.contentEl.querySelector(".sf-badge")?.textContent;
		await view.onClose();
		return badge;
	}

	it("treats a note carrying the configured character tag as an entity", async () => {
		expect(await badgeFor(() => RENAMED)).not.toBe("Not an entity");
	});

	it("under the default tags the same note is not an entity", async () => {
		expect(await badgeFor()).toBe("Not an entity");
	});
});

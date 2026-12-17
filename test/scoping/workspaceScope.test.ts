/**
 * workspaceScope.test.ts — M5 Phase 2 (RED).
 *
 * The scope seam: active note → {book|plotline|none} + the in-scope scene TFiles.
 * Reuses ScopingService (classify + resolve/backlinks) internally; the mock wires a
 * faithful mini-vault (resolvedLinks reverse index + per-file caches).
 *
 * @ref docs/XDD/specs/006-declarative-views/plan/phase-2.md (T2.1)
 * @ref SDD/ADR-4; PRD/F3
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createMockTagCache,
	App,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
	type TFile,
} from "../__mocks__/obsidian";
import {
	DEFAULT_FOLDER_SCOPE,
	resolveEntityScope,
	resolveWorkspaceScope,
	resolvePlotlineScope,
} from "scoping/workspaceScope";
import type { FolderScope } from "scoping/folderScope";
import { DEFAULT_EXCLUDED_FOLDERS } from "types/index";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";

const defaults = (): Readonly<EntityTags> => DEFAULT_ENTITY_TAGS;

/** A FolderScope with no included folders (the whole vault) — the pre-spec-015 membership. */
const excludedOnly = (excluded: readonly string[]): FolderScope => ({ included: [], excluded });

// Mini-vault fixtures
const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const plotline = createMockTFile({ basename: "The Dying Light", path: "20 Planning/The Dying Light.md" });
const scene1 = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
const scene2 = createMockTFile({ basename: "Scene 2", path: "10 Manuscript/WoM/Scene 2.md" });
const template = createMockTFile({ basename: "scene", path: "00 Meta/Templates/scene.md" }); // excluded
const character = createMockTFile({ basename: "Mara Stoneway", path: "30 Canon/Mara Stoneway.md" });

function sceneCache(): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#manuscript/scene")],
		frontmatter: { type: "scene" },
		frontmatterLinks: [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("plotlines.0", "The Dying Light"),
		],
	});
}

function tagCache(tag: string): CachedMetadata {
	return createMockCachedMetadata({ tags: [createMockTagCache(tag)] });
}

function titlesOf(files: TFile[]): string[] {
	return files.map((f) => f.basename).sort();
}

describe("resolveWorkspaceScope", () => {
	let app: App;

	beforeEach(() => {
		app = new App();

		const cacheByFile = new Map<TFile, CachedMetadata>([
			[book, tagCache("#planning/book")],
			[plotline, tagCache("#planning/plotline")],
			[scene1, sceneCache()],
			[scene2, sceneCache()],
			[template, sceneCache()], // template classifies as a scene → must be excluded by folder
			[character, tagCache("#canon/character")],
		]);
		const byPath = new Map<string, TFile>(
			[book, plotline, scene1, scene2, template, character].map((f) => [f.path, f]),
		);
		const byLink = new Map<string, TFile>([
			["Wardens of Moonharbor", book],
			["The Dying Light", plotline],
		]);

		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => cacheByFile.get(f) ?? null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => byLink.get(link) ?? null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, plotline, scene1, scene2, template, character]);

		// Reverse index: which sources link which targets. The template also "links" the book.
		app.metadataCache.resolvedLinks = {
			"10 Manuscript/WoM/Scene 1.md": { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 },
			"10 Manuscript/WoM/Scene 2.md": { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 },
			"00 Meta/Templates/scene.md": { "20 Planning/Wardens of Moonharbor.md": 1 },
		};
	});

	it("scopes a book note to the scenes whose `book` links it", () => {
		const { scope, scenes } = resolveWorkspaceScope(app, book, defaults);
		expect(scope).toEqual({ kind: "book", ref: book });
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2"]); // template excluded (00 Meta)
	});

	it("scopes a plotline note to the scenes whose `plotlines` link it", () => {
		const { scope, scenes } = resolveWorkspaceScope(app, plotline, defaults);
		expect(scope).toEqual({ kind: "plotline", ref: plotline });
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2"]);
	});

	it("scopes a scene note to its book's scenes", () => {
		const { scope, scenes } = resolveWorkspaceScope(app, scene1, defaults);
		expect(scope).toEqual({ kind: "book", ref: book });
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2"]);
	});

	it("falls back to whole-vault scenes for a non-story note (kind none)", () => {
		const { scope, scenes } = resolveWorkspaceScope(app, character, defaults);
		expect(scope).toEqual({ kind: "none" });
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2"]); // template still excluded
	});

	it("falls back to whole-vault scenes when there is no active note", () => {
		const { scope, scenes } = resolveWorkspaceScope(app, null, defaults);
		expect(scope).toEqual({ kind: "none" });
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2"]);
	});

	it("never surfaces notes under an excluded folder (00 Meta)", () => {
		const scenes = resolveWorkspaceScope(app, book, defaults).scenes;
		expect(scenes).not.toContain(template);
	});

	it("never throws on an empty/unindexed vault", () => {
		const bare = new App();
		vi.mocked(bare.metadataCache.getFileCache).mockReturnValue(null);
		vi.mocked(bare.metadataCache.getFirstLinkpathDest).mockReturnValue(null);
		vi.mocked(bare.vault.getMarkdownFiles).mockReturnValue([]);
		expect(() => resolveWorkspaceScope(bare, null, defaults)).not.toThrow();
		const out = resolveWorkspaceScope(bare, scene1, defaults);
		expect(out.scope).toEqual({ kind: "none" });
		expect(out.scenes).toEqual([]);
	});

	// -------------------------------------------------------------------------
	// T3.5 — excludedFolders threaded as a parameter (PluginSettings.excludedFolders)
	// -------------------------------------------------------------------------

	it("with no excludedFolders argument, behaves IDENTICALLY to passing the shipped default explicitly", () => {
		const implicit = resolveWorkspaceScope(app, book, defaults);
		const explicit = resolveWorkspaceScope(app, book, defaults, excludedOnly(DEFAULT_EXCLUDED_FOLDERS));
		expect(titlesOf(implicit.scenes)).toEqual(titlesOf(explicit.scenes));
		expect(titlesOf(implicit.scenes)).toEqual(["Scene 1", "Scene 2"]); // template (00 Meta) still excluded
		expect(implicit.scope).toEqual(explicit.scope);
	});

	it("a custom excludedFolders list excludes DIFFERENT notes than the default", () => {
		// Exclude the manuscript folder instead of 00 Meta: the two real scenes
		// disappear, and the template (00 Meta) — excluded by the DEFAULT — is
		// no longer excluded by this custom list, so it now surfaces instead.
		const { scenes } = resolveWorkspaceScope(app, book, defaults, excludedOnly(["10 Manuscript"]));
		expect(titlesOf(scenes)).toEqual(["scene"]); // only the template note (basename "scene")
	});

	it("an empty excludedFolders list excludes nothing", () => {
		const { scenes } = resolveWorkspaceScope(app, book, defaults, excludedOnly([]));
		// All three scene-classified notes linking the book surface, including
		// the template that the shipped default normally hides.
		expect(titlesOf(scenes)).toEqual(["Scene 1", "Scene 2", "scene"]);
	});
});

describe("resolvePlotlineScope", () => {
	it("returns all plotline-type notes in scope as Link objects sorted by name", () => {
		const app = new App();
		const pl1 = createMockTFile({ basename: "Zephyr Arc", path: "20 Planning/Zephyr Arc.md" });
		const pl2 = createMockTFile({ basename: "Alpha Arc", path: "20 Planning/Alpha Arc.md" });
		const scene = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
		const meta = createMockTFile({ basename: "Plotline Template", path: "00 Meta/Plotline Template.md" });

		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => {
			if (f === pl1 || f === pl2) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")] });
			if (f === scene) return createMockCachedMetadata({ tags: [createMockTagCache("#manuscript/scene")] });
			if (f === meta) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")] });
			return null;
		});
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([pl1, pl2, scene, meta]);

		const result = resolvePlotlineScope(app, defaults);

		// Should contain both plotlines sorted by name, meta excluded
		expect(result.map((l) => l.name)).toEqual(["Alpha Arc", "Zephyr Arc"]);
		expect(result[0]).toEqual({ name: "Alpha Arc", path: "20 Planning/Alpha Arc.md" });
		expect(result[1]).toEqual({ name: "Zephyr Arc", path: "20 Planning/Zephyr Arc.md" });
		// Meta template excluded (under 00 Meta)
		expect(result.some((l) => l.name === "Plotline Template")).toBe(false);
		// Scene not included (wrong kind)
		expect(result.some((l) => l.name === "Scene 1")).toBe(false);
	});

	// -------------------------------------------------------------------------
	// T3.5 — excludedFolders threaded as a parameter (PluginSettings.excludedFolders)
	// -------------------------------------------------------------------------

	function makePlotlineFixture(): { app: App; pl1: TFile; pl2: TFile; meta: TFile } {
		const app = new App();
		const pl1 = createMockTFile({ basename: "Zephyr Arc", path: "20 Planning/Zephyr Arc.md" });
		const pl2 = createMockTFile({ basename: "Alpha Arc", path: "20 Planning/Alpha Arc.md" });
		const meta = createMockTFile({ basename: "Plotline Template", path: "00 Meta/Plotline Template.md" });

		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => {
			if (f === pl1 || f === pl2 || f === meta) {
				return createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")] });
			}
			return null;
		});
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([pl1, pl2, meta]);
		return { app, pl1, pl2, meta };
	}

	it("with no excludedFolders argument, behaves IDENTICALLY to passing the shipped default explicitly", () => {
		const { app } = makePlotlineFixture();
		const implicit = resolvePlotlineScope(app, defaults);
		const explicit = resolvePlotlineScope(app, defaults, excludedOnly(DEFAULT_EXCLUDED_FOLDERS));
		expect(implicit).toEqual(explicit);
		expect(implicit.map((l) => l.name)).toEqual(["Alpha Arc", "Zephyr Arc"]); // 00 Meta template excluded
	});

	it("a custom excludedFolders list excludes DIFFERENT notes than the default", () => {
		const { app } = makePlotlineFixture();
		// Exclude "20 Planning" instead of "00 Meta": both real plotlines
		// disappear, and the template — excluded by the DEFAULT — now surfaces.
		const result = resolvePlotlineScope(app, defaults, excludedOnly(["20 Planning"]));
		expect(result.map((l) => l.name)).toEqual(["Plotline Template"]);
	});

	it("an empty excludedFolders list excludes nothing", () => {
		const { app } = makePlotlineFixture();
		const result = resolvePlotlineScope(app, defaults, excludedOnly([]));
		expect(result.map((l) => l.name)).toEqual(["Alpha Arc", "Plotline Template", "Zephyr Arc"]);
	});

	it("returns empty array on empty vault", () => {
		const app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([]);
		expect(resolvePlotlineScope(app, defaults)).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// Spec 011 T3.2 — scenes and plotlines picked by the configured entity tags
// ---------------------------------------------------------------------------

describe("workspace scope — configured entity tags", () => {
	const RENAMED: EntityTags = { ...DEFAULT_ENTITY_TAGS, scene: "draft/scene", plotline: "draft/arc" };
	const draft = createMockTFile({ basename: "Draft 1", path: "10 Manuscript/Draft 1.md" });
	const legacy = createMockTFile({ basename: "Legacy", path: "10 Manuscript/Legacy.md" });
	const arc = createMockTFile({ basename: "Arc", path: "20 Planning/Arc.md" });

	function makeApp(): App {
		const app = new App();
		const caches = new Map<TFile, CachedMetadata>([
			[draft, tagCache("#Draft/SCENE")],
			[legacy, tagCache("#manuscript/scene")],
			[arc, tagCache("#draft/arc")],
		]);
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockReturnValue(null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([draft, legacy, arc]);
		return app;
	}

	it("picks whole-vault scenes by the configured scene tag, case-insensitively", () => {
		const { scenes } = resolveWorkspaceScope(makeApp(), null, () => RENAMED);
		expect(titlesOf(scenes)).toEqual(["Draft 1"]);
	});

	it("reads the getter on every call", () => {
		const app = makeApp();
		let tags: EntityTags = DEFAULT_ENTITY_TAGS;
		const getter = (): EntityTags => tags;
		expect(titlesOf(resolveWorkspaceScope(app, null, getter).scenes)).toEqual(["Legacy"]);
		tags = RENAMED;
		expect(titlesOf(resolveWorkspaceScope(app, null, getter).scenes)).toEqual(["Draft 1"]);
	});

	it("gathers plotlines by the configured plotline tag", () => {
		expect(resolvePlotlineScope(makeApp(), () => RENAMED).map((l) => l.name)).toEqual(["Arc"]);
		expect(resolvePlotlineScope(makeApp(), defaults)).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// Spec 015 T2.1 — the resolvers honour the Included folders of a FolderScope
// ---------------------------------------------------------------------------

describe("workspace scope — included folders (spec 015)", () => {
	// One book and one plotline in "Novels/Ash"; scenes linking both live inside "Novels/Ash",
	// in a sibling "Novels/Ashfall" (prefix trap) and in a drafts folder that is also excluded.
	const ashBook = createMockTFile({ basename: "Ash", path: "Novels/Ash/Ash.md" });
	const ashArc = createMockTFile({ basename: "Ember Arc", path: "Novels/Ash/Ember Arc.md" });
	const outsideArc = createMockTFile({ basename: "Frost Arc", path: "Novels/Ashfall/Frost Arc.md" });
	const inside = createMockTFile({ basename: "Inside", path: "Novels/Ash/Inside.md" });
	const outside = createMockTFile({ basename: "Outside", path: "Novels/Ashfall/Outside.md" });
	const drafted = createMockTFile({ basename: "Drafted", path: "Novels/Ash/Drafts/Drafted.md" });
	const linkingScene = (): CachedMetadata =>
		createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatterLinks: [createMockFrontmatterLink("book", "Ash"), createMockFrontmatterLink("plotlines.0", "Ember Arc")],
		});
	const ASH_ONLY: FolderScope = { included: ["Novels/Ash"], excluded: [] };

	function makeApp(): App {
		const app = new App();
		const caches = new Map<TFile, CachedMetadata>([
			[ashBook, tagCache("#planning/book")],
			[ashArc, tagCache("#planning/plotline")],
			[outsideArc, tagCache("#planning/plotline")],
			[inside, linkingScene()],
			[outside, linkingScene()],
			[drafted, linkingScene()],
		]);
		const files = [ashBook, ashArc, outsideArc, inside, outside, drafted];
		const byPath = new Map<string, TFile>(files.map((f) => [f.path, f]));
		const byLink = new Map<string, TFile>([["Ash", ashBook], ["Ember Arc", ashArc]]);
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
		const links = { "Novels/Ash/Ash.md": 1, "Novels/Ash/Ember Arc.md": 1 };
		app.metadataCache.resolvedLinks = {
			"Novels/Ash/Inside.md": links,
			"Novels/Ashfall/Outside.md": links,
			"Novels/Ash/Drafts/Drafted.md": links,
		};
		return app;
	}

	it("an included folder limits the whole-vault scenes to that folder", () => {
		const { scope, scenes } = resolveWorkspaceScope(makeApp(), null, defaults, ASH_ONLY);
		expect(scope).toEqual({ kind: "none" });
		expect(titlesOf(scenes)).toEqual(["Drafted", "Inside"]);
	});

	it("with no included folders the whole vault is in scope (old membership)", () => {
		expect(titlesOf(resolveWorkspaceScope(makeApp(), null, defaults, excludedOnly([])).scenes))
			.toEqual(["Drafted", "Inside", "Outside"]);
	});

	it("book scope drops a backlinked scene outside the included folders", () => {
		const { scope, scenes } = resolveWorkspaceScope(makeApp(), ashBook, defaults, ASH_ONLY);
		expect(scope).toEqual({ kind: "book", ref: ashBook });
		expect(titlesOf(scenes)).toEqual(["Drafted", "Inside"]);
	});

	it("plotline scope drops a backlinked scene outside the included folders", () => {
		const { scope, scenes } = resolveWorkspaceScope(makeApp(), ashArc, defaults, ASH_ONLY);
		expect(scope).toEqual({ kind: "plotline", ref: ashArc });
		expect(titlesOf(scenes)).toEqual(["Drafted", "Inside"]);
	});

	it("leaves out a scene under both an included and an excluded folder", () => {
		const scope: FolderScope = { included: ["Novels/Ash"], excluded: ["Novels/Ash/Drafts"] };
		expect(titlesOf(resolveWorkspaceScope(makeApp(), ashBook, defaults, scope).scenes)).toEqual(["Inside"]);
	});

	it("Plotgrid columns exclude plotlines outside the included folders", () => {
		expect(resolvePlotlineScope(makeApp(), defaults, ASH_ONLY).map((l) => l.name)).toEqual(["Ember Arc"]);
		expect(resolvePlotlineScope(makeApp(), defaults, excludedOnly([])).map((l) => l.name))
			.toEqual(["Ember Arc", "Frost Arc"]);
	});
});

// ---------------------------------------------------------------------------
// Spec 019 T1.5 — resolveEntityScope(kind): the Board's entity columns (ADR-6)
// ---------------------------------------------------------------------------

describe("resolveEntityScope", () => {
	const mara = createMockTFile({ basename: "Mara Stoneway", path: "30 Canon/Mara Stoneway.md" });
	const elke = createMockTFile({ basename: "Elke Brandt", path: "30 Canon/Elke Brandt.md" });
	const tobias = createMockTFile({ basename: "Tobias Vale", path: "Other Book/Tobias Vale.md" });
	const harbor = createMockTFile({ basename: "The Harbor", path: "30 Canon/The Harbor.md" });
	const archive = createMockTFile({ basename: "Archive", path: "30 Canon/Archive.md" });
	const arc = createMockTFile({ basename: "Moon Arc", path: "20 Planning/Moon Arc.md" });
	const charTemplate = createMockTFile({ basename: "character", path: "00 Meta/Templates/character.md" });
	const scene = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });

	function makeApp(): App {
		const app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => {
			if (f === mara || f === elke || f === tobias || f === charTemplate) return tagCache("#canon/character");
			if (f === harbor || f === archive) return tagCache("#canon/location");
			if (f === arc) return tagCache("#planning/plotline");
			if (f === scene) return tagCache("#manuscript/scene");
			return null;
		});
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([
			mara, harbor, tobias, scene, arc, elke, charTemplate, archive,
		]);
		return app;
	}

	it("returns the characters in the folder scope, by the entity tags, sorted by name", () => {
		expect(resolveEntityScope(makeApp(), defaults, DEFAULT_FOLDER_SCOPE, "character")).toEqual([
			{ name: "Elke Brandt", path: "30 Canon/Elke Brandt.md" },
			{ name: "Mara Stoneway", path: "30 Canon/Mara Stoneway.md" },
			{ name: "Tobias Vale", path: "Other Book/Tobias Vale.md" },
		]);
	});

	it("returns the locations in the folder scope, sorted by name", () => {
		expect(resolveEntityScope(makeApp(), defaults, DEFAULT_FOLDER_SCOPE, "location")).toEqual([
			{ name: "Archive", path: "30 Canon/Archive.md" },
			{ name: "The Harbor", path: "30 Canon/The Harbor.md" },
		]);
	});

	it("leaves out notes outside the folder scope", () => {
		const canonOnly: FolderScope = { included: ["30 Canon"], excluded: [] };
		expect(resolveEntityScope(makeApp(), defaults, canonOnly, "character").map((l) => l.name))
			.toEqual(["Elke Brandt", "Mara Stoneway"]);
		expect(resolveEntityScope(makeApp(), defaults, excludedOnly([]), "character").map((l) => l.name))
			.toEqual(["character", "Elke Brandt", "Mara Stoneway", "Tobias Vale"]);
	});

	it("follows the configured entity tags", () => {
		const renamed: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "people/cast" };
		expect(resolveEntityScope(makeApp(), () => renamed, DEFAULT_FOLDER_SCOPE, "character")).toEqual([]);
	});

	it("resolvePlotlineScope equals resolveEntityScope(\"plotline\")", () => {
		const app = makeApp();
		const scope = excludedOnly(DEFAULT_EXCLUDED_FOLDERS);
		expect(resolvePlotlineScope(app, defaults, scope))
			.toEqual(resolveEntityScope(app, defaults, scope, "plotline"));
		expect(resolveEntityScope(app, defaults, scope, "plotline").map((l) => l.name)).toEqual(["Moon Arc"]);
	});
});

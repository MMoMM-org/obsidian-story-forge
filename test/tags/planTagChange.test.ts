/**
 * T8.1 — planTagChange: the snapshot the tag change dialog shows (spec 011, SDD Primary Flow
 * step 4, PRD F3-AC1, F3-AC6, F7-AC1, F7-AC2).
 *
 * The plan combines four reads, each tested here against real collaborators where they are ours
 * (`findTagOccurrences`, `planSetup`, `readExisting`) and fakes only at the boundaries: the
 * Obsidian vault and metadata cache (the mock App with an in-memory vault) and the catalog
 * service (`planReresolve`, tested on its own in test/catalog/catalogRetag.test.ts).
 */

import { describe, expect, it, vi } from "vitest";
import { App, createMockTagCache, createMockTFile, wireMemoryVault, type CachedMetadata, type TFile } from "obsidian";
import { planTagChange, type TagChangePlanDeps } from "../../src/tags/planTagChange";
import { resolvePlaceholders, type InstallParams } from "../../src/artifacts/resolvePlaceholders";
import type { FolderScope } from "../../src/scoping/folderScope";
import { computeChecksum } from "../../src/consent/checksum";
import type { ArtifactEntry, ArtifactFolders, ArtifactRecords } from "../../src/artifacts/artifactTypes";
import type { CatalogRetagItem } from "../../src/catalog/CatalogService";
import { defaultSurfaces, type ViewRecord } from "../../src/store/types";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";

const TAGS: EntityTags = { ...DEFAULT_ENTITY_TAGS };
const FROM = TAGS.character;
const TO = "cast";
const FOLDERS: ArtifactFolders = { fileClassesFolder: "Meta/FC", templatesFolder: "Meta/T", schemaFolder: "Meta/S", sectionsFolder: "Meta/Sec" };
/** The folder scope in force (spec 015): a tag change re-resolves catalog installs with it. */
const SCOPE: FolderScope = { included: ["Novels"], excluded: ["Meta"] };

interface NoteFixture {
	path: string;
	text?: string;
	inline?: readonly string[];
	frontmatter?: Record<string, unknown>;
}

interface Rig {
	app: App;
	files: Map<string, string>;
	deps: TagChangePlanDeps;
	planReresolve: ReturnType<typeof vi.fn>;
}

/** Inline tag caches for `tokens`, placed where they occur in `text`. */
function inlineCache(text: string, tokens: readonly string[]): CachedMetadata["tags"] {
	return tokens.map((token) => createMockTagCache(token, text.indexOf(token)));
}

/** A mock App whose vault lists `notes` and whose metadata cache knows their tags. */
function rig(notes: readonly NoteFixture[], over: Partial<TagChangePlanDeps> = {}, catalog: CatalogRetagItem[] = []): Rig {
	const app = new App();
	const { files } = wireMemoryVault(app);
	const caches = new Map<string, CachedMetadata>();
	for (const note of notes) {
		files.set(note.path, note.text ?? "");
		const cache: CachedMetadata = {};
		if (note.inline) cache.tags = inlineCache(note.text ?? "", note.inline);
		if (note.frontmatter) cache.frontmatter = note.frontmatter;
		caches.set(note.path, cache);
	}
	vi.mocked(app.vault.getMarkdownFiles).mockImplementation(() =>
		[...files.keys()].filter((p) => p.endsWith(".md")).map((path) => createMockTFile({ path })));
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((file: TFile) => caches.get(file.path) ?? null);
	const planReresolve = vi.fn(async (_params: InstallParams) => catalog);
	const deps: TagChangePlanDeps = {
		tags: TAGS,
		folders: FOLDERS,
		folderScope: SCOPE,
		artifactIndex: { version: "1", entries: [] },
		artifactRecords: {},
		views: async () => ({}),
		catalog: { planReresolve },
		...over,
	};
	return { app, files, deps, planReresolve };
}

const plan = (r: Rig, to = TO) => planTagChange(r.app, "character", FROM, to, r.deps);

/** Make `vault.read` reject for `path`, as a file Obsidian cannot read; other paths read the memory vault. */
function failReadOf(r: Rig, path: string): void {
	vi.mocked(r.app.vault.read).mockImplementation(async (file: TFile) => {
		const content = r.files.get(file.path);
		if (file.path === path || content === undefined) throw new Error(`EACCES: cannot read ${file.path}`);
		return content;
	});
}

function collection(source: string, over: Partial<ViewRecord> = {}): ViewRecord {
	return {
		provenance: "imported",
		enabled: true,
		okayed: null,
		source,
		engine: "bases",
		command: false,
		kind: "collection",
		surfaces: defaultSurfaces("bases"),
		...over,
	};
}

describe("planTagChange — notes (PRD F3-AC1, F3-AC6)", () => {
	it("reports the notes carrying the old tag with the note, child and merge counts", async () => {
		const r = rig([
			{ path: "a.md", text: "#canon/character", inline: ["#canon/character"] },
			{ path: "b.md", text: "#Canon/Character/villain", inline: ["#Canon/Character/villain"] },
			{ path: "c.md", frontmatter: { tags: ["canon/character", "cast"] } },
			{ path: "d.md", frontmatter: { tags: ["cast"] } },
			{ path: "e.md", frontmatter: { tags: ["canon/characters"] } },
		]);

		const result = await plan(r);

		expect(result).toMatchObject({ kind: "character", from: FROM, to: TO, noteCount: 3, childCount: 1, mergeCount: 2 });
		expect(result.notes.map((n) => n.path)).toEqual(["a.md", "b.md", "c.md"]);
		expect(result.notes[0]?.inline).toEqual([{ offset: 0, end: 16, tag: "#canon/character", match: "exact" }]);
		expect(result.notes[2]).toMatchObject({ inFrontmatter: true, child: false, inline: [] });
	});

	it("leaves out the files of artifact and catalog records, counts included", async () => {
		const views = { cat: collection("Codex/People.md", { provenance: "curated", catalogId: "people", engine: "dataview-dql" }) };
		const artifactRecords = { "fc-character": { path: "Meta/FC/fc-character.md" } } as unknown as ArtifactRecords;
		const r = rig([
			{ path: "Meta/FC/fc-character.md", frontmatter: { tags: ["canon/character", "cast"] } },
			{ path: "Codex/People.md", frontmatter: { tags: ["canon/character", "cast"] } },
			{ path: "mine.md", frontmatter: { tags: ["canon/character"] } },
		], { artifactRecords, views: async () => views });

		const result = await plan(r);

		expect(result.notes.map((n) => n.path)).toEqual(["mine.md"]);
		expect(result).toMatchObject({ noteCount: 1, mergeCount: 0 });
	});

	it("leaves out the file a catalog record generated, counts included", async () => {
		const generated = { sourceChecksum: "s", params: { tag: FROM, excludedFolders: [] }, instanceChecksum: "i", filePath: "Codex/Cast.md", verify: true };
		const views = { cat: collection("Catalog/cast.base", { provenance: "curated", catalogId: "cast", generated }) };
		const r = rig([
			{ path: "Codex/Cast.md", text: "#canon/character", inline: ["#canon/character"], frontmatter: { tags: ["canon/character/villain", "cast"] } },
			{ path: "mine.md", frontmatter: { tags: ["canon/character"] } },
		], { views: async () => views });

		const result = await plan(r);

		expect(result.notes.map((n) => n.path)).toEqual(["mine.md"]);
		expect(result).toMatchObject({ noteCount: 1, childCount: 0, mergeCount: 0 });
	});

	it("rejects when the view store cannot be read", async () => {
		const r = rig([], { views: () => Promise.reject(new Error("store gone")) });
		await expect(plan(r)).rejects.toThrow("store gone");
	});

	it("refuses a plan whose old tag is not the kind's current tag", async () => {
		const r = rig([]);
		await expect(planTagChange(r.app, "character", "people", TO, r.deps)).rejects.toThrow(/people.*canon\/character/);
	});
});

describe("planTagChange — story files (PRD F3-AC1, F4-AC2, F4-AC4)", () => {
	const CHAR_SRC = "---\ntags: {{sf:tag.character}}\n---\n";
	const SCENE_SRC = "---\ntags: {{sf:tag.scene}}\n---\n";

	async function entry(id: string, source: string): Promise<ArtifactEntry> {
		const kind = source.includes("tag.scene") ? "tag.scene" : "tag.character";
		return { id, set: "fileclasses", relPath: `${id}.md`, source, checksum: await computeChecksum(source), placeholders: [kind] };
	}

	/** A file written by Story Forge with `tags`; `edited` appends a line after the record was taken. */
	async function installed(files: Map<string, string>, records: ArtifactRecords, e: ArtifactEntry, tags: EntityTags, edited = false) {
		const path = `Meta/FC/${e.relPath}`;
		const text = resolvePlaceholders(e.source, { folders: FOLDERS, tags });
		files.set(path, edited ? `${text}mine\n` : text);
		records[e.id] = {
			path,
			sourceChecksum: e.checksum,
			instanceChecksum: await computeChecksum(text),
			params: FOLDERS,
			pluginVersion: "0.0.0",
			tags,
		};
	}

	it("lists the files the new tag rewrites (retag) or keeps because they were edited (skip-edited)", async () => {
		const records: ArtifactRecords = {};
		const r = rig([], { artifactRecords: records });
		const [plain, edited, scene] = [await entry("fc-a", CHAR_SRC), await entry("fc-b", CHAR_SRC), await entry("fc-scene", SCENE_SRC)];
		r.deps = { ...r.deps, artifactIndex: { version: "1", entries: [plain, edited, scene] } };
		await installed(r.files, records, plain, TAGS);
		await installed(r.files, records, edited, TAGS, true);
		await installed(r.files, records, scene, TAGS);

		const result = await plan(r);

		expect(result.storyFiles.map(({ id, path, action }) => ({ id, path, action }))).toEqual([
			{ id: "fc-a", path: "Meta/FC/fc-a.md", action: "retag" },
			{ id: "fc-b", path: "Meta/FC/fc-b.md", action: "skip-edited" },
		]);
		expect(result.storyFiles[0]?.item.tagChanges).toEqual([{ kind: "character", from: FROM, to: TO }]);
	});

	it("leaves out a story file it cannot read, and still plans the others", async () => {
		const records: ArtifactRecords = {};
		const r = rig([], { artifactRecords: records });
		const [locked, plain] = [await entry("fc-locked", CHAR_SRC), await entry("fc-a", CHAR_SRC)];
		r.deps = { ...r.deps, artifactIndex: { version: "1", entries: [locked, plain] } };
		await installed(r.files, records, locked, TAGS);
		await installed(r.files, records, plain, TAGS);
		failReadOf(r, "Meta/FC/fc-locked.md");

		const result = await plan(r);

		expect(result.storyFiles.map(({ id, action }) => ({ id, action }))).toEqual([{ id: "fc-a", action: "retag" }]);
	});

	it("leaves out files pending a retag for another kind's tag", async () => {
		const records: ArtifactRecords = {};
		const r = rig([], { artifactRecords: records });
		const scene = await entry("fc-scene", SCENE_SRC);
		r.deps = { ...r.deps, artifactIndex: { version: "1", entries: [scene] } };
		await installed(r.files, records, scene, { ...TAGS, scene: "story/scene" });

		expect((await plan(r)).storyFiles).toEqual([]);
	});
});

describe("planTagChange — catalog (PRD F3-AC1, F5-AC2, F5-AC3)", () => {
	it("asks the catalog for its retag items with the new tags and the folder scope in force, and passes them on", async () => {
		const items: CatalogRetagItem[] = [
			{ viewId: "v1", path: "Codex/Cast.base", action: "retag" },
			{ viewId: "v2", path: "Codex/People.md", action: "skip-edited" },
		];
		const r = rig([], {}, items);

		const result = await plan(r);

		expect(r.planReresolve).toHaveBeenCalledWith({ tags: { ...TAGS, character: TO }, folders: SCOPE });
		expect(result.catalog).toEqual(items);
	});

	it("rejects when the catalog cannot plan its retag", async () => {
		const r = rig([]);
		r.planReresolve.mockRejectedValue(new Error("catalog index unreadable"));
		await expect(plan(r)).rejects.toThrow("catalog index unreadable");
	});
});

describe("planTagChange — own collections (PRD F7-AC1, F7-AC2)", () => {
	async function ownCollections(sources: Record<string, string>, views: Record<string, ViewRecord>) {
		const r = rig([], { views: async () => views });
		for (const [path, text] of Object.entries(sources)) r.files.set(path, text);
		return (await plan(r)).ownCollections;
	}

	it("lists imported collections whose source names the old tag, in any case", async () => {
		const result = await ownCollections(
			{ "Codex/Villains.base": 'filters: file.hasTag("Canon/Character")\n', "Codex/Cast.md": "```dataview\nLIST FROM #canon/character\n```\n" },
			{
				v1: collection("Codex/Villains.base", { commandName: "My villains" }),
				v2: collection("Codex/Cast.md", { engine: "dataview-dql" }),
			},
		);

		expect(result).toEqual([
			{ viewId: "v1", name: "My villains", path: "Codex/Villains.base", engine: "bases" },
			{ viewId: "v2", name: "Cast", path: "Codex/Cast.md", engine: "dataview-dql" },
		]);
	});

	it("counts a child of the old tag, but not a tag that only starts with it", async () => {
		const result = await ownCollections(
			{ "child.base": 'file.hasTag("canon/character/villain")', "longer.base": 'file.hasTag("canon/characters")', "inside.base": 'file.hasTag("xcanon/character")' },
			{ child: collection("child.base"), longer: collection("longer.base"), inside: collection("inside.base") },
		);

		expect(result.map((c) => c.viewId)).toEqual(["child"]);
	});

	it("leaves out catalog installs, Cards and Views", async () => {
		const text = 'file.hasTag("canon/character")';
		const result = await ownCollections(
			{ "a.base": text, "b.base": text, "c.md": text, "d.md": text },
			{
				curated: collection("a.base", { provenance: "curated" }),
				migrated: collection("b.base", { catalogId: "cast" }),
				card: collection("c.md", { kind: "card" }),
				view: collection("d.md", { kind: "view" }),
			},
		);

		expect(result).toEqual([]);
	});

	it("is empty when no collection names the old tag, and skips a source that is gone", async () => {
		const result = await ownCollections(
			{ "other.base": 'file.hasTag("canon/location")' },
			{ other: collection("other.base"), gone: collection("gone.base") },
		);

		expect(result).toEqual([]);
	});

	it("skips a source it cannot read and still lists the others", async () => {
		const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const text = 'file.hasTag("canon/character")';
		const views = { locked: collection("locked.base"), a: collection("a.base"), b: collection("b.base") };
		const r = rig([], { views: async () => views });
		for (const path of ["locked.base", "a.base", "b.base"]) r.files.set(path, text);
		failReadOf(r, "locked.base");

		const result = await plan(r);

		expect(result.ownCollections.map((c) => c.viewId)).toEqual(["a", "b"]);
		expect(debug).toHaveBeenCalledWith(expect.stringContaining("locked.base"));
		debug.mockRestore();
	});

	it("finds the tag written as #tag or as a quoted string in the query", async () => {
		const result = await ownCollections(
			{ "hash.md": "LIST FROM #canon/character", "quoted.base": 'file.hasTag("canon/character")' },
			{ hash: collection("hash.md", { engine: "dataview-dql" }), quoted: collection("quoted.base") },
		);

		expect(result.map((c) => c.viewId)).toEqual(["hash", "quoted"]);
	});

	it("does not count a tag that runs on with - or _", async () => {
		const result = await ownCollections(
			{ "dash.base": 'file.hasTag("canon/character-x")', "under.base": 'file.hasTag("canon/character_x")' },
			{ dash: collection("dash.base"), under: collection("under.base") },
		);

		expect(result).toEqual([]);
	});

	/** The own collections for a change of the character tag from `from`, which is then in force. */
	async function ownCollectionsFrom(from: string, sources: Record<string, string>) {
		const views = Object.fromEntries(Object.keys(sources).map((path) => [path, collection(path)]));
		const r = rig([], { tags: { ...TAGS, character: from }, views: async () => views });
		for (const [path, text] of Object.entries(sources)) r.files.set(path, text);
		return (await planTagChange(r.app, "character", from, TO, r.deps)).ownCollections.map((c) => c.viewId);
	}

	it("matches a non-ASCII tag in any case, but not one with a letter run on", async () => {
		const result = await ownCollectionsFrom("canon/héros", {
			"hit.base": 'file.hasTag("Canon/HÉROS")',
			"longer.base": 'file.hasTag("canon/hérosé")',
		});

		expect(result).toEqual(["hit.base"]);
	});

	it("matches regex metacharacters in the old tag literally", async () => {
		const result = await ownCollectionsFrom("a+b/c.d", {
			"literal.base": 'file.hasTag("a+b/c.d")',
			"pattern.base": 'file.hasTag("aab/cxd")',
		});

		expect(result).toEqual(["literal.base"]);
	});
});

describe("planTagChange — the notes still on a previous tag (T8.4, D2 Rename them…)", () => {
	const NOW: EntityTags = { ...TAGS, character: TO };

	it("plans the rename from the previous tag to the tag in force, marked remaining", async () => {
		const r = rig([
			{ path: "a.md", frontmatter: { tags: [FROM] } },
			{ path: "b.md", frontmatter: { tags: [TO] } },
		], { tags: NOW });

		const result = await planTagChange(r.app, "character", FROM, TO, r.deps, { remaining: true });

		expect(result).toMatchObject({ kind: "character", from: FROM, to: TO, remaining: true, noteCount: 1, mergeCount: 1 });
		expect(r.planReresolve).toHaveBeenCalledWith({ tags: NOW, folders: SCOPE });
	});

	it("refuses a remaining plan whose new tag is not the kind's current tag", async () => {
		const r = rig([]);
		await expect(planTagChange(r.app, "character", "people", TO, r.deps, { remaining: true })).rejects.toThrow(/cast.*canon\/character/);
	});

	it("a plain plan is not marked remaining", async () => {
		const r = rig([]);
		expect((await plan(r)).remaining).toBeUndefined();
	});
});

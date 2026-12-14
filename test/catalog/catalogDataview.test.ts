/**
 * The catalog is no longer Bases-only (spec 008 T7.2, PRD F7 AC 9).
 *
 * (d) `buildCatalog()` reads `.base` files and curated Dataview notes from one folder, emits an
 *     entry per engine, and refuses a note it cannot turn into exactly one query.
 * (e) A curated Dataview entry installs through `CatalogService` as a from-repo collection whose
 *     consent tokens are the ones `ConsentGate` itself computes from the written note, so it draws
 *     without a modal. A DataviewJS entry still asks first and writes nothing when declined.
 * The shipped `catalog/` builds, holds a Dataview entry, and that entry's query names only fields
 * the story schema declares (read from `schema/*.json`, not listed here).
 * The shipped `catalog/sections/` (spec 016 T2.1) holds the seven Codex section views; each is
 * checked for its placement, its one kind, its DQL, its schema fields and its tag tokens.
 */

import { describe, it, expect, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { parse as parseYaml } from "yaml";
import { App, TFile, wireMemoryVault } from "../__mocks__/obsidian";
import { computeChecksum } from "consent/checksum";
import { ConsentGate } from "consent/ConsentGate";
import { CatalogService } from "catalog/CatalogService";
import { BrowseOfficialModal } from "catalog/BrowseOfficialModal";
import type { CatalogEntry, CatalogIndex } from "catalog/catalogTypes";
import { extractQueryBlocks } from "import/queryBlocks";
import { validateBasesConfig } from "bases/basesConfig";
import { ViewStore } from "store/ViewStore";
import type { PluginDataPort, StoryForgeData, ViewRecord } from "store/types";
import { placeholdersIn, resolveCatalogPlaceholders } from "artifacts/resolvePlaceholders";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { TAG_PLACEHOLDERS } from "artifacts/artifactTypes";
import { SCHEMA_KINDS } from "schema/generatedKinds";
import { fieldReferences, parseDql, stringLiterals } from "../helpers/dqlEvaluator";

type BuildCatalog = (opts: { catalogDir: string; outDir: string }) => Promise<CatalogIndex>;

async function loadBuild(): Promise<BuildCatalog> {
	const mod = (await import("../../scripts/build-catalog.mjs")) as { buildCatalog: BuildCatalog };
	return mod.buildCatalog;
}

const REPO_ROOT = resolve(__dirname, "../..");
const BASE_YAML = 'filters:\n  and:\n    - file.hasTag("canon/character")\nviews:\n  - type: table\n    name: Characters\n';
const DQL_BODY = "TABLE status AS Status\nFROM #manuscript/scene\nWHERE contains(pov, this.file.link)\n";

function note(fm: string, ...blocks: Array<[string, string]>): string {
	return `---\n${fm}---\n\nA curated view.\n\n${blocks.map(([lang, body]) => `\`\`\`${lang}\n${body}\`\`\`\n`).join("\n")}`;
}

const DQL_NOTE = note("sf-view: true\nsf-version: 2\nsf-name: Point of view\nsf-description: Scenes told from this note.\n", ["dataview", DQL_BODY]);

/** Build `files` (names may hold a subfolder) in a fresh folder; returns the index or the thrown error. */
async function build(files: Record<string, string>): Promise<CatalogIndex> {
	const root = join(tmpdir(), `sf-catalog-dv-${Date.now()}-${Math.random().toString(36).slice(2)}`);
	const catalogDir = join(root, "catalog");
	mkdirSync(catalogDir, { recursive: true });
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(dirname(join(catalogDir, name)), { recursive: true });
		writeFileSync(join(catalogDir, name), content, "utf8");
	}
	try {
		return await (await loadBuild())({ catalogDir, outDir: join(root, "out") });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

// ---------------------------------------------------------------------------
// (d) the builder covers the import's engines
// ---------------------------------------------------------------------------

describe("buildCatalog — a mixed-engine catalog", () => {
	it("emits a Bases entry for a .base and a Dataview entry for a curated note", async () => {
		const index = await build({ "characters.base": BASE_YAML, "point-of-view.md": DQL_NOTE, "README.txt": "ignored" });
		expect(index.entries.map((e) => [e.id, e.engine])).toEqual([
			["characters", "bases"],
			["point-of-view", "dataview-dql"],
		]);
		const dv = index.entries[1]!;
		expect(dv).toMatchObject({
			name: "Point of view",
			description: "Scenes told from this note.",
			source: DQL_NOTE,
			checksum: await computeChecksum(DQL_NOTE),
			version: 2,
			queryChecksum: await computeChecksum(DQL_BODY),
		});
	});

	it("infers DataviewJS from the block language", async () => {
		const index = await build({ "web.md": note("sf-version: 1\nsf-name: Web\n", ["dataviewjs", "dv.list([])\n"]) });
		expect(index.entries[0]!.engine).toBe("dataviewjs");
	});

	it.each([
		["no query block", note("sf-version: 1\nsf-name: X\n"), /exactly one query block/],
		["two query blocks", note("sf-version: 1\nsf-name: X\n", ["dataview", "LIST\n"], ["dataview", "LIST\n"]), /exactly one query block/],
		["no sf-version", note("sf-name: X\n", ["dataview", "LIST\n"]), /sf-version/],
		["an sf-engine that contradicts the block", note("sf-version: 1\nsf-engine: dataviewjs\n", ["dataview", "LIST\n"]), /sf-engine/],
		["no frontmatter", "```dataview\nLIST\n```\n", /frontmatter/],
	])("refuses a note with %s, naming the file", async (_label, content, reason) => {
		await expect(build({ "bad.md": content })).rejects.toThrow(/bad\.md/);
		await expect(build({ "bad.md": content })).rejects.toThrow(reason);
	});
});

/** The top-level catalog files; `catalog/sections/` is its own set (spec 016) and checked below. */
function catalogFiles(): string[] {
	return readdirSync(join(REPO_ROOT, "catalog"), { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
}

function shipped(): Record<string, string> {
	return Object.fromEntries(catalogFiles().map((f) => [f, readFileSync(join(REPO_ROOT, "catalog", f), "utf8")]));
}

/**
 * A shipped source as it installs with the default tags and folder scope. Catalog sources carry
 * `{{sf:tag.<kind>}}` (spec 011 T5.1) and `{{sf:folderScope}}` (spec 015), and a schema's `tag`
 * is the default tag.
 */
function withDefaultTags(source: string): string {
	return resolveCatalogPlaceholders(source, { folders: DEFAULT_FOLDER_SCOPE, tags: DEFAULT_ENTITY_TAGS });
}

function readSchemas(): Array<{ tag: string; fields: Array<{ name: string }> }> {
	return readdirSync(join(REPO_ROOT, "schema"))
		.filter((f) => f.endsWith(".json"))
		.map((f) => JSON.parse(readFileSync(join(REPO_ROOT, "schema", f), "utf8")) as { tag: string; fields: Array<{ name: string }> });
}

/*
 * Limits of the shipped-.base schema check below (filterTerms / propertiesNamed), so a pass is
 * not read as more than it is:
 *  - only the first argument of each `file.hasTag(...)` is checked;
 *  - property references inside filter expressions (e.g. `status == "alive"`) are not checked;
 *  - a folder test written as `file.folder ==` is not detected, only `file.inFolder(`;
 *  - the declared fields are the union over every schema the .base selects by tag.
 */

/** Every filter expression in a .base: the tags it selects, and whether any folder test is outside a `not:`. */
function filterTerms(config: unknown): { tags: string[]; includesFolder: boolean } {
	const tags: string[] = [];
	let includesFolder = false;
	const walk = (node: unknown, negated: boolean): void => {
		if (typeof node === "string") {
			for (const m of node.matchAll(/file\.hasTag\("([^"]+)"\)/g)) tags.push(m[1]!);
			if (/file\.inFolder\(/.test(node) && !negated) includesFolder = true;
		} else if (Array.isArray(node)) {
			for (const n of node) walk(n, negated);
		} else if (node !== null && typeof node === "object") {
			for (const [k, v] of Object.entries(node)) walk(v, negated || k === "not");
		}
	};
	const c = config as { filters?: unknown; views?: Array<{ filters?: unknown }> };
	walk(c.filters, false);
	for (const v of c.views ?? []) walk(v.filters, false);
	return { tags, includesFolder };
}

/** Every property a .base names: `properties:` keys, view `order`, `groupBy`, `sort`. */
function propertiesNamed(config: unknown): string[] {
	const c = config as {
		properties?: Record<string, unknown>;
		views?: Array<{ order?: string[]; groupBy?: { property?: string }; sort?: Array<{ property?: string }> }>;
	};
	const names = Object.keys(c.properties ?? {});
	for (const v of c.views ?? []) {
		names.push(...(v.order ?? []));
		if (v.groupBy?.property) names.push(v.groupBy.property);
		for (const s of v.sort ?? []) if (s.property) names.push(s.property);
	}
	return names.map((n) => n.replace(/^note\./, ""));
}

describe("the shipped catalog/", () => {
	it("builds, and holds a curated Dataview view", async () => {
		const index = await build(Object.fromEntries(
			catalogFiles().map((f) => [f, readFileSync(join(REPO_ROOT, "catalog", f), "utf8")]),
		));
		expect(index.entries.some((e) => e.engine === "dataview-dql")).toBe(true);
	});

	it("is mixed: it also holds a curated .base (T7.3)", async () => {
		const index = await build(shipped());
		expect(new Set(index.entries.map((e) => e.engine))).toEqual(new Set(["bases", "dataview-dql"]));
	});

	it("ships .base files that validate, select by tag, only exclude folders, and name only schema fields", async () => {
		const index = await build(shipped());
		const schemas = readSchemas();
		const bases = index.entries.filter((e) => e.engine === "bases");
		expect(bases.length).toBeGreaterThan(0);
		for (const entry of bases) {
			const config = parseYaml(withDefaultTags(entry.source)) as unknown;
			expect(validateBasesConfig(config).ok, `${entry.id} validates`).toBe(true);
			const { tags, includesFolder } = filterTerms(config);
			expect(includesFolder, `${entry.id} selects by folder`).toBe(false);
			const selected = schemas.filter((s) => tags.includes(s.tag));
			expect(selected.length, `${entry.id} selects by a schema tag`).toBeGreaterThan(0);
			const declared = new Set(selected.flatMap((s) => s.fields.map((f) => f.name)));
			const used = propertiesNamed(config);
			expect(used.length).toBeGreaterThan(0);
			for (const name of used) {
				if (!name.startsWith("file.")) expect(declared, `${entry.id} uses ${name}`).toContain(name);
			}
		}
	});

	it("queries only fields the schema of the tag it reads declares", async () => {
		const index = await build(Object.fromEntries(
			catalogFiles().map((f) => [f, readFileSync(join(REPO_ROOT, "catalog", f), "utf8")]),
		));
		const schemas = readdirSync(join(REPO_ROOT, "schema"))
			.filter((f) => f.endsWith(".json"))
			.map((f) => JSON.parse(readFileSync(join(REPO_ROOT, "schema", f), "utf8")) as { tag: string; fields: Array<{ name: string }> });
		for (const entry of index.entries.filter((e) => e.engine === "dataview-dql")) {
			const query = extractQueryBlocks(withDefaultTags(entry.source))[0]!.body;
			const tag = /FROM #([\w/-]+)/.exec(query)?.[1];
			const schema = schemas.find((s) => s.tag === tag);
			expect(schema, `${entry.id} reads a tag no schema declares`).toBeDefined();
			const declared = new Set(schema!.fields.map((f) => f.name));
			const used = [...query.matchAll(/contains\((\w+), this\.file\.link\)|(?<![.\w])(\w+) AS /g)].map((m) => m[1] ?? m[2]!);
			expect(used.length).toBeGreaterThan(0);
			for (const field of used) expect(declared, `${entry.id} uses ${field}`).toContain(field);
		}
	});
});

// ---------------------------------------------------------------------------
// the shipped catalog/sections/ (spec 016 T2.1)
// ---------------------------------------------------------------------------

/**
 * The built-in section each shipped view replaces, by file: the kind it is drawn for (PRD F1).
 * Which kinds exist is the schema's business (`SCHEMA_KINDS`); this table only says which built-in
 * list each file stands in for.
 */
const SECTION_FILE_KINDS: Record<string, string> = {
	"appears-in.md": "character",
	"scenes-here.md": "location",
	"object-appears-in.md": "object",
	"referenced-by.md": "lore",
	"plotline-scenes.md": "plotline",
	"book-scenes.md": "book",
	"scene-plotlines.md": "scene",
};

interface SchemaEntity {
	entity: string;
	extends?: string;
	tag: string;
	folder: string;
	fields: Array<{ name: string }>;
}

function readSchemaEntities(): SchemaEntity[] {
	return readdirSync(join(REPO_ROOT, "schema"))
		.filter((f) => f.endsWith(".json"))
		.map((f) => JSON.parse(readFileSync(join(REPO_ROOT, "schema", f), "utf8")) as SchemaEntity);
}

/** Fields a kind's notes may carry: its own schema and the schemas extending it. */
function fieldsOfKind(schemas: SchemaEntity[], kind: string): Set<string> {
	return new Set(schemas.filter((s) => s.entity === kind || s.extends === kind).flatMap((s) => s.fields.map((f) => f.name)));
}

function sectionSources(): Array<[string, string]> {
	const dir = join(REPO_ROOT, "catalog", "sections");
	return readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => [f, readFileSync(join(dir, f), "utf8")]);
}

/**
 * Every rule a shipped section view must meet; returns the violations (empty = sound). A function
 * rather than inline expects so the mutation cases below run the exact same check.
 */
function sectionViolations(file: string, source: string, schemas: SchemaEntity[]): string[] {
	const out: string[] = [];
	const fmMatch = /^---\n([\s\S]*?)\n---/.exec(source);
	if (fmMatch === null) return ["no frontmatter"];
	const fmText = fmMatch[1]!;
	const fm = parseYaml(fmText) as Record<string, unknown>;
	const expectedKind = SECTION_FILE_KINDS[file];
	if (expectedKind === undefined) out.push("not one of the seven built-in sections");
	if (fm["sf-view"] !== true) out.push("sf-view is not true");
	if (typeof fm["sf-version"] !== "number") out.push("no numeric sf-version");
	if (typeof fm["sf-name"] !== "string" || fm["sf-name"] === "") out.push("no sf-name");
	if (typeof fm["sf-description"] !== "string" || fm["sf-description"] === "") out.push("no sf-description");
	if (fm["sf-engine"] !== "dataview-dql") out.push("sf-engine is not dataview-dql");
	if (fm["sf-placement"] !== "section") out.push("sf-placement is not section");
	const kinds = ([] as unknown[]).concat(fm["sf-kinds"] ?? []);
	if (kinds.length !== 1 || kinds[0] !== expectedKind) out.push(`sf-kinds is ${JSON.stringify(kinds)}, not [${expectedKind}]`);
	if (!(SCHEMA_KINDS as readonly unknown[]).includes(kinds[0])) out.push(`sf-kinds names no schema kind`);
	const body = source.slice(fmMatch[0].length);
	if (body.split(/```dataview/)[0]!.trim().length < 40) out.push("no explanatory paragraph before the query");

	for (const name of placeholdersIn(source)) {
		if (!(TAG_PLACEHOLDERS as readonly string[]).includes(name)) out.push(`placeholder {{sf:${name}}} is not a tag token`);
	}
	const blocks = extractQueryBlocks(source);
	if (blocks.length !== 1 || blocks[0]!.lang !== "dataview") return [...out, "not exactly one dataview block"];
	const rawQuery = blocks[0]!.body;
	if (!/^\s*(TABLE|LIST)\b/.test(rawQuery)) out.push("not a TABLE or LIST query");
	if (/#[A-Za-z]/.test(rawQuery.replace(/\{\{sf:[^}]*\}\}/g, ""))) out.push("hardcoded tag literal (use {{sf:tag.<kind>}})");
	if (/file\.folder/.test(rawQuery)) out.push("selects by folder");

	let query;
	try {
		query = parseDql(extractQueryBlocks(withDefaultTags(source))[0]!.body);
	} catch (e) {
		return [...out, `query outside the section DQL subset: ${(e as Error).message}`];
	}
	const folders = new Set(schemas.flatMap((s) => (s.folder ? [s.folder, ...s.folder.split("/")] : [])));
	const tagValues = new Set(Object.values(DEFAULT_ENTITY_TAGS).map((t) => `#${t}`));
	for (const literal of stringLiterals(query)) {
		if (tagValues.has(literal)) continue; // a resolved {{sf:tag.*}} token
		if (literal.includes("/") || folders.has(literal)) out.push(`hardcoded folder or path literal "${literal}"`);
	}
	const { page, self, tags } = fieldReferences(query);
	const tagged = schemas.filter((s) => s.tag !== "" && tags.includes(s.tag));
	if (tagged.length !== tags.length) out.push(`FROM reads a tag no schema declares: ${tags.join(", ")}`);
	const readable = new Set(tagged.flatMap((s) => [...fieldsOfKind(schemas, s.entity)]));
	for (const field of page) if (!readable.has(field)) out.push(`reads ${field}, which the queried tag's schema does not declare`);
	const own = expectedKind ? fieldsOfKind(schemas, expectedKind) : new Set<string>();
	for (const field of self) if (!own.has(field)) out.push(`reads this.${field}, which the ${expectedKind} schema does not declare`);
	return out;
}

describe("the shipped catalog/sections/", () => {
	it("holds the seven built-in sections, each bound to its kind", () => {
		expect(sectionSources().map(([f]) => f)).toEqual(Object.keys(SECTION_FILE_KINDS).sort());
		for (const kind of Object.values(SECTION_FILE_KINDS)) expect(SCHEMA_KINDS).toContain(kind);
	});

	it.each(sectionSources())("%s is a sound section view: placement, one kind, DQL, schema fields, tag tokens only", (file, source) => {
		expect(sectionViolations(file, source, readSchemaEntities())).toEqual([]);
	});

	it("is not part of the browsable catalog: buildCatalog skips a sections/ subfolder", async () => {
		const [, view] = sectionSources().find(([f]) => f === "scenes-here.md")!;
		const index = await build({ "point-of-view.md": DQL_NOTE, "sections/scenes-here.md": view });
		expect(index.entries.map((e) => e.id)).toEqual(["point-of-view"]);
	});

	// The check must catch what it claims to: each mutation of a sound view is refused.
	it.each([
		["a hardcoded folder in FROM", (s: string) => s.replace(/FROM #\{\{sf:tag\.scene\}\}/, 'FROM "10 Manuscript"'), /subset/],
		["a folder test in WHERE", (s: string) => s.replace(/WHERE /, 'WHERE contains(file.folder, "10 Manuscript") AND '), /folder/],
		["a hardcoded tag", (s: string) => s.replace("#{{sf:tag.scene}}", "#manuscript/scene"), /hardcoded tag/],
		["an unknown field", (s: string) => s.replace("contains(location, this.file.link)", "contains(place, this.file.link)"), /reads place/],
		["a field of another kind", (s: string) => s.replace("status AS Status", "role AS Status"), /reads role/],
		["a wrong kind", (s: string) => s.replace("sf-kinds: [location]", "sf-kinds: [character]"), /sf-kinds/],
		["two kinds", (s: string) => s.replace("sf-kinds: [location]", "sf-kinds: [location, scene]"), /sf-kinds/],
		["no section placement", (s: string) => s.replace("sf-placement: section", "sf-placement: tab"), /sf-placement/],
		["a folder token", (s: string) => s.replace("FROM #{{sf:tag.scene}}", "FROM #{{sf:tag.scene}} AND {{sf:folderScope}}"), /not a tag token/],
		["no explanatory paragraph", (s: string) => s.replace(/\n---\n[\s\S]*?```dataview/, "\n---\n\n```dataview"), /explanatory paragraph/],
	])("refuses scenes-here.md with %s", (_label, mutate, reason) => {
		const [, source] = sectionSources().find(([f]) => f === "scenes-here.md")!;
		const mutated = mutate(source);
		expect(mutated).not.toBe(source);
		const violations = sectionViolations("scenes-here.md", mutated, readSchemaEntities());
		expect(violations.join("\n")).toMatch(reason);
	});
});

// ---------------------------------------------------------------------------
// (e) a curated Dataview view installs from the catalog
// ---------------------------------------------------------------------------

/** An in-memory vault (Vault API) whose writes are real files the metadata cache then sees. */
function makeVault() {
	const app = new App();
	const { files } = wireMemoryVault(app);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const fm = /^---\n([\s\S]*?)\n---/.exec(files.get(f.path) ?? "")?.[1];
		return fm === undefined ? null : { frontmatter: parseYaml(fm) as Record<string, unknown> };
	});
	return { app, files };
}

function makeStore() {
	let data: StoryForgeData = { views: {} };
	const port: PluginDataPort = { load: async () => structuredClone(data), save: async (d) => { data = structuredClone(d as StoryForgeData); } };
	return { store: new ViewStore(port), views: (): Record<string, ViewRecord> => data.views ?? {} };
}

async function dataviewEntry(overrides: Partial<CatalogEntry> = {}): Promise<CatalogEntry> {
	const index = await build({ "point-of-view.md": DQL_NOTE });
	return { ...index.entries[0]!, ...overrides } as CatalogEntry;
}

function service(app: App, store: ViewStore, entry: CatalogEntry, consent = vi.fn(async () => null as { version: number; checksum: string } | null), folder = "00 Meta/Bases") {
	const gate = { requestConsentForQuery: consent } as unknown as ConsentGate;
	const svc = new CatalogService({ version: "1", entries: [entry] }, {
		app, gate, store, curatedBasesFolder: folder,
	});
	return { svc, consent };
}

function realGate(app: App, store: ViewStore): ConsentGate {
	return new ConsentGate(app, { get: () => ({}) }, { isDvJsEnabled: () => true }, store, async () => null, () => ({ tag: "", excludedFolders: [] }));
}

describe("CatalogService — installing a curated Dataview view", () => {
	it("writes the note into the repo folder and stores a from-repo Dataview collection for the Workbench", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		const entry = await dataviewEntry();
		const { svc, consent } = service(app, store, entry);

		expect(await svc.install(entry.id)).toEqual({ ok: true, path: "00 Meta/Bases/point-of-view.md" });
		expect(files.get("00 Meta/Bases/point-of-view.md")).toBe(DQL_NOTE);
		const [record] = Object.values(views());
		expect(record).toMatchObject({
			provenance: "curated", kind: "collection", engine: "dataview-dql", enabled: true,
			source: "00 Meta/Bases/point-of-view.md", commandName: "Point of view", catalogId: "point-of-view",
			surfaces: { anvil: false, workbench: true },
		});
		expect(record!.generated).toBeUndefined();
		// Declarative: no consent modal (PRD F7 AC 8).
		expect(consent).not.toHaveBeenCalled();
		// The gate, reading the written note itself, agrees it may draw.
		expect((await realGate(app, store).evaluate(record!)).status).toBe("consented");
	});

	it("stays consented after the user edits the installed note: DQL never drifts", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		const entry = await dataviewEntry();
		await service(app, store, entry).svc.install(entry.id);
		files.set("00 Meta/Bases/point-of-view.md", DQL_NOTE.replace("WHERE contains(pov, this.file.link)", "WHERE contains(characters, this.file.link)").replace("sf-version: 2", "sf-version: 5"));
		const [record] = Object.values(views());
		expect((await realGate(app, store).evaluate(record!)).status).toBe("consented");
		expect((await realGate(app, store).evaluate({ ...record!, enabled: false })).status).toBe("disabled");
	});

	it("reports an installed entry as up to date instead of installing it twice", async () => {
		const { app } = makeVault();
		const { store, views } = makeStore();
		const entry = await dataviewEntry();
		const { svc } = service(app, store, entry);
		await svc.install(entry.id);
		expect(await svc.install(entry.id)).toEqual({ ok: false, reason: "up-to-date: already installed" });
		expect(Object.keys(views())).toHaveLength(1);
	});

	it("fails closed when the query does not match the checksum the catalog recorded", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		const entry = await dataviewEntry({ queryChecksum: "sha256:" + "0".repeat(64) });
		const { svc } = service(app, store, entry);
		const result = await svc.install(entry.id);
		expect(result.ok).toBe(false);
		expect(!result.ok && result.reason).toMatch(/checksum/);
		expect(files.size).toBe(0);
		expect(views()).toEqual({});
	});

	it("asks before installing a DataviewJS entry, and writes nothing when declined", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		const index = await build({ "web.md": note("sf-version: 3\nsf-name: Web\n", ["dataviewjs", "dv.list([])\n"]) });
		const entry = index.entries[0]!;
		const { svc, consent } = service(app, store, entry);

		const result = await svc.install(entry.id);
		expect(consent).toHaveBeenCalledWith(expect.objectContaining({ engine: "dataviewjs", body: "dv.list([])\n", sourcePath: "00 Meta/Bases/web.md" }));
		expect(result).toEqual({ ok: false, reason: "consent declined" });
		expect(files.size).toBe(0);
		expect(views()).toEqual({});
	});

	it("installs a DataviewJS entry the user approved, with the approval stored", async () => {
		const { app } = makeVault();
		const { store, views } = makeStore();
		const index = await build({ "web.md": note("sf-version: 3\nsf-name: Web\n", ["dataviewjs", "dv.list([])\n"]) });
		const entry = index.entries[0]!;
		const tokens = { version: 3, checksum: await computeChecksum("dv.list([])\n") };
		const { svc } = service(app, store, entry, vi.fn(async () => tokens));
		expect((await svc.install(entry.id)).ok).toBe(true);
		const [record] = Object.values(views());
		expect(record).toMatchObject({ engine: "dataviewjs", okayed: tokens, enabled: true });
		expect((await realGate(app, store).evaluate(record!)).status).toBe("consented");
	});
});

/** Select the catalog modal's first row (L10, Q3: nothing is selected on open). */
async function selectFirstRow(): Promise<void> {
	const row = await vi.waitFor(() => {
		const r = document.body.querySelector<HTMLElement>(".sf-catalog-row");
		if (!r) throw new Error("no row");
		return r;
	});
	row.click();
}

describe("Browse repo… — a curated Dataview view in the catalog list", () => {
	const buttons = (): string[] => [...document.body.querySelectorAll("button")].map((b) => b.textContent ?? "");

	it("offers Install, and after installing lists it as installed rather than as an update", async () => {
		const { app } = makeVault();
		const { store } = makeStore();
		const entry = await dataviewEntry();
		const { svc } = service(app, store, entry);

		const before = new BrowseOfficialModal(app, svc, store);
		before.open();
		await selectFirstRow();
		expect(buttons()).toContain("Install");
		before.close();
		document.body.innerHTML = "";

		await svc.install(entry.id);
		const after = new BrowseOfficialModal(app, svc, store);
		after.open();
		await vi.waitFor(() => expect(document.body.querySelector(".sf-catalog-row .sf-catalog-status")?.textContent).toBe("✓ Installed"));
		await selectFirstRow();
		expect(buttons()).not.toContain("Update");
		expect(buttons()).not.toContain("Install");
		after.close();
		document.body.innerHTML = "";
	});

	it("shows as 'Installs to' the file Install then writes, and says so after installing (L10c, L10e)", async () => {
		const { app, files } = makeVault();
		const { store } = makeStore();
		const entry = await dataviewEntry();
		const modal = new BrowseOfficialModal(app, service(app, store, entry, undefined, "My Folder").svc, store);
		modal.open();
		await selectFirstRow();
		expect(document.body.querySelector(".sf-catalog-path")?.textContent).toBe("My Folder/point-of-view.md");
		[...document.body.querySelectorAll("button")].find((b) => b.textContent === "Install")!.click();
		await vi.waitFor(() =>
			expect(document.body.querySelector(".sf-picker-feedback")?.textContent).toBe(
				"Installed to My Folder/point-of-view.md. It is in Library › Collections.",
			),
		);
		expect(files.has("My Folder/point-of-view.md")).toBe(true);
		modal.close();
		document.body.innerHTML = "";
	});
});

// ---------------------------------------------------------------------------
// Update: in place, never losing what the user set or wrote (T7.2 review fixes)
// ---------------------------------------------------------------------------

const DQL_BODY_V2 = "TABLE status AS Status, storyDay AS Day\nFROM #manuscript/scene\nWHERE contains(pov, this.file.link)\n";
const DQL_NOTE_V2 = note("sf-view: true\nsf-version: 3\nsf-name: Point of view\n", ["dataview", DQL_BODY_V2]);
const PATH = "00 Meta/Bases/point-of-view.md";

async function bumpedEntry(): Promise<CatalogEntry> {
	return (await build({ "point-of-view.md": DQL_NOTE_V2 })).entries[0]!;
}

/** Install v1, then let the user switch it off and show it in both surfaces. */
async function installedV1() {
	const vault = makeVault();
	const { store, views } = makeStore();
	const v1 = await dataviewEntry();
	await service(vault.app, store, v1).svc.install(v1.id);
	const [id, rec] = Object.entries(views())[0]!;
	await store.setRecord(id, { ...rec, enabled: false, surfaces: { anvil: true, workbench: true }, commandName: "My scenes" });
	return { ...vault, store, views, id };
}

describe("CatalogService — updating an installed Dataview entry", () => {
	it("replaces the stale record in place, keeping what the user set", async () => {
		const { app, files, store, views, id } = await installedV1();
		const v2 = await bumpedEntry();
		expect(await service(app, store, v2).svc.install(v2.id)).toEqual({ ok: true, path: PATH });

		expect(Object.keys(views())).toEqual([id]);
		expect(views()[id]).toMatchObject({
			okayed: { version: 3, checksum: await computeChecksum(DQL_BODY_V2) },
			enabled: false,
			surfaces: { anvil: true, workbench: true },
			commandName: "My scenes",
			catalogId: "point-of-view",
		});
		expect(files.get(PATH)).toBe(DQL_NOTE_V2);
		expect((await realGate(app, store).evaluate({ ...views()[id]!, enabled: true })).status).toBe("consented");
	});

	it("updates the installed note where it is, even after the repo folder setting changed", async () => {
		const { app, files, store, views, id } = await installedV1();
		const v2 = await bumpedEntry();
		expect(await service(app, store, v2, undefined, "Elsewhere").svc.install(v2.id)).toEqual({ ok: true, path: PATH });
		expect(files.get(PATH)).toBe(DQL_NOTE_V2);
		expect(files.has("Elsewhere/point-of-view.md")).toBe(false);
		expect(views()[id]!.source).toBe(PATH);
	});

	it("leaves the installed note as it was when the record cannot be saved", async () => {
		const { app, files, store, views, id } = await installedV1();
		const before = structuredClone(views());
		vi.spyOn(store, "setRecord").mockRejectedValueOnce(new Error("disk full"));
		const v2 = await bumpedEntry();
		const result = await service(app, store, v2).svc.install(v2.id);
		expect(result).toEqual({ ok: false, reason: "persist failed: disk full" });
		expect(files.get(PATH)).toBe(DQL_NOTE);
		expect(views()).toEqual(before);
		expect(views()[id]).toBeDefined();
	});

	it("removes a note it has just created when the record cannot be saved", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		vi.spyOn(store, "setRecord").mockRejectedValueOnce(new Error("disk full"));
		const entry = await dataviewEntry();
		expect((await service(app, store, entry).svc.install(entry.id)).ok).toBe(false);
		expect(files.has(PATH)).toBe(false);
		expect(views()).toEqual({});
	});

	it("refuses to install over a note of the same name it did not install, and writes nothing", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		files.set(PATH, "my own note\n");
		const entry = await dataviewEntry();
		expect(await service(app, store, entry).svc.install(entry.id)).toEqual({
			ok: false,
			reason: `Not installed: ${PATH} already exists. Move, rename or remove it, then install again.`,
		});
		expect(vi.mocked(app.vault.create)).not.toHaveBeenCalled();
		expect(vi.mocked(app.vault.process)).not.toHaveBeenCalled();
		expect(files.get(PATH)).toBe("my own note\n");
		expect(views()).toEqual({});
	});

	it("refuses that before it asks for DataviewJS consent", async () => {
		const { app, files } = makeVault();
		const { store } = makeStore();
		files.set("00 Meta/Bases/web.md", "my own note\n");
		const entry = (await build({ "web.md": note("sf-version: 3\nsf-name: Web\n", ["dataviewjs", "dv.list([])\n"]) })).entries[0]!;
		const { svc, consent } = service(app, store, entry, vi.fn(async () => ({ version: 3, checksum: "x" })));
		expect((await svc.install(entry.id)).ok).toBe(false);
		expect(consent).not.toHaveBeenCalled();
		expect(vi.mocked(app.vault.create)).not.toHaveBeenCalled();
		expect(vi.mocked(app.vault.process)).not.toHaveBeenCalled();
	});

	it("adopts a note with exactly the entry's bytes whose record was lost", async () => {
		const { app, files } = makeVault();
		const { store, views } = makeStore();
		files.set(PATH, DQL_NOTE);
		const entry = await dataviewEntry();
		expect(await service(app, store, entry).svc.install(entry.id)).toEqual({ ok: true, path: PATH });
		expect(Object.values(views())).toHaveLength(1);
		expect(files.get(PATH)).toBe(DQL_NOTE);
	});

	it("fails closed, without throwing, when the installed note cannot be read", async () => {
		const { app, files, store, views } = await installedV1();
		const before = structuredClone(views());
		vi.mocked(app.vault.read).mockRejectedValueOnce(new Error("EACCES"));
		const v2 = await bumpedEntry();
		expect(await service(app, store, v2).svc.install(v2.id)).toEqual({
			ok: false,
			reason: `Not updated: could not read ${PATH}: EACCES`,
		});
		expect(files.get(PATH)).toBe(DQL_NOTE);
		expect(views()).toEqual(before);
	});

	it("refuses to update a note whose prose the user edited, outside the query block", async () => {
		const { app, files, store, views, id } = await installedV1();
		expect(views()[id]!.installedSourceChecksum).toBe(await computeChecksum(DQL_NOTE));
		const edited = DQL_NOTE.replace("A curated view.", "My notes on this view.");
		files.set(PATH, edited);
		const before = structuredClone(views());
		const v2 = await bumpedEntry();
		expect(await service(app, store, v2).svc.install(v2.id)).toEqual({
			ok: false,
			reason: `Not updated: ${PATH} was edited after it was installed, and updating would overwrite those edits.`,
		});
		expect(files.get(PATH)).toBe(edited);
		expect(views()).toEqual(before);
	});

	it("records the updated note's whole-file checksum", async () => {
		const { app, store, views, id } = await installedV1();
		const v2 = await bumpedEntry();
		await service(app, store, v2).svc.install(v2.id);
		expect(views()[id]!.installedSourceChecksum).toBe(v2.checksum);
	});

	it("falls back to the query block for a record installed before the whole-note checksum existed", async () => {
		const { app, files, store, views, id } = await installedV1();
		const { installedSourceChecksum: _dropped, ...legacy } = views()[id]!;
		await store.setRecord(id, legacy);
		files.set(PATH, DQL_NOTE.replace("A curated view.", "My notes on this view."));
		const v2 = await bumpedEntry();
		expect((await service(app, store, v2).svc.install(v2.id)).ok).toBe(true);
	});

	it("refuses to update a note the user has edited, and changes nothing", async () => {
		const { app, files, store, views } = await installedV1();
		const edited = DQL_NOTE.replace("TABLE status AS Status", "TABLE status AS Status, pov AS POV");
		files.set(PATH, edited);
		const before = structuredClone(views());
		const v2 = await bumpedEntry();
		expect(await service(app, store, v2).svc.install(v2.id)).toEqual({
			ok: false,
			reason: `Not updated: ${PATH} was edited after it was installed, and updating would overwrite those edits.`,
		});
		expect(files.get(PATH)).toBe(edited);
		expect(views()).toEqual(before);
	});
});

describe("Browse repo… — a refused install is shown in the modal", () => {
	it("shows the reason inline when Install is refused", async () => {
		const { app, files } = makeVault();
		const { store } = makeStore();
		files.set(PATH, "my own note\n");
		const entry = await dataviewEntry();
		const modal = new BrowseOfficialModal(app, service(app, store, entry).svc, store);
		modal.open();
		await selectFirstRow();
		const install = await vi.waitFor(() => {
			const b = [...document.body.querySelectorAll("button")].find((x) => x.textContent === "Install");
			if (!b) throw new Error("no Install");
			return b;
		});
		install.click();
		await vi.waitFor(() =>
			expect(document.body.querySelector(".sf-picker-feedback")?.textContent).toBe(
				`Not installed: ${PATH} already exists. Move, rename or remove it, then install again.`,
			),
		);
		modal.close();
		document.body.innerHTML = "";
	});
});

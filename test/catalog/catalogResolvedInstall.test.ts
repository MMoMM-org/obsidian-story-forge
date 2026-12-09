/**
 * Catalog installs resolve tag placeholders (spec 011 T5.2, ADR-60).
 *
 * The catalog index checksums the unresolved source; an install verifies that,
 * writes the source resolved with the tags in force, and records both
 * versions: `catalogChecksum` (which catalog version) and
 * `installedSourceChecksum` (what is on disk), plus `installedParams` (tags, folders).
 * A freshly installed file is then neither "edited" nor "update available".
 * Records without `catalogChecksum` keep the okayed-based comparison.
 *
 * @ref PRD/F5-AC1
 * @ref SDD/AC F5, item 1
 * @ref SDD/ADR-60
 */

import { describe, it, expect, vi } from "vitest";
import { App, wireMemoryVault } from "obsidian";
import { computeChecksum } from "consent/checksum";
import { CatalogService } from "catalog/CatalogService";
import { BrowseOfficialModal } from "catalog/BrowseOfficialModal";
import { isCurrentInstall, type BasesCatalogEntry, type CatalogEntry, type DataviewCatalogEntry } from "catalog/catalogTypes";
import { extractQueryBlocks } from "import/queryBlocks";
import { ViewStore } from "store/ViewStore";
import type { ViewRecord } from "store/types";
import type { ConsentGate } from "consent/ConsentGate";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import type { FolderScope } from "scoping/folderScope";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";
import { parse as parseYaml } from "yaml";

const TAGS: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "people", scene: "story/scene" };
const BASE_SRC = 'filters: file.hasTag("{{sf:tag.character}}")\nviews:\n  - type: table\n    name: Cast\n';
const BASE_V2 = 'filters: file.hasTag("{{sf:tag.character}}")\nviews:\n  - type: table\n    name: Cast v2\n';
const BASE_PATH = "00 Meta/Bases/cast.base";
const DQL_BODY = "LIST FROM #{{sf:tag.scene}}\n";
const DQL_SRC = `---\nsf-version: 1\nsf-name: Scenes\n---\n\n\`\`\`dataview\n${DQL_BODY}\`\`\`\n`;
const DQL_PATH = "00 Meta/Bases/scenes.md";
// Shipped DataviewJS entries cannot carry placeholders (build-catalog refuses them, ADR-62);
// this hand-built entry checks that the consent gate still sees what the install writes.
const JS_BODY = 'dv.list(dv.pages("#{{sf:tag.character}}").file.name)\n';
const JS_SRC = `---\nsf-version: 2\nsf-name: Cast list\n---\n\n\`\`\`dataviewjs\n${JS_BODY}\`\`\`\n`;

async function basesEntry(source = BASE_SRC): Promise<BasesCatalogEntry> {
	return { id: "cast", name: "Cast", engine: "bases", source, checksum: await computeChecksum(source) };
}

async function dqlEntry(): Promise<DataviewCatalogEntry> {
	return {
		id: "scenes", name: "Scenes", engine: "dataview-dql", source: DQL_SRC,
		checksum: await computeChecksum(DQL_SRC), version: 1, queryChecksum: await computeChecksum(DQL_BODY),
	};
}

async function jsEntry(): Promise<DataviewCatalogEntry> {
	return {
		id: "cast-list", name: "Cast list", engine: "dataviewjs", source: JS_SRC,
		checksum: await computeChecksum(JS_SRC), version: 2, queryChecksum: await computeChecksum(JS_BODY),
	};
}

/** A gate that grants, returning what ConsentGate returns on Enable: the version and the checksum of the body shown. */
function grantingGate() {
	const requestConsentForQuery = vi.fn(async (q: { body: string; version: number }) => ({ version: q.version, checksum: await computeChecksum(q.body) }));
	return { gate: { requestConsentForQuery } as unknown as ConsentGate, requestConsentForQuery };
}

function makeStore(initial: Record<string, ViewRecord> = {}): ViewStore {
	const data = { views: { ...initial } };
	return new ViewStore({
		load: vi.fn(async () => data),
		save: vi.fn(async (d: unknown) => { data.views = { ...((d as typeof data).views ?? {}) }; }),
	});
}

const gate = {} as unknown as ConsentGate;

function setup(tags: EntityTags = TAGS, consentGate: ConsentGate = gate) {
	const app = new App();
	const mem = wireMemoryVault(app);
	const store = makeStore();
	const service = (...entries: CatalogEntry[]): CatalogService => new CatalogService(
		{ version: "1", entries },
		{ app, gate: consentGate, store, curatedBasesFolder: "00 Meta/Bases", tags: () => tags },
	);
	const only = async (): Promise<ViewRecord> => Object.values(await store.getViews())[0]!;
	return { app, files: mem.files, store, service, only };
}

describe("CatalogService — a Bases install is resolved with the tags in force", () => {
	it("writes the .base selecting the configured character tag", async () => {
		const { files, service } = setup();
		const entry = await basesEntry();
		expect(await service(entry).install(entry.id)).toEqual({ ok: true, path: BASE_PATH });
		expect(files.get(BASE_PATH)).toBe('filters: file.hasTag("people")\nviews:\n  - type: table\n    name: Cast\n');
	});

	it("records the catalog version, the tags and the checksum of the resolved file", async () => {
		const { files, service, only } = setup();
		const entry = await basesEntry();
		await service(entry).install(entry.id);
		const onDisk = await computeChecksum(files.get(BASE_PATH)!);
		expect(onDisk).not.toBe(entry.checksum);
		const rec = await only();
		expect(rec.catalogChecksum).toBe(entry.checksum);
		expect(rec.installedParams).toEqual({ tags: TAGS, folders: DEFAULT_FOLDER_SCOPE });
		expect(rec.installedSourceChecksum).toBe(onDisk);
		expect(rec.okayed).toEqual({ version: 1, checksum: onDisk });
	});

	it("reads a fresh install as up to date, not as an update", async () => {
		const { service } = setup();
		const entry = await basesEntry();
		await service(entry).install(entry.id);
		expect(await service(entry).install(entry.id)).toEqual({ ok: false, reason: "up-to-date: already installed" });
	});

	it("updates a resolved install that was not edited", async () => {
		const { files, service } = setup();
		await service(await basesEntry()).install("cast");
		expect(await service(await basesEntry(BASE_V2)).install("cast")).toEqual({ ok: true, path: BASE_PATH });
		expect(files.get(BASE_PATH)).toContain("Cast v2");
	});

	it("still refuses to update a resolved install the user edited", async () => {
		const { files, service } = setup();
		await service(await basesEntry()).install("cast");
		files.set(BASE_PATH, files.get(BASE_PATH)!.replace("Cast", "Mine"));
		const result = await service(await basesEntry(BASE_V2)).install("cast");
		expect(result.ok).toBe(false);
		expect(files.get(BASE_PATH)).toContain("Mine");
	});

	it("adopts a file that already holds exactly the resolved text", async () => {
		const { files, service } = setup();
		files.set(BASE_PATH, 'filters: file.hasTag("people")\nviews:\n  - type: table\n    name: Cast\n');
		expect((await service(await basesEntry()).install("cast")).ok).toBe(true);
	});

	it("fails closed, writing nothing, when the source names a placeholder that is not a tag", async () => {
		const { files, store, service } = setup();
		const entry = await basesEntry('filters: file.inFolder("{{sf:fileClassesFolder}}")\n');
		const result = await service(entry).install(entry.id);
		expect(result.ok).toBe(false);
		expect(files.size).toBe(0);
		expect(await store.getViews()).toEqual({});
	});
});

describe("CatalogService — a Dataview install is resolved with the tags in force", () => {
	it("writes the note with the configured scene tag and records both versions", async () => {
		const { files, service, only } = setup();
		const entry = await dqlEntry();
		expect((await service(entry).install(entry.id)).ok).toBe(true);
		const written = files.get(DQL_PATH)!;
		expect(written).toContain("LIST FROM #story/scene\n");
		const rec = await only();
		expect(rec.catalogChecksum).toBe(entry.checksum);
		expect(rec.installedParams).toEqual({ tags: TAGS, folders: DEFAULT_FOLDER_SCOPE });
		expect(rec.installedSourceChecksum).toBe(await computeChecksum(written));
		expect(rec.okayed).toEqual({ version: 1, checksum: await computeChecksum(extractQueryBlocks(written)[0]!.body) });
	});

	it("fails closed, writing nothing, when a resolved tag splits the note into two query blocks", async () => {
		const { files, store, service } = setup({ ...TAGS, scene: "x\n```\n\n```dataview\nLIST" });
		const entry = await dqlEntry();
		const result = await service(entry).install(entry.id);
		expect(result).toEqual({ ok: false, reason: "resolve failed: the resolved note has no single query block" });
		expect(files.size).toBe(0);
		expect(await store.getViews()).toEqual({});
	});

	it("reads a fresh install as up to date", async () => {
		const { service } = setup();
		const entry = await dqlEntry();
		await service(entry).install(entry.id);
		expect(await service(entry).install(entry.id)).toEqual({ ok: false, reason: "up-to-date: already installed" });
	});
});

describe("CatalogService — a DataviewJS install asks consent for the resolved block", () => {
	it("shows the consent modal the resolved body and records its checksum as okayed", async () => {
		const consent = grantingGate();
		const { files, service, only } = setup(TAGS, consent.gate);
		const entry = await jsEntry();
		expect((await service(entry).install(entry.id)).ok).toBe(true);
		const resolvedBody = 'dv.list(dv.pages("#people").file.name)\n';
		const shown = consent.requestConsentForQuery.mock.calls[0]![0].body;
		expect(shown).toBe(resolvedBody);
		expect(shown).not.toContain("{{sf:");
		expect(extractQueryBlocks(files.get("00 Meta/Bases/cast-list.md")!)[0]!.body).toBe(resolvedBody);
		expect((await only()).okayed).toEqual({ version: 2, checksum: await computeChecksum(resolvedBody) });
	});
});

describe("CatalogService — an empty tag in force refuses the install", () => {
	// The registry's normalizeEntityTags turns an empty stored tag into the default, so production
	// cannot reach this; the tag source is a plain getter, and CatalogService must still fail closed.
	it("returns a resolve failure naming the empty tag and writes nothing", async () => {
		const { files, store, service } = setup({ ...TAGS, character: "" });
		const entry = await basesEntry();
		const result = await service(entry).install(entry.id);
		expect(result).toEqual({ ok: false, reason: 'resolve failed: Artifact placeholder "tag.character" resolves to an empty tag' });
		expect(files.size).toBe(0);
		expect(await store.getViews()).toEqual({});
	});
});

describe("CatalogService — the tag source defaults to the shipped tags", () => {
	it("resolves with the default tags when no tag source is given", async () => {
		const app = new App();
		const mem = wireMemoryVault(app);
		const entry = await basesEntry();
		await new CatalogService({ version: "1", entries: [entry] }, { app, gate, store: makeStore(), curatedBasesFolder: "00 Meta/Bases" }).install("cast");
		expect(mem.files.get(BASE_PATH)).toContain(`file.hasTag("${DEFAULT_ENTITY_TAGS.character}")`);
	});
});

describe("isCurrentInstall — which catalog version a record holds", () => {
	const rec = (over: Partial<ViewRecord>): ViewRecord => ({
		provenance: "curated", enabled: true, okayed: null, source: "x", engine: "bases",
		command: false, kind: "collection", surfaces: { anvil: true, workbench: false }, ...over,
	});

	it("compares catalogChecksum with the entry's checksum when the record has one", async () => {
		const entry = await dqlEntry();
		expect(isCurrentInstall(rec({ catalogChecksum: entry.checksum, okayed: { version: 1, checksum: "sha256:other" } }), entry)).toBe(true);
		expect(isCurrentInstall(rec({ catalogChecksum: "sha256:old", okayed: { version: 1, checksum: entry.queryChecksum } }), entry)).toBe(false);
	});

	it("falls back to okayed for a legacy record without catalogChecksum", async () => {
		const dql = await dqlEntry();
		const base = await basesEntry();
		expect(isCurrentInstall(rec({ okayed: { version: 1, checksum: dql.queryChecksum } }), dql)).toBe(true);
		expect(isCurrentInstall(rec({ okayed: { version: 1, checksum: dql.checksum } }), dql)).toBe(false);
		expect(isCurrentInstall(rec({ okayed: { version: 1, checksum: base.checksum } }), base)).toBe(true);
		expect(isCurrentInstall(rec({ okayed: null }), base)).toBe(false);
	});
});

describe("BrowseOfficialModal — a resolved install reads as installed", () => {
	it("shows Installed, not Update available, for a record whose okayed is the resolved file", async () => {
		const { app, store, service } = setup();
		const entry = await basesEntry();
		const svc = service(entry);
		await svc.install(entry.id);
		new BrowseOfficialModal(app, svc, store).open();
		await vi.waitFor(() => {
			const status = document.body.querySelector(".sf-catalog-row .sf-catalog-status")?.textContent ?? "";
			if (status === "") throw new Error("not rendered");
			expect(status).not.toBe("Update available");
		});
		document.body.innerHTML = "";
	});
});

describe("CatalogService — a Bases install follows the folder scope (spec 015 T3.1)", () => {
	const SCOPED_SRC = 'filters:\n  and:\n    - file.hasTag("{{sf:tag.character}}")\n    - {{sf:folderScope}}\nviews:\n  - type: table\n    name: Cast\n';
	const install = async (folders?: () => FolderScope): Promise<string | undefined> => {
		const app = new App();
		const mem = wireMemoryVault(app);
		const entry = await basesEntry(SCOPED_SRC);
		const deps = { app, gate, store: makeStore(), curatedBasesFolder: "00 Meta/Bases", tags: () => TAGS };
		await new CatalogService({ version: "1", entries: [entry] }, folders ? { ...deps, folders } : deps).install("cast");
		return mem.files.get(BASE_PATH);
	};
	const andOf = (text: string | undefined): unknown => (parseYaml(text ?? "") as { filters: { and: unknown } }).filters.and;

	it("writes the folder scope it is given", async () => {
		const text = await install(() => ({ included: ["Novels"], excluded: [] }));
		expect(andOf(text)).toEqual(['file.hasTag("people")', { or: ['file.inFolder("Novels")'] }]);
	});

	it("writes no folder clause for an empty scope", async () => {
		const text = await install(() => ({ included: [], excluded: [] }));
		expect(andOf(text)).toEqual(['file.hasTag("people")']);
	});

	it("excludes the default meta folder when no folder source is given", async () => {
		const text = await install();
		expect(andOf(text)).toEqual(['file.hasTag("people")', { not: ['file.inFolder("00 Meta")'] }]);
	});
	it("records the tags and the folder scope it resolved with (spec 015 T3.2)", async () => {
		const app = new App();
		wireMemoryVault(app);
		const store = makeStore();
		const folders: FolderScope = { included: ["Novels"], excluded: ["Novels/Notes"] };
		const deps = { app, gate, store, curatedBasesFolder: "00 Meta/Bases", tags: () => TAGS, folders: () => folders };
		await new CatalogService({ version: "1", entries: [await basesEntry(SCOPED_SRC)] }, deps).install("cast");
		const [record] = Object.values(await store.getViews());
		expect(record?.installedParams).toEqual({ tags: TAGS, folders });
	});
});

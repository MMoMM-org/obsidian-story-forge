/**
 * Catalog installs follow a tag change (spec 011 T5.3, ADR-60 mirroring ADR-59).
 *
 * `planReresolve(p(tags))` lists the installs whose catalog version is unchanged and which use a tag
 * that differs from the one they were written with: `retag` when the file is unedited,
 * `skip-edited` when it was edited. `retag(items, tags, sink)` rewrites the unedited ones with the
 * new tags, updates their records and hands the journal one `managed` entry per rewritten file.
 *
 * @ref PRD/F5-AC2, F5-AC3
 * @ref SDD/AC F5, item 2
 * @ref SDD/ADR-60, ADR-59
 * @ref spec 015 PRD/F3 AC 1,3,4,6; SDD/Runtime View (re-resolve candidacy)
 */

import { describe, it, expect, vi } from "vitest";
import { App, wireMemoryVault, type TFile } from "obsidian";
import { computeChecksum } from "consent/checksum";
import { CatalogService, type ManagedEntry } from "catalog/CatalogService";
import type { BasesCatalogEntry, CatalogEntry, DataviewCatalogEntry } from "catalog/catalogTypes";
import { extractQueryBlocks } from "import/queryBlocks";
import { ViewStore } from "store/ViewStore";
import type { ViewRecord } from "store/types";
import type { ConsentGate } from "consent/ConsentGate";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import type { FolderScope } from "scoping/folderScope";
import type { InstallParams } from "artifacts/resolvePlaceholders";

const OLD: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "people", scene: "story/scene" };
const NEW: EntityTags = { ...OLD, character: "cast" };
const BASE_SRC = 'filters: file.hasTag("{{sf:tag.character}}")\nviews:\n  - type: table\n    name: Cast\n';
const BASE_V2 = 'filters: file.hasTag("{{sf:tag.character}}")\nviews:\n  - type: table\n    name: Cast v2\n';
const BASE_PATH = "00 Meta/Bases/cast.base";
const DQL_BODY = "LIST FROM #{{sf:tag.character}}\n";
const DQL_SRC = `---\nsf-version: 3\nsf-name: People\n---\n\n\`\`\`dataview\n${DQL_BODY}\`\`\`\n`;
const DQL_PATH = "00 Meta/Bases/people.md";
const JS_BODY = 'dv.list(dv.pages("#{{sf:tag.character}}").file.name)\n';
const JS_SRC = `---\nsf-version: 2\nsf-name: Cast list\n---\n\n\`\`\`dataviewjs\n${JS_BODY}\`\`\`\n`;
/** The folder scope installs are written with. */
const SCOPE: FolderScope = { included: ["Novels"], excluded: ["00 Meta"] };
const MOVED: FolderScope = { included: ["Novels", "Drafts"], excluded: ["00 Meta"] };
const SCOPED_SRC = 'filters:\n  and:\n    - file.hasTag("{{sf:tag.character}}")\n    - {{sf:folderScope}}\nviews:\n  - type: table\n    name: Cast\n';

/** The params a plan or rewrite is given: `tags`, and the folder scope (default: the one installs were written with). */
const p = (tags: EntityTags, folders: FolderScope = SCOPE): InstallParams => ({ tags, folders });

async function basesEntry(source = BASE_SRC, id = "cast"): Promise<BasesCatalogEntry> {
	return { id, name: "Cast", engine: "bases", source, checksum: await computeChecksum(source) };
}

async function dataviewEntry(engine: DataviewCatalogEntry["engine"]): Promise<DataviewCatalogEntry> {
	const [id, source, body, version] = engine === "dataview-dql" ? ["people", DQL_SRC, DQL_BODY, 3] : ["cast-list", JS_SRC, JS_BODY, 2];
	return { id, name: id, engine, source, checksum: await computeChecksum(source), version, queryChecksum: await computeChecksum(body) };
}

function makeStore(): ViewStore {
	const data: { views: Record<string, unknown> } = { views: {} };
	return new ViewStore({
		load: vi.fn(async () => data),
		save: vi.fn(async (d: unknown) => { data.views = { ...((d as typeof data).views ?? {}) }; }),
	});
}

/** A gate that grants DataviewJS consent for the body shown. */
const grantingGate = {
	requestConsentForQuery: async (q: { body: string; version: number }) => ({ version: q.version, checksum: await computeChecksum(q.body) }),
} as unknown as ConsentGate;

/** Installs `entries` with `OLD` in force; `service()` then builds a service over `index` (default: the same entries). */
async function installed(...entries: CatalogEntry[]) {
	const app = new App();
	const mem = wireMemoryVault(app);
	const store = makeStore();
	let tags: EntityTags = OLD;
	const service = (...index: CatalogEntry[]): CatalogService => new CatalogService(
		{ version: "1", entries: index.length > 0 ? index : entries },
		{ app, gate: grantingGate, store, curatedBasesFolder: "00 Meta/Bases", tags: () => tags, folders: () => SCOPE },
	);
	for (const e of entries) expect((await service().install(e.id)).ok).toBe(true);
	const idOf = async (catalogId: string): Promise<string> =>
		Object.entries(await store.getViews()).find(([, r]) => r.catalogId === catalogId)![0];
	const recordOf = async (catalogId: string): Promise<ViewRecord> => (await store.getViews())[await idOf(catalogId)]!;
	const setTags = (next: EntityTags): void => { tags = next; };
	return { app, files: mem.files, store, service, idOf, recordOf, setTags };
}

function sinkSpy() {
	const entries: ManagedEntry[] = [];
	return { entries, sink: (e: ManagedEntry): void => { entries.push(e); } };
}

describe("CatalogService.planReresolve — which installs follow a tag change", () => {
	it("plans an unedited install that uses the changed tag as a retag", async () => {
		const { service, idOf } = await installed(await basesEntry());
		expect(await service().planReresolve(p(NEW))).toEqual([{ viewId: await idOf("cast"), path: BASE_PATH, action: "retag" }]);
	});

	it("plans an install the user edited as skip-edited", async () => {
		const { files, service, idOf } = await installed(await basesEntry());
		files.set(BASE_PATH, files.get(BASE_PATH)!.replace("Cast", "Mine"));
		expect(await service().planReresolve(p(NEW))).toEqual([{ viewId: await idOf("cast"), path: BASE_PATH, action: "skip-edited" }]);
	});

	it("leaves out an install that does not use the changed tag", async () => {
		const { service } = await installed(await basesEntry());
		expect(await service().planReresolve(p({ ...OLD, scene: "beat" }))).toEqual([]);
		expect(await service().planReresolve(p(OLD))).toEqual([]);
	});

	it("treats a case-only change of a used tag as a change", async () => {
		const { service } = await installed(await basesEntry());
		expect((await service().planReresolve(p({ ...OLD, character: "People" })))[0]?.action).toBe("retag");
	});

	it("compares with the shipped tags when the record stored none", async () => {
		const { store, service, idOf, recordOf } = await installed(await basesEntry());
		const { installedParams: _dropped, ...rec } = await recordOf("cast");
		await store.setRecord(await idOf("cast"), rec);
		expect(await service().planReresolve(p(OLD))).toHaveLength(1);
		expect(await service().planReresolve(p({ ...DEFAULT_ENTITY_TAGS, scene: "beat" }))).toEqual([]);
	});

	it("leaves out an install whose catalog version moved on: that is an update, not a retag", async () => {
		const { service } = await installed(await basesEntry());
		expect(await service(await basesEntry(BASE_V2)).planReresolve(p(NEW))).toEqual([]);
	});

	it("leaves out a legacy record without catalogChecksum", async () => {
		const { store, service, idOf, recordOf } = await installed(await basesEntry());
		const { catalogChecksum: _dropped, ...rec } = await recordOf("cast");
		await store.setRecord(await idOf("cast"), rec);
		expect(await service().planReresolve(p(NEW))).toEqual([]);
	});

	it("leaves out an install whose file is gone", async () => {
		const { files, service } = await installed(await basesEntry());
		files.delete(BASE_PATH);
		expect(await service().planReresolve(p(NEW))).toEqual([]);
	});

	it("never plans a DataviewJS install: rewriting it would change code the user consented to", async () => {
		const { service } = await installed(await dataviewEntry("dataviewjs"));
		expect(await service().planReresolve(p(NEW))).toEqual([]);
	});
});

describe("CatalogService.reresolve — rewriting unedited installs", () => {
	it("rewrites the .base with the new tag and updates its record", async () => {
		const { files, service, recordOf, setTags } = await installed(await basesEntry());
		const svc = service();
		const result = await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), () => undefined);
		const written = files.get(BASE_PATH)!;
		expect(written).toBe('filters: file.hasTag("cast")\nviews:\n  - type: table\n    name: Cast\n');
		const rec = await recordOf("cast");
		expect(rec.installedSourceChecksum).toBe(await computeChecksum(written));
		expect(rec.okayed).toEqual({ version: 1, checksum: await computeChecksum(written) });
		expect(rec.installedParams).toEqual({ tags: NEW, folders: SCOPE });
		expect(result.updated).toEqual([{ viewId: expect.any(String), path: BASE_PATH }]);
		expect(result.skipped).toEqual([]);
		setTags(NEW);
		expect(await svc.planReresolve(p(NEW))).toEqual([]);
		expect(await svc.install("cast")).toEqual({ ok: false, reason: "up-to-date: already installed" });
	});

	it("records the resolved query block of a rewritten Dataview note as okayed", async () => {
		const { files, service, recordOf } = await installed(await dataviewEntry("dataview-dql"));
		const svc = service();
		await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), () => undefined);
		expect(files.get(DQL_PATH)).toContain("LIST FROM #cast\n");
		const body = extractQueryBlocks(files.get(DQL_PATH)!)[0]!.body;
		expect((await recordOf("people")).okayed).toEqual({ version: 3, checksum: await computeChecksum(body) });
	});

	it("keeps what the user chose on the record", async () => {
		const { store, service, idOf, recordOf } = await installed(await basesEntry());
		await store.setRecord(await idOf("cast"), { ...(await recordOf("cast")), enabled: false, command: true });
		const svc = service();
		await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), () => undefined);
		const rec = await recordOf("cast");
		expect([rec.enabled, rec.command, rec.catalogChecksum]).toEqual([false, true, (await basesEntry()).checksum]);
	});

	it("hands the sink one managed entry per rewritten file with text and record before and after", async () => {
		const { files, service, idOf, recordOf } = await installed(await basesEntry(), await dataviewEntry("dataview-dql"));
		const before = files.get(BASE_PATH)!;
		const recordBefore = await recordOf("cast");
		const svc = service();
		const { entries, sink } = sinkSpy();
		await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), sink);
		expect(entries.map((e) => e.path)).toEqual([BASE_PATH, DQL_PATH]);
		expect(entries[0]).toEqual({
			kind: "managed", path: BASE_PATH, store: "views", id: await idOf("cast"),
			text: { before, after: files.get(BASE_PATH) },
			record: { before: recordBefore, after: await recordOf("cast") },
		});
	});

	it("skips an item planned as skip-edited, leaving the file as it is", async () => {
		const { files, service } = await installed(await basesEntry());
		files.set(BASE_PATH, "mine");
		const svc = service();
		const { entries, sink } = sinkSpy();
		const result = await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), sink);
		expect(result).toEqual({ updated: [], skipped: [{ path: BASE_PATH, reason: "edited" }] });
		expect(files.get(BASE_PATH)).toBe("mine");
		expect(entries).toEqual([]);
	});

	it("keeps to the confirmed plan: a skip-edited item is not written even if the file was restored since", async () => {
		const { files, service } = await installed(await basesEntry());
		const original = files.get(BASE_PATH)!;
		files.set(BASE_PATH, "mine");
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		files.set(BASE_PATH, original);
		expect((await svc.reresolve(plan, p(NEW), () => undefined)).skipped).toEqual([{ path: BASE_PATH, reason: "edited" }]);
		expect(files.get(BASE_PATH)).toBe(original);
	});

	it("skips a file edited after planning, leaving file and record unchanged", async () => {
		const { files, service, recordOf } = await installed(await basesEntry());
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		files.set(BASE_PATH, "edited meanwhile");
		const recordBefore = await recordOf("cast");
		const { entries, sink } = sinkSpy();
		const result = await svc.reresolve(plan, p(NEW), sink);
		expect(result).toEqual({ updated: [], skipped: [{ path: BASE_PATH, reason: "edited" }] });
		expect(files.get(BASE_PATH)).toBe("edited meanwhile");
		expect(await recordOf("cast")).toEqual(recordBefore);
		expect(entries).toEqual([]);
	});

	it("skips a file removed after planning without recreating it", async () => {
		const { files, service } = await installed(await basesEntry());
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		files.delete(BASE_PATH);
		expect((await svc.reresolve(plan, p(NEW), () => undefined)).skipped).toEqual([{ path: BASE_PATH, reason: "missing" }]);
		expect(files.has(BASE_PATH)).toBe(false);
	});

	it("gives a file edited between the check and the write its content back", async () => {
		const { app, files, service } = await installed(await basesEntry());
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		vi.mocked(app.vault.process).mockImplementationOnce(async (file: TFile, fn: (data: string) => string) => {
			const next = fn("typed meanwhile");
			files.set(file.path, next);
			return next;
		});
		const { entries, sink } = sinkSpy();
		expect((await svc.reresolve(plan, p(NEW), sink)).skipped).toEqual([{ path: BASE_PATH, reason: "edited" }]);
		expect(files.get(BASE_PATH)).toBe("typed meanwhile");
		expect(entries).toEqual([]);
	});

	it("reports a file deleted between the check and the write as missing, without leaving it recreated", async () => {
		const { app, files, service } = await installed(await basesEntry());
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		vi.mocked(app.vault.read).mockImplementationOnce(async (file: TFile) => {
			const content = files.get(file.path)!;
			files.delete(file.path);
			return content;
		});
		const { entries, sink } = sinkSpy();
		expect((await svc.reresolve(plan, p(NEW), sink)).skipped).toEqual([{ path: BASE_PATH, reason: "missing" }]);
		expect(files.has(BASE_PATH)).toBe(false);
		expect(entries).toEqual([]);
	});

	it("keeps a finished rewrite as updated when the journal sink throws", async () => {
		const { files, service, recordOf } = await installed(await basesEntry());
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		const throwingSink = (): void => { throw new Error("journal full"); };
		const result = await svc.reresolve(plan, p(NEW), throwingSink);
		expect(result.updated).toEqual([{ viewId: plan[0]!.viewId, path: BASE_PATH }]);
		expect(result.skipped).toEqual([]);
		const written = files.get(BASE_PATH)!;
		expect(written).toContain('file.hasTag("cast")');
		const rec = await recordOf("cast");
		expect(rec.installedSourceChecksum).toBe(await computeChecksum(written));
		expect(rec.installedParams).toEqual({ tags: NEW, folders: SCOPE });
	});

	it("writes nothing when the new record cannot be computed", async () => {
		const { files, service, recordOf } = await installed(await dataviewEntry("dataview-dql"));
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		const before = files.get(DQL_PATH)!;
		const recordBefore = await recordOf("people");
		const resolvedBody = new TextEncoder().encode("LIST FROM #cast\n");
		const digest = crypto.subtle.digest.bind(crypto.subtle);
		const spy = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (alg, data) => {
			const bytes = new Uint8Array(data as ArrayBuffer);
			if (bytes.length === resolvedBody.length && bytes.every((b, i) => b === resolvedBody[i])) throw new Error("digest unavailable");
			return digest(alg, data);
		});
		try {
			const { entries, sink } = sinkSpy();
			const result = await svc.reresolve(plan, p(NEW), sink);
			expect(result.skipped).toEqual([{ path: DQL_PATH, reason: "digest unavailable" }]);
			expect(files.get(DQL_PATH)).toBe(before);
			expect(await recordOf("people")).toEqual(recordBefore);
			expect(entries).toEqual([]);
		} finally {
			spy.mockRestore();
		}
	});

	it("refuses to write from a damaged bundled source", async () => {
		const entry = await basesEntry();
		const { files, service } = await installed(entry);
		const damaged = service({ ...entry, source: `${entry.source}# tampered\n` });
		const before = files.get(BASE_PATH)!;
		const result = await damaged.reresolve(await damaged.planReresolve(p(NEW)), p(NEW), () => undefined);
		expect(result.skipped[0]?.reason).toMatch(/^checksum mismatch/);
		expect(files.get(BASE_PATH)).toBe(before);
	});

	it("goes on with the other items when one write fails", async () => {
		const { app, files, service, recordOf } = await installed(await basesEntry(), await dataviewEntry("dataview-dql"));
		vi.mocked(app.vault.process).mockImplementation(async (file: TFile, fn: (data: string) => string) => {
			if (file.path === BASE_PATH) throw new Error("disk full");
			const next = fn(files.get(file.path)!);
			files.set(file.path, next);
			return next;
		});
		const recordBefore = await recordOf("cast");
		const svc = service();
		const result = await svc.reresolve(await svc.planReresolve(p(NEW)), p(NEW), () => undefined);
		expect(result.skipped).toEqual([{ path: BASE_PATH, reason: "write failed: disk full" }]);
		expect(result.updated.map((u) => u.path)).toEqual([DQL_PATH]);
		expect(files.get(DQL_PATH)).toContain("#cast");
		expect(await recordOf("cast")).toEqual(recordBefore);
	});

	it("restores the file when its record cannot be saved", async () => {
		const { files, store, service } = await installed(await basesEntry());
		const before = files.get(BASE_PATH)!;
		const svc = service();
		const plan = await svc.planReresolve(p(NEW));
		vi.spyOn(store, "setRecord").mockRejectedValueOnce(new Error("store locked"));
		const { entries, sink } = sinkSpy();
		const result = await svc.reresolve(plan, p(NEW), sink);
		expect(result.skipped).toEqual([{ path: BASE_PATH, reason: "persist failed: store locked" }]);
		expect(files.get(BASE_PATH)).toBe(before);
		expect(entries).toEqual([]);
	});

	it("skips an item whose catalog version moved on after planning", async () => {
		const { files, service } = await installed(await basesEntry());
		const plan = await service().planReresolve(p(NEW));
		const before = files.get(BASE_PATH)!;
		const result = await service(await basesEntry(BASE_V2)).reresolve(plan, p(NEW), () => undefined);
		expect(result.skipped).toEqual([{ path: BASE_PATH, reason: "no longer a retag" }]);
		expect(files.get(BASE_PATH)).toBe(before);
	});
});

describe("CatalogService.planReresolve / reresolve — installs follow a folder scope change (spec 015 T3.2)", () => {
	it("records the folder scope an install was written with", async () => {
		const { recordOf } = await installed(await basesEntry(SCOPED_SRC));
		expect((await recordOf("cast")).installedParams).toEqual({ tags: OLD, folders: SCOPE });
	});

	it("plans an unedited install that uses the folder scope as a retag when the scope changed", async () => {
		const { service, idOf } = await installed(await basesEntry(SCOPED_SRC));
		expect(await service().planReresolve(p(OLD, MOVED))).toEqual([{ viewId: await idOf("cast"), path: BASE_PATH, action: "retag" }]);
	});

	it("plans an edited install that uses the folder scope as skip-edited", async () => {
		const { files, service, idOf } = await installed(await basesEntry(SCOPED_SRC));
		files.set(BASE_PATH, `${files.get(BASE_PATH)!}# mine\n`);
		expect(await service().planReresolve(p(OLD, MOVED))).toEqual([{ viewId: await idOf("cast"), path: BASE_PATH, action: "skip-edited" }]);
	});

	it("leaves out an install whose recorded scope equals the current one", async () => {
		const { service } = await installed(await basesEntry(SCOPED_SRC));
		expect(await service().planReresolve(p(OLD, { included: ["/Novels/"], excluded: ["00 Meta"] }))).toEqual([]);
	});

	it("leaves out an install that does not use the folder scope", async () => {
		const { service } = await installed(await basesEntry(), await dataviewEntry("dataview-dql"));
		expect(await service().planReresolve(p(OLD, MOVED))).toEqual([]);
	});

	it("leaves out an install without recorded folders: a folder change is not a re-resolve for it", async () => {
		const { store, service, idOf, recordOf } = await installed(await basesEntry(SCOPED_SRC));
		const rec = await recordOf("cast");
		await store.setRecord(await idOf("cast"), { ...rec, installedParams: { tags: OLD } });
		expect(await service().planReresolve(p(OLD, MOVED))).toEqual([]);
		expect(await service().planReresolve(p(NEW, MOVED))).toHaveLength(1);
	});

	it("never plans a record the writer imported", async () => {
		const { files, store, service } = await installed(await basesEntry(SCOPED_SRC));
		files.set("Mine/cast.base", files.get(BASE_PATH)!);
		await store.setRecord("imported", {
			provenance: "imported", enabled: true, source: "Mine/cast.base", engine: "bases", command: false,
			kind: "collection", surfaces: { anvil: true, workbench: false }, okayed: null,
			installedParams: { tags: OLD, folders: SCOPE },
		});
		expect((await service().planReresolve(p(OLD, MOVED))).map((i) => i.viewId)).not.toContain("imported");
	});

	it("rewrites an unedited install with the new scope and records it", async () => {
		const { files, service, recordOf } = await installed(await basesEntry(SCOPED_SRC));
		const svc = service();
		const result = await svc.reresolve(await svc.planReresolve(p(OLD, MOVED)), p(OLD, MOVED), () => undefined);
		expect(result.updated).toEqual([{ viewId: expect.any(String), path: BASE_PATH }]);
		const written = files.get(BASE_PATH)!;
		expect(written).toContain('file.inFolder("Drafts")');
		const rec = await recordOf("cast");
		expect(rec.installedParams).toEqual({ tags: OLD, folders: MOVED });
		expect(rec.installedSourceChecksum).toBe(await computeChecksum(written));
		expect(await svc.planReresolve(p(OLD, MOVED))).toEqual([]);
	});
});

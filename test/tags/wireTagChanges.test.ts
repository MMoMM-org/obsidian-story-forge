/**
 * wireTagChanges — the service bound to the real registry, stores, journal and writers (spec 011
 * T8.2). One request end to end: plan over the vault (artifact record paths excluded), confirm,
 * apply as one step on the real journal, and undo it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockCachedMetadata, createMockTagCache, type TFile } from "../__mocks__/obsidian";
import { ArtifactStore } from "artifacts/ArtifactStore";
import { CatalogService } from "catalog/CatalogService";
import type { ConsentGate } from "consent/ConsentGate";
import type { FolderScope } from "scoping/folderScope";
import { installWriteRecorder } from "inspector/frontmatterWriter";
import { createDataFile } from "store/dataFileQueue";
import { ViewStore } from "store/ViewStore";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { TagChangeChoice } from "tags/applyTagChange";
import type { TagChangePlan } from "tags/planTagChange";
import { wireTagChanges } from "tags/wireTagChanges";
import { artifactRecordTarget, viewRecordTarget } from "undo/undoTargets";
import { createUndoJournal } from "undo/undoJournal";
import { fakeStore } from "../undo/journalHarness";
import { note, rig, split, stopRigs } from "./fixtures/renameRig";

const FROM = DEFAULT_ENTITY_TAGS.character;
const NOTE = "20 Characters/Mara.md";
const RECORDED = "Meta/Classes/fc-character.md";
const FOLDERS = { fileClassesFolder: "Meta/Classes", templatesFolder: "Meta/Templates", schemaFolder: "Meta/Schema", sectionsFolder: "Meta/Sections" };

afterEach(() => {
	stopRigs();
	vi.restoreAllMocks();
});

async function wired(choice: TagChangeChoice | null, scope: FolderScope = { included: [], excluded: ["Meta"] }) {
	const r = rig();
	stopRigs(); // keep the rig's vault; the journal below applies setting and managed entries
	let data: unknown = {};
	const dataFile = createDataFile({ load: async () => structuredClone(data), save: async (d: unknown) => { data = structuredClone(d); } });
	const artifactStore = new ArtifactStore(dataFile);
	await artifactStore.load();
	const viewStore = new ViewStore(dataFile);
	let stored: unknown = {};
	const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	let restore: ReturnType<typeof installWriteRecorder>["restore"] | null = null;
	const journal = createUndoJournal({
		app: r.app, store: fakeStore(), persist: () => true, notify: () => undefined, restore: () => restore!,
		targets: { entityTags: registry, folderScope: { current: () => ({ included: [], excluded: [] }), set: () => Promise.reject(new Error("unused")) }, managed: { artifacts: artifactRecordTarget(artifactStore), views: viewRecordTarget(viewStore) } },
	});
	const handle = installWriteRecorder(r.app, journal);
	restore = handle.restore;
	const gate = {} as ConsentGate; // never reached: no catalog install in these vaults
	const confirm = vi.fn(async (_plan: TagChangePlan) => choice);
	const catalog = new CatalogService({ version: "1", entries: [] }, { app: r.app, gate, store: viewStore, curatedBasesFolder: "Meta/Bases", tags: () => registry.current() });
	const service = wireTagChanges({
		app: r.app, registry, journal, artifactStore, artifactIndex: { version: "1", entries: [] }, viewStore,
		folders: () => FOLDERS, folderScope: () => scope, pluginVersion: "1.0.0",
		catalog: () => catalog,
		confirm,
	});
	vi.mocked(r.app.vault.getMarkdownFiles).mockImplementation(() => [...r.vault.files.keys()].map((p) => r.app.vault.getFileByPath(p)!));
	vi.mocked(r.app.metadataCache.getFileCache).mockImplementation((file: TFile) => {
		const text = r.vault.files.get(file.path);
		if (text === undefined) return null;
		const at = text.indexOf(`#${FROM}`);
		return createMockCachedMetadata({ frontmatter: split(text).fm, ...(at < 0 ? {} : { tags: [createMockTagCache(`#${FROM}`, at)] }) });
	});
	const stop = () => { handle.uninstall(); journal.dispose(); };
	return { r, service, registry, journal, artifactStore, catalog, confirm, stop };
}

describe("wireTagChanges — one request through the real pieces", () => {
	it("rename: the note is renamed, the setting saved, one labelled step pushed; undo restores both", async () => {
		const w = await wired("rename");
		const before = note({ tags: [FROM] }, `Hi #${FROM}.\n`);
		w.r.vault.files.set(NOTE, before);

		const result = await w.service.request("character", "cast", "entity-tags");

		expect(result).toMatchObject({ status: "done", tag: "cast", outcome: { renamed: [NOTE] } });
		expect(w.r.vault.files.get(NOTE)).toBe(note({ tags: ["cast"] }, "Hi #cast.\n"));
		expect(w.journal.peek().undo?.label).toBe("change the character tag to #cast");
		expect(await w.journal.undo()).toMatchObject({ kind: "applied" });
		expect(w.r.vault.files.get(NOTE)).toBe(before);
		expect(w.registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
		w.stop();
	});

	it("never renames a file Story Forge keeps an artifact record for", async () => {
		const w = await wired("rename");
		const recorded = note({ tags: [FROM] }, `Managed #${FROM}.\n`);
		w.r.vault.files.set(RECORDED, recorded);
		w.r.vault.files.set(NOTE, note({}, `Hi #${FROM}.\n`));
		await w.artifactStore.setRecord("fileclasses/fc-character.md", { path: RECORDED, sourceChecksum: "sha256:a", instanceChecksum: "sha256:b", params: FOLDERS, pluginVersion: "0.1.0", tags: { ...DEFAULT_ENTITY_TAGS } });

		const result = await w.service.request("character", "cast", "entity-tags");

		expect(w.confirm.mock.calls[0]![0]).toMatchObject({ noteCount: 1, notes: [{ path: NOTE }] });
		expect(result.status === "done" && result.outcome.renamed).toEqual([NOTE]);
		expect(w.r.vault.files.get(RECORDED)).toBe(recorded);
		w.stop();
	});

	it("cancel writes nothing", async () => {
		const w = await wired(null);
		const before = note({ tags: [FROM] }, `Hi #${FROM}.\n`);
		w.r.vault.files.set(NOTE, before);

		expect(await w.service.request("character", "cast", "entity-tags")).toEqual({ status: "cancelled", tag: FROM });
		expect(w.r.vault.files.get(NOTE)).toBe(before);
		expect(w.journal.peek().undo).toBeNull();
		w.stop();
	});

	it("hands the catalog the folder scope in force on both the plan and the apply path", async () => {
		const scope: FolderScope = { included: ["Novels"], excluded: ["Meta"] };
		const w = await wired("setting-only", scope);
		const item = { viewId: "v1", path: "Meta/Bases/Cast.base", action: "skip-edited" as const };
		const plan = vi.spyOn(w.catalog, "planReresolve").mockResolvedValue([item]);
		const apply = vi.spyOn(w.catalog, "reresolve").mockResolvedValue({ updated: [], skipped: [] });

		await w.service.request("character", "cast", "entity-tags");

		expect(plan).toHaveBeenCalledOnce();
		expect(plan.mock.calls[0]![0].folders).toEqual(scope);
		expect(apply).toHaveBeenCalledOnce();
		expect(apply.mock.calls[0]![0]).toEqual([item]);
		expect(apply.mock.calls[0]![1].folders).toEqual(scope);
		w.stop();
	});
});

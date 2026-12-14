/**
 * executePlan — the journal sink (spec 011 T8.2, ADR-63): every story file written hands one `managed`
 * entry (store "artifacts") to the sink, after its record is saved. A file that is skipped or fails
 * hands nothing, so it stays a pending update and the step never claims it (SDD Error Handling).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, wireMemoryVault, type MemoryVault } from "obsidian";
import { executePlan } from "../../src/artifacts/executePlan";
import { ArtifactStore } from "../../src/artifacts/ArtifactStore";
import type { ArtifactEntry, ArtifactFolders, ArtifactRecord, PlanItem } from "../../src/artifacts/artifactTypes";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";
import { computeChecksum } from "../../src/consent/checksum";
import { createDataFile } from "../../src/store/dataFileQueue";
import type { ManagedEntry } from "../../src/undo/journalTypes";

const FOLDERS: ArtifactFolders = { fileClassesFolder: "Old/Classes", templatesFolder: "Old/Templates", schemaFolder: "Old/Schema", sectionsFolder: "Old/Sections" };
const TAGGED = "---\ntagNames: [{{sf:tag.character}}]\n---\n";
const OLD_TAG = "---\ntagNames: [canon/character]\n---\n";
const NEW_TAG = "---\ntagNames: [cast]\n---\n";
const CAST: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "cast" };

let app: App;
let mem: MemoryVault;
let store: ArtifactStore;
let failSave = false;

beforeEach(async () => {
	app = new App();
	mem = wireMemoryVault(app);
	failSave = false;
	let data: unknown = {};
	store = new ArtifactStore(createDataFile({
		load: async () => structuredClone(data),
		save: async (d: unknown) => {
			if (failSave) throw new Error("disk full");
			data = structuredClone(d);
		},
	}));
	await store.load();
	mem.folders.add("Old");
	mem.folders.add("Old/Classes");
});

async function recorded(name: string): Promise<{ item: PlanItem; record: ArtifactRecord }> {
	const entry: ArtifactEntry = { id: `fileclasses/${name}`, set: "fileclasses", relPath: name, source: TAGGED, checksum: await computeChecksum(TAGGED), placeholders: ["tag.character"] };
	const path = `Old/Classes/${name}`;
	mem.files.set(path, OLD_TAG);
	const record: ArtifactRecord = { path, sourceChecksum: entry.checksum, instanceChecksum: await computeChecksum(OLD_TAG), params: FOLDERS, pluginVersion: "0.1.0", tags: { ...DEFAULT_ENTITY_TAGS } };
	await store.setRecord(entry.id, record);
	return { item: { entry, path, action: "retag" }, record };
}

const run = (plan: PlanItem[], sink: (e: ManagedEntry) => void) =>
	executePlan(plan, { folders: FOLDERS, tags: CAST }, { app, store, pluginVersion: "1.0.0" }, sink);

describe("executePlan — journal sink", () => {
	it("hands one managed entry per written file: text and record before and after", async () => {
		const { item, record } = await recorded("fc-a.md");
		const sink = vi.fn();

		await run([item], sink);

		expect(sink).toHaveBeenCalledTimes(1);
		expect(sink).toHaveBeenCalledWith({
			kind: "managed", path: "Old/Classes/fc-a.md", store: "artifacts", id: "fileclasses/fc-a.md",
			text: { before: OLD_TAG, after: NEW_TAG },
			record: { before: record, after: store.get("fileclasses/fc-a.md") },
		});
		expect(store.get("fileclasses/fc-a.md")?.tags).toEqual(CAST);
	});

	it("hands nothing for a file edited since planning (skipped) or one whose record fails (failed)", async () => {
		const edited = await recorded("fc-a.md");
		const failing = await recorded("fc-b.md");
		mem.files.set(edited.item.path, "my edit\n");
		const sink = vi.fn();
		const first = await run([edited.item], sink);
		expect(first.skipped).toHaveLength(1);
		failSave = true;

		const second = await run([failing.item], sink);

		expect(second.failed).toHaveLength(1);
		expect(sink).not.toHaveBeenCalled();
		expect(mem.files.get(failing.item.path)).toBe(OLD_TAG);
	});

	it("a sink that throws does not turn a written file into a failure", async () => {
		const { item } = await recorded("fc-a.md");

		const result = await run([item], () => { throw new Error("journal down"); });

		expect(result.written).toEqual([item.path]);
		expect(result.failed).toEqual([]);
	});

	it("works without a sink, as before", async () => {
		const { item } = await recorded("fc-a.md");
		const result = await executePlan([item], { folders: FOLDERS, tags: CAST }, { app, store, pluginVersion: "1.0.0" });
		expect(result.written).toEqual([item.path]);
	});
});

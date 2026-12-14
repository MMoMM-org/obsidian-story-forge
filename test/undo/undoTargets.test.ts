/**
 * undoTargets — the install-record stores and the tag registry as the undo journal applies them
 * (spec 011 T6.2). Real stores over an in-memory data.json; records are validated on the way in.
 */
import { describe, expect, it } from "vitest";
import { ArtifactStore } from "artifacts/ArtifactStore";
import type { ArtifactRecord } from "artifacts/artifactTypes";
import { createDataFile } from "store/dataFileQueue";
import type { PluginDataPort, ViewRecord } from "store/types";
import { ViewStore } from "store/ViewStore";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { artifactRecordTarget, viewRecordTarget } from "undo/undoTargets";

const HASH_A = `sha256:${"a".repeat(64)}`;
const HASH_B = `sha256:${"b".repeat(64)}`;

function port(initial: unknown = {}): PluginDataPort & { data: unknown } {
	let data: unknown = structuredClone(initial);
	return {
		get data() { return data; },
		set data(v: unknown) { data = v; },
		load: async () => structuredClone(data),
		save: async (d: unknown) => { data = structuredClone(d); },
	};
}

const artifact = (instanceChecksum = HASH_B): ArtifactRecord => ({
	path: "00 Meta/fc-scene.md", sourceChecksum: HASH_A, instanceChecksum,
	params: { fileClassesFolder: "fc", templatesFolder: "tpl", schemaFolder: "sch", sectionsFolder: "sec" },
	pluginVersion: "0.2.2", tags: { ...DEFAULT_ENTITY_TAGS },
});

describe("artifactRecordTarget", () => {
	it("reads, writes and deletes records through the ArtifactStore, and reads instanceChecksum", async () => {
		const store = new ArtifactStore(createDataFile(port({ artifacts: { fc: artifact() } })));
		await store.load();
		const t = artifactRecordTarget(store);
		expect(await t.get("fc")).toEqual(artifact());
		expect(t.checksumOf(await t.get("fc"))).toBe(HASH_B);
		await t.set("fc", artifact(HASH_A));
		expect(store.get("fc")?.instanceChecksum).toBe(HASH_A);
		await t.delete("fc");
		expect(await t.get("fc")).toBeUndefined();
	});

	it("refuses a value that is not an artifact record, and has no checksum for one", async () => {
		const t = artifactRecordTarget(new ArtifactStore(createDataFile(port())));
		await expect(t.set("fc", { path: "x" })).rejects.toThrow(/not a valid artifact record/);
		expect(t.checksumOf({ instanceChecksum: "nope" })).toBeNull();
		expect(t.checksumOf(undefined)).toBeNull();
	});
});

describe("viewRecordTarget", () => {
	const view = { provenance: "curated", enabled: true, installedSourceChecksum: HASH_B } as unknown as ViewRecord;

	it("reads, writes and deletes records through the ViewStore, and reads installedSourceChecksum", async () => {
		const p = port({ views: { v: view } });
		const t = viewRecordTarget(new ViewStore(p));
		expect(t.checksumOf(await t.get("v"))).toBe(HASH_B);
		await t.set("v", { ...view, installedSourceChecksum: HASH_A });
		expect(t.checksumOf(await t.get("v"))).toBe(HASH_A);
		await t.delete("v");
		expect(await t.get("v")).toBeUndefined();
	});

	it("refuses a value that is not an object, and has no checksum without installedSourceChecksum", async () => {
		const t = viewRecordTarget(new ViewStore(port()));
		await expect(t.set("v", "nope")).rejects.toThrow(/not a valid view record/);
		expect(t.checksumOf({ provenance: "curated" })).toBeNull();
	});
});

/**
 * undoTargets — the install-record stores as the undo journal's `managed` entries need them (spec 011
 * T6.2, ADR-63). The journal keeps records opaque; these adapters validate a record on the way in
 * (it may come from a stored journal file) and name the checksum each store keeps for its file:
 * `instanceChecksum` for artifacts, `installedSourceChecksum` for catalog views.
 */
import { parseArtifactRecord, type ArtifactStore } from "artifacts/ArtifactStore";
import { applyDefaults } from "store/types";
import type { ViewStore } from "store/ViewStore";
import type { ManagedRecordTarget } from "./journalTypes";

export function artifactRecordTarget(store: ArtifactStore): ManagedRecordTarget {
	return {
		get: (id) => Promise.resolve(store.get(id)),
		set: async (id, record) => {
			const parsed = parseArtifactRecord(record);
			if (parsed === undefined) throw new Error(`[StoryForge] Undo journal: not a valid artifact record for ${id}.`);
			await store.setRecord(id, parsed);
		},
		delete: (id) => store.deleteRecord(id),
		checksumOf: (record) => parseArtifactRecord(record)?.instanceChecksum ?? null,
	};
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function viewRecordTarget(store: ViewStore): ManagedRecordTarget {
	return {
		get: async (id) => (await store.getViews())[id],
		set: async (id, record) => {
			if (!isObject(record)) throw new Error(`[StoryForge] Undo journal: not a valid view record for ${id}.`);
			await store.setRecord(id, applyDefaults(record));
		},
		delete: (id) => store.deleteRecord(id),
		checksumOf: (record) => (isObject(record) && typeof record.installedSourceChecksum === "string" ? record.installedSourceChecksum : null),
	};
}

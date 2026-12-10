/**
 * undoTargets — the install-record stores as the undo journal's `managed` entries need them (spec 011
 * T6.2, ADR-63). The journal keeps records opaque; these adapters validate a record on the way in
 * (it may come from a stored journal file) and name the checksum each store keeps for its file:
 * `instanceChecksum` for artifacts, `installedSourceChecksum` for catalog views. The folder scope
 * target (spec 015 T3.3) reads the global scope from the settings and saves it through the library.
 */
import { parseArtifactRecord, type ArtifactStore } from "artifacts/ArtifactStore";
import type { CollectionStore } from "library/collectionStore";
import { globalFolderScope, type FolderScopeSettings } from "scoping/folderScope";
import { applyDefaults } from "store/types";
import type { ViewStore } from "store/ViewStore";
import type { FolderScopeTarget, ManagedRecordTarget } from "./journalTypes";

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

/** Both folder lists through `setScope`, which saves them and fires the one change signal all views refresh on. */
export function folderScopeTarget(settings: () => FolderScopeSettings, collections: Pick<CollectionStore, "setScope">): FolderScopeTarget {
	return {
		current: () => globalFolderScope(settings()),
		set: async ({ included, excluded }) => {
			const outcome = await collections.setScope({ included, excluded });
			if (!outcome.ok) throw new Error(`[StoryForge] Undo journal: the story folders were not saved (${outcome.reason}).`);
		},
	};
}

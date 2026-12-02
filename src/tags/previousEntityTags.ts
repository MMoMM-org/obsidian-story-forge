/**
 * previousEntityTags — the tag each kind had before its last change, and how many notes still
 * carry it (spec 011 T8.4; mockup E1b, D2; PRD F3-AC3; SDD Error Handling "Interruption").
 *
 * After **Only change the setting** (or a rename that was interrupted or skipped notes), the Entity
 * tags row says how many notes still carry the old tag and offers **Rename them…**. Nothing else
 * remembers the old tag, so it is recorded on every registry change, for every kind that changed,
 * and persisted with the settings: the line survives a restart, as the SDD's interruption case
 * expects. This is operational state, not story data (CLAUDE.md "Two invariants").
 *
 * The count reads the metadata cache only (`findTagOccurrences`), with the files Story Forge
 * manages left out as `planTagChange` does, so it agrees with the dialog's count.
 */

import type { App, TFile } from "obsidian";
import type { ArtifactRecord } from "../artifacts/artifactTypes";
import type { ViewRecord } from "../store/types";
import type { EntityTagSource } from "./EntityTagRegistry";
import { KIND_ORDER, tagMatches, type EntityTags, type TaggedEntityKind } from "./entityTags";
import { normalizePreviousEntityTags, type PreviousEntityTags } from "./entityTagOverrides";
import { findTagOccurrences } from "./findTagOccurrences";
import { managedPaths } from "./planTagChange";

export { normalizePreviousEntityTags, type PreviousEntityTags };

/** Where the record lives; the plugin backs it with `settings.previousEntityTags`. */
export interface PreviousEntityTagStore {
	read(): unknown;
	save(previous: PreviousEntityTags): Promise<void>;
}

/** The notes that still carry a kind's previous tag. */
export interface StillCarry {
	/** The previous tag, without `#`. */
	readonly tag: string;
	readonly count: number;
}

/** `stored` with each kind whose tag differs between `prev` and `next` set to its `prev` tag. */
export function recordPreviousEntityTags(stored: unknown, next: Readonly<EntityTags>, prev: Readonly<EntityTags>): PreviousEntityTags {
	const out = normalizePreviousEntityTags(stored);
	for (const kind of KIND_ORDER) {
		if (next[kind] !== prev[kind]) out[kind] = prev[kind];
	}
	return out;
}

/** Record the previous tags on every registry change. Returns the unsubscribe function. */
export function trackPreviousEntityTags(source: Pick<EntityTagSource, "onChange">, store: PreviousEntityTagStore): () => void {
	return source.onChange((next, prev) => {
		store.save(recordPreviousEntityTags(store.read(), next, prev)).catch((err: unknown) => {
			console.debug("[StoryForge] previousEntityTags: could not save the previous entity tags", err);
		});
	});
}

/** True when `a` and `b` are the same tag or one is nested below the other, in any case. */
const overlaps = (a: string, b: string): boolean => tagMatches(a, b) !== null || tagMatches(b, a) !== null;

/**
 * The kind's previous tag, or null when it has none or it overlaps a tag in force (the same tag,
 * a parent or a child, any kind's): those notes are tracked again, or a rename would take them.
 */
export function staleEntityTag(kind: TaggedEntityKind, previous: PreviousEntityTags, current: Readonly<EntityTags>): string | null {
	const tag = previous[kind];
	if (tag === undefined) return null;
	return KIND_ORDER.some((k) => overlaps(tag, current[k])) ? null : tag;
}

export interface StillCarryDeps {
	readonly tags: () => Readonly<EntityTags>;
	readonly previous: () => PreviousEntityTags;
	readonly artifactRecords: () => Readonly<Record<string, Pick<ArtifactRecord, "path">>>;
	readonly views: () => Promise<Record<string, ViewRecord>>;
}

/** How many notes still carry `kind`'s stale previous tag (or a child of it); null when there is none. */
export async function countStillCarrying(app: App, kind: TaggedEntityKind, deps: StillCarryDeps): Promise<StillCarry | null> {
	const current = deps.tags();
	const tag = staleEntityTag(kind, normalizePreviousEntityTags(deps.previous()), current);
	if (tag === null) return null;
	const excludedPaths = managedPaths(deps.artifactRecords(), await deps.views());
	const cacheOf = (file: TFile) => app.metadataCache.getFileCache(file);
	const { noteCount } = findTagOccurrences(app.vault.getMarkdownFiles(), cacheOf, { from: tag, to: current[kind], excludedPaths });
	return { tag, count: noteCount };
}

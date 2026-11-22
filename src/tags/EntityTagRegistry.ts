/**
 * EntityTagRegistry — the one entity-tag source per plugin load (spec 011, ADR-55).
 *
 * Reads the stored overrides live through its store (never a captured copy of
 * the settings), so `current()` is always the map in force. `set()` is the only
 * writer: it persists overrides only and tells listeners what changed.
 */

import { normalizeEntityTags, sameEntityTags, type EntityTags } from "./entityTags";
import { toEntityTagOverrides, type EntityTagOverrides } from "./entityTagOverrides";

/** Where the overrides live; the plugin backs it with `settings.entityTags`. */
export interface EntityTagStore {
	/** The stored (partial, possibly malformed) overrides. */
	read(): unknown;
	/** Persist the overrides; called once per effective change. */
	save(overrides: EntityTagOverrides): Promise<void>;
}

export type EntityTagListener = (next: EntityTags, prev: EntityTags) => void;

/** The read side of the registry: what a consumer that follows the tags depends on. */
export type EntityTagSource = Pick<EntityTagRegistry, "current" | "onChange">;

export class EntityTagRegistry {
	private readonly listeners = new Set<EntityTagListener>();

	constructor(private readonly store: EntityTagStore) {}

	/** The effective map: always all seven kinds, a fresh object on every call. */
	current(): EntityTags {
		return normalizeEntityTags(this.store.read());
	}

	/** Called after every effective change with `(next, prev)`. Returns an unsubscribe function. */
	onChange(listener: EntityTagListener): () => void {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener); };
	}

	/**
	 * Normalise `next`, save its overrides once and notify. A map equal to the
	 * current one saves and notifies nothing. A failed save rejects and notifies nothing.
	 */
	async set(next: EntityTags): Promise<void> {
		const prev = this.current();
		const normalized = normalizeEntityTags(next);
		if (sameEntityTags(normalized, prev)) return;
		await this.store.save(toEntityTagOverrides(normalized));
		this.notify(normalized, prev);
	}

	private notify(next: EntityTags, prev: EntityTags): void {
		for (const listener of [...this.listeners]) {
			try {
				listener({ ...next }, { ...prev });
			} catch (err) {
				// The tags are already saved; a faulty subscriber must not fail the write.
				console.error("[StoryForge] EntityTagRegistry onChange listener threw", err);
			}
		}
	}
}

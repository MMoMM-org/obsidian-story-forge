/**
 * builtinCollections — the four collections that ship with the plugin (PRD/F3).
 * Free of runtime dependencies so settings normalisation can know the ids without
 * pulling in the Codex tab's markup code.
 */

import type { EntityTags, TaggedEntityKind } from "tags/entityTags";

/** A collection as the tab renders it: a pill, a tag, and whether it is on. */
export interface CodexCollection {
	/** Stable id — the pill's `data-sf-collection` value and the selection key. */
	readonly id: string;
	/** Sentence-case pill label (obsidianmd UI-text rule). */
	readonly label: string;
	/** The tag whose notes belong to this collection (no leading `#`). */
	readonly tag: string;
	/** A disabled collection has no pill at all (PRD/F7) — it is not merely dimmed. */
	readonly enabled: boolean;
	/**
	 * Folders excluded from THIS collection (Library, T7.1d1). Absent: the host's Scope list
	 * applies. An empty list is "exclude nothing", not "follow Scope".
	 */
	readonly excludedFolders?: readonly string[];
	/**
	 * Set for a Library collection that a query engine draws (a `.base` file, a Dataview query).
	 * Absent: a native tag query, which the Codex draws itself with a Card. (T7.1d2)
	 */
	readonly engine?: "bases" | "dataview-dql" | "dataviewjs";
	/** Where the collection came from (Library rows only). A pill that is not built-in is drawn dashed (S93's `.usr`). */
	readonly provenance?: "built-in" | "from-repo" | "imported";
}

/** A built-in collection as shipped: its id is the entity kind whose tag selects it. */
export interface BuiltInCollectionDef {
	/** The collection id, and the entity kind whose tag it follows (spec 011, ADR-56). */
	readonly id: TaggedEntityKind;
	/** Sentence-case pill label (obsidianmd UI-text rule). */
	readonly label: string;
}

/**
 * The four collections that ship (PRD/F3 AC). No tag here: a built-in's tag is
 * its kind's entity tag, read from the tag registry when a host draws it
 * (spec 011, ADR-56), so changing the character tag moves Characters with it.
 */
export const BUILT_IN_COLLECTIONS: readonly BuiltInCollectionDef[] = Object.freeze([
	{ id: "character", label: "Characters" },
	{ id: "location", label: "Locations" },
	{ id: "object", label: "Objects" },
	{ id: "lore", label: "Lore" },
]);

/** The built-ins, enabled, each tagged with its kind's entity tag from `entityTags`. */
export function builtInCollections(entityTags: Readonly<EntityTags>): CodexCollection[] {
	return BUILT_IN_COLLECTIONS.map(({ id, label }) => ({ id, label, tag: entityTags[id], enabled: true }));
}

/** The entity kind a built-in collection follows, or null when `id` is not a built-in (spec 011, ADR-56). */
export function builtInKindOf(id: string): TaggedEntityKind | null {
	return BUILT_IN_COLLECTIONS.find((c) => c.id === id)?.id ?? null;
}

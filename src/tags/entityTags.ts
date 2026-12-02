/**
 * entityTags — the one tag per entity kind (spec 011, ADR-55).
 *
 * `EntityTags` is the only tag contract between settings and every consumer.
 * Tags are stored without a leading `#`. Matching is case-insensitive
 * everywhere (ADR-57); written tags keep the writer's casing.
 *
 * `character-fantasy` has no tag of its own: fantasy characters are tagged
 * with the character tag, so they follow it when it changes (PRD F1-AC8).
 */

import type { EntityKind } from "../scoping/NoteContext";

/** The entity kinds that carry a tag — every kind except `unknown`. */
export type TaggedEntityKind = Exclude<EntityKind, "unknown">;

/** One tag per tag-carrying kind, without a leading `#`. */
export type EntityTags = Record<TaggedEntityKind, string>;

/** How a note tag relates to an entity tag. */
export type TagMatch = "exact" | "child";

/**
 * The tag-carrying kinds in classification order. Order only breaks ties
 * between kinds sharing a tag, which `validateEntityTag` forbids; it mirrors
 * the order of the former `TAG_KIND_MAP`.
 */
export const KIND_ORDER: readonly TaggedEntityKind[] = Object.freeze([
	"character",
	"location",
	"object",
	"lore",
	"scene",
	"plotline",
	"book",
]);

/** The shipped tag for each kind; frozen so no consumer can corrupt it. */
export const DEFAULT_ENTITY_TAGS: Readonly<EntityTags> = Object.freeze({
	character: "canon/character",
	location: "canon/location",
	object: "canon/object",
	lore: "canon/lore",
	scene: "manuscript/scene",
	plotline: "planning/plotline",
	book: "planning/book",
});

/** Trims and strips leading `#`s; returns null when nothing usable remains. */
function cleanTag(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const tag = value.trim().replace(/^#+/, "");
	return tag === "" ? null : tag;
}

/**
 * A tag argument trimmed and stripped of leading `#`s. Throws when nothing remains, naming the
 * `caller` (e.g. "renameTags") and the tag's `role` (e.g. "old") so the error says which one is empty.
 */
export function requireTagArgument(raw: string, role: string, caller: string): string {
	const tag = cleanTag(raw);
	if (tag === null) throw new Error(`[StoryForge] ${caller}: the ${role} tag is empty.`);
	return tag;
}

/**
 * Normalizer: a full `EntityTags` map from stored (partial) overrides.
 * Missing, non-string or empty kinds fall back to the default; unknown keys
 * are dropped; a leading `#` is stripped. Always returns a fresh object.
 * Tag grammar is not checked here — that is `validateEntityTag`'s job.
 */
export function normalizeEntityTags(raw: unknown): EntityTags {
	const stored = typeof raw === "object" && raw !== null
		? (raw as Record<string, unknown>)
		: {};
	const result = { ...DEFAULT_ENTITY_TAGS };
	for (const kind of KIND_ORDER) {
		const tag = cleanTag(stored[kind]);
		if (tag !== null) result[kind] = tag;
	}
	return result;
}

/** True when both maps give every kind the same tag. */
export function sameEntityTags(a: Readonly<EntityTags>, b: Readonly<EntityTags>): boolean {
	return KIND_ORDER.every((kind) => a[kind] === b[kind]);
}

/** The kind whose entity tag equals `tag` (case-insensitive), or null. Child tags do not classify. */
export function kindOfTag(tag: string, entityTags: Readonly<EntityTags>): TaggedEntityKind | null {
	const lowered = tag.toLowerCase();
	return KIND_ORDER.find((kind) => entityTags[kind].toLowerCase() === lowered) ?? null;
}

/**
 * How `noteTag` relates to `entityTag`, case-insensitively: `exact` when
 * equal, `child` when nested below it (`canon/character/villain`), otherwise
 * null. A tag that merely shares a prefix (`canon/characters`) never matches.
 */
export function tagMatches(noteTag: string, entityTag: string): TagMatch | null {
	const note = noteTag.toLowerCase();
	const entity = entityTag.toLowerCase();
	if (note === entity) return "exact";
	return note.startsWith(`${entity}/`) ? "child" : null;
}

/**
 * What follows `entityTag` in `noteTag`, as written: "" when they are equal, the child part with
 * its leading "/" (`/Villain`) when `noteTag` is nested below it, otherwise null. Case-insensitive
 * like `tagMatches`, but the cut is made where the matching prefix of `noteTag` ends, never at
 * `entityTag.length`: lower-casing can change a string's length (`İ` → `i̇`), so the two lengths
 * need not agree.
 */
export function tagSuffix(noteTag: string, entityTag: string): string | null {
	const entity = entityTag.toLowerCase();
	if (noteTag.toLowerCase() === entity) return "";
	for (let slash = noteTag.indexOf("/"); slash >= 0; slash = noteTag.indexOf("/", slash + 1)) {
		if (noteTag.slice(0, slash).toLowerCase() === entity) return noteTag.slice(slash);
	}
	return null;
}

/** Obsidian's rule for the frontmatter keys holding tags: `tags` or legacy `tag`, in any case. */
const FRONTMATTER_TAG_KEY = /^tags?$/i;

/**
 * True when `key` is a frontmatter key Obsidian reads tags from. The one rule
 * shared by the occurrence scan and the rename write, so both see the same keys.
 */
export function isFrontmatterTagKey(key: string): boolean {
	return FRONTMATTER_TAG_KEY.test(key);
}

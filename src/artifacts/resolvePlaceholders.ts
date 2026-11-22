/**
 * resolvePlaceholders.ts — resolve `{{sf:<name>}}` placeholders in artifact
 * source text against the user's configured folders and entity tags.
 *
 * `{{sf:<folder>}}` resolves through `normalizeFolder`; `{{sf:tag.<kind>}}`
 * resolves to the tag as stored (EntityTags are normalised already).
 *
 * Only `{{sf:<name>}}` is ours; every other `{{…}}` (notably core Templates'
 * `{{title}}`) passes through untouched. Unknown names throw. No runtime
 * "obsidian" import: Node scripts load this via jiti, so folder normalisation
 * mirrors obsidian's normalizePath instead of calling it.
 *
 * @ref SDD/Implementation Examples — placeholder resolution
 * @ref SDD/Implementation Gotchas — `{{title}}` is not ours
 * @ref SDD/ADR-38
 * @ref spec 011 SDD/ADR-58
 */

import type { EntityTags, TaggedEntityKind } from "../tags/entityTags";
import {
	ARTIFACT_PLACEHOLDERS,
	TAG_PLACEHOLDERS,
	type ArtifactFolders,
	type ArtifactPlaceholder,
	type TagPlaceholder,
} from "./artifactTypes";

/** What placeholders resolve against. */
export interface PlaceholderValues {
	folders: ArtifactFolders;
	tags: Readonly<EntityTags>;
}

const TAG_PREFIX = "tag.";

const PLACEHOLDER_RE = /\{\{sf:([^{}]*)\}\}/g;

function isKnown(name: string): name is ArtifactPlaceholder {
	return (ARTIFACT_PLACEHOLDERS as readonly string[]).includes(name);
}

/** Folder normalisation matching obsidian normalizePath, no trailing slash. */
export function normalizeFolder(value: string): string {
	return value
		.replace(/\u00a0/g, " ")
		.trim()
		.replace(/[\\/]+/g, "/")
		.replace(/^\/+|\/+$/g, "");
}

/** Distinct `{{sf:…}}` names used in `text`, in first-use order (unvalidated: callers narrow). */
export function placeholdersIn(text: string): string[] {
	const seen: string[] = [];
	for (const m of text.matchAll(PLACEHOLDER_RE)) {
		const name = m[1] ?? "";
		if (!seen.includes(name)) seen.push(name);
	}
	return seen;
}

function isTagPlaceholder(name: string): name is TagPlaceholder {
	return (TAG_PLACEHOLDERS as readonly string[]).includes(name);
}

/** The value of one tag placeholder; throws when it would be empty. */
function tagValue(name: TagPlaceholder, tags: Readonly<EntityTags>): string {
	const tag = tags[name.slice(TAG_PREFIX.length) as TaggedEntityKind];
	if (tag.trim() === "") throw new Error(`Artifact placeholder "${name}" resolves to an empty tag`);
	return tag;
}

/** The value of one known placeholder; throws when it would be empty. */
function valueOf(name: ArtifactPlaceholder, values: PlaceholderValues): string {
	if (isTagPlaceholder(name)) return tagValue(name, values.tags);
	const folder = normalizeFolder(values.folders[name]);
	if (folder === "") throw new Error(`Artifact placeholder "${name}" resolves to an empty folder`);
	return folder;
}

/** Replace every `{{sf:<name>}}`; throws listing all unknown names, or on an empty folder or tag value. */
export function resolvePlaceholders(text: string, values: PlaceholderValues): string {
	const unknown = placeholdersIn(text).filter((n) => !isKnown(n));
	if (unknown.length > 0) {
		throw new Error(`Unknown artifact placeholder(s): ${unknown.join(", ")}`);
	}
	return text.replace(PLACEHOLDER_RE, (_m, name: ArtifactPlaceholder) => valueOf(name, values));
}

/**
 * Replace every `{{sf:tag.<kind>}}` (catalog sources, spec 011 ADR-60). Throws listing every
 * `{{sf:…}}` that is not a tag placeholder (folders included: a catalog source names tags only),
 * or on an empty tag.
 */
export function resolveTagPlaceholders(text: string, tags: Readonly<EntityTags>): string {
	const notTags = placeholdersIn(text).filter((n) => !isTagPlaceholder(n));
	if (notTags.length > 0) {
		throw new Error(`Not a tag placeholder: ${notTags.join(", ")}`);
	}
	return text.replace(PLACEHOLDER_RE, (_m, name: TagPlaceholder) => tagValue(name, tags));
}

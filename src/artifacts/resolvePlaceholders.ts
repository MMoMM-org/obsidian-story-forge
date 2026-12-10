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
import { folderScopeFilterItems, type FolderScope } from "../scoping/folderScope";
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

/** What a catalog install resolves against (spec 015): the tags in force and the folder scope. */
export type InstallParams = {
	readonly tags: Readonly<EntityTags>;
	readonly folders: FolderScope;
};

/** The catalog-only placeholder that expands to a Bases folder filter (spec 015). */
export const FOLDER_SCOPE_PLACEHOLDER = "folderScope";

/** The one valid use of `{{sf:folderScope}}`: a whole YAML list item line (indent captured). */
export const FOLDER_SCOPE_LINE_RE = /^([ \t]*)- \{\{sf:folderScope\}\}[ \t]*(\r?)$/;

/**
 * Resolve a catalog source (spec 011 ADR-60, spec 015): every `{{sf:tag.<kind>}}` becomes its
 * tag, and each whole-line `- {{sf:folderScope}}` list item becomes the scope's filter items at
 * that indent (no line at all for an empty scope). Throws listing every `{{sf:…}}` that is
 * neither, on `{{sf:folderScope}}` anywhere but a whole list item line, or on an empty tag.
 * Tags resolve before the scope expands, so a folder name is never read as a placeholder.
 */
export function resolveCatalogPlaceholders(text: string, params: InstallParams): string {
	const unknown = placeholdersIn(text).filter((n) => n !== FOLDER_SCOPE_PLACEHOLDER && !isTagPlaceholder(n));
	if (unknown.length > 0) {
		throw new Error(`Not a catalog placeholder: ${unknown.join(", ")}`);
	}
	const tagged = text.replace(PLACEHOLDER_RE, (m: string, name: string) =>
		name === FOLDER_SCOPE_PLACEHOLDER ? m : tagValue(name as TagPlaceholder, params.tags));
	return expandFolderScope(tagged, params.folders);
}

/** Replace each `- {{sf:folderScope}}` line with the scope's filter items; throws on any other use. */
function expandFolderScope(text: string, scope: FolderScope): string {
	const items = folderScopeFilterItems(scope);
	return text.split("\n").flatMap((line) => {
		const m = FOLDER_SCOPE_LINE_RE.exec(line);
		if (m) return items.map((item) => `${m[1] ?? ""}${item}${m[2] ?? ""}`);
		if (line.includes(`{{sf:${FOLDER_SCOPE_PLACEHOLDER}}}`)) {
			throw new Error(`"{{sf:${FOLDER_SCOPE_PLACEHOLDER}}}" must stand alone as a list item line: ${line.trim()}`);
		}
		return [line];
	}).join("\n");
}

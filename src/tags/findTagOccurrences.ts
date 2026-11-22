/**
 * findTagOccurrences — the metadata-cache scan behind a tag rename
 * (spec 011, ADR-61, PRD F3-AC1/AC6/AC8/AC10).
 *
 * Reads only the metadata cache, never a file: inline tags come from
 * `cache.tags` (which Obsidian fills only with real tags, so code, links and
 * URLs never appear), frontmatter tags from the `tags` / legacy `tag` key.
 * Matching is `tagMatches`: case-insensitive, exact or child, and a tag that
 * merely shares the old tag's prefix never matches. Files Story Forge manages
 * (artifact and catalog records) are passed in as `excludedPaths` and skipped
 * entirely, counts included.
 *
 * The frontmatter is read directly instead of through `parseFrontMatterTags`
 * so the rules are fixed here: keys `tags`/`tag` in any case, a string split
 * on commas and whitespace, a leading `#` dropped, non-string entries skipped.
 */

import type { CachedMetadata, TagCache, TFile } from "obsidian";
import { tagMatches, type TagMatch } from "./entityTags";

/** One inline tag token at its cached position in the note text. */
export interface InlineTagOccurrence {
	/** Start offset of the token (its `#`) in the note text. */
	readonly offset: number;
	/** End offset of the token, exclusive. */
	readonly end: number;
	/** The token as cached, including the `#` and the writer's casing. */
	readonly tag: string;
	readonly match: TagMatch;
}

/** One note that carries the old tag or a child of it. */
export interface NoteTagOccurrences {
	readonly path: string;
	/** Inline tokens in ascending offset order; empty when only frontmatter carries it. */
	readonly inline: readonly InlineTagOccurrence[];
	/** True when the `tags` (or legacy `tag`) property carries the tag or a child. */
	readonly inFrontmatter: boolean;
	/** True when any occurrence, inline or frontmatter, is a child tag. */
	readonly child: boolean;
}

/** What a rename of `from` would touch, as the cache sees it now. */
export interface TagOccurrences {
	readonly notes: readonly NoteTagOccurrences[];
	/** Notes carrying the old tag or a child (equals `notes.length`). */
	readonly noteCount: number;
	/** Of those, notes carrying it through at least one child tag. */
	readonly childCount: number;
	/** Notes already carrying the new tag or a child of it (the rename merges). */
	readonly mergeCount: number;
}

export interface TagOccurrenceQuery {
	/** The old tag, without `#`. */
	readonly from: string;
	/** The new tag, without `#`. */
	readonly to: string;
	/** Paths of artifact and catalog records; never reported or counted. */
	readonly excludedPaths: ReadonlySet<string>;
}

const FRONTMATTER_TAG_KEY = /^tags?$/i;

/** The frontmatter tag values without `#`; non-string entries are skipped. */
function frontmatterTags(frontmatter: CachedMetadata["frontmatter"]): string[] {
	if (!frontmatter) return [];
	const values: string[] = [];
	for (const [key, raw] of Object.entries(frontmatter)) {
		if (!FRONTMATTER_TAG_KEY.test(key)) continue;
		const entries: unknown[] = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
		for (const entry of entries) {
			if (typeof entry !== "string") continue;
			const tag = entry.trim().replace(/^#+/, "");
			if (tag !== "") values.push(tag);
		}
	}
	return values;
}

/** The inline tokens matching `from`; entries without a cached position are skipped. */
function inlineOccurrences(tags: readonly TagCache[], from: string): InlineTagOccurrence[] {
	const found: InlineTagOccurrence[] = [];
	for (const cached of tags) {
		const position = cached.position;
		if (!position) continue;
		const match = tagMatches(cached.tag.replace(/^#/, ""), from);
		if (match === null) continue;
		found.push({ offset: position.start.offset, end: position.end.offset, tag: cached.tag, match });
	}
	return found.sort((a, b) => a.offset - b.offset);
}

/** All tags of a note (inline and frontmatter) without `#`, for the merge check. */
function allTags(cache: CachedMetadata, fmTags: readonly string[]): string[] {
	return [...(cache.tags ?? []).map((t) => t.tag.replace(/^#/, "")), ...fmTags];
}

/** The note's occurrences of `from`, or null when it carries none. */
function noteOccurrences(path: string, cache: CachedMetadata, fmTags: readonly string[], from: string): NoteTagOccurrences | null {
	const inline = inlineOccurrences(cache.tags ?? [], from);
	const fmMatches = fmTags.map((tag) => tagMatches(tag, from)).filter((m) => m !== null);
	if (inline.length === 0 && fmMatches.length === 0) return null;
	const child = fmMatches.includes("child") || inline.some((o) => o.match === "child");
	return { path, inline, inFrontmatter: fmMatches.length > 0, child };
}

/**
 * Scans `files` through `cacheOf` (typically `vault.getMarkdownFiles()` and
 * `metadataCache.getFileCache`) for notes carrying `query.from` or a child of
 * it, and counts the notes already carrying `query.to`.
 */
export function findTagOccurrences(
	files: readonly TFile[],
	cacheOf: (file: TFile) => CachedMetadata | null,
	query: TagOccurrenceQuery,
): TagOccurrences {
	const notes: NoteTagOccurrences[] = [];
	let mergeCount = 0;
	for (const file of files) {
		if (query.excludedPaths.has(file.path)) continue;
		const cache = cacheOf(file);
		if (!cache) continue;
		const fmTags = frontmatterTags(cache.frontmatter);
		const note = noteOccurrences(file.path, cache, fmTags, query.from);
		if (note) notes.push(note);
		if (allTags(cache, fmTags).some((tag) => tagMatches(tag, query.to) !== null)) mergeCount++;
	}
	return { notes, noteCount: notes.length, childCount: notes.filter((n) => n.child).length, mergeCount };
}

/**
 * bodyTagEditor — the inline half of a tag rename (spec 011, ADR-61, PRD F3-AC2/AC7).
 *
 * A pure, synchronous function of the note text, so `tagRenamer` can call it inside a
 * `vault.process` callback. It edits only the tokens at the offsets the metadata cache reported
 * (`findTagOccurrences`): code, links and URLs never reach `cache.tags`, so they are never touched.
 *
 * Every occurrence is verified first: the text at [offset, end) must be its cached token, ignoring
 * case, and occurrences must not overlap. One stale offset gives `{ mismatch: true }` and no edit at
 * all. Then the tokens that are the old tag or a child of it are replaced back to front, so an
 * edit never moves an offset still to come. Occurrences of other tags are verified but left alone.
 *
 * The edits use the journal's convention (`TokenEdit`): ascending, each offset in the AFTER text,
 * which is what `undoTokenEdits` / `redoTokenEdits` take. No hashes: SHA-256 is async and cannot run
 * inside the callback, and the hashes a `tokens` entry stores are of the note after the frontmatter
 * write too, which only `tagRenamer` sees.
 */
import type { TokenEdit } from "../undo/journalTypes";
import { requireTagArgument, tagSuffix } from "./entityTags";
import type { InlineTagOccurrence } from "./findTagOccurrences";
import { scanFrontmatterTags, type FrontmatterTagToken } from "./frontmatterTagTokens";

/** The edited text and its edits, or a note whose cache no longer fits its text. */
export type BodyEdit = { readonly text: string; readonly edits: readonly TokenEdit[] } | { readonly mismatch: true };

/** One replacement at its offset in the BEFORE text. */
interface Replacement {
	readonly start: number;
	readonly before: string;
	readonly after: string;
}

/**
 * True when `text` still holds the cached token at the occurrence's range, ignoring case. An end
 * past the text is refused: `slice` would clamp it and could read the token back regardless.
 */
function holdsToken(text: string, o: InlineTagOccurrence): boolean {
	if (o.end > text.length || !o.tag.startsWith("#")) return false;
	return text.slice(o.offset, o.end).toLowerCase() === o.tag.toLowerCase();
}

/**
 * The occurrences in ascending order when every one holds its token and none overlap; else null.
 * `previousEnd` starts at 0, which also refuses a negative offset (`slice` would count it from the end).
 */
function verified(text: string, occurrences: readonly InlineTagOccurrence[]): InlineTagOccurrence[] | null {
	const sorted = [...occurrences].sort((a, b) => a.offset - b.offset);
	let previousEnd = 0;
	for (const o of sorted) {
		if (o.offset < previousEnd || !holdsToken(text, o)) return null;
		previousEnd = o.end;
	}
	return sorted;
}

/** The replacements for the tokens that are `from` or a child of it, suffix kept as written. */
function replacementsFor(text: string, sorted: readonly InlineTagOccurrence[], from: string, to: string): Replacement[] {
	const out: Replacement[] = [];
	for (const o of sorted) {
		const found = text.slice(o.offset, o.end);
		const suffix = tagSuffix(found.slice(1), from);
		if (suffix !== null) out.push({ start: o.offset, before: found, after: `#${to}${suffix}` });
	}
	return out;
}

/** Apply ascending replacements last first, so each start is still valid when it is reached. */
function applyBackToFront(text: string, replacements: readonly Replacement[]): string {
	let out = text;
	for (const r of [...replacements].reverse()) {
		out = out.slice(0, r.start) + r.after + out.slice(r.start + r.before.length);
	}
	return out;
}

/** Each replacement as a `TokenEdit`: its start plus the growth of the edits in front of it. */
function toTokenEdits(replacements: readonly Replacement[]): TokenEdit[] {
	let shift = 0;
	return replacements.map((r) => {
		const edit = { offset: r.start + shift, before: r.before, after: r.after };
		shift += r.after.length - r.before.length;
		return edit;
	});
}

/**
 * Rename the inline tag `from` (and its children) to `to` at the cached `occurrences` of `text`.
 * Returns the new text and its edits, or `{ mismatch: true }` when any occurrence no longer holds
 * its token. Throws when `from` or `to` is empty.
 */
export function editBody(text: string, occurrences: readonly InlineTagOccurrence[], from: string, to: string): BodyEdit {
	const oldTag = requireTagArgument(from, "old", "editBody");
	const newTag = requireTagArgument(to, "new", "editBody");
	const sorted = verified(text, occurrences);
	if (sorted === null) return { mismatch: true };
	const replacements = replacementsFor(text, sorted, oldTag, newTag);
	return { text: applyBackToFront(text, replacements), edits: toTokenEdits(replacements) };
}

/**
 * What became of the frontmatter in `editNoteTags`: its tag values renamed as text, none of them the
 * old tag, or a form the scanner does not edit (the caller renames it through `processFrontMatter`).
 */
export type FrontmatterOutcome = "renamed" | "untouched" | "unsupported";

export type NoteTagEdit =
	| { readonly text: string; readonly edits: readonly TokenEdit[]; readonly frontmatter: FrontmatterOutcome }
	| { readonly mismatch: true };

/** The replacements for the frontmatter tag values that are `from` or a child of it; a `#` is kept. */
function frontmatterReplacements(tokens: readonly FrontmatterTagToken[], from: string, to: string): Replacement[] {
	const out: Replacement[] = [];
	for (const t of tokens) {
		const hash = t.value.startsWith("#") ? "#" : "";
		const suffix = tagSuffix(t.value.slice(hash.length), from);
		if (suffix !== null) out.push({ start: t.offset, before: t.value, after: `${hash}${to}${suffix}` });
	}
	return out;
}

/**
 * Rename `from` (and its children) to `to` in one pass over the note text: the frontmatter tag
 * values found by `scanFrontmatterTags`, and the inline tags at the cached `occurrences`. The YAML
 * keeps its form (spec 011, amends CON-5 for renames), so the edits undo byte for byte. Returns
 * `{ mismatch: true }` when an inline occurrence no longer holds its token (nothing edited). Throws
 * when `from` or `to` is empty.
 */
export function editNoteTags(text: string, occurrences: readonly InlineTagOccurrence[], from: string, to: string): NoteTagEdit {
	const oldTag = requireTagArgument(from, "old", "editNoteTags");
	const newTag = requireTagArgument(to, "new", "editNoteTags");
	const sorted = verified(text, occurrences);
	if (sorted === null) return { mismatch: true };
	const scan = scanFrontmatterTags(text);
	const inFrontmatter = "unsupported" in scan ? [] : frontmatterReplacements(scan.tokens, oldTag, newTag);
	const replacements = [...inFrontmatter, ...replacementsFor(text, sorted, oldTag, newTag)].sort((a, b) => a.start - b.start);
	const frontmatter: FrontmatterOutcome = "unsupported" in scan ? "unsupported" : inFrontmatter.length > 0 ? "renamed" : "untouched";
	return { text: applyBackToFront(text, replacements), edits: toTokenEdits(replacements), frontmatter };
}

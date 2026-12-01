/**
 * frontmatterTagTokens — where the tag values of a note's frontmatter sit in its text, so a tag
 * rename can replace them as text and keep the YAML as the writer wrote it: flow or block lists,
 * quotes, comments, line endings (spec 011, live run 2026-12-01; amends CON-5 for renames).
 *
 * Only the top-level `tags` / legacy `tag` keys, in any case (Obsidian's rule), of the leading
 * `---` block are read, in the forms a writer or Obsidian puts there:
 *
 *   tags: a, b c          a plain or quoted scalar, split on commas and whitespace
 *   tags: [a, "b", 'c']   a flow list on one line
 *   tags:                 a block list, `- item` per line (indented or not)
 *     - a  # comment
 *
 * Anything else under those keys (a flow list over several lines, `|` / `>` block scalars, anchors,
 * aliases, type tags, flow mappings, escapes, a block item holding a space or continued on the next
 * line, an unclosed quote) is `unsupported`: the caller leaves the frontmatter to `processFrontMatter`.
 * A value may start with `#` only inside quotes; a plain `#` begins a comment.
 *
 * Pure: no Obsidian API, so the rename can call it inside a `vault.process` callback.
 */

/** One tag value in the text: [offset, end) is the value alone, quotes and comment left out. */
export interface FrontmatterTagToken {
	readonly offset: number;
	readonly end: number;
	readonly value: string;
}

export type FrontmatterTagScan = { readonly tokens: readonly FrontmatterTagToken[] } | { readonly unsupported: string };

/** A line of the frontmatter: its text without the line break, and where it starts. */
interface Line {
	readonly text: string;
	readonly start: number;
}

const TAG_KEY = /^(tags?)[ \t]*:/i;
const TOP_LEVEL_KEY = /^[^\s#-][^:]*:/;
const BLOCK_ITEM = /^([ \t]*)-(?:[ \t]+|$)/;
const UNSUPPORTED_START = /^[|>&*!{]/;

class Unsupported extends Error {}

/** The lines between the opening and the closing `---`, or null when the note has no frontmatter. */
function frontmatterLines(text: string): Line[] | null {
	const open = /^---[ \t]*\r?\n/.exec(text);
	if (open === null) return null;
	const lines: Line[] = [];
	let at = open[0].length;
	while (at <= text.length) {
		const nl = text.indexOf("\n", at);
		const raw = text.slice(at, nl === -1 ? text.length : nl);
		const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
		if (/^---[ \t]*$/.test(line)) return lines;
		lines.push({ text: line, start: at });
		if (nl === -1) return null;
		at = nl + 1;
	}
	return null;
}

/** The index where a comment starts in `s` (a `#` at the start or after whitespace, outside quotes). */
function commentAt(s: string): number {
	let quote: string | null = null;
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (quote !== null) {
			if (c === quote) quote = null;
		} else if (c === '"' || c === "'") {
			quote = c;
		} else if (c === "#" && (i === 0 || /\s/.test(s[i - 1] ?? ""))) {
			return i;
		}
	}
	return s.length;
}

/** `s` (at `base`) without its comment and surrounding whitespace: the text and where it starts. */
function trimmed(s: string, base: number): { text: string; start: number } {
	const cut = s.slice(0, commentAt(s));
	const lead = cut.length - cut.trimStart().length;
	return { text: cut.trim(), start: base + lead };
}

/** A quoted value's inner text, or null when `s` is not quoted. Throws on forms not edited as text. */
function unquoted(s: string): string | null {
	const q = s[0];
	if (q !== '"' && q !== "'") return null;
	if (s.length < 2 || s[s.length - 1] !== q) throw new Unsupported("an unclosed quote");
	const inner = s.slice(1, -1);
	if (inner.includes(q)) throw new Unsupported("a quote inside a quoted value");
	if (q === '"' && inner.includes("\\")) throw new Unsupported("an escape in a double-quoted value");
	return inner;
}

/** Split `s` (starting at `base`) on commas and whitespace into tokens. */
function words(s: string, base: number): FrontmatterTagToken[] {
	const out: FrontmatterTagToken[] = [];
	for (const m of s.matchAll(/[^\s,]+/g)) out.push({ offset: base + (m.index ?? 0), end: base + (m.index ?? 0) + m[0].length, value: m[0] });
	return out;
}

/** One item of a list (flow element or block item): exactly one tag, plain or quoted. */
function item(s: string, base: number): FrontmatterTagToken[] {
	if (s === "") return [];
	const inner = unquoted(s);
	const value = inner ?? s;
	if (value === "") return [];
	if (/\s/.test(value) || (inner === null && /[[\]{},]/.test(value))) throw new Unsupported(`a list item "${s}"`);
	const offset = base + (inner === null ? 0 : 1);
	return [{ offset, end: offset + value.length, value }];
}

/** A scalar value: plain or quoted, split on commas and whitespace as Obsidian reads it. */
function scalar(s: string, base: number): FrontmatterTagToken[] {
	const inner = unquoted(s);
	return inner === null ? words(s, base) : words(inner, base + 1);
}

/** A one-line flow list `[a, "b"]`. */
function flow(s: string, base: number): FrontmatterTagToken[] {
	if (!s.endsWith("]")) throw new Unsupported("a flow list over several lines");
	const out: FrontmatterTagToken[] = [];
	let at = 1;
	for (const part of s.slice(1, -1).split(",")) {
		const lead = part.length - part.trimStart().length;
		out.push(...item(part.trim(), base + at + lead));
		at += part.length + 1;
	}
	return out;
}

/** The value on the key's own line: a flow list, a scalar, or nothing (a block list may follow). */
function inlineValue(line: Line, keyLength: number): FrontmatterTagToken[] | "block" {
	const v = trimmed(line.text.slice(keyLength), line.start + keyLength);
	if (v.text === "") return "block";
	if (UNSUPPORTED_START.test(v.text)) throw new Unsupported(`a value starting with ${v.text[0]}`);
	return v.text.startsWith("[") ? flow(v.text, v.start) : scalar(v.text, v.start);
}

/** The block list under a key, from line `from`; stops at the next top-level key or the end. */
function blockList(lines: readonly Line[], from: number): { tokens: FrontmatterTagToken[]; next: number } {
	const tokens: FrontmatterTagToken[] = [];
	let i = from;
	for (; i < lines.length; i++) {
		const line = lines[i]!;
		if (line.text.trim() === "" || /^\s*#/.test(line.text)) continue;
		const m = BLOCK_ITEM.exec(line.text);
		if (m === null) {
			if (/^\s/.test(line.text)) throw new Unsupported("an indented line that is not a list item");
			break;
		}
		const v = trimmed(line.text.slice(m[0].length), line.start + m[0].length);
		if (UNSUPPORTED_START.test(v.text) || v.text.startsWith("[")) throw new Unsupported("a nested value in a block list");
		tokens.push(...item(v.text, v.start));
	}
	return { tokens, next: i };
}

/** The tag tokens of the note's frontmatter, or why its form is not edited as text. */
export function scanFrontmatterTags(text: string): FrontmatterTagScan {
	const lines = frontmatterLines(text);
	if (lines === null) return { tokens: [] };
	const tokens: FrontmatterTagToken[] = [];
	try {
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]!;
			const key = TAG_KEY.exec(line.text);
			if (key === null || !TOP_LEVEL_KEY.test(line.text)) continue;
			const value = inlineValue(line, key[0].length);
			if (value !== "block") {
				tokens.push(...value);
				continue;
			}
			const block = blockList(lines, i + 1);
			tokens.push(...block.tokens);
			i = block.next - 1;
		}
	} catch (err) {
		if (err instanceof Unsupported) return { unsupported: err.message };
		throw err;
	}
	return { tokens };
}

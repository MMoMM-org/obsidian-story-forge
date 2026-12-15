/**
 * wikilinkText — the one place a stored link string is parsed or built.
 *
 * A relation or `Media` Property stores a wikilink (`[[Target]]`,
 * `[[Target|Display]]`, `[[Target#Heading]]`, or the embed form `![[img.png]]`).
 * Every surface that shows or follows such a value — the panel, the Codex
 * Cards (both backends), the Anvil editor's chips and Media control — reads it
 * through these functions, so "what does this link point at" and "what does
 * this chip read" have one answer each. Resolution to a file is the caller's:
 * `getFirstLinkpathDest(wikilinkTarget(raw), sourcePath)`.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-6
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F4 AC-1, AC-2
 */

/**
 * `[[target]]` or the embed form `![[target]]`, with optional `|alias` / `#heading`.
 * The inner part may be empty: `wikilinkTarget("[[]]")` is `""` (nothing to
 * resolve), not `null` (a bare path) — the behaviour `assetResolver` relies on.
 */
const WIKILINK_RE = /^!?\[\[(.*)\]\]$/;

/** True when `raw` (trimmed) is a non-empty wikilink or embed. */
export function isWikilink(raw: string): boolean {
	return /^!?\[\[.+\]\]$/.test(raw.trim());
}

/** `a/b.png|alias#x` → `a/b.png`. */
export function stripLinkSuffix(inner: string): string {
	return (inner.split("|")[0] ?? "").split("#")[0]?.trim() ?? "";
}

/**
 * The link target of a wikilink value (`[[a/b.png|alias]]`, `![[a/b.png]]`,
 * `[[A#heading]]`), or `null` when `raw` is not a wikilink — a bare path or URL.
 *
 * The one place a `Media` field's stored form is parsed: the panel, the Codex
 * Cards (both backends) and the editor's Media control all share it.
 */
export function wikilinkTarget(raw: string): string | null {
	const inner = WIKILINK_RE.exec(raw.trim())?.[1];
	return inner === undefined ? null : stripLinkSuffix(inner);
}

/**
 * What a chip reads for a stored value: the alias of `[[A|b]]` (`b`), else the
 * target (`[[A]]`, `[[A#h]]` → `A`). Anything that is not a wikilink is
 * returned unchanged.
 */
export function wikilinkLabel(raw: string): string {
	const inner = WIKILINK_RE.exec(raw.trim())?.[1];
	if (inner === undefined) return raw;
	const pipe = inner.indexOf("|");
	if (pipe >= 0) {
		const alias = inner.slice(pipe + 1).trim();
		if (alias) return alias;
	}
	return stripLinkSuffix(inner) || raw;
}

/** Wrap typed text in brackets unless it already is a wikilink — never double-bracket. */
export function toWikilink(typed: string): string {
	const trimmed = typed.trim();
	return isWikilink(trimmed) ? trimmed : `[[${trimmed}]]`;
}

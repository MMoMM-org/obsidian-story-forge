/**
 * collectionResolver — pure: (collection id, record config, settings, note index) → notes.
 *
 * Structure-agnostic selection (CON-7): notes are INCLUDED by tag; the folder scope
 * (spec 015: Included folders narrow, Excluded folders leave out) is decided by
 * `inFolderScope` alone, the one rule every scoped view shares. Pure: no `App`, no
 * vault — the note index is injected, so this is testable without a vault.
 *
 * An empty (or whitespace-only) tag is never treated as "no filter" — it is reported
 * as a misconfigured collection. Falling through to "list the whole vault" is the one
 * failure mode this module exists to prevent (PRD/F3, SDD Error Handling table).
 *
 * @ref SDD/CON-7   — structure-agnostic selection
 * @ref SDD/CON-8   — no `any`; unknown external shapes narrowed
 * @ref PRD/F3      — Codex collections, incl. "empty tag → misconfigured" AC
 * @ref docs/XDD/specs/008-codex-surface/solution.md:648-662 — Error Handling
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-57 case-insensitive matching
 */

import { inFolderScope, type FolderScope } from "scoping/folderScope";
import { tagMatches } from "tags/entityTags";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** The per-collection config a CollectionRecord contributes to resolution. */
export interface CollectionRecordConfig {
	/** The tag notes must carry to belong to this collection (no leading '#'). */
	tag: string;
}

/** The scope this resolver reads. */
export interface CollectionResolverSettings {
	/**
	 * The collection's folder scope: the global Included folders plus the collection's
	 * effective Excluded folders (its own list, else the global one). Normalised by contract.
	 */
	folderScope: FolderScope;
}

/** A plain, pre-indexed note — the injection seam that keeps this module vault-free. */
export interface IndexedNote {
	/** Vault-relative path. */
	path: string;
	/** Normalized tags carried by the note (no leading '#'). */
	tags: readonly string[];
}

export type CollectionResolution =
	| { status: "resolved"; notes: IndexedNote[] }
	| { status: "misconfigured"; reason: string };

// ---------------------------------------------------------------------------
// Tag match
// ---------------------------------------------------------------------------

/**
 * The note carries `tag` itself — compared case-insensitively, as Obsidian does
 * (spec 011, ADR-57). A child tag (`<tag>/villain`) is not the tag.
 */
function carriesTag(note: IndexedNote, tag: string): boolean {
	return note.tags.some((noteTag) => tagMatches(noteTag, tag) === "exact");
}

// ---------------------------------------------------------------------------
// Resolver
// ---------------------------------------------------------------------------

/**
 * Resolve a collection to its member notes.
 *
 * - Unknown `collectionId` (absent from `collections`): resolves to an empty note
 *   list — not an error, not a misconfiguration. There is simply nothing to show.
 * - Empty or whitespace-only tag: `"misconfigured"` — never falls through to
 *   listing every note.
 * - Otherwise: notes carrying the tag (case-insensitively, ADR-57) that lie in
 *   `settings.folderScope`.
 */
export function resolveCollection(
	collectionId: string,
	collections: Readonly<Record<string, CollectionRecordConfig>>,
	settings: CollectionResolverSettings,
	index: readonly IndexedNote[],
): CollectionResolution {
	// Plain `collections[collectionId]` bracket access with an unvalidated key
	// inherits Object.prototype members ("constructor", "toString", ...): for
	// those keys the lookup is truthy even though nothing was ever stored, so
	// the own-property check below is required, not just a null guard.
	if (!Object.prototype.hasOwnProperty.call(collections, collectionId)) {
		return { status: "resolved", notes: [] };
	}
	const record = collections[collectionId];
	if (!record) {
		return { status: "resolved", notes: [] };
	}

	const tag = record.tag.trim();
	if (tag === "") {
		// User-facing copy, not developer-voiced: no internal collection id here
		// (codexTab.ts renders this string verbatim into the Codex grid) — the
		// selected pill above it already identifies which collection this is.
		return {
			status: "misconfigured",
			reason: "This collection has no tag configured, so nothing can be shown — refusing to fall back to listing the whole vault.",
		};
	}

	const notes = index.filter(
		(note) => carriesTag(note, tag) && inFolderScope(note.path, settings.folderScope),
	);

	return { status: "resolved", notes };
}

/**
 * storyFilesReasons — the reason lines for story files a tag change touches (spec 011, ADR-59).
 *
 * - `retagReason`: the Set up story files row of a `retag`, naming each changed tag by its kind
 *   and its new tag.
 * - `editedItemRefusal`: the edited-file refusal, plus the old tags the file keeps when a tag
 *   change, not a newer shipped copy, is what it misses (PRD F4-AC4). Used by the dialog row, its
 *   result notice and executePlan, so the three say the same thing.
 *
 * @ref SDD/ADR-59
 * @ref PRD/F4-AC4
 */

import { editedRefusal } from "../vault/managedFileWriter";
import type { PlanItem, TagChange } from "./artifactTypes";

/** "a", "a and b", "a, b and c". */
export function joinAnd(items: readonly string[]): string {
	return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : (items[0] ?? "");
}

const hashed = (tag: string): string => `#${tag}`;

/** e.g. "The character tag changed to #cast." */
export function retagReason(changes: readonly TagChange[]): string {
	const kinds = joinAnd(changes.map((c) => c.kind));
	const tags = joinAnd(changes.map((c) => hashed(c.to)));
	return `The ${kinds} ${changes.length === 1 ? "tag" : "tags"} changed to ${tags}.`;
}

/** The edited-file refusal; with a tag change, followed by e.g. "It keeps #people." */
export function editedItemRefusal(item: PlanItem, prefix: string): string {
	const refusal = editedRefusal(item.path, prefix);
	const kept = item.tagChanges ?? [];
	if (kept.length === 0) return refusal;
	return `${refusal} It keeps ${joinAnd(kept.map((c) => hashed(c.from)))}.`;
}

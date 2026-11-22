/**
 * journalEntries — small, pure questions about journal v2 entries (spec 011 ADR-63).
 *
 * Shared by the journal (path upkeep, probes, apply) and the step label, so
 * "which entries name a note" and "which entries are frontmatter fields" are
 * answered in one place.
 */
import type { Entry, FieldEntry, PathEntry, SkippedEntry, SkipReason, UndoDirection } from "./journalTypes";

/** How a skipped `setting` entry is named in an outcome. */
export const SETTING_ENTRY_NAME = "entity tags setting";

/** Whether the entry names a vault path (every kind but `setting`). */
export function hasPath(entry: Entry): entry is PathEntry {
	return entry.kind !== "setting";
}

/** The `field` entries, in step order. */
export function fieldEntries(entries: readonly Entry[]): FieldEntry[] {
	return entries.filter((e): e is FieldEntry => e.kind === "field");
}

/** The outcome's name for `entry` left alone for `reason`: its path, or `SETTING_ENTRY_NAME`. */
export function skippedEntry(entry: Entry, reason: SkipReason): SkippedEntry {
	return { kind: entry.kind, name: hasPath(entry) ? entry.path : SETTING_ENTRY_NAME, reason };
}

/** Undo reverses notes body first, then frontmatter, then managed files, then the setting; redo the reverse. */
const UNDO_ORDER: readonly Entry["kind"][] = ["tokens", "field", "managed", "setting"];

/**
 * The entries in the order one direction applies them (stable within a kind). Per note, undo applies
 * `tokens` before `field` and redo `field` before `tokens`: token offsets refer to the text with the
 * new frontmatter in place (SDD Complex Logic).
 */
export function inApplyOrder(entries: readonly Entry[], direction: UndoDirection): Entry[] {
	const order = direction === "undo" ? UNDO_ORDER : [...UNDO_ORDER].reverse();
	return [...entries].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** Whether the entry's file is absent in the state the next apply on `side` expects: an undone creation. */
export function expectsNoFile(entry: Entry, side: UndoDirection): boolean {
	return side === "redo" && entry.kind === "managed" && entry.text.before === null;
}

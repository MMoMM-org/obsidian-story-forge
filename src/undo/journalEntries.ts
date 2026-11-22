/**
 * journalEntries — small, pure questions about journal v2 entries (spec 011 ADR-63).
 *
 * Shared by the journal (path upkeep, probes, apply) and the step label, so
 * "which entries name a note" and "which entries are frontmatter fields" are
 * answered in one place.
 */
import type { Entry, FieldEntry, PathEntry } from "./journalTypes";

/** Whether the entry names a vault path (every kind but `setting`). */
export function hasPath(entry: Entry): entry is PathEntry {
	return entry.kind !== "setting";
}

/** The `field` entries, in step order. */
export function fieldEntries(entries: readonly Entry[]): FieldEntry[] {
	return entries.filter((e): e is FieldEntry => e.kind === "field");
}

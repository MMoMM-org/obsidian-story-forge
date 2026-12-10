/**
 * journalEntries — small, pure questions about journal v2 entries (spec 011 ADR-63).
 *
 * Shared by the journal (path upkeep, probes, apply) and the step label, so
 * "which entries name a note" and "which entries are frontmatter fields" are
 * answered in one place.
 */
import type { Entry, FieldEntry, KeptTag, PathEntry, SettingEntry, SkippedEntry, SkipReason, TokensEntry, UndoDirection } from "./journalTypes";

/** How a skipped entity tags `setting` entry is named in an outcome. */
export const SETTING_ENTRY_NAME = "entity tags setting";
/** How a skipped folder scope `setting` entry is named in an outcome (spec 015). */
export const FOLDER_SCOPE_SETTING_NAME = "story folders setting";

/** The outcome's name for a `setting` entry of this key. */
export function settingEntryName(key: SettingEntry["key"]): string {
	return key === "folderScope" ? FOLDER_SCOPE_SETTING_NAME : SETTING_ENTRY_NAME;
}

/** Whether the entry names a vault path (every kind but `setting`). */
export function hasPath(entry: Entry): entry is PathEntry {
	return entry.kind !== "setting";
}

/** The `field` entries, in step order. */
export function fieldEntries(entries: readonly Entry[]): FieldEntry[] {
	return entries.filter((e): e is FieldEntry => e.kind === "field");
}

/**
 * The outcome's name for `entry` left alone for `reason`: its path, or `settingEntryName`. A `managed`
 * entry adds its store; `kept` (a `setting` entry's tag in force) is added when given.
 */
export function skippedEntry(entry: Entry, reason: SkipReason, kept?: KeptTag): SkippedEntry {
	const named: SkippedEntry = { kind: entry.kind, name: hasPath(entry) ? entry.path : settingEntryName(entry.key), reason };
	if (entry.kind === "managed") return { ...named, store: entry.store };
	return kept === undefined ? named : { ...named, kept };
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

/** The entries of a note that are applied together in a `skip-changed` step (`noteGroup.ts`). */
export type NoteEntry = TokensEntry | FieldEntry;

/** One thing to apply: a note's entries, or a `managed` or `setting` entry on its own. */
export type ApplyUnit =
	| { readonly kind: "note"; readonly entries: readonly [NoteEntry, ...NoteEntry[]] }
	| { readonly kind: "single"; readonly entry: Exclude<Entry, NoteEntry> };

/**
 * `ordered` (apply order) as units: the `tokens` and `field` entries of one path become one note unit,
 * placed where its first entry is and keeping their order. `managed` and `setting` entries stay single.
 */
export function noteUnits(ordered: readonly Entry[]): ApplyUnit[] {
	const units: ApplyUnit[] = [];
	const notes = new Map<string, NoteEntry[]>();
	for (const e of ordered) {
		if (e.kind === "managed" || e.kind === "setting") {
			units.push({ kind: "single", entry: e });
			continue;
		}
		const group = notes.get(e.path);
		if (group !== undefined) group.push(e);
		else {
			const entries: [NoteEntry, ...NoteEntry[]] = [e];
			notes.set(e.path, entries);
			units.push({ kind: "note", entries });
		}
	}
	return units;
}

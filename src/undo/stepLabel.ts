/**
 * stepLabel — every user-facing string of the undo journal (ADR-49).
 *
 * The wording is the signed-off text of mockups U5-U9 (2026-11-06, P1/P6/P8/P9/P10), and for a
 * `skip-changed` step (a tag change) of spec 011 mockups E5c/E6 (2026-11-22), and for a folder change
 * of spec 015 mockup N5 (revised 2026-12-09). All of it lives here so
 * one file changes. Pure. A notice of several lines joins them with "\n": the first is its heading.
 */
import { FOLDER_SCOPE_SETTING_NAME, fieldEntries } from "./journalEntries";
import type {
	ChangeCounts, ConflictReport, Entry, ManagedEntry, SkippedEntry, Slot, Step, StepLabel, StepSummary, UndoDirection, UndoOutcome,
} from "./journalTypes";

/** Values longer than this are cut and end in an ellipsis. */
export const MAX_DISPLAY_CHARS = 40;
const MAX_NAMED_CONFLICTS = 3;
/** Skipped notes named in an undo notice before "and N more" (E5a/E6b). */
const MAX_NAMED_SKIPPED = 5;

function noteName(path: string): string {
	const base = path.slice(path.lastIndexOf("/") + 1);
	return base.endsWith(".md") ? base.slice(0, -3) : base;
}

function truncate(text: string): string {
	return text.length > MAX_DISPLAY_CHARS ? `${text.slice(0, MAX_DISPLAY_CHARS)}…` : text;
}

/** A list item or scalar as plain text; maps (the only objects left after YAML) as JSON. */
function plainText(v: unknown): string {
	if (typeof v === "object" && v !== null) return JSON.stringify(v);
	return String(v);
}

function listText(items: readonly unknown[]): string {
	if (items.length === 0) return "empty list";
	return truncate(items.map(plainText).join(", "));
}

/** A value as it reads in a notice: strings quoted, lists joined, absent as "not set". */
export function formatValue(slot: Slot): string {
	if (!slot.present) return "not set";
	const v = slot.value;
	if (v === null) return "empty";
	if (typeof v === "string") return `'${truncate(v)}'`;
	if (Array.isArray(v)) return listText(v);
	return truncate(plainText(v));
}

export function summariseStep(step: Step): StepSummary {
	const fields = fieldEntries(step.entries);
	const fieldCount = fields.reduce((sum, f) => sum + f.changes.length, 0);
	const noteCount = fields.length;
	return { id: step.id, label: labelFor(step, fieldCount, noteCount), fieldCount, noteCount };
}

export function stepLabel(step: Step): string {
	return summariseStep(step).label;
}

/** A tag change: "change the character tag to #cast" (E6); a folder change: "change the story folders" (N5). */
function explicitLabel(label: StepLabel): string {
	return label.kind === "rescope" ? "change the story folders" : `change the ${label.entityKind} tag to #${label.to}`;
}

function labelFor(step: Step, fieldCount: number, noteCount: number): string {
	if (step.label !== undefined) return explicitLabel(step.label);
	const first = fieldEntries(step.entries)[0];
	if (noteCount === 1 && first !== undefined) {
		const name = noteName(first.path);
		return fieldCount === 1 && first.changes[0] ? `${first.changes[0].key} in ${name}` : `${fieldCount} changes in ${name}`;
	}
	return `${fieldCount} changes in ${noteCount} notes`;
}

function verb(direction: UndoDirection): string {
	return direction === "undo" ? "Undo" : "Redo";
}

function nothingTo(direction: UndoDirection): string {
	return `Nothing to ${direction}`;
}

/** The control's tooltip and accessible name: "Undo: <label>", or "Nothing to undo" without a step. */
export function controlTitle(direction: UndoDirection, label: string | null): string {
	return label === null ? nothingTo(direction) : `${verb(direction)}: ${label}`;
}

/** The command that reverses this direction. No key is named: Cmd+Shift+Z is the note editor's own redo (P8). */
function reverseVerb(direction: UndoDirection): string {
	return direction === "undo" ? "Redo" : "Undo";
}

/** True for exactly one note holding exactly one change: "its change", else "their/its changes" (P10). */
function isSingleChange(paths: readonly string[], counts: ChangeCounts): boolean {
	const [only] = paths;
	return paths.length === 1 && only !== undefined && (counts[only] ?? 1) === 1;
}

function andList(names: readonly string[]): string {
	if (names.length < 2) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function conflictNames(conflicts: readonly ConflictReport[]): string {
	const named = conflicts.slice(0, MAX_NAMED_CONFLICTS).map(c => `${c.key} in ${noteName(c.path)}`);
	const rest = conflicts.length - named.length;
	return rest > 0 ? `${named.join(", ")} and ${rest} more` : andList(named);
}

function conflictSentence(o: Extract<UndoOutcome, { kind: "applied" }>): string {
	const [only] = o.conflicts;
	const reverse = reverseVerb(o.direction);
	if (o.conflicts.length === 1 && only !== undefined) {
		return `${verb(o.direction)}: ${only.key} in ${noteName(only.path)} is ${formatValue(only.written)} again. ` +
			`It had changed to ${formatValue(only.found)}; ${reverse} restores it.`;
	}
	return `${verb(o.direction)}: ${conflictNames(o.conflicts)} had changed since; ${reverse} restores them.`;
}

function failedSentence(paths: readonly string[], direction: UndoDirection, counts: ChangeCounts): string {
	const names = andList(paths.map(noteName));
	const stays = isSingleChange(paths, counts) ? "its change stays" : paths.length === 1 ? "its changes stay" : "their changes stay";
	return `Couldn't write ${names}; ${stays} on the ${direction} stack.`;
}

function vanishedSentence(paths: readonly string[], counts: ChangeCounts): string {
	const names = andList(paths.map(noteName));
	const clause = paths.length > 1 ? "no longer exist; their changes were"
		: isSingleChange(paths, counts) ? "no longer exists; its change was" : "no longer exists; its changes were";
	return `${names} ${clause} removed from the undo history.`;
}

// --- skip-changed steps (spec 011 T6.3, mockups E6) --------------------------

/** What an undo notice counts and names: notes, story files (`artifacts`) and collections (`views`). */
type Thing = "note" | "story file" | "collection";

const PLURAL: Record<Thing, string> = { note: "notes", "story file": "story files", collection: "collections" };
const STORE_THING: Record<ManagedEntry["store"], Thing> = { artifacts: "story file", views: "collection" };

function countOf(n: number, thing: Thing): string {
	return `${n} ${n === 1 ? thing : PLURAL[thing]}`;
}

function thingOf(e: Exclude<Entry, { kind: "setting" }>): Thing {
	return e.kind === "managed" ? STORE_THING[e.store] : "note";
}

/** "28 notes, the setting, 3 story files and 1 collection restored": what the applied part holds, none left out as zero. */
function restoredLine(step: Step, direction: UndoDirection): string {
	const paths: Record<Thing, Set<string>> = { note: new Set(), "story file": new Set(), collection: new Set() };
	for (const e of step.entries) if (e.kind !== "setting") paths[thingOf(e)].add(e.path);
	const count = (thing: Thing): string[] => (paths[thing].size > 0 ? [countOf(paths[thing].size, thing)] : []);
	const setting = step.entries.some((e) => e.kind === "setting") ? ["the setting"] : [];
	const items = [...count("note"), ...setting, ...count("story file"), ...count("collection")];
	return `${andList(items)} ${direction === "undo" ? "restored" : "reapplied"}`;
}

/** The first five names, then "and N more" (E6b). */
function namedList(names: readonly string[]): string {
	const named = names.slice(0, MAX_NAMED_SKIPPED).join(", ");
	const rest = names.length - MAX_NAMED_SKIPPED;
	return rest > 0 ? `${named} and ${rest} more` : named;
}

function skippedThingLine(thing: Thing, names: readonly string[], when: string): string {
	const leftAs = names.length === 1 ? "it is because it" : "they are because they";
	return `${countOf(names.length, thing)} left as ${leftAs} changed ${when}: ${namedList(names)}`;
}

function settingLine(s: SkippedEntry): string {
	if (s.name === FOLDER_SCOPE_SETTING_NAME) return "The story folders were changed again since, so they stay as they are.";
	return s.kept === undefined
		? "The entity tags setting was changed again since, so it stays as it is."
		: `The ${s.kept.entityKind} tag was changed again since, so it stays #${s.kept.tag}.`;
}

/**
 * When the things left alone changed: since the rename (E6b), since the folder change (N5), since the
 * undo (a redo), or afterwards (no label).
 */
function changedWhen(direction: UndoDirection, label: StepLabel | undefined): string {
	if (direction === "redo") return "since the undo";
	if (label === undefined) return "afterwards";
	return label.kind === "rescope" ? "since the folder change" : "since the rename";
}

/** One line per kind of thing left as it is (spec 011 ADR-64), each note named once; the setting by its tag. */
function skippedLines(skipped: readonly SkippedEntry[], direction: UndoDirection, label: StepLabel | undefined): string[] {
	const names: Record<Thing, Set<string>> = { note: new Set(), "story file": new Set(), collection: new Set() };
	const settings = skipped.filter((s) => s.kind === "setting");
	for (const s of skipped) {
		if (s.kind !== "setting") names[s.store === undefined ? "note" : STORE_THING[s.store]].add(noteName(s.name));
	}
	const when = changedWhen(direction, label);
	const line = (thing: Thing): string[] => (names[thing].size > 0 ? [skippedThingLine(thing, [...names[thing]], when)] : []);
	return [...line("note"), ...settings.map(settingLine), ...line("story file"), ...line("collection")];
}

/** E6: "Undid: <label>", what was restored, what was left as it is, then what failed or is gone. */
function skipChangedNotice(o: Extract<UndoOutcome, { kind: "applied" }>): string {
	const lines = [`${o.direction === "undo" ? "Undid" : "Redid"}: ${stepLabel(o.step)}`, restoredLine(o.step, o.direction)];
	if (o.skipped !== undefined) lines.push(...skippedLines(o.skipped, o.direction, o.step.label));
	if (o.failedPaths.length > 0) lines.push(failedSentence(o.failedPaths, o.direction, o.changeCounts));
	if (o.vanishedPaths.length > 0) lines.push(vanishedSentence(o.vanishedPaths, o.changeCounts));
	return lines.join("\n");
}

/** `text`, then the skipped lines below it when there are any. */
function withSkipped(text: string, skipped: readonly SkippedEntry[] | undefined, direction: UndoDirection, label: StepLabel | undefined): string {
	return skipped === undefined ? text : [text, ...skippedLines(skipped, direction, label)].join("\n");
}

function skippedNotice(o: Extract<UndoOutcome, { kind: "skipped" }>): string {
	const main = withSkipped(nothingTo(o.direction), o.skipped, o.direction, o.label);
	return o.vanishedPaths.length > 0 ? `${main}\n${vanishedSentence(o.vanishedPaths, o.changeCounts)}` : main;
}

/** E5c: the step-bound Undo found a newer step on top (ADR-65). */
function blockedNotice(o: Extract<UndoOutcome, { kind: "blocked" }>): string {
	const label = o.step.label;
	const what = label === undefined ? "this change" : label.kind === "rescope" ? "the folder change" : "the tag change";
	return `Undo the later change first\nA newer change is on top of the undo history. Undo it, then undo ${what}.`;
}

/** Undo/redo pressed while a tag change (spec 011 T8.2) or a folder change (spec 015) holds its step open. */
function busyNotice(direction: UndoDirection, label: StepLabel | undefined): string {
	const what = label?.kind === "rescope" ? "A folder change" : "A tag change";
	return `${what} is still running. ${direction === "undo" ? "Undo" : "Redo"} once it has finished.`;
}

// --- overwrite steps (spec 009) -----------------------------------------------

function appliedNotice(o: Extract<UndoOutcome, { kind: "applied" }>): string {
	if (o.step.policy === "skip-changed") return skipChangedNotice(o);
	const main = o.conflicts.length > 0 ? conflictSentence(o) : `${verb(o.direction)}: ${stepLabel(o.step)}`;
	const extras: string[] = [];
	if (o.failedPaths.length > 0) extras.push(failedSentence(o.failedPaths, o.direction, o.changeCounts));
	if (o.vanishedPaths.length > 0) extras.push(vanishedSentence(o.vanishedPaths, o.changeCounts));
	const text = extras.length === 0 ? main : [main.endsWith(".") ? main : `${main}.`, ...extras].join(" ");
	return withSkipped(text, o.skipped, o.direction, o.step.label);
}

function failedNotice(o: Extract<UndoOutcome, { kind: "failed" }>): string {
	const { fieldCount, noteCount } = summariseStep(o.step);
	const what = fieldCount === 1 ? "the change" : "the changes";
	const first = fieldEntries(o.step.entries)[0];
	const where = noteCount === 1 && first !== undefined ? noteName(first.path) : `${noteCount} notes`;
	const stays = fieldCount === 1 ? "It stays" : "They stay";
	const main = `Couldn't ${o.direction} ${what} in ${where}. ${stays} on the ${o.direction} stack; try again.`;
	const text = o.vanishedPaths.length > 0 ? `${main} ${vanishedSentence(o.vanishedPaths, o.changeCounts)}` : main;
	return withSkipped(text, o.skipped, o.direction, o.step.label);
}

/** The notice for an undo or redo that rejected unexpectedly (P1); the console warning stays. */
export function unexpectedErrorNotice(direction: UndoDirection): string {
	return `Couldn't ${direction}: an unexpected error occurred. See the developer console for details.`;
}

/** The notice after "Clear undo history" in the settings (ADR-48, mockup U11). */
export const HISTORY_CLEARED_NOTICE = "Undo history cleared";

/** The notice text for one undo/redo outcome. */
export function outcomeNotice(o: UndoOutcome): string {
	switch (o.kind) {
		case "empty":
			return nothingTo(o.direction);
		case "refused":
			return `Save your edit first (${noteName(o.path)})`;
		case "blocked":
			return blockedNotice(o);
		case "busy":
			return busyNotice(o.direction, o.label);
		case "failed":
			return failedNotice(o);
		case "vanished":
			return vanishedSentence(o.paths, o.changeCounts);
		case "applied":
			return appliedNotice(o);
		case "skipped":
			return skippedNotice(o);
	}
}

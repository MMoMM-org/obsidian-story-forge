/**
 * noteGroup — one note is undone and redone all-or-nothing in a `skip-changed` step (spec 011 T6.2,
 * the ADR-61 rule "one note is all-or-nothing", refining the SDD's per-entry wording).
 *
 * A note's `tokens` and `field` entries form a group, applied in `inApplyOrder` (undo: tokens, then
 * field; redo the reverse). If any entry of the group would be skipped, nothing is written to the note
 * and it is named once. The design:
 *
 * 1. Precheck, before any write: each `field` entry's current values in the metadata cache. A
 *    changed one skips the group unwritten.
 * 2. Write the entries in order; each applier runs its own checks first. The first entry is checked
 *    before anything is written, so on undo `tokens` (hashes) needs no precheck of its own; on redo
 *    `tokens` follows the `field` write and can only be checked then, and a lagging cache can let a
 *    changed field through to its write.
 * 3. An entry that is skipped or fails after an earlier write of its group puts the note back: the
 *    text it started from is written compare-and-set over the text the group last wrote
 *    (`vault.process`). Put back after a skip: the group is skipped; after a failure: it fails and
 *    stays. If the note cannot be put back (it changed meanwhile, or the write throws), the group
 *    fails and stays on the stack, and a warning says the note may be half-applied.
 *
 * 4. The note's hash (PRD F6-AC2): a `field` entry from a tag rename carries `afterHash`, the hash of
 *    the whole note after the rename. Undo skips the note unwritten when its text no longer hashes to
 *    it; redo checks the text after its writes and puts the note back when it does not. So any change
 *    since the step, a body edit in a frontmatter-only note included, leaves the note as it is.
 *
 * A one-entry group without a hash is just its entry. `managed` and `setting` entries are not grouped.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-61, ADR-64, Error Handling
 */
import type { TFile } from "obsidian";
import { applyField, applyTokens, cacheDisagrees, failed, skipped, swapText, tokensFrom, type ApplierContext, type Verdict } from "./entryAppliers";
import { skippedEntry, type NoteEntry } from "./journalEntries";
import type { Entry, SkippedEntry, UndoDirection } from "./journalTypes";
import { sha256Hex } from "./tokenEdits";

/** What became of one note's group: every entry moved, the note named once as skipped, or the whole group failed or vanished. */
export type NoteVerdict =
	| { readonly kind: "moved"; readonly entries: readonly Entry[] }
	| { readonly kind: "skipped"; readonly skipped: SkippedEntry }
	| { readonly kind: "failed" }
	| { readonly kind: "vanished" };

const FAILED: NoteVerdict = { kind: "failed" };
const VANISHED: NoteVerdict = { kind: "vanished" };

/** Apply one note's entries (same path, apply order) all-or-nothing. Never throws. */
export async function applyNote(ctx: ApplierContext, group: readonly [NoteEntry, ...NoteEntry[]], dir: UndoDirection): Promise<NoteVerdict> {
	const [first] = group;
	const noteHash = noteHashOf(group);
	if (group.length === 1 && noteHash === undefined) return asNote(first, await applyOne(ctx, first, dir));
	const file = ctx.app.vault.getFileByPath(first.path);
	if (file === null) return VANISHED;
	let start: string;
	try {
		start = await ctx.app.vault.read(file);
	} catch (err) {
		return asNote(first, failed(`couldn't read ${first.path}`, err));
	}
	if (dir === "undo" && noteHash !== undefined && (await sha256Hex(start)) !== noteHash) return asNote(first, skipped(first.path, "changed"));
	const refused = group.find((e) => e.kind === "field" && cacheDisagrees(ctx.app, file, e, dir));
	if (refused !== undefined) return asNote(refused, skipped(refused.path, "changed"));
	const written = await writeAll(ctx, file, start, group, dir);
	if (written.verdict.kind !== "moved" || dir !== "redo" || noteHash === undefined) return written.verdict;
	const reached = written.text ?? (await readOrNull(ctx, file));
	if (reached !== null && (await sha256Hex(reached)) === noteHash) return written.verdict;
	return putBack(ctx, file, { written: reached, start }, first, skipped(first.path, "changed"));
}

/** The hash of the whole note after the step, carried by a tag rename's `field` entry. */
function noteHashOf(group: readonly NoteEntry[]): string | undefined {
	for (const e of group) if (e.kind === "field" && e.afterHash !== undefined) return e.afterHash;
	return undefined;
}

function applyOne(ctx: ApplierContext, e: NoteEntry, dir: UndoDirection): Promise<Verdict> {
	return e.kind === "tokens" ? applyTokens(ctx, e, dir) : applyField(ctx, e, dir);
}

/** One entry's verdict as the group's (the entry is the whole group, or nothing was written yet). */
function asNote(e: NoteEntry, v: Verdict): NoteVerdict {
	if (v.kind === "moved") return { kind: "moved", entries: [v.entry] };
	if (v.kind === "skipped") return { kind: "skipped", skipped: skippedEntry(e, v.reason) };
	return v.kind === "failed" ? FAILED : VANISHED;
}

/**
 * Write the group in order; the first entry that does not move ends it, putting back what was written.
 * Also returns the text the group left (null when it could not be read).
 */
async function writeAll(ctx: ApplierContext, file: TFile, start: string, group: readonly NoteEntry[], dir: UndoDirection): Promise<{ verdict: NoteVerdict; text: string | null }> {
	const moved: Entry[] = [];
	let text: string | null = start;
	for (const e of group) {
		const v: Verdict = e.kind === "tokens" && text !== null ? await tokensFrom(ctx.app, file, e, dir, text) : await applyOne(ctx, e, dir);
		if (v.kind !== "moved") return { verdict: moved.length === 0 ? asNote(e, v) : await putBack(ctx, file, { written: text, start }, e, v), text: null };
		moved.push(v.entry);
		text = v.text ?? (await readOrNull(ctx, file));
	}
	return { verdict: { kind: "moved", entries: moved }, text };
}

async function readOrNull(ctx: ApplierContext, file: TFile): Promise<string | null> {
	try {
		return await ctx.app.vault.read(file);
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: couldn't read ${file.path} after writing it.`, err);
		return null;
	}
}

/** Restore `start` over `written` after `e` ended the group with `v`. Not restorable: the group fails. */
async function putBack(ctx: ApplierContext, file: TFile, texts: { written: string | null; start: string }, e: NoteEntry, v: Verdict): Promise<NoteVerdict> {
	if (await swapBack(ctx, file, texts.written, texts.start)) {
		return v.kind === "skipped" ? { kind: "skipped", skipped: skippedEntry(e, v.reason) } : FAILED;
	}
	console.warn(`[StoryForge] Undo journal: couldn't put ${file.path} back after part of its change was applied; it may be half-applied, and its change stays on the stack.`);
	return FAILED;
}

async function swapBack(ctx: ApplierContext, file: TFile, written: string | null, start: string): Promise<boolean> {
	if (written === null) return false;
	try {
		return await swapText(ctx.app, file, written, start);
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: putting ${file.path} back failed.`, err);
		return false;
	}
}

/**
 * entryAppliers — undo/redo of the journal v2 entries that are not frontmatter fields (spec 011
 * T6.2, ADR-63/64, SDD Error Handling "Undo of a rename").
 *
 * Each applier checks that its target is in the state the step left it in, writes the other state,
 * and answers with a verdict; it never throws. These checks hold whatever the step's policy: a token
 * offset is meaningless on a changed text, a hand-edited story file is never overwritten (spec 010),
 * and the setting is restored only from the value the step set. `field` entries stay in
 * `undoJournal.ts`, where the policy decides between overwrite (spec 009) and skip.
 *
 * Writes go through the Vault API only (`process`, `managedFileWriter`), never the adapter. Text is
 * swapped compare-and-set: `process` writes only when the note still holds the text that was hashed.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — Complex Logic, Error Handling, ADR-63/64
 */
import type { App, TFile } from "obsidian";
import { computeChecksum } from "consent/checksum";
import { sameEntityTags } from "tags/entityTags";
import { createNew, messageOf, readExisting, undo as trashOrRestore } from "vault/managedFileWriter";
import type { Entry, ManagedEntry, ManagedRecordTarget, SettingEntry, SkipReason, TokensEntry, UndoDirection, UndoTargets } from "./journalTypes";
import { redoTokenEdits, sha256Hex, undoTokenEdits } from "./tokenEdits";

/** What became of one entry: moved to the other stack, skipped (it leaves the step), failed (it stays), vanished. */
export type Verdict =
	| { readonly kind: "moved"; readonly entry: Entry }
	| { readonly kind: "skipped"; readonly reason: SkipReason }
	| { readonly kind: "failed" }
	| { readonly kind: "vanished" };

export interface ApplierContext {
	readonly app: App;
	/** Absent: `setting` and `managed` entries fail and stay on the stack. */
	readonly targets: UndoTargets | undefined;
}

const FAILED: Verdict = { kind: "failed" };
const VANISHED: Verdict = { kind: "vanished" };

function failed(what: string, err?: unknown): Verdict {
	console.warn(`[StoryForge] Undo journal: ${what}; the change stays on the stack.`, ...(err === undefined ? [] : [err]));
	return FAILED;
}

function skipped(path: string, reason: SkipReason): Verdict {
	console.debug(`[StoryForge] Undo journal: left ${path} as it is (${reason}).`);
	return { kind: "skipped", reason };
}

/** Replace the text of `file` with `next` only if it still is `current`. @returns whether it did */
async function swapText(app: App, file: TFile, current: string, next: string): Promise<boolean> {
	let swapped = false;
	await app.vault.process(file, (data: string) => {
		if (data !== current) return data;
		swapped = true;
		return next;
	});
	return swapped;
}

// --- tokens ------------------------------------------------------------------

/** Undo: AFTER → intermediate (`beforeHash`). Redo: intermediate → AFTER, offsets mapped (Complex Logic). */
export async function applyTokens(ctx: ApplierContext, e: TokensEntry, dir: UndoDirection): Promise<Verdict> {
	const file = ctx.app.vault.getFileByPath(e.path);
	if (file === null) return VANISHED;
	const [expected, reached] = dir === "undo" ? [e.afterHash, e.beforeHash] : [e.beforeHash, e.afterHash];
	try {
		const current = await ctx.app.vault.read(file);
		if ((await sha256Hex(current)) !== expected) return skipped(e.path, "changed");
		const next = dir === "undo" ? undoTokenEdits(current, e.edits) : redoTokenEdits(current, e.edits);
		if ((await sha256Hex(next)) !== reached) return skipped(e.path, "mismatch");
		return (await swapText(ctx.app, file, current, next)) ? { kind: "moved", entry: e } : skipped(e.path, "changed");
	} catch (err) {
		return failed(`couldn't write ${e.path}`, err);
	}
}

// --- setting -----------------------------------------------------------------

/** Restore the other tag map, only when the tags in force are the ones this direction expects. */
export async function applySetting(ctx: ApplierContext, e: SettingEntry, dir: UndoDirection): Promise<Verdict> {
	const tags = ctx.targets?.entityTags;
	if (tags === undefined) return failed("no entity tag target is wired for the setting entry");
	const [expected, target] = dir === "undo" ? [e.after, e.before] : [e.before, e.after];
	if (!sameEntityTags(tags.current(), expected)) return skipped("the entity tags setting", "changed");
	try {
		await tags.set({ ...target });
		return { kind: "moved", entry: e };
	} catch (err) {
		return failed("couldn't save the entity tags setting", err);
	}
}

// --- managed -----------------------------------------------------------------

/** One side of a managed entry: the text and the record a direction finds or writes (null: none). */
interface ManagedState {
	readonly text: string | null;
	readonly record: unknown;
}

function sides(e: ManagedEntry, dir: UndoDirection): { from: ManagedState; to: ManagedState } {
	const after = { text: e.text.after, record: e.record.after };
	const before = { text: e.text.before, record: e.record.before };
	return dir === "undo" ? { from: after, to: before } : { from: before, to: after };
}

/**
 * Whether the file and the record are as `from` left them: the record's checksum is the one `from`
 * recorded, and the file's checksum is the current record's (no file and no record when `from` has none).
 */
async function inState(target: ManagedRecordTarget, id: string, content: string | null, from: ManagedState): Promise<boolean> {
	const current = await target.get(id);
	if (from.record === null || from.record === undefined) return current === undefined && content === null && from.text === null;
	const claimed = current === undefined ? null : target.checksumOf(current);
	if (claimed === null || claimed !== target.checksumOf(from.record)) return false;
	return content !== null && (await computeChecksum(content)) === claimed;
}

/** Make the file hold `to` (null: trash it), starting from `content`. @returns false when the file changed meanwhile */
async function writeText(app: App, path: string, content: string | null, to: string | null): Promise<boolean> {
	if (to === null) {
		await trashOrRestore(app, { path, previous: null });
		return true;
	}
	if (content === null) {
		await createNew(app, path, to);
		return true;
	}
	const file = app.vault.getFileByPath(path);
	return file !== null && (await swapText(app, file, content, to));
}

async function writeRecord(target: ManagedRecordTarget, id: string, record: unknown): Promise<void> {
	if (record === null || record === undefined) await target.delete(id);
	else await target.set(id, record);
}

/** Write the file back as it was after a failed record save; best-effort, logged. */
async function putBack(app: App, path: string, written: string | null, content: string | null): Promise<void> {
	try {
		await writeText(app, path, written, content);
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: couldn't put ${path} back after its record failed to save.`, err);
	}
}

/** Restore a story file or catalog install and its record, when both are as the step left them. */
export async function applyManaged(ctx: ApplierContext, e: ManagedEntry, dir: UndoDirection): Promise<Verdict> {
	const target = ctx.targets?.managed[e.store];
	if (target === undefined) return failed(`no ${e.store} record target is wired for ${e.path}`);
	const { from, to } = sides(e, dir);
	const read = await readExisting(ctx.app, e.path, "Undo");
	if ("refusal" in read) return failed(read.refusal);
	const content = "absent" in read ? null : read.content;
	if (content === null && from.text !== null) return VANISHED;
	try {
		if (!(await inState(target, e.id, content, from))) return skipped(e.path, "changed");
		if (!(await writeText(ctx.app, e.path, content, to.text))) return skipped(e.path, "changed");
	} catch (err) {
		return failed(`couldn't write ${e.path}: ${messageOf(err)}`, err);
	}
	try {
		await writeRecord(target, e.id, to.record);
	} catch (err) {
		await putBack(ctx.app, e.path, to.text, content);
		return failed(`couldn't save the record of ${e.path}`, err);
	}
	return { kind: "moved", entry: e };
}

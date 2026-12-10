/**
 * entryAppliers — undo/redo of single journal v2 entries (spec 011 T6.2, ADR-63/64, SDD Error
 * Handling "Undo of a rename").
 *
 * Each applier checks that its target is in the state the step left it in, writes the other state,
 * and answers with a verdict; it never throws. These checks hold whatever the step's policy: a token
 * offset is meaningless on a changed text, a hand-edited story file is never overwritten (spec 010),
 * and the setting is restored only from the value the step set. `applyField` is the `skip-changed`
 * field applier; an `overwrite` field entry stays in `undoJournal.ts` (spec 009). The entries of one
 * note are applied together by `noteGroup.ts`.
 *
 * Writes go through the Vault API only (`process`, `managedFileWriter`), never the adapter. Text is
 * swapped compare-and-set: `process` writes only when the note still holds the text that was hashed.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — Complex Logic, Error Handling, ADR-63/64
 */
import type { App, TFile } from "obsidian";
import { computeChecksum } from "consent/checksum";
import type { RestoreFn, RestoreOp } from "inspector/frontmatterWriter";
import { sameFolderScope } from "scoping/folderScope";
import { KIND_ORDER, sameEntityTags, type EntityTags } from "tags/entityTags";
import { createNew, messageOf, readExisting, undo as trashOrRestore } from "vault/managedFileWriter";
import type {
	EntityTagsSettingEntry, Entry, FieldChange, FieldEntry, FolderScopeSettingEntry, KeptTag, ManagedEntry, ManagedRecordTarget, SettingEntry, SkipReason, Slot,
	TokensEntry, UndoDirection, UndoTargets,
} from "./journalTypes";
import { redoTokenEdits, sha256Hex, undoTokenEdits } from "./tokenEdits";
import { slotOf, slotsEqual } from "./yamlValue";

/**
 * What became of one entry: moved to the other stack, skipped (it leaves the step), failed (it stays),
 * vanished. A moved `tokens` entry carries the text it wrote; a skipped `setting` entry the tag it kept.
 */
export type Verdict =
	| { readonly kind: "moved"; readonly entry: Entry; readonly text?: string }
	| { readonly kind: "skipped"; readonly reason: SkipReason; readonly kept?: KeptTag }
	| { readonly kind: "failed" }
	| { readonly kind: "vanished" };

export interface ApplierContext {
	readonly app: App;
	/** Absent: `setting` and `managed` entries fail and stay on the stack. */
	readonly targets: UndoTargets | undefined;
	/** The unrecorded frontmatter write (late-bound, `installWriteRecorder`). */
	readonly restore: () => RestoreFn;
}

const FAILED: Verdict = { kind: "failed" };
const VANISHED: Verdict = { kind: "vanished" };

export function failed(what: string, err?: unknown): Verdict {
	console.warn(`[StoryForge] Undo journal: ${what}; the change stays on the stack.`, ...(err === undefined ? [] : [err]));
	return FAILED;
}

export function skipped(path: string, reason: SkipReason): Verdict {
	console.debug(`[StoryForge] Undo journal: left ${path} as it is (${reason}).`);
	return { kind: "skipped", reason };
}

/** Replace the text of `file` with `next` only if it still is `current`. @returns whether it did */
export async function swapText(app: App, file: TFile, current: string, next: string): Promise<boolean> {
	let swapped = false;
	await app.vault.process(file, (data: string) => {
		if (data !== current) return data;
		swapped = true;
		return next;
	});
	return swapped;
}

// --- tokens ------------------------------------------------------------------

/**
 * The text `current` turns into, or why it must be left alone: its hash is not the one this direction
 * starts from (`changed`), or the edits do not reach the other hash (`mismatch`). Pure apart from the hash.
 */
async function tokensTarget(current: string, e: TokensEntry, dir: UndoDirection): Promise<{ next: string } | { reason: SkipReason }> {
	const [expected, reached] = dir === "undo" ? [e.afterHash, e.beforeHash] : [e.beforeHash, e.afterHash];
	if ((await sha256Hex(current)) !== expected) return { reason: "changed" };
	const next = dir === "undo" ? undoTokenEdits(current, e.edits) : redoTokenEdits(current, e.edits);
	return (await sha256Hex(next)) === reached ? { next } : { reason: "mismatch" };
}

/** Undo: AFTER → intermediate (`beforeHash`). Redo: intermediate → AFTER, offsets mapped (Complex Logic). */
export async function applyTokens(ctx: ApplierContext, e: TokensEntry, dir: UndoDirection): Promise<Verdict> {
	const file = ctx.app.vault.getFileByPath(e.path);
	if (file === null) return VANISHED;
	try {
		return await tokensFrom(ctx.app, file, e, dir, await ctx.app.vault.read(file));
	} catch (err) {
		return failed(`couldn't write ${e.path}`, err);
	}
}

/** `applyTokens` on a text already read: written compare-and-set, so a note changed since `current` is skipped. */
export async function tokensFrom(app: App, file: TFile, e: TokensEntry, dir: UndoDirection, current: string): Promise<Verdict> {
	try {
		const target = await tokensTarget(current, e, dir);
		if ("reason" in target) return skipped(e.path, target.reason);
		const swapped = await swapText(app, file, current, target.next);
		return swapped ? { kind: "moved", entry: e, text: target.next } : skipped(e.path, "changed");
	} catch (err) {
		return failed(`couldn't write ${e.path}`, err);
	}
}

// --- field (skip-changed) ------------------------------------------------------

const ABSENT: Slot = { present: false };

/** What a field change expects to find: undo `after`, redo `before`. */
export function expectedOf(c: FieldChange, dir: UndoDirection): Slot {
	return dir === "undo" ? c.after : c.before;
}

/**
 * Whether the metadata cache shows a value other than the expected one. No cache yet (the note is not
 * indexed): false, and the guard inside the write decides.
 */
export function cacheDisagrees(app: App, file: TFile, f: FieldEntry, dir: UndoDirection): boolean {
	const cache = app.metadataCache.getFileCache(file);
	if (cache === null) return false;
	const fm: Record<string, unknown> = cache.frontmatter ?? {};
	return f.changes.some((c) => !slotsEqual(slotOf(fm, c.key), expectedOf(c, dir)));
}

/**
 * Write a `skip-changed` field entry only if every key still holds its expected value (ADR-64). The
 * metadata cache is checked first, so a changed note is skipped without `processFrontMatter`, which
 * writes the note back even when nothing changed. The same check runs inside the write, for a cache
 * that lags behind the file.
 */
export async function applyField(ctx: ApplierContext, f: FieldEntry, dir: UndoDirection): Promise<Verdict> {
	const file = ctx.app.vault.getFileByPath(f.path);
	if (file === null) return VANISHED;
	if (cacheDisagrees(ctx.app, file, f, dir)) return skipped(f.path, "changed");
	const ops: RestoreOp[] = f.changes.map((c) => ({ key: c.key, target: dir === "undo" ? c.before : c.after, expected: expectedOf(c, dir) }));
	let found: readonly Slot[];
	try {
		found = await ctx.restore()(file, ops);
		if (found.length !== ops.length) throw new Error(`restore answered ${found.length} slots for ${ops.length} keys`);
	} catch (err) {
		return failed(`couldn't write ${f.path}`, err);
	}
	if (f.changes.some((c, i) => !slotsEqual(found[i] ?? ABSENT, expectedOf(c, dir)))) return skipped(f.path, "changed");
	return { kind: "moved", entry: f };
}

// --- setting -----------------------------------------------------------------

/** Restore the setting's other value, by its key. */
export function applySetting(ctx: ApplierContext, e: SettingEntry, dir: UndoDirection): Promise<Verdict> {
	return e.key === "folderScope" ? applyFolderScope(ctx, e, dir) : applyEntityTags(ctx, e, dir);
}

/** Restore the other tag map, only when the tags in force are the ones this direction expects. */
async function applyEntityTags(ctx: ApplierContext, e: EntityTagsSettingEntry, dir: UndoDirection): Promise<Verdict> {
	const tags = ctx.targets?.entityTags;
	if (tags === undefined) return failed("no entity tag target is wired for the setting entry");
	const [expected, target] = dir === "undo" ? [e.after, e.before] : [e.before, e.after];
	const current = tags.current();
	if (!sameEntityTags(current, expected)) return keptSkip(e, current);
	try {
		await tags.set({ ...target });
		return { kind: "moved", entry: e };
	} catch (err) {
		return failed("couldn't save the entity tags setting", err);
	}
}

/** Restore the other folder scope (both lists), only when the scope in force is the one this direction expects. */
async function applyFolderScope(ctx: ApplierContext, e: FolderScopeSettingEntry, dir: UndoDirection): Promise<Verdict> {
	const folders = ctx.targets?.folderScope;
	if (folders === undefined) return failed("no folder scope target is wired for the setting entry");
	const [expected, target] = dir === "undo" ? [e.after, e.before] : [e.before, e.after];
	if (!sameFolderScope(folders.current(), expected)) return skipped("the story folders setting", "changed");
	try {
		await folders.set({ included: [...target.included], excluded: [...target.excluded] });
		return { kind: "moved", entry: e };
	} catch (err) {
		return failed("couldn't save the story folders setting", err);
	}
}

/** The skip of a setting changed since; with exactly one kind changed by the step, the tag in force for it. */
function keptSkip(e: EntityTagsSettingEntry, current: Readonly<EntityTags>): Verdict {
	const v = skipped("the entity tags setting", "changed");
	const changed = KIND_ORDER.filter((k) => e.before[k] !== e.after[k]);
	const [entityKind] = changed;
	return changed.length === 1 && entityKind !== undefined ? { kind: "skipped", reason: "changed", kept: { entityKind, tag: current[entityKind] } } : v;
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

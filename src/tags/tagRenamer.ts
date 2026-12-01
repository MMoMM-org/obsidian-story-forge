/**
 * tagRenamer — one note's tag rename and the journal entries it leaves (spec 011 T7.4, ADR-61,
 * PRD F3-AC2, SDD Error Handling and Complex Logic "Undo/redo of a `tokens` entry").
 *
 * Order per note: the body first, inside one `vault.process` (`editBody` verifies every cached
 * offset there and edits back to front), then the `tags` property through `renameTags`
 * (`processFrontMatter`). A body mismatch writes nothing, frontmatter included. A frontmatter
 * failure after a body pass puts the body back with a compare-and-set `vault.process`.
 *
 * The entries are taken from the FINAL text, read once with `vault.read` after both writes (a read,
 * not a no-op `vault.process`, so nothing is written a third time). The frontmatter write moves every
 * body offset by its length change; the shift is `fmDelta = final.length − bodyPassText.length`,
 * valid only when the text from the first edit onward is unchanged, which is checked. `afterHash` is
 * the final text's; `beforeHash` is the INTERMEDIATE text's (final text, token edits reversed, new
 * frontmatter kept), the text undo reaches after `tokens` and redo starts from after `field`. The
 * `field` entry carries the same `afterHash`, so a frontmatter-only note changed since is named too.
 *
 * Nothing is recorded here: the caller collects the entries into its explicit step (ADR-64), so an
 * interrupted rename leaves no partial step. Every `TokenEdit` holds a tag token on both sides and
 * nothing else of the note (CON-6).
 */
import type { App, TFile } from "obsidian";
import { renameTags } from "../inspector/frontmatterWriter";
import type { FieldChange, FieldEntry, TokenEdit, TokensEntry } from "../undo/journalTypes";
import { sha256Hex, undoTokenEdits } from "../undo/tokenEdits";
import { editBody } from "./bodyTagEditor";
import { requireTagArgument } from "./entityTags";
import type { InlineTagOccurrence } from "./findTagOccurrences";

/**
 * Why a note was left out. `changed`: its cached offsets no longer fit the text (nothing written).
 * `unsafe-edit`: an edit was not a tag token (nothing written). `write`: the body write failed.
 * `frontmatter`: the frontmatter could not be renamed (e.g. YAMLParseError); the body was put back.
 * `half-renamed`: something changed the note mid-rename and it could not be put back or recorded.
 */
export type RenameSkipReason = "changed" | "unsafe-edit" | "write" | "frontmatter" | "half-renamed";

export type RenameEntry = TokensEntry | FieldEntry;

export type NoteRenameResult =
	| { readonly status: "renamed"; readonly entries: readonly RenameEntry[] }
	| { readonly status: "unchanged" }
	| { readonly status: "skipped"; readonly path: string; readonly reason: RenameSkipReason; readonly message: string };

type Skipped = Extract<NoteRenameResult, { status: "skipped" }>;

/** The body pass as written: the text left in the file and its edits (AFTER offsets in that text). */
interface WrittenBody {
	readonly text: string;
	readonly edits: readonly TokenEdit[];
}

const UNCHANGED: NoteRenameResult = { status: "unchanged" };
const TAG_TOKEN = /^#[^\s#]\S*$/u;

/** True when both sides of `edit` are one tag token: `#` and non-space characters, nothing else. */
export function isTagTokenEdit(edit: TokenEdit): boolean {
	return TAG_TOKEN.test(edit.before) && TAG_TOKEN.test(edit.after);
}

function skip(file: TFile, reason: RenameSkipReason, message: string): Skipped {
	return { status: "skipped", path: file.path, reason, message };
}

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/**
 * The body pass inside one `vault.process`: verify and edit, or leave the text as it is. Returns the
 * written body, null when no token changed, or a skip. Edits whose tokens are unchanged (a case-only
 * rename of a token already in the new casing) are dropped: they change no character.
 *
 * When the pass changes nothing, mismatches or is unsafe, `vault.process` still runs and the callback
 * returns `data` unchanged: the content stays byte-identical, but real Obsidian may still touch the
 * file's mtime.
 */
async function bodyPass(app: App, file: TFile, inline: readonly InlineTagOccurrence[], from: string, to: string): Promise<WrittenBody | null | Skipped> {
	// A holder, not a `let`: the callback assigns it, and a repeated callback overwrites it.
	const pass: { outcome: WrittenBody | null | "mismatch" | "unsafe" } = { outcome: null };
	try {
		await app.vault.process(file, (data: string) => {
			const result = editBody(data, inline, from, to);
			pass.outcome = "mismatch" in result ? "mismatch" : written(result.text, result.edits);
			return typeof pass.outcome === "object" && pass.outcome !== null ? pass.outcome.text : data;
		});
	} catch (err) {
		return skip(file, "write", `could not be written: ${messageOf(err)}`);
	}
	const { outcome } = pass;
	if (outcome === "mismatch") return skip(file, "changed", "changed while renaming");
	if (outcome === "unsafe") return skip(file, "unsafe-edit", "an edit was not a tag token; nothing written");
	return outcome;
}

/** The written body, null when no character changes, or "unsafe" when an edit is not a tag token (CON-6). */
function written(text: string, all: readonly TokenEdit[]): WrittenBody | null | "unsafe" {
	const edits = all.filter((e) => e.before !== e.after);
	if (!edits.every(isTagTokenEdit)) return "unsafe";
	return edits.length > 0 ? { text, edits } : null;
}

/** Put the body back after a failed frontmatter write, only if the text is still what the pass wrote. */
async function revertBody(app: App, file: TFile, body: WrittenBody, cause: unknown): Promise<Skipped> {
	const why = messageOf(cause);
	const put = { back: false };
	try {
		await app.vault.process(file, (data: string) => {
			put.back = data === body.text;
			return put.back ? undoTokenEdits(data, body.edits) : data;
		});
	} catch (err) {
		console.debug(`[StoryForge] renameNoteTags: could not put ${file.path} back`, err);
		put.back = false;
	}
	if (put.back) return skip(file, "frontmatter", `frontmatter could not be renamed (${why}); body edits reverted`);
	return skip(file, "half-renamed", `frontmatter could not be renamed (${why}) and the body changed meanwhile; the note may be half-renamed`);
}

/**
 * The body edits moved into `final` by the frontmatter's length change, or null when the text from the
 * first edit onward is not what the body pass wrote (something else changed the body meanwhile).
 */
function shiftIntoFinal(bodyText: string, final: string, edits: readonly TokenEdit[]): TokenEdit[] | null {
	const first = Math.min(...edits.map((e) => e.offset));
	if (!final.endsWith(bodyText.slice(first))) return null;
	const fmDelta = final.length - bodyText.length;
	return edits.map((e) => ({ ...e, offset: e.offset + fmDelta }));
}

/** The `tokens` entry from the text after both writes, or a skip when the body changed meanwhile. */
async function tokensEntry(file: TFile, final: string, afterHash: string, body: WrittenBody): Promise<TokensEntry | Skipped> {
	const edits = shiftIntoFinal(body.text, final, body.edits);
	if (edits === null) return skip(file, "half-renamed", "changed while renaming; the note may be half-renamed");
	return { kind: "tokens", path: file.path, beforeHash: await sha256Hex(undoTokenEdits(final, edits)), afterHash, edits };
}

/**
 * The entries for what changed: `tokens` (body), then `field` (frontmatter); unchanged when neither.
 * Both carry the hash of the final text, read once after both writes, so undo and redo can tell any
 * later change to the note, a frontmatter-only one included (PRD F6-AC2).
 */
async function entriesFor(app: App, file: TFile, body: WrittenBody | null, changes: readonly FieldChange[] | null): Promise<NoteRenameResult> {
	if (body === null && changes === null) return UNCHANGED;
	let final: string;
	try {
		final = await app.vault.read(file);
	} catch (err) {
		return skip(file, "half-renamed", `renamed but could not be read back (${messageOf(err)}); the note may be half-renamed`);
	}
	const afterHash = await sha256Hex(final);
	const entries: RenameEntry[] = [];
	if (body !== null) {
		const tokens = await tokensEntry(file, final, afterHash, body);
		if ("status" in tokens) return tokens;
		entries.push(tokens);
	}
	if (changes !== null) entries.push({ kind: "field", path: file.path, changes, afterHash });
	return { status: "renamed", entries };
}

/**
 * Rename the tag `from` (and its children) to `to` in one note: the inline tokens at the cached
 * `inline` occurrences, then the `tags` property. Returns the entries to record, `unchanged` when
 * nothing changed (or `from` equals `to` exactly), or the note skipped with a reason. Never records.
 * Throws when `from` or `to` is empty.
 */
export async function renameNoteTags(app: App, file: TFile, inline: readonly InlineTagOccurrence[], from: string, to: string): Promise<NoteRenameResult> {
	const oldTag = requireTagArgument(from, "old", "renameNoteTags");
	const newTag = requireTagArgument(to, "new", "renameNoteTags");
	if (oldTag === newTag) return UNCHANGED;
	const body = inline.length > 0 ? await bodyPass(app, file, inline, oldTag, newTag) : null;
	if (body !== null && "status" in body) return body;
	let changes: readonly FieldChange[] | null;
	try {
		changes = await renameTags(app, file, oldTag, newTag);
	} catch (err) {
		if (body === null) return skip(file, "frontmatter", `frontmatter could not be renamed (${messageOf(err)})`);
		return revertBody(app, file, body, err);
	}
	return entriesFor(app, file, body, changes);
}

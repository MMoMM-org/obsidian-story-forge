/**
 * tagRenamer — one note's tag rename and the journal entries it leaves (spec 011 T7.4, ADR-61,
 * PRD F3-AC2, SDD Error Handling and Complex Logic "Undo/redo of a `tokens` entry").
 *
 * Order per note: one text pass inside `vault.process` (`editNoteTags` renames the frontmatter tag
 * values as text, keeping the YAML as written, and the inline tokens at their verified cached
 * offsets, back to front). Only a frontmatter form the scanner does not edit as text
 * (`frontmatterTagTokens`) goes through `renameTags` (`processFrontMatter`) afterwards, which
 * re-serialises the YAML (CON-5). A mismatch writes nothing. A frontmatter failure after a text
 * pass puts the text back with a compare-and-set `vault.process`.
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
import { editNoteTags, type FrontmatterOutcome } from "./bodyTagEditor";
import { requireTagArgument, tagSuffix } from "./entityTags";
import type { InlineTagOccurrence } from "./findTagOccurrences";
import { scanFrontmatterTags } from "./frontmatterTagTokens";

/**
 * Why a note was left out. `changed`: its cached offsets no longer fit the text (nothing written).
 * `unsafe-edit`: an edit was not a tag token (nothing written). `write`: the body write failed.
 * `frontmatter`: the frontmatter could not be renamed (e.g. YAMLParseError); the body was put back.
 * `half-renamed`: something changed the note mid-rename and it could not be put back or recorded.
 */
export type RenameSkipReason = "changed" | "unsafe-edit" | "write" | "frontmatter" | "half-renamed";

export type RenameEntry = TokensEntry | FieldEntry;

export type NoteRenameResult =
	/** `frontmatterRenamed`: the `tags` property no longer holds the old tag (as text, or via processFrontMatter). */
	| { readonly status: "renamed"; readonly entries: readonly RenameEntry[]; readonly frontmatterRenamed: boolean }
	| { readonly status: "unchanged" }
	| { readonly status: "skipped"; readonly path: string; readonly reason: RenameSkipReason; readonly message: string };

type Skipped = Extract<NoteRenameResult, { status: "skipped" }>;

/** The body pass as written: the text left in the file and its edits (AFTER offsets in that text). */
interface WrittenBody {
	readonly text: string;
	readonly edits: readonly TokenEdit[];
}

const UNCHANGED: NoteRenameResult = { status: "unchanged" };
const TAG_TOKEN = /^#?[^\s#]\S*$/u;

/**
 * True when both sides of `edit` are one tag token and nothing else: non-space characters, with a
 * leading `#` on both sides (an inline tag) or on neither (a frontmatter value).
 */
export function isTagTokenEdit(edit: TokenEdit): boolean {
	return TAG_TOKEN.test(edit.before) && TAG_TOKEN.test(edit.after) && edit.before.startsWith("#") === edit.after.startsWith("#");
}

function skip(file: TFile, reason: RenameSkipReason, message: string): Skipped {
	return { status: "skipped", path: file.path, reason, message };
}

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** The text pass as written (or null when no character changed) and what became of the frontmatter. */
interface TextPass {
	readonly body: WrittenBody | null;
	readonly frontmatter: FrontmatterOutcome;
}

/**
 * The text pass inside one `vault.process`: the frontmatter tag values and the inline tokens, verified
 * and edited together, or the text left as it is. Edits whose tokens are unchanged (a case-only
 * rename of a token already in the new casing) are dropped: they change no character.
 *
 * When the pass changes nothing, mismatches or is unsafe, `vault.process` still runs and the callback
 * returns `data` unchanged: the content stays byte-identical, but real Obsidian may still touch the
 * file's mtime.
 */
async function textPass(app: App, file: TFile, inline: readonly InlineTagOccurrence[], from: string, to: string): Promise<TextPass | Skipped> {
	// A holder, not a `let`: the callback assigns it, and a repeated callback overwrites it.
	const pass: { outcome: WrittenBody | null | "mismatch" | "unsafe"; frontmatter: FrontmatterOutcome } = { outcome: null, frontmatter: "untouched" };
	try {
		await app.vault.process(file, (data: string) => {
			const result = editNoteTags(data, inline, from, to);
			if ("mismatch" in result) {
				pass.outcome = "mismatch";
				return data;
			}
			pass.frontmatter = result.frontmatter;
			pass.outcome = written(result.text, result.edits);
			return typeof pass.outcome === "object" && pass.outcome !== null ? pass.outcome.text : data;
		});
	} catch (err) {
		return skip(file, "write", `could not be written: ${messageOf(err)}`);
	}
	const { outcome, frontmatter } = pass;
	if (outcome === "mismatch") return skip(file, "changed", "changed while renaming");
	if (outcome === "unsafe") return skip(file, "unsafe-edit", "an edit was not a tag token; nothing written");
	return { body: outcome, frontmatter };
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
async function entriesFor(app: App, file: TFile, body: WrittenBody | null, changes: readonly FieldChange[] | null, frontmatterAsText: boolean): Promise<NoteRenameResult> {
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
	return { status: "renamed", entries, frontmatterRenamed: frontmatterAsText || changes !== null };
}

/**
 * How a note is renamed: the text pass (inline tokens, or a frontmatter tag value of `from`), only
 * `processFrontMatter` (no inline token and a frontmatter form the scanner does not edit), or not at
 * all (nothing of `from` in the cached text), so such a note is never written. The text pass
 * re-reads and re-scans the live text; a failed cached read takes the text pass, whose write reports it.
 */
async function routeFor(app: App, file: TFile, inline: readonly InlineTagOccurrence[], from: string): Promise<"pass" | "fallback" | "none"> {
	if (inline.length > 0) return "pass";
	let text: string;
	try {
		text = await app.vault.cachedRead(file);
	} catch {
		return "pass";
	}
	const scan = scanFrontmatterTags(text);
	if ("unsupported" in scan) return "fallback";
	return scan.tokens.some((t) => tagSuffix(t.value.replace(/^#/, ""), from) !== null) ? "pass" : "none";
}

/**
 * Rename the tag `from` (and its children) to `to` in one note: the frontmatter tag values and the
 * inline tokens at the cached `inline` occurrences in one text pass, which keeps the YAML as written;
 * a frontmatter form the scanner does not edit as text goes through `processFrontMatter` after it. Returns the entries to record, `unchanged` when
 * nothing changed (or `from` equals `to` exactly), or the note skipped with a reason. Never records.
 * Throws when `from` or `to` is empty.
 */
export async function renameNoteTags(app: App, file: TFile, inline: readonly InlineTagOccurrence[], from: string, to: string): Promise<NoteRenameResult> {
	const oldTag = requireTagArgument(from, "old", "renameNoteTags");
	const newTag = requireTagArgument(to, "new", "renameNoteTags");
	if (oldTag === newTag) return UNCHANGED;
	const route = await routeFor(app, file, inline, oldTag);
	if (route === "none") return UNCHANGED;
	const pass = route === "fallback" ? { body: null, frontmatter: "unsupported" as const } : await textPass(app, file, inline, oldTag, newTag);
	if ("status" in pass) return pass;
	const { body } = pass;
	if (pass.frontmatter !== "unsupported") return entriesFor(app, file, body, null, pass.frontmatter === "renamed");
	let changes: readonly FieldChange[] | null;
	try {
		changes = await renameTags(app, file, oldTag, newTag);
	} catch (err) {
		if (body === null) return skip(file, "frontmatter", `frontmatter could not be renamed (${messageOf(err)})`);
		return revertBody(app, file, body, err);
	}
	return entriesFor(app, file, body, changes, false);
}

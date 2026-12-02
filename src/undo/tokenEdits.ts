/**
 * tokenEdits — the text arithmetic of a `tokens` entry (spec 011, SDD Complex Logic "Undo/redo of a
 * `tokens` entry"). Pure, apart from the hash.
 *
 * Offsets are stored for the AFTER text. Undo applies the edits back to front on the AFTER text, so
 * an earlier offset is never moved by a later edit. Redo maps each offset to the BEFORE text by
 * subtracting the length change of the edits in front of it, then applies back to front as well.
 * Neither checks the tokens: the caller compares the hashes before and after, which covers them.
 */
import { computeChecksum } from "consent/checksum";
import type { TokenEdit } from "./journalTypes";

/** Lower-case hex SHA-256 of `text` (UTF-8, no normalisation): the form `TokensEntry` stores. */
export async function sha256Hex(text: string): Promise<string> {
	return (await computeChecksum(text)).slice("sha256:".length);
}

/** The edits ordered by offset, last first. */
function descending(edits: readonly TokenEdit[]): TokenEdit[] {
	return [...edits].sort((a, b) => b.offset - a.offset);
}

/** Replace `length` characters at `offset` with `insert`. */
function splice(text: string, offset: number, length: number, insert: string): string {
	return text.slice(0, offset) + insert + text.slice(offset + length);
}

/** The AFTER text turned back: each `after` token at its offset becomes its `before` token. */
export function undoTokenEdits(afterText: string, edits: readonly TokenEdit[]): string {
	return descending(edits).reduce((text, e) => splice(text, e.offset, e.after.length, e.before), afterText);
}

/** Each edit's offset in the BEFORE text: its AFTER offset minus the growth of the edits in front of it. */
export function offsetsInBefore(edits: readonly TokenEdit[]): TokenEdit[] {
	let shift = 0;
	return [...edits].sort((a, b) => a.offset - b.offset).map((e) => {
		const mapped = { ...e, offset: e.offset - shift };
		shift += e.after.length - e.before.length;
		return mapped;
	});
}

/** The BEFORE text with the edits applied again: each `before` token becomes its `after` token. */
export function redoTokenEdits(beforeText: string, edits: readonly TokenEdit[]): string {
	return descending(offsetsInBefore(edits)).reduce((text, e) => splice(text, e.offset, e.before.length, e.after), beforeText);
}

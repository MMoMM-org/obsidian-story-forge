/**
 * tagRenamer — one note's rename: body, then frontmatter, then the journal entries
 * (spec 011 T7.4, ADR-61, PRD F3-AC2, SDD Error Handling and Complex Logic "Undo/redo of a
 * `tokens` entry").
 *
 * The vault is the in-memory one, and each note's text holds its frontmatter as YAML (the `yaml`
 * package behind the mock's `parseYaml`/`stringifyYaml`). `processFrontMatter` parses that text, runs
 * the callback and writes the note back, as Obsidian does: a renamed tag re-serialises the header and
 * moves every body offset, so fmDelta is real, and malformed YAML throws a `YAMLParseError`.
 * `getFileCache` reports the frontmatter parsed from the same text; a test that needs a stale cache
 * stubs it. Undo and redo go through the real journal and the real `restore`.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-61, Error Handling, Complex Logic
 */
import { afterEach, describe, expect, it, vi } from "vitest";

// editNoteTags stays real unless a test queues a return; the CON-6 test feeds it an unsafe edit.
vi.mock("tags/bodyTagEditor", async (importOriginal) => {
	const actual = await importOriginal<typeof import("tags/bodyTagEditor")>();
	return { ...actual, editNoteTags: vi.fn(actual.editNoteTags) };
});
import { createMockCachedMetadata, type TFile } from "../__mocks__/obsidian";
import { editBody, editNoteTags } from "tags/bodyTagEditor";
import type { InlineTagOccurrence } from "tags/findTagOccurrences";
import { isTagTokenEdit, renameNoteTags, type NoteRenameResult } from "tags/tagRenamer";
import type { Entry, FieldEntry, TokenEdit, TokensEntry } from "undo/journalTypes";
import { sha256Hex, undoTokenEdits } from "undo/tokenEdits";
import { note, rig, split, stopRigs, type Fm } from "./fixtures/renameRig";
import { CORPUS_FROM, CORPUS_TO, TAG_CORPUS, buildNote, type CorpusNote } from "./fixtures/tagCorpus";

const LONGER = "story/people/main-cast";
const P = "20 Characters/Mara.md";

afterEach(() => {
	stopRigs();
	vi.restoreAllMocks();
});

/** A corpus note under a YAML header: its own header (if any) merged with `fm`, occurrences shifted. */
function withHeader(c: CorpusNote, fm: Fm): { text: string; occurrences: InlineTagOccurrence[] } {
	const own = split(c.text);
	const text = note({ ...own.fm, ...fm }, own.body);
	const shift = text.length - c.text.length;
	return { text, occurrences: c.occurrences.map((o) => ({ ...o, offset: o.offset + shift, end: o.end + shift })) };
}

/**
 * `withHeader` with the `tags` key written as an anchor (`tags: &t`): a form the scanner does not edit
 * as text, so the frontmatter goes through processFrontMatter (the fallback), which drops the anchor.
 */
function withFallbackHeader(c: CorpusNote, fm: Fm): { text: string; occurrences: InlineTagOccurrence[] } {
	const n = withHeader(c, fm);
	const at = n.text.search(/^tags:/m) + "tags:".length;
	const text = `${n.text.slice(0, at)} &t${n.text.slice(at)}`;
	return { text, occurrences: n.occurrences.map((o) => ({ ...o, offset: o.offset + 3, end: o.end + 3 })) };
}

const BODY = buildNote("body", "Mara «#canon/character» meets «#canon/character/villain».\nSee #x and «#canon/character».\n", "");

function renamed(r: NoteRenameResult): readonly (TokensEntry | FieldEntry)[] {
	if (r.status !== "renamed") throw new Error(`expected renamed, got ${JSON.stringify(r)}`);
	return r.entries;
}

function tokensOf(r: NoteRenameResult): TokensEntry {
	const t = renamed(r).find((e): e is TokensEntry => e.kind === "tokens");
	if (!t) throw new Error("no tokens entry");
	return t;
}

/** The text the body pass alone produces, computed independently of tagRenamer. */
function afterBodyPass(text: string, occ: readonly InlineTagOccurrence[], to: string): { text: string; edits: readonly TokenEdit[] } {
	const r = editBody(text, occ, CORPUS_FROM, to);
	if ("mismatch" in r) throw new Error("fixture mismatch");
	return r;
}

// --- order and offsets ---------------------------------------------------------

describe("renameNoteTags — fallback: a frontmatter form not edited as text goes through processFrontMatter after the text pass", () => {
	it("runs the body pass in vault.process first, then processFrontMatter, then reads the final text", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		const process = vi.mocked(h.app.vault.process).mock.invocationCallOrder;
		const fm = vi.mocked(h.app.fileManager.processFrontMatter).mock.invocationCallOrder;
		const read = vi.mocked(h.app.vault.read).mock.invocationCallOrder;
		expect(process).toHaveLength(1);
		expect(fm).toHaveLength(1);
		expect(read).toHaveLength(1);
		expect(process[0]!).toBeLessThan(fm[0]!);
		expect(fm[0]!).toBeLessThan(read[0]!);
	});

	it.each([
		["a shrinking header", CORPUS_TO],
		["a growing header", LONGER],
	])("offsets and afterHash refer to the final text, after %s", async (_name, to) => {
		const h = rig();
		const n = withFallbackHeader(BODY, { aliases: ["keep"], tags: [CORPUS_FROM, "other"] });
		const f = h.file(P, n.text);
		const pass = afterBodyPass(n.text, n.occurrences, to);
		const tokens = tokensOf(await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, to));
		const final = h.text(P)!;
		const delta = final.length - pass.text.length;
		expect(delta).not.toBe(0);
		expect(tokens.edits).toEqual(pass.edits.map((e) => ({ ...e, offset: e.offset + delta })));
		for (const e of tokens.edits) expect(final.slice(e.offset, e.offset + e.after.length)).toBe(e.after);
		expect(tokens.afterHash).toBe(await sha256Hex(final));
		expect(split(final).fm).toEqual({ aliases: ["keep"], tags: [to, "other"] });
	});

	it("beforeHash is the intermediate text: the new header over the body as it was before the rename", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		const tokens = tokensOf(await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, LONGER));
		const intermediate = note({ tags: [LONGER] }, split(n.text).body);
		expect(intermediate).not.toBe(n.text);
		expect(tokens.beforeHash).toBe(await sha256Hex(intermediate));
	});

	it("a body changed after the frontmatter write (the edits' tail differs) skips the note as half-renamed", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementation(async (file: TFile, fn: (fm: Fm) => void) => {
			await h.processFrontMatter(file, fn);
			h.vault.files.set(P, h.text(P)! + "typed\n");
		});
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "half-renamed" });
	});

	it("a body typed into in front of the first token between the writes still gives consistent entries", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementation(async (file: TFile, fn: (fm: Fm) => void) => {
			await h.processFrontMatter(file, fn);
			const { fm, body } = split(h.text(P)!);
			h.vault.files.set(P, note(fm, "Typed. " + body));
		});
		const tokens = tokensOf(await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO));
		const final = h.text(P)!;
		for (const e of tokens.edits) expect(final.slice(e.offset, e.offset + e.after.length)).toBe(e.after);
		expect(tokens.beforeHash).toBe(await sha256Hex(undoTokenEdits(final, tokens.edits)));
	});
});

// --- failures --------------------------------------------------------------------

describe("renameNoteTags — a note that cannot be renamed is skipped and named", () => {
	it("a stale offset skips the note 'changed while renaming'; nothing is written, frontmatter included", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		const stale = n.occurrences.map((o) => ({ ...o, offset: o.offset + 1, end: o.end + 1 }));
		const r = await renameNoteTags(h.app, f, stale, CORPUS_FROM, CORPUS_TO);
		expect(r).toEqual({ status: "skipped", path: P, reason: "changed", message: "changed while renaming" });
		expect(h.text(P)).toBe(n.text);
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("malformed YAML reverts the body edits, byte for byte, and skips the note naming the error", async () => {
		const h = rig();
		const original = `---\ntags: [canon/character\n---\n${BODY.text}`;
		const shift = original.length - BODY.text.length;
		const occ = BODY.occurrences.map((o) => ({ ...o, offset: o.offset + shift, end: o.end + shift }));
		const f = h.file(P, original);
		vi.mocked(h.app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ frontmatter: { tags: [CORPUS_FROM] } }));
		const r = await renameNoteTags(h.app, f, occ, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "frontmatter" });
		expect((r as { message: string }).message).toMatch(/YAML|flow/i);
		expect(vi.mocked(h.app.vault.process)).toHaveBeenCalledTimes(2);
		expect(h.text(P)).toBe(original);
	});

	it("a revert that cannot apply (text changed meanwhile) is reported as possibly half-renamed", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementation(async () => {
			h.vault.files.set(P, h.text(P)! + "typed\n");
			throw new Error("locked");
		});
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "half-renamed" });
		expect(h.text(P)).toBe(afterBodyPass(n.text, n.occurrences, CORPUS_TO).text + "typed\n");
	});

	it("a revert whose write fails after a frontmatter failure is reported as possibly half-renamed", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("locked"));
		const process = vi.mocked(h.app.vault.process);
		const real = process.getMockImplementation()!;
		process.mockImplementationOnce(real).mockRejectedValueOnce(new Error("EBUSY: file is locked"));
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "half-renamed" });
		expect((r as { message: string }).message).toContain("locked");
		expect(process).toHaveBeenCalledTimes(2);
		expect(h.text(P)).toBe(afterBodyPass(n.text, n.occurrences, CORPUS_TO).text);
	});

	it("a final read-back that fails skips the note as possibly half-renamed", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.vault.read).mockRejectedValueOnce(new Error("EIO"));
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "half-renamed" });
		expect((r as { message: string }).message).toMatch(/could not be read back \(EIO\)/);
		expect(h.app.vault.read).toHaveBeenCalledTimes(1);
	});

	it("an edit that is not a single tag token (CON-6) skips the note; nothing is written, frontmatter included", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		const o = n.occurrences[0]!;
		const after = "#a plus text";
		const text = n.text.slice(0, o.offset) + after + n.text.slice(o.end);
		vi.mocked(editNoteTags).mockClear().mockReturnValueOnce({ text, edits: [{ offset: o.offset, before: n.text.slice(o.offset, o.end), after }], frontmatter: "untouched" });
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toEqual({ status: "skipped", path: P, reason: "unsafe-edit", message: "an edit was not a tag token; nothing written" });
		expect(editNoteTags).toHaveBeenCalledTimes(1);
		expect(h.text(P)).toBe(n.text);
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("a body write that fails skips the note and names the error; frontmatter is not attempted", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const f = h.file(P, n.text);
		vi.mocked(h.app.vault.process).mockRejectedValueOnce(new Error("EBUSY: file is locked"));
		const r = await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "write" });
		expect((r as { message: string }).message).toContain("EBUSY");
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(h.text(P)).toBe(n.text);
	});

	it("a frontmatter-only note whose frontmatter write fails is skipped; the body is untouched", async () => {
		const h = rig();
		const original = `---\ntags: &t\n  - ${CORPUS_FROM}\n---\nNo inline tag.\n`;
		const f = h.file(P, original);
		vi.mocked(h.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("locked"));
		const r = await renameNoteTags(h.app, f, [], CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "frontmatter" });
		expect(h.app.vault.process).not.toHaveBeenCalled();
		expect(h.text(P)).toBe(original);
	});
});

// --- entries -------------------------------------------------------------------

describe("renameNoteTags — returns only what changed", () => {
	it("inline and frontmatter: one tokens entry for both, written as text; no processFrontMatter", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const r = await renameNoteTags(h.app, h.file(P, n.text), n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "renamed", frontmatterRenamed: true });
		const entries = renamed(r);
		expect(entries.map((e) => e.kind)).toEqual(["tokens"]);
		expect(tokensOf(r).edits[0]).toMatchObject({ before: CORPUS_FROM, after: CORPUS_TO });
		expect(tokensOf(r).afterHash).toBe(await sha256Hex(h.text(P)!));
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(split(h.text(P)!).fm).toEqual({ tags: [CORPUS_TO] });
	});

	it("a fallback form with inline tags: a tokens and a field entry, both with the note's hash", async () => {
		const h = rig();
		const n = withFallbackHeader(BODY, { tags: [CORPUS_FROM] });
		const r = await renameNoteTags(h.app, h.file(P, n.text), n.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "renamed", frontmatterRenamed: true });
		const entries = renamed(r);
		expect(entries.map((e) => e.kind)).toEqual(["tokens", "field"]);
		expect(entries[1]).toEqual({
			kind: "field", path: P, afterHash: tokensOf(r).afterHash,
			changes: [{ key: "tags", before: { present: true, value: [CORPUS_FROM] }, after: { present: true, value: [CORPUS_TO] } }],
		});
	});

	it("inline only: a tokens entry and no frontmatter write", async () => {
		const h = rig();
		const r = await renameNoteTags(h.app, h.file(P, BODY.text), BODY.occurrences, CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ frontmatterRenamed: false });
		expect(renamed(r).map((e) => e.kind)).toEqual(["tokens"]);
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(h.text(P)).toBe("Mara #cast meets #cast/villain.\nSee #x and #cast.\n");
	});

	it("frontmatter only: a tokens entry, the YAML kept as written (comments, flow list)", async () => {
		const h = rig();
		const text = `---\ntype: character\naliases: [Jonas]\nheight: 184              # cm\ntags: [${CORPUS_FROM}]\n---\nx\n`;
		const r = await renameNoteTags(h.app, h.file(P, text), [], CORPUS_FROM, CORPUS_TO);
		expect(renamed(r).map((e) => e.kind)).toEqual(["tokens"]);
		expect(h.text(P)).toBe(text.replace(`tags: [${CORPUS_FROM}]`, `tags: [${CORPUS_TO}]`));
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("frontmatter only in a fallback form: a field entry with the hash of the whole note, and no text pass", async () => {
		const h = rig();
		const f = h.file(P, `---\ntags: &t\n  - ${CORPUS_FROM}\n---\nx\n`);
		const entries = renamed(await renameNoteTags(h.app, f, [], CORPUS_FROM, CORPUS_TO));
		expect(entries.map((e) => e.kind)).toEqual(["field"]);
		expect(entries[0]).toMatchObject({ kind: "field", afterHash: await sha256Hex(h.text(P)!) });
		expect(h.app.vault.process).not.toHaveBeenCalled();
	});

	it("frontmatter only: a final read-back that fails skips the note as possibly half-renamed", async () => {
		const h = rig();
		const f = h.file(P, note({ tags: [CORPUS_FROM] }, "x\n"));
		vi.mocked(h.app.vault.read).mockRejectedValueOnce(new Error("EIO"));
		const r = await renameNoteTags(h.app, f, [], CORPUS_FROM, CORPUS_TO);
		expect(r).toMatchObject({ status: "skipped", path: P, reason: "half-renamed" });
		expect((r as { message: string }).message).toMatch(/could not be read back \(EIO\)/);
	});

	it("nothing to rename: unchanged, nothing written", async () => {
		const h = rig();
		const r = await renameNoteTags(h.app, h.file(P, note({ tags: ["other"] }, "x\n")), [], CORPUS_FROM, CORPUS_TO);
		expect(r).toEqual({ status: "unchanged" });
		expect(h.app.vault.process).not.toHaveBeenCalled();
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("from === to is a no-op: nothing is read or written", async () => {
		const h = rig();
		const n = withHeader(BODY, { tags: [CORPUS_FROM] });
		const r = await renameNoteTags(h.app, h.file(P, n.text), n.occurrences, CORPUS_FROM, `#${CORPUS_FROM}`);
		expect(r).toEqual({ status: "unchanged" });
		expect(h.app.vault.process).not.toHaveBeenCalled();
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(h.text(P)).toBe(n.text);
	});

	it("a case-only change is a change; tokens already in the new casing are not recorded", async () => {
		const h = rig();
		const c = buildNote("case", "«#Canon/Character» and «#canon/character»\n", "", "Canon/Character");
		const n = withHeader(c, { tags: ["Canon/Character"] });
		const r = await renameNoteTags(h.app, h.file(P, n.text), n.occurrences, "Canon/Character", "canon/character");
		const tokens = tokensOf(r);
		expect(tokens.edits.map((e) => [e.before, e.after])).toEqual([["Canon/Character", "canon/character"], ["#Canon/Character", "#canon/character"]]);
		expect(split(h.text(P)!)).toEqual({ fm: { tags: ["canon/character"] }, body: "#canon/character and #canon/character\n" });
	});

	it("throws on an empty tag", async () => {
		const h = rig();
		await expect(renameNoteTags(h.app, h.file(P, "x"), [], "#", CORPUS_TO)).rejects.toThrow(/empty/);
	});
});

// --- CON-6 -----------------------------------------------------------------------

describe("isTagTokenEdit — a recorded edit holds tag tokens only (CON-6)", () => {
	it.each([
		[{ offset: 0, before: "#canon/character", after: "#cast" }, true],
		[{ offset: 0, before: "#canon/character", after: "#cast/Bösewicht" }, true],
		[{ offset: 0, before: "canon/character", after: "#cast" }, false],
		[{ offset: 0, before: "canon/character", after: "cast" }, true],
		[{ offset: 0, before: "canon/character", after: "cast more" }, false],
		[{ offset: 0, before: "#canon/character", after: "#cast more text" }, false],
		[{ offset: 0, before: "#canon/character\n", after: "#cast" }, false],
		[{ offset: 0, before: "#", after: "#cast" }, false],
		[{ offset: 0, before: "#a", after: "" }, false],
	])("%j → %s", (edit: TokenEdit, ok: boolean) => {
		expect(isTagTokenEdit(edit)).toBe(ok);
	});
});

// --- end to end ------------------------------------------------------------------

describe("renameNoteTags — corpus round trip through the real journal", () => {
	const headers: readonly [string, Fm][] = [
		["no header", {}],
		["a header with the tag", { aliases: ["keep"], tags: [CORPUS_FROM, "canon/character/hero", "other"] }],
	];
	const cases = TAG_CORPUS.flatMap((c) => headers.flatMap(([hn, fm]) => [CORPUS_TO, LONGER].map((to) => [`${c.name}, ${hn}, → ${to}`, c, fm, to] as const)));

	it.each(cases)("%s: rename, undo and redo are byte-identical", async (_name, c, fm, to) => {
		const h = rig();
		const n = withHeader(c, fm);
		const f = h.file(P, n.text);
		const entries: readonly Entry[] = renamed(await renameNoteTags(h.app, f, n.occurrences, CORPUS_FROM, to));
		const final = h.text(P)!;
		if (to === CORPUS_TO) expect(split(final).body).toBe(split(c.expected).body);
		for (const e of entries) if (e.kind === "tokens") for (const t of e.edits) expect(isTagTokenEdit(t)).toBe(true);
		h.journal.beginStep({ policy: "skip-changed" });
		for (const e of entries) h.journal.recordEntry(e);
		h.journal.commitStep();
		expect(await h.journal.undo()).toMatchObject({ kind: "applied", direction: "undo" });
		expect(h.text(P)).toBe(n.text);
		expect(await h.journal.redo()).toMatchObject({ kind: "applied", direction: "redo" });
		expect(h.text(P)).toBe(final);
	});
});

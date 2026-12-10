/**
 * UndoJournal — applying journal v2 entries (spec 011 T6.2, ADR-63/64, SDD Error Handling "Undo of a
 * rename" and Complex Logic "Undo/redo of a `tokens` entry").
 *
 * The vault is the in-memory one, and the note text holds its frontmatter, so a `field` write moves
 * the body offsets the way it does in Obsidian: `processFrontMatter` is backed by that text (a JSON
 * frontmatter line stands in for YAML; it round-trips byte for byte). Undo and redo go through the
 * real `restore` of `installWriteRecorder`. `metadataCache.getFileCache` parses the same text, as
 * Obsidian's index does once it caught up; a test that needs a lagging cache stubs it.
 *
 * `beforeHash` is the hash of the INTERMEDIATE text: the new frontmatter with the body as it was
 * before the rename. Undo reaches it after the `tokens` entry; redo starts from it after `field`.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-63, ADR-64, AC F6
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, createMockCachedMetadata, wireMemoryVault, type MemoryVault, type TFile } from "../__mocks__/obsidian";
import { computeChecksum } from "consent/checksum";
import { installWriteRecorder } from "inspector/frontmatterWriter";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import type {
	Entry, FieldEntry, ManagedEntry, ManagedRecordTarget, SettingEntry, StepPolicy, TokenEdit, TokensEntry, UndoOutcome, UndoTargets,
} from "undo/journalTypes";
import { sha256Hex } from "undo/tokenEdits";
import { createUndoJournal, type OwnedUndoJournal } from "undo/undoJournal";
import { fakeStore, present, type FakeStore } from "./journalHarness";

const OLD = "canon/character";
const NEW = "cast";
const CAST: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: NEW };

const live: (() => void)[] = [];
afterEach(() => {
	for (const stop of live.splice(0)) stop();
	vi.restoreAllMocks();
});

// --- the note text -------------------------------------------------------

type Fm = Record<string, unknown>;

function note(fm: Fm, body: string): string {
	return `---\n${JSON.stringify(fm)}\n---\n${body}`;
}

function split(text: string): { fm: Fm; body: string } {
	const m = /^---\n(.*)\n---\n/s.exec(text);
	if (m === null) throw new Error("no frontmatter");
	return { fm: JSON.parse(m[1]!) as Fm, body: text.slice(m[0].length) };
}

/** `processFrontMatter` as Obsidian does it: parse the note's frontmatter, run `fn`, write the note back. */
function frontmatterInText(app: App, vault: MemoryVault): void {
	vi.mocked(app.fileManager.processFrontMatter).mockImplementation(async (file: TFile, fn: (fm: Fm) => void) => {
		const text = vault.files.get(file.path);
		if (text === undefined) throw new Error(`File not found: ${file.path}`);
		const { fm, body } = split(text);
		fn(fm);
		vault.files.set(file.path, note(fm, body));
	});
}

/** `getFileCache` as Obsidian's index answers it: the note's parsed frontmatter, none without a header, null for no file. */
function cacheFromText(app: App, vault: MemoryVault): void {
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((file: TFile) => {
		const text = vault.files.get(file.path);
		if (text === undefined) return null;
		return /^---\n/.test(text) ? createMockCachedMetadata({ frontmatter: split(text).fm }) : createMockCachedMetadata();
	});
}

// --- a rename, as T7.4 will record it ------------------------------------

interface Renamed {
	readonly original: string;
	readonly final: string;
	readonly tokens: TokensEntry;
	readonly field: FieldEntry;
}

/** The final text of renaming `#OLD` to `#NEW` (body and `tags`), and its two entries. */
async function rename(path: string, body: string): Promise<Renamed> {
	const original = note({ aliases: ["keep"], tags: [OLD] }, body);
	const fmAfter = { aliases: ["keep"], tags: [NEW] };
	const bodyAfter = body.split(`#${OLD}`).join(`#${NEW}`);
	const final = note(fmAfter, bodyAfter);
	const header = note(fmAfter, "").length;
	const edits: TokenEdit[] = [];
	for (let at = bodyAfter.indexOf(`#${NEW}`); at !== -1; at = bodyAfter.indexOf(`#${NEW}`, at + 1)) {
		edits.push({ offset: header + at, before: `#${OLD}`, after: `#${NEW}` });
	}
	const intermediate = note(fmAfter, body);
	return {
		original, final,
		tokens: { kind: "tokens", path, beforeHash: await sha256Hex(intermediate), afterHash: await sha256Hex(final), edits },
		field: { kind: "field", path, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] },
	};
}

/** Edits that grow and shrink the text, so a front-to-back or unmapped apply lands wrong. */
const BODY = "Mara #canon/character meets #canon/character/villain.\nSee #x and #canon/character.\n";

// --- the rig ---------------------------------------------------------------

interface Records {
	readonly map: Map<string, unknown>;
	readonly target: ManagedRecordTarget;
}

function records(): Records {
	const map = new Map<string, unknown>();
	return {
		map,
		target: {
			get: vi.fn(async (id: string) => map.get(id)),
			set: vi.fn(async (id: string, r: unknown) => void map.set(id, r)),
			delete: vi.fn(async (id: string) => void map.delete(id)),
			checksumOf: (r: unknown) => {
				const c = (r as { instanceChecksum?: unknown } | undefined)?.instanceChecksum;
				return typeof c === "string" ? c : null;
			},
		},
	};
}

interface Rig {
	readonly app: App;
	readonly vault: MemoryVault;
	readonly journal: OwnedUndoJournal;
	readonly store: FakeStore;
	readonly tags: { value: EntityTags; readonly set: ReturnType<typeof vi.fn> };
	readonly artifacts: Records;
	/** Push one explicit step holding `entries`. */
	step(entries: readonly Entry[], policy?: StepPolicy): string;
	text(path: string): string | undefined;
}

function rig(opts: { targets?: false } = {}): Rig {
	const app = new App();
	const vault = wireMemoryVault(app);
	frontmatterInText(app, vault);
	cacheFromText(app, vault);
	const tags = { value: { ...CAST }, set: vi.fn(async (t: EntityTags) => void (tags.value = { ...t })) };
	const artifacts = records();
	const targets: UndoTargets = {
		entityTags: { current: () => ({ ...tags.value }), set: tags.set },
		folderScope: { current: () => ({ included: [], excluded: [] }), set: () => Promise.reject(new Error("unused")) },
		managed: { artifacts: artifacts.target, views: records().target },
	};
	const store = fakeStore();
	let restore: ReturnType<typeof installWriteRecorder>["restore"] | null = null;
	const journal = createUndoJournal({
		app, store, persist: () => true, notify: () => undefined, now: () => 1_000, restore: () => restore!,
		...(opts.targets === false ? {} : { targets }),
	});
	const handle = installWriteRecorder(app, journal);
	restore = handle.restore;
	live.push(() => { handle.uninstall(); journal.dispose(); });
	return {
		app, vault, journal, store, tags, artifacts,
		step: (entries, policy = "skip-changed") => {
			const id = journal.beginStep({ policy });
			for (const e of entries) journal.recordEntry(e);
			journal.commitStep();
			return id;
		},
		text: (path) => vault.files.get(path),
	};
}

const A = "20 Characters/Mara.md";
const B = "20 Characters/Ivo.md";
const C = "30 Scenes/Scene 1.md";
const D = "30 Scenes/Scene 2.md";

function skippedOf(o: UndoOutcome): unknown {
	return "skipped" in o ? o.skipped : undefined;
}

// --- tokens ----------------------------------------------------------------

describe("UndoJournal — tokens entries", () => {
	it.each([
		["field recorded first", (r: Renamed) => [r.field, r.tokens]],
		["tokens recorded first", (r: Renamed) => [r.tokens, r.field]],
	])("undo reverses the tokens, then the field, and leaves the note byte-identical; redo does field, then tokens (%s)", async (_name, order) => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step(order(r));
		const undone = await h.journal.undo();
		expect(undone).toMatchObject({ kind: "applied", direction: "undo" });
		expect(skippedOf(undone)).toBeUndefined();
		expect(await sha256Hex(h.text(A)!)).toBe(await sha256Hex(r.original));
		const redone = await h.journal.redo();
		expect(redone).toMatchObject({ kind: "applied", direction: "redo" });
		expect(h.text(A)).toBe(r.final);
	});

	it("a note changed since the rename keeps its body: the tokens entry is skipped and named", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		const edited = r.final.replace("Mara", "Mara Stoneway");
		h.vault.files.set(A, edited);
		h.step([r.tokens]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", direction: "undo", skipped: [{ kind: "tokens", name: A, reason: "changed" }] });
		expect(h.text(A)).toBe(edited);
		expect(h.store.saves.at(-1)).toEqual({ undo: [], redo: [] });
	});

	it("edits that do not reach beforeHash abort the entry and leave the file as it was", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([{ ...r.tokens, beforeHash: "0".repeat(64) }]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "tokens", name: A, reason: "mismatch" }]);
		expect(h.text(A)).toBe(r.final);
		expect(h.app.vault.process).not.toHaveBeenCalled();
	});

	it("redo skips a note changed after the undo", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([r.tokens]);
		await h.journal.undo();
		const intermediate = h.text(A)!;
		h.vault.files.set(A, `${intermediate}More.\n`);
		const o = await h.journal.redo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "tokens", name: A, reason: "changed" }] });
		expect(h.text(A)).toBe(`${intermediate}More.\n`);
	});

	it("a text that changes between the read and the write is left alone and skipped", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([r.tokens]);
		const realRead = h.app.vault.read.getMockImplementation()!;
		vi.mocked(h.app.vault.read).mockImplementationOnce(async (f: TFile) => {
			const text = await realRead(f);
			h.vault.files.set(A, `${r.final}typed meanwhile`);
			return text;
		});
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "tokens", name: A, reason: "changed" }]);
		expect(h.text(A)).toBe(`${r.final}typed meanwhile`);
	});

	it("a gone note with two entries in an overwrite step is named once as vanished (T6.3)", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.step([r.tokens, r.field], "overwrite");
		expect(await h.journal.undo()).toEqual(expect.objectContaining({ kind: "vanished", paths: [A] }));
	});

	it("a gone note is vanished, not skipped", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.step([r.tokens]);
		expect(await h.journal.undo()).toMatchObject({ kind: "vanished", paths: [A] });
	});
});

// --- the reliability fixture (SDD Quality Requirements) ----------------------

describe("UndoJournal — rename then undo", () => {
	it("every note untouched since is byte-identical to before the rename; the edited one is named; others are not touched", async () => {
		const h = rig();
		const renamed = await Promise.all([rename(A, BODY), rename(B, "Ivo: #canon/character.\n"), rename(C, "#canon/character/villain here\n")]);
		for (const r of renamed) h.vault.files.set(r.tokens.path, r.final);
		const bystander = note({ tags: ["canon/location"] }, "Not in the step #canon/location\n");
		h.vault.files.set(D, bystander);
		const editedB = `${renamed[1]!.final}A line typed after the rename.\n`;
		h.vault.files.set(B, editedB);
		h.step([{ kind: "setting", key: "entityTags", before: { ...DEFAULT_ENTITY_TAGS }, after: { ...CAST } }, ...renamed.flatMap((r) => [r.tokens, r.field])]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "tokens", name: B, reason: "changed" }]);
		expect(await sha256Hex(h.text(A)!)).toBe(await sha256Hex(renamed[0]!.original));
		expect(await sha256Hex(h.text(C)!)).toBe(await sha256Hex(renamed[2]!.original));
		expect(await sha256Hex(h.text(D)!)).toBe(await sha256Hex(bystander));
		expect(h.text(B)).toBe(editedB);
		expect(h.tags.value).toEqual(DEFAULT_ENTITY_TAGS);
	});
});

// --- one note is all-or-nothing (ADR-61) ---------------------------------------

/** Three renamed notes in one step, with their final text in the vault. */
async function renamedThree(h: Rig): Promise<Renamed[]> {
	const renamed = await Promise.all([rename(A, BODY), rename(B, "Ivo: #canon/character.\n"), rename(C, "#canon/character/villain here\n")]);
	for (const r of renamed) h.vault.files.set(r.tokens.path, r.final);
	h.step(renamed.flatMap((r) => [r.field, r.tokens]));
	return renamed;
}

describe("UndoJournal — a note is undone and redone all-or-nothing in a skip-changed step", () => {
	it("undo leaves a note whose body was edited after the rename byte-identical, names it once, and restores the others", async () => {
		const h = rig();
		const [a, b, c] = await renamedThree(h);
		const editedA = a!.final.replace("Mara", "Mara Stoneway");
		h.vault.files.set(A, editedA);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "tokens", name: A, reason: "changed" }]);
		expect(h.text(A)).toBe(editedA);
		expect(h.text(B)).toBe(b!.original);
		expect(h.text(C)).toBe(c!.original);
		expect(h.store.saves.at(-1)!.redo[0]!.entries.map((e) => "path" in e && e.path)).not.toContain(A);
	});

	it("redo leaves a note whose body was edited after the undo byte-identical, names it once, and redoes the others", async () => {
		const h = rig();
		const [, b, c] = await renamedThree(h);
		await h.journal.undo();
		const editedA = `${h.text(A)!}A line typed after the undo.\n`;
		h.vault.files.set(A, editedA);
		const o = await h.journal.redo();
		expect(skippedOf(o)).toEqual([{ kind: "tokens", name: A, reason: "changed" }]);
		expect(h.text(A)).toBe(editedA);
		expect(h.text(B)).toBe(b!.final);
		expect(h.text(C)).toBe(c!.final);
	});

	it("a field write that fails after the tokens write puts the note back; the note fails once and stays on the stack", async () => {
		const h = rig();
		const [a, b, c] = await renamedThree(h);
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		vi.mocked(h.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("disk full")); // A's field: A comes first
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "applied", failedPaths: [A] });
		expect(h.text(A)).toBe(a!.final);
		expect(h.text(B)).toBe(b!.original);
		expect(h.text(C)).toBe(c!.original);
		expect(h.store.saves.at(-1)!.undo).toEqual([expect.objectContaining({ entries: [a!.tokens, a!.field] })]);
	});

	it("a gone note is vanished once, not once per entry", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.step([r.tokens, r.field]);
		expect(await h.journal.undo()).toMatchObject({ kind: "vanished", paths: [A] });
	});

	it("a field the write finds changed after the tokens write puts the note back, and the note is skipped and named once", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([r.tokens, r.field]);
		// The write sees other values than the cache did (it lagged), and leaves the text alone.
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementationOnce(async (_f: TFile, fn: (fm: Fm) => void) => fn({ tags: ["mine"] }));
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.text(A)).toBe(r.final);
		expect(h.store.saves.at(-1)).toEqual({ undo: [], redo: [] });
	});

	it("a note that cannot be put back (typed into meanwhile) fails and stays on the stack, with a warning", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		const id = h.step([r.tokens, r.field]);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementationOnce(async (_f: TFile, fn: (fm: Fm) => void) => {
			h.vault.files.set(A, `${h.text(A)!}typed`);
			fn({ tags: ["mine"] });
		});
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "failed" });
		expect(h.text(A)).toBe(`${note({ aliases: ["keep"], tags: [NEW] }, BODY)}typed`);
		expect(h.store.saves.at(-1)!.undo).toEqual([expect.objectContaining({ id, entries: [r.tokens, r.field] })]);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining("half-applied"));
	});

	it("a field the cache shows changed is checked before the tokens write: nothing is written to the note", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([r.tokens, r.field]);
		vi.mocked(h.app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ frontmatter: { tags: ["mine"] } }));
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.app.vault.process).not.toHaveBeenCalled();
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(h.text(A)).toBe(r.final);
	});

	it("redo skips a note whose tags were changed after the undo before writing either entry", async () => {
		const h = rig();
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		h.step([r.tokens, r.field]);
		await h.journal.undo();
		const mine = note({ aliases: ["keep"], tags: ["mine"] }, BODY);
		h.vault.files.set(A, mine);
		vi.mocked(h.app.fileManager.processFrontMatter).mockClear();
		vi.mocked(h.app.vault.process).mockClear();
		const o = await h.journal.redo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(h.app.vault.process).not.toHaveBeenCalled();
		expect(h.text(A)).toBe(mine);
	});
});

// --- field -------------------------------------------------------------------

describe("UndoJournal — field entries in a skip-changed step", () => {
	it("a field whose value is no longer `after` is skipped, named and not written; the rest apply", async () => {
		const h = rig();
		h.vault.files.set(A, note({ tags: ["mine"] }, "a\n"));
		h.vault.files.set(B, note({ tags: [NEW] }, "b\n"));
		const field = (path: string): FieldEntry => ({ kind: "field", path, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] });
		h.step([field(A), field(B)]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "applied", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.text(A)).toBe(note({ tags: ["mine"] }, "a\n"));
		expect(h.text(B)).toBe(note({ tags: [OLD] }, "b\n"));
		expect(h.store.saves.at(-1)!.redo[0]!.entries).toEqual([field(B)]);
	});

	it("a field the metadata cache shows changed is skipped without calling processFrontMatter", async () => {
		const h = rig();
		h.vault.files.set(A, note({ tags: ["mine"] }, "a\n"));
		h.step([{ kind: "field", path: A, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] }]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("a cache that lags (it still shows `after`) lets the write's own check skip and name the field", async () => {
		const h = rig();
		h.vault.files.set(A, note({ tags: ["mine"] }, "a\n"));
		vi.mocked(h.app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ frontmatter: { tags: [NEW] } }));
		h.step([{ kind: "field", path: A, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] }]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1);
		expect(h.text(A)).toBe(note({ tags: ["mine"] }, "a\n"));
	});

	it("a note not indexed yet (no cache) is decided by the write's own check", async () => {
		const h = rig();
		h.vault.files.set(A, note({ tags: [NEW] }, "a\n"));
		vi.mocked(h.app.metadataCache.getFileCache).mockReturnValue(null);
		h.step([{ kind: "field", path: A, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] }]);
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.text(A)).toBe(note({ tags: [OLD] }, "a\n"));
	});

	it("in an overwrite step the same field is written anyway, with a conflict (spec 009)", async () => {
		const h = rig();
		h.vault.files.set(A, note({ tags: ["mine"] }, "a\n"));
		h.step([{ kind: "field", path: A, changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] }], "overwrite");
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "applied", conflicts: [{ path: A, key: "tags", found: present(["mine"]) }] });
		expect(skippedOf(o)).toBeUndefined();
		expect(h.text(A)).toBe(note({ tags: [OLD] }, "a\n"));
	});
});

// --- frontmatter-only notes carry the note's hash (PRD F6-AC2) ------------------

/** A frontmatter-only rename: the field entry carries the hash of the note after the rename. */
async function renamedFm(path: string, body: string): Promise<{ original: string; final: string; field: FieldEntry }> {
	const original = note({ aliases: ["keep"], tags: [OLD] }, body);
	const final = note({ aliases: ["keep"], tags: [NEW] }, body);
	return { original, final, field: { kind: "field", path, afterHash: await sha256Hex(final), changes: [{ key: "tags", before: present([OLD]), after: present([NEW]) }] } };
}

describe("UndoJournal — a frontmatter-only note changed since the step is left as it is and named", () => {
	it("undo skips a note whose body was edited after the rename, names it, and restores the others", async () => {
		const h = rig();
		const [a, b] = await Promise.all([renamedFm(A, "Mara.\n"), renamedFm(B, "Ivo.\n")]);
		h.vault.files.set(A, `${a.final}Edited after the rename.\n`);
		h.vault.files.set(B, b.final);
		h.step([a.field, b.field]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "field", name: A, reason: "changed" }]);
		expect(h.text(A)).toBe(`${a.final}Edited after the rename.\n`);
		expect(h.text(B)).toBe(b.original);
		expect(h.store.saves.at(-1)!.redo[0]!.entries.map((e) => "path" in e && e.path)).toEqual([B]);
	});

	it("a lone skipped note makes the whole undo a skip; nothing is written", async () => {
		const h = rig();
		const a = await renamedFm(A, "Mara.\n");
		h.vault.files.set(A, `${a.final}x\n`);
		h.step([a.field]);
		expect(await h.journal.undo()).toMatchObject({ kind: "skipped", skipped: [{ kind: "field", name: A, reason: "changed" }] });
		expect(h.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("redo skips a note whose body was edited after the undo, leaves it byte-identical, and redoes the others", async () => {
		const h = rig();
		const [a, b] = await Promise.all([renamedFm(A, "Mara.\n"), renamedFm(B, "Ivo.\n")]);
		h.vault.files.set(A, a.final);
		h.vault.files.set(B, b.final);
		h.step([a.field, b.field]);
		await h.journal.undo();
		const editedA = `${h.text(A)!}Edited after the undo.\n`;
		h.vault.files.set(A, editedA);
		const o = await h.journal.redo();
		expect(skippedOf(o)).toEqual([{ kind: "field", name: A, reason: "changed" }]);
		expect(h.text(A)).toBe(editedA);
		expect(h.text(B)).toBe(b.final);
	});

	it("an untouched note goes round the trip byte for byte: undo, redo, undo", async () => {
		const h = rig();
		const a = await renamedFm(A, "Mara.\n");
		h.vault.files.set(A, a.final);
		h.step([a.field]);
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.text(A)).toBe(a.original);
		expect(await h.journal.redo()).toMatchObject({ kind: "applied" });
		expect(h.text(A)).toBe(a.final);
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.text(A)).toBe(a.original);
	});
});

// --- managed -----------------------------------------------------------------

const FC = "00 Meta/fc-scene.md";

async function recordFor(text: string, extra: Fm = {}): Promise<Fm> {
	return { path: FC, instanceChecksum: await computeChecksum(text), ...extra };
}

async function retagged(h: Rig, opts: { created?: boolean } = {}): Promise<ManagedEntry> {
	const before = opts.created === true ? null : "uses #canon/character";
	const after = "uses #cast";
	const entry: ManagedEntry = {
		kind: "managed", path: FC, store: "artifacts", id: "fc-scene",
		text: { before, after },
		record: { before: before === null ? null : await recordFor(before, { v: 1 }), after: await recordFor(after, { v: 2 }) },
	};
	h.vault.folders.add("00 Meta");
	h.vault.files.set(FC, after);
	h.artifacts.map.set("fc-scene", entry.record.after);
	return entry;
}

describe("UndoJournal — managed entries", () => {
	it("undo restores the text and the record; redo puts the new ones back", async () => {
		const h = rig();
		const e = await retagged(h);
		h.step([e]);
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.text(FC)).toBe(e.text.before);
		expect(h.artifacts.map.get("fc-scene")).toEqual(e.record.before);
		expect(await h.journal.redo()).toMatchObject({ kind: "applied" });
		expect(h.text(FC)).toBe(e.text.after);
		expect(h.artifacts.map.get("fc-scene")).toEqual(e.record.after);
	});

	it("a file edited since (checksum is not the record's) is skipped; file and record stay", async () => {
		const h = rig();
		const e = await retagged(h);
		h.vault.files.set(FC, "uses #cast, edited by hand");
		h.step([e]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "managed", name: FC, reason: "changed" }] });
		expect(h.text(FC)).toBe("uses #cast, edited by hand");
		expect(h.artifacts.map.get("fc-scene")).toEqual(e.record.after);
		expect(h.artifacts.target.set).not.toHaveBeenCalled();
	});

	it("a skipped managed entry names its store, for the notice (T6.3, E6)", async () => {
		const h = rig();
		const e = await retagged(h);
		h.vault.files.set(FC, "edited");
		h.step([e]);
		expect(skippedOf(await h.journal.undo())).toEqual([{ kind: "managed", name: FC, reason: "changed", store: "artifacts" }]);
	});

	it("a file rewritten since by Story Forge itself (record and file agree, but not with the step) is skipped", async () => {
		const h = rig();
		const e = await retagged(h);
		h.vault.files.set(FC, "uses #crew");
		h.artifacts.map.set("fc-scene", await recordFor("uses #crew"));
		h.step([e]);
		expect(skippedOf(await h.journal.undo())).toEqual([{ kind: "managed", name: FC, reason: "changed", store: "artifacts" }]);
		expect(h.text(FC)).toBe("uses #crew");
	});

	it("an undone creation trashes the file and drops the record; redo creates both again", async () => {
		const h = rig();
		const e = await retagged(h, { created: true });
		h.step([e]);
		await h.journal.undo();
		expect(h.text(FC)).toBeUndefined();
		expect(h.artifacts.map.has("fc-scene")).toBe(false);
		await h.journal.redo();
		expect(h.text(FC)).toBe(e.text.after);
		expect(h.artifacts.map.get("fc-scene")).toEqual(e.record.after);
	});

	it("redo of an undone creation skips a file someone created at that path meanwhile", async () => {
		const h = rig();
		const e = await retagged(h, { created: true });
		h.step([e]);
		await h.journal.undo();
		h.vault.files.set(FC, "my own note");
		expect(skippedOf(await h.journal.redo())).toEqual([{ kind: "managed", name: FC, reason: "changed", store: "artifacts" }]);
		expect(h.text(FC)).toBe("my own note");
		expect(h.artifacts.map.has("fc-scene")).toBe(false);
	});

	it("a record that cannot be saved puts the file back, and the entry stays on the stack", async () => {
		const h = rig();
		const e = await retagged(h);
		vi.mocked(h.artifacts.target.set).mockRejectedValueOnce(new Error("disk full"));
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const id = h.step([e]);
		expect(await h.journal.undo()).toMatchObject({ kind: "failed" });
		expect(h.text(FC)).toBe(e.text.after);
		expect(h.store.saves.at(-1)!.undo).toEqual([expect.objectContaining({ id, entries: [e] })]);
	});
});

describe("UndoJournal — path upkeep spares an undone creation on the redo stack", () => {
	it("startup prune keeps it, and drops a creation on the undo stack whose file is gone", async () => {
		const h = rig();
		const e = await retagged(h, { created: true });
		h.step([e]);
		await h.journal.undo();
		await h.journal.pruneUnresolvable();
		expect(h.store.saves.at(-1)!.redo).toEqual([expect.objectContaining({ entries: [e] })]);
		await h.journal.redo();
		h.vault.files.delete(FC);
		await h.journal.pruneUnresolvable();
		expect(h.store.saves.at(-1)!.undo).toEqual([]);
	});

	it("the delete event of its own trash keeps it", async () => {
		const h = rig();
		const e = await retagged(h, { created: true });
		h.step([e]);
		const file = h.app.vault.getFileByPath(FC)!;
		await h.journal.undo();
		await h.journal.onDelete(file);
		expect(h.store.saves.at(-1)!.redo).toEqual([expect.objectContaining({ entries: [e] })]);
	});
});

// --- setting -----------------------------------------------------------------

const SETTING: SettingEntry = { kind: "setting", key: "entityTags", before: { ...DEFAULT_ENTITY_TAGS }, after: { ...CAST } };

describe("UndoJournal — the setting entry", () => {
	it("is restored through setEntityTags when the tags in force are `after`, and redone the same way", async () => {
		const h = rig();
		h.step([SETTING]);
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.tags.set).toHaveBeenLastCalledWith(DEFAULT_ENTITY_TAGS);
		expect(await h.journal.redo()).toMatchObject({ kind: "applied" });
		expect(h.tags.set).toHaveBeenLastCalledWith(CAST);
	});

	it("is skipped and named when the tags changed since; nothing is set", async () => {
		const h = rig();
		h.tags.value = { ...CAST, location: "place" };
		h.step([SETTING]);
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped", skipped: [{ kind: "setting", name: "entity tags setting", reason: "changed" }] });
		expect(h.tags.set).not.toHaveBeenCalled();
	});

	it("a skipped setting names the tag it keeps for the one kind the step changed (T6.3, E6)", async () => {
		const h = rig();
		h.tags.value = { ...DEFAULT_ENTITY_TAGS, character: "people" };
		h.step([SETTING]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "setting", name: "entity tags setting", reason: "changed", kept: { entityKind: "character", tag: "people" } }]);
	});

	it("a skipped setting that changed several kinds names no kept tag", async () => {
		const h = rig();
		const both: SettingEntry = { ...SETTING, after: { ...CAST, location: "place" } };
		h.step([both]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "setting", name: "entity tags setting", reason: "changed" }]);
	});

	it("without targets wired, setting and managed entries stay on the stack", async () => {
		const h = rig({ targets: false });
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const id = h.step([SETTING]);
		expect(await h.journal.undo()).toMatchObject({ kind: "failed" });
		expect(h.store.saves.at(-1)!.undo).toEqual([expect.objectContaining({ id, entries: [SETTING] })]);
	});
});

// --- the step ----------------------------------------------------------------

describe("UndoJournal — skipped entries leave the step", () => {
	it("an undo that skipped some entries moves only the applied ones to redo", async () => {
		const h = rig();
		h.tags.value = { ...DEFAULT_ENTITY_TAGS };
		const r = await rename(A, BODY);
		h.vault.files.set(A, r.final);
		const id = h.step([SETTING, r.tokens, r.field]);
		const o = await h.journal.undo();
		expect(skippedOf(o)).toEqual([{ kind: "setting", name: "entity tags setting", reason: "changed", kept: { entityKind: "character", tag: OLD } }]);
		const { undo, redo } = h.store.saves.at(-1)!;
		expect(undo).toEqual([]);
		expect(redo).toEqual([expect.objectContaining({ id, entries: [r.tokens, r.field] })]);
	});

	it("recordEntry keeps a copy: changing the caller's object later does not change the step", async () => {
		const h = rig();
		const entry = { ...SETTING, after: { ...CAST } };
		h.step([entry]);
		entry.after.character = "mutated";
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.store.saves.at(-1)!.redo[0]!.entries).toEqual([SETTING]);
	});
});

/**
 * JournalStore — file format version 2 (spec 011 T6.1).
 *
 * Kind-tagged entries (`field | tokens | setting | managed`), the per-step
 * policy and label, the v1 reader, per-entry validation and the caps with
 * `managed.text` counted.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — undo-journal.json v2, ADR-63, ADR-64, AC F6
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJournalStore, MAX_FILE_CHARS } from "undo/journalStore";
import type { Entry, FieldEntry, ManagedEntry, SettingEntry, Step, TokensEntry } from "undo/journalTypes";
import { fitsPersistLimit, MAX_VALUE_CHARS } from "undo/undoJournal";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { ABSENT, EMPTY, present } from "./journalHarness";

const PATH = ".obsidian/plugins/story-forge/undo-journal.json";
const HASH_A = "a".repeat(64);
const HASH_B = "0123456789abcdef".repeat(4);
const TAGS_BEFORE = { ...DEFAULT_ENTITY_TAGS };
const TAGS_AFTER = { ...DEFAULT_ENTITY_TAGS, character: "cast" };

function memAdapter(initial?: string) {
	const files = new Map<string, string>(initial === undefined ? [] : [[PATH, initial]]);
	return {
		files,
		exists: vi.fn((p: string) => Promise.resolve(files.has(p))),
		read: vi.fn((p: string) => (files.has(p) ? Promise.resolve(files.get(p)!) : Promise.reject(new Error("ENOENT")))),
		write: vi.fn((p: string, data: string) => { files.set(p, data); return Promise.resolve(); }),
		remove: vi.fn((p: string) => { files.delete(p); return Promise.resolve(); }),
	};
}

const storeOn = (a: ReturnType<typeof memAdapter>, now = () => 5_000) => createJournalStore({ adapter: a, path: PATH, now });
const written = (a: ReturnType<typeof memAdapter>): Record<string, unknown> => JSON.parse(a.files.get(PATH)!) as Record<string, unknown>;

const field: FieldEntry = { kind: "field", path: "a.md", changes: [{ key: "tags", before: present(["canon/character"]), after: present(["cast"]) }] };
const hashedField: FieldEntry = { ...field, path: "b.md", afterHash: HASH_B };
const tokens: TokensEntry = { kind: "tokens", path: "a.md", beforeHash: HASH_A, afterHash: HASH_B, edits: [{ offset: 12, before: "#canon/character", after: "#cast" }, { offset: 0, before: "", after: "x" }] };
const setting: SettingEntry = { kind: "setting", key: "entityTags", before: TAGS_BEFORE, after: TAGS_AFTER };
const managed: ManagedEntry = {
	kind: "managed", path: "00 Meta/FileClasses/fc-character.md", store: "artifacts", id: "fileclass/character",
	text: { before: "old text", after: "new text" },
	record: { before: { instanceChecksum: "c1" }, after: { instanceChecksum: "c2" } },
};
const managedNew: ManagedEntry = { ...managed, store: "views", id: "v-1", text: { before: null, after: "made" }, record: { before: null, after: { okayed: true } } };

const LABEL = { kind: "retag", entityKind: "character", from: "canon/character", to: "cast" } as const;

function v2Step(id: string, entries: readonly Entry[], over: Partial<Step> = {}): Step {
	return { id, at: 1, persist: true, policy: "skip-changed", label: LABEL, entries, ...over };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("JournalStore v2 — round trip", () => {
	it("restores all four entry kinds, the policy and the label", async () => {
		const a = memAdapter();
		const snap = {
			undo: [v2Step("u-1-1", [setting, managed, managedNew, tokens, field, hashedField])],
			redo: [{ id: "u-2-2", at: 2, persist: true, policy: "overwrite", entries: [field] } satisfies Step],
		};
		const s = storeOn(a);
		s.save(snap);
		await s.flushNow();
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect(await storeOn(a).load()).toEqual(snap);
		expect(warn).not.toHaveBeenCalled();
	});

	it("writes version 2 with kind-tagged entries, policy and label, and no persist flag", async () => {
		const a = memAdapter();
		const s = storeOn(a, () => 7_777);
		s.save({ undo: [v2Step("u-1-1", [{ kind: "field", path: "a.md", changes: [{ key: "k", before: ABSENT, after: present(1) }] }, setting, tokens, managedNew])], redo: [] });
		await s.flushNow();
		expect(written(a)).toEqual({
			version: 2, savedAt: 7_777, redo: [],
			undo: [{
				id: "u-1-1", at: 1, policy: "skip-changed", label: LABEL,
				entries: [
					{ kind: "field", path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] },
					{ kind: "setting", key: "entityTags", before: TAGS_BEFORE, after: TAGS_AFTER },
					{ kind: "tokens", path: "a.md", beforeHash: HASH_A, afterHash: HASH_B, edits: tokens.edits },
					{ kind: "managed", path: managed.path, store: "views", id: "v-1", text: { before: null, after: "made" }, record: { before: null, after: { okayed: true } } },
				],
			}],
		});
	});

	it("an undefined managed record side is written and read back as null", async () => {
		const a = memAdapter();
		const s = storeOn(a);
		s.save({ undo: [v2Step("u-1-1", [{ ...managed, record: { before: undefined, after: undefined } }])], redo: [] });
		await s.flushNow();
		const [step] = (await storeOn(a).load()).undo;
		expect(step!.entries).toEqual([{ ...managed, record: { before: null, after: null } }]);
	});

	it("leaves out the label when the step has none", async () => {
		const a = memAdapter();
		const s = storeOn(a);
		s.save({ undo: [{ id: "u-1-1", at: 1, persist: true, policy: "overwrite", entries: [field] }], redo: [] });
		await s.flushNow();
		expect(Object.keys((written(a).undo as Record<string, unknown>[])[0]!)).not.toContain("label");
	});
});

describe("JournalStore v2 — a version 1 file", () => {
	const v1 = JSON.stringify({
		version: 1, savedAt: 1,
		undo: [
			{ id: "u-1-1", at: 10, files: [{ path: "a.md", changes: [{ key: "status", before: { v: "alive" }, after: { v: "dead" } }] }, { path: "b.md", changes: [{ key: "k", before: {}, after: { v: null } }] }] },
			{ id: "u-2-2", at: 20, files: [{ path: "c.md", changes: [{ key: "big", before: {}, after: { v: "y".repeat(MAX_VALUE_CHARS) } }] }] },
		],
		redo: [{ id: "u-3-3", at: 30, files: [{ path: "a.md", changes: [{ key: "order", before: { v: 1 }, after: { v: 2 } }] }] }],
	});

	it("loads as overwrite steps of field entries, without a label, persist derived from the values", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect(await storeOn(memAdapter(v1)).load()).toEqual({
			undo: [
				{ id: "u-1-1", at: 10, persist: true, policy: "overwrite", entries: [
					{ kind: "field", path: "a.md", changes: [{ key: "status", before: present("alive"), after: present("dead") }] },
					{ kind: "field", path: "b.md", changes: [{ key: "k", before: ABSENT, after: present(null) }] },
				] },
				{ id: "u-2-2", at: 20, persist: false, policy: "overwrite", entries: [
					{ kind: "field", path: "c.md", changes: [{ key: "big", before: ABSENT, after: present("y".repeat(MAX_VALUE_CHARS)) }] },
				] },
			],
			redo: [{ id: "u-3-3", at: 30, persist: true, policy: "overwrite", entries: [
				{ kind: "field", path: "a.md", changes: [{ key: "order", before: present(1), after: present(2) }] },
			] }],
		});
		expect(warn).not.toHaveBeenCalled();
	});

	it("is saved back as version 2", async () => {
		const a = memAdapter(v1);
		const loaded = await storeOn(a).load();
		const s = storeOn(a, () => 9);
		s.save(loaded);
		await s.flushNow();
		const file = written(a);
		expect(file.version).toBe(2);
		expect((file.redo as unknown[])[0]).toEqual({
			id: "u-3-3", at: 30, policy: "overwrite",
			entries: [{ kind: "field", path: "a.md", changes: [{ key: "order", before: { v: 1 }, after: { v: 2 } }] }],
		});
		expect(JSON.stringify(file)).not.toContain('"files"');
		// u-2-2 holds an oversized value: not persistable, so it stays out of the file (ADR-48).
		expect(await storeOn(a).load()).toEqual({ undo: [loaded.undo[0]], redo: loaded.redo });
	});

	it("drops a malformed file record per entry and keeps the rest of the step", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const text = JSON.stringify({ version: 1, savedAt: 1, redo: [], undo: [
			{ id: "u-1-1", at: 1, files: [{ path: "", changes: [{ key: "k", before: {}, after: {} }] }, { path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] }] },
		] });
		expect((await storeOn(memAdapter(text)).load()).undo).toEqual([
			{ id: "u-1-1", at: 1, persist: true, policy: "overwrite", entries: [{ kind: "field", path: "a.md", changes: [{ key: "k", before: ABSENT, after: present(1) }] }] },
		]);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("a version 1 step that names a policy or entries is still read as v1", async () => {
		const text = JSON.stringify({ version: 1, savedAt: 1, redo: [], undo: [
			{ id: "u-1-1", at: 1, policy: "skip-changed", entries: [setting], files: [{ path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] }] },
		] });
		const [step] = (await storeOn(memAdapter(text)).load()).undo;
		expect(step!.policy).toBe("overwrite");
		expect(step!.entries.map((e) => e.kind)).toEqual(["field"]);
	});
});

describe("JournalStore v2 — malformed entries are dropped per entry, with one warning", () => {
	const fileWith = (bad: unknown): string => JSON.stringify({
		version: 2, savedAt: 1, redo: [],
		undo: [{ id: "u-1-1", at: 1, policy: "skip-changed", entries: [bad, { kind: "field", path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] }] }],
	});
	const t = { kind: "tokens", path: "a.md", beforeHash: HASH_A, afterHash: HASH_B, edits: [{ offset: 0, before: "#a", after: "#b" }] };
	const m = { kind: "managed", path: "x.md", store: "artifacts", id: "fc", text: { before: "a", after: "b" }, record: { before: null, after: {} } };
	const s = { kind: "setting", key: "entityTags", before: TAGS_BEFORE, after: TAGS_AFTER };

	const bad: Record<string, unknown> = {
		"not an object": "field",
		"no kind": { path: "a.md", changes: [] },
		"an unknown kind": { ...t, kind: "body" },
		"an unknown kind shaped like a field": { kind: "frontmatter", path: "a.md", changes: [{ key: "k", before: {}, after: {} }] },
		"field: an empty path": { kind: "field", path: "", changes: [{ key: "k", before: {}, after: {} }] },
		"field: no changes": { kind: "field", path: "a.md", changes: [] },
		"field: a bad slot": { kind: "field", path: "a.md", changes: [{ key: "k", before: { w: 1 }, after: {} }] },
		"field: an afterHash that is not hex SHA-256": { kind: "field", path: "a.md", afterHash: "abc", changes: [{ key: "k", before: {}, after: {} }] },
		"tokens: no path": { ...t, path: undefined },
		"tokens: a hash that is not hex SHA-256": { ...t, beforeHash: "abc" },
		"tokens: an upper-case hash": { ...t, afterHash: HASH_A.toUpperCase() },
		"tokens: a hash with one character too many": { ...t, beforeHash: `${HASH_A}0` },
		"tokens: no edits": { ...t, edits: [] },
		"tokens: a negative offset": { ...t, edits: [{ offset: -1, before: "a", after: "b" }] },
		"tokens: a fractional offset": { ...t, edits: [{ offset: 1.5, before: "a", after: "b" }] },
		"tokens: an edit before that is not a string": { ...t, edits: [{ offset: 0, before: 1, after: "b" }] },
		"tokens: an edit without after": { ...t, edits: [{ offset: 0, before: "a" }] },
		"setting: another key": { ...s, key: "folders" },
		"setting: before missing a kind": { ...s, before: { ...TAGS_BEFORE, lore: undefined } },
		"setting: after with an empty tag": { ...s, after: { ...TAGS_AFTER, book: "" } },
		"setting: before not an object": { ...s, before: "canon" },
		"managed: an unknown store": { ...m, store: "notes" },
		"managed: an empty id": { ...m, id: "" },
		"managed: an empty path": { ...m, path: "" },
		"managed: text.before a number": { ...m, text: { before: 1, after: "b" } },
		"managed: text.after null": { ...m, text: { before: "a", after: null } },
		"managed: record without after": { ...m, record: { before: null } },
		"managed: record without before": { ...m, record: { after: {} } },
		"managed: text not an object": { ...m, text: "b" },
	};

	it.each(Object.entries(bad))("%s", async (_name, entry) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const [step] = (await storeOn(memAdapter(fileWith(entry))).load()).undo;
		expect(step!.entries).toEqual([{ kind: "field", path: "a.md", changes: [{ key: "k", before: ABSENT, after: present(1) }] }]);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain("[StoryForge]");
	});

	it.each([["tokens", t], ["managed", m], ["setting", s]])("a well-formed %s entry is kept", async (_name, entry) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const [step] = (await storeOn(memAdapter(fileWith(entry))).load()).undo;
		expect(step!.entries).toHaveLength(2);
		expect(warn).not.toHaveBeenCalled();
	});

	it("a setting entry keeps only the tag kinds", async () => {
		const [step] = (await storeOn(memAdapter(fileWith({ ...s, before: { ...TAGS_BEFORE, extra: "x" } }))).load()).undo;
		expect(step!.entries[0]).toEqual(setting);
	});
});

describe("JournalStore v2 — malformed steps are dropped per step", () => {
	const good = { id: "u-9-9", at: 9, policy: "overwrite", entries: [{ kind: "field", path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] }] };
	const fileWith = (bad: unknown): string => JSON.stringify({ version: 2, savedAt: 1, redo: [], undo: [bad, good] });

	const bad: Record<string, unknown> = {
		"no policy": { ...good, id: "u-1-1", policy: undefined },
		"an unknown policy": { ...good, id: "u-1-1", policy: "merge" },
		"files instead of entries": { id: "u-1-1", at: 1, policy: "overwrite", files: good.entries },
		"no entries": { ...good, id: "u-1-1", entries: [] },
		"only malformed entries": { ...good, id: "u-1-1", entries: [{ kind: "field", path: "" }] },
		"a label of another kind": { ...good, id: "u-1-1", label: { ...LABEL, kind: "rename" } },
		"a label naming an unknown entity kind": { ...good, id: "u-1-1", label: { ...LABEL, entityKind: "unknown" } },
		"a label with an empty from": { ...good, id: "u-1-1", label: { ...LABEL, from: "" } },
		"a label without to": { ...good, id: "u-1-1", label: { ...LABEL, to: undefined } },
		"a label that is not an object": { ...good, id: "u-1-1", label: "retag" },
	};

	it.each(Object.entries(bad))("%s", async (_name, step) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		expect((await storeOn(memAdapter(fileWith(step))).load()).undo.map((x) => x.id)).toEqual(["u-9-9"]);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("a file whose only step is malformed is empty, with one warning", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const text = JSON.stringify({ version: 2, savedAt: 1, redo: [], undo: [{ ...good, policy: "merge" }] });
		expect(await storeOn(memAdapter(text)).load()).toEqual(EMPTY);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it("an unknown version is rejected as a whole", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const text = JSON.stringify({ version: 3, savedAt: 1, redo: [], undo: [good] });
		expect(await storeOn(memAdapter(text)).load()).toEqual(EMPTY);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

describe("JournalStore v2 — caps", () => {
	const managedText = (chars: number, side: "before" | "after" = "after"): ManagedEntry =>
		({ ...managed, text: { ...managed.text, [side]: "y".repeat(chars) } });

	it("managed.text counts toward the value cap like a field value (JSON length)", () => {
		const fits = MAX_VALUE_CHARS - 2; // the two quotes make it exactly MAX_VALUE_CHARS
		expect(fitsPersistLimit([managedText(fits)])).toBe(true);
		expect(fitsPersistLimit([managedText(fits + 1)])).toBe(false);
		expect(fitsPersistLimit([managedText(fits + 1, "before")])).toBe(false);
		expect(fitsPersistLimit([setting, tokens, managedText(fits + 1)])).toBe(false);
	});

	it("the field value cap still applies inside a v2 step", () => {
		const big: FieldEntry = { kind: "field", path: "a.md", changes: [{ key: "k", before: ABSENT, after: present("y".repeat(MAX_VALUE_CHARS - 1)) }] };
		expect(fitsPersistLimit([setting, big])).toBe(false);
		expect(fitsPersistLimit([setting, tokens, managed, field])).toBe(true);
	});

	it("loads a step with oversized managed text as not persistable", async () => {
		const a = memAdapter();
		const s = storeOn(a);
		s.save({ undo: [v2Step("u-1-1", [managedText(MAX_VALUE_CHARS)])], redo: [] });
		await s.flushNow();
		expect((await storeOn(a).load()).undo[0]!.persist).toBe(false);
	});

	it("managed.text counts toward the 1 MiB file cap: the oldest step is left out", async () => {
		const a = memAdapter();
		const s = storeOn(a);
		const half = Math.ceil(MAX_FILE_CHARS / 2);
		s.save({ undo: [v2Step("u-1-1", [managedText(half)]), v2Step("u-2-2", [managedText(half, "before")])], redo: [] });
		await s.flushNow();
		expect(a.files.get(PATH)!.length).toBeLessThanOrEqual(MAX_FILE_CHARS);
		expect((await storeOn(a).load()).undo.map((x) => x.id)).toEqual(["u-2-2"]);
	});
});

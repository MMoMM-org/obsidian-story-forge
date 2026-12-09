/**
 * JournalStore — the folder scope setting entry and the `rescope` label (spec 015 T3.3).
 *
 * Both are written with their folder lists normalised and read back fail-closed: a malformed
 * entry is dropped on its own, a malformed label drops its step, each with the one warning.
 *
 * @ref docs/XDD/specs/015-folder-scope/solution.md — Journal SettingEntry / StepLabel, Implementation Gotchas
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJournalStore } from "undo/journalStore";
import type { Entry, SettingEntry, Step, StepLabel } from "undo/journalTypes";
import { ABSENT, present } from "./journalHarness";

const PATH = ".obsidian/plugins/story-forge/undo-journal.json";

function memAdapter(initial?: string) {
	const files = new Map<string, string>(initial === undefined ? [] : [[PATH, initial]]);
	return {
		files,
		exists: vi.fn((p: string) => Promise.resolve(files.has(p))),
		read: vi.fn((p: string) => Promise.resolve(files.get(p)!)),
		write: vi.fn((p: string, data: string) => { files.set(p, data); return Promise.resolve(); }),
		remove: vi.fn((p: string) => { files.delete(p); return Promise.resolve(); }),
	};
}

const storeOn = (a: ReturnType<typeof memAdapter>) => createJournalStore({ adapter: a, path: PATH, now: () => 5_000 });
const written = (a: ReturnType<typeof memAdapter>): { undo: { label?: unknown; entries: unknown[] }[] } =>
	JSON.parse(a.files.get(PATH)!) as { undo: { label?: unknown; entries: unknown[] }[] };

const BEFORE = { included: [], excluded: ["00 Meta"] };
const AFTER = { included: ["Novels/Ash", "Novels/Ember"], excluded: ["00 Meta", "Novels/Ash/Drafts"] };
const RESCOPE_ENTRY: SettingEntry = { kind: "setting", key: "folderScope", before: BEFORE, after: AFTER };
const RESCOPE: StepLabel = { kind: "rescope", from: BEFORE, to: AFTER };
const FIELD: Entry = { kind: "field", path: "a.md", changes: [{ key: "k", before: ABSENT, after: present(1) }] };
/** FIELD as the file holds it. */
const RAW_FIELD = { kind: "field", path: "a.md", changes: [{ key: "k", before: {}, after: { v: 1 } }] };

function rescopeStep(entries: readonly Entry[], label: StepLabel = RESCOPE): Step {
	return { id: "u-1-1", at: 1, persist: true, policy: "skip-changed", label, entries };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("JournalStore — a folder scope setting entry and a rescope label", () => {
	it("round-trip: the entry keeps both lists of both sides, and the step keeps its rescope label", async () => {
		const a = memAdapter();
		const snap = { undo: [rescopeStep([RESCOPE_ENTRY, FIELD])], redo: [] };
		const s = storeOn(a);
		s.save(snap);
		await s.flushNow();
		expect(await storeOn(memAdapter(a.files.get(PATH))).load()).toEqual(snap);
	});

	it("writes the entry and the label with the folder lists normalised", async () => {
		const a = memAdapter();
		const raw = { included: [" /Novels/Ash/ ", "", "Novels/Ash"], excluded: ["00 Meta/"] };
		const entry: SettingEntry = { kind: "setting", key: "folderScope", before: raw, after: AFTER };
		const s = storeOn(a);
		s.save({ undo: [rescopeStep([entry], { kind: "rescope", from: raw, to: AFTER })], redo: [] });
		await s.flushNow();
		const [step] = written(a).undo;
		const clean = { included: ["Novels/Ash"], excluded: ["00 Meta"] };
		expect(step!.entries[0]).toEqual({ kind: "setting", key: "folderScope", before: clean, after: AFTER });
		expect(step!.label).toEqual({ kind: "rescope", from: clean, to: AFTER });
	});

	it("a read keeps only the two lists, normalised", async () => {
		const file = JSON.stringify({
			version: 2, savedAt: 1, redo: [],
			undo: [{ id: "u-1-1", at: 1, policy: "skip-changed", entries: [{ ...RESCOPE_ENTRY, before: { included: ["/Novels/"], excluded: [], extra: 1 } }] }],
		});
		const [step] = (await storeOn(memAdapter(file)).load()).undo;
		expect(step!.entries[0]).toEqual({ ...RESCOPE_ENTRY, before: { included: ["Novels"], excluded: [] } });
	});
});

describe("JournalStore — a malformed folder scope entry is dropped on its own, with one warning", () => {
	const fileWith = (bad: unknown): string => JSON.stringify({
		version: 2, savedAt: 1, redo: [],
		undo: [{ id: "u-1-1", at: 1, policy: "skip-changed", entries: [bad, RAW_FIELD] }],
	});
	const bad: Record<string, unknown> = {
		"before not an object": { ...RESCOPE_ENTRY, before: "Novels" },
		"after missing excluded": { ...RESCOPE_ENTRY, after: { included: [] } },
		"included not an array": { ...RESCOPE_ENTRY, before: { included: "Novels", excluded: [] } },
		"a folder that is not a string": { ...RESCOPE_ENTRY, after: { included: ["Novels", 3], excluded: [] } },
		"entity tags under the folder scope key": { ...RESCOPE_ENTRY, before: { book: "canon/book" } },
	};

	it.each(Object.entries(bad))("%s", async (_name, entry) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const [step] = (await storeOn(memAdapter(fileWith(entry))).load()).undo;
		expect(step!.entries).toEqual([FIELD]);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

describe("JournalStore — a malformed rescope label drops its step, with one warning", () => {
	const good = { id: "u-9-9", at: 9, policy: "overwrite", entries: [RAW_FIELD] };
	const fileWith = (label: unknown): string => JSON.stringify({
		version: 2, savedAt: 1, redo: [],
		undo: [{ id: "u-1-1", at: 1, policy: "skip-changed", label, entries: [RESCOPE_ENTRY] }, good],
	});
	const bad: Record<string, unknown> = {
		"no from": { kind: "rescope", to: AFTER },
		"to not an object": { kind: "rescope", from: BEFORE, to: ["Novels"] },
		"a folder that is not a string": { kind: "rescope", from: { included: [null], excluded: [] }, to: AFTER },
		"a retag label's fields under rescope": { kind: "rescope", entityKind: "character", from: "a", to: "b" },
	};

	it.each(Object.entries(bad))("%s", async (_name, label) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { undo } = await storeOn(memAdapter(fileWith(label))).load();
		expect(undo.map((s) => s.id)).toEqual(["u-9-9"]);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

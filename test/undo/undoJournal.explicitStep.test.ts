/**
 * UndoJournal — the explicit step (spec 011 T6.1, ADR-64) and v2 entries on the stacks.
 *
 * `beginStep({ policy, label })` opens one step, `recordEntry` adds entries to
 * it, `commitStep()` pushes it once and `discardStep()` drops it. No timer cuts
 * it; until it is committed nothing of it reaches the store. Path upkeep
 * touches only entries that carry a path (ADR-63).
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-63, ADR-64, AC F6
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TFile, TFolder } from "../__mocks__/obsidian";
import type { Entry, FieldEntry, ManagedEntry, SettingEntry, TokensEntry } from "undo/journalTypes";
import { GROUP_TIMEOUT_MS, MAX_VALUE_CHARS } from "undo/undoJournal";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { MARA, SCENE_4, present, setup, teardownAndCheckUntouched } from "./journalHarness";

afterEach(() => {
	vi.useRealTimers();
	teardownAndCheckUntouched();
});

const LABEL = { kind: "retag", entityKind: "character", from: "canon/character", to: "cast" } as const;
const setting: SettingEntry = { kind: "setting", key: "entityTags", before: { ...DEFAULT_ENTITY_TAGS }, after: { ...DEFAULT_ENTITY_TAGS, character: "cast" } };
const fieldAt = (path: string): FieldEntry => ({ kind: "field", path, changes: [{ key: "tags", before: present(["canon/character"]), after: present(["cast"]) }] });
const tokensAt = (path: string): TokensEntry => ({ kind: "tokens", path, beforeHash: "a".repeat(64), afterHash: "b".repeat(64), edits: [{ offset: 3, before: "#canon/character", after: "#cast" }] });
const managedAt = (path: string, after = "new"): ManagedEntry => ({ kind: "managed", path, store: "artifacts", id: "fc", text: { before: "old", after }, record: { before: null, after: {} } });

describe("UndoJournal — explicit step", () => {
	it("begin, record, commit pushes one step with the policy, the label and the entries in order", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		await h.journal.undo();
		const id = h.journal.beginStep({ policy: "skip-changed", label: LABEL });
		const entries: Entry[] = [setting, managedAt("fc.md"), tokensAt(MARA), fieldAt(MARA)];
		for (const e of entries) h.journal.recordEntry(e);
		expect(h.journal.commitStep()).toBe(id);
		const { undo, redo } = h.lastSave();
		expect(undo).toEqual([{ id, at: 1_000, persist: true, policy: "skip-changed", label: LABEL, entries }]);
		expect(redo).toEqual([]);
		expect(id).toMatch(/^u-1000-\d+$/);
	});

	it("saves nothing and shows nothing until it is committed", async () => {
		const h = setup({});
		const listener = vi.fn();
		h.journal.subscribe(listener);
		h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		await h.journal.flushNow();
		expect(h.store.saves).toHaveLength(0);
		expect(listener).not.toHaveBeenCalled();
		expect(h.journal.peek().undo).toBeNull();
		h.journal.commitStep();
		expect(h.store.saves).toHaveLength(1);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("is not split by the group timeout", async () => {
		vi.useFakeTimers();
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const h = setup({});
		h.journal.beginStep({ policy: "skip-changed", label: LABEL });
		h.journal.recordEntry(setting);
		await vi.advanceTimersByTimeAsync(GROUP_TIMEOUT_MS * 3);
		h.journal.recordEntry(managedAt("fc.md"));
		expect(h.store.saves).toHaveLength(0);
		h.journal.commitStep();
		expect(h.lastSave().undo).toHaveLength(1);
		expect(h.lastSave().undo[0]!.entries.map((e) => e.kind)).toEqual(["setting", "managed"]);
		expect(warn).not.toHaveBeenCalled();
	});

	it("an uncommitted step is not persisted, and dispose drops it", async () => {
		const h = setup({});
		h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		await h.journal.settle();
		await h.journal.flushNow();
		h.journal.dispose();
		expect(h.store.saves).toHaveLength(0);
		expect(h.journal.peek().undo).toBeNull();
	});

	it("discardStep drops the open step; a new one can begin", () => {
		const h = setup({});
		h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		h.journal.discardStep();
		expect(h.journal.commitStep()).toBeNull();
		expect(h.store.saves).toHaveLength(0);
		const id = h.journal.beginStep({ policy: "overwrite" });
		h.journal.recordEntry(setting);
		expect(h.journal.commitStep()).toBe(id);
		expect(h.lastSave().undo.map((s) => s.policy)).toEqual(["overwrite"]);
	});

	it("an empty step commits nothing", () => {
		const h = setup({});
		h.journal.beginStep({ policy: "skip-changed" });
		expect(h.journal.commitStep()).toBeNull();
		expect(h.store.saves).toHaveLength(0);
		expect(h.journal.peek().undo).toBeNull();
	});

	it("beginning a second step while one is open throws and keeps the first", () => {
		const h = setup({});
		const id = h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		expect(() => h.journal.beginStep({ policy: "overwrite" })).toThrow(/already open/);
		expect(h.journal.commitStep()).toBe(id);
		expect(h.lastSave().undo[0]!.policy).toBe("skip-changed");
	});

	it("commitStep without an open step warns and returns null", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const h = setup({});
		expect(h.journal.commitStep()).toBeNull();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain("[StoryForge]");
	});

	it("an entry recorded with no step open warns and becomes its own overwrite step", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const h = setup({});
		h.journal.recordEntry(setting);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(h.lastSave().undo).toEqual([expect.objectContaining({ policy: "overwrite", entries: [setting] })]);
		expect(h.lastSave().undo[0]).not.toHaveProperty("label");
	});

	it("a writer's write while the step is open is its own step, below the explicit one", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		const id = h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(setting);
		await h.write(MARA, "status", "dead");
		h.journal.commitStep();
		const { undo } = h.lastSave();
		expect(undo.map((s) => s.policy)).toEqual(["overwrite", "skip-changed"]);
		expect(undo[1]!.id).toBe(id);
		expect(undo[1]!.entries).toEqual([setting]);
	});

	it("persist follows the values: oversized managed text keeps the step this session only", () => {
		const h = setup({});
		h.journal.beginStep({ policy: "skip-changed" });
		h.journal.recordEntry(managedAt("fc.md", "y".repeat(MAX_VALUE_CHARS)));
		h.journal.commitStep();
		expect(h.lastSave().undo[0]!.persist).toBe(false);
	});

	it("an ordinary recorded write is an overwrite step of one field entry", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		await h.write(MARA, "status", "dead");
		const [step] = h.lastSave().undo;
		expect(step!.policy).toBe("overwrite");
		expect(step!.entries).toEqual([{ kind: "field", path: MARA, changes: [{ key: "status", before: present("alive"), after: present("dead") }] }]);
	});
});

describe("UndoJournal — applying a v2 step before the entry appliers exist (interim until T6.2)", () => {
	it("undo applies the field entries; the other kinds stay on the undo stack, unapplied, with the step id", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		const id = h.journal.beginStep({ policy: "skip-changed", label: LABEL });
		h.journal.recordEntry(setting);
		h.journal.recordEntry({ kind: "field", path: MARA, changes: [{ key: "status", before: present("alive"), after: present("dead") }] });
		h.journal.recordEntry(tokensAt(MARA));
		h.journal.commitStep();
		h.outsideEdit(MARA, { status: "dead" });
		const outcome = await h.journal.undo();
		expect(outcome.kind).toBe("applied");
		expect(h.fm(MARA).status).toBe("alive");
		const { undo, redo } = h.lastSave();
		expect(undo).toEqual([expect.objectContaining({ id, policy: "skip-changed", label: LABEL, entries: [setting, tokensAt(MARA)] })]);
		expect(redo).toEqual([expect.objectContaining({ id, entries: [expect.objectContaining({ kind: "field", path: MARA })] })]);
	});
});

describe("UndoJournal — path upkeep on v2 entries (ADR-63)", () => {
	function committed(h: ReturnType<typeof setup>, entries: readonly Entry[]): void {
		h.journal.beginStep({ policy: "skip-changed", label: LABEL });
		for (const e of entries) h.journal.recordEntry(e);
		h.journal.commitStep();
	}

	it("deleting every note keeps a step that still holds the setting entry", async () => {
		const h = setup({ [MARA]: {} });
		committed(h, [setting, tokensAt(MARA), fieldAt(MARA)]);
		const file = h.app.vault.getFileByPath(MARA)!;
		h.removeNote(MARA);
		await h.journal.onDelete(file);
		expect(h.lastSave().undo[0]!.entries).toEqual([setting]);
	});

	it("startup prune drops entries of missing notes and keeps the setting entry", async () => {
		const h = setup({ [MARA]: {} });
		committed(h, [setting, managedAt("gone.md"), tokensAt(MARA)]);
		await h.journal.pruneUnresolvable();
		expect(h.lastSave().undo[0]!.entries).toEqual([setting, tokensAt(MARA)]);
	});

	it("a step of path entries only is dropped once its notes are gone", async () => {
		const h = setup({});
		committed(h, [managedAt("gone.md"), tokensAt("gone2.md")]);
		await h.journal.pruneUnresolvable();
		expect(h.lastSave().undo).toEqual([]);
	});

	it("a rename rewrites every kind of path entry and leaves the setting entry alone", async () => {
		const h = setup({ [MARA]: {} });
		committed(h, [setting, tokensAt(MARA), fieldAt(MARA), managedAt(MARA)]);
		const moved = new TFile();
		moved.path = SCENE_4;
		await h.journal.onRename(moved, MARA);
		expect(h.lastSave().undo[0]!.entries).toEqual([setting, tokensAt(SCENE_4), fieldAt(SCENE_4), managedAt(SCENE_4)]);
	});

	it("a folder rename rewrites path entries below it", async () => {
		const h = setup({ [MARA]: {} });
		committed(h, [tokensAt(MARA), setting]);
		const folder = new TFolder();
		folder.path = "People";
		await h.journal.onRename(folder, "20 Characters");
		expect(h.lastSave().undo[0]!.entries).toEqual([tokensAt("People/Mara Stoneway.md"), setting]);
	});

	it("the pending probe is asked about path entries only", async () => {
		const h = setup({ [MARA]: { status: "alive" } });
		committed(h, [setting, fieldAt(MARA)]);
		const probe = vi.fn(() => "draft" as const);
		h.journal.registerProbe(probe);
		const outcome = await h.journal.undo();
		expect(probe.mock.calls).toEqual([[MARA]]);
		expect(outcome).toEqual({ kind: "refused", direction: "undo", path: MARA, reason: "draft" });
	});
});

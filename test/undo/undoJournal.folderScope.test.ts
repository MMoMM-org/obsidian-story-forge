/**
 * UndoJournal — undo and redo of a folder scope setting entry (spec 015 T3.3, PRD F3 item 5).
 *
 * The entry writes both lists through the folder scope target (in the plugin: the
 * CollectionStore's `setScope`, so every view refreshes). Like the entity tags setting it is
 * restored only from the scope the step set (ADR-64): a scope changed since is left as it is.
 *
 * @ref docs/XDD/specs/015-folder-scope/solution.md — Journal SettingEntry, Acceptance Criteria F3
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../__mocks__/obsidian";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { FolderScope } from "scoping/folderScope";
import type { ManagedRecordTarget, SettingEntry, UndoOutcome } from "undo/journalTypes";
import { FOLDER_SCOPE_SETTING_NAME } from "undo/journalEntries";
import { createUndoJournal, type OwnedUndoJournal } from "undo/undoJournal";
import { fakeStore } from "./journalHarness";

const BEFORE: FolderScope = { included: [], excluded: ["00 Meta"] };
const AFTER: FolderScope = { included: ["Novels/Ash"], excluded: ["00 Meta", "Novels/Ash/Drafts"] };
const ENTRY: SettingEntry = { kind: "setting", key: "folderScope", before: BEFORE, after: AFTER };

const live: OwnedUndoJournal[] = [];
afterEach(() => { for (const j of live.splice(0)) j.dispose(); vi.restoreAllMocks(); });

const unused = (): ManagedRecordTarget => ({
	get: () => Promise.reject(new Error("unused")), set: () => Promise.reject(new Error("unused")),
	delete: () => Promise.reject(new Error("unused")), checksumOf: () => null,
});

function rig(scope: FolderScope = AFTER) {
	const folders = { value: scope, set: vi.fn(async (s: FolderScope) => void (folders.value = s)) };
	const journal = createUndoJournal({
		app: new App(), store: fakeStore(), persist: () => true, notify: () => undefined, now: () => 1_000,
		restore: () => { throw new Error("no field entries here"); },
		targets: {
			entityTags: { current: () => ({ ...DEFAULT_ENTITY_TAGS }), set: () => Promise.reject(new Error("unused")) },
			folderScope: { current: () => folders.value, set: folders.set },
			managed: { artifacts: unused(), views: unused() },
		},
	});
	live.push(journal);
	const stepId = journal.beginStep({ policy: "skip-changed", label: { kind: "rescope", from: BEFORE, to: AFTER } });
	journal.recordEntry(ENTRY);
	journal.commitStep();
	return { journal, folders, stepId };
}

const skippedOf = (o: UndoOutcome): unknown => ("skipped" in o ? o.skipped : undefined);

describe("UndoJournal — the folder scope setting entry", () => {
	it("undo restores both lists of the scope before the step through the target, redo the scope after it", async () => {
		const h = rig();
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.folders.set).toHaveBeenLastCalledWith(BEFORE);
		expect(await h.journal.redo()).toMatchObject({ kind: "applied" });
		expect(h.folders.set).toHaveBeenLastCalledWith(AFTER);
	});

	it("is skipped and named when the included folders changed since; nothing is set", async () => {
		const h = rig({ ...AFTER, included: ["Novels/Ember"] });
		const o = await h.journal.undo();
		expect(o).toMatchObject({ kind: "skipped" });
		expect(skippedOf(o)).toEqual([{ kind: "setting", name: FOLDER_SCOPE_SETTING_NAME, reason: "changed" }]);
		expect(h.folders.set).not.toHaveBeenCalled();
	});

	it("is skipped when only the excluded folders changed since", async () => {
		const h = rig({ ...AFTER, excluded: ["00 Meta"] });
		expect(await h.journal.undo()).toMatchObject({ kind: "skipped" });
		expect(h.folders.set).not.toHaveBeenCalled();
	});

	it("a scope that differs only by normalisation counts as unchanged", async () => {
		const h = rig({ included: ["/Novels/Ash/"], excluded: ["00 Meta", "Novels/Ash/Drafts "] });
		expect(await h.journal.undo()).toMatchObject({ kind: "applied" });
		expect(h.folders.set).toHaveBeenLastCalledWith(BEFORE);
	});

	it("a scope that cannot be saved fails and stays on the undo stack", async () => {
		const h = rig();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		h.folders.set.mockRejectedValueOnce(new Error("disk full"));
		expect(await h.journal.undo()).toMatchObject({ kind: "failed" });
		expect(h.journal.onUndoStack(h.stepId)).toBe(true);
	});
});

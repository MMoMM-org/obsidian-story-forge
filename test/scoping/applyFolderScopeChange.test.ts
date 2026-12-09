/**
 * applyFolderScopeChange — a committed folder change as one undo step, and its notice (spec 015 T3.4,
 * SDD Primary Flow steps 4-5 and Error Handling; mockups N1-N4; PRD F3 AC 3, 4).
 *
 * The journal and the catalog are fakes at the boundary: the journal records what the step was
 * handed, the catalog plans and re-resolves what each test sets up (`CatalogService` has its own
 * tests). The notice port captures the content and whether it carries an Undo (a step id).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Notice } from "obsidian";
import type { CatalogRetagItem, CatalogRetagResult } from "catalog/CatalogService";
import type { InstallParams } from "artifacts/resolvePlaceholders";
import type { FolderScope } from "scoping/folderScope";
import {
	applyFolderScopeChange, showFolderScopeNotice, type ApplyFolderScopeChangeDeps, type FolderScopeNotice,
} from "scoping/applyFolderScopeChange";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { Entry, ManagedEntry, ManagedEntrySink, StepOptions } from "undo/journalTypes";
import type { StepUndoJournal } from "undo/undoNotice";
import { sentenceCaseViolations } from "../helpers/sentenceCase";

const FROM: FolderScope = { included: [], excluded: ["00 Meta"] };
const TO: FolderScope = { included: ["Novels"], excluded: ["00 Meta"] };
const ROLES = "Story Forge/characters-by-role.base";
const FACTIONS = "Story Forge/factions.base";
const PLACES = "Story Forge/places.base";

afterEach(() => {
	Notice._reset();
	vi.restoreAllMocks();
});

const managed = (path: string): ManagedEntry => ({
	kind: "managed", path, store: "views", id: path, text: { before: "a", after: "b" }, record: { before: null, after: null },
});

interface FakeJournal {
	readonly begun: StepOptions[];
	readonly entries: Entry[];
	committed: number;
	discarded: number;
	readonly journal: ApplyFolderScopeChangeDeps["journal"];
}

/** Commits as the real journal does: null when the step holds no entry, else its id. */
function fakeJournal(): FakeJournal {
	const f: Omit<FakeJournal, "journal"> = { begun: [], entries: [], committed: 0, discarded: 0 };
	const journal: FakeJournal["journal"] = {
		beginStep: (options) => { f.begun.push(options); return "u-1-0"; },
		recordEntry: (entry) => { f.entries.push(structuredClone(entry)); },
		commitStep: () => { f.committed++; return f.entries.length > 0 ? "u-1-0" : null; },
		discardStep: () => { f.discarded++; },
	};
	return Object.assign(f, { journal });
}

interface World {
	readonly j: FakeJournal;
	readonly notices: FolderScopeNotice[];
	readonly params: InstallParams[];
	readonly deps: ApplyFolderScopeChangeDeps;
}

/** `plan` is what planReresolve returns; `result` what reresolve does (each update hands its entry in). */
function world(plan: CatalogRetagItem[], result: CatalogRetagResult = { updated: [], skipped: [] }): World {
	const j = fakeJournal();
	const notices: FolderScopeNotice[] = [];
	const params: InstallParams[] = [];
	const deps: ApplyFolderScopeChangeDeps = {
		journal: j.journal,
		tags: () => ({ ...DEFAULT_ENTITY_TAGS }),
		catalog: {
			planReresolve: async (p) => { params.push(p); return plan; },
			reresolve: async (_items, p, sink: ManagedEntrySink) => {
				params.push(p);
				for (const u of result.updated) sink(managed(u.path));
				return result;
			},
		},
		notice: (n) => { notices.push(n); },
	};
	return { j, notices, params, deps };
}

const retag = (path: string): CatalogRetagItem => ({ viewId: path, path, action: "retag" });
const edited = (path: string): CatalogRetagItem => ({ viewId: path, path, action: "skip-edited" });
const updated = (path: string): { viewId: string; path: string } => ({ viewId: path, path });

describe("applyFolderScopeChange — nothing to do", () => {
	it("opens no step and shows no notice when the scope did not change", async () => {
		const w = world([retag(ROLES)]);

		const out = await applyFolderScopeChange(FROM, { included: [], excluded: ["/00 Meta/"] }, w.deps);

		expect(out).toEqual({ rewritten: [], skipped: [], stepId: null });
		expect(w.j.begun).toEqual([]);
		expect(w.params).toEqual([]);
		expect(w.notices).toEqual([]);
	});

	it("discards the step and shows no notice when no curated Base uses the folders (N3)", async () => {
		const w = world([]);

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out.stepId).toBeNull();
		expect(w.j.discarded).toBe(1);
		expect(w.j.committed).toBe(0);
		expect(w.notices).toEqual([]);
	});
});

describe("applyFolderScopeChange — one rewrite (N1)", () => {
	it("commits one step labelled as the folder change, holding the setting and the file", async () => {
		const w = world([retag(ROLES)], { updated: [updated(ROLES)], skipped: [] });

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out).toEqual({ rewritten: [ROLES], skipped: [], stepId: "u-1-0" });
		expect(w.j.begun).toEqual([{ policy: "skip-changed", label: { kind: "rescope", from: FROM, to: TO } }]);
		expect(w.j.entries).toEqual([{ kind: "setting", key: "folderScope", before: FROM, after: TO }, managed(ROLES)]);
		expect(w.j.committed).toBe(1);
		expect(w.j.discarded).toBe(0);
	});

	it("plans and re-resolves with the tags in force and the new folders", async () => {
		const w = world([retag(ROLES)], { updated: [updated(ROLES)], skipped: [] });

		await applyFolderScopeChange(FROM, TO, w.deps);

		expect(w.params).toEqual([{ tags: DEFAULT_ENTITY_TAGS, folders: TO }, { tags: DEFAULT_ENTITY_TAGS, folders: TO }]);
	});

	it("labels the step with copies of the scopes, not the caller's objects", async () => {
		const from: FolderScope = { included: [...FROM.included], excluded: [...FROM.excluded] };
		const w = world([retag(ROLES)], { updated: [updated(ROLES)], skipped: [] });

		await applyFolderScopeChange(from, TO, w.deps);
		(from.excluded as string[]).push("Drafts");

		const label = w.j.begun[0]?.label;
		expect(label?.kind === "rescope" ? label.from : null).toEqual(FROM);
	});

	it("names the one file and offers Undo for the step", async () => {
		const w = world([retag(ROLES)], { updated: [updated(ROLES)], skipped: [] });

		await applyFolderScopeChange(FROM, TO, w.deps);

		expect(w.notices).toEqual([{
			stepId: "u-1-0",
			content: { head: "Folders changed", lines: ["Updated characters-by-role.base to the new folders."] },
		}]);
	});
});

describe("applyFolderScopeChange — rewritten and skipped (N2)", () => {
	it("counts the update and names each Base kept because it was edited", async () => {
		const w = world([retag(ROLES), edited(FACTIONS)], { updated: [updated(ROLES)], skipped: [{ path: FACTIONS, reason: "edited" }] });

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out.skipped).toEqual([{ path: FACTIONS, reason: "edited" }]);
		expect(w.notices).toEqual([{
			stepId: "u-1-0",
			content: {
				head: "Folders changed",
				lines: ["Updated 1 collection file to the new folders.", "Kept factions.base as it is: edited since it was installed."],
			},
		}]);
	});

	it("counts several updates in the plural", async () => {
		const w = world([retag(ROLES), retag(PLACES)], { updated: [updated(ROLES), updated(PLACES)], skipped: [] });

		await applyFolderScopeChange(FROM, TO, w.deps);

		expect(w.notices[0]?.content.lines).toEqual(["Updated 2 collection files to the new folders."]);
	});

	it("with only edited Bases, discards the step and shows the Kept lines without Undo", async () => {
		const w = world([edited(FACTIONS)], { updated: [], skipped: [{ path: FACTIONS, reason: "edited" }] });

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out.stepId).toBeNull();
		expect(w.j.discarded).toBe(1);
		expect(w.j.committed).toBe(0);
		expect(w.notices).toEqual([{
			stepId: null,
			content: { head: "Folders changed", lines: ["Kept factions.base as it is: edited since it was installed."] },
		}]);
	});
});

describe("applyFolderScopeChange — a write failed (N4)", () => {
	it("discards the step, names the planned file, and does not swallow the error", async () => {
		const w = world([retag(ROLES)]);
		w.deps.catalog.reresolve = vi.fn().mockRejectedValue(new Error("disk full"));

		await expect(applyFolderScopeChange(FROM, TO, w.deps)).rejects.toThrow("disk full");

		expect(w.j.discarded).toBe(1);
		expect(w.j.committed).toBe(0);
		expect(w.notices).toEqual([{
			stepId: null,
			content: {
				head: "Folders changed, but a collection file could not be updated",
				lines: ["characters-by-role.base: the file could not be written. Commit the field again to retry."],
			},
		}]);
	});

	it("a planning failure discards the step, says the files could not be checked, and rethrows", async () => {
		const w = world([]);
		w.deps.catalog.planReresolve = vi.fn().mockRejectedValue(new Error("store unreadable"));

		await expect(applyFolderScopeChange(FROM, TO, w.deps)).rejects.toThrow("store unreadable");

		expect(w.j.discarded).toBe(1);
		expect(w.notices).toEqual([{
			stepId: null,
			content: {
				head: "Folders changed, but a collection file could not be updated",
				lines: ["The collection files could not be checked. Commit the field again to retry."],
			},
		}]);
	});

	it("a file the re-resolve could not write is named; with nothing rewritten the step is discarded", async () => {
		const w = world([retag(ROLES)], { updated: [], skipped: [{ path: ROLES, reason: "write failed: EACCES" }] });
		vi.spyOn(console, "debug").mockImplementation(() => undefined);

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out.stepId).toBeNull();
		expect(w.j.discarded).toBe(1);
		expect(w.notices).toEqual([{
			stepId: null,
			content: {
				head: "Folders changed, but a collection file could not be updated",
				lines: ["characters-by-role.base: the file could not be written. Commit the field again to retry."],
			},
		}]);
	});

	it("a curated Base that was moved or deleted is named without the retry hint, under the N4 heading (N9)", async () => {
		const w = world([retag(ROLES)], { updated: [], skipped: [{ path: ROLES, reason: "missing" }] });
		vi.spyOn(console, "debug").mockImplementation(() => undefined);

		await applyFolderScopeChange(FROM, TO, w.deps);

		expect(w.notices).toEqual([{
			stepId: null,
			content: {
				head: "Folders changed, but a collection file could not be updated",
				lines: ["characters-by-role.base: the file was moved or deleted."],
			},
		}]);
	});

	it("a failed file next to a rewritten one keeps the step and its Undo", async () => {
		const w = world([retag(ROLES), retag(PLACES)], { updated: [updated(PLACES)], skipped: [{ path: ROLES, reason: "write failed: EACCES" }] });
		vi.spyOn(console, "debug").mockImplementation(() => undefined);

		const out = await applyFolderScopeChange(FROM, TO, w.deps);

		expect(out.stepId).toBe("u-1-0");
		expect(w.notices).toEqual([{
			stepId: "u-1-0",
			content: {
				head: "Folders changed, but a collection file could not be updated",
				lines: [
					"Updated 1 collection file to the new folders.",
					"characters-by-role.base: the file could not be written. Commit the field again to retry.",
				],
			},
		}]);
	});
});

describe("showFolderScopeNotice", () => {
	const N1: FolderScopeNotice = { stepId: "u-1-0", content: { head: "Folders changed", lines: ["Updated characters-by-role.base to the new folders."] } };
	const stepJournal = (): StepUndoJournal & { undo: ReturnType<typeof vi.fn> } =>
		({ undo: vi.fn(async () => ({ kind: "empty" }) as never), onUndoStack: () => true, subscribe: () => () => undefined });

	it("shows the content with no timeout and an Undo button that undoes the step only", () => {
		const journal = stepJournal();
		const n = showFolderScopeNotice(journal, N1, document);
		expect(n.timeout).toBe(0);
		expect(n.messageEl.querySelector(".sf-undo-notice-head")?.textContent).toBe("Folders changed");
		expect(Array.from(n.messageEl.querySelectorAll(".sf-undo-notice-line"), (e) => e.textContent)).toEqual(N1.content.lines);
		n.messageEl.querySelector("button")!.click();
		expect(journal.undo).toHaveBeenCalledWith({ expectTop: "u-1-0" });
	});

	it("with no step: the same text, no Undo button, still no timeout", () => {
		const n = showFolderScopeNotice(stepJournal(), { ...N1, stepId: null }, document);
		expect(n.timeout).toBe(0);
		expect(n.messageEl.querySelector("button")).toBeNull();
		expect(n.messageEl.querySelectorAll(".sf-undo-notice-line")).toHaveLength(1);
	});

	it("moves into the main window when Obsidian shows it in the settings window", () => {
		const settingsWindow = document.implementation.createHTMLDocument("settings");
		Notice._activeDocument = settingsWindow;
		const n = showFolderScopeNotice(stepJournal(), N1, document);
		expect(n.containerEl.ownerDocument).toBe(document);
		expect(settingsWindow.querySelector(".notice")).toBeNull();
	});
});

describe("folder change notice text", () => {
	it("is sentence case", async () => {
		const w = world([retag(ROLES), edited(FACTIONS), retag(PLACES)], {
			updated: [updated(ROLES)], skipped: [{ path: FACTIONS, reason: "edited" }, { path: PLACES, reason: "write failed" }],
		});
		vi.spyOn(console, "debug").mockImplementation(() => undefined);
		await applyFolderScopeChange(FROM, TO, w.deps);
		const c = w.notices[0]!.content;
		for (const s of [c.head, ...(c.lines ?? [])]) expect(sentenceCaseViolations(s, []), s).toEqual([]);
	});
});

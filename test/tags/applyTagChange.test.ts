/**
 * applyTagChange — the confirmed tag change as one explicit journal step (spec 011 T8.2, SDD Primary
 * Flow step 6, Error Handling; ADR-64, ADR-66; PRD F3-AC2, F3-AC3, F3-AC9, F4-AC2, F5-AC2, F6-AC1).
 *
 * Notes go through the real `renameNoteTags` on the in-memory rig (text-backed frontmatter) and the
 * real journal. The registry is the real `EntityTagRegistry` over an in-memory store. Story files and
 * catalog are the two injected writers (`executePlan` and `CatalogService.reresolve` have their own
 * tests); the fakes here hand a `managed` entry to the sink as those do.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockCachedMetadata, type TFile } from "../__mocks__/obsidian";
import { applyTagChange, type ApplyTagChangeDeps, type TagChangeChoice } from "tags/applyTagChange";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import type { InlineTagOccurrence, NoteTagOccurrences } from "tags/findTagOccurrences";
import type { StoryFileRetag, TagChangePlan } from "tags/planTagChange";
import type { CatalogRetagItem } from "catalog/CatalogService";
import type { InstallParams } from "artifacts/resolvePlaceholders";
import type { FolderScope } from "scoping/folderScope";
import type { ArtifactEntry, PlanItem } from "artifacts/artifactTypes";
import type { Entry, ManagedEntry, ManagedEntrySink, SettingEntry } from "undo/journalTypes";
import { createUndoJournal } from "undo/undoJournal";
import { installWriteRecorder } from "inspector/frontmatterWriter";
import { fakeStore } from "../undo/journalHarness";
import { note, rig, split, stopRigs, type Rig } from "./fixtures/renameRig";

const FROM = DEFAULT_ENTITY_TAGS.character;
const TO = "cast";
const NEXT: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: TO };
/** The folder scope in force (spec 015): the catalog re-resolves with it alongside the tags. */
const SCOPE: FolderScope = { included: ["Novels"], excluded: ["Meta"] };

afterEach(() => {
	stopRigs();
	vi.restoreAllMocks();
});

// --- fixtures ----------------------------------------------------------------

function registryOver(): { registry: EntityTagRegistry; saves: unknown[] } {
	let stored: unknown = {};
	const saves: unknown[] = [];
	const registry = new EntityTagRegistry({
		read: () => stored,
		save: async (o) => { stored = o; saves.push(o); },
	});
	return { registry, saves };
}

/** The inline occurrences of `#FROM` tokens in `text`, as the cache would report them. */
function inlineOf(text: string): InlineTagOccurrence[] {
	const out: InlineTagOccurrence[] = [];
	const re = new RegExp(`#${FROM}(/[\\w-]+)?(?![\\w/-])`, "g");
	for (const m of text.matchAll(re)) {
		out.push({ offset: m.index, end: m.index + m[0].length, tag: m[0], match: m[1] === undefined ? "exact" : "child" });
	}
	return out;
}

/** A note in the rig and its plan line. */
/**
 * A note on the rig and how the plan found it. `fallback` writes the `tags` key as an anchor, a form
 * the rename does not edit as text, so its frontmatter goes through processFrontMatter.
 */
function planned(r: Rig, path: string, fm: Record<string, unknown>, body: string, opts: { fallback?: boolean } = {}): NoteTagOccurrences {
	const text = opts.fallback === true ? note(fm, body).replace(/^tags:/m, "tags: &t") : note(fm, body);
	r.file(path, text);
	const inline = inlineOf(text);
	const inFrontmatter = Array.isArray(fm.tags) && fm.tags.some((t) => String(t).startsWith(FROM));
	return { path, inline, inFrontmatter, child: inline.some((o) => o.match === "child") };
}

function planOf(notes: NoteTagOccurrences[], extra: Partial<TagChangePlan> = {}): TagChangePlan {
	return { kind: "character", from: FROM, to: TO, notes, noteCount: notes.length, childCount: 0, mergeCount: 0, storyFiles: [], catalog: [], ownCollections: [], ...extra };
}

const ENTRY: ArtifactEntry = { id: "fileclasses/fc-character.md", set: "fileclasses", relPath: "fc-character.md", source: "", checksum: "sha256:x", placeholders: [] };
const storyFile = (path: string, action: StoryFileRetag["action"] = "retag"): StoryFileRetag => {
	const item: PlanItem = { entry: { ...ENTRY, id: path }, path, action };
	return { id: path, path, action, item };
};
const managed = (path: string, store: ManagedEntry["store"]): ManagedEntry => ({ kind: "managed", path, store, id: path, text: { before: "old", after: "new" }, record: { before: {}, after: {} } });

interface World {
	r: Rig;
	registry: EntityTagRegistry;
	deps: ApplyTagChangeDeps;
	/** Every call into the step, the registry and the writers, in order. */
	log: string[];
	recorded: Entry[];
	storyFiles: ReturnType<typeof vi.fn>;
	catalog: ReturnType<typeof vi.fn>;
}

function world(over: Partial<ApplyTagChangeDeps> = {}): World {
	const r = rig();
	const { registry } = registryOver();
	const log: string[] = [];
	const recorded: Entry[] = [];
	const journal = r.journal;
	const set = registry.set.bind(registry);
	vi.spyOn(registry, "set").mockImplementation(async (next) => { log.push("registry.set"); await set(next); });
	const begin = journal.beginStep.bind(journal);
	const record = journal.recordEntry.bind(journal);
	const commit = journal.commitStep.bind(journal);
	const discard = journal.discardStep.bind(journal);
	const stepJournal = {
		beginStep: vi.fn((o: Parameters<typeof begin>[0]) => { log.push("beginStep"); return begin(o); }),
		recordEntry: vi.fn((e: Entry) => { log.push(`record:${e.kind}`); recorded.push(e); record(e); }),
		commitStep: vi.fn(() => { log.push("commitStep"); return commit(); }),
		discardStep: vi.fn(() => { log.push("discardStep"); discard(); }),
	};
	const storyFiles = vi.fn(async (items: readonly PlanItem[], tags: Readonly<EntityTags>, sink: ManagedEntrySink) => {
		log.push(`storyFiles:${tags.character}`);
		const written = items.filter((i) => i.action === "retag").map((i) => i.path);
		for (const p of written) sink(managed(p, "artifacts"));
		return { written, skipped: items.filter((i) => i.action !== "retag").map((i) => ({ path: i.path, reason: "edited" })), failed: [] };
	});
	const catalog = vi.fn(async (items: readonly CatalogRetagItem[], params: InstallParams, sink: ManagedEntrySink) => {
		log.push(`catalog:${params.tags.character}`);
		const updated = items.filter((i) => i.action === "retag").map((i) => ({ viewId: i.viewId, path: i.path }));
		for (const u of updated) sink(managed(u.path, "views"));
		return { updated, skipped: items.filter((i) => i.action !== "retag").map((i) => ({ path: i.path, reason: "edited" })) };
	});
	const deps: ApplyTagChangeDeps = { app: r.app, registry, journal: stepJournal, storyFiles, catalog: { reresolve: catalog }, folderScope: SCOPE, ...over };
	return { r, registry, deps, log, recorded, storyFiles, catalog };
}

const apply = (w: World, plan: TagChangePlan, choice: TagChangeChoice = "rename", progress?: (d: number, t: number) => void) =>
	applyTagChange(plan, choice, w.deps, progress);

const A = "20 Characters/Mara.md";
const B = "20 Characters/Tom.md";

// --- order (ADR-66) ----------------------------------------------------------

describe("applyTagChange — order: step, setting, story files, catalog, notes, commit", () => {
	// A note's entries are recorded right after its writes, so `record:tokens` marks where the notes ran.
	it("begins the step, saves the setting first, then story files, catalog, notes, and commits once", async () => {
		const w = world();
		const n = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");

		await apply(w, planOf([n], { storyFiles: [storyFile("Meta/fc.md")], catalog: [{ viewId: "v1", path: "Meta/c.base", action: "retag" }] }));

		expect(w.log).toEqual([
			"beginStep", "registry.set", "record:setting",
			`storyFiles:${TO}`, "record:managed",
			`catalog:${TO}`, "record:managed",
			"record:tokens",
			"commitStep",
		]);
	});

	it("re-resolves the catalog with the saved tags and the folder scope in force (spec 015)", async () => {
		const w = world();
		await apply(w, planOf([], { catalog: [{ viewId: "v1", path: "Meta/c.base", action: "retag" }] }), "setting-only");
		expect(w.catalog.mock.calls[0]![1]).toEqual({ tags: NEXT, folders: SCOPE });
	});

	it("labels the step as a retag with the skip-changed policy", async () => {
		const w = world();
		await apply(w, planOf([]), "setting-only");
		expect(w.deps.journal.beginStep).toHaveBeenCalledWith({ policy: "skip-changed", label: { kind: "retag", entityKind: "character", from: FROM, to: TO } });
	});

	it("records the setting entry with the tags before and after", async () => {
		const w = world();
		await apply(w, planOf([]), "setting-only");
		const setting: SettingEntry = { kind: "setting", key: "entityTags", before: DEFAULT_ENTITY_TAGS, after: NEXT };
		expect(w.recorded).toEqual([setting]);
		expect(w.registry.current()).toEqual(NEXT);
	});

	it("pushes one step holding every entry, and returns its id", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");
		const b = planned(w.r, B, {}, "See #canon/character/villain.\n");

		const outcome = await apply(w, planOf([a, b], { storyFiles: [storyFile("Meta/fc.md")] }));

		const top = w.r.journal.peek().undo;
		expect(outcome.stepId).toBe(top?.id);
		expect(w.deps.journal.commitStep).toHaveBeenCalledTimes(1);
		expect(w.recorded.map((e) => e.kind)).toEqual(["setting", "managed", "tokens", "tokens"]);
	});

	it("refuses a plan whose old tag is no longer the tag in force, before anything is written", async () => {
		const w = world();
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, character: "people" });
		w.log.length = 0;
		await expect(apply(w, planOf([]))).rejects.toThrow(/not the current/);
		expect(w.log).toEqual([]);
	});
});

// --- choices -----------------------------------------------------------------

describe("applyTagChange — rename and setting-only", () => {
	it("rename: every planned note is renamed in its tags property and inline, children too", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM, "other"] }, "Hi #canon/character and #canon/character/villain.\n");

		const outcome = await apply(w, planOf([a]));

		expect(outcome.renamed).toEqual([A]);
		const after = split(w.r.text(A)!);
		expect(after.fm.tags).toEqual([TO, "other"]);
		expect(after.body).toBe("Hi #cast and #cast/villain.\n");
		expect(outcome.stillCarry).toBe(0);
	});

	it("setting-only: no note is touched, and the outcome counts the notes that still carry the old tag", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");
		const b = planned(w.r, B, {}, "Hi #canon/character.\n");
		const before = [w.r.text(A), w.r.text(B)];

		const outcome = await apply(w, planOf([a, b]), "setting-only");

		expect([w.r.text(A), w.r.text(B)]).toEqual(before);
		expect(vi.mocked(w.r.app.vault.process)).not.toHaveBeenCalled();
		expect(outcome).toMatchObject({ choice: "setting-only", renamed: [], stillCarry: 2 });
		expect(w.registry.current()).toEqual(NEXT);
	});

	it("setting-only still rewrites the story files and catalog collections (F4-AC2, F5-AC2)", async () => {
		const w = world();
		const outcome = await apply(w, planOf([], { storyFiles: [storyFile("Meta/fc.md")], catalog: [{ viewId: "v1", path: "Meta/c.base", action: "retag" }] }), "setting-only");
		expect(outcome.storyFiles.written).toEqual(["Meta/fc.md"]);
		expect(outcome.catalog.updated).toEqual([{ viewId: "v1", path: "Meta/c.base" }]);
		expect(w.recorded.map((e) => e.kind)).toEqual(["setting", "managed", "managed"]);
	});

	it("passes every planned story file and catalog item, so edited ones are reported kept", async () => {
		const w = world();
		const items = [storyFile("Meta/a.md"), storyFile("Meta/b.md", "skip-edited")];
		const cat: CatalogRetagItem[] = [{ viewId: "v1", path: "c1", action: "skip-edited" }];

		const outcome = await apply(w, planOf([], { storyFiles: items, catalog: cat }));

		expect(w.storyFiles.mock.calls[0]![0]).toEqual(items.map((i) => i.item));
		expect(w.catalog.mock.calls[0]![0]).toEqual(cat);
		expect(outcome.storyFiles.skipped).toEqual([{ path: "Meta/b.md", reason: "edited" }]);
		expect(outcome.catalog.skipped).toEqual([{ path: "c1", reason: "edited" }]);
	});
});

describe("applyTagChange — remaining: the setting already uses the new tag (T8.4, D2)", () => {
	it("renames the notes and rewrites story files and catalog, without saving or recording the setting", async () => {
		const w = world();
		await w.registry.set(NEXT);
		w.log.length = 0;
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");

		const outcome = await apply(w, planOf([a], { remaining: true, storyFiles: [storyFile("Meta/fc.md")] }));

		expect(w.log).toEqual(["beginStep", `storyFiles:${TO}`, "record:managed", `catalog:${TO}`, "record:tokens", "commitStep"]);
		expect(outcome).toMatchObject({ renamed: [A], from: FROM, to: TO, stillCarry: 0 });
		expect(split(w.r.text(A)!).fm.tags).toEqual([TO]);
	});

	it("refuses a remaining plan whose new tag is not the tag in force, before anything is written", async () => {
		const w = world();
		await expect(apply(w, planOf([], { remaining: true }))).rejects.toThrow(/not the current/);
		expect(w.log).toEqual([]);
	});
});

// --- progress (F3-AC9) -------------------------------------------------------

describe("applyTagChange — progress", () => {
	it("reports progress at the start, at least every 10 notes, and at the end", async () => {
		const w = world();
		const notes = Array.from({ length: 25 }, (_, i) => planned(w.r, `N/${i}.md`, {}, "Hi #canon/character.\n"));
		const progress = vi.fn();

		await apply(w, planOf(notes), "rename", progress);

		const calls = progress.mock.calls.map(([d, t]) => `${d}/${t}`);
		expect(calls[0]).toBe("0/25");
		expect(calls.at(-1)).toBe("25/25");
		const done = progress.mock.calls.map(([d]) => d as number);
		for (let i = 1; i < done.length; i++) expect(done[i]! - done[i - 1]!).toBeLessThanOrEqual(10);
	});

	it("a progress callback that throws does not stop the rename", async () => {
		const w = world();
		const a = planned(w.r, A, {}, "Hi #canon/character.\n");
		const outcome = await apply(w, planOf([a]), "rename", () => { throw new Error("modal gone"); });
		expect(outcome.renamed).toEqual([A]);
		expect(w.deps.journal.commitStep).toHaveBeenCalledTimes(1);
	});
});

// --- per-item failures -------------------------------------------------------

describe("applyTagChange — per-item failures go to lists, the step continues", () => {
	it("a note that changed since planning is skipped with its reason and message; the others are renamed", async () => {
		const w = world();
		const a = planned(w.r, A, {}, "Hi #canon/character.\n");
		const b = planned(w.r, B, {}, "Hi #canon/character.\n");
		w.r.vault.files.set(A, "Rewritten entirely, Hi #canon/character.\n");

		const outcome = await apply(w, planOf([a, b]));

		expect(outcome.renamed).toEqual([B]);
		expect(outcome.skipped).toEqual([{ path: A, reason: "changed", message: "changed while renaming" }]);
		expect(outcome.stillCarry).toBe(1);
		expect(w.recorded.filter((e) => e.kind === "tokens").map((e) => "path" in e && e.path)).toEqual([B]);
	});

	it("a note whose file is gone is skipped as missing", async () => {
		const w = world();
		const a = planned(w.r, A, {}, "Hi #canon/character.\n");
		w.r.vault.files.delete(A);

		const outcome = await apply(w, planOf([a]));

		expect(outcome.skipped).toEqual([{ path: A, reason: "missing", message: "no longer at this path" }]);
	});

	it("a half-renamed note is named on its own and records nothing (undo cannot reach it)", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");
		const read = vi.mocked(w.r.app.vault.read);
		read.mockImplementation(async (f: TFile) => { throw new Error(`EBUSY ${f.path}`); });

		const outcome = await apply(w, planOf([a]));

		expect(outcome.halfRenamed).toEqual([{ path: A, reason: "half-renamed", message: expect.stringMatching(/half-renamed/) }]);
		expect(outcome.skipped).toEqual([]);
		expect(outcome.renamed).toEqual([]);
		expect(w.recorded.map((e) => e.kind)).toEqual(["setting"]);
	});

	it("a stale cache no longer leaves the tags Property behind: the text is renamed", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n");
		vi.mocked(w.r.app.metadataCache.getFileCache).mockImplementation(() => createMockCachedMetadata({ frontmatter: {} }));

		const outcome = await apply(w, planOf([a]));

		expect(outcome.renamed).toEqual([A]);
		expect(outcome.tagsPropertyNotUpdated).toEqual([]);
		expect(w.r.text(A)).toContain(`tags:\n  - ${TO}\n`);
	});

	it("a fallback-form note planned in frontmatter that comes back without a field entry is named (stale cache)", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "Hi #canon/character.\n", { fallback: true });
		vi.mocked(w.r.app.metadataCache.getFileCache).mockImplementation(() => createMockCachedMetadata({ frontmatter: {} }));

		const outcome = await apply(w, planOf([a]));

		expect(outcome.renamed).toEqual([A]);
		expect(outcome.tagsPropertyNotUpdated).toEqual([A]);
		expect(outcome.stillCarry).toBe(1);
	});

	it("a fallback-form note planned in frontmatter only that comes back unchanged is named too", async () => {
		const w = world();
		const a = planned(w.r, A, { tags: [FROM] }, "No inline tag.\n", { fallback: true });
		vi.mocked(w.r.app.metadataCache.getFileCache).mockImplementation(() => createMockCachedMetadata({ frontmatter: {} }));

		const outcome = await apply(w, planOf([a]));

		expect(outcome.renamed).toEqual([]);
		expect(outcome.tagsPropertyNotUpdated).toEqual([A]);
	});

	it("story files that fail stay out of the step and are reported failed", async () => {
		const w = world({
			storyFiles: async () => ({ written: [], skipped: [], failed: [{ path: "Meta/fc.md", reason: "Not updated: could not write" }] }),
		});
		const outcome = await apply(w, planOf([], { storyFiles: [storyFile("Meta/fc.md")] }));
		expect(outcome.storyFiles.failed).toEqual([{ path: "Meta/fc.md", reason: "Not updated: could not write" }]);
		expect(w.recorded.map((e) => e.kind)).toEqual(["setting"]);
	});
});

// --- interruption (SDD Error Handling) ---------------------------------------

describe("applyTagChange — an exception mid-way keeps the setting and leaves no partial step", () => {
	it("discards the step, never commits it, and keeps the saved setting", async () => {
		const w = world({ catalog: { reresolve: async () => { throw new Error("boom"); } } });
		const a = planned(w.r, A, {}, "Hi #canon/character.\n");
		const beforeTop = w.r.journal.peek().undo;

		await expect(apply(w, planOf([a]))).rejects.toThrow("boom");

		expect(w.deps.journal.discardStep).toHaveBeenCalledTimes(1);
		expect(w.deps.journal.commitStep).not.toHaveBeenCalled();
		expect(w.r.journal.peek().undo).toEqual(beforeTop);
		expect(w.registry.current()).toEqual(NEXT);
		expect(w.r.text(A)).toBe("Hi #canon/character.\n");
	});

	it("a setting save that fails discards the step and writes nothing else", async () => {
		const w = world();
		vi.mocked(w.registry.set).mockRejectedValueOnce(new Error("disk full"));

		await expect(apply(w, planOf([], { storyFiles: [storyFile("Meta/fc.md")] }))).rejects.toThrow("disk full");

		expect(w.storyFiles).not.toHaveBeenCalled();
		expect(w.deps.journal.discardStep).toHaveBeenCalledTimes(1);
		expect(w.registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
	});

	it("undo is refused while the step is open", async () => {
		const w = world();
		const a = planned(w.r, A, {}, "Hi #canon/character.\n");
		let during: string | undefined;
		w.deps = { ...w.deps, catalog: { reresolve: async () => { during = (await w.r.journal.undo()).kind; return { updated: [], skipped: [] }; } } };

		await apply(w, planOf([a]));

		expect(during).toBe("busy");
	});
});

// --- undo of the whole step (F6-AC1) -----------------------------------------

describe("applyTagChange — undo returns notes and setting to their state before", () => {
	it("one undo reverts every renamed note and the setting", async () => {
		const r = rig();
		stopRigs(); // keep the rig's vault, replace its journal with one that can apply setting entries
		const { registry } = registryOver();
		let restore: ReturnType<typeof installWriteRecorder>["restore"] | null = null;
		const journal = createUndoJournal({
			app: r.app, store: fakeStore(), persist: () => true, notify: () => undefined, now: () => 2_000, restore: () => restore!,
			targets: { entityTags: registry, folderScope: { current: () => ({ included: [], excluded: [] }), set: () => Promise.reject(new Error("unused")) }, managed: { artifacts: unusedTarget(), views: unusedTarget() } },
		});
		const handle = installWriteRecorder(r.app, journal);
		restore = handle.restore;
		const a = planned(r, A, { tags: [FROM] }, "Hi #canon/character.\n");
		const b = planned(r, B, {}, "And #canon/character/villain.\n");
		const before = [r.text(A), r.text(B)];
		const deps: ApplyTagChangeDeps = {
			app: r.app, registry, journal,
			storyFiles: async () => ({ written: [], skipped: [], failed: [] }),
			catalog: { reresolve: async () => ({ updated: [], skipped: [] }) },
			folderScope: SCOPE,
		};

		const outcome = await applyTagChange(planOf([a, b]), "rename", deps);
		const undone = await journal.undo({ expectTop: outcome.stepId! });

		expect(undone.kind).toBe("applied");
		expect([r.text(A), r.text(B)]).toEqual(before);
		expect(registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
		handle.uninstall();
		journal.dispose();
	});
});

function unusedTarget() {
	return {
		get: async () => undefined,
		set: async () => { throw new Error("unused"); },
		delete: async () => undefined,
		checksumOf: () => null,
	};
}

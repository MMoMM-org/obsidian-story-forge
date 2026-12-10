/**
 * Spec 011 — a confirmed tag change end to end over the real story files and a real catalog install.
 *
 * Everything on the way is real: `wireTagChanges` (planTagChange, applyTagChange, renameNoteTags,
 * executePlan over the REAL bundled artifact index, CatalogService.reresolve), the undo journal with the
 * production record targets, `wireStoryFiles` (the status the Scope tab and the Library hint read)
 * and the settings tab that draws both. Only Obsidian is the mock: the in-memory vault with
 * text-backed frontmatter (`renameRig`), a metadata cache read from the same text, and — for
 * F4-AC3 — a `vault.process` that refuses one locked file.
 *
 * @ref PRD/F4-AC3 (a story file that could not be rewritten stays a pending update)
 * @ref PRD/F6-AC1 (one undo restores notes, setting, story files and catalog collections)
 * @ref PRD/F6-AC3 (redo applies the whole step again)
 * @ref SDD/Runtime View — Primary Flow step 6, Error Handling
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { createMockCachedMetadata, createMockTagCache, type TagCache, type TFile } from "../__mocks__/obsidian";
import { implOf } from "../mockImpl";
import { artifactIndex } from "artifacts/artifactIndex";
import { ArtifactStore } from "artifacts/ArtifactStore";
import { ARTIFACT_SETS, type ArtifactFileRead, type ArtifactFolders } from "artifacts/artifactTypes";
import { executePlan } from "artifacts/executePlan";
import { planSetup, targetPathOf } from "artifacts/planSetup";
import { resolvePlaceholders } from "artifacts/resolvePlaceholders";
import { wireStoryFiles } from "artifacts/storyFilesWiring";
import { CatalogService } from "catalog/CatalogService";
import type { BasesCatalogEntry } from "catalog/catalogTypes";
import { computeChecksum } from "consent/checksum";
import type { ConsentGate } from "consent/ConsentGate";
import type { ViewImporter } from "import/ViewImporter";
import { installWriteRecorder } from "inspector/frontmatterWriter";
import { SettingsTab } from "settings/SettingsTab";
import { createDataFile } from "store/dataFileQueue";
import { ViewStore } from "store/ViewStore";
import type { TagChangeChoice } from "tags/applyTagChange";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { wireTagChanges } from "tags/wireTagChanges";
import { DEFAULT_SETTINGS, type PluginSettings } from "types/index";
import { createUndoJournal } from "undo/undoJournal";
import { artifactRecordTarget, viewRecordTarget } from "undo/undoTargets";
import { readExisting } from "vault/managedFileWriter";
import { fakeStore } from "../undo/journalHarness";
import { note, rig, split, stopRigs } from "../tags/fixtures/renameRig";
import { openLibraryPage, openRoot } from "../helpers/settingsPages";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";

const FROM = DEFAULT_ENTITY_TAGS.character;
const TO = "cast";
const VERSION = "0.2.2";
const CURATED = "00 Meta/Bases";
const BASE_SRC = 'filters: file.hasTag("{{sf:tag.character}}")\nviews:\n  - type: table\n    name: Cast\n';
const BASE_PATH = `${CURATED}/cast.base`;
const MARA = "20 Characters/Mara.md";
const TOM = "20 Characters/Tom.md";
/** The character FileClass, one of the story files that use the character tag. */
const FC_CHARACTER = artifactIndex.entries.find((e) => e.id === "fileclass/fc-character")!;

/** Every world built by the running test; torn down in `afterEach` even when an assertion fails. */
const worlds: Array<{ stop: () => void }> = [];

afterEach(() => {
	for (const w of worlds.splice(0)) w.stop();
	stopRigs();
	vi.restoreAllMocks();
	document.body.innerHTML = "";
});

/** Every inline `#FROM` (and child) token in `text`, as Obsidian's cache reports it. */
function inlineTags(text: string): TagCache[] {
	const re = new RegExp(`#${FROM}(/[\\w-]+)?(?![\\w/-])`, "g");
	return [...text.matchAll(re)].map((m) => createMockTagCache(m[0], m.index));
}

async function world(choice: TagChangeChoice) {
	const r = rig();
	stopRigs(); // keep the rig's vault; the journal below applies setting and managed entries
	let data: unknown = {};
	const dataFile = createDataFile({ load: async () => structuredClone(data), save: async (d: unknown) => { data = structuredClone(d); } });
	const artifactStore = new ArtifactStore(dataFile);
	await artifactStore.load();
	const viewStore = new ViewStore(dataFile);
	let stored: unknown = {};
	const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	let restore: ReturnType<typeof installWriteRecorder>["restore"] | null = null;
	const journal = createUndoJournal({
		app: r.app, store: fakeStore(), persist: () => true, notify: () => undefined, restore: () => restore!,
		targets: { entityTags: registry, folderScope: { current: () => ({ included: [], excluded: [] }), set: () => Promise.reject(new Error("unused")) }, managed: { artifacts: artifactRecordTarget(artifactStore), views: viewRecordTarget(viewStore) } },
	});
	const handle = installWriteRecorder(r.app, journal);
	restore = handle.restore;
	const settings: PluginSettings = { ...DEFAULT_SETTINGS, dismissedHints: [] };
	const folders = (): ArtifactFolders =>
		({ fileClassesFolder: settings.fileClassesFolder, templatesFolder: settings.templatesFolder, schemaFolder: settings.schemaFolder });
	const storyFiles = wireStoryFiles({
		app: r.app, settings: () => settings,
		saveSettings: async (patch) => { Object.assign(settings, patch); },
		setScope: async () => undefined,
		dismissHint: (id) => { settings.dismissedHints = [...settings.dismissedHints, id]; },
		store: artifactStore, index: artifactIndex, pluginVersion: VERSION, tags: () => registry.current(),
	});
	const entry: BasesCatalogEntry = { id: "cast", name: "Cast", engine: "bases", source: BASE_SRC, checksum: await computeChecksum(BASE_SRC) };
	const gate = {} as ConsentGate; // a Bases install asks for no consent
	const catalog = (): CatalogService => new CatalogService(
		{ version: "1", entries: [entry] },
		{ app: r.app, gate, store: viewStore, curatedBasesFolder: CURATED, tags: () => registry.current() },
	);
	const service = wireTagChanges({
		app: r.app, registry, journal, artifactStore, artifactIndex, viewStore, folders, folderScope: () => DEFAULT_FOLDER_SCOPE, pluginVersion: VERSION, catalog,
		confirm: async () => choice,
	});
	vi.mocked(r.app.vault.getMarkdownFiles).mockImplementation(() =>
		[...r.vault.files.keys()].filter((p) => p.endsWith(".md")).map((p) => r.app.vault.getFileByPath(p)!));
	vi.mocked(r.app.metadataCache.getFileCache).mockImplementation((file: TFile) => {
		const text = r.vault.files.get(file.path);
		if (text === undefined) return null;
		let frontmatter: Record<string, unknown> = {};
		try { frontmatter = split(text).fm; } catch { /* a template's header need not be YAML */ }
		return createMockCachedMetadata({ frontmatter, tags: inlineTags(text) });
	});
	let stopped = false;
	const stop = (): void => {
		if (stopped) return;
		stopped = true;
		handle.uninstall();
		journal.dispose();
	};
	const w = { r, service, registry, journal, artifactStore, viewStore, settings, folders, storyFiles, catalog, stop };
	worlds.push(w);
	return w;
}
type World = Awaited<ReturnType<typeof world>>;

async function readArtifact(w: World, path: string): Promise<ArtifactFileRead> {
	const found = await readExisting(w.r.app, path, "Not read");
	if ("refusal" in found) return { kind: "unreadable", reason: found.refusal };
	if ("absent" in found) return { kind: "absent" };
	return { kind: "content", text: found.content };
}

/** What the Set up story files dialog's confirm does: plan every set with the tags in force, then write. */
async function setUpStoryFiles(w: World) {
	const values = { folders: w.folders(), tags: w.registry.current() };
	const items = await planSetup(artifactIndex, w.artifactStore.all(), (p) => readArtifact(w, p), values, ARTIFACT_SETS);
	return executePlan(items, values, { app: w.r.app, store: w.artifactStore, pluginVersion: VERSION });
}

/** The whole persisted world: every vault file's bytes, the story-file and collection records, the tags. */
async function snapshot(w: World) {
	return {
		files: Object.fromEntries([...w.r.vault.files].sort(([a], [b]) => a.localeCompare(b))),
		records: structuredClone(w.artifactStore.all()),
		views: structuredClone(await w.viewStore.getViews()),
		tags: { ...w.registry.current() },
	};
}

/**
 * The settings tab over the real story-files wiring, drawn and attached. Its collection list gets an
 * empty store: the hint and the status line read only the story-files wiring.
 */
async function settingsTab(w: World): Promise<SettingsTab> {
	const plugin = {
		app: w.r.app,
		manifest: { id: "story-forge", name: "Story Forge", version: VERSION, minAppVersion: "1.12.7" },
		settings: w.settings,
		saveSettings: vi.fn(async () => {}),
		entityTags: w.registry,
	};
	const none = { setPersistence: async () => {}, clear: async () => {} };
	const tab = new SettingsTab(
		w.r.app, plugin as never, new ViewStore({ load: async () => ({ views: {} }), save: async () => {} }), {} as ConsentGate, {} as ViewImporter,
		() => {}, () => {}, none, { storyFiles: w.storyFiles },
	);
	document.body.appendChild(tab.containerEl);
	return tab;
}

/** Two notes on the character tag, the story files set up and the catalog collection installed. */
async function populated(choice: TagChangeChoice): Promise<World> {
	const w = await world(choice);
	w.r.file(MARA, note({ tags: [FROM, "pov"] }, `Mara, #${FROM}.\n`));
	w.r.file(TOM, note({}, `Tom is #${FROM}/villain.\n`));
	const setUp = await setUpStoryFiles(w);
	expect(setUp.failed).toEqual([]);
	expect((await w.catalog().install("cast")).ok).toBe(true);
	return w;
}

describe("F4-AC3 — a story file that could not be rewritten stays a pending update", () => {
	it("counts in the Story files status line and the Library page hint, and Set up story files writes it with the new tag", async () => {
		const w = await populated("setting-only");
		const locked = targetPathOf(FC_CHARACTER, w.folders());
		const process = implOf(vi.mocked(w.r.app.vault.process))!;
		vi.mocked(w.r.app.vault.process).mockImplementation(async (file: TFile, fn: (data: string) => string) => {
			if (file.path === locked) throw new Error("EBUSY: locked by sync");
			return process(file, fn);
		});

		const result = await w.service.request("character", TO, "entity-tags");

		expect(result.status).toBe("done");
		const outcome = result.status === "done" ? result.outcome : null;
		expect(outcome?.storyFiles.failed.map((f) => f.path)).toEqual([locked]);
		expect(outcome?.storyFiles.written.length).toBeGreaterThan(0);
		expect(w.r.text(locked)).toContain(FROM);
		vi.mocked(w.r.app.vault.process).mockImplementation(process); // the lock is released

		const status = await w.storyFiles.getStatus();
		expect(status).toMatchObject({ kind: "actions", updates: 1, retags: 1, short: "1 update available" });
		expect(status.retagChanges).toEqual([{ kind: "character", from: FROM, to: TO }]);

		const tab = await settingsTab(w);
		const root = await openRoot(tab);
		await vi.waitFor(() =>
			expect(root.querySelector('[data-setting-name="Set up story files"] .sf-story-status')?.textContent).toBe(status.line));
		const library = await openLibraryPage(tab);
		await vi.waitFor(() => expect(library.querySelector(".sf-story-nudge")).not.toBeNull());
		const hint = library.querySelector<HTMLElement>(".sf-story-nudge");
		expect(hint?.querySelector("b")?.textContent).toBe("1 story file update available.");
		expect(hint?.querySelector(".sf-story-nudge-text")?.textContent).toBe(
			"1 story file update available. Your entity tags changed, and these files still use the old tags. Files you edited are left as they are.",
		);

		const again = await setUpStoryFiles(w);

		expect(again.written).toEqual([locked]);
		expect(w.r.text(locked)).toBe(resolvePlaceholders(FC_CHARACTER.source, { folders: w.folders(), tags: w.registry.current() }));
		expect(w.r.text(locked)).not.toContain(FROM);
		expect((await w.storyFiles.getStatus()).kind).toBe("up-to-date");
	});
});

describe("F6-AC1, F6-AC3 — the rename is one step: undo restores everything, redo applies it again", () => {
	async function renamed() {
		const w = await populated("rename");
		const before = await snapshot(w);
		const result = await w.service.request("character", TO, "entity-tags");
		expect(result.status).toBe("done");
		const outcome = result.status === "done" ? result.outcome : null;
		// The single step holds notes, the setting, story files and the catalog collection.
		expect(outcome?.renamed).toEqual([MARA, TOM]);
		expect(outcome?.storyFiles.written).toContain(targetPathOf(FC_CHARACTER, w.folders()));
		expect(outcome?.storyFiles.failed).toEqual([]);
		expect(outcome?.catalog.updated.map((u) => u.path)).toEqual([BASE_PATH]);
		expect(w.journal.peek().undo?.id).toBe(outcome?.stepId);
		const after = await snapshot(w);
		expect(after.tags.character).toBe(TO);
		expect(after.files[BASE_PATH]).toContain(`"${TO}"`);
		expect(after.files[MARA]).toBe(note({ tags: [TO, "pov"] }, `Mara, #${TO}.\n`));
		return { w, before, after, stepId: outcome!.stepId! };
	}

	it("F6-AC1: one undo returns every note, the setting, the story files and the collection to before", async () => {
		const { w, before, stepId } = await renamed();
		const changed = Object.keys(before.files).filter((p) => w.r.text(p) !== before.files[p]);
		expect(changed.length).toBeGreaterThan(3); // notes, story files and the .base all changed

		const undone = await w.journal.undo({ expectTop: stepId });

		expect(undone.kind).toBe("applied");
		expect(await snapshot(w)).toEqual(before);
		expect(w.journal.peek().redo?.id).toBe(stepId);
	});

	it("F6-AC3: redo applies the whole step again, byte for byte the state after the rename", async () => {
		const { w, after, stepId } = await renamed();
		expect((await w.journal.undo({ expectTop: stepId })).kind).toBe("applied");

		const redone = await w.journal.redo();

		expect(redone.kind).toBe("applied");
		expect(await snapshot(w)).toEqual(after);
		expect(w.journal.peek().undo?.id).toBe(stepId);
	});
});

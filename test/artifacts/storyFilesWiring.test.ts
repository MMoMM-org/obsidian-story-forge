/**
 * T3.3 – storyFilesWiring: the one place that maps the plugin settings to the story files
 * dialog and the read-only status (spec 010, S1, S1c, S7; ADR-42).
 *
 * The dialog and the status reader are module doubles here: this file proves only the mapping
 * (which settings, which store calls, which command). The dialog itself is covered by
 * StoryFilesModal.test.ts, the command end to end by main.storyFiles.test.ts.
 *
 * @ref PRD/F2.2 (command), F2.4 (button), F3.2 (folders saved)
 */

import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App } from "obsidian";
import type { StoryFilesDeps } from "../../src/artifacts/StoryFilesModal";
import type { ArtifactIndex, TagChange } from "../../src/artifacts/artifactTypes";
import type { PendingRetags } from "../../src/artifacts/storyFilesWiring";
import type { ArtifactStore } from "../../src/artifacts/ArtifactStore";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";

const doubles = vi.hoisted(() => ({
	opened: [] as StoryFilesDeps[],
	modals: [] as { setCloseCallback: Mock }[],
	statusCalls: [] as unknown[][],
}));

vi.mock("artifacts/StoryFilesModal", () => ({
	openStoryFiles: (deps: StoryFilesDeps) => {
		doubles.opened.push(deps);
		const modal = { setCloseCallback: vi.fn(function (this: unknown) { return this; }) };
		doubles.modals.push(modal);
		return modal;
	},
}));

vi.mock("artifacts/storyFilesStatus", () => ({
	readStoryFilesStatus: (...args: unknown[]) => {
		doubles.statusCalls.push(args);
		return Promise.resolve({ kind: "none" });
	},
}));

const { wireStoryFiles, STORY_FILES_COMMAND_ID, STORY_FILES_HINT_ID, storyFilesUpdatesHintId } = await import("../../src/artifacts/storyFilesWiring");

const index: ArtifactIndex = { version: "1", entries: [] };
/** The pending retags a status reports (spec 011, T4.4): none, or these tag changes. */
const NOTHING: PendingRetags = { retags: 0, retagChanges: [] };
const pending = (...retagChanges: TagChange[]): PendingRetags => ({ retags: retagChanges.length, retagChanges });
const CAST: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "cast" };
const TO_CAST: TagChange = { kind: "character", from: DEFAULT_ENTITY_TAGS.character, to: "cast" };
const BACK_FROM_CAST: TagChange = { kind: "character", from: "cast", to: DEFAULT_ENTITY_TAGS.character };
const records = { "00 Meta/FileClasses/fc-a.md": { path: "00 Meta/FileClasses/fc-a.md" } };
const store = { all: () => records } as unknown as ArtifactStore;

function setup(overrides: Partial<PluginSettings> = {}) {
	let settings: PluginSettings = { ...DEFAULT_SETTINGS, ...overrides };
	const saveSettings = vi.fn(async (patch: Partial<PluginSettings>) => { settings = { ...settings, ...patch }; });
	const setScope = vi.fn(async (_patch: { readonly excluded: readonly string[] }) => {});
	const dismissHint = vi.fn((_id: string) => {});
	let tags: EntityTags = { ...DEFAULT_ENTITY_TAGS };
	const app = new App();
	const wiring = wireStoryFiles({
		app,
		settings: () => settings,
		saveSettings,
		setScope,
		dismissHint,
		store,
		index,
		pluginVersion: "0.2.0",
		tags: () => tags,
	});
	return {
		wiring, app, saveSettings, setScope, dismissHint,
		set: (p: Partial<PluginSettings>) => { settings = { ...settings, ...p }; },
		setTags: (t: EntityTags) => { tags = t; },
	};
}

beforeEach(() => {
	doubles.opened.length = 0;
	doubles.modals.length = 0;
	doubles.statusCalls.length = 0;
});

describe("wireStoryFiles — the command (S1c)", () => {
	it("is set-up-story-files, named Set up story files, with no default hotkey", () => {
		const { wiring } = setup();
		expect(STORY_FILES_COMMAND_ID).toBe("set-up-story-files");
		expect(wiring.command.id).toBe("set-up-story-files");
		expect(wiring.command.name).toBe("Set up story files");
		expect("hotkeys" in wiring.command).toBe(false);
	});

	it("opens the dialog", () => {
		const { wiring } = setup();
		wiring.command.callback();
		expect(doubles.opened).toHaveLength(1);
	});
});

describe("wireStoryFiles — the dialog's dependencies", () => {
	it("reads the current settings each time (no snapshot)", () => {
		const { wiring, set } = setup();
		wiring.open();
		set({ templatesFolder: "Story/Templates" });
		expect(doubles.opened[0]!.settings().templatesFolder).toBe("Story/Templates");
	});

	it("passes the artifact store, index and plugin version", () => {
		const { wiring, app } = setup();
		wiring.open();
		const deps = doubles.opened[0]!;
		expect(deps.app).toBe(app);
		expect(deps.store).toBe(store);
		expect(deps.index).toBe(index);
		expect(deps.pluginVersion).toBe("0.2.0");
	});

	it("reads the current entity tags each time (spec 011: setup writes with the tags in force)", () => {
		const { wiring, setTags } = setup();
		wiring.open();
		setTags({ ...DEFAULT_ENTITY_TAGS, character: "people" });
		expect(doubles.opened[0]!.tags().character).toBe("people");
	});

	it("saves the four folders as settings", async () => {
		const { wiring, saveSettings } = setup();
		wiring.open();
		const folders = { fileClassesFolder: "A", templatesFolder: "B", schemaFolder: "C", sectionsFolder: "D" };
		await doubles.opened[0]!.saveFolders(folders);
		expect(saveSettings).toHaveBeenCalledWith(folders);
	});

	it("adds a folder to the Scope tab's excluded folders through the collection store", async () => {
		const { wiring, setScope } = setup({ excludedFolders: ["00 Meta"] });
		wiring.open();
		await doubles.opened[0]!.addExcludedFolder("Story/Templates");
		expect(setScope).toHaveBeenCalledWith({ excluded: ["00 Meta", "Story/Templates"] });
	});

	it("does not add a folder that is already excluded", async () => {
		const { wiring, setScope } = setup({ excludedFolders: ["00 Meta", "Story"] });
		wiring.open();
		await doubles.opened[0]!.addExcludedFolder("Story");
		expect(setScope).not.toHaveBeenCalled();
	});

	it("runs onClose when the dialog closes, through Modal.setCloseCallback", () => {
		const { wiring } = setup();
		const onClose = vi.fn();
		wiring.open(onClose);
		const cb = doubles.modals[0]!.setCloseCallback.mock.calls[0]?.[0] as (() => void) | undefined;
		expect(onClose).not.toHaveBeenCalled();
		cb?.();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("sets no close callback when none is asked for", () => {
		const { wiring } = setup();
		wiring.open();
		expect(doubles.modals[0]!.setCloseCallback).not.toHaveBeenCalled();
	});
});

describe("wireStoryFiles — the status (one settings → folders mapping)", () => {
	it("reads the status with the current four folders, the current tags and the store's records", async () => {
		const { wiring, set, setTags, app } = setup();
		set({ fileClassesFolder: "F", templatesFolder: "T", schemaFolder: "S", sectionsFolder: "X" });
		const tags = { ...DEFAULT_ENTITY_TAGS, scene: "beat" };
		setTags(tags);
		await wiring.getStatus();
		expect(doubles.statusCalls[0]).toStrictEqual([app, index, records, { folders: { fileClassesFolder: "F", templatesFolder: "T", schemaFolder: "S", sectionsFolder: "X" }, tags }]);
	});
});

describe("wireStoryFiles — the Library hint preference (S7)", () => {
	it("is dismissed only once its id is in dismissedHints", () => {
		const { wiring, set } = setup();
		expect(wiring.isHintDismissed("setup")).toBe(false);
		set({ dismissedHints: [STORY_FILES_HINT_ID] });
		expect(wiring.isHintDismissed("setup")).toBe(true);
	});

	it("Don't show again records the hint id", () => {
		const { wiring, dismissHint } = setup();
		wiring.dismissHint("setup");
		expect(dismissHint).toHaveBeenCalledWith(STORY_FILES_HINT_ID);
	});

	it("R3: the updates hint has one id per plugin version", () => {
		const { wiring, set, dismissHint } = setup();
		expect(storyFilesUpdatesHintId("0.2.0")).toBe("story-files-updates-0.2.0");
		expect(wiring.isHintDismissed("updates", NOTHING)).toBe(false);
		wiring.dismissHint("updates", NOTHING);
		expect(dismissHint).toHaveBeenCalledWith("story-files-updates-0.2.0");
		set({ dismissedHints: ["story-files-updates-0.2.0"] });
		expect(wiring.isHintDismissed("updates", NOTHING)).toBe(true);
	});

	it("R3: an updates dismissal from another version does not hide it", () => {
		const { wiring } = setup({ dismissedHints: ["story-files-updates-0.1.0"] });
		expect(wiring.isHintDismissed("updates", NOTHING)).toBe(false);
	});

	it("R3: with no retag pending the updates id is the per-version id, whatever the tags (spec 011, T4.4)", () => {
		expect(storyFilesUpdatesHintId("0.2.0", DEFAULT_ENTITY_TAGS, NOTHING)).toBe("story-files-updates-0.2.0");
		expect(storyFilesUpdatesHintId("0.2.0", { ...DEFAULT_ENTITY_TAGS }, NOTHING)).toBe("story-files-updates-0.2.0");
		expect(storyFilesUpdatesHintId("0.2.0", CAST, NOTHING)).toBe("story-files-updates-0.2.0");
		const { wiring, setTags, dismissHint } = setup();
		setTags(CAST);
		wiring.dismissHint("updates", NOTHING);
		expect(dismissHint).toHaveBeenCalledWith("story-files-updates-0.2.0");
	});

	it("R3: with retags pending the updates id adds a fingerprint of the tags and the pending changes", () => {
		const id = storyFilesUpdatesHintId("0.2.0", CAST, pending(TO_CAST));
		expect(id).toMatch(/^story-files-updates-0\.2\.0-[0-9a-z]+$/);
		expect(storyFilesUpdatesHintId("0.2.0", { ...CAST }, pending({ ...TO_CAST }))).toBe(id);
		expect(storyFilesUpdatesHintId("0.2.0", { ...CAST, location: "places" }, pending(TO_CAST))).not.toBe(id);
		expect(storyFilesUpdatesHintId("0.2.0", CAST, pending({ ...TO_CAST, from: "people" }))).not.toBe(id);
		expect(storyFilesUpdatesHintId("0.2.0", CAST, pending({ ...TO_CAST, to: "Cast" }))).not.toBe(id);
		expect(storyFilesUpdatesHintId("0.2.0", CAST, pending({ ...TO_CAST, kind: "location" }))).not.toBe(id);
		const swapped = (character: string, location: string): string =>
			storyFilesUpdatesHintId("0.2.0", { ...DEFAULT_ENTITY_TAGS, character, location }, pending(TO_CAST));
		expect(swapped("cast", "places")).not.toBe(swapped("places", "cast"));
	});

	it("R3: the fingerprint ignores the order and repeats of the pending changes", () => {
		const a = { kind: "character", from: DEFAULT_ENTITY_TAGS.character, to: "cast" } as const;
		const b = { kind: "location", from: DEFAULT_ENTITY_TAGS.location, to: "places" } as const;
		const tags = { ...CAST, location: "places" };
		const id = storyFilesUpdatesHintId("0.2.0", tags, { retags: 2, retagChanges: [a, b] });
		expect(storyFilesUpdatesHintId("0.2.0", tags, { retags: 3, retagChanges: [b, a, { ...b }] })).toBe(id);
	});

	it("R3: dismissed under the default tags with nothing pending, the hint shows once a tag change back to them is pending", () => {
		const { wiring, set, setTags, dismissHint } = setup();
		wiring.dismissHint("updates", NOTHING);
		set({ dismissedHints: [dismissHint.mock.calls[0]![0]] });
		setTags(CAST);
		expect(wiring.isHintDismissed("updates", NOTHING)).toBe(true);
		setTags({ ...DEFAULT_ENTITY_TAGS });
		expect(wiring.isHintDismissed("updates", pending(BACK_FROM_CAST))).toBe(false);
	});

	it("R3: dismissed while retags are pending, the hint stays hidden while the same changes are pending", () => {
		const { wiring, set, setTags, dismissHint } = setup();
		setTags(CAST);
		wiring.dismissHint("updates", pending(TO_CAST));
		set({ dismissedHints: [dismissHint.mock.calls[0]![0]] });
		expect(wiring.isHintDismissed("updates", pending({ ...TO_CAST }))).toBe(true);
	});

	it("R3: a different pending tag change brings a dismissed hint back", () => {
		const { wiring, set, setTags, dismissHint } = setup();
		setTags(CAST);
		wiring.dismissHint("updates", pending(TO_CAST));
		set({ dismissedHints: [dismissHint.mock.calls[0]![0]] });
		expect(wiring.isHintDismissed("updates", pending({ ...TO_CAST, from: "people" }))).toBe(false);
		setTags({ ...CAST, character: "people" });
		expect(wiring.isHintDismissed("updates", pending({ ...TO_CAST, to: "people" }))).toBe(false);
	});

	it("R3: a dismissal under the default tags does not hide the hint once a change to other tags is pending", () => {
		const { wiring, setTags } = setup({ dismissedHints: ["story-files-updates-0.2.0"] });
		expect(wiring.isHintDismissed("updates", NOTHING)).toBe(true);
		setTags(CAST);
		expect(wiring.isHintDismissed("updates", pending(TO_CAST))).toBe(false);
	});

	it("R3: the two hints are dismissed independently", () => {
		const a = setup({ dismissedHints: [STORY_FILES_HINT_ID] });
		expect(a.wiring.isHintDismissed("updates", NOTHING)).toBe(false);
		const b = setup({ dismissedHints: ["story-files-updates-0.2.0"] });
		expect(b.wiring.isHintDismissed("setup")).toBe(false);
	});
});

/**
 * pluginSettings.test.ts — T3.5 (spec 008-codex-surface, Phase 3)
 *
 * Covers the three new PluginSettings fields (fileClassesFolder, excludedFolders,
 * editorDock): shipped defaults, fail-closed normalizers for malformed persisted
 * values, and the removal of the sample-plugin `exampleSetting` residue (gap G17)
 * from both the type and the rendered Settings UI.
 *
 * Replaces test/example.test.ts, which asserted DEFAULT_SETTINGS.exampleSetting —
 * that field no longer exists.
 *
 * @ref docs/XDD/specs/008-codex-surface/plan/phase-3.md §T3.5
 * @ref docs/XDD/specs/008-codex-surface/solution.md — Data Storage Changes, Known Technical Issues
 */

import { describe, it, expect, vi, type Mock } from "vitest";
import { App } from "../__mocks__/obsidian";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { openRoot } from "../helpers/settingsPages";
import { ViewStore } from "../../src/store/ViewStore";
import type { ViewRecord } from "../../src/store/types";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import type { RegisterCommandCallback } from "../../src/import/types";
import {
	DEFAULT_SETTINGS,
	isEditorDock,
	normalizeEditorDock,
	isFolderList,
	normalizeExcludedFolders,
	normalizeIncludedFolders,
	isFileClassesFolder,
	normalizeFileClassesFolder,
	isTemplatesFolder,
	normalizeTemplatesFolder,
	isSchemaFolder,
	normalizeSchemaFolder,
	normalizeSettings,
	normalizeBoardGroupBy,
	normalizeWrittenFrom,
	normalizeTimelineSwimlaneBy,
	normalizeViewLayouts,
} from "../../src/types/index";
import { SWIMLANE_KEYS, isSwimlaneKey } from "../../src/workspace/workspaceModel";
import { DEFAULT_ARTIFACT_FOLDERS } from "../../src/artifacts/artifactTypes";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";

type RemoveCommandCallback = (viewId: string) => void;

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

function makeApp(): App {
	return new App();
}

function makeStore(initial: Record<string, ViewRecord> = {}): ViewStore {
	const data = { views: { ...initial } };
	const port = {
		load: vi.fn(async () => data),
		save: vi.fn(async (d: unknown) => {
			const typed = d as typeof data;
			data.views = { ...(typed.views ?? {}) };
		}),
	};
	return new ViewStore(port);
}

function makeConsentGate(): ConsentGate {
	return {
		evaluate: vi.fn(async () => ({ status: "not-consented" as const })),
		requestConsent: vi.fn(async () => true),
		requestReConsent: vi.fn(async () => true),
	} as unknown as ConsentGate;
}

function makeImporter(): ViewImporter {
	return {
		scanVault: vi.fn(async () => []),
		parse: vi.fn(async () => { throw new Error("not used"); }),
		importToStore: vi.fn(async () => "id"),
	} as unknown as ViewImporter;
}

/** The undo journal's settings-facing part; these suites do not touch it. */
const noUndo = { setPersistence: async () => {}, clear: async () => {} };

const noop: RegisterCommandCallback = () => {};

function makePlugin(overrides: Partial<{
	fileClassesFolder: string;
	excludedFolders: string[];
	editorDock: "bottom" | "right";
}> = {}): {
	app: App;
	manifest: { id: string; name: string; version: string; minAppVersion: string };
	settings: {
		linkClickAction: "drill" | "open";
		curatedBasesFolder: string;
		fileClassesFolder: string;
		excludedFolders: string[];
		editorDock: "bottom" | "right";
	};
	saveSettings: Mock;
	entityTags: { current(): Readonly<EntityTags> };
} {
	return {
		app: makeApp(),
		manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" },
		settings: {
			linkClickAction: "drill",
			curatedBasesFolder: "00 Meta/Bases",
			fileClassesFolder: overrides.fileClassesFolder ?? DEFAULT_SETTINGS.fileClassesFolder,
			excludedFolders: overrides.excludedFolders ?? [...DEFAULT_SETTINGS.excludedFolders],
			editorDock: overrides.editorDock ?? DEFAULT_SETTINGS.editorDock,
		},
		saveSettings: vi.fn(async () => {}),
		entityTags: { current: () => DEFAULT_ENTITY_TAGS },
	};
}

function makeTab(
	app: App,
	plugin: ReturnType<typeof makePlugin>,
	store: ViewStore,
	gate: ConsentGate,
	importer: ViewImporter,
	registerCommand: RegisterCommandCallback = noop,
	removeCommand: RemoveCommandCallback = () => {},
): SettingsTab {
	return new SettingsTab(app, plugin as never, store, gate, importer, registerCommand, removeCommand, noUndo);
}

async function renderTab(tab: SettingsTab): Promise<HTMLElement> {
	return openRoot(tab);
}

/** Find the Setting element for a given name using the data-setting-name attribute (mock convention). */
function findSettingEl(container: HTMLElement, name: string): Element | null {
	return container.querySelector(`[data-setting-name="${name}"]`);
}

// ---------------------------------------------------------------------------
// DEFAULT_SETTINGS — shipped defaults
// ---------------------------------------------------------------------------

describe("DEFAULT_SETTINGS — T3.5 fields", () => {
	it("fileClassesFolder defaults to '00 Meta/FileClasses'", () => {
		expect(DEFAULT_SETTINGS.fileClassesFolder).toBe("00 Meta/FileClasses");
	});

	it("excludedFolders defaults to ['00 Meta']", () => {
		expect(DEFAULT_SETTINGS.excludedFolders).toEqual(["00 Meta"]);
	});

	it("editorDock defaults to 'bottom'", () => {
		expect(DEFAULT_SETTINGS.editorDock).toBe("bottom");
	});

	it("has no exampleSetting key (sample-plugin residue removed, gap G17)", () => {
		expect(Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, "exampleSetting")).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// isEditorDock / normalizeEditorDock — fail-closed
// ---------------------------------------------------------------------------

describe("isEditorDock", () => {
	it("returns true for 'bottom'", () => expect(isEditorDock("bottom")).toBe(true));
	it("returns true for 'right'", () => expect(isEditorDock("right")).toBe(true));
	it("returns false for an unknown string", () => expect(isEditorDock("left")).toBe(false));
	it("returns false for a number", () => expect(isEditorDock(1)).toBe(false));
	it("returns false for null", () => expect(isEditorDock(null)).toBe(false));
	it("returns false for undefined", () => expect(isEditorDock(undefined)).toBe(false));
});

describe("normalizeEditorDock", () => {
	it("preserves 'bottom'", () => expect(normalizeEditorDock("bottom")).toBe("bottom"));
	it("preserves 'right'", () => expect(normalizeEditorDock("right")).toBe("right"));
	it("falls back to 'bottom' for a bogus string", () => expect(normalizeEditorDock("left")).toBe("bottom"));
	it("falls back to 'bottom' for a number", () => expect(normalizeEditorDock(1)).toBe("bottom"));
	it("falls back to 'bottom' for null", () => expect(normalizeEditorDock(null)).toBe("bottom"));
	it("falls back to 'bottom' for undefined", () => expect(normalizeEditorDock(undefined)).toBe("bottom"));
});

// ---------------------------------------------------------------------------
// isFolderList / normalizeExcludedFolders — fail-closed
// ---------------------------------------------------------------------------

describe("isFolderList", () => {
	it("returns true for an array of strings", () => expect(isFolderList(["00 Meta"])).toBe(true));
	it("returns true for an empty array (exclude nothing is valid)", () => expect(isFolderList([])).toBe(true));
	it("returns false for a non-array", () => expect(isFolderList("00 Meta")).toBe(false));
	it("returns false for an array containing a non-string", () => expect(isFolderList(["00 Meta", 42])).toBe(false));
	it("returns false for null", () => expect(isFolderList(null)).toBe(false));
	it("returns false for undefined", () => expect(isFolderList(undefined)).toBe(false));
});

describe("normalizeExcludedFolders", () => {
	it("preserves a valid array of strings", () => {
		expect(normalizeExcludedFolders(["Foo", "Bar"])).toEqual(["Foo", "Bar"]);
	});

	it("preserves an explicit empty array (exclude nothing is a legitimate choice, not malformed)", () => {
		expect(normalizeExcludedFolders([])).toEqual([]);
	});

	it("falls back to the default for a non-array", () => {
		expect(normalizeExcludedFolders("00 Meta")).toEqual(["00 Meta"]);
	});

	it("falls back to the default for an array containing a non-string", () => {
		expect(normalizeExcludedFolders(["00 Meta", 42])).toEqual(["00 Meta"]);
	});

	it("falls back to the default for null", () => {
		expect(normalizeExcludedFolders(null)).toEqual(["00 Meta"]);
	});

	it("falls back to the default for undefined", () => {
		expect(normalizeExcludedFolders(undefined)).toEqual(["00 Meta"]);
	});

	it("returns a fresh array, never the same reference as DEFAULT_SETTINGS.excludedFolders", () => {
		const valid = ["Foo", "Bar"];
		expect(normalizeExcludedFolders(valid)).not.toBe(valid);
		expect(normalizeExcludedFolders(valid)).not.toBe(DEFAULT_SETTINGS.excludedFolders);
		expect(normalizeExcludedFolders(undefined)).not.toBe(DEFAULT_SETTINGS.excludedFolders);
	});

	it("mutating the returned array does not corrupt DEFAULT_SETTINGS.excludedFolders", () => {
		const result = normalizeExcludedFolders(undefined);
		result.push("Corrupted");
		expect(DEFAULT_SETTINGS.excludedFolders).toEqual(["00 Meta"]);

		const resultFromValid = normalizeExcludedFolders(["00 Meta"]);
		resultFromValid.push("Also corrupted");
		expect(DEFAULT_SETTINGS.excludedFolders).toEqual(["00 Meta"]);
	});
});

// ---------------------------------------------------------------------------
// includedFolders + normalised folder lists — spec 015 T1.2
// @ref docs/XDD/specs/015-folder-scope/plan/phase-1.md (T1.2); PRD/F1 AC 1,4
// ---------------------------------------------------------------------------

describe("includedFolders setting (spec 015)", () => {
	it("defaults to [] (whole vault)", () => {
		expect(DEFAULT_SETTINGS.includedFolders).toEqual([]);
	});

	it("loads [] when the persisted settings have no includedFolders", () => {
		expect(normalizeSettings({ excludedFolders: ["00 Meta"] }).includedFolders).toEqual([]);
	});

	it.each([
		["a string", "Novels"],
		["null", null],
		["an object", { Novels: true }],
		["an array with a non-string item", ["Novels", 42]],
	])("fails closed to [] for %s", (_label, raw) => {
		expect(normalizeIncludedFolders(raw)).toEqual([]);
		expect(normalizeSettings({ includedFolders: raw }).includedFolders).toEqual([]);
	});

	it("normalises a valid list (trim, strip slashes, drop blanks, dedupe)", () => {
		expect(normalizeSettings({ includedFolders: [" /Novels/Ashfall/ ", "", "Novels/Ashfall"] }).includedFolders)
			.toEqual(["Novels/Ashfall"]);
	});

	it("returns a fresh copy, never the persisted array or the default", () => {
		const raw = ["Novels"];
		expect(normalizeIncludedFolders(raw)).not.toBe(raw);
		expect(normalizeIncludedFolders(undefined)).not.toBe(DEFAULT_SETTINGS.includedFolders);
	});
});

describe("excludedFolders normalisation on load (spec 015)", () => {
	it('normalises ["/00 Meta/", ""] to ["00 Meta"]', () => {
		expect(normalizeSettings({ excludedFolders: ["/00 Meta/", ""] }).excludedFolders).toEqual(["00 Meta"]);
	});

	it("keeps an explicit empty list empty", () => {
		expect(normalizeSettings({ excludedFolders: [] }).excludedFolders).toEqual([]);
	});

	it("keeps the shipped default when absent", () => {
		expect(normalizeSettings({}).excludedFolders).toEqual(["00 Meta"]);
	});

	it("returns a fresh copy of the persisted array", () => {
		const raw = ["00 Meta"];
		expect(normalizeSettings({ excludedFolders: raw }).excludedFolders).not.toBe(raw);
	});
});

// ---------------------------------------------------------------------------
// isFileClassesFolder / normalizeFileClassesFolder — fail-closed
// ---------------------------------------------------------------------------

describe("isFileClassesFolder", () => {
	it("returns true for a non-empty string", () => expect(isFileClassesFolder("00 Meta/FileClasses")).toBe(true));
	it("returns false for an empty string", () => expect(isFileClassesFolder("")).toBe(false));
	it("returns false for a number", () => expect(isFileClassesFolder(1)).toBe(false));
	it("returns false for null", () => expect(isFileClassesFolder(null)).toBe(false));
	it("returns false for undefined", () => expect(isFileClassesFolder(undefined)).toBe(false));
});

describe("normalizeFileClassesFolder", () => {
	it("preserves a non-empty string", () => expect(normalizeFileClassesFolder("Custom/FC")).toBe("Custom/FC"));
	it("falls back to the default for an empty string", () => {
		expect(normalizeFileClassesFolder("")).toBe("00 Meta/FileClasses");
	});
	it("strips trailing slashes, which would build a path with a double slash", () => {
		expect(normalizeFileClassesFolder("Custom/FC/")).toBe("Custom/FC");
		expect(normalizeFileClassesFolder("Custom/FC///")).toBe("Custom/FC");
	});
	it("falls back to the default for a setting of only slashes", () => {
		expect(normalizeFileClassesFolder("/")).toBe("00 Meta/FileClasses");
		expect(normalizeFileClassesFolder("///")).toBe("00 Meta/FileClasses");
	});
	it("falls back to the default for a non-string", () => expect(normalizeFileClassesFolder(1)).toBe("00 Meta/FileClasses"));
	it("falls back to the default for null", () => expect(normalizeFileClassesFolder(null)).toBe("00 Meta/FileClasses"));
	it("falls back to the default for undefined", () => expect(normalizeFileClassesFolder(undefined)).toBe("00 Meta/FileClasses"));
});

// ---------------------------------------------------------------------------
// SettingsTab — Vault folders group (FileClasses folder + Excluded folders), spec 013 D1
// ---------------------------------------------------------------------------

describe("SettingsTab — Vault folders group", () => {
	it("renders a 'Vault folders' heading", async () => {
		const plugin = makePlugin();
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);
		expect([...container.querySelectorAll(".setting-item-heading")].map((h) => h.textContent)).toContain("Vault folders");
	});

	it("'FileClasses folder' text field reflects the current setting", async () => {
		const plugin = makePlugin({ fileClassesFolder: "Custom/FileClasses" });
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "FileClasses folder");
		expect(settingEl).not.toBeNull();
		const input = settingEl!.querySelector("input") as HTMLInputElement | null;
		expect(input?.value).toBe("Custom/FileClasses");
	});

	it("changing 'FileClasses folder' writes the trimmed value and saves", async () => {
		const plugin = makePlugin();
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "FileClasses folder");
		const input = settingEl!.querySelector("input") as HTMLInputElement;
		input.value = "  My/FileClasses  ";
		input.dispatchEvent(new Event("input"));

		await vi.waitFor(() => expect(plugin.settings.fileClassesFolder).toBe("My/FileClasses"));
		expect(plugin.saveSettings).toHaveBeenCalled();
	});

	it("clearing 'FileClasses folder' falls back to the default (fail-closed)", async () => {
		const plugin = makePlugin({ fileClassesFolder: "Custom/FileClasses" });
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "FileClasses folder");
		const input = settingEl!.querySelector("input") as HTMLInputElement;
		input.value = "   ";
		input.dispatchEvent(new Event("input"));

		await vi.waitFor(() => expect(plugin.settings.fileClassesFolder).toBe("00 Meta/FileClasses"));
	});

	it("'Excluded folders' text field reflects the current setting as a comma-separated list", async () => {
		const plugin = makePlugin({ excludedFolders: ["00 Meta", "Templates"] });
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "Excluded folders");
		expect(settingEl).not.toBeNull();
		const input = settingEl!.querySelector("input") as HTMLInputElement | null;
		expect(input?.value).toBe("00 Meta, Templates");
	});

	it("changing 'Excluded folders' parses a comma-separated list and saves", async () => {
		const plugin = makePlugin();
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "Excluded folders");
		const input = settingEl!.querySelector("input") as HTMLInputElement;
		input.value = "00 Meta, Archive/Old , Templates";
		input.dispatchEvent(new Event("input"));

		await vi.waitFor(() =>
			expect(plugin.settings.excludedFolders).toEqual(["00 Meta", "Archive/Old", "Templates"]),
		);
		expect(plugin.saveSettings).toHaveBeenCalled();
	});

	it("clearing 'Excluded folders' sets an EMPTY array — 'exclude nothing' is valid, not a fallback", async () => {
		const plugin = makePlugin({ excludedFolders: ["00 Meta"] });
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);

		const settingEl = findSettingEl(container, "Excluded folders");
		const input = settingEl!.querySelector("input") as HTMLInputElement;
		input.value = "";
		input.dispatchEvent(new Event("input"));

		await vi.waitFor(() => expect(plugin.settings.excludedFolders).toEqual([]));
	});

	it("does not crash and falls back to shipped defaults when settings lack the T3.5 fields entirely", async () => {
		// A stale test double / pre-T3.5 caller may hand SettingsTab a settings
		// object without the new fields at all — the render must stay fail-closed
		// rather than throw (e.g. undefined.join()).
		const app = makeApp();
		const plugin = {
			app,
			manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" },
			settings: { linkClickAction: "drill", curatedBasesFolder: "00 Meta/Bases" },
			saveSettings: vi.fn(async () => {}),
			entityTags: { current: () => DEFAULT_ENTITY_TAGS },
		};
		const tab = new SettingsTab(
			app,
			plugin as never,
			makeStore(),
			makeConsentGate(),
			makeImporter(),
			noop,
			() => {},
			noUndo,
		);

		let container: HTMLElement | undefined;
		await expect((async () => { container = await renderTab(tab); })()).resolves.not.toThrow();

		const fcInput = findSettingEl(container!, "FileClasses folder")!.querySelector("input") as HTMLInputElement;
		expect(fcInput.value).toBe("00 Meta/FileClasses");
		const exInput = findSettingEl(container!, "Excluded folders")!.querySelector("input") as HTMLInputElement;
		expect(exInput.value).toBe("00 Meta");
	});
});

// ---------------------------------------------------------------------------
// exampleSetting removal — not in the rendered UI
// ---------------------------------------------------------------------------

describe("SettingsTab — exampleSetting removal (gap G17)", () => {
	it("does not render an 'Example setting' row", async () => {
		const plugin = makePlugin();
		const tab = makeTab(makeApp(), plugin, makeStore(), makeConsentGate(), makeImporter());
		const container = await renderTab(tab);
		expect(findSettingEl(container, "Example setting")).toBeNull();
		expect(container.textContent ?? "").not.toContain("Example setting");
	});
});

// ---------------------------------------------------------------------------
// keepUndoHistory (spec 009 T2.6, AC-F7.1)
// ---------------------------------------------------------------------------

describe("keepUndoHistory", () => {
	it("defaults to true", () => {
		expect(DEFAULT_SETTINGS.keepUndoHistory).toBe(true);
		expect(normalizeSettings({}).keepUndoHistory).toBe(true);
		expect(normalizeSettings(null).keepUndoHistory).toBe(true);
	});

	it("keeps a stored false and a stored true", () => {
		expect(normalizeSettings({ keepUndoHistory: false }).keepUndoHistory).toBe(false);
		expect(normalizeSettings({ keepUndoHistory: true }).keepUndoHistory).toBe(true);
	});

	it.each([["false", "false"], ["0", 0], ["null", null], ["object", {}]])("falls back to true for a non-boolean (%s)", (_n, v) => {
		expect(normalizeSettings({ keepUndoHistory: v }).keepUndoHistory).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// templatesFolder / schemaFolder (spec 010, T2.1)
// ---------------------------------------------------------------------------

describe.each([
	["templatesFolder", "00 Meta/Templates", isTemplatesFolder, normalizeTemplatesFolder],
	["schemaFolder", "00 Meta/Schema", isSchemaFolder, normalizeSchemaFolder],
] as const)("%s", (key, def, isFn, normFn) => {
	it("defaults to the shipped artifact folder", () => {
		expect(DEFAULT_SETTINGS[key]).toBe(def);
		expect(DEFAULT_SETTINGS[key]).toBe(DEFAULT_ARTIFACT_FOLDERS[key]);
		expect(normalizeSettings({})[key]).toBe(def);
	});
	it("guard accepts a non-empty string only", () => {
		expect(isFn("Custom")).toBe(true);
		for (const v of ["", "   ", 1, null, undefined, {}, []]) expect(isFn(v)).toBe(false);
	});
	it("normaliser keeps a valid value and strips trailing slashes", () => {
		expect(normFn("Custom/Dir")).toBe("Custom/Dir");
		expect(normFn("Custom/Dir///")).toBe("Custom/Dir");
	});
	it("normaliser falls back for empty, whitespace, slashes-only and non-strings", () => {
		for (const v of ["", "  ", "/", "///", 1, null, undefined, true, {}]) expect(normFn(v)).toBe(def);
	});
	it("normalizeSettings keeps a stored valid value and falls back for an invalid one", () => {
		expect(normalizeSettings({ [key]: "My/Folder/" })[key]).toBe("My/Folder");
		expect(normalizeSettings({ [key]: 5 })[key]).toBe(def);
	});
});

describe("normalizeSettings — settings saved before the two folder keys existed", () => {
	it("loads unchanged and only gains the two defaults", () => {
		const legacy = {
			linkClickAction: "open",
			cardTitleOpensNote: false,
			curatedBasesFolder: "My/Bases",
			fileClassesFolder: "My/FC",
			excludedFolders: ["X"],
			editorDock: "right",
		};
		const out = normalizeSettings(legacy);
		expect(out).toMatchObject(legacy);
		expect(out.templatesFolder).toBe("00 Meta/Templates");
		expect(out.schemaFolder).toBe("00 Meta/Schema");
	});
});

describe("normalizeSettings — entityTags (spec 011, ADR-55/56)", () => {
	it("defaults to no overrides", () => {
		expect(DEFAULT_SETTINGS.entityTags).toEqual({});
		expect(normalizeSettings({}).entityTags).toEqual({});
	});

	it("keeps stored overrides, cleaned of a leading #", () => {
		const out = normalizeSettings({ entityTags: { character: "people", scene: " #story/scene " } });
		expect(out.entityTags).toEqual({ character: "people", scene: "story/scene" });
	});

	it("never invents overrides for defaults: a stored default, a blank, a non-string and an unknown kind are dropped", () => {
		const out = normalizeSettings({
			entityTags: { character: "canon/character", location: "  ", object: 7, "character-fantasy": "x", unknown: "y" },
		});
		expect(out.entityTags).toEqual({});
	});

	it("falls back to no overrides for a malformed value", () => {
		for (const v of [null, "people", 3, ["people"]]) expect(normalizeSettings({ entityTags: v }).entityTags).toEqual({});
	});

	it("drops a stale builtInCollections[id].tag without error, keeping the other members (ADR-56)", () => {
		const out = normalizeSettings({ builtInCollections: { character: { tag: "canon/person", anvil: false } } });
		expect(out.builtInCollections).toEqual({ character: { anvil: false } });
		expect(out.entityTags).toEqual({});
	});
});

describe("normalizeSettings — previousEntityTags (spec 011 T8.4)", () => {
	it("defaults to no record", () => {
		expect(DEFAULT_SETTINGS.previousEntityTags).toEqual({});
		expect(normalizeSettings({}).previousEntityTags).toEqual({});
	});

	it("keeps a stored record cleaned of '#', a default tag included; drops blanks and unknown kinds", () => {
		const out = normalizeSettings({ previousEntityTags: { character: "#canon/character", scene: " ", unknown: "x" } });
		expect(out.previousEntityTags).toEqual({ character: "canon/character" });
	});
});

describe("normalizeSettings — boardGroupBy (spec 019 T3.1, ADR-5)", () => {
	it("defaults to no stored grouping: an absent key loads as {}", () => {
		expect(DEFAULT_SETTINGS.boardGroupBy).toEqual({});
		expect(normalizeSettings({}).boardGroupBy).toEqual({});
	});

	it("keeps every valid entry", () => {
		const stored = { "book:Books/One.md": "act", "plotline:P/Heist.md": "pov", none: "location", "book:B.md": "chapter" };
		expect(normalizeSettings({ boardGroupBy: stored }).boardGroupBy).toEqual(stored);
	});

	it("drops entries whose value is not a grouping, keeping the rest", () => {
		const out = normalizeBoardGroupBy({ "book:A.md": "act", "book:B.md": "scene", "book:C.md": 3, "book:D.md": null, "book:E.md": ["pov"] });
		expect(out).toEqual({ "book:A.md": "act" });
	});

	it("drops a non-string (symbol) key", () => {
		const stored: Record<string | symbol, unknown> = { "book:A.md": "pov" };
		stored[Symbol("scope")] = "act";
		const out = normalizeBoardGroupBy(stored);
		expect(Object.getOwnPropertySymbols(out)).toEqual([]);
		expect(out).toEqual({ "book:A.md": "pov" });
	});

	it("falls back to {} for a non-object", () => {
		for (const v of [null, undefined, "act", 3, true, ["act"]]) expect(normalizeBoardGroupBy(v)).toEqual({});
	});

	it("returns a fresh object, never the stored one", () => {
		const stored = { none: "act" };
		expect(normalizeBoardGroupBy(stored)).not.toBe(stored);
	});
});

describe("normalizeSettings — writtenFrom (spec 020 T1.5, ADR-5)", () => {
	it("defaults to null: an absent key loads as null", () => {
		expect(DEFAULT_SETTINGS.writtenFrom).toBeNull();
		expect(normalizeSettings({}).writtenFrom).toBeNull();
	});

	it("keeps a stored stage name, trimmed", () => {
		expect(normalizeSettings({ writtenFrom: "revised" }).writtenFrom).toBe("revised");
		expect(normalizeWrittenFrom("  first draft \t")).toBe("first draft");
	});

	it("falls back to null for a blank string", () => {
		for (const v of ["", "   ", "\n\t"]) expect(normalizeWrittenFrom(v)).toBeNull();
	});

	it("falls back to null for a non-string", () => {
		for (const v of [null, undefined, 3, true, ["revised"], { name: "revised" }]) expect(normalizeWrittenFrom(v)).toBeNull();
	});
});

describe("normalizeSettings — timelineSwimlaneBy (spec 020 T1.5, ADR-6)", () => {
	it("defaults to no stored swimlane key: an absent key loads as {}", () => {
		expect(DEFAULT_SETTINGS.timelineSwimlaneBy).toEqual({});
		expect(normalizeSettings({}).timelineSwimlaneBy).toEqual({});
	});

	it("keeps every valid entry, a stored plotline entry included", () => {
		const stored = { "book:Books/One.md": "pov", "plotline:P/Heist.md": "location", none: "plotline" };
		expect(normalizeSettings({ timelineSwimlaneBy: stored }).timelineSwimlaneBy).toEqual(stored);
	});

	it("drops entries whose value is not a swimlane key, keeping the rest", () => {
		const out = normalizeTimelineSwimlaneBy({ "book:A.md": "pov", "book:B.md": "act", "book:C.md": 3, "book:D.md": null, "book:E.md": ["pov"], "book:F.md": "POV" });
		expect(out).toEqual({ "book:A.md": "pov" });
	});

	it("keeps a stored character key and still drops unknown values (spec 021 T2.1)", () => {
		const out = normalizeTimelineSwimlaneBy({ "book:A.md": "character", "book:B.md": "characters", "book:C.md": "pov", "book:D.md": "Character" });
		expect(out).toEqual({ "book:A.md": "character", "book:C.md": "pov" });
		expect(normalizeSettings({ timelineSwimlaneBy: { none: "character" } }).timelineSwimlaneBy).toEqual({ none: "character" });
	});

	it("reads own keys only, never an inherited one", () => {
		const stored = Object.create({ "book:Inherited.md": "pov" }) as Record<string, unknown>;
		stored["book:Own.md"] = "location";
		expect(normalizeTimelineSwimlaneBy(stored)).toEqual({ "book:Own.md": "location" });
	});

	it("falls back to {} for a non-object", () => {
		for (const v of [null, undefined, "pov", 3, true, ["pov"]]) expect(normalizeTimelineSwimlaneBy(v)).toEqual({});
	});

	it("returns a fresh object, never the stored one", () => {
		const stored = { none: "pov" };
		expect(normalizeTimelineSwimlaneBy(stored)).not.toBe(stored);
	});
});

describe("normalizeSettings — viewLayouts (spec 021 T1.3, ADR-2)", () => {
	it("defaults to no stored layout: an absent key loads as {}", () => {
		expect(DEFAULT_SETTINGS.viewLayouts).toEqual({});
		expect(normalizeSettings({}).viewLayouts).toEqual({});
	});

	it("routes the stored value through normalizeViewLayouts", () => {
		const stored = {
			board: { none: { status: { order: ["done"], hidden: ["idea", "idea", ""] }, scene: { hidden: ["x"] } } },
			outline: { none: {} },
			timeline: "broken",
		};
		const out = normalizeSettings({ viewLayouts: stored }).viewLayouts;
		expect(out).toEqual(normalizeViewLayouts(stored));
		expect(out).toEqual({ board: { none: { status: { hidden: ["idea"] } } } });
		expect(normalizeSettings({ viewLayouts: ["board"] }).viewLayouts).toEqual({});
	});

	it("round-trips a full record through serialise and normalizeSettings identically", () => {
		const viewLayouts = {
			board: {
				none: { status: { hidden: ["done"], collapsed: ["draft"] }, act: { order: ["2", "1"], hidden: ["3"], collapsed: ["1"] } },
				"book:Books/One.md": { chapter: { order: ["c2"] }, pov: { hidden: ["Ann"] }, location: { collapsed: ["unknown:Mars"] } },
			},
			timeline: { "plotline:P/Heist.md": { pov: { order: ["Ann", "Bo"], hidden: ["Cy"] }, location: { hidden: ["Rome"] }, plotline: { order: ["P/A.md"] }, character: { hidden: ["Dee"] }, rail: { collapsed: ["unplaced"] } } },
			plotgrid: { none: { plotlines: { order: ["P/A.md", "P/B.md"], hidden: ["P/C.md"] } } },
			plotlines: { none: { groups: { order: ["g2", "g1"], hidden: ["g3"], collapsed: ["g1"] } } },
		};
		const settings = { ...DEFAULT_SETTINGS, viewLayouts };
		const loaded = normalizeSettings(JSON.parse(JSON.stringify(settings)));
		expect(loaded.viewLayouts).toEqual(viewLayouts);
		expect(loaded).toEqual(settings);
	});

	it("does not share the default's object", () => {
		expect(normalizeSettings({}).viewLayouts).not.toBe(DEFAULT_SETTINGS.viewLayouts);
	});
});

describe("isSwimlaneKey / SWIMLANE_KEYS (spec 020 T1.5, ADR-6)", () => {
	it("lists the four swimlane keys, Character last (spec 021 F8-1)", () => {
		expect(SWIMLANE_KEYS).toEqual(["pov", "location", "plotline", "character"]);
		expect(isSwimlaneKey("character")).toBe(true);
	});

	it("accepts each swimlane key and nothing else", () => {
		for (const k of SWIMLANE_KEYS) expect(isSwimlaneKey(k)).toBe(true);
		for (const v of ["act", "status", "POV", "Character", "characters", "", " pov", null, undefined, 3, ["pov"], { pov: true }]) expect(isSwimlaneKey(v)).toBe(false);
	});
});

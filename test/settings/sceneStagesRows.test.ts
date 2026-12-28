/**
 * sceneStagesRows.test.ts — spec 020 T4.1, the "Scene stages" group's two drawn rows.
 *
 * `sourceText` and `fallbackText` are checked verbatim against mockups M7a, M7c, M7d and M7e;
 * `**bold**` and `` `code` `` mark where the row draws `<strong>` and `<code>`. The rows are
 * drawn into the mock's `Setting` and driven through its real DOM (button click, select change).
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — User Interface & UX (Settings), settings/sceneStagesRows.ts
 * @ref docs/XDD/specs/020-management-view-config/mockups.html — M7a–M7e
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Setting } from "obsidian";
import {
	appendMarkup,
	fallbackText,
	renderStagesRow,
	renderWrittenFromRow,
	sourceText,
	type SceneStagesDeps,
} from "../../src/settings/sceneStagesRows";
import { FORGE_STAGES, writtenStages, type SceneStages, type StageSource } from "../../src/workspace/sceneStages";
import { SettingsTab } from "../../src/settings/SettingsTab";
import { ViewStore } from "../../src/store/ViewStore";
import type { ConsentGate } from "../../src/consent/ConsentGate";
import type { ViewImporter } from "../../src/import/ViewImporter";
import { DEFAULT_SETTINGS, type PluginSettings } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";
import { openRoot } from "../helpers/settingsPages";

afterEach(() => { document.body.innerHTML = ""; });

const FC_SCENE = "00 Meta/FileClasses/fc-scene.md";
const TAG = "manuscript/scene";

function fileclass(over: Partial<Extract<StageSource, { kind: "fileclass" }>> = {}): StageSource {
	return {
		kind: "fileclass", name: "fc-scene", path: FC_SCENE, claimedBy: "tag", claimant: "fc-scene",
		alsoClaimedBy: [], sceneTag: TAG, ...over,
	};
}

describe("sourceText (M7a, M7c, M7e)", () => {
	it("FileClass by tag: one line naming the FileClass and its path (M7a)", () => {
		expect(sourceText(fileclass())).toEqual(["From **fc-scene** · 00 Meta/FileClasses/fc-scene.md"]);
	});

	it("FileClass by folder: says it claims the folder of your scenes (M7e-1)", () => {
		const source = fileclass({
			name: "fc-manuscript", claimant: "fc-manuscript", claimedBy: "folder", path: "00 Meta/FileClasses/fc-manuscript.md",
		});
		expect(sourceText(source)).toEqual([
			"From **fc-manuscript** · 00 Meta/FileClasses/fc-manuscript.md — it claims the folder of your scenes.",
		]);
	});

	it("declaring link is not the claimant, by tag: names the claimant and the tag (Vault C)", () => {
		expect(sourceText(fileclass({ claimant: "fc-scene-mine" }))).toEqual([
			"From **fc-scene** · 00 Meta/FileClasses/fc-scene.md, the base of fc-scene-mine, which claims the tag **manuscript/scene**",
		]);
	});

	it("declaring link is not the claimant, by folder: names the claimant and the folder claim", () => {
		expect(sourceText(fileclass({ claimant: "fc-scene-mine", claimedBy: "folder" }))).toEqual([
			"From **fc-scene** · 00 Meta/FileClasses/fc-scene.md, the base of fc-scene-mine, which claims the folder of your scenes",
		]);
	});

	it("more claimants: a second line lists them, the first by path is used (M7e-2)", () => {
		const source = fileclass({
			name: "fc-scene-alt", claimant: "fc-scene-alt", path: "00 Meta/FileClasses/fc-scene-alt.md", alsoClaimedBy: ["fc-scene", "fc-b"],
		});
		expect(sourceText(source)).toEqual([
			"From **fc-scene-alt** · 00 Meta/FileClasses/fc-scene-alt.md",
			"Also claimed by fc-scene, fc-b. The first by path is used.",
		]);
	});

	it("no-fileclass: built-in stages, no FileClass claims the tag or a scene's folder (M7c as amended in M7e)", () => {
		expect(sourceText({ kind: "builtin", reason: "no-fileclass", sceneTag: TAG })).toEqual([
			"Built-in `_forge` stages: no FileClass claims the tag **manuscript/scene** or the folder of a scene.",
		]);
	});

	it("no-status-values: built-in stages, the status field has no values (M7c note)", () => {
		expect(sourceText({ kind: "builtin", reason: "no-status-values", name: "fc-scene", path: FC_SCENE })).toEqual([
			"Built-in `_forge` stages: the `status` field of fc-scene has no values.",
		]);
	});

	it("unreadable-values-source: built-in stages, values from a note or a query (M7e-3)", () => {
		const source: StageSource = { kind: "builtin", reason: "unreadable-values-source", name: "fc-scene", path: FC_SCENE, valuesSource: "ValuesFromDVQuery" };
		expect(sourceText(source)).toEqual([
			"Built-in `_forge` stages: the `status` field of fc-scene takes its values from a note or a query, which Story Forge can't read.",
		]);
	});
});

describe("fallbackText (M7d)", () => {
	it("rule revised: the stored stage is gone, revised is used", () => {
		const w = writtenStages(["idea", "revised", "done"], "polished");
		expect(fallbackText("polished", w)).toBe("“polished” is no longer a stage, so revised is used.");
	});

	it("rule last: the stored stage is gone and there is no revised, the last stage is used", () => {
		const w = writtenStages(["todo", "writing", "done"], "revised");
		expect(fallbackText("revised", w)).toBe("“revised” is no longer a stage, so the last stage, done, is used.");
	});
});

// ---------------------------------------------------------------------------
// The rows
// ---------------------------------------------------------------------------

interface Harness {
	setting: Setting;
	deps: SceneStagesDeps & { setWrittenFrom: ReturnType<typeof vi.fn>; openFile: ReturnType<typeof vi.fn> };
	state: { stages: SceneStages; writtenFrom: string | null };
}

function harness(stages: SceneStages, writtenFrom: string | null = null): Harness {
	const state = { stages, writtenFrom };
	const setting = new Setting(document.body.createDiv());
	const deps = {
		current: () => state.stages,
		getWrittenFrom: () => state.writtenFrom,
		setWrittenFrom: vi.fn(async (stage: string) => { state.writtenFrom = stage; }),
		openFile: vi.fn((_path: string) => {}),
	};
	return { setting, deps, state };
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const buttons = (s: Setting): HTMLButtonElement[] => [...s.settingEl.querySelectorAll("button")];
const select = (s: Setting): HTMLSelectElement => s.settingEl.querySelector("select")!;

describe("renderStagesRow (M7a, M7c, M7e)", () => {
	const TODO = { stages: ["todo", "writing", "done"], source: fileclass() } satisfies SceneStages;

	it("draws the name, the description, the stages as badges in list order, and the source line", () => {
		const { setting, deps } = harness(TODO);
		renderStagesRow(setting, deps);
		expect(setting.nameEl.textContent).toBe("Stages");
		expect(setting.descEl.textContent).toContain(
			"The stages of a scene's status, used by the Board, Timeline, Plotgrid and Navigator. Change them in the scene FileClass.",
		);
		const badges = [...setting.descEl.querySelectorAll(".sf-ss-stages .sf-tl-st")];
		expect(badges.map((b) => b.textContent)).toEqual(["todo", "writing", "done"]);
		// A custom stage is neutral, a _forge stage keeps its colour (M7a: todo/writing rings, done green).
		expect(badges[0]!.classList.contains("sf-st--neutral")).toBe(true);
		expect(badges[2]!.classList.contains("sf-st--done")).toBe(true);
		const lines = [...setting.descEl.querySelectorAll(".sf-ss-source")];
		expect(lines.map((l) => l.textContent)).toEqual(["From fc-scene · 00 Meta/FileClasses/fc-scene.md"]);
		expect(lines[0]!.querySelector("strong")?.textContent).toBe("fc-scene");
	});

	it("draws one line per source text, the Also claimed by line included (M7e-2)", () => {
		const { setting, deps } = harness({ stages: ["idea"], source: fileclass({ alsoClaimedBy: ["fc-b"] }) });
		renderStagesRow(setting, deps);
		const lines = [...setting.descEl.querySelectorAll(".sf-ss-source")].map((l) => l.textContent);
		expect(lines).toEqual(["From fc-scene · 00 Meta/FileClasses/fc-scene.md", "Also claimed by fc-b. The first by path is used."]);
	});

	it("draws the code and bold spans of a built-in reason as code and strong elements (M7c)", () => {
		const { setting, deps } = harness({ stages: FORGE_STAGES, source: { kind: "builtin", reason: "no-fileclass", sceneTag: TAG } });
		renderStagesRow(setting, deps);
		const line = setting.descEl.querySelector(".sf-ss-source")!;
		expect(line.textContent).toBe("Built-in _forge stages: no FileClass claims the tag manuscript/scene or the folder of a scene.");
		expect(line.querySelector("code")?.textContent).toBe("_forge");
		expect(line.querySelector("strong")?.textContent).toBe("manuscript/scene");
	});

	it("Open FileClass opens the source path of a FileClass source", () => {
		const { setting, deps } = harness(TODO);
		renderStagesRow(setting, deps);
		const open = buttons(setting).find((b) => b.textContent === "Open FileClass");
		open!.click();
		expect(deps.openFile).toHaveBeenCalledWith(FC_SCENE);
	});

	it.each([
		["no-status-values", { kind: "builtin", reason: "no-status-values", name: "fc-x", path: "fc/fc-x.md" }],
		["unreadable-values-source", { kind: "builtin", reason: "unreadable-values-source", name: "fc-x", path: "fc/fc-x.md", valuesSource: "ValuesFromDVQuery" }],
	] as const)("Open FileClass opens the file the %s reason names", (_reason, source) => {
		const { setting, deps } = harness({ stages: FORGE_STAGES, source });
		renderStagesRow(setting, deps);
		buttons(setting).find((b) => b.textContent === "Open FileClass")!.click();
		expect(deps.openFile).toHaveBeenCalledWith("fc/fc-x.md");
	});

	it("has no Open FileClass button when no FileClass claims the scenes (M7c)", () => {
		const { setting, deps } = harness({ stages: FORGE_STAGES, source: { kind: "builtin", reason: "no-fileclass", sceneTag: TAG } });
		renderStagesRow(setting, deps);
		expect(buttons(setting)).toEqual([]);
	});
});

describe("renderWrittenFromRow (M7a, M7b, M7d)", () => {
	const THREE = { stages: ["todo", "writing", "done"], source: fileclass() } satisfies SceneStages;
	const options = (s: Setting): string[] => [...select(s).options].map((o) => o.value);
	const fallback = (s: Setting): Element | null => s.descEl.querySelector(".sf-ss-fallback");

	it("offers the stages in list order, valued at the threshold, with the description", () => {
		const { setting, deps } = harness(THREE, "writing");
		renderWrittenFromRow(setting, deps);
		expect(setting.nameEl.textContent).toBe("Counts as written from");
		expect(setting.descEl.textContent).toBe("Scenes at this stage or a later one count as written in the Navigator's progress.");
		expect(options(setting)).toEqual(["todo", "writing", "done"]);
		expect(select(setting).value).toBe("writing");
		expect(fallback(setting)).toBeNull();
	});

	it("with nothing stored, shows the default threshold and no fallback note", () => {
		const { setting, deps } = harness({ stages: FORGE_STAGES, source: { kind: "builtin", reason: "no-fileclass", sceneTag: TAG } });
		renderWrittenFromRow(setting, deps);
		expect(select(setting).value).toBe("revised");
		expect(fallback(setting)).toBeNull();
	});

	it("a stored stage no longer in the list: the fallback threshold and its note (M7d)", () => {
		const { setting, deps } = harness(THREE, "revised");
		renderWrittenFromRow(setting, deps);
		expect(select(setting).value).toBe("done");
		expect(fallback(setting)?.textContent).toBe("“revised” is no longer a stage, so the last stage, done, is used.");
	});

	it("a change calls setWrittenFrom and redraws the row: the fallback note goes", async () => {
		const { setting, deps } = harness(THREE, "revised");
		renderWrittenFromRow(setting, deps);
		select(setting).value = "writing";
		select(setting).dispatchEvent(new Event("change"));
		await flush();
		expect(deps.setWrittenFrom).toHaveBeenCalledWith("writing");
		expect(fallback(setting)).toBeNull();
		expect(select(setting).value).toBe("writing");
		expect(options(setting)).toEqual(["todo", "writing", "done"]);
	});

	it("the redraw reads the stage list again", async () => {
		const h = harness(THREE, null);
		renderWrittenFromRow(h.setting, h.deps);
		h.state.stages = { ...THREE, stages: ["a", "b"] };
		select(h.setting).value = "done";
		select(h.setting).dispatchEvent(new Event("change"));
		await flush();
		expect(options(h.setting)).toEqual(["a", "b"]);
		expect(select(h.setting).value).toBe("b");
	});

	it("a failed save logs the error and redraws the row at the stored threshold", async () => {
		const { setting, deps, state } = harness(THREE, "writing");
		const err = new Error("x");
		deps.setWrittenFrom = vi.fn().mockRejectedValue(err);
		const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
		renderWrittenFromRow(setting, deps);
		select(setting).value = "done";
		select(setting).dispatchEvent(new Event("change"));
		await flush();
		expect(debug).toHaveBeenCalledWith("[StoryForge] settings: could not store the written threshold", err);
		expect(select(setting).value).toBe(writtenStages(THREE.stages, deps.getWrittenFrom()).threshold);
		expect(state.writtenFrom).toBe("writing");
		debug.mockRestore();
	});
});

describe("appendMarkup", () => {
	it("keeps a marker without its closing pair as text", () => {
		const el = document.body.createDiv();
		appendMarkup(el, "a ** b `c` d `e");
		expect(el.textContent).toBe("a ** b c d `e");
		expect(el.querySelector("code")?.textContent).toBe("c");
		expect(el.querySelector("strong")).toBeNull();
	});

	/** Child nodes as [name, text]; the empty text nodes appendText("") leaves before a leading span are skipped. */
	const nodes = (el: HTMLElement): [string, string][] =>
		[...el.childNodes]
			.filter((n) => n.nodeType !== Node.TEXT_NODE || n.textContent !== "")
			.map((n) => [n.nodeName, n.textContent ?? ""]);

	it("draws adjacent spans with no text node between them", () => {
		const el = document.body.createDiv();
		appendMarkup(el, "**a**`b`");
		expect(nodes(el)).toEqual([["STRONG", "a"], ["CODE", "b"]]);
	});

	it("keeps the text after the last span as a trailing text node", () => {
		const el = document.body.createDiv();
		appendMarkup(el, "x **a** tail");
		expect(nodes(el)).toEqual([["#text", "x "], ["STRONG", "a"], ["#text", " tail"]]);
	});

	it("draws an empty bold span as an empty strong element", () => {
		const el = document.body.createDiv();
		appendMarkup(el, "a****b");
		expect(nodes(el)).toEqual([["#text", "a"], ["STRONG", ""], ["#text", "b"]]);
	});
});

// ---------------------------------------------------------------------------
// The group in Settings › Story Forge (M7a, after Vault folders)
// ---------------------------------------------------------------------------

describe("the Scene stages group in the settings tab", () => {
	const FC_PATH = "00 Meta/FileClasses/fc-scene.md";
	/** One FileClass claims the scene tag, with a fixed three-stage status list. */
	const fileClasses = {
		lookup: {
			getFileClassFrontmatter: (name: string): unknown => name !== "fc-scene" ? undefined : {
				fields: [{ id: "f", name: "status", type: "Select", path: "", options: { sourceType: "ValuesList", valuesList: { 1: "todo", 2: "writing", 3: "done" } } }],
			},
		},
		nameFor: () => undefined,
		claimants: (tag: string) => ({ byTag: tag === DEFAULT_ENTITY_TAGS.scene ? [{ name: "fc-scene", path: FC_PATH }] : [], byFolder: [] }),
		pathOf: (name: string) => (name === "fc-scene" ? FC_PATH : undefined),
		subscribe: () => () => {},
		count: () => 1,
	};

	async function openTab(opts: { fileClasses?: boolean; writtenFrom?: string | null } = {}) {
		const app = new App();
		const store = new ViewStore({ load: vi.fn(async () => ({ views: {} })), save: vi.fn(async () => {}) });
		const plugin = {
			app,
			manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.12.7" },
			settings: { ...DEFAULT_SETTINGS, writtenFrom: opts.writtenFrom ?? null } as PluginSettings,
			saveSettings: vi.fn(async () => {}),
			setWrittenFrom: vi.fn(async (stage: string) => { plugin.settings = { ...plugin.settings, writtenFrom: stage }; }),
			entityTags: { current: () => DEFAULT_ENTITY_TAGS },
		};
		const none = { setPersistence: async () => {}, clear: async () => {} };
		const tab = new SettingsTab(
			app, plugin as never, store, {} as unknown as ConsentGate, {} as unknown as ViewImporter, () => {}, () => {}, none,
			opts.fileClasses ? { fileClasses: fileClasses as never } : {},
		);
		document.body.appendChild(tab.containerEl);
		const root = await openRoot(tab);
		const row = (name: string): HTMLElement => root.querySelector<HTMLElement>(`[data-setting-name="${name}"]`)!;
		return { app, plugin, root, row };
	}

	it("with no FileClass cache, draws the built-in stages and names the scene tag (sceneStages(null, …))", async () => {
		const { row } = await openTab();
		const stages = row("Stages");
		expect([...stages.querySelectorAll(".sf-tl-st")].map((b) => b.textContent)).toEqual([...FORGE_STAGES]);
		expect(stages.querySelector(".sf-ss-source")?.textContent).toBe(
			`Built-in _forge stages: no FileClass claims the tag ${DEFAULT_ENTITY_TAGS.scene} or the folder of a scene.`,
		);
		expect(stages.querySelector("button")).toBeNull();
	});

	it("reads the stages from the plugin's FileClass cache; Open FileClass opens the file with openLinkText", async () => {
		const { row, app } = await openTab({ fileClasses: true });
		const stages = row("Stages");
		expect([...stages.querySelectorAll(".sf-tl-st")].map((b) => b.textContent)).toEqual(["todo", "writing", "done"]);
		stages.querySelector("button")!.click();
		expect(app.workspace.openLinkText).toHaveBeenCalledWith(FC_PATH, "", false);
	});

	it("the dropdown is valued at the stored stage and a change goes to plugin.setWrittenFrom, writing no note", async () => {
		const { row, plugin, app } = await openTab({ fileClasses: true, writtenFrom: "writing" });
		const sel = row("Counts as written from").querySelector("select")!;
		expect(sel.value).toBe("writing");
		sel.value = "done";
		sel.dispatchEvent(new Event("change"));
		await flush();
		expect(plugin.setWrittenFrom).toHaveBeenCalledWith("done");
		expect(sel.value).toBe("done");
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		expect(app.vault.modify).not.toHaveBeenCalled();
	});
});

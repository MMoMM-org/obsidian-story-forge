/**
 * Spec 016 T5.3 (Codex sections as catalog views), end to end in real Obsidian, on a COPY of
 * test/StoryForge with Dataview enabled. One launch; the steps run in order on the same vault (a
 * journey: each builds on the one before). Items refer to docs/live-testing.md › Spec 016.
 *
 *   npm run build && STORY_FORGE_LIVE_PLUGINS=dataview npx vitest run --config vitest.live.config.ts test/live/codexSections.test.ts
 *
 * Dataview is added to the launch whether or not STORY_FORGE_LIVE_PLUGINS names it; the test vault
 * must hold `.obsidian/plugins/dataview/main.js`. STORY_FORGE_LIVE_SCREENSHOTS=1 also captures the
 * Workbench (desktop, light) per state into test/live/output/screenshots-016-<ts>/.
 *
 * Automated: C6a (fresh story files → seven section notes), C1a–C1d, C3a, C8a–C8b, C1c, C1f/X1
 * (list and DataArray cells stay links), C7b/C7c/X2 (Library toggle and move redraw the open
 * Codex), C5b (broken query → error in that section only), C5d/X3 (debounced redraw while typing
 * in frontmatter, observed with a MutationObserver), C2a–C2d and X4 (Dataview off: native lists,
 * user sections hidden behind the hint, its link opens the Library entry), X1 cold-start stand-in
 * (re-enabling Dataview redraws the open Codex from the views without any action), X7 (mobile
 * emulation, Dataview on: DQL sections draw; last step, best effort).
 *
 * Manual (not automatable here, or covered elsewhere):
 * - C1e, C4, C6b–C6f, C7a/C7d–C7f, C8c–C8f, X5: AUTO in unit/integration tests (see the chapter).
 * - C3b edit mode ✎: AUTO in test/integration/codex-sections.test.ts; not repeated live.
 * - C5a quick switching and the shimmer skeleton: a transient state; no stable live assertion.
 * - C5c delete scenes-here.md: would need the story files dialog's Missing state as well; left manual.
 * - X1 true cold start (restart Obsidian with a location open): a restart re-runs the launch and
 *   restricted-mode handling; the re-enable step stands in for `dataview:index-ready`.
 * - X6 slow `data.json` read at startup: cannot be slowed from outside the plugin.
 * - X7 Dataview off on mobile, and the look on a real device.
 * - Visual review of the screenshots (they are evidence, not assertions).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme } from "./capture";
import { describeDiff, diffSnapshots, snapshotVault, type Snapshot } from "./disk";
import { STORY_FILE_FOLDERS } from "./fixtures";
import { SEL, setUpStoryFiles } from "./flows";
import { launch, type Session } from "./harness";
import { liveContext } from "./liveContext";
import { lit, snippet } from "./page";
import { runLog } from "./runLog";
import {
	ascendingColumn, breakSort, dataviewIndexed, labels, LIST_CELLS_NAME, LIST_CELLS_PATH, listCellsSection, LOCATION_PATH,
	markdownCells, openCodexTab, openFollowed, readNote, redrawVerdict, SCENE_PATH, SCENES_HERE_PATH, scenesAt, SECTION_NOTES,
	SECTIONS_FOLDER, sectionNamed, startRedrawCounter, stopRedrawCounter, TIMELINE_NAME, TIMELINE_PATH, typeIntoFrontmatter,
	untilCodex, writeNote, type CodexProbe,
} from "./sections";
import type { VaultSpec } from "./vault";

const { cfg, skip: noObsidian } = liveContext();
const DATAVIEW_SOURCE = path.join(cfg.vaultSource, ".obsidian", "plugins", "dataview", "main.js");
const skip = noObsidian ?? (fs.existsSync(DATAVIEW_SOURCE) ? null : `spec 016 live run needs Dataview in the test vault: ${DATAVIEW_SOURCE} is missing`);

const LOCATION = "The Salty Gull";
const SCENES_HERE = "Scenes here";
const PLOTLINES = "Plotlines";
const DEBOUNCE_MS = 200;

let s: Session;
let shotsDir = "";
/** Scene names the location's view table showed (C1a), for the native list (C2a). */
let viewScenes: string[] = [];

function spec(): VaultSpec {
	return {
		// Story files and section notes are written by "Set up story files" so they carry install records.
		drop: [...STORY_FILE_FOLDERS, SECTIONS_FOLDER],
		files: { [LIST_CELLS_PATH]: listCellsSection() },
		extraPlugins: [...new Set([...cfg.extraPlugins, "dataview"])],
	};
}

/** Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1); a failed capture is logged, never fails the step. */
async function shot(stateId: string): Promise<void> {
	if (!cfg.screenshots) return;
	try {
		if (shotsDir === "") {
			shotsDir = path.join(cfg.outputDir, `screenshots-016-${runLog(cfg.outputDir).stamp}`);
			fs.mkdirSync(shotsDir, { recursive: true });
			await setTheme(s.driver, "light");
		}
		await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, { stateId, variant: { device: "desktop", theme: "light" }, subject: SEL.workbench });
	} catch (err) {
		s.log.line(`[live] capture ${stateId} failed: ${String(err)}`);
	}
}

/** Open `notePath` and wait until the Workbench Codex shows it with `accept`. */
async function show(notePath: string, accept: (p: CodexProbe) => boolean, what: string): Promise<CodexProbe> {
	await openFollowed(s.driver, notePath);
	return untilCodex(s.driver, accept, what);
}

describe.skipIf(skip !== null)("spec 016 T5.3: Codex sections as catalog views in the test vault", () => {
	beforeAll(async () => {
		s = await launch(cfg, spec(), "codex sections e2e");
		await s.driver.until<boolean>(`(() => !!app.plugins.plugins.dataview)()`, (v) => v, "Dataview to load", 30_000);
		await s.driver.until<boolean>(`(() => { const p = app.plugins.plugins.dataview; return !!p?.api && (p.index?.initialized === true || p.api.index?.initialized === true); })()`, (v) => v, "the Dataview index", 60_000);
		await setUpStoryFiles(s.driver, SCENES_HERE_PATH);
		await s.driver.closeAll();
	}, 300_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	it("C6a: Set up story files writes the seven section notes into 00 Meta/Sections", async () => {
		const present = await s.driver.eval<string[]>(`${lit(SECTION_NOTES)}.filter((p) => app.vault.getAbstractFileByPath(p) !== null)`);
		expect(present).toEqual(SECTION_NOTES);
	});

	it("C1a/C1b: the location's Scenes here is drawn from the view as a Scene · Day · Status table", async () => {
		await openCodexTab(s.driver);
		const p = await show(LOCATION_PATH, (x) => x.title.includes(LOCATION) && sectionNamed(x, SCENES_HERE)?.view === true, "Scenes here drawn from its view");
		expect(p.tab).toBe("Codex");
		const sec = sectionNamed(p, SCENES_HERE);
		expect(sec?.viewTitle).toBe(SCENES_HERE_PATH);
		expect(sec?.headers).toEqual(["Scene", "Day", "Status"]);
		const rows = sec?.rows ?? [];
		expect(rows.length).toBeGreaterThan(0);
		expect(sec?.count).toBe(rows.length);
		expect(ascendingColumn(rows, 1)).toBe(true);
		viewScenes = rows.map((r) => r[0]?.text ?? "");
		expect([...viewScenes].sort()).toEqual(await scenesAt(s.driver, LOCATION));
		expect(rows.every((r) => (r[0]?.links.length ?? 0) === 1)).toBe(true);
		await shot("C1a");
	}, 90_000);

	it("C1d: a click on a scene row drills into it, Back returns, and no note changes", async () => {
		const before: Snapshot = snapshotVault(s.vaultDir);
		const scene = path.basename(SCENE_PATH, ".md");
		await s.driver.click(`${SEL.workbench} table.sf-vtable [data-sf-link="${SCENE_PATH}"]`);
		await untilCodex(s.driver, (p) => p.back && sectionNamed(p, PLOTLINES) !== undefined, `the drill into ${scene}`);
		await s.driver.click(`${SEL.workbench} .sf-back`);
		await untilCodex(s.driver, (p) => !p.back && sectionNamed(p, SCENES_HERE)?.view === true, "Back to the location");
		expect(describeDiff(diffSnapshots(before, snapshotVault(s.vaultDir)))).toBe("(no differences)");
	}, 60_000);

	it("C3a: the scene's Plotlines come from scene-plotlines.md as link rows", async () => {
		const p = await show(SCENE_PATH, (x) => sectionNamed(x, PLOTLINES)?.view === true, "Plotlines drawn from its view");
		const sec = sectionNamed(p, PLOTLINES);
		expect(sec?.headers).toBeNull();
		expect(sec?.viewTitle).toBe(`${SECTIONS_FOLDER}/scene-plotlines.md`);
		expect(sec?.items.map((i) => i.text)).toEqual(["The Dying Light"]);
		expect(sec?.items.every((i) => i.links.length === 1)).toBe(true);
		await shot("C3a");
	}, 60_000);

	it("C8a/C8b: Library › Sections › Import from vault imports the user sections with the section wording", async () => {
		await s.driver.openSettings("library");
		await s.driver.click(".sf-cs-add .sf-lb-addbtn", "Import from vault");
		await s.driver.untilVisible(".modal.sf-catalog-modal .sf-catalog-name");
		const names = await s.driver.run<string[]>(`return __texts(".modal.sf-catalog-modal .sf-catalog-name");`);
		expect(names).toEqual(expect.arrayContaining([TIMELINE_NAME, LIST_CELLS_NAME]));
		expect(names).not.toContain(SCENES_HERE);
		expect(names).not.toContain(PLOTLINES);
		for (const [name, kinds] of [[TIMELINE_NAME, "location"], [LIST_CELLS_NAME, "scene"]] as const) {
			await s.driver.click(".modal.sf-catalog-modal .sf-catalog-name", name, true);
			await s.driver.untilVisible(".modal.sf-catalog-modal .sf-import-shows-on", `Shows on ${kinds} notes. Change this in Library › Sections.`);
			await s.driver.click(".modal.sf-catalog-modal .sf-catalog-act .mod-cta");
			await s.driver.untilVisible(".modal.sf-catalog-modal .sf-catalog-feedback-text", `Imported ${name}. It is in Library › Sections and shows on ${kinds} notes.`, 15_000);
		}
		await s.driver.closeAll();
	}, 90_000);

	it("C1c: Timeline here draws after Scenes here, with the view label", async () => {
		const p = await show(LOCATION_PATH, (x) => sectionNamed(x, TIMELINE_NAME)?.view === true && sectionNamed(x, SCENES_HERE)?.view === true, "Timeline here on the location");
		const order = labels(p);
		expect(order.indexOf(TIMELINE_NAME)).toBeGreaterThan(order.indexOf(SCENES_HERE));
		const tl = sectionNamed(p, TIMELINE_NAME);
		expect(tl?.viewTitle).toBe(TIMELINE_PATH);
		expect(tl?.headers).toEqual(["Scene", "When", "POV"]);
		await shot("C1c");
	}, 60_000);

	it("C1f/X1: cells holding lists (plain arrays and DataArrays) render links, never [[…]] text", async () => {
		const loc = await untilCodex(s.driver, (x) => sectionNamed(x, TIMELINE_NAME) !== undefined, "Timeline here");
		const tlRows = sectionNamed(loc, TIMELINE_NAME)?.rows ?? [];
		expect(markdownCells(tlRows)).toEqual([]);
		const p = await show(SCENE_PATH, (x) => sectionNamed(x, LIST_CELLS_NAME)?.view === true, `${LIST_CELLS_NAME} on the scene`);
		const sec = sectionNamed(p, LIST_CELLS_NAME);
		expect(sec?.error).toBeNull();
		const rows = sec?.rows ?? [];
		expect(rows.length).toBeGreaterThan(0);
		expect(markdownCells(rows)).toEqual([]);
		// The DataArray column: every scene at this location, as links.
		expect(rows.some((r) => (r[0]?.links.length ?? 0) >= 2)).toBe(true);
		expect(rows.some((r) => (r[1]?.links.length ?? 0) >= 2)).toBe(true);
	}, 60_000);

	it("C7b/C7c/X2: a Library › Sections toggle and move redraw the open Codex live", async () => {
		await show(LOCATION_PATH, (x) => sectionNamed(x, TIMELINE_NAME) !== undefined, "the location with Timeline here");
		await s.driver.openSettings("library");
		const box = `input[aria-label="Show ${TIMELINE_NAME} in Locations"]`;
		await s.driver.click(box);
		await untilCodex(s.driver, (p) => sectionNamed(p, TIMELINE_NAME) === undefined && sectionNamed(p, SCENES_HERE) !== undefined, "Timeline here to leave the open Codex");
		await s.driver.click(box);
		await untilCodex(s.driver, (p) => sectionNamed(p, TIMELINE_NAME)?.view === true, "Timeline here to come back");
		await s.driver.click(`button[aria-label="Move ${SCENES_HERE} down in Locations"]`);
		const moved = await untilCodex(s.driver, (p) => { const o = labels(p); return o.includes(TIMELINE_NAME) && o.indexOf(TIMELINE_NAME) < o.indexOf(SCENES_HERE); }, "Timeline here above Scenes here");
		expect(sectionNamed(moved, SCENES_HERE)?.view).toBe(true);
		await shot("C7c");
		await s.driver.click(`button[aria-label="Move ${SCENES_HERE} up in Locations"]`);
		await untilCodex(s.driver, (p) => { const o = labels(p); return o.indexOf(SCENES_HERE) < o.indexOf(TIMELINE_NAME); }, "Scenes here back on top");
		await s.driver.closeAll();
	}, 90_000);

	it("C5b: a broken query shows Dataview's error in that section only", async () => {
		const original = await readNote(s.driver, SCENES_HERE_PATH);
		await writeNote(s.driver, SCENES_HERE_PATH, breakSort(original));
		try {
			await openFollowed(s.driver, SCENE_PATH);
			const p = await show(LOCATION_PATH, (x) => x.title.includes(LOCATION) && typeof sectionNamed(x, SCENES_HERE)?.error === "string", "the error in Scenes here");
			expect(sectionNamed(p, SCENES_HERE)?.error).toMatch(/^Dataview: /);
			expect(sectionNamed(p, TIMELINE_NAME)?.error).toBeNull();
			expect(sectionNamed(p, TIMELINE_NAME)?.rows?.length ?? 0).toBeGreaterThan(0);
			expect(p.sections.filter((x) => x.error !== null).map((x) => x.label)).toEqual([SCENES_HERE]);
			await shot("C5b");
		} finally {
			await writeNote(s.driver, SCENES_HERE_PATH, original);
		}
		await openFollowed(s.driver, SCENE_PATH);
		await show(LOCATION_PATH, (x) => x.title.includes(LOCATION) && (sectionNamed(x, SCENES_HERE)?.rows?.length ?? 0) > 0, "Scenes here repaired");
	}, 90_000);

	it("C5d/X3: typing in the open note's frontmatter redraws once, after the 200 ms debounce", async () => {
		const original = await readNote(s.driver, SCENE_PATH);
		await show(SCENE_PATH, (x) => sectionNamed(x, PLOTLINES)?.view === true, "the scene");
		expect(await s.driver.eval<boolean>(startRedrawCounter())).toBe(true);
		const edits = await s.driver.eval<number[]>(typeIntoFrontmatter(SCENE_PATH, "when", ["N", "Ni", "Nig", "Nigh", "Night", "Night 1"], 60), 30_000);
		await new Promise((r) => setTimeout(r, 1500));
		const redraws = await s.driver.eval<number[]>(stopRedrawCounter());
		const v = redrawVerdict(edits, redraws, DEBOUNCE_MS);
		s.log.line(`[live] X3 edits at ${JSON.stringify(edits.map((t) => Math.round(t - (edits[0] ?? 0))))} ms, redraws at ${JSON.stringify(redraws.map((t) => Math.round(t - (edits[0] ?? 0))))} ms`);
		await writeNote(s.driver, SCENE_PATH, original);
		expect(v.during).toEqual([]);
		expect(v.early).toEqual([]);
		expect(v.count).toBeGreaterThanOrEqual(1);
		expect(v.count).toBeLessThan(edits.length);
	}, 60_000);

	it("C2a/C2b: with Dataview off the location shows the built-in list and the hint", async () => {
		await s.driver.eval(`(async () => { await app.plugins.disablePlugin("dataview"); return true; })()`);
		await s.driver.until<boolean>(`(() => !app.plugins.plugins.dataview)()`, (v) => v, "Dataview to unload");
		await openFollowed(s.driver, SCENE_PATH);
		const p = await show(LOCATION_PATH, (x) => x.title.includes(LOCATION) && x.hint !== null && sectionNamed(x, SCENES_HERE)?.view === false, "the native Scenes here and the hint");
		const sec = sectionNamed(p, SCENES_HERE);
		expect(sec?.headers).toBeNull();
		expect(sec?.viewTitle).toBeNull();
		// Native rows are sorted by name (C2a); compared by their link targets, so a trailing tag does not count.
		const names = (sec?.items ?? []).flatMap((i) => i.links).map((l) => path.basename(l, ".md"));
		expect(names).toEqual([...viewScenes].sort((a, b) => a.localeCompare(b)));
		expect(sectionNamed(p, TIMELINE_NAME)).toBeUndefined();
		expect(p.hint).toEqual({ text: "1 section needs Dataview.", link: "Sections in the Library…" });
		await shot("C2a");
	}, 60_000);

	it("C2d: Library › Sections reads needs Dataview for the user section, built-in list for Scenes here", async () => {
		await s.driver.openSettings("library");
		const src = (name: string): string => snippet(`
const row = __all(".sf-cs-group[data-kind='location'] .sf-cs-item").find((r) => __text(r.querySelector(".sf-lb-name")) === ${lit(name)});
return row ? __text(row.querySelector(".sf-cs-src")) : "";`);
		expect(await s.driver.until<string>(src(TIMELINE_NAME), (t) => t !== "", "the Timeline here row")).toBe("needs Dataview");
		expect(await s.driver.until<string>(src(SCENES_HERE), (t) => t !== "", "the Scenes here row")).toBe("built-in list");
		await s.driver.closeAll();
	}, 60_000);

	it("C2c/X4: the hint's link opens Settings on the Library entry", async () => {
		await s.driver.click(`${SEL.workbench} .sf-dv-hint-link`);
		await s.driver.until<boolean>(snippet(`return __all(".setting-item.sf-entry-highlight .setting-item-name").some((n) => n.textContent === "Library");`), (v) => v, "the highlighted Library entry");
		await s.driver.closeAll();
	}, 30_000);

	it("X1 stand-in: re-enabling Dataview redraws the open Codex from the views without any action", async () => {
		await s.driver.eval(`(async () => { await app.plugins.enablePlugin("dataview"); return true; })()`);
		await s.driver.until<boolean>(`(() => { const p = app.plugins.plugins.dataview; return !!p?.api && (p.index?.initialized === true || p.api.index?.initialized === true); })()`, (v) => v, "the Dataview index again", 60_000);
		expect(await dataviewIndexed(s.driver)).toBe(true);
		const p = await untilCodex(s.driver, (x) => x.hint === null && sectionNamed(x, SCENES_HERE)?.view === true && sectionNamed(x, TIMELINE_NAME)?.view === true, "the views to come back on index-ready", 30_000);
		expect(p.title).toContain(LOCATION);
	}, 90_000);

	it("X7: on mobile emulation, Dataview on, the DQL sections draw (last step)", async () => {
		await s.driver.closeAll();
		await setDevice(s.driver, "phone");
		await s.driver.until<boolean>(`(() => { const p = app.plugins.plugins.dataview; return !!p?.api && (p.index?.initialized === true || p.api.index?.initialized === true); })()`, (v) => v, "the Dataview index on mobile", 60_000);
		await s.driver.command("story-forge:open-panel");
		await openFollowed(s.driver, LOCATION_PATH);
		const p = await untilCodex(s.driver, (x) => x.title.includes(LOCATION) && sectionNamed(x, SCENES_HERE)?.view === true, "Scenes here from its view on mobile", 30_000);
		expect(sectionNamed(p, SCENES_HERE)?.headers).toEqual(["Scene", "Day", "Status"]);
		expect(await s.driver.run<number>(`return __all(".modal").filter(__visible).length;`)).toBe(0);
	}, 120_000);
});

describe.skipIf(skip === null)("spec 016 T5.3 live", () => {
	it.skip(skip ?? "", () => undefined);
});

/**
 * Spec 020 T5.2 (the scene status vocabulary of the FileClass, #15), end to end in real Obsidian,
 * on a COPY of test/StoryForge (the seed vault and the generated fc-scene.md in the repo are never
 * written). One launch per device: Obsidian's mobile emulation reloads the window, so the phone
 * run sets the device first on its own launch. Within a launch the steps run in order.
 *
 *   npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/sceneStages.test.ts
 *
 * The three-stage case edits the temp vault's `00 Meta/FileClasses/fc-scene.md` through Obsidian
 * (`vault.modify`) to `status: todo, writing, done`. Every scene of the book then holds a value not
 * in the list (`draft`, `outline`). The shipped FileClass is written back at the end of each launch,
 * also when a step fails (afterAll), and its bytes are compared with the seed's.
 *
 * Desktop, in the book scope (Wardens of Moonharbor, six scenes), data.json with
 * `writtenFrom: "revised"` (the M7d story: chosen under the six stages):
 * - M1b: the shipped list draws the six stage columns and No status, none of them marked as not in
 *   the list; Settings › Scene stages shows the six stages from fc-scene and no fallback note.
 * - M2: three stages → todo, writing, done, then `draft` and `outline` as columns marked
 *   `data-sf-col-unknown` ("· not in the list", no drop hint), then No status; their cards carry the
 *   "not in the stage list" badge and announcement. Nothing but the FileClass is written.
 * - M3b: a real mouse drag of a `draft` card over the `outline` column marks it refused, outlines
 *   nothing; the drop writes nothing.
 * - M3a: a drag of a `draft` card onto `writing` outlines it; the drop writes `status: writing` (and
 *   `order`); one undo restores every note.
 * - M7d/M7a: the Scene stages group shows the three stages, the source line "From fc-scene · …",
 *   Open FileClass, and under "Counts as written from" one fallback note ("revised" is gone, so
 *   done). Changing the dropdown twice leaves at most one fallback note (none, as the stored stage is
 *   now in the list): the note never stacks across redraws (Phase 4 drift review).
 * - Restore: the shipped FileClass is back byte for byte; the Board and Settings follow it again.
 * Phone (emulateMobile), M9a/M9b: the three-stage Board with its unknown columns, and the Scene
 * stages group; nothing but the FileClass is written; the FileClass is restored.
 *
 * STORY_FORGE_LIVE_SCREENSHOTS=1 captures M1b, M2a (the mockup's M2; in light it is M10b), M3a, M3b,
 * M7d, M7a (desktop) and M9a, M9b (phone), each dark and light, into
 * test/live/output/screenshots-020-<ts>/; a failed capture is logged, never fails a step.
 *
 * Manual: comparing the screenshots with docs/XDD/specs/020-management-view-config/mockups.html,
 * the badge contrast in the light theme by eye against M10, the not-allowed cursor of M3b (CDP
 * screenshots draw no cursor), a touch drag on a real phone, and the Timeline, Plotgrid and
 * Navigator under the three stages (covered in jsdom by the spec 020 integration tests, T5.1).
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme, type CaptureRequest } from "./capture";
import { describeDiff, diffSnapshots, frontmatterOf, isSameSnapshot, restoredProblems, snapshotVault, type Snapshot } from "./disk";
import { PAUSE } from "./driver";
import { SCENES_FOLDER } from "./fixtures";
import { SEL } from "./flows";
import { launch, type Session } from "./harness";
import {
	boardCardsProbe, chooseWrittenFrom, fileClassWithStages, KB, openBoard, openSceneStages, outlinedColumns, refusedColumns,
	SCENE_FILECLASS, sceneStagesProbe, startDrag, untilColumns, writeThroughVault,
	type CardView, type ColumnView, type SceneStagesView,
} from "./kanban";
import { liveContext } from "./liveContext";
import type { Device, Theme } from "./mockups";
import { lit } from "./page";
import { runLog } from "./runLog";
import { defaultPluginData, type VaultSpec } from "./vault";

const { cfg, skip } = liveContext();

const S1 = `${SCENES_FOLDER}/Scene 1 - The Extinguished Fire.md`;
const S2 = `${SCENES_FOLDER}/Scene 2 - The Salty Gull.md`;
const S3 = `${SCENES_FOLDER}/Scene 3 - The Black Cliffs.md`;
const S4 = `${SCENES_FOLDER}/Scene 4 - The Signal Tower.md`;
const S5 = `${SCENES_FOLDER}/Scene 5 - A Message in Salt.md`;
const S6 = `${SCENES_FOLDER}/Scene 6 - The Long Watch.md`;
const SCENES = [S1, S2, S3, S4, S5, S6];

const BOOK = "20 Planning/Wardens of Moonharbor.md";
const DATA_JSON = ".obsidian/plugins/story-forge/data.json";

const SHIPPED_STAGES = ["idea", "outline", "draft", "revised", "done", "final"];
const THREE_STAGES = ["todo", "writing", "done"];
const SOURCE_LINE = `From fc-scene · ${SCENE_FILECLASS}`;
const FALLBACK = "“revised” is no longer a stage, so the last stage, done, is used.";

/** A column as the mockup names it: key, header, count, role, the cards in order. */
type Col = readonly [key: string, label: string, count: number | null, role: ColumnView["role"], cards: readonly string[]];

/** M1b: the shipped list, as spec 019's Status board. */
const SHIPPED_BOARD: readonly Col[] = [
	["status:idea", "idea", 0, "value", []],
	["status:outline", "outline", 3, "value", [S3, S4, S5]],
	["status:draft", "draft", 3, "value", [S1, S2, S6]],
	["status:revised", "revised", 0, "value", []],
	["status:done", "done", 0, "value", []],
	["status:final", "final", 0, "value", []],
	["none", "No status", 0, "none", []],
];

/** M2: the list in list order, then the values not in it by name, then No status. */
const THREE_STAGE_BOARD: readonly Col[] = [
	["status:todo", "todo", 0, "value", []],
	["status:writing", "writing", 0, "value", []],
	["status:done", "done", 0, "value", []],
	["status:draft", "draft · not in the list", 3, "unknown", [S1, S2, S6]],
	["status:outline", "outline · not in the list", 3, "unknown", [S3, S4, S5]],
	["none", "No status", 0, "none", []],
];

/** M3a: The Salty Gull moved out of `draft` onto `writing`. */
const MOVED_BOARD: readonly Col[] = [
	["status:todo", "todo", 0, "value", []],
	["status:writing", "writing", 1, "value", [S2]],
	["status:done", "done", 0, "value", []],
	["status:draft", "draft · not in the list", 2, "unknown", [S1, S6]],
	["status:outline", "outline · not in the list", 3, "unknown", [S3, S4, S5]],
	["none", "No status", 0, "none", []],
];

/** The M7d story: "Counts as written from" was chosen as `revised` under the six stages. */
const vaultSpec = (): VaultSpec => ({ pluginData: { settings: { ...defaultPluginData().settings, writtenFrom: "revised" } } });

const shippedFileClass = (): string => fs.readFileSync(path.join(cfg.vaultSource, SCENE_FILECLASS), "utf8");

const asCols = (cols: readonly ColumnView[]): Col[] => cols.map((c) => [c.key, c.label, c.count, c.role, c.cards.map((x) => x.path)] as const);

const keysOf = (board: readonly Col[]): string => board.map((c) => c[0]).join(",");

/** Wait until the Board draws exactly `board`'s columns (the list it follows has arrived). */
async function untilBoard(s: Session, board: readonly Col[], what: string): Promise<ColumnView[]> {
	return untilColumns(s.driver, (cols) => cols.map((c) => c.key).join(",") === keysOf(board), what, 20_000);
}

/** Every card sits in the column its own `data-sf-card-col` names. */
function misplacedCards(cols: readonly ColumnView[]): string[] {
	return cols.flatMap((c) => c.cards.filter((x) => x.col !== c.key).map((x) => `${x.path} in ${c.key} says ${x.col}`));
}

let shotsDir = "";

/** Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1), dark then light. A failed capture is logged, never fails the step. */
async function shots(s: Session, stateId: string, device: Device, subject: string, opts: { fit?: "content" | "none"; reveal?: CaptureRequest["reveal"] } = {}): Promise<void> {
	if (!cfg.screenshots) return;
	for (const theme of ["dark", "light"] as const satisfies readonly Theme[]) {
		try {
			if (shotsDir === "") {
				shotsDir = path.join(cfg.outputDir, `screenshots-020-${runLog(cfg.outputDir).stamp}`);
				fs.mkdirSync(shotsDir, { recursive: true });
			}
			await setTheme(s.driver, theme);
			await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, { stateId, variant: { device, theme }, subject, ...(opts.fit === undefined ? {} : { fit: opts.fit }), ...(opts.reveal === undefined ? {} : { reveal: opts.reveal }) });
		} catch (err) {
			s.log.line(`[live] capture ${stateId} (${device}, ${theme}) failed: ${String(err)}`);
		}
	}
	await setTheme(s.driver, "dark").catch(() => undefined);
}

/**
 * Make `note` the active file in a Markdown tab, then bring the Anvil forward on its Board: the
 * Anvil follows the last active note, so its scope is `note`'s. Waits for `cards` cards.
 */
async function scopeBoard(s: Session, note: string, cards: number): Promise<ColumnView[]> {
	const ok = await s.driver.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(note)});
if (!f) return false;
const leaf = app.workspace.getLeavesOfType("markdown")[0] ?? app.workspace.getLeaf("tab");
await leaf.openFile(f);
app.workspace.setActiveLeaf(leaf, { focus: true });
return app.workspace.getActiveFile()?.path === ${lit(note)};
})()`);
	if (!ok) throw new Error(`cannot make ${note} the active note`);
	await openBoard(s.driver);
	const cols = await untilColumns(s.driver, (c) => c.reduce((n, col) => n + col.cards.length, 0) === cards, `the Board of ${note} with ${cards} scenes`);
	s.log.line(`[live] Board scope: ${note}`);
	return cols;
}

const sceneFm = (root: string, rel: string): Record<string, unknown> | null => frontmatterOf(fs.readFileSync(path.join(root, rel), "utf8"));

/** Poll `rel`'s frontmatter on disk until `accept`; returns it. */
async function untilOnDisk(s: Session, rel: string, accept: (fm: Record<string, unknown>) => boolean, what: string, timeoutMs = 10_000): Promise<Record<string, unknown>> {
	const end = Date.now() + timeoutMs;
	let last: Record<string, unknown> | null = null;
	while (Date.now() < end) {
		last = sceneFm(s.vaultDir, rel);
		if (last !== null && accept(last)) return last;
		await PAUSE(150);
	}
	throw new Error(`timed out waiting for ${what} in ${rel} on disk; last frontmatter: ${JSON.stringify(last)}`);
}

/** The frontmatter keys whose values differ between `before` and the disk, per scene. */
function changedKeys(before: Snapshot, root: string): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const rel of SCENES) {
		const was = frontmatterOf((before.get(rel) ?? Buffer.alloc(0)).toString("utf8")) ?? {};
		const now = sceneFm(root, rel) ?? {};
		const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => !isDeepStrictEqual(was[k], now[k])).sort();
		if (keys.length > 0) out[rel] = keys;
	}
	return out;
}

function expectUntouched(before: Snapshot, root: string): void {
	const diff = diffSnapshots(before, snapshotVault(root));
	expect(isSameSnapshot(diff), describeDiff(diff)).toBe(true);
}

/** Every note has the values and body of `before`; byte-level differences are logged. */
function expectRestored(s: Session, before: Snapshot): void {
	const after = snapshotVault(s.vaultDir);
	const diff = diffSnapshots(before, after);
	if (!isSameSnapshot(diff)) s.log.line(`[live] layout-only changes: ${describeDiff(diff).replace(/\n/g, "; ")}`);
	expect(restoredProblems(before, after)).toEqual([]);
}

/** One ↶ (the palette command, the same journal as the Anvil's ↶), then wait for the restore. */
async function undoTo(s: Session, before: Snapshot): Promise<void> {
	await PAUSE(500);
	await s.driver.command("story-forge:undo-last-change");
	const end = Date.now() + 10_000;
	while (Date.now() < end && restoredProblems(before, snapshotVault(s.vaultDir)).length > 0) await PAUSE(150);
	expectRestored(s, before);
	await PAUSE(400);
}

/**
 * The temp vault's scene FileClass, switched to `stages` through Obsidian and back. `restore`
 * writes the shipped text back and waits until the bytes on disk are the seed's; it is a no-op
 * when nothing was switched, so afterAll can always call it.
 */
function fileClassSwitch(s: () => Session): { toStages: (stages: readonly string[]) => Promise<void>; restore: () => Promise<void> } {
	const shipped = shippedFileClass();
	let switched = false;
	const onDisk = (): string => fs.readFileSync(path.join(s().vaultDir, SCENE_FILECLASS), "utf8");
	return {
		toStages: async (stages) => {
			if (onDisk() !== shipped) throw new Error(`${SCENE_FILECLASS} in the temp vault is not the shipped one`);
			switched = true;
			await writeThroughVault(s().driver, SCENE_FILECLASS, fileClassWithStages(shipped, stages));
		},
		restore: async () => {
			if (!switched) return;
			await writeThroughVault(s().driver, SCENE_FILECLASS, shipped);
			const end = Date.now() + 10_000;
			while (Date.now() < end && onDisk() !== shipped) await PAUSE(150);
			if (onDisk() !== shipped) throw new Error(`${SCENE_FILECLASS} was not restored to the shipped bytes`);
			switched = false;
			s().log.line(`[live] restored the shipped ${SCENE_FILECLASS}`);
		},
	};
}

/** The cards of the columns not in the list carry the "not in the stage list" badge and wording. */
async function expectUnknownCards(s: Session, cols: readonly ColumnView[]): Promise<void> {
	const views = await s.driver.eval<Record<string, CardView>>(boardCardsProbe());
	for (const col of cols.filter((c) => c.role === "unknown")) {
		const value = col.key.slice("status:".length);
		for (const { path: p } of col.cards) {
			const card = await s.driver.run<{ badge: string | null; unknown: boolean; title: string | null; label: string | null } | null>(`
const card = __find(${lit(KB.card(p))});
if (!card) return null;
const b = card.querySelector(".sf-tl-st");
return { badge: b ? (b.firstChild?.textContent ?? "").trim() : null, unknown: !!b && b.classList.contains("sf-st--unknown"), title: b ? b.getAttribute("title") : null, label: card.getAttribute("aria-label") };`);
			expect({ path: p, badge: card?.badge, unknown: card?.unknown, title: card?.title }).toEqual({ path: p, badge: value, unknown: true, title: "Not in the stage list" });
			expect(card?.label?.startsWith(`${views[p]?.title ?? "?"} — ${value}, not in the stage list.`), `${p}: ${card?.label ?? "(no label)"}`).toBe(true);
		}
	}
}

/** The columns not in the list: no drop hint, an aria label that says so (M2). */
async function expectUnknownColumns(s: Session, cols: readonly ColumnView[]): Promise<void> {
	for (const col of cols.filter((c) => c.role === "unknown")) {
		expect({ key: col.key, hint: col.hint }).toEqual({ key: col.key, hint: null });
		const label = await s.driver.run<string | null>(`return __find(${lit(KB.column(col.key))})?.getAttribute("aria-label") ?? null;`);
		const n = col.cards.length;
		expect(label).toBe(`${col.key.slice("status:".length)}, not in the stage list, ${n} ${n === 1 ? "scene" : "scenes"}`);
	}
}

const stagesOf = (v: SceneStagesView): string[] => v.stages.map((b) => b.text);

describe.skipIf(skip !== null)("spec 020 T5.2: the Board follows the scene FileClass (desktop)", () => {
	let s: Session;
	let initial: Snapshot;
	let afterSwitch: Snapshot;
	const fc = fileClassSwitch(() => s);

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "scene stages e2e (desktop)");
		await s.driver.closeAll();
		initial = snapshotVault(s.vaultDir);
	}, 120_000);

	afterAll(async () => {
		try {
			await fc.restore();
		} catch (err) {
			s?.log.line(`[live] FAIL restoring ${SCENE_FILECLASS}: ${String(err)}`);
		} finally {
			await s?.close();
		}
	}, 60_000);

	it("M1b: the shipped list draws the six stage columns; Settings shows them from fc-scene", async () => {
		await scopeBoard(s, BOOK, 6);
		const cols = await untilBoard(s, SHIPPED_BOARD, "the shipped Status board");
		expect(asCols(cols)).toEqual(SHIPPED_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		await shots(s, "M1b", "desktop", KB.board);

		const view = await openSceneStages(s.driver, (v) => v.stages.length === SHIPPED_STAGES.length, "the six shipped stages");
		expect(view).toEqual({
			heading: "Scene stages",
			stages: SHIPPED_STAGES.map((text) => ({ text, unknown: false })),
			source: [SOURCE_LINE],
			buttons: ["Open FileClass"],
			writtenFrom: { value: "revised", options: SHIPPED_STAGES },
			fallbacks: [],
		});
		await s.driver.closeAll();
		await PAUSE(500);
		expectUntouched(initial, s.vaultDir);
	}, 120_000);

	it("M2: three stages in fc-scene: todo, writing, done, then draft and outline as columns not in the list", async () => {
		await fc.toStages(THREE_STAGES);
		const cols = await untilBoard(s, THREE_STAGE_BOARD, "the three-stage board");
		expect(asCols(cols)).toEqual(THREE_STAGE_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		expect(cols.at(-1)).toMatchObject({ role: "none", hint: "Drop here to clear the status" });
		await expectUnknownColumns(s, cols);
		await expectUnknownCards(s, cols);
		await shots(s, "M2a", "desktop", KB.board);

		// The switch wrote the FileClass and nothing else: no scene was rewritten to fit the list.
		await PAUSE(800);
		const diff = diffSnapshots(initial, snapshotVault(s.vaultDir));
		expect(diff).toEqual({ changed: [SCENE_FILECLASS], added: [], removed: [] });
		afterSwitch = snapshotVault(s.vaultDir);
	}, 120_000);

	it("M3b: a drag over another column not in the list is refused; the drop writes nothing", async () => {
		const drag = await startDrag(s, S1, "status:outline");
		try {
			expect(await refusedColumns(s.driver)).toEqual(["status:outline"]);
			expect(await outlinedColumns(s.driver)).toEqual([]);
			await shots(s, "M3b", "desktop", SEL.anvil, { fit: "none" });
		} finally {
			await drag.release();
		}
		await PAUSE(800);
		expect(await refusedColumns(s.driver)).toEqual([]);
		expectUntouched(afterSwitch, s.vaultDir);
		expect(asCols(await untilBoard(s, THREE_STAGE_BOARD, "the three-stage board"))).toEqual(THREE_STAGE_BOARD);
	}, 120_000);

	it("M3a: a drag out of draft onto writing writes status: writing; one undo restores", async () => {
		const before = snapshotVault(s.vaultDir);
		const drag = await startDrag(s, S2, "status:writing");
		try {
			expect(await outlinedColumns(s.driver)).toEqual(["status:writing"]);
			expect(await refusedColumns(s.driver)).toEqual([]);
			await shots(s, "M3a", "desktop", SEL.anvil, { fit: "none" });
		} finally {
			await drag.release();
		}
		await untilOnDisk(s, S2, (f) => f["status"] === "writing", "status: writing");
		const changed = changedKeys(before, s.vaultDir);
		expect(changed[S2]).toContain("status");
		for (const [rel, keys] of Object.entries(changed)) expect({ rel, keys: keys.filter((k) => k !== "order" && !(rel === S2 && k === "status")) }).toEqual({ rel, keys: [] });
		const moved = await untilColumns(s.driver, (c) => c.find((x) => x.key === "status:writing")?.count === 1, "The Salty Gull under writing");
		expect(asCols(moved)).toEqual(MOVED_BOARD);
		const badge = await s.driver.run<{ text: string; unknown: boolean } | null>(`
const b = __find(${lit(`${KB.card(S2)} .sf-tl-st`)});
return b ? { text: (b.firstChild?.textContent ?? "").trim(), unknown: b.classList.contains("sf-st--unknown") } : null;`);
		expect(badge).toEqual({ text: "writing", unknown: false });

		await undoTo(s, before);
		expect(asCols(await untilColumns(s.driver, (c) => c.find((x) => x.key === "status:writing")?.count === 0, "writing empty again after the undo"))).toEqual(THREE_STAGE_BOARD);
	}, 120_000);

	it("M7d/M7a: Settings shows the three stages from fc-scene; the fallback note never stacks", async () => {
		const view = await openSceneStages(s.driver, (v) => v.stages.length === THREE_STAGES.length, "the three stages in Settings");
		expect(view).toEqual({
			heading: "Scene stages",
			stages: THREE_STAGES.map((text) => ({ text, unknown: false })),
			source: [SOURCE_LINE],
			buttons: ["Open FileClass"],
			writtenFrom: { value: "done", options: THREE_STAGES },
			fallbacks: [FALLBACK],
		});
		await shots(s, "M7d", "desktop", ".sf-ss-stages", { fit: "none", reveal: { selector: ".setting-item:has(.sf-ss-stages)" } });

		// Two changes, each redrawing the row: at most one fallback note at any time, and none once
		// the stored stage is in the list.
		for (const stage of ["writing", "done"]) {
			await chooseWrittenFrom(s.driver, stage);
			const after = await s.driver.until<SceneStagesView | null>(
				sceneStagesProbe(),
				(v) => v !== null && v.writtenFrom?.value === stage && v.fallbacks.length <= 1,
				`"Counts as written from" on ${stage}`,
			);
			await PAUSE(400);
			const settled = await s.driver.eval<SceneStagesView | null>(sceneStagesProbe());
			s.log.line(`[live] fallback notes after choosing ${stage}: ${JSON.stringify(settled?.fallbacks)}`);
			expect(settled?.fallbacks.length ?? 99).toBeLessThanOrEqual(1);
			expect({ stage, fallbacks: settled?.fallbacks, value: after?.writtenFrom?.value }).toEqual({ stage, fallbacks: [], value: stage });
		}
		const end = Date.now() + 10_000;
		let stored: unknown = null;
		while (Date.now() < end) {
			stored = (JSON.parse(fs.readFileSync(path.join(s.vaultDir, DATA_JSON), "utf8")) as { settings?: { writtenFrom?: unknown } }).settings?.writtenFrom;
			if (stored === "done") break;
			await PAUSE(200);
		}
		expect(stored).toBe("done");
		await shots(s, "M7a", "desktop", ".sf-ss-stages", { fit: "none", reveal: { selector: ".setting-item:has(.sf-ss-stages)" } });
		await s.driver.closeAll();
		await PAUSE(500);
		expectRestored(s, afterSwitch);
	}, 120_000);

	it("restore: the shipped fc-scene is back byte for byte; the Board and Settings follow it again", async () => {
		await fc.restore();
		expect(fs.readFileSync(path.join(s.vaultDir, SCENE_FILECLASS), "utf8")).toBe(shippedFileClass());
		await openBoard(s.driver);
		const cols = await untilBoard(s, SHIPPED_BOARD, "the shipped Status board again");
		expect(asCols(cols)).toEqual(SHIPPED_BOARD);
		const view = await openSceneStages(s.driver, (v) => v.stages.length === SHIPPED_STAGES.length, "the six shipped stages again");
		expect(stagesOf(view)).toEqual(SHIPPED_STAGES);
		expect(view.fallbacks).toEqual([]);
		await s.driver.closeAll();
		await PAUSE(500);
		expectRestored(s, initial);
	}, 120_000);
});

describe.skipIf(skip !== null)("spec 020 T5.2: the Board follows the scene FileClass (phone emulation)", () => {
	let s: Session;
	const fc = fileClassSwitch(() => s);

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "scene stages e2e (phone)");
		await setDevice(s.driver, "phone");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => {
		try {
			await fc.restore();
		} catch (err) {
			s?.log.line(`[live] FAIL restoring ${SCENE_FILECLASS}: ${String(err)}`);
		} finally {
			await s?.close();
		}
	}, 60_000);

	it("M9a/M9b: the three-stage Board with its columns not in the list, and the Scene stages group", async () => {
		expect(await s.driver.eval<boolean>(`document.body.classList.contains("is-mobile")`)).toBe(true);
		const initial = snapshotVault(s.vaultDir);
		await scopeBoard(s, BOOK, 6);
		await untilBoard(s, SHIPPED_BOARD, "the shipped Status board");
		try {
			await fc.toStages(THREE_STAGES);
			const cols = await untilBoard(s, THREE_STAGE_BOARD, "the three-stage board");
			expect(asCols(cols)).toEqual(THREE_STAGE_BOARD);
			await expectUnknownColumns(s, cols);
			await shots(s, "M9a", "phone", SEL.anvil, { fit: "none", reveal: { selector: `${KB.column("status:draft")} .sf-kb-col-head`, block: "nearest" } });

			const view = await openSceneStages(s.driver, (v) => v.stages.length === THREE_STAGES.length, "the three stages in Settings");
			expect(stagesOf(view)).toEqual(THREE_STAGES);
			expect(view.source).toEqual([SOURCE_LINE]);
			expect(view.fallbacks).toEqual([FALLBACK]);
			await shots(s, "M9b", "phone", ".sf-ss-stages", { fit: "none", reveal: { selector: ".sf-ss-stages", block: "center" } });
			await s.driver.closeAll();
			await PAUSE(800);
			expect(diffSnapshots(initial, snapshotVault(s.vaultDir))).toEqual({ changed: [SCENE_FILECLASS], added: [], removed: [] });
		} finally {
			await fc.restore();
		}
		await openBoard(s.driver);
		expect(asCols(await untilBoard(s, SHIPPED_BOARD, "the shipped Status board again"))).toEqual(SHIPPED_BOARD);
		expectUntouched(initial, s.vaultDir);
	}, 180_000);
});

describe.skipIf(skip === null)("spec 020 T5.2 live", () => {
	it.skip(skip ?? "", () => undefined);
});

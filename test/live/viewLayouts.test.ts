/**
 * Spec 021 T6.2 (visible columns and lanes, #147), end to end in real Obsidian, on a COPY of
 * test/StoryForge (the seed vault is never written). Two launches on desktop (the second is the
 * restart, on a copy of the first run's vault and its data.json) and one on the phone: Obsidian's
 * mobile emulation reloads the window, so the phone run sets the device first on its own launch.
 * Within a launch the steps run in order.
 *
 *   npm run build && npx vitest run --config vitest.live.config.ts test/live/viewLayouts.test.ts
 *   (add STORY_FORGE_LIVE_SCREENSHOTS=1 for the screenshots)
 *
 * Desktop, in the book scope (Wardens of Moonharbor, six scenes: outline 3, draft 3; the stages
 * idea, outline, draft, revised, done, final from fc-scene):
 * - F10-1/F1-1 (C2a, C3): the Board's "Columns" gets the focus and a trusted Enter opens the panel
 *   under it, inside the Anvil leaf (placeFixed is leaf-relative); Tab reaches the outline checkbox
 *   and Space hides it. The button reads "Columns · 1 hidden", the chip "1 hidden column, 3 scenes ·
 *   Show…" sits after the last value column and before "No status"; Esc closes and the focus is back
 *   on the button.
 * - F7-3 (C4a, C9): Done collapses with its header chevron; a real mouse drag of The Salty Gull
 *   onto the strip writes `status: done` (and `order`) and announces "Dropped in done, collapsed";
 *   one undo restores. ← on the card skips the hidden outline into idea; one undo restores.
 * - F1-1/F1-2 (T1a, P1, P2): Timeline in Swimlane by Character: Mara Stoneway and Jonas Kell hidden
 *   (Mara is in every scene, so hiding one lane alone strands none), the note "1 scene only in a
 *   hidden lane · Lanes…". The Plotgrid bar with "Columns" (The Warden's Oath hidden, no note,
 *   F5-4); the Plotlines bar with "Groups" (The Dying Light hidden, "3 scenes only in hidden groups").
 * - F9-1: every layout step writes data.json and nothing else: no note, no FileClass, no other
 *   plugin file.
 * - F4-1: restart on a copy of the vault with the data.json left on disk: the same layouts are
 *   back in all four views, data.json's `viewLayouts` unchanged.
 * - F12 (S1): Settings › View layouts › Reset… › Cancel, then Reset… › Reset all: `viewLayouts` is
 *   emptied, Group by and the swimlane key stay, no note is written.
 * Phone (emulateMobile), F10-4/F10-5 (C10a, C10b, P3b), measured at 390×844: the Board bar wraps
 * and fits; the header chevron and "…" are shown without hover with a 44 px hit area; the panel is
 * a full-width bottom sheet over a scrim; rows, ▲/▼, Show all and Reset layout are at least 44 px;
 * a tap in a row's checkbox cell outside the checkbox toggles it; Esc returns the focus to the
 * button; the Plotgrid sheet (P3b). Nothing but data.json is written.
 *
 * Where the spec sets no focus rule (the header chevron, the collapsed strip, the settings Reset row
 * back in its first state), the run logs `document.activeElement` as `[live] focus after …`.
 *
 * STORY_FORGE_LIVE_SCREENSHOTS=1 captures C2a, C3, C4a, C9, T1a, P1, P2, S1, S1-confirm (desktop)
 * and C10a, C10b, P3b (phone), each dark and light, into test/live/output/screenshots-021-<ts>/; a
 * failed capture is logged, never fails a step. The light shots stand in for L1.
 *
 * Manual: comparing the screenshots with docs/XDD/specs/021-visible-columns-lanes/mockups.html (the
 * mockups use other sample data), the light-theme contrast of the strip, chip and note text by eye
 * against L1, a touch drag on a real phone, and screen reader speech.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LayoutView, StoredLayout } from "workspace/viewLayout";
import { capture, setDevice, setTheme, type CaptureRequest } from "./capture";
import { describeDiff, diffSnapshots, frontmatterOf, isSameSnapshot, restoredProblems, snapshotVault, type Snapshot } from "./disk";
import { PAUSE } from "./driver";
import { SCENES_FOLDER } from "./fixtures";
import { pressKey, SEL, tap } from "./flows";
import { launch, type Session } from "./harness";
import { boardCardsProbe, chooseGroupBy, focusCard, KB, openBoard, outlinedColumns, startDrag, untilColumns, type CardView, type ColumnView } from "./kanban";
import {
	barWrapProbe, chipProbe, chooseOption, focusOn, focusProbe, layoutButtonProbe, layoutNotesProbe, layoutOnlyProblems, logFocus, LP,
	panelPlacementProbe, panelPlacementProblems, panelProbe, pressLayoutKey, readPluginData, sheetPlacementProbe, sheetPlacementProblems,
	sheetTouchProbe, snapshotPluginDir, storedLayout, stripProbe, toolTouchProbe, touchSizeProblems, touchTapAt,
	type BarWrap, type ChipView, type FocusView, type LayoutButtonView, type PanelPlacement, type PanelView, type SheetPlacement,
	type SheetTouch, type StripView, type ToolTouch,
} from "./layout";
import { liveContext } from "./liveContext";
import type { Device, Theme } from "./mockups";
import { lit, snippet } from "./page";
import { runLog } from "./runLog";
import { defaultPluginData, type VaultSpec } from "./vault";
import { metricsFor } from "./viewport";

const { cfg, skip } = liveContext();

const S1 = `${SCENES_FOLDER}/Scene 1 - The Extinguished Fire.md`;
const S2 = `${SCENES_FOLDER}/Scene 2 - The Salty Gull.md`;
const S3 = `${SCENES_FOLDER}/Scene 3 - The Black Cliffs.md`;
const S4 = `${SCENES_FOLDER}/Scene 4 - The Signal Tower.md`;
const S5 = `${SCENES_FOLDER}/Scene 5 - A Message in Salt.md`;
const S6 = `${SCENES_FOLDER}/Scene 6 - The Long Watch.md`;
const SCENES = [S1, S2, S3, S4, S5, S6];

const BOOK = "20 Planning/Wardens of Moonharbor.md";
const SCOPE = `book:${BOOK}`;

/** The stage columns of the shipped fc-scene, then No status (spec 020 M1b). */
const STATUS_KEYS = ["status:idea", "status:outline", "status:draft", "status:revised", "status:done", "status:final", "none"];
const CHARACTERS = ["Elke Stoneway", "Jonas Kell", "Mara Stoneway", "Silvan Nightweaver", "Tobias Ferro"];

const vaultSpec = (): VaultSpec => ({ pluginData: defaultPluginData() });

let shotsDir = "";

/** Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1), dark then light. A failed capture is logged, never fails the step. */
async function shots(s: Session, stateId: string, device: Device, subject: string, opts: { fit?: "content" | "none"; reveal?: CaptureRequest["reveal"] } = {}): Promise<void> {
	if (!cfg.screenshots) return;
	for (const theme of ["dark", "light"] as const satisfies readonly Theme[]) {
		try {
			if (shotsDir === "") {
				shotsDir = path.join(cfg.outputDir, `screenshots-021-${runLog(cfg.outputDir).stamp}`);
				fs.mkdirSync(shotsDir, { recursive: true });
			}
			await setTheme(s.driver, theme);
			await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, { stateId, variant: { device, theme }, subject, fit: opts.fit ?? "none", ...(opts.reveal === undefined ? {} : { reveal: opts.reveal }) });
		} catch (err) {
			s.log.line(`[live] capture ${stateId} (${device}, ${theme}) failed: ${String(err)}`);
		}
	}
	await setTheme(s.driver, "dark").catch(() => undefined);
}

/**
 * Make `note` the active file in a Markdown tab, then bring the Anvil forward on its Board: the
 * Anvil follows the last active note, so its scope is `note`'s. Waits for `cards` drawn cards.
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
	const cols = await untilColumns(s.driver, (c) => c.reduce((n, col) => n + col.cards.length, 0) === cards, `the Board of ${note} with ${cards} drawn scenes`);
	s.log.line(`[live] Board scope: ${note}`);
	return cols;
}

const keysOf = (cols: readonly ColumnView[]): string[] => cols.map((c) => c.key);

async function untilButton(s: Session, view: LayoutView, text: string): Promise<LayoutButtonView> {
	const b = await s.driver.until<LayoutButtonView | null>(layoutButtonProbe(view), (v) => v?.text === text, `the ${view} layout button reading "${text}"`);
	if (b === null) throw new Error(`no ${view} layout button`);
	return b;
}

async function untilPanel(s: Session, accept: (v: PanelView) => boolean, what: string): Promise<PanelView> {
	const v = await s.driver.until<PanelView | null>(panelProbe(), (p) => p !== null && accept(p), what);
	if (v === null) throw new Error(`no layout panel: ${what}`);
	return v;
}

async function untilNoPanel(s: Session): Promise<void> {
	await s.driver.until<PanelView | null>(panelProbe(), (p) => p === null, "the layout panel to close");
}

async function untilNotes(s: Session, notes: readonly string[]): Promise<void> {
	await s.driver.until<string[]>(layoutNotesProbe(), (v) => isDeepStrictEqual(v, notes), `the layout notes ${JSON.stringify(notes)}`);
}

async function untilAnnounced(s: Session, text: string): Promise<void> {
	await s.driver.until<string>(snippet(`return __text(__all(${lit(KB.live)})[0]);`), (v) => v === text, `the live region saying "${text}"`, 5_000);
}

/** The panel row whose label is `label`; its key is what the layout stores. */
function rowByLabel(view: PanelView, label: string): PanelView["rows"][number] {
	const r = view.rows.find((x) => x.label === label);
	if (r === undefined) throw new Error(`the panel "${view.title}" has no row "${label}": ${view.rows.map((x) => x.label).join(", ")}`);
	return r;
}

/** Untick `label`'s checkbox with a trusted mouse click; waits until the panel shows it hidden. */
async function hideRow(s: Session, label: string): Promise<string> {
	const key = rowByLabel(await untilPanel(s, () => true, "the open panel"), label).key;
	await tap(s, LP.check(key));
	await untilPanel(s, (p) => p.rows.some((r) => r.key === key && !r.checked && r.hidden), `${label} unticked`);
	return key;
}

async function expectPlacedUnder(s: Session, view: LayoutView): Promise<void> {
	const at = await s.driver.eval<PanelPlacement | null>(panelPlacementProbe(view));
	s.log.line(`[live] ${view} panel placement: ${JSON.stringify(at)}`);
	if (at === null) throw new Error(`no ${view} panel or button to measure`);
	expect(panelPlacementProblems(at)).toEqual([]);
}

async function laneHeads(s: Session, accept: (heads: readonly string[]) => boolean, what: string): Promise<string[]> {
	return s.driver.until<string[]>(snippet(`return __texts(${lit(LP.laneHead)});`), accept, what);
}

/** Esc from inside the open panel (a mouse tap may leave the focus outside it); waits for it to close. */
async function escapePanel(s: Session, inside: string): Promise<void> {
	expect(await focusOn(s, inside)).toBe(true);
	await pressKey(s, "Escape");
	await untilNoPanel(s);
}

const sceneFm = (root: string, rel: string): Record<string, unknown> | null => frontmatterOf(fs.readFileSync(path.join(root, rel), "utf8"));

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

/** Only `rel`'s `field` (and any scene's `order`) changed. */
function expectOnlyMoved(before: Snapshot, root: string, rel: string, field: string): void {
	const changed = changedKeys(before, root);
	expect(changed[rel]).toContain(field);
	for (const [p, keys] of Object.entries(changed)) expect({ p, keys: keys.filter((k) => k !== "order" && !(p === rel && k === field)) }).toEqual({ p, keys: [] });
}

function expectUntouched(before: Snapshot, root: string): void {
	const diff = diffSnapshots(before, snapshotVault(root));
	expect(isSameSnapshot(diff), describeDiff(diff)).toBe(true);
}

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

/** The plugin folder once it stops changing (a journal or settings save may still be in flight). */
async function settledPluginDir(s: Session): Promise<Snapshot> {
	let last = snapshotPluginDir(s.vaultDir);
	const end = Date.now() + 10_000;
	while (Date.now() < end) {
		await PAUSE(700);
		const now = snapshotPluginDir(s.vaultDir);
		if (isSameSnapshot(diffSnapshots(last, now))) return now;
		last = now;
	}
	return last;
}

interface Disk { readonly vault: Snapshot; readonly plugin: Snapshot }

async function diskNow(s: Session): Promise<Disk> {
	const plugin = await settledPluginDir(s);
	return { vault: snapshotVault(s.vaultDir), plugin };
}

/** F9-1: since `before`, only data.json was written. */
async function expectLayoutOnly(s: Session, before: Disk): Promise<void> {
	const after = await diskNow(s);
	expect(layoutOnlyProblems(diffSnapshots(before.vault, after.vault), diffSnapshots(before.plugin, after.plugin))).toEqual([]);
}

/** Poll data.json until (view, SCOPE, grouping) holds `want` (hidden/collapsed compared as sets). */
async function untilStored(s: Session, view: LayoutView, grouping: string, want: { hidden?: string[]; collapsed?: string[] }): Promise<void> {
	const norm = (v: { hidden?: readonly string[]; collapsed?: readonly string[] } | null): unknown => ({ hidden: [...(v?.hidden ?? [])].sort(), collapsed: [...(v?.collapsed ?? [])].sort() });
	const end = Date.now() + 10_000;
	let stored: StoredLayout | null = null;
	while (Date.now() < end) {
		stored = storedLayout(readPluginData(s.vaultDir), view, SCOPE, grouping);
		if (isDeepStrictEqual(norm(stored), norm(want))) return;
		await PAUSE(200);
	}
	expect({ view, grouping, stored }).toEqual({ view, grouping, stored: want });
}

const viewLayoutsOf = (data: unknown): unknown => (data as { settings?: { viewLayouts?: unknown } }).settings?.viewLayouts;

describe.skipIf(skip !== null)("spec 021 T6.2: view layouts (desktop)", () => {
	let s: Session;
	let initial: Snapshot;
	let keptCopy = "";
	let hiddenLanes: string[] = [];

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "view layouts e2e (desktop)");
		await s.driver.closeAll();
		initial = snapshotVault(s.vaultDir);
	}, 120_000);

	afterAll(async () => {
		await s?.close();
		if (keptCopy !== "") fs.rmSync(keptCopy, { recursive: true, force: true });
	}, 60_000);

	it("F10-1, F1-1: Enter opens Columns under its button, Tab and Space hide outline, Esc returns to the button (C2a, C3)", async () => {
		const cols = await scopeBoard(s, BOOK, 6);
		expect(keysOf(cols)).toEqual(STATUS_KEYS);
		expect(await untilButton(s, "board", "Columns")).toEqual({ text: "Columns", label: "Columns", expanded: false, visible: true });
		const before = await diskNow(s);

		expect(await focusOn(s, LP.button("board"))).toBe(true);
		await pressKey(s, "Enter");
		const opened = await untilPanel(s, (p) => p.focus !== null, "the Columns panel with the focus inside");
		expect(opened).toMatchObject({ title: "Board columns", orderNote: "The order follows the scene FileClass.", sheet: false, scrim: false, footer: "Display only. Your notes are not changed." });
		expect(opened.rows.map((r) => [r.key, r.label, r.count, r.checked, r.disabled, r.moves])).toEqual([
			["status:idea", "idea", "0", true, false, false],
			["status:outline", "outline", "3", true, false, false],
			["status:draft", "draft", "3", true, false, false],
			["status:revised", "revised", "0", true, false, false],
			["status:done", "done", "0", true, false, false],
			["status:final", "final", "0", true, false, false],
			["none", "No status", "0", true, true, false],
		]);
		expect(opened.focus).toEqual({ key: "status:idea", control: "check" });
		expect((await s.driver.eval<LayoutButtonView | null>(layoutButtonProbe("board")))?.expanded).toBe(true);
		await expectPlacedUnder(s, "board");

		for (let i = 0; i < 4; i++) {
			const p = await s.driver.eval<PanelView | null>(panelProbe());
			if (p?.focus?.key === "status:outline" && p.focus.control === "check") break;
			await pressLayoutKey(s, "Tab");
		}
		expect((await s.driver.eval<PanelView | null>(panelProbe()))?.focus).toEqual({ key: "status:outline", control: "check" });
		await pressLayoutKey(s, "Space");
		expect(await untilButton(s, "board", "Columns · 1 hidden")).toMatchObject({ label: "Columns, 1 hidden", expanded: true });
		const after = await untilPanel(s, (p) => p.rows.some((r) => r.key === "status:outline" && !r.checked), "outline unticked");
		expect(rowByLabel(after, "outline")).toMatchObject({ checked: false, hidden: true, name: "outline, 3 scenes, hidden" });
		expect(after.focus).toEqual({ key: "status:outline", control: "check" });
		await untilAnnounced(s, "Column outline hidden, 3 scenes stay in it");
		await expectPlacedUnder(s, "board");
		await shots(s, "C2a", "desktop", SEL.anvil);

		await pressKey(s, "Escape");
		await untilNoPanel(s);
		expect(await s.driver.eval<FocusView | null>(focusProbe(LP.button("board")))).toMatchObject({ matches: true, inPanel: false });
		expect((await s.driver.eval<LayoutButtonView | null>(layoutButtonProbe("board")))?.expanded).toBe(false);

		const hidden = await untilColumns(s.driver, (c) => !c.some((x) => x.key === "status:outline"), "the Board without outline");
		expect(keysOf(hidden)).toEqual(STATUS_KEYS.filter((k) => k !== "status:outline"));
		expect(await s.driver.eval<ChipView | null>(chipProbe())).toEqual({ text: "1 hidden column, 3 scenes", action: "Show…", prevKey: "status:final", nextKey: "none" });
		await shots(s, "C3", "desktop", SEL.anvil);

		await untilStored(s, "board", "status", { hidden: ["status:outline"] });
		await expectLayoutOnly(s, before);
	}, 120_000);

	it("F7-3: Done collapses; a drag onto the strip writes status and order, is announced, and one undo restores (C4a, C9)", async () => {
		const before = await diskNow(s);
		await tap(s, LP.chevron("status:done"));
		const strip = await s.driver.until<StripView | null>(stripProbe("status:done"), (v) => v !== null, "Done as a strip");
		expect(strip).toEqual({ label: "done", count: "0", name: "done, collapsed, 0 scenes. Expand", expanded: false });
		await untilAnnounced(s, "done collapsed");
		await logFocus(s, "the header chevron (Done collapsed)");
		await untilStored(s, "board", "status", { hidden: ["status:outline"], collapsed: ["status:done"] });
		await expectLayoutOnly(s, before);

		const notes = snapshotVault(s.vaultDir);
		const drag = await startDrag(s, S2, "status:done");
		try {
			expect(await outlinedColumns(s.driver)).toEqual(["status:done"]);
			await shots(s, "C4a", "desktop", SEL.anvil);
		} finally {
			await drag.release();
		}
		await untilAnnounced(s, "Dropped in done, collapsed");
		await untilOnDisk(s, S2, (f) => f["status"] === "done", "status: done");
		expectOnlyMoved(notes, s.vaultDir, S2, "status");
		expect(await s.driver.until<StripView | null>(stripProbe("status:done"), (v) => v?.count === "1", "the strip counting 1")).toMatchObject({ name: "done, collapsed, 1 scene. Expand" });
		await undoTo(s, notes);
		expect(await s.driver.until<StripView | null>(stripProbe("status:done"), (v) => v?.count === "0", "the strip back to 0")).not.toBeNull();

		// W3: ← from draft skips the hidden outline and lands in idea.
		const cards = await s.driver.eval<Record<string, CardView>>(boardCardsProbe());
		const title = cards[S2]?.title ?? "?";
		expect(await focusCard(s.driver, S2)).toBe(true);
		await pressKey(s, "ArrowLeft");
		await untilOnDisk(s, S2, (f) => f["status"] === "idea", "status: idea");
		await untilAnnounced(s, `Moved ${title} to idea, position 1 of 1`);
		expectOnlyMoved(notes, s.vaultDir, S2, "status");
		await shots(s, "C9", "desktop", SEL.anvil);
		await undoTo(s, notes);
		await untilColumns(s.driver, (c) => c.find((x) => x.key === "status:draft")?.cards.length === 3, "The Salty Gull back in draft");
	}, 120_000);

	it("F1-1, F1-2: Timeline lanes by Character, the Plotgrid and Plotlines bars with their buttons (T1a, P1, P2)", async () => {
		await s.driver.closeAll();
		const before = await diskNow(s);

		await s.driver.click(LP.tab("timeline"));
		await s.driver.click(LP.tlMode("rail"));
		// T1b: Rail mode draws no Lanes button; the label and the select stay, dimmed.
		await s.driver.until<LayoutButtonView | null>(layoutButtonProbe("timeline"), (v) => v === null, "no Lanes button in Rail mode");
		expect(await s.driver.run<boolean>(`return !!__find(${lit(`${LP.tlKeyLabel}.sf-ws-tlkey-label--disabled`)});`)).toBe(true);

		await s.driver.click(LP.tlMode("swimlane"));
		await chooseOption(s, LP.tlKeySelect, "character");
		expect(await laneHeads(s, (h) => isDeepStrictEqual(h, CHARACTERS), "the five character lanes")).toEqual(CHARACTERS);
		expect(await untilButton(s, "timeline", "Lanes")).toMatchObject({ visible: true });
		expect(await s.driver.run<{ label: string; dimmed: boolean; afterSelect: boolean }>(`
const label = __find(${lit(LP.tlKeyLabel)});
const btn = __find(${lit(LP.button("timeline"))});
return { label: __text(label), dimmed: label.classList.contains("sf-ws-tlkey-label--disabled"), afterSelect: !!btn && !!btn.previousElementSibling && btn.previousElementSibling.matches("select.sf-ws-tlkey-select") };`)).toEqual({ label: "Group swimlanes by", dimmed: false, afterSelect: true });

		await tap(s, LP.button("timeline"));
		const lanes = await untilPanel(s, (p) => p.title === "Timeline lanes", "the Lanes panel");
		expect(lanes.rows.map((r) => [r.label, r.count])).toEqual([["Elke Stoneway", "2"], ["Jonas Kell", "2"], ["Mara Stoneway", "6"], ["Silvan Nightweaver", "1"], ["Tobias Ferro", "3"]]);
		await expectPlacedUnder(s, "timeline");
		hiddenLanes = [await hideRow(s, "Mara Stoneway")];
		await untilButton(s, "timeline", "Lanes · 1 hidden");
		await untilAnnounced(s, "Lane Mara Stoneway hidden, 6 scenes stay in it");
		// Mara is in every scene: each one still shows in another lane, so no note yet.
		await untilNotes(s, []);
		hiddenLanes.push(await hideRow(s, "Jonas Kell"));
		await untilButton(s, "timeline", "Lanes · 2 hidden");
		await untilNotes(s, ["1 scene only in a hidden lane · Lanes…"]);
		expect(await laneHeads(s, (h) => h.length === 3, "three lanes")).toEqual(["Elke Stoneway", "Silvan Nightweaver", "Tobias Ferro"]);
		await shots(s, "T1a", "desktop", SEL.anvil);
		await escapePanel(s, LP.check(hiddenLanes[1] ?? ""));
		await untilStored(s, "timeline", "character", { hidden: hiddenLanes });

		await s.driver.click(LP.tab("plotgrid"));
		expect(await untilButton(s, "plotgrid", "Columns")).toMatchObject({ visible: true });
		expect(await s.driver.eval<LayoutButtonView | null>(layoutButtonProbe("board"))).toMatchObject({ visible: false });
		await tap(s, LP.button("plotgrid"));
		await untilPanel(s, (p) => p.title === "Plotgrid columns", "the Plotgrid panel");
		await expectPlacedUnder(s, "plotgrid");
		const plotgridKey = await hideRow(s, "The Warden's Oath");
		await untilButton(s, "plotgrid", "Columns · 1 hidden");
		await PAUSE(400);
		expect(await s.driver.eval<string[]>(layoutNotesProbe())).toEqual([]);
		await shots(s, "P1", "desktop", SEL.anvil);
		await escapePanel(s, LP.check(plotgridKey));
		await untilStored(s, "plotgrid", "plotlines", { hidden: [plotgridKey] });

		await s.driver.click(LP.tab("plotlines"));
		expect(await untilButton(s, "plotlines", "Groups")).toMatchObject({ visible: true });
		await tap(s, LP.button("plotlines"));
		await untilPanel(s, (p) => p.title === "Plotlines groups", "the Plotlines panel");
		await expectPlacedUnder(s, "plotlines");
		const groupKey = await hideRow(s, "The Dying Light");
		await untilButton(s, "plotlines", "Groups · 1 hidden");
		await untilNotes(s, ["3 scenes only in hidden groups · Groups…"]);
		await shots(s, "P2", "desktop", SEL.anvil);
		await escapePanel(s, LP.check(groupKey));
		await untilStored(s, "plotlines", "groups", { hidden: [groupKey] });

		await expectLayoutOnly(s, before);
		expectRestored(s, initial);
	}, 180_000);

	it("F4-1: after a restart on the same vault copy and its data.json, every layout is back", async () => {
		const pluginData = readPluginData(s.vaultDir);
		const layouts = viewLayoutsOf(pluginData);
		s.log.line(`[live] viewLayouts before the restart: ${JSON.stringify(layouts)}`);
		keptCopy = fs.mkdtempSync(path.join(os.tmpdir(), "sf-live-kept-"));
		fs.cpSync(s.vaultDir, keptCopy, { recursive: true });
		await s.close();
		s = await launch(cfg, { pluginData }, "view layouts e2e (desktop, after the restart)", keptCopy);
		await s.driver.closeAll();
		const restarted = snapshotVault(s.vaultDir);

		// Outline hidden (its three cards are not drawn), Done a strip.
		const cols = await scopeBoard(s, BOOK, 3);
		expect(keysOf(cols)).toEqual(STATUS_KEYS.filter((k) => k !== "status:outline"));
		await untilButton(s, "board", "Columns · 1 hidden");
		expect(await s.driver.eval<StripView | null>(stripProbe("status:done"))).toMatchObject({ label: "done", expanded: false });
		expect(await s.driver.eval<ChipView | null>(chipProbe())).toMatchObject({ text: "1 hidden column, 3 scenes", nextKey: "none" });

		await s.driver.click(LP.tab("timeline"));
		await s.driver.click(LP.tlMode("swimlane"));
		expect(await s.driver.run<string>(`return __find(${lit(LP.tlKeySelect)})?.value ?? "";`)).toBe("character");
		expect(await laneHeads(s, (h) => h.length === 3, "three lanes")).toEqual(["Elke Stoneway", "Silvan Nightweaver", "Tobias Ferro"]);
		await untilButton(s, "timeline", "Lanes · 2 hidden");
		await untilNotes(s, ["1 scene only in a hidden lane · Lanes…"]);

		await s.driver.click(LP.tab("plotgrid"));
		await untilButton(s, "plotgrid", "Columns · 1 hidden");
		await s.driver.click(LP.tab("plotlines"));
		await untilButton(s, "plotlines", "Groups · 1 hidden");
		await untilNotes(s, ["3 scenes only in hidden groups · Groups…"]);

		expect(viewLayoutsOf(readPluginData(s.vaultDir))).toEqual(layouts);
		await PAUSE(800);
		expectUntouched(restarted, s.vaultDir);

		// Where focus lands after a strip expands its column (no rule in the spec: logged).
		await s.driver.click(LP.tab("kanban"));
		await untilColumns(s.driver, (c) => c.length > 0, "the Board");
		await tap(s, LP.strip("status:done"));
		await s.driver.until<StripView | null>(stripProbe("status:done"), (v) => v === null, "Done expanded again");
		await untilAnnounced(s, "done expanded");
		await logFocus(s, "the collapsed strip (Done expanded)");
	}, 180_000);

	it("F12: Settings › View layouts › Reset all empties every layout and keeps Group by and the swimlane key (S1)", async () => {
		const before = await diskNow(s);
		await s.driver.eval(`(() => { app.setting.open(); app.setting.openTabById("story-forge"); return true; })()`);
		const resetRow = (name: string): string => `
const row = __all(".setting-item").find((r) => __text(r.querySelector(".setting-item-name")) === ${lit(name)});`;
		// The row is marked for the capture: Obsidian's settings rows carry no id of their own.
		const rowView = async (name: string): Promise<{ desc: string; buttons: string[]; heading: string | null } | null> => s.driver.until(
			snippet(`${resetRow(name)}
if (!row) return null;
row.setAttribute("data-sf-live", "reset-row");
const head = row.closest(".setting-group")?.querySelector(":scope > .setting-item-heading .setting-item-name");
return { desc: __text(row.querySelector(".setting-item-description")), buttons: Array.from(row.querySelectorAll("button")).map(__text), heading: head ? __text(head) : null };`),
			(v) => v !== null, `the settings row "${name}"`);
		const settingsFocus = async (after: string): Promise<void> => {
			const f = await s.driver.run<unknown>(`
const row = __find('[data-sf-live="reset-row"]');
const el = row ? row.ownerDocument.activeElement : null;
return el ? { tag: el.tagName.toLowerCase(), text: __text(el), inRow: !!row && row.contains(el) } : null;`);
			s.log.line(`[live] focus after ${after}: ${JSON.stringify(f)}`);
		};
		const press = async (name: string, button: string): Promise<void> => {
			const ok = await s.driver.run<boolean>(`${resetRow(name)}
const b = row ? Array.from(row.querySelectorAll("button")).find((x) => __text(x) === ${lit(button)}) : null;
if (!b) return false;
b.click();
return true;`);
			if (!ok) throw new Error(`no "${button}" in the settings row "${name}"`);
			s.log.line(`[live] settings: ${button}`);
		};

		expect(await rowView("Reset all view layouts")).toEqual({
			desc: "Shows every column, lane and group again, in natural order, and expands every collapsed column and section. Group by and swimlane choices stay. Your notes are not changed.",
			buttons: ["Reset…"],
			heading: "View layouts",
		});
		await shots(s, "S1", "desktop", '[data-sf-live="reset-row"]', { reveal: { selector: '[data-sf-live="reset-row"]', block: "center" } });

		await press("Reset all view layouts", "Reset…");
		expect(await rowView("Reset all view layouts?")).toMatchObject({ desc: "This clears the saved layout of every book, plotline and the vault, in all four views.", buttons: ["Cancel", "Reset all"] });
		await settingsFocus("Reset… (the confirm step)");
		await shots(s, "S1-confirm", "desktop", '[data-sf-live="reset-row"]', { reveal: { selector: '[data-sf-live="reset-row"]', block: "center" } });
		await press("Reset all view layouts?", "Cancel");
		expect(await rowView("Reset all view layouts")).toMatchObject({ buttons: ["Reset…"] });
		await settingsFocus("Cancel (back in the first state)");
		expect(viewLayoutsOf(readPluginData(s.vaultDir))).not.toEqual({});

		await press("Reset all view layouts", "Reset…");
		await rowView("Reset all view layouts?");
		await press("Reset all view layouts?", "Reset all");
		expect(await rowView("Reset all view layouts")).toMatchObject({ buttons: ["Reset…"] });
		await settingsFocus("Reset all (back in the first state)");
		const end = Date.now() + 10_000;
		while (Date.now() < end && !isDeepStrictEqual(viewLayoutsOf(readPluginData(s.vaultDir)), {})) await PAUSE(200);
		const data = readPluginData(s.vaultDir) as { settings?: { viewLayouts?: unknown; timelineSwimlaneBy?: Record<string, unknown> } };
		expect(data.settings?.viewLayouts).toEqual({});
		expect(data.settings?.timelineSwimlaneBy?.[SCOPE]).toBe("character");
		await s.driver.closeAll();

		await openBoard(s.driver);
		await untilButton(s, "board", "Columns");
		expect(keysOf(await untilColumns(s.driver, (c) => c.length === STATUS_KEYS.length, "every column back"))).toEqual(STATUS_KEYS);
		await expectLayoutOnly(s, before);
	}, 120_000);
});

describe.skipIf(skip !== null)("spec 021 T6.2: view layouts (phone emulation)", () => {
	let s: Session;
	const phone = metricsFor("phone", cfg.window);

	/** Lay the window out at the phone's metrics (mobile emulation keeps the desktop width). */
	const atPhoneSize = async (): Promise<void> => {
		await s.cdp.send("Emulation.setDeviceMetricsOverride", { width: phone.width, height: phone.height, deviceScaleFactor: phone.dpr, mobile: phone.mobile });
		await PAUSE(400);
	};

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "view layouts e2e (phone)");
		await setDevice(s.driver, "phone");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => {
		await s?.cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
		await s?.close();
	}, 60_000);

	it("F10-4, F10-5: the bar wraps, the tools show without hover, the panel is a bottom sheet with 44 px controls (C10a, C10b, P3b)", async () => {
		expect(await s.driver.eval<boolean>(`document.body.classList.contains("is-mobile")`)).toBe(true);
		await scopeBoard(s, BOOK, 6);
		await chooseGroupBy(s.driver, "act");
		const before = await diskNow(s);
		await atPhoneSize();

		const bar = await s.driver.until<BarWrap | null>(barWrapProbe("board"), (v) => v !== null && v.viewportWidth === phone.width, `the Board bar at ${phone.width} px`);
		s.log.line(`[live] phone Board bar: ${JSON.stringify(bar)}`);
		expect(bar).toMatchObject({ flexWrap: "wrap", overflows: false });
		expect(bar?.right ?? Infinity).toBeLessThanOrEqual(phone.width + 1);

		const tools = await s.driver.until<ToolTouch[] | null>(toolTouchProbe("act:1"), (v) => v !== null, "Act 1's header tools");
		s.log.line(`[live] phone header tools: ${JSON.stringify(tools)}`);
		for (const t of tools ?? []) expect({ what: t.what, opacity: t.opacity, hitOutside: t.hitOutside }).toEqual({ what: t.what, opacity: "1", hitOutside: true });
		expect(touchSizeProblems(tools ?? [], 32)).toEqual([]);

		const chevron = await s.driver.run<{ x: number; y: number } | null>(`const b = __find(${lit(LP.chevron("act:2"))}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`);
		if (chevron === null) throw new Error("Act 2 has no header chevron");
		await touchTapAt(s, chevron.x, chevron.y, "Act 2's chevron");
		await s.driver.until<StripView | null>(stripProbe("act:2"), (v) => v !== null, "Act 2 as a strip");
		const stripWidth = await s.driver.run<number>(`return __find(${lit(LP.strip("act:2"))})?.getBoundingClientRect().width ?? 0;`);
		expect(stripWidth).toBeGreaterThanOrEqual(44);
		await shots(s, "C10a", "phone", SEL.anvil);
		await atPhoneSize();

		const button = await s.driver.run<{ x: number; y: number } | null>(`const b = __find(${lit(LP.button("board"))}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`);
		if (button === null) throw new Error("no Columns button");
		await touchTapAt(s, button.x, button.y, "Columns");
		const sheet = await untilPanel(s, (p) => p.sheet, "the Columns sheet");
		expect(sheet).toMatchObject({ title: "Board columns", sheet: true, scrim: true });
		const at = await s.driver.eval<SheetPlacement | null>(sheetPlacementProbe());
		s.log.line(`[live] phone sheet: ${JSON.stringify(at)}`);
		if (at === null) throw new Error("no sheet to measure");
		expect(sheetPlacementProblems(at)).toEqual([]);
		const touch = await s.driver.eval<SheetTouch | null>(sheetTouchProbe());
		s.log.line(`[live] phone sheet touch: ${JSON.stringify(touch)}`);
		expect(touchSizeProblems(touch?.targets ?? [])).toEqual([]);
		expect(touch?.targets.some((t) => t.what.startsWith("Move "))).toBe(true);
		for (const r of sheet.rows.filter((x) => !x.disabled)) {
			const cell = touch?.cells.find((c) => c.key === r.key);
			expect({ key: r.key, near: cell?.near !== "other", far: cell?.far !== "other" }).toEqual({ key: r.key, near: true, far: true });
		}
		await shots(s, "C10b", "phone", SEL.anvil);
		await atPhoneSize();

		// A tap 4 px inside the row, outside the 24 px checkbox, toggles it (the label's ::before).
		const cell = await s.driver.run<{ x: number; y: number } | null>(`const r = __find(${lit(LP.row("act:1"))}); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.left + 4, y: b.top + b.height / 2 };`);
		if (cell === null) throw new Error("no Act 1 row in the sheet");
		await touchTapAt(s, cell.x, cell.y, "Act 1's checkbox cell");
		await untilPanel(s, (p) => p.rows.some((r) => r.key === "act:1" && !r.checked), "Act 1 unticked by a tap in its cell");
		await untilButton(s, "board", "Columns · 1 hidden");
		await logFocus(s, "a tap in Act 1's checkbox cell");

		await escapePanel(s, LP.check("act:1"));
		expect(await s.driver.eval<FocusView | null>(focusProbe(LP.button("board")))).toMatchObject({ matches: true });

		await s.driver.click(LP.tab("plotgrid"));
		const pgBar = await s.driver.until<BarWrap | null>(barWrapProbe("plotgrid"), (v) => v !== null, "the Plotgrid bar");
		expect(pgBar).toMatchObject({ flexWrap: "wrap", overflows: false });
		const pgButton = await s.driver.run<{ x: number; y: number } | null>(`const b = __find(${lit(LP.button("plotgrid"))}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`);
		if (pgButton === null) throw new Error("no Plotgrid Columns button");
		await touchTapAt(s, pgButton.x, pgButton.y, "the Plotgrid's Columns");
		expect(await untilPanel(s, (p) => p.title === "Plotgrid columns", "the Plotgrid sheet")).toMatchObject({ sheet: true, scrim: true });
		await shots(s, "P3b", "phone", SEL.anvil);
		await atPhoneSize();
		await escapePanel(s, `${LP.panel} input.sf-lp-check:not(:disabled)`);

		await s.cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
		await expectLayoutOnly(s, before);
	}, 180_000);
});

describe.skipIf(skip === null)("spec 021 T6.2 live", () => {
	it.skip(skip ?? "", () => undefined);
});

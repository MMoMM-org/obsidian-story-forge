/**
 * Spec 019 T4.3 (Kanban Group by, #4), end to end in real Obsidian, on a COPY of test/StoryForge
 * (the seed vault is never written). Two launches on desktop (the second is the restart) and one
 * on the phone: Obsidian's mobile emulation reloads the window (live run 2026-12-01), so the phone
 * run sets the device first on a fresh launch. Within a launch the steps run in order.
 *
 *   npm run build && npx vitest run --config vitest.live.config.ts test/live/boardGroupBy.test.ts
 *   (add STORY_FORGE_LIVE_SCREENSHOTS=1 for the G-state screenshots)
 *
 * Desktop, in the book scope (Wardens of Moonharbor, six scenes):
 * - G1/G2: the bar shows "Group by" with five options, Status chosen; the Status board as today
 *   plus an empty "No status"; the Timeline tab hides the bar (G1c).
 * - G3: Act columns labelled as on the Timeline, "+ New act", "No act"; choosing writes nothing.
 * - G9: a real mouse drag over "New act" outlines it and names "Act 3"; the drop writes `act: 3`
 *   (and `order`) with no prompt; one undo restores the vault.
 * - G10b: ← on a card in the first column does nothing; → moves it into the next act, announces
 *   "Moved … to Act 2 · The Gathering Dark, position 4 of 4" and writes `act: 2`; one undo.
 * - G4/G5a: Chapter columns; a drop on "+ New chapter" opens the prompt prefilled "7"; Escape
 *   writes nothing.
 * - G6/G10c: POV columns for every character, the empty ones included; no card has a POV pill
 *   (K7a) and a card still announces its POV.
 * - G8a/G8b: a drag into Jonas Kell's column writes only `pov` (and `order`); `characters` stays;
 *   the card then shows Mara and Elke; one undo.
 * - G7/G8c: Location columns, no 📍 line on a card (K7b); a drop into "No location" removes the
 *   key (no `location: ""`); one undo.
 * - Per scope: the book on Act, the plotline The Dying Light on POV, The Warden's Oath never
 *   grouped (Status); switching keeps each; data.json holds exactly the two choices; the vault
 *   copy has every note as it found it.
 * - Restart: Obsidian is quit and launched again on a vault whose Story Forge data.json is the one
 *   the first run left on disk; each scope opens on its own grouping.
 * Phone (emulateMobile), G11: the bar sits on its own row under the tabs with the larger text, the
 * POV board scrolls sideways, the cards follow K7; nothing is written.
 *
 * "Restored" (after an undo, and at the end) means every note has the frontmatter values and the
 * body it had: `processFrontMatter` may re-lay a block it wrote (quoting, list style), so the run
 * logs every byte-level difference as well (`[live] layout-only changes: …`).
 *
 * STORY_FORGE_LIVE_SCREENSHOTS=1 captures G1a, G1c, G2a, G3a, G4a, G5a, G6a, G7a, G8a, G9a, G9b,
 * G10b (desktop, dark and light), G12a (desktop, light) and G11a (phone, dark and light) into
 * test/live/output/screenshots-019-<ts>/; a failed capture is logged, never fails a step.
 *
 * Manual (not automatable here): G1b (the native dropdown's open list is drawn by the OS, out of
 * CDP's reach; the choice is made by value + `change`), G5b/G5c (need other chapter data; covered
 * by test/integration/boardGroupBy.integration.test.ts), G10a with a screen reader, a touch drag
 * on a real phone, and the visual comparison of the screenshots with
 * docs/XDD/specs/019-kanban-group-by/mockups.html.
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme } from "./capture";
import { describeDiff, diffSnapshots, frontmatterOf, isSameSnapshot, restoredProblems, snapshotVault, type Snapshot } from "./disk";
import { PAUSE } from "./driver";
import { SCENES_FOLDER } from "./fixtures";
import { pressKey, SEL } from "./flows";
import { launch, type Session } from "./harness";
import {
	announcement, boardBar, boardCardsProbe, cardShape, chooseGroupBy, dragCard, expectedCard, focusCard, KB, openBoard,
	outlinedColumns, sceneFacts, startDrag, untilColumns,
	type CardView, type ColumnView,
} from "./kanban";
import { liveContext } from "./liveContext";
import type { Device, Theme } from "./mockups";
import { lit, snippet } from "./page";
import { runLog } from "./runLog";
import type { VaultSpec } from "./vault";
import { metricsFor } from "./viewport";

type GroupBy = "status" | "act" | "chapter" | "pov" | "location";

const { cfg, skip } = liveContext();

const S1 = `${SCENES_FOLDER}/Scene 1 - The Extinguished Fire.md`;
const S2 = `${SCENES_FOLDER}/Scene 2 - The Salty Gull.md`;
const S3 = `${SCENES_FOLDER}/Scene 3 - The Black Cliffs.md`;
const S4 = `${SCENES_FOLDER}/Scene 4 - The Signal Tower.md`;
const S5 = `${SCENES_FOLDER}/Scene 5 - A Message in Salt.md`;
const S6 = `${SCENES_FOLDER}/Scene 6 - The Long Watch.md`;
const SCENES = [S1, S2, S3, S4, S5, S6];

const BOOK = "20 Planning/Wardens of Moonharbor.md";
const DYING_LIGHT = "20 Planning/The Dying Light.md";
const WARDENS_OATH = "20 Planning/The Warden's Oath.md";
const DATA_JSON = ".obsidian/plugins/story-forge/data.json";

const OPTIONS = [
	{ value: "status", text: "Status" },
	{ value: "act", text: "Act" },
	{ value: "chapter", text: "Chapter" },
	{ value: "pov", text: "POV" },
	{ value: "location", text: "Location" },
];

/** A column as the mockup names it: key, header, count, the cards in order. */
type Col = readonly [key: string, label: string, count: number | null, cards: readonly string[]];

const STATUS_BOARD: readonly Col[] = [
	["status:idea", "idea", 0, []],
	["status:outline", "outline", 3, [S3, S4, S5]],
	["status:draft", "draft", 3, [S1, S2, S6]],
	["status:revised", "revised", 0, []],
	["status:done", "done", 0, []],
	["status:final", "final", 0, []],
	["none", "No status", 0, []],
];

/** G3: acts in use, labelled as on the Timeline, then "New act", then "No act". */
const ACT_BOARD: readonly Col[] = [
	["act:1", "Act 1 · The Failing Light", 3, [S1, S2, S3]],
	["act:2", "Act 2 · The Gathering Dark", 3, [S4, S5, S6]],
	["new", "+ New act", null, []],
	["none", "No act", 0, []],
];

const CHAPTER_BOARD: readonly Col[] = [
	["chapter:1", "Chapter 1", 1, [S1]],
	["chapter:2", "Chapter 2", 1, [S2]],
	["chapter:3", "Chapter 3", 1, [S3]],
	["chapter:4", "Chapter 4", 1, [S4]],
	["chapter:5", "Chapter 5", 1, [S5]],
	["chapter:6", "Chapter 6", 1, [S6]],
	["new", "+ New chapter", null, []],
	["none", "No chapter", 0, []],
];

/** G6: every character in scope, sorted by name, the ones without a scene included. */
const POV_BOARD: readonly Col[] = [
	["pov:Elke Stoneway", "Elke Stoneway", 1, [S6]],
	["pov:Jonas Kell", "Jonas Kell", 0, []],
	["pov:Lyra Tidecall", "Lyra Tidecall", 0, []],
	["pov:Mara Stoneway", "Mara Stoneway", 4, [S1, S2, S3, S5]],
	["pov:Silvan Nightweaver", "Silvan Nightweaver", 0, []],
	["pov:Tobias Ferro", "Tobias Ferro", 1, [S4]],
	["none", "No POV", 0, []],
];

/** G7: every place in scope, sorted by name. */
const LOCATION_BOARD: readonly Col[] = [
	["location:Moonharbor", "Moonharbor", 0, []],
	["location:Moonharbor Lighthouse", "Moonharbor Lighthouse", 2, [S1, S4]],
	["location:The Black Cliffs", "The Black Cliffs", 2, [S3, S6]],
	["location:The Salty Gull", "The Salty Gull", 2, [S2, S5]],
	["none", "No location", 0, []],
];

const vaultSpec = (): VaultSpec => ({});

const asCols = (cols: readonly ColumnView[]): Col[] => cols.map((c) => [c.key, c.label, c.count, c.cards.map((x) => x.path)] as const);

/** Every card sits in the column its own `data-sf-card-col` names. */
function misplacedCards(cols: readonly ColumnView[]): string[] {
	return cols.flatMap((c) => c.cards.filter((x) => x.col !== c.key).map((x) => `${x.path} in ${c.key} says ${x.col}`));
}

let shotsDir = "";

/**
 * Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1), dark then light unless `themes` says otherwise.
 * `prepare` runs after each theme switch. A failed capture is logged, never fails the step.
 */
async function shots(s: Session, stateId: string, device: Device, subject: string, opts: { fit?: "content" | "none"; prepare?: () => Promise<void>; themes?: readonly Theme[] } = {}): Promise<void> {
	if (!cfg.screenshots) return;
	for (const theme of opts.themes ?? (["dark", "light"] as const)) {
		try {
			if (shotsDir === "") {
				shotsDir = path.join(cfg.outputDir, `screenshots-019-${runLog(cfg.outputDir).stamp}`);
				fs.mkdirSync(shotsDir, { recursive: true });
			}
			await setTheme(s.driver, theme);
			if (opts.prepare !== undefined) await opts.prepare();
			await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, { stateId, variant: { device, theme }, subject, ...(opts.fit === undefined ? {} : { fit: opts.fit }) });
		} catch (err) {
			s.log.line(`[live] capture ${stateId} (${device}, ${theme}) failed: ${String(err)}`);
		}
	}
	await setTheme(s.driver, "dark").catch(() => undefined);
}

/**
 * Make `note` the active file in a Markdown tab (never the Anvil's own leaf), then bring the Anvil
 * forward on its Board: the Anvil follows the last active note, so its scope is `note`'s. Waits
 * for the scope's `cards` cards and for the "no book/plotline in focus" hint to be gone.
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
	expect(await s.driver.run<boolean>(`return !!__find(${lit(`${SEL.anvil} .sf-ws-hint`)});`)).toBe(false);
	s.log.line(`[live] Board scope: ${note}`);
	return cols;
}

/** Every scene's card is the card its frontmatter makes under `groupBy` (K7). */
async function expectCards(s: Session, groupBy: GroupBy, scenes: readonly string[] = SCENES): Promise<void> {
	const facts = await sceneFacts(s.driver, scenes);
	const cards = await s.driver.until<Record<string, CardView> | null>(boardCardsProbe(), (v) => v !== null && scenes.every((p) => p in v), "a Board card for every scene");
	if (cards === null) throw new Error("the Board has no cards");
	const results = scenes.map((p) => {
		const card = cards[p];
		const fact = facts[p];
		if (card === undefined || fact === undefined) throw new Error(`no card or facts for ${p}`);
		const { shape, problems } = cardShape(card);
		return { path: p, shape, problems, expected: expectedCard(fact, groupBy) };
	});
	const ok = results.filter((r) => r.problems.length === 0 && isDeepStrictEqual(r.shape, r.expected)).length;
	s.log.line(`[live] ${groupBy}: ${ok} of ${scenes.length} cards show exactly what K7 leaves of their scene`);
	for (const r of results) expect({ path: r.path, shape: r.shape, problems: r.problems }).toEqual({ path: r.path, shape: r.expected, problems: [] });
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

/** The frontmatter keys whose values differ between two snapshots' versions of every scene. */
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

async function cardLabel(s: Session, p: string): Promise<string | null> {
	return s.driver.run<string | null>(`return __find(${lit(KB.card(p))})?.getAttribute("aria-label") ?? null;`);
}

describe.skipIf(skip !== null)("spec 019 T4.3: Group by on the Board (desktop)", () => {
	let s: Session;
	let initial: Snapshot;

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "board group by e2e (desktop)");
		await s.driver.closeAll();
		initial = snapshotVault(s.vaultDir);
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	it("G1/G2: a scope never grouped opens on Status; the bar is the Board's only", async () => {
		const cols = await scopeBoard(s, BOOK, 6);
		expect(await boardBar(s.driver)).toEqual({ visible: true, value: "status", options: OPTIONS, name: "Group by" });
		expect(asCols(cols)).toEqual(STATUS_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		expect(cols.at(-1)).toMatchObject({ role: "none", hint: "Drop here to clear the status" });
		await expectCards(s, "status");
		await shots(s, "G1a", "desktop", SEL.anvil);
		await shots(s, "G2a", "desktop", KB.board);

		// G1c: the Timeline tab shows its own bar, not the Board's.
		await s.driver.click(`${SEL.anvil} .sf-ws-mode[data-ws-layout="timeline"]`);
		await s.driver.until<boolean>(`(() => { const b = document.querySelector(${lit(KB.bar)}); return !!b && b.getClientRects().length === 0; })()`, (v) => v, "the Board bar to hide on the Timeline tab");
		await shots(s, "G1c", "desktop", SEL.anvil);
		await openBoard(s.driver);
		expect((await boardBar(s.driver)).visible).toBe(true);
		expectUntouched(initial, s.vaultDir);
	}, 120_000);

	it("G3: grouped by Act, the columns are labelled as on the Timeline; choosing writes nothing", async () => {
		const cols = await chooseGroupBy(s.driver, "act");
		expect(asCols(cols)).toEqual(ACT_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		expect(cols.find((c) => c.key === "new")?.hint).toBe("Drop a scene here");
		await expectCards(s, "act");
		await shots(s, "G3a", "desktop", KB.board);
		await shots(s, "G12a", "desktop", SEL.anvil, { themes: ["light"] });
		await PAUSE(800);
		expectUntouched(initial, s.vaultDir);
	}, 120_000);

	it("G9: a drag over New act names Act 3; the drop writes act 3 with no prompt; one undo restores", async () => {
		const before = snapshotVault(s.vaultDir);
		const drag = await startDrag(s, S6, "new");
		try {
			expect(await outlinedColumns(s.driver)).toEqual(["new"]);
			expect((await untilColumns(s.driver, () => true, "the Board")).find((c) => c.key === "new")?.hint).toBe("Act 3");
			await shots(s, "G9a", "desktop", SEL.anvil, { fit: "none" });
		} finally {
			await drag.release();
		}
		const fm = await untilOnDisk(s, S6, (f) => f["act"] === 3, "act: 3");
		expect(fm["beat"]).toBe("[[The Gathering Dark]]");
		expect(await s.driver.run<boolean>(`return !!__find(".modal");`)).toBe(false);
		const changed = changedKeys(before, s.vaultDir);
		expect(changed[S6]).toContain("act");
		for (const [rel, keys] of Object.entries(changed)) expect({ rel, keys: keys.filter((k) => k !== "order" && !(rel === S6 && k === "act")) }).toEqual({ rel, keys: [] });

		const cols = await untilColumns(s.driver, (c) => c.some((x) => x.key === "act:3"), "an Act 3 column");
		expect(asCols(cols)).toEqual([
			["act:1", "Act 1 · The Failing Light", 3, [S1, S2, S3]],
			["act:2", "Act 2 · The Gathering Dark", 2, [S4, S5]],
			["act:3", "Act 3 · The Gathering Dark", 1, [S6]],
			["new", "+ New act", null, []],
			["none", "No act", 0, []],
		]);
		await shots(s, "G9b", "desktop", KB.board);

		await undoTo(s, before);
		expect(asCols(await untilColumns(s.driver, (c) => !c.some((x) => x.key === "act:3"), "Act 3 to go after the undo"))).toEqual(ACT_BOARD);
	}, 120_000);

	it("G10b: ← in the first column does nothing; → moves into the next act and announces it", async () => {
		const before = snapshotVault(s.vaultDir);
		expect(await focusCard(s.driver, S1)).toBe(true);
		await pressKey(s, "ArrowLeft");
		await PAUSE(800);
		expectUntouched(before, s.vaultDir);

		expect(await focusCard(s.driver, S2)).toBe(true);
		await pressKey(s, "ArrowRight");
		const said = await s.driver.until<string>(`(() => document.querySelector(${lit(KB.live)})?.textContent ?? "")()`, (t) => t.startsWith("Moved"), "the key move's announcement");
		expect(said).toBe("Moved The Salty Gull to Act 2 · The Gathering Dark, position 4 of 4");
		await untilOnDisk(s, S2, (f) => f["act"] === 2, "act: 2");
		const cols = await untilColumns(s.driver, (c) => c.find((x) => x.key === "act:2")?.cards.some((x) => x.path === S2) === true, "The Salty Gull in Act 2");
		expect(cols.find((c) => c.key === "act:2")?.cards.map((x) => x.path)).toEqual([S4, S5, S6, S2]);
		await shots(s, "G10b", "desktop", KB.board);

		await undoTo(s, before);
		expect(asCols(await untilColumns(s.driver, (c) => c[0]?.cards.length === 3, "The Salty Gull back in Act 1"))).toEqual(ACT_BOARD);
		s.log.line(`[live] announced after the undo: ${await announcement(s.driver)}`);
	}, 120_000);

	it("G4/G5a: chapter columns in natural order; New chapter prompts with 7 and Escape writes nothing", async () => {
		const cols = await chooseGroupBy(s.driver, "chapter");
		expect(asCols(cols)).toEqual(CHAPTER_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		await expectCards(s, "chapter");
		await shots(s, "G4a", "desktop", KB.board);

		const before = snapshotVault(s.vaultDir);
		await dragCard(s, S2, "new");
		await s.driver.untilVisible(".modal.sf-chapter-modal");
		const prompt = await s.driver.run<{ title: string; text: string; value: string; selected: boolean } | null>(`
const m = __find(".modal.sf-chapter-modal");
if (!m) return null;
const input = m.querySelector("input.sf-chapter-input");
return {
	title: __text(m.querySelector(".modal-title")),
	text: __text(m.querySelector(".modal-content p")),
	value: input ? input.value : "",
	selected: !!input && input.selectionStart === 0 && input.selectionEnd === input.value.length,
};`);
		expect(prompt).toEqual({ title: "New chapter", text: "Move “The Salty Gull” to a new chapter.", value: "7", selected: true });
		await shots(s, "G5a", "desktop", ".modal.sf-chapter-modal", { fit: "none" });
		if (!(await s.driver.run<boolean>(`return !!__find(".modal.sf-chapter-modal");`))) throw new Error("the New chapter prompt closed during the capture");
		await s.driver.run(`__find(".modal.sf-chapter-modal input.sf-chapter-input")?.focus(); return true;`);
		await pressKey(s, "Escape");
		await s.driver.untilGone(".modal.sf-chapter-modal");
		await PAUSE(800);
		expectUntouched(before, s.vaultDir);
		expect(asCols(await untilColumns(s.driver, () => true, "the chapter board"))).toEqual(CHAPTER_BOARD);
	}, 120_000);

	it("G6/G10c: a column per character, the empty ones too; no POV pill, but the card still announces its POV", async () => {
		const cols = await chooseGroupBy(s.driver, "pov");
		expect(asCols(cols)).toEqual(POV_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		expect(cols.at(-1)).toMatchObject({ role: "none", hint: "Drop here to clear the POV" });
		await expectCards(s, "pov");
		const views = await s.driver.eval<Record<string, CardView>>(boardCardsProbe());
		expect(Object.values(views).flatMap((v) => v.pills.filter((p) => p.key !== null).map((p) => `${v.path}: ${p.key}`))).toEqual([]);
		// K7a: the POV's place goes to the others: Scene 1 (POV Mara, with Tobias) shows Tobias alone.
		expect(views[S1]?.pills.map((p) => [p.key, p.name])).toEqual([[null, "Tobias Ferro"]]);
		expect(await cardLabel(s, S2)).toBe("The Salty Gull — draft. POV Mara Stoneway, with Jonas Kell, Elke Stoneway. At The Salty Gull. A rumour points to the west cape.");
		await shots(s, "G6a", "desktop", KB.board);
		await PAUSE(800);
		expectRestored(s, initial);
	}, 120_000);

	it("G8a/G8b: a drag into Jonas Kell's column writes only pov and order; one undo restores", async () => {
		const before = snapshotVault(s.vaultDir);
		const drag = await startDrag(s, S2, "pov:Jonas Kell");
		try {
			expect(await outlinedColumns(s.driver)).toEqual(["pov:Jonas Kell"]);
			await shots(s, "G8a", "desktop", SEL.anvil, { fit: "none" });
		} finally {
			await drag.release();
		}
		const fm = await untilOnDisk(s, S2, (f) => f["pov"] === "[[Jonas Kell]]", 'pov: "[[Jonas Kell]]"');
		expect(fm["characters"]).toEqual(["[[Mara Stoneway]]", "[[Jonas Kell]]", "[[Elke Stoneway]]"]);
		const changed = changedKeys(before, s.vaultDir);
		expect(changed[S2]).toContain("pov");
		for (const [rel, keys] of Object.entries(changed)) expect({ rel, keys: keys.filter((k) => k !== "order" && !(rel === S2 && k === "pov")) }).toEqual({ rel, keys: [] });

		await untilColumns(s.driver, (c) => c.find((x) => x.key === "pov:Jonas Kell")?.cards.some((x) => x.path === S2) === true, "The Salty Gull under Jonas Kell");
		const moved = await s.driver.until<Record<string, CardView> | null>(boardCardsProbe(), (v) => v?.[S2] !== undefined, "the moved card");
		expect(moved?.[S2]?.pills.map((p) => [p.key, p.name])).toEqual([[null, "Mara Stoneway"], [null, "Elke Stoneway"]]);

		await undoTo(s, before);
		expect(asCols(await untilColumns(s.driver, (c) => c[1]?.cards.length === 0, "Jonas Kell's column empty again"))).toEqual(POV_BOARD);
	}, 120_000);

	it("G7/G8c: Location columns without the 📍 line; a drop into No location removes the key; one undo restores", async () => {
		const cols = await chooseGroupBy(s.driver, "location");
		expect(asCols(cols)).toEqual(LOCATION_BOARD);
		expect(misplacedCards(cols)).toEqual([]);
		expect(cols.at(-1)).toMatchObject({ role: "none", hint: "Drop here to clear the location" });
		await expectCards(s, "location");
		expect(await s.driver.run<number>(`return __all(${lit(`${KB.board} .sf-kb-card-loc`)}).length;`)).toBe(0);
		await shots(s, "G7a", "desktop", KB.board);

		const before = snapshotVault(s.vaultDir);
		await dragCard(s, S2, "none");
		await untilOnDisk(s, S2, (f) => !("location" in f), "no location key");
		expect(fs.readFileSync(path.join(s.vaultDir, S2), "utf8")).not.toMatch(/^location:/m);
		for (const [rel, keys] of Object.entries(changedKeys(before, s.vaultDir))) {
			expect({ rel, keys: keys.filter((k) => k !== "order" && !(rel === S2 && k === "location")) }).toEqual({ rel, keys: [] });
		}
		const moved = await untilColumns(s.driver, (c) => c.at(-1)?.cards.some((x) => x.path === S2) === true, "The Salty Gull under No location");
		expect(moved.at(-1)).toMatchObject({ key: "none", count: 1, hint: null });

		await undoTo(s, before);
		expect(asCols(await untilColumns(s.driver, (c) => c.at(-1)?.count === 0, "No location empty again"))).toEqual(LOCATION_BOARD);
	}, 120_000);

	it("per scope: each scope keeps its own grouping, data.json holds exactly the choices, the vault is as it was", async () => {
		await chooseGroupBy(s.driver, "act");
		await scopeBoard(s, DYING_LIGHT, 4);
		expect((await boardBar(s.driver)).value).toBe("status");
		await chooseGroupBy(s.driver, "pov");
		await scopeBoard(s, WARDENS_OATH, 2);
		expect((await boardBar(s.driver)).value).toBe("status");
		await scopeBoard(s, BOOK, 6);
		expect((await boardBar(s.driver)).value).toBe("act");
		expect(asCols(await untilColumns(s.driver, (c) => c[0]?.key === "act:1", "the book's Act board"))).toEqual(ACT_BOARD);
		await scopeBoard(s, DYING_LIGHT, 4);
		expect((await boardBar(s.driver)).value).toBe("pov");
		await expectCards(s, "pov", [S1, S2, S3, S4]);

		const want = { [`book:${BOOK}`]: "act", [`plotline:${DYING_LIGHT}`]: "pov" };
		const end = Date.now() + 10_000;
		let stored: unknown = null;
		while (Date.now() < end) {
			stored = (JSON.parse(fs.readFileSync(path.join(s.vaultDir, DATA_JSON), "utf8")) as { settings?: { boardGroupBy?: unknown } }).settings?.boardGroupBy;
			if (isDeepStrictEqual(stored, want)) break;
			await PAUSE(200);
		}
		expect(stored).toEqual(want);
		expectRestored(s, initial);
	}, 120_000);

	it("restart: Obsidian launched again on the data.json left on disk opens each scope on its own grouping", async () => {
		const pluginData: unknown = JSON.parse(fs.readFileSync(path.join(s.vaultDir, DATA_JSON), "utf8"));
		await s.close();
		s = await launch(cfg, { pluginData }, "board group by e2e (desktop, after the restart)");
		await s.driver.closeAll();
		const restarted = snapshotVault(s.vaultDir);

		await scopeBoard(s, BOOK, 6);
		expect((await boardBar(s.driver)).value).toBe("act");
		expect(asCols(await untilColumns(s.driver, (c) => c[0]?.key === "act:1", "the book's Act board"))).toEqual(ACT_BOARD);
		await scopeBoard(s, DYING_LIGHT, 4);
		expect((await boardBar(s.driver)).value).toBe("pov");
		await untilColumns(s.driver, (c) => c[0]?.key.startsWith("pov:") === true, "The Dying Light's POV board");
		await scopeBoard(s, WARDENS_OATH, 2);
		expect((await boardBar(s.driver)).value).toBe("status");
		await PAUSE(800);
		expectUntouched(restarted, s.vaultDir);
	}, 180_000);
});

interface ScrollBox {
	readonly scrollWidth: number;
	readonly clientWidth: number;
}

interface PhoneLayout {
	readonly headWidth: number;
	readonly headLeft: number;
	readonly headPadLeft: number;
	readonly barTop: number;
	readonly barLeft: number;
	readonly tabsBottom: number;
	readonly labelFont: string;
	readonly selectFont: string;
	readonly selectHeight: number;
	/** `.sf-kb-board` (overflow-x: auto). */
	readonly board: ScrollBox;
	/** The `.sf-zoom-wrap` the Board is drawn in (overflow: auto); zeros when there is none. */
	readonly zoomWrap: ScrollBox;
}

/** The Anvil header, the Board bar, the tabs and the Board's two scrollers, or null. */
function phoneLayoutProbe(): string {
	return snippet(`
const bar = __find(${lit(KB.bar)});
const label = __find(${lit(KB.barLabel)});
const sel = __find(${lit(KB.groupSelect)});
const board = __find(${lit(KB.board)});
const head = bar ? bar.parentElement : null;
const tabs = __all(${lit(`${SEL.anvil} .sf-ws-mode[data-ws-layout]`)}).filter(__visible);
if (!bar || !label || !sel || !board || !head || tabs.length === 0) return null;
const wrap = board.closest(".sf-zoom-wrap");
const box = (el) => (el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : { scrollWidth: 0, clientWidth: 0 });
return {
	headWidth: head.getBoundingClientRect().width,
	headLeft: head.getBoundingClientRect().left,
	headPadLeft: parseFloat(getComputedStyle(head).paddingLeft),
	barTop: bar.getBoundingClientRect().top,
	barLeft: bar.getBoundingClientRect().left,
	tabsBottom: Math.max(...tabs.map((t) => t.getBoundingClientRect().bottom)),
	labelFont: getComputedStyle(label).fontSize,
	selectFont: getComputedStyle(sel).fontSize,
	selectHeight: sel.getBoundingClientRect().height,
	board: box(board),
	zoomWrap: box(wrap),
};`);
}

describe.skipIf(skip !== null)("spec 019 T4.3: Group by on the Board (phone emulation)", () => {
	let s: Session;

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "board group by e2e (phone)");
		await setDevice(s.driver, "phone");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	it("G11: the bar sits on its own row under the tabs with the larger text; the board scrolls sideways", async () => {
		expect(await s.driver.eval<boolean>(`document.body.classList.contains("is-mobile")`)).toBe(true);
		const before = snapshotVault(s.vaultDir);
		await scopeBoard(s, BOOK, 6);
		expect(await boardBar(s.driver)).toMatchObject({ visible: true, value: "status", options: OPTIONS, name: "Group by" });
		const cols = await chooseGroupBy(s.driver, "pov");
		expect(asCols(cols)).toEqual(POV_BOARD);
		await expectCards(s, "pov");

		// Mobile emulation keeps the desktop window's width; the phone's width is what makes the
		// header wrap (G11), so the layout is measured at the phone metrics the G11a capture uses.
		const phone = metricsFor("phone", cfg.window);
		await s.cdp.send("Emulation.setDeviceMetricsOverride", { width: phone.width, height: phone.height, deviceScaleFactor: phone.dpr, mobile: phone.mobile });
		let layout: PhoneLayout | null;
		try {
			layout = await s.driver.until<PhoneLayout | null>(phoneLayoutProbe(), (v) => v !== null && v.headWidth <= phone.width, `the Anvil laid out ${phone.width} px wide`);
		} finally {
			await s.cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
		}
		s.log.line(`[live] G11 layout: ${JSON.stringify(layout)}`);
		if (layout === null) throw new Error("the phone Anvil has no Board bar, tabs or board");
		// Its own row: the bar starts below the last tab and at the header's left edge (wrapped).
		expect(layout.barTop).toBeGreaterThanOrEqual(layout.tabsBottom - 1);
		expect(layout.barLeft - layout.headLeft).toBeLessThanOrEqual(layout.headPadLeft + 2);
		expect(layout.labelFont).toBe("12.5px");
		expect(layout.selectFont).toBe("13px");
		expect(Math.round(layout.selectHeight)).toBe(32);
		// The Board scrolls sideways: the board itself (overflow-x: auto) or the zoom wrapper it is drawn in.
		const scrolls = (b: { scrollWidth: number; clientWidth: number }): boolean => b.scrollWidth > b.clientWidth + 1;
		expect(scrolls(layout.board) || scrolls(layout.zoomWrap)).toBe(true);
		await shots(s, "G11a", "phone", SEL.anvil, { fit: "none" });

		await PAUSE(800);
		expectUntouched(before, s.vaultDir);
	}, 120_000);
});

describe.skipIf(skip === null)("spec 019 T4.3 live", () => {
	it.skip(skip ?? "", () => undefined);
});

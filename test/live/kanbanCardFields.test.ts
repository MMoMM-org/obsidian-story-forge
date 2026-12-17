/**
 * Spec 018 T3.3 (kanban card fields, #33), end to end in real Obsidian, on a COPY of test/StoryForge.
 * Two launches, one per device: Obsidian's mobile emulation reloads the window (live run
 * 2026-12-01), so the phone run sets the device first on a fresh launch, as a phone session would.
 * Within a launch the steps run in order on the same vault.
 *
 *   npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/kanbanCardFields.test.ts
 *
 * The vault copy edits three scenes (fixtures.ts › kanbanCardFiles; the seed vault is untouched):
 * Scene 6 gets POV plus four others, one without a note, and a subtitle too long for two lines
 * (K4a/K4d, K3); Scene 3 an unresolved POV and location (K5); Scene 4 loses its subtitle (K2).
 *
 * Desktop: the Board shows, for every scene, exactly the fields its frontmatter has (6 of 6, the
 * PRD KPI) → the long subtitle is two lines high and clamped → a real mouse hover on +2 lists the
 * hidden names; a click on one, and on a card name, drills into the Anvil's editor pane, opens no
 * note and writes nothing → a click on +2 itself inspects the scene → an unresolved name is muted,
 * not a link, and a click on it inspects its scene.
 * Phone (emulateMobile): the same 6 of 6 → names take no pointer and are drawn in text colour; a
 * touch tap on a name inspects the scene, a touch tap on +2 opens no list and inspects the scene.
 *
 * STORY_FORGE_LIVE_SCREENSHOTS=1 captures K1a, K4a, K4d, K5a (desktop) and K9a (phone), each in dark
 * and light (K10), into test/live/output/screenshots-018-<ts>/; a failed capture is logged, never
 * fails a step. The ids carry an `a` because the capture names files by `<letter><digit><letter>`
 * state ids; they are the mockups' K1, K4a, K4d, K5, K9.
 *
 * Manual (not automatable here): a real touch screen, and the visual comparison of the screenshots
 * with docs/XDD/specs/018-kanban-card-fields/mockups.html.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme } from "./capture";
import { describeDiff, diffSnapshots, isSameSnapshot, snapshotVault, type Snapshot } from "./disk";
import { PAUSE } from "./driver";
import {
	BARE_SCENE, CROWDED_SCENE, FULL_SCENE, kanbanCardFiles, NO_NOTE_CHARACTER, NO_NOTE_LOCATION, UNRESOLVED_SCENE,
} from "./fixtures";
import { hover, hoverAway, tap, touchTap } from "./flows";
import { launch, type Session } from "./harness";
import {
	boardCardsProbe, cardShape, clampProblems, closePane, expectedCard, KB, listPlacementProblems, moreList, moreListProbe,
	morePlacementProbe, nameHit, openBoard, openMarkdownPaths, recordedPointerTypes, recordPointerTypes, sceneFacts, scrollIntoView,
	subtitleBox, UNRESOLVED_NAME_TITLE, untilInspected,
	type CardView, type MoreItemView, type MorePlacement,
} from "./kanban";
import { liveContext } from "./liveContext";
import type { Device, Theme } from "./mockups";
import { lit } from "./page";
import { runLog } from "./runLog";
import type { VaultSpec } from "./vault";

const { cfg, skip } = liveContext();

const MARA = "30 Canon/31 Characters/Mara Stoneway.md";
const TOBIAS = "30 Canon/31 Characters/Tobias Ferro.md";

const vaultSpec = (): VaultSpec => ({ files: kanbanCardFiles((rel) => fs.readFileSync(path.join(cfg.vaultSource, rel), "utf8")) });

/** Every scene note of the vault copy on disk (`type: scene`), outside 00 Meta (its templates). */
function scenesOnDisk(root: string): string[] {
	return fs.readdirSync(root, { recursive: true }).map((p) => String(p).split(path.sep).join("/"))
		.filter((rel) => rel.endsWith(".md") && !rel.startsWith(".") && !rel.startsWith("00 Meta/"))
		.filter((rel) => /^---\r?\n(?:[^\n]*\n)*?type: scene\r?\n/.test(fs.readFileSync(path.join(root, rel), "utf8")))
		.sort();
}

let shotsDir = "";

/**
 * Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1), dark then light (K10). `prepare` runs after each
 * theme switch (a hover state is set up again). A failed capture is logged, never fails the step.
 */
async function shots(s: Session, stateId: string, device: Device, subject: string, opts: { fit?: "content" | "none"; prepare?: () => Promise<void> } = {}): Promise<void> {
	if (!cfg.screenshots) return;
	for (const theme of ["dark", "light"] as const satisfies readonly Theme[]) {
		try {
			if (shotsDir === "") {
				shotsDir = path.join(cfg.outputDir, `screenshots-018-${runLog(cfg.outputDir).stamp}`);
				fs.mkdirSync(shotsDir, { recursive: true });
			}
			await setTheme(s.driver, theme);
			if (opts.prepare !== undefined) await opts.prepare();
			await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, { stateId, variant: { device, theme }, subject, ...(opts.fit === undefined ? {} : { fit: opts.fit }) });
		} catch (err) {
			s.log.line(`[live] capture ${stateId} (${device}, ${theme}) failed: ${String(err)}`);
		}
	}
}

function expectUnchanged(before: Snapshot, root: string): void {
	const diff = diffSnapshots(before, snapshotVault(root));
	expect(isSameSnapshot(diff), describeDiff(diff)).toBe(true);
}

/** The 6-of-6 step, registered once per device. `session()` is read inside the step. */
function everyCardStep(session: () => Session, device: Device): void {
	it("every scene card shows the fields its scene has", async () => {
		const s = session();
		await openBoard(s.driver);
		const scenes = scenesOnDisk(s.vaultDir);
		expect(scenes).toHaveLength(6);
		const facts = await sceneFacts(s.driver, scenes);
		const cards = await s.driver.until<Record<string, CardView> | null>(boardCardsProbe(), (v) => v !== null && scenes.every((p) => p in v), "a Board card for every scene");
		if (cards === null) throw new Error("the Board has no cards");
		expect(Object.keys(cards).sort()).toEqual(scenes);

		const results = scenes.map((p) => {
			const card = cards[p];
			const fact = facts[p];
			if (card === undefined || fact === undefined) throw new Error(`no card or facts for ${p}`);
			const { shape, problems } = cardShape(card);
			return { path: p, shape, problems, expected: expectedCard(fact) };
		});
		const ok = results.filter((r) => r.problems.length === 0 && JSON.stringify(r.shape) === JSON.stringify(r.expected));
		s.log.line(`[live] ${device}: ${ok.length} of ${scenes.length} cards show exactly the fields their scene has`);
		for (const r of results) expect({ path: r.path, shape: r.shape, problems: r.problems }).toEqual({ path: r.path, shape: r.expected, problems: [] });

		// The fixture cases are on the Board as meant (else the 6 of 6 would prove less than it says).
		expect(results.find((r) => r.path === CROWDED_SCENE)?.shape.more).toBe(2);
		expect(results.find((r) => r.path === UNRESOLVED_SCENE)?.shape.pov).toEqual({ text: NO_NOTE_CHARACTER, path: "" });
		expect(results.find((r) => r.path === UNRESOLVED_SCENE)?.shape.location).toEqual({ text: NO_NOTE_LOCATION, path: "" });
		expect(results.find((r) => r.path === BARE_SCENE)?.shape.subtitle).toBeNull();
		expect(results.find((r) => r.path === FULL_SCENE)?.shape).toMatchObject({ subtitle: expect.any(String), pov: { path: MARA }, location: expect.anything() });
	}, 60_000);
}

describe.skipIf(skip !== null)("spec 018 T3.3: kanban card fields on the Board (desktop)", () => {
	let s: Session;

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "kanban card fields e2e (desktop)");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	everyCardStep(() => s, "desktop");

	it("the subtitle is clamped to two lines", async () => {
		await scrollIntoView(s.driver, KB.card(CROWDED_SCENE));
		const box = await subtitleBox(s.driver, CROWDED_SCENE);
		s.log.line(`[live] subtitle box: ${JSON.stringify(box)}`);
		if (box === null) throw new Error("the crowded scene's card has no subtitle");
		expect(clampProblems(box)).toEqual([]);

		await shots(s, "K1a", "desktop", KB.card(FULL_SCENE), { prepare: () => scrollIntoView(s.driver, KB.card(FULL_SCENE)) });
		await shots(s, "K4a", "desktop", KB.card(CROWDED_SCENE), { prepare: () => scrollIntoView(s.driver, KB.card(CROWDED_SCENE)) });
		await shots(s, "K5a", "desktop", KB.card(UNRESOLVED_SCENE), { prepare: () => scrollIntoView(s.driver, KB.card(UNRESOLVED_SCENE)) });
	}, 120_000);

	it("hovering +N lists the hidden names and a click drills without writing", async () => {
		await closePane(s.driver);
		const before = snapshotVault(s.vaultDir);
		const openBefore = await openMarkdownPaths(s.driver);

		const openList = async (): Promise<MoreItemView[]> => {
			await hoverAway(s);
			await scrollIntoView(s.driver, KB.card(CROWDED_SCENE));
			await hover(s, KB.more(CROWDED_SCENE));
			const items = await s.driver.until<MoreItemView[] | null>(moreListProbe(), (v) => v !== null, "the +N list to open on hover");
			return items ?? [];
		};
		const items = await openList();
		expect(items).toEqual([
			{ text: "Tobias Ferro", link: TOBIAS, unresolved: false, title: null },
			{ text: NO_NOTE_CHARACTER, link: null, unresolved: true, title: UNRESOLVED_NAME_TITLE },
		]);
		// The list opens at its +N, not shifted by the workspace leaf (a `contain` containing block).
		const placement = await s.driver.eval<MorePlacement | null>(morePlacementProbe(CROWDED_SCENE));
		s.log.line(`[live] +N list placement: ${JSON.stringify(placement)}`);
		if (placement === null) throw new Error("the +N list or its +N is gone");
		expect(listPlacementProblems(placement)).toEqual([]);
		await shots(s, "K4d", "desktop", KB.moreList, { fit: "none", prepare: async () => { await openList(); } });
		if ((await moreList(s.driver)) === null) await openList();

		// A click on a hidden name: the pointer moves from +N into the list (it stays open), then clicks.
		await tap(s, `${KB.moreItem}[data-sf-link="${TOBIAS}"]`);
		await untilInspected(s.driver, TOBIAS);
		await s.driver.untilGone(KB.moreList);
		// A click on a name on the card drills the same way.
		await tap(s, KB.pillName(CROWDED_SCENE, MARA));
		await untilInspected(s.driver, MARA);

		await PAUSE(800);
		expect(await openMarkdownPaths(s.driver)).toEqual(openBefore);
		expectUnchanged(before, s.vaultDir);
	}, 120_000);

	it("a click on +N inspects the scene", async () => {
		await closePane(s.driver);
		const before = snapshotVault(s.vaultDir);
		await scrollIntoView(s.driver, KB.card(CROWDED_SCENE));
		await tap(s, KB.more(CROWDED_SCENE));
		await untilInspected(s.driver, CROWDED_SCENE);
		await hoverAway(s);
		await s.driver.untilGone(KB.moreList);
		await PAUSE(800);
		expectUnchanged(before, s.vaultDir);
	}, 60_000);

	it("an unresolved name is muted and not a link", async () => {
		await closePane(s.driver);
		const before = snapshotVault(s.vaultDir);
		const openBefore = await openMarkdownPaths(s.driver);
		const view = (await s.driver.eval<Record<string, CardView> | null>(boardCardsProbe()))?.[UNRESOLVED_SCENE];
		expect(view?.pills[0]).toEqual({ key: "POV: ", name: NO_NOTE_CHARACTER, link: null, unresolved: true, title: UNRESOLVED_NAME_TITLE });
		expect(view?.location).toEqual({ text: NO_NOTE_LOCATION, link: null, title: UNRESOLVED_NAME_TITLE });
		const look = await s.driver.run<{ border: string; nameColor: string; linkColor: string } | null>(`
const pill = __find(${lit(`${KB.card(UNRESOLVED_SCENE)} .sf-kb-pill--unresolved`)});
const linked = __find(${lit(`${KB.card(UNRESOLVED_SCENE)} .sf-kb-pill-name[data-sf-link]`)});
if (!pill || !linked) return null;
return { border: getComputedStyle(pill).borderTopStyle, nameColor: getComputedStyle(pill.querySelector(".sf-kb-pill-name")).color, linkColor: getComputedStyle(linked).color };`);
		expect(look?.border).toBe("dashed");
		expect(look?.nameColor).not.toBe(look?.linkColor);

		// Nothing to open: the click falls to the card body, which inspects the scene.
		await scrollIntoView(s.driver, KB.card(UNRESOLVED_SCENE));
		await tap(s, `${KB.card(UNRESOLVED_SCENE)} .sf-kb-pill--unresolved .sf-kb-pill-name`);
		await untilInspected(s.driver, UNRESOLVED_SCENE);
		await PAUSE(800);
		expect(await openMarkdownPaths(s.driver)).toEqual(openBefore);
		expectUnchanged(before, s.vaultDir);
	}, 60_000);
});

describe.skipIf(skip !== null)("spec 018 T3.3: kanban card fields on the Board (phone emulation)", () => {
	let s: Session;

	beforeAll(async () => {
		s = await launch(cfg, vaultSpec(), "kanban card fields e2e (phone)");
		await setDevice(s.driver, "phone");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	everyCardStep(() => s, "phone");

	it("on a phone names are plain text and a tap inspects the scene", async () => {
		expect(await s.driver.eval<boolean>(`document.body.classList.contains("is-mobile")`)).toBe(true);
		await closePane(s.driver);
		await scrollIntoView(s.driver, KB.card(FULL_SCENE));
		for (const sel of [KB.pillName(FULL_SCENE, MARA), `${KB.card(FULL_SCENE)} .sf-kb-card-loc[data-sf-link]`]) {
			const hit = await nameHit(s.driver, sel);
			s.log.line(`[live] K9 ${sel}: ${JSON.stringify(hit)}`);
			expect(hit).toMatchObject({ pointerEvents: "none", hit: "card" });
			expect(hit?.color).not.toBe(hit?.linkColor);
		}
		await shots(s, "K9a", "phone", KB.board, { prepare: () => scrollIntoView(s.driver, KB.card(FULL_SCENE)) });

		const before = snapshotVault(s.vaultDir);
		const openBefore = await openMarkdownPaths(s.driver);
		await recordPointerTypes(s.driver);
		await scrollIntoView(s.driver, KB.card(FULL_SCENE));
		await touchTap(s, KB.pillName(FULL_SCENE, MARA));
		await untilInspected(s.driver, FULL_SCENE);
		expect(await s.driver.run<boolean>(`return !!__find(${lit(KB.inspected(MARA))});`)).toBe(false);

		await closePane(s.driver);
		await scrollIntoView(s.driver, KB.card(CROWDED_SCENE));
		await touchTap(s, KB.more(CROWDED_SCENE));
		await untilInspected(s.driver, CROWDED_SCENE);
		expect(await moreList(s.driver)).toBeNull();

		const types = await recordedPointerTypes(s.driver);
		s.log.line(`[live] pointer types seen: ${JSON.stringify(types)}`);
		expect(types.length).toBeGreaterThanOrEqual(2);
		expect(types.every((t) => t === "touch")).toBe(true);
		await PAUSE(800);
		expect(await openMarkdownPaths(s.driver)).toEqual(openBefore);
		expectUnchanged(before, s.vaultDir);
	}, 120_000);
});

describe.skipIf(skip === null)("spec 018 T3.3 live", () => {
	it.skip(skip ?? "", () => undefined);
});

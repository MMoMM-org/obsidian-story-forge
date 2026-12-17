/**
 * Spec 017 T5.4 (relation editing, #18), end to end in real Obsidian, on a COPY of test/StoryForge.
 * Two launches, one per device: Obsidian's mobile emulation reloads the window (live run
 * 2026-12-01), so the phone run sets the device first on a fresh launch, as a phone session would.
 * Within a launch the steps run in order on the same vault (a journey: each builds on the one before).
 *
 *   npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npx vitest run --config vitest.live.config.ts test/live/relationEditing.test.ts
 *
 * Keys, typing and taps go through CDP's Input domain (flows.ts › Pilot): trusted events reach
 * Obsidian's keymap, which owns the popover's ↑/↓/Enter/Escape, and the entry box as one event.
 *
 * Workbench (desktop, then phone): Scene 5 in edit mode → Escape closes the open suggestion list
 * first and a second Escape drops the entry box (T3.1) → Tobias Ferro added to `characters` from the
 * popover (desktop ↓ Enter, phone tap) adds exactly one chip (T2.2), outlined, label marked, Save
 * under the chips, nothing written (K3) → Save writes the link → one undo reverts it → typed
 * "Captain Vell" (no such note) shows the no-match hint, Enter adds one unresolved chip (K5) → × it,
 * the field is clean. Phone also: × and + link are at least 32 px and do not overlap (F6, K8).
 * Anvil (desktop): object `owner` (Shadow Lantern) × then + link → Mara Stoneway by ↓ Enter writes
 * at once, as a scalar, with no Save (K7) → undo is one step per write.
 *
 * STORY_FORGE_LIVE_SCREENSHOTS=1 captures K3a, K5a, K7a (desktop, light) and K8a, K5a (phone, light)
 * into test/live/output/screenshots-017-<ts>/; a failed capture is logged, never fails a step. The
 * ids carry an `a` because the capture names files by `<letter><digit><letter>` state ids; they are
 * the mockups' K3, K5, K7, K8.
 *
 * Manual (not automatable here): the popover opening above the on-screen keyboard (K8), a real
 * touch screen, and the visual comparison of the screenshots with mockups.html.
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme } from "./capture";
import { readVaultText } from "./disk";
import { PAUSE } from "./driver";
import {
	addChipViaSuggestion, chipNames, chipRow, chipRowProbe, enterEditMode, frontmatterProbe, inspectCard, isMarkedUnsaved, openCodex,
	openEntryBox, pressKey, revealWorkbench, saveField, SEL, tapTargetProblems, tapTargets, typeText, untilFrontmatter,
	untilSuggestions, type ChipRowView,
} from "./flows";
import { launch, type Session } from "./harness";
import { liveContext } from "./liveContext";
import type { Device } from "./mockups";
import { lit, snippet } from "./page";
import { runLog } from "./runLog";
import { openCodexTab, openFollowed } from "./sections";

const { cfg, skip } = liveContext();

const SCENE5 = "10 Manuscript/Wardens of Moonharbor/Scene 5 - A Message in Salt.md";
const SCENE5_TITLE = "A Message in Salt";
const LANTERN = "30 Canon/33 Objects/Shadow Lantern.md";
const MARA = "[[Mara Stoneway]]";
const JONAS = "[[Jonas Kell]]";
const TOBIAS = "[[Tobias Ferro]]";
const SILVAN = "[[Silvan Nightweaver]]";
const NO_NOTE = "Captain Vell";

const CHARACTERS = SEL.chipRow(SEL.workbench, "characters");
const OWNER = SEL.chipRow(SEL.anvil, "owner");

let shotsDir = "";

/** Opt-in evidence (STORY_FORGE_LIVE_SCREENSHOTS=1); a failed capture is logged, never fails the step. */
/**
 * Capture `subject`. On the phone the `characters` row sits below the fold of the Workbench, so
 * `reveal` scrolls that row to the middle first and the viewport is kept as it is (#105).
 */
async function shot(s: Session, stateId: string, device: Device, subject: string, reveal?: string): Promise<void> {
	if (!cfg.screenshots) return;
	try {
		if (shotsDir === "") {
			shotsDir = path.join(cfg.outputDir, `screenshots-017-${runLog(cfg.outputDir).stamp}`);
			fs.mkdirSync(shotsDir, { recursive: true });
		}
		await setTheme(s.driver, "light");
		if (reveal !== undefined) await s.driver.run(`__find(${lit(reveal)})?.scrollIntoView({ block: "center" }); return true;`);
		await capture(s.driver, s.cdp, s.port, cfg.window, shotsDir, {
			stateId, variant: { device, theme: "light" }, subject, ...(reveal !== undefined ? { fit: "none" as const } : {}),
		});
	} catch (err) {
		s.log.line(`[live] capture ${stateId} (${device}) failed: ${String(err)}`);
	}
}

const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * The Workbench part, registered once per device into the calling `describe`. `session()` is read
 * inside each step: the launch happens in that describe's `beforeAll`.
 */
function workbenchJourney(session: () => Session, device: Device): void {
	const pick = device === "phone" ? "tap" : "keys";
	let before: Record<string, unknown> | null = null;
	let rawBefore = "";

	it(`${device}: Scene 5 in edit mode shows characters as chips, nothing pending`, async () => {
		const s = session();
		await openFollowed(s.driver, SCENE5);
		await openCodexTab(s.driver);
		await revealWorkbench(s.driver);
		await s.driver.untilVisible(`${SEL.workbench} .sf-title`, SCENE5_TITLE);
		await enterEditMode(s.driver);
		const row = await chipRow(s.driver, CHARACTERS);
		expect(row.chips.map((c) => c.label)).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(row.chips.some((c) => c.pending || c.unresolved)).toBe(false);
		expect(row.add).toBe(true);
		expect(await isMarkedUnsaved(s.driver, "characters")).toBe(false);
		before = await s.driver.eval<Record<string, unknown> | null>(frontmatterProbe(SCENE5));
		expect(before?.["characters"]).toEqual([MARA, JONAS]);
		rawBefore = readVaultText(s.vaultDir, SCENE5);
	}, 60_000);

	it(`${device}: Escape closes the open suggestion list first; a second Escape drops the entry box (T3.1)`, async () => {
		const s = session();
		await openEntryBox(s, CHARACTERS);
		await typeText(s, "To");
		await untilSuggestions(s.driver, (v) => v.open, "the suggestion list for \"To\"");
		await pressKey(s, "Escape");
		await untilSuggestions(s.driver, (v) => !v.open, "the suggestion list to close on the first Escape");
		const afterFirst = await chipRow(s.driver, CHARACTERS);
		expect(afterFirst.input).toBe(true);
		expect(afterFirst.focus).toBe("input");
		await pressKey(s, "Escape");
		const afterSecond = await s.driver.until<ChipRowView | null>(chipRowProbe(CHARACTERS), (v) => v?.input === false, "the second Escape to drop the entry box");
		if (afterSecond === null) throw new Error("the characters chip row is gone");
		expect(afterSecond.add).toBe(true);
		expect(afterSecond.focus).toBe("add");
		expect(afterSecond.chips.map((c) => c.label)).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(readVaultText(s.vaultDir, SCENE5)).toBe(rawBefore);
	}, 60_000);

	it(`${device}: picking Tobias Ferro (${pick === "keys" ? "↓ Enter" : "tap"}) adds exactly one outlined chip, Save under the chips, nothing written (K3)`, async () => {
		const s = session();
		const listed = await addChipViaSuggestion(s, CHARACTERS, "Tobias", "Tobias Ferro", pick);
		expect(listed.items.map((i) => i.name)).not.toContain("Mara Stoneway");
		// The box's own Enter runs a tick later (T2.2): wait past it before counting.
		await PAUSE(600);
		const row = await chipRow(s.driver, CHARACTERS);
		expect(row.chips.map((c) => c.label)).toEqual(["Mara Stoneway", "Jonas Kell", "Tobias Ferro"]);
		expect(row.chips.map((c) => c.pending)).toEqual([false, false, true]);
		// data-sf-link carries the link text; that it resolves to the canon note is Obsidian's job, checked apart.
		expect(row.chips[2]?.link).toBe("Tobias Ferro");
		expect(await s.driver.eval<string | null>(`app.metadataCache.getFirstLinkpathDest("Tobias Ferro", ${lit(SCENE5)})?.path ?? null`))
			.toBe("30 Canon/31 Characters/Tobias Ferro.md");
		expect(row.input).toBe(false);
		expect(await isMarkedUnsaved(s.driver, "characters")).toBe(true);
		await s.driver.untilVisible(`${SEL.inspectorRow("characters")} .sf-inspector-actions [data-sf-inspector-commit="characters"]`, "Save");
		expect(readVaultText(s.vaultDir, SCENE5)).toBe(rawBefore);
		if (device === "phone") {
			expect(await s.driver.eval<boolean>(`document.body.classList.contains("is-mobile")`)).toBe(true);
			const targets = await tapTargets(s.driver, CHARACTERS);
			s.log.line(`[live] K8 tap targets: ${JSON.stringify(targets)}`);
			expect(targets.length).toBe(4);
			expect(tapTargetProblems(targets)).toEqual([]);
			await shot(s, "K8a", "phone", SEL.workbench, SEL.inspectorRow("characters"));
		} else {
			await shot(s, "K3a", "desktop", SEL.workbench);
		}
	}, 60_000);

	it(`${device}: Save writes the link; one undo reverts the whole change`, async () => {
		const s = session();
		await saveField(s.driver, "characters");
		await untilFrontmatter(s.driver, SCENE5, (fm) => isDeepStrictEqual(fm?.["characters"], [MARA, JONAS, TOBIAS]), "characters to hold Tobias Ferro");
		expect(readVaultText(s.vaultDir, SCENE5)).toContain(TOBIAS);
		const saved = await chipRow(s.driver, CHARACTERS);
		expect(saved.chips.some((c) => c.pending)).toBe(false);
		expect(await isMarkedUnsaved(s.driver, "characters")).toBe(false);

		await s.driver.command("story-forge:undo-last-change");
		await untilFrontmatter(s.driver, SCENE5, (fm) => isDeepStrictEqual(fm, before), "one undo to restore Scene 5's frontmatter");
		expect(readVaultText(s.vaultDir, SCENE5)).not.toContain(TOBIAS);
		await s.driver.until<string[]>(snippet(`return Array.from(__find(${lit(CHARACTERS)})?.querySelectorAll(".sf-ed-chip-label") ?? []).map(__text);`),
			(v) => isDeepStrictEqual(v, ["Mara Stoneway", "Jonas Kell"]), "the Workbench chips to follow the undo");
		await s.driver.dismissNotices();
	}, 60_000);

	it(`${device}: a typed name without a note shows the hint; Enter adds one unresolved chip (K5)`, async () => {
		const s = session();
		await openEntryBox(s, CHARACTERS);
		await typeText(s, NO_NOTE);
		const listed = await untilSuggestions(s.driver, (v) => v.items.some((i) => i.hint !== null), "the no-match hint");
		expect(listed.items).toHaveLength(1);
		expect(listed.items[0]?.hint).toBe(`No matching characters — Enter adds “${NO_NOTE}” as a new link`);
		await pressKey(s, "Enter");
		await untilSuggestions(s.driver, (v) => !v.open, "the popover to close");
		await PAUSE(600);
		const row = await chipRow(s.driver, CHARACTERS);
		expect(row.chips.map((c) => c.label)).toEqual(["Mara Stoneway", "Jonas Kell", NO_NOTE]);
		const vell = row.chips[2];
		expect(vell).toMatchObject({ unresolved: true, link: null, title: "No note with this name yet" });
		expect(await isMarkedUnsaved(s.driver, "characters")).toBe(true);
		await shot(s, "K5a", device, SEL.workbench, device === "phone" ? SEL.inspectorRow("characters") : undefined);

		await s.driver.click(`${CHARACTERS} .sf-ed-chip-x[aria-label="Remove ${NO_NOTE}"]`);
		await s.driver.untilGone(SEL.inspectorCommit("characters"));
		expect(await chipNames(s.driver, CHARACTERS)).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(await isMarkedUnsaved(s.driver, "characters")).toBe(false);
		expect(await s.driver.eval<Record<string, unknown> | null>(frontmatterProbe(SCENE5))).toEqual(before);
	}, 60_000);
}

describe.skipIf(skip !== null)("spec 017 T5.4: relation editing in the test vault (desktop)", () => {
	let s: Session;

	beforeAll(async () => {
		s = await launch(cfg, {}, "relation editing e2e (desktop)");
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	workbenchJourney(() => s, "desktop");

	it("desktop: Anvil — × on the single owner writes at once and brings back + link", async () => {
		await s.driver.closeAll();
		await openCodex(s.driver, "object");
		await inspectCard(s.driver, LANTERN);
		const row = await chipRow(s.driver, OWNER);
		expect(row.chips.map((c) => c.label)).toEqual(["Silvan Nightweaver"]);
		// A single link offers no second one (max 1).
		expect(row.add).toBe(false);
		await s.driver.click(`${OWNER} .sf-ed-chip-x`);
		await untilFrontmatter(s.driver, LANTERN, (fm) => fm !== null && isEmpty(fm["owner"]), "owner to be written empty at once");
		expect((await chipRow(s.driver, OWNER)).add).toBe(true);
	}, 60_000);

	it("desktop: Anvil — owner via ↓ Enter writes [[Mara Stoneway]] at once, as a scalar, no Save (K7)", async () => {
		await addChipViaSuggestion(s, OWNER, "ma", "Mara Stoneway", "keys");
		const fm = await untilFrontmatter(s.driver, LANTERN, (v) => v?.["owner"] === MARA, "owner to be written at once");
		expect(typeof fm?.["owner"]).toBe("string");
		await PAUSE(600);
		const row = await chipRow(s.driver, OWNER);
		expect(row.chips.map((c) => c.label)).toEqual(["Mara Stoneway"]);
		expect(row.chips[0]?.pending).toBe(false);
		expect(row.add).toBe(false);
		expect(await s.driver.run<number>(`return __all(${lit(`${SEL.anvil} button`)}).filter((b) => __visible(b) && __text(b) === "Save").length;`)).toBe(0);
		await shot(s, "K7a", "desktop", SEL.anvil);
	}, 60_000);

	it("desktop: Anvil — undo is one step per write: the pick, then the ×", async () => {
		await s.driver.command("story-forge:undo-last-change");
		await untilFrontmatter(s.driver, LANTERN, (fm) => fm !== null && isEmpty(fm["owner"]), "the first undo to revert only the pick");
		await s.driver.command("story-forge:undo-last-change");
		await untilFrontmatter(s.driver, LANTERN, (fm) => fm?.["owner"] === SILVAN, "the second undo to restore Silvan Nightweaver");
	}, 60_000);
});

describe.skipIf(skip !== null)("spec 017 T5.4: relation editing in the test vault (phone emulation)", () => {
	let s: Session;

	beforeAll(async () => {
		s = await launch(cfg, {}, "relation editing e2e (phone)");
		await setDevice(s.driver, "phone");
		await s.driver.closeAll();
	}, 120_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	workbenchJourney(() => s, "phone");
});

describe.skipIf(skip === null)("spec 017 T5.4 live", () => {
	it.skip(skip ?? "", () => undefined);
});

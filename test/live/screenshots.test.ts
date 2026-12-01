/**
 * The opt-in screenshot run (spec 011 T9.3, live-testing.md §6): one `it` per mockup state, its
 * title carrying the state id and refs. Each state launches on its own temp vault, once per device
 * (desktop, phone), and is captured in that device's variants (light and dark; E1e and E3e at 400 px, dark).
 *
 *   npm run build && STORY_FORGE_LIVE_SCREENSHOTS=1 npm run test:live
 *
 * Images and `manifest.json` go to test/live/output/screenshots-<ts>/ (gitignored). Look at them:
 * "N passed" says nothing about the images.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { capture, setDevice, setTheme, type ShotRecord } from "./capture";
import { launch, type Session } from "./harness";
import { liveContext } from "./liveContext";
import { variantsFor, type Device, type Variant } from "./mockups";
import { runLog } from "./runLog";
import { SCENARIOS, UNREACHABLE, type ScreenScenario } from "./screenScenarios";
import { setUpWorld, worldSpec } from "./world";

const { cfg, skip } = liveContext();
const reason = skip ?? (cfg.screenshots ? null : "skipped: screenshots are opt-in (STORY_FORGE_LIVE_SCREENSHOTS=1)");

const records: ShotRecord[] = [];
let outDir = "";

function outputDir(): string {
	if (outDir === "") {
		outDir = path.join(cfg.outputDir, `screenshots-${runLog(cfg.outputDir).stamp}`);
		fs.mkdirSync(outDir, { recursive: true });
	}
	return outDir;
}

async function captureVariants(s: Session, id: string, sc: ScreenScenario, variants: readonly Variant[]): Promise<void> {
	const d = s.driver;
	for (const variant of variants) {
		await setTheme(d, variant.theme);
		await sc.enter(d);
		records.push(await capture(d, s.cdp, s.port, cfg.window, outputDir(), { stateId: id, variant, subject: sc.subject, fit: sc.fit ?? "content" }));
		if (sc.after) await sc.after(d);
		await (sc.leave ? sc.leave(d) : d.closeAll());
	}
}

/**
 * One session per device: Obsidian's mobile emulation reloads the window, which drops notices,
 * in-memory state and an undo-journal save still in its debounce (live run 2026-12-01). So the
 * device is set on a fresh launch, before the world and `prepare`, as a phone session would be.
 */
async function runDevice(id: string, sc: ScreenScenario, device: Device, variants: readonly Variant[]): Promise<void> {
	const s = await launch(cfg, worldSpec(sc.world, cfg.vaultSource), `screenshot ${id} (${device})`);
	try {
		await setDevice(s.driver, device);
		await setUpWorld(s.driver, sc.world);
		if (sc.prepare) await sc.prepare(s.driver);
		await captureVariants(s, id, sc, variants);
	} catch (err) {
		s.log.line(`[live] ${id} (${device}) failed: ${String(err)}\nwindow: ${await s.driver.windowProbe().catch(() => "(no probe)")}`);
		throw err;
	} finally {
		await s.close();
	}
}

async function runState(id: string, sc: ScreenScenario): Promise<void> {
	const all = variantsFor(id, sc.variants, UNREACHABLE);
	const failures: string[] = [];
	for (const device of ["desktop", "phone"] as const) {
		const variants = all.filter((v) => (v.device === "phone" ? "phone" : "desktop") === device);
		if (variants.length === 0) continue;
		// Each device runs even when the other failed, so one run shows both.
		await runDevice(id, sc, device, variants).catch((err: unknown) => { failures.push(`${device}: ${err instanceof Error ? err.message : String(err)}`); });
	}
	if (failures.length > 0) throw new Error(failures.join("\n\n"));
}

const wanted = (id: string): boolean => cfg.only.length === 0 || cfg.only.includes(id);

describe.skipIf(reason !== null)("screenshots of spec 011's mockup states", () => {
	afterAll(() => {
		if (outDir === "") return;
		fs.writeFileSync(path.join(outDir, "manifest.json"), `${JSON.stringify({ unreachable: UNREACHABLE, records }, null, 2)}\n`);
		runLog(cfg.outputDir).progress(`[live] ${records.length} captures in ${outDir}`);
	});

	for (const [id, sc] of Object.entries(SCENARIOS)) {
		it.runIf(wanted(id))(`${id} [${sc.refs.join(", ")}]`, async () => {
			await runState(id, sc);
			expect(records.some((r) => r.state === id)).toBe(true);
		}, 900_000);
	}
});

describe.skipIf(reason === null)("screenshots", () => {
	it.skip(reason ?? "", () => undefined);
});

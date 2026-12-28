/**
 * Verified screenshots (live-testing.md §6).
 *
 * - Capture the right window: the subject's document is marked (`data-capture=<token>`) and its
 *   CDP page target is found from /json/list (desktop settings have their own window on 1.15).
 * - Full content: finite animations settle, the real content bottom of the subject's scroller is
 *   measured (clipped at inner scrolling panes), the viewport grows in two passes up to the
 *   device-px cap, and beyond the cap the scroller is captured in tiles. Never truncated silently.
 * - Theme: switched, then the PNG's brightness is checked on a grid; retaken up to 3 times, else
 *   the capture fails and writes no image.
 */
import fs from "node:fs";
import path from "node:path";
import { CdpClient, listTargets } from "./cdp";
import type { WindowSize } from "./config";
import { PAUSE, type Driver } from "./driver";
import { screenshotName, type Device, type Theme, type Variant } from "./mockups";
import { lit, snippet } from "./page";
import { decodePng, meanBrightness, themeMismatch, themeSettled, type ThemeSample } from "./png";
import { fitHeight, metricsFor, tileOffsets, type DeviceMetrics } from "./viewport";

export interface ShotRecord {
	readonly state: string;
	readonly variant: Variant;
	readonly files: readonly string[];
	readonly viewportHeight: number;
	readonly capped: boolean;
	readonly shots: readonly { readonly brightness: number; readonly attempt: number }[];
}

export interface CaptureRequest {
	readonly stateId: string;
	readonly variant: Variant;
	/** CSS selector of what the state is about (a modal, the settings group, a notice). */
	readonly subject: string;
	/** `none`: capture the device viewport as it is (a deliberately transient state). */
	readonly fit?: "content" | "none";
	/**
	 * Scrolled into view after the device metrics are applied (they relayout the page and lose an
	 * earlier scroll), before the shot. `block` defaults to `start`; `center` keeps the subject clear
	 * of the phone's floating header.
	 */
	readonly reveal?: { readonly selector: string; readonly block?: "start" | "center" | "nearest" };
}

// --- theme and device ---------------------------------------------------------------------

/** Each live window's theme state (main, Settings, popouts); see `themeSettled`. */
export const THEME_PROBE = (cls: string): string => snippet(`
return __docs().map((doc) => {
	const m = doc.defaultView.getComputedStyle(doc.body).backgroundColor.match(/\\d+(\\.\\d+)?/g) ?? [];
	const [r, g, b] = m.map(Number);
	return { themed: doc.body.classList.contains(${lit(cls)}), lum: Math.round(0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)) };
});`);

const THEME_ATTEMPTS = 3;
const THEME_SETTLE_MS = 5_000;

/**
 * Switch every window to `theme` and wait until all of them show it (#141). A switch that did not
 * take, or did not reach the Settings window, is applied again by way of the other theme.
 */
export async function setTheme(d: Driver, theme: Theme): Promise<void> {
	const cls = theme === "dark" ? "theme-dark" : "theme-light";
	const name = theme === "dark" ? "obsidian" : "moonstone";
	const other = theme === "dark" ? "moonstone" : "obsidian";
	let lastErr: unknown = null;
	for (let attempt = 1; attempt <= THEME_ATTEMPTS; attempt++) {
		const flip = attempt === 1 ? "" : `app.changeTheme(${lit(other)}); `;
		await d.eval(`(() => { ${flip}app.changeTheme(${lit(name)}); return true; })()`);
		let last: ThemeSample[] | null = null;
		try {
			await d.until<ThemeSample[]>(THEME_PROBE(cls), (now) => {
				const settled = themeSettled(theme, now, last);
				last = now;
				return settled;
			}, `the ${theme} theme to settle in every window`, THEME_SETTLE_MS);
			if (attempt > 1) d.log.line(`[live] ${theme} theme settled on attempt ${attempt}`);
			return;
		} catch (err) {
			lastErr = err;
			d.log.line(`[live] ${theme} theme not settled in every window (attempt ${attempt}/${THEME_ATTEMPTS}): ${JSON.stringify(last)}`);
		}
	}
	const why = await d.eval<string>(`JSON.stringify({ theme: app.vault.getConfig?.("theme"), cssTheme: app.vault.getConfig?.("cssTheme"), isMobile: app.isMobile, body: document.body.className })`).catch(() => "(no probe)");
	throw new Error(`${String(lastErr instanceof Error ? lastErr.message : lastErr)}\ntheme probe: ${why}`);
}

export async function setDevice(d: Driver, device: Device): Promise<void> {
	const mobile = device === "phone";
	const now = await d.eval<boolean>("app.isMobile === true");
	if (now === mobile) return;
	const before = await pluginProbe(d);
	const win = await d.eval<string>("window.__liveWin");
	await d.eval(`(() => { app.emulateMobile(${lit(mobile)}); return true; })()`);
	// The emulation reloads the window: wait for the new one, not the old one still answering.
	await d.until<boolean>(`(() => window.__liveWin !== ${lit(win)} && app.isMobile === ${lit(mobile)} && app.workspace.layoutReady === true && !!app.plugins.plugins["story-forge"])()`, (v) => v, `mobile emulation ${mobile ? "on" : "off"} in a reloaded window`, 30_000);
	await PAUSE(500);
	d.log.line(`[live] mobile emulation ${mobile ? "on" : "off"}: plugin before ${before}, after ${await pluginProbe(d)}`);
}

/**
 * What a device switch keeps, for the log: the plugin instance and the window (stamps set on
 * them), the open windows, and the undo journal file's step counts (live run 2026-12-01: undo
 * found no history on the phone).
 */
async function pluginProbe(d: Driver): Promise<string> {
	return d.eval<string>(`(async () => {
const p = app.plugins.plugins["story-forge"];
window.__liveWin ??= Math.random().toString(36).slice(2, 8);
const stamp = p ? (p.__liveStamp ??= Math.random().toString(36).slice(2, 8)) : "absent";
const file = app.vault.configDir + "/plugins/story-forge/undo-journal.json";
let journal = "no file";
if (await app.vault.adapter.exists(file)) {
	try { const j = JSON.parse(await app.vault.adapter.read(file)); journal = "undo " + (j.undo?.length ?? "?") + ", redo " + (j.redo?.length ?? "?") + ", saved " + j.savedAt; }
	catch (e) { journal = "unreadable: " + String(e); }
}
return "instance " + stamp + ", window " + window.__liveWin + ", windows " + (app.workspace.floatingSplit?.children?.length ?? 0) + " floating, journal file: " + journal;
})()`).catch((e: unknown) => `(probe failed: ${String(e)})`);
}

// --- the capture window -------------------------------------------------------------------

/** Mark the subject's document; null when the subject is not visible anywhere. */
async function mark(d: Driver, subject: string, token: string): Promise<boolean> {
	return d.run<boolean>(`const el = __find(${lit(subject)}); if (!el) return false; el.ownerDocument.documentElement.dataset.capture = ${lit(token)}; return true;`);
}

async function unmark(d: Driver): Promise<void> {
	await d.run(`for (const doc of __docs()) delete doc.documentElement.dataset.capture; return true;`);
}

const IS_MARKED = (token: string): string => `document.documentElement.dataset.capture === ${lit(token)}`;

/** The CDP client of the window holding the mark: the main one, or a fresh one (closed by the caller). */
async function captureClient(main: CdpClient, port: number, token: string): Promise<{ client: CdpClient; own: boolean }> {
	if (await main.evaluate<boolean>(IS_MARKED(token))) return { client: main, own: false };
	for (const t of await listTargets(port)) {
		if (t.type !== "page" || t.webSocketDebuggerUrl === undefined) continue;
		const c = await CdpClient.connect(t.webSocketDebuggerUrl);
		if (await c.evaluate<boolean>(IS_MARKED(token)).catch(() => false)) return { client: c, own: true };
		c.close();
	}
	throw new Error("the window holding the capture subject has no CDP page target");
}

// --- measuring ----------------------------------------------------------------------------

/** How far the subject's content runs past its scroller's bottom (CSS px), and that scroller's scroll range. */
const MEASURE = (subject: string): string => snippet(`
const el = __find(${lit(subject)});
if (!el) return null;
const isClip = (n) => { const o = getComputedStyle(n).overflowY; return o !== "visible" && o !== "clip"; };
let scroller = el;
while (scroller && scroller !== document.body && !(isClip(scroller) && scroller.scrollHeight > scroller.clientHeight + 1)) scroller = scroller.parentElement;
if (!scroller || scroller === document.body) scroller = el;
const box = scroller.getBoundingClientRect();
let bottom = box.top;
for (const n of scroller.querySelectorAll("*")) {
	if (n.closest(".cm-gutters, .cm-sizer, .markdown-preview-sizer") && !n.matches(".cm-line, p, li")) continue;
	if (!__visible(n)) continue;
	const hasOwn = Array.from(n.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim() !== "")
		|| n.matches("input, button, select, textarea, img, svg, progress") || getComputedStyle(n).backgroundColor !== "rgba(0, 0, 0, 0)";
	if (!hasOwn) continue;
	const r = n.getBoundingClientRect();
	if (r.right < box.left || r.left > box.right) continue;
	let b = r.bottom;
	for (let p = n.parentElement; p && p !== scroller; p = p.parentElement) if (isClip(p)) b = Math.min(b, p.getBoundingClientRect().bottom);
	bottom = Math.max(bottom, b);
}
return { overflow: bottom + scroller.scrollTop - box.bottom, scrollRange: scroller.scrollHeight - scroller.clientHeight, view: scroller.clientHeight };`);

interface Measure { overflow: number; scrollRange: number; view: number }

async function settle(c: CdpClient): Promise<void> {
	await c.evaluate(`(async () => {
const end = Date.now() + 2000;
while (Date.now() < end) {
	const running = document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming?.().endTime ?? Infinity));
	if (running.length === 0) break;
	await new Promise((r) => setTimeout(r, 50));
}
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
return true;
})()`);
}

async function setMetrics(c: CdpClient, m: DeviceMetrics, height: number): Promise<void> {
	await c.send("Emulation.setDeviceMetricsOverride", { width: m.width, height, deviceScaleFactor: m.dpr, mobile: m.mobile });
	await settle(c);
}

async function fitViewport(c: CdpClient, m: DeviceMetrics, subject: string): Promise<{ height: number; capped: boolean; measure: Measure | null }> {
	let height = m.height;
	let capped = false;
	let measure: Measure | null = null;
	for (let pass = 0; pass < 2; pass++) {
		measure = await c.evaluate<Measure | null>(MEASURE(subject));
		if (measure === null || measure.overflow <= 1) break;
		const fit = fitHeight(height, measure.overflow, m.dpr);
		if (fit.height === height) break;
		({ height, capped } = fit);
		await setMetrics(c, m, height);
	}
	return { height, capped, measure };
}

// --- shooting -----------------------------------------------------------------------------

/**
 * Take the screenshot, retaken up to 3 times while its brightness does not fit `theme`. A refused
 * capture is kept as `rejected` (`*-REJECTED.png`), so the run shows what was on screen instead.
 */
async function shoot(c: CdpClient, theme: Theme, rejected: string): Promise<{ png: Buffer; brightness: number; attempt: number }> {
	let reason = "";
	let last: Buffer | null = null;
	for (let attempt = 1; attempt <= 3; attempt++) {
		await settle(c);
		const r = await c.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
		const png = Buffer.from(r.data, "base64");
		const brightness = meanBrightness(decodePng(png));
		const bad = themeMismatch(theme, brightness);
		if (bad === null) return { png, brightness, attempt };
		reason = bad;
		last = png;
		await PAUSE(500);
	}
	if (last !== null) fs.writeFileSync(rejected, last);
	const seen = await c.evaluate<string>(`JSON.stringify({ url: location.href, body: document.body.className, bg: getComputedStyle(document.body).backgroundColor, theme: window.app?.vault?.getConfig?.("theme") })`).catch((e: unknown) => `(probe failed: ${String(e)})`);
	throw new Error(`refused to write the capture after 3 attempts: ${reason} (last attempt kept as ${path.basename(rejected)})\ncaptured page: ${seen}`);
}

async function scrollTo(c: CdpClient, subject: string, top: number): Promise<void> {
	await c.evaluate(snippet(`
let n = __find(${lit(subject)});
while (n && n !== document.body && !(n.scrollHeight > n.clientHeight + 1)) n = n.parentElement;
if (n) n.scrollTop = ${lit(top)};
return true;`));
}

async function reveal(c: CdpClient, target: NonNullable<CaptureRequest["reveal"]>): Promise<void> {
	await c.evaluate(snippet(`
const el = __find(${lit(target.selector)});
if (el) el.scrollIntoView({ block: ${lit(target.block ?? "start")}, inline: "start" });
return true;`));
	await settle(c);
}

/** Capture one state in one variant; the theme and device must already be applied. */
export async function capture(d: Driver, main: CdpClient, port: number, win: WindowSize, outDir: string, req: CaptureRequest): Promise<ShotRecord> {
	const token = `${req.stateId}-${Date.now()}`;
	if (!(await mark(d, req.subject, token))) throw new Error(`${req.stateId}: capture subject ${req.subject} is not visible`);
	const { client, own } = await captureClient(main, port, token);
	const m = metricsFor(req.variant.device, win);
	try {
		await setMetrics(client, m, m.height);
		const fit = req.fit === "none" ? { height: m.height, capped: false, measure: null } : await fitViewport(client, m, req.subject);
		if (req.reveal !== undefined) await reveal(client, req.reveal);
		const offsets = fit.capped && fit.measure !== null ? tileOffsets(fit.measure.scrollRange + fit.measure.view, fit.measure.view) : [0];
		const files: string[] = [];
		const shots: { brightness: number; attempt: number }[] = [];
		for (const [i, top] of offsets.entries()) {
			if (offsets.length > 1) await scrollTo(client, req.subject, top);
			const file = path.join(outDir, screenshotName(req.stateId, req.variant, i + 1));
			const shot = await shoot(client, req.variant.theme, file.replace(/\.png$/, "-REJECTED.png"));
			fs.writeFileSync(file, shot.png);
			files.push(path.basename(file));
			shots.push({ brightness: Math.round(shot.brightness), attempt: shot.attempt });
		}
		d.log.line(`[live] captured ${files.join(", ")} at ${m.width}x${fit.height}${fit.capped ? " (capped, tiled)" : ""}`);
		return { state: req.stateId, variant: req.variant, files, viewportHeight: fit.height, capped: fit.capped, shots };
	} finally {
		await client.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
		if (own) client.close();
		await unmark(d);
	}
}

/**
 * Launch real Obsidian in isolation and close it again (live-testing.md §3, spec 011 T9.3).
 *
 * One launch = a temp vault (a copy of test/StoryForge plus the scenario's data mix), a temp
 * profile (`--user-data-dir`, its own obsidian.json and single-instance lock: the user's own
 * Obsidian keeps running and its profile is never touched), CDP on a free localhost port, the
 * plugin enabled out of restricted mode, the window sized and placed.
 *
 * Close: SIGTERM, SIGKILL after 10 s, then delete only the temp dirs created here (unless
 * STORY_FORGE_LIVE_KEEP=1 keeps the vault). `exited` notices that the user quit Obsidian.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { CdpClient, fetchJson, listTargets, type CdpTarget } from "./cdp";
import { PLUGIN_ID, type LiveConfig } from "./config";
import { Driver, PAUSE } from "./driver";
import { lit } from "./page";
import { guard } from "./emergency";
import { buildLaunchArgs, obsidianVersionFrom, versionMismatch } from "./launchArgs";
import { runLog, type RunLog } from "./runLog";
import { buildVault, writeProfile, type VaultSpec } from "./vault";
import { placeWindow } from "./window";

export interface Session {
	readonly cfg: LiveConfig;
	readonly vaultDir: string;
	readonly port: number;
	readonly cdp: CdpClient;
	readonly driver: Driver;
	readonly log: RunLog;
	readonly version: string | null;
	readonly exited: Promise<number | null>;
	close(): Promise<void>;
}

let launches = 0;

export function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.once("error", reject);
		srv.listen(0, "127.0.0.1", () => {
			const addr = srv.address();
			const port = typeof addr === "object" && addr !== null ? addr.port : 0;
			srv.close(() => { resolve(port); });
		});
	});
}

async function waitFor<T>(what: string, fn: () => Promise<T | null>, timeoutMs: number): Promise<T> {
	const end = Date.now() + timeoutMs;
	let lastErr: unknown = null;
	while (Date.now() < end) {
		try {
			const v = await fn();
			if (v !== null) return v;
		} catch (err) {
			lastErr = err;
		}
		await PAUSE(250);
	}
	throw new Error(`timed out waiting for ${what}${lastErr === null ? "" : `: ${String(lastErr)}`}`);
}

function startObsidian(cfg: LiveConfig, profileDir: string, port: number, log: RunLog): ChildProcess {
	const n = ++launches;
	const out = fs.openSync(path.join(log.dir, `obsidian-${log.stamp}-${process.pid}-${n}.log`), "a");
	const proc = spawn(cfg.obsidianBin, buildLaunchArgs({ profileDir, port }), { stdio: ["ignore", out, out], detached: false });
	fs.closeSync(out);
	return proc;
}

async function connectPage(port: number): Promise<CdpClient> {
	const target = await waitFor<CdpTarget>("the Obsidian page target", async () => {
		const page = (await listTargets(port)).find((t) => t.type === "page" && t.url.startsWith("app://") && t.webSocketDebuggerUrl !== undefined);
		return page ?? null;
	}, 30_000);
	return CdpClient.connect(target.webSocketDebuggerUrl ?? "");
}

const READY = `(() => typeof app !== "undefined" && app.workspace?.layoutReady === true)()`;
/** Fallback when the user agent has no `obsidian/x.y.z`: the version the main process reports. */
const APP_VERSION = `(() => { try { return require("electron").ipcRenderer.sendSync("version") ?? null; } catch { return null; } })()`;
const LOADED = `(() => app.plugins?.plugins?.[${lit(PLUGIN_ID)}]?._loaded === true)()`;

/**
 * Leave restricted mode for the temp vault: `localStorage["enable-plugin-<appId>"]` plus a reload;
 * fallback `app.plugins.setEnable(true)` + `enablePluginAndSave`. Logs which way worked.
 */
async function enablePlugin(cdp: CdpClient, log: RunLog): Promise<void> {
	if (await cdp.evaluate<boolean>(LOADED)) {
		log.line("[live] plugin loaded on first start");
		return;
	}
	await cdp.evaluate(`(() => { localStorage.setItem("enable-plugin-" + app.appId, "true"); location.reload(); return true; })()`).catch(() => undefined);
	await PAUSE(1000);
	await waitFor("the workspace after reload", async () => ((await cdp.evaluate<boolean>(READY)) ? true : null), 30_000);
	if (await waitFor("the plugin via localStorage", async () => ((await cdp.evaluate<boolean>(LOADED)) ? true : null), 8_000).catch(() => false)) {
		log.line("[live] plugin enabled via localStorage enable-plugin-<appId> + reload");
		return;
	}
	await cdp.evaluate(`(async () => { await app.plugins.setEnable(true); await app.plugins.enablePluginAndSave(${lit(PLUGIN_ID)}); return true; })()`);
	await waitFor("the plugin via setEnable", async () => ((await cdp.evaluate<boolean>(LOADED)) ? true : null), 15_000);
	log.line("[live] plugin enabled via app.plugins.setEnable + enablePluginAndSave");
}

async function stop(proc: ChildProcess, exited: Promise<number | null>): Promise<void> {
	if (proc.exitCode !== null) return;
	proc.kill("SIGTERM");
	const done = await Promise.race([exited.then(() => true), PAUSE(10_000).then(() => false)]);
	if (!done) {
		proc.kill("SIGKILL");
		await exited;
	}
}

/** Launch Obsidian on a fresh temp vault built from `spec`. */
export async function launch(cfg: LiveConfig, spec: VaultSpec, label: string, source = cfg.vaultSource): Promise<Session> {
	const log = runLog(cfg.outputDir);
	const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), "sf-live-vault-"));
	const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "sf-live-profile-"));
	const enabled = buildVault({ source, dest: vaultDir, buildDir: cfg.buildDir, spec: { ...spec, extraPlugins: spec.extraPlugins ?? cfg.extraPlugins } });
	writeProfile(profileDir, vaultDir, Date.now());
	const port = await freePort();
	log.progress(`[live] ${label}: launching Obsidian (plugins: ${enabled.join(", ")})`);
	const proc = startObsidian(cfg, profileDir, port, log);
	const exited = new Promise<number | null>((resolve) => { proc.once("exit", (code) => { resolve(code); }); });
	const forget = guard(proc, [profileDir, vaultDir], cfg.keepVault ? [vaultDir] : []);
	const close = async (): Promise<void> => {
		await stop(proc, exited);
		forget();
		// The profile always goes; the vault stays only on request.
		fs.rmSync(profileDir, { recursive: true, force: true });
		if (cfg.keepVault) log.progress(`[live] kept the temp vault: ${vaultDir}`);
		else fs.rmSync(vaultDir, { recursive: true, force: true });
	};
	try {
		const ua = await waitFor("CDP /json/version", () => fetchJson<{ "User-Agent"?: string }>(port, "/json/version"), 30_000);
		const cdp = await connectPage(port);
		await waitFor("the Obsidian workspace", async () => ((await cdp.evaluate<boolean>(READY)) ? true : null), 60_000);
		const version = obsidianVersionFrom(ua["User-Agent"] ?? "") ?? await cdp.evaluate<string | null>(APP_VERSION);
		const mismatch = versionMismatch(version, cfg.expectVersion);
		if (mismatch !== null) throw new Error(mismatch);
		await enablePlugin(cdp, log);
		const driver = new Driver(cdp, log);
		await placeWindow(driver, cfg.window);
		await driver.closeAll();
		log.line(`[live] ${label}: Obsidian ${version ?? "(unknown version)"} ready, vault ${vaultDir}`);
		return { cfg, vaultDir, port, cdp, driver, log, version, exited, close: async () => { cdp.close(); await close(); } };
	} catch (err) {
		log.line(`[live] ${label}: launch failed: ${String(err)}`);
		await close();
		throw err;
	}
}

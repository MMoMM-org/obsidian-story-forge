/**
 * Pure launch pieces: where Obsidian is, its command line, and the temp profile's obsidian.json.
 *
 * Isolation (live-testing.md §3): a temp `--user-data-dir` has its own single-instance lock, so
 * the user's normal Obsidian keeps running and its profile is never read or written. The profile's
 * `obsidian.json` lists only the temp vault, marked open, with updates disabled.
 */
import { createHash } from "node:crypto";

export type BinaryLookup =
	| { readonly found: true; readonly path: string }
	| { readonly found: false; readonly path: string; readonly message: string };

/** Whether Obsidian is at `binPath`; the message is what a skipped run prints. */
export function locateObsidian(binPath: string, exists: (p: string) => boolean): BinaryLookup {
	if (exists(binPath)) return { found: true, path: binPath };
	return {
		found: false,
		path: binPath,
		message: `skipped: Obsidian not found at ${binPath} (set OBSIDIAN_BIN to the Obsidian executable)`,
	};
}

export interface LaunchArgsOptions {
	readonly profileDir: string;
	readonly port: number;
	readonly extra?: readonly string[];
}

/** The command line for one isolated Obsidian. CDP listens on localhost only. */
export function buildLaunchArgs(opts: LaunchArgsOptions): string[] {
	if (!Number.isInteger(opts.port) || opts.port < 1024 || opts.port > 65535) {
		throw new Error(`CDP port must be an integer in 1024–65535, got ${opts.port}`);
	}
	if (opts.profileDir.trim() === "") throw new Error("profileDir is empty");
	return [
		`--user-data-dir=${opts.profileDir}`,
		`--remote-debugging-port=${opts.port}`,
		"--remote-debugging-address=127.0.0.1",
		...(opts.extra ?? []),
	];
}

/** A stable 16-hex vault id for `vaultPath`, as Obsidian's ids look. */
export function vaultIdFor(vaultPath: string): string {
	return createHash("sha256").update(vaultPath).digest("hex").slice(0, 16);
}

export interface ProfileJson {
	readonly vaults: Record<string, { readonly path: string; readonly ts: number; readonly open: true }>;
	readonly updateDisabled: true;
}

/** The temp profile's obsidian.json: this one vault, open; no update checks. */
export function profileConfig(vaultPath: string, now: number): ProfileJson {
	return {
		vaults: { [vaultIdFor(vaultPath)]: { path: vaultPath, ts: now, open: true } },
		updateDisabled: true,
	};
}

/** `1.15.0` from Obsidian's `/json/version` "Browser"/user agent, or null. */
export function obsidianVersionFrom(userAgent: string): string | null {
	const m = /obsidian\/(\d+\.\d+\.\d+)/i.exec(userAgent);
	return m?.[1] ?? null;
}

/** Null when acceptable; otherwise why the launch must fail. */
export function versionMismatch(actual: string | null, expected: string | null): string | null {
	if (expected === null) return null;
	if (actual === null) return `OBSIDIAN_EXPECT_VERSION=${expected}, but the running version could not be read`;
	return actual === expected ? null : `OBSIDIAN_EXPECT_VERSION=${expected}, but Obsidian ${actual} is running`;
}

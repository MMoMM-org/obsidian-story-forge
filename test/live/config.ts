/**
 * Live-test configuration, read from the environment (spec 011 T9.3).
 *
 * Every knob is an env var so no personal path is committed:
 * - `OBSIDIAN_BIN`: the Obsidian executable. Default: the macOS install location.
 * - `OBSIDIAN_EXPECT_VERSION`: fail the launch when Obsidian reports another version.
 * - `STORY_FORGE_LIVE_SCREENSHOTS=1`: run the screenshot matrix (opt-in, slow).
 * - `STORY_FORGE_LIVE_ONLY=E3a,E5c`: limit the screenshot run to these mockup states.
 * - `STORY_FORGE_LIVE_WINDOW=WIDTHxHEIGHT`: the desktop window size. Default 1920x1200.
 * - `STORY_FORGE_LIVE_PLUGINS=dataview,metadata-menu`: third-party plugins of the test vault to
 *   enable as well (copied only when their `main.js` is present). Default: none.
 * - `STORY_FORGE_LIVE_KEEP=1`: keep the temp vault after the run and log its path.
 * - `STORY_FORGE_LIVE_BUILD=<dir>`: where the built plugin is. Default `build/` (`npm run build`).
 *
 * Pure: `readLiveConfig` takes the env and the repo root, so it is unit-tested.
 */
import path from "node:path";

export const DEFAULT_OBSIDIAN_BIN = "/Applications/Obsidian.app/Contents/MacOS/Obsidian";
export const DEFAULT_WINDOW = { width: 1920, height: 1200 } as const;
export const PLUGIN_ID = "story-forge";

export interface WindowSize {
	readonly width: number;
	readonly height: number;
}

export interface LiveConfig {
	readonly repoRoot: string;
	readonly obsidianBin: string;
	readonly expectVersion: string | null;
	readonly screenshots: boolean;
	readonly only: readonly string[];
	readonly window: WindowSize;
	readonly extraPlugins: readonly string[];
	readonly keepVault: boolean;
	readonly buildDir: string;
	/** The vault every temp vault is copied from. Never written. */
	readonly vaultSource: string;
	/** Logs, screenshots and the manifest. Gitignored. */
	readonly outputDir: string;
	readonly mockupsPath: string;
}

export type Env = Readonly<Record<string, string | undefined>>;

/** `1920x1200` → size; anything else throws, naming the variable. */
export function parseWindowSize(raw: string): WindowSize {
	const m = /^(\d{3,5})x(\d{3,5})$/.exec(raw.trim());
	if (m === null) throw new Error(`STORY_FORGE_LIVE_WINDOW must look like 1920x1200, got "${raw}"`);
	return { width: Number(m[1]), height: Number(m[2]) };
}

/** A comma list, trimmed, empties dropped. */
export function parseList(raw: string | undefined): string[] {
	return (raw ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "");
}

function flag(raw: string | undefined): boolean {
	return raw === "1" || raw === "true";
}

function nonEmpty(raw: string | undefined): string | null {
	const v = raw?.trim() ?? "";
	return v === "" ? null : v;
}

export function readLiveConfig(env: Env, repoRoot: string): LiveConfig {
	const windowRaw = nonEmpty(env["STORY_FORGE_LIVE_WINDOW"]);
	return {
		repoRoot,
		obsidianBin: nonEmpty(env["OBSIDIAN_BIN"]) ?? DEFAULT_OBSIDIAN_BIN,
		expectVersion: nonEmpty(env["OBSIDIAN_EXPECT_VERSION"]),
		screenshots: flag(env["STORY_FORGE_LIVE_SCREENSHOTS"]),
		only: parseList(env["STORY_FORGE_LIVE_ONLY"]),
		window: windowRaw === null ? DEFAULT_WINDOW : parseWindowSize(windowRaw),
		extraPlugins: parseList(env["STORY_FORGE_LIVE_PLUGINS"]),
		keepVault: flag(env["STORY_FORGE_LIVE_KEEP"]),
		buildDir: path.resolve(repoRoot, nonEmpty(env["STORY_FORGE_LIVE_BUILD"]) ?? "build"),
		vaultSource: path.join(repoRoot, "test", "StoryForge"),
		outputDir: path.join(repoRoot, "test", "live", "output"),
		mockupsPath: path.join(repoRoot, "docs", "XDD", "specs", "011-configurable-entity-tags", "mockups.html"),
	};
}

/** The repo root, from this file's location (test/live/config.ts). */
export function repoRootFrom(dirname: string): string {
	return path.resolve(dirname, "..", "..");
}

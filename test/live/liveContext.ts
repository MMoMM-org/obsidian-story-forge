/**
 * Whether live tests can run here. Without an Obsidian binary (a container, CI) every live test
 * is skipped with one clear line and the run exits 0.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readLiveConfig, repoRootFrom, type LiveConfig } from "./config";
import { locateObsidian } from "./launchArgs";

export interface LiveContext {
	readonly cfg: LiveConfig;
	/** Null when live tests run; otherwise the skip message. */
	readonly skip: string | null;
}

export function liveContext(): LiveContext {
	const cfg = readLiveConfig(process.env, repoRootFrom(path.dirname(fileURLToPath(import.meta.url))));
	const found = locateObsidian(cfg.obsidianBin, (p) => fs.existsSync(p));
	const skip = found.found ? null : found.message;
	return { cfg, skip };
}

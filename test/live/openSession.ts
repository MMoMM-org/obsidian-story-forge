/**
 * `npm run live:open` (live-testing.md §4): the same isolated Obsidian the tests launch — temp
 * profile, trusted temp vault, the plugin from `build/`, version check, window placed — left open
 * for inspection by hand until Ctrl-C or until Obsidian is quit. It does not build.
 *
 * Use it when a screenshot looks wrong, BEFORE fixing anything.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LiveConfig } from "./config";
import { launch } from "./harness";
import { locateObsidian } from "./launchArgs";
import type { OpenArgs } from "./openArgs";
import { setUpWorld, worldSpec, type World } from "./world";

/** The fixtures vault: the screenshot data (villain, crowd, own collections) with story files and the repo collection set up. */
const FIXTURES: World = { storyFiles: true, catalog: true, crowd: 3 };

function emptySource(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sf-live-empty-"));
	fs.mkdirSync(path.join(dir, ".obsidian"));
	return dir;
}

export async function openSession(cfg: LiveConfig, args: OpenArgs): Promise<void> {
	const found = locateObsidian(cfg.obsidianBin, (p) => fs.existsSync(p));
	if (!found.found) throw new Error(found.message.replace(/^skipped: /, ""));
	const keepCfg: LiveConfig = { ...cfg, keepVault: args.keep };
	const source = args.vault === "empty" ? emptySource() : cfg.vaultSource;
	const spec = args.vault === "fixtures" ? worldSpec(FIXTURES, cfg.vaultSource) : {};
	const s = await launch(keepCfg, spec, `live:open (${args.vault})`, source);
	try {
		if (args.vault === "fixtures") await setUpWorld(s.driver, FIXTURES);
		s.log.progress(`[live] Obsidian is open on ${s.vaultDir}. Quit Obsidian or press Ctrl-C to clean up.`);
		await Promise.race([
			s.exited,
			new Promise<void>((resolve) => { process.once("SIGINT", () => { resolve(); }); }),
		]);
	} finally {
		await s.close();
		if (source !== cfg.vaultSource) fs.rmSync(source, { recursive: true, force: true });
	}
}

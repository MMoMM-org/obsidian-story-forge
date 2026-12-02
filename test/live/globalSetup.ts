/**
 * Live run preamble, printed by the main vitest process (collection-time logs of skipped files
 * are not shown): where the logs go, or why everything is skipped.
 */
import { liveContext } from "./liveContext";

export default function setup(): void {
	const { cfg, skip } = liveContext();
	if (skip !== null) {
		process.stdout.write(`\n[live] ${skip}\n[live] Nothing ran; this is expected without Obsidian. See docs/XDD/specs/011-configurable-entity-tags/acceptance-checklist.md for the macOS commands.\n\n`);
		return;
	}
	process.stdout.write(`\n[live] Obsidian: ${cfg.obsidianBin}\n[live] logs and screenshots: ${cfg.outputDir}\n[live] screenshots ${cfg.screenshots ? "on" : "off (STORY_FORGE_LIVE_SCREENSHOTS=1)"}\n\n`);
}

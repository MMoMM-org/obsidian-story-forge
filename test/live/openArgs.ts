/**
 * `npm run live:open` arguments (live-testing.md §4):
 * - (none): the screenshot vault (a copy of test/StoryForge with the live fixtures added);
 * - `--empty`: an empty vault, for the plugin's first run;
 * - `--plain`: a plain copy of test/StoryForge without the fixtures;
 * - `--keep`: keep the temp vault afterwards and print its path.
 */
export interface OpenArgs {
	readonly vault: "fixtures" | "empty" | "plain";
	readonly keep: boolean;
}

export const OPEN_USAGE = "usage: npm run live:open -- [--empty | --plain] [--keep]";

export function parseOpenArgs(argv: readonly string[]): OpenArgs {
	let vault: OpenArgs["vault"] = "fixtures";
	let keep = false;
	for (const arg of argv) {
		if (arg === "--keep") keep = true;
		else if (arg === "--empty" || arg === "--plain") {
			const next = arg === "--empty" ? "empty" : "plain";
			if (vault !== "fixtures" && vault !== next) throw new Error(`--empty and --plain exclude each other\n${OPEN_USAGE}`);
			vault = next;
		} else throw new Error(`unknown argument ${arg}\n${OPEN_USAGE}`);
	}
	return { vault, keep };
}

/**
 * `npm run live:open -- [--empty | --plain] [--keep]`: open the live-test Obsidian by hand.
 * See test/live/openSession.ts and live-testing.md §4. Run `npm run build` first.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readLiveConfig } from "../test/live/config";
import { openSession } from "../test/live/openSession";
import { parseOpenArgs } from "../test/live/openArgs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

Promise.resolve().then(() => openSession(readLiveConfig(process.env, root), parseOpenArgs(process.argv.slice(2)))).then(
	() => { process.exit(0); },
	(err: unknown) => {
		console.error(err instanceof Error ? err.message : String(err));
		process.exit(1);
	},
);

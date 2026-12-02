/**
 * Run logs (live-testing.md §3): the terminal shows progress only; `test/live/output/live-<ts>.log`
 * holds every `[live] …` line and failure probe; `results-<ts>.log` (resultLog.ts) holds each test's
 * outcome with its message, diff and stack. Each Obsidian launch writes its own
 * stdout/stderr to `obsidian-<ts>-<pid>-<n>.log` (see harness.ts).
 */
import fs from "node:fs";
import path from "node:path";

export interface RunLog {
	readonly path: string;
	readonly dir: string;
	readonly stamp: string;
	/** A detail line: the log file only. */
	line(msg: string): void;
	/** A progress line: the log file and the terminal. */
	progress(msg: string): void;
}

/** `2026-11-23T09-24-57` — sortable, safe in file names. */
export function stampOf(d: Date): string {
	return d.toISOString().slice(0, 19).replace(/:/g, "-");
}

let shared: RunLog | null = null;

/** One log per test process, created on first use. */
export function runLog(dir: string): RunLog {
	if (shared !== null) return shared;
	fs.mkdirSync(dir, { recursive: true });
	const stamp = stampOf(new Date());
	const file = path.join(dir, `live-${stamp}.log`);
	const write = (msg: string): void => { fs.appendFileSync(file, `${new Date().toISOString()} ${msg}\n`); };
	shared = {
		path: file,
		dir,
		stamp,
		line: write,
		progress: (msg) => {
			write(msg);
			console.info(msg);
		},
	};
	return shared;
}

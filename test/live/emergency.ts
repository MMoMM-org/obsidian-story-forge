/**
 * Emergency cleanup (live-testing.md §3): if the test process is interrupted, kill every Obsidian
 * the harness started and delete only the temp dirs it created.
 */
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";

interface Owned {
	readonly proc: ChildProcess;
	readonly dirs: readonly string[];
	readonly keep: readonly string[];
}

const owned = new Set<Owned>();
let installed = false;

function cleanupAll(): void {
	for (const o of owned) {
		try { o.proc.kill("SIGKILL"); } catch { /* already gone */ }
		for (const d of o.dirs) {
			if (o.keep.includes(d)) process.stderr.write(`[live] kept the temp vault: ${d}\n`);
			else fs.rmSync(d, { recursive: true, force: true });
		}
	}
	owned.clear();
}

function install(): void {
	if (installed) return;
	installed = true;
	process.on("exit", cleanupAll);
	for (const sig of ["SIGINT", "SIGTERM"] as const) {
		process.on(sig, () => {
			cleanupAll();
			process.exit(130);
		});
	}
}

/** Register a launch; returns the function that forgets it after a normal close. */
export function guard(proc: ChildProcess, dirs: readonly string[], keep: readonly string[] = []): () => void {
	install();
	const entry: Owned = { proc, dirs, keep };
	owned.add(entry);
	return () => { owned.delete(entry); };
}

/**
 * Live result log: every live run writes `test/live/output/results-<ts>.log` with each test's
 * outcome and, for a failure, its message, diff and stack. The terminal output is not needed to
 * read a run afterwards (live-testing.md §3). Runs in the main vitest process as a reporter.
 */
import fs from "node:fs";
import path from "node:path";
import type { Reporter, TestModule } from "vitest/node";
import { stampOf } from "./runLog";

interface LoggedError {
	readonly message?: string;
	readonly diff?: string;
	readonly stack?: string;
}

const MARK: Record<string, string> = { passed: "✓", failed: "×", skipped: "↓", pending: "…" };

function errorLines(e: LoggedError): string[] {
	const out = [`    → ${e.message ?? "(no message)"}`];
	if (e.diff) out.push(...e.diff.split("\n").map((l) => `      ${l}`));
	if (e.stack) out.push(...e.stack.split("\n").map((l) => `      ${l}`));
	return out;
}

export default class ResultLogReporter implements Reporter {
	private readonly dir: string;
	private readonly started = new Date();

	constructor(dir: string) {
		this.dir = dir;
	}

	onTestRunEnd(modules: ReadonlyArray<TestModule>, unhandled: ReadonlyArray<LoggedError>, reason: string): void {
		const lines = [`live run ${this.started.toISOString()} → ${new Date().toISOString()}: ${reason}`, ""];
		let failed = 0;
		for (const m of modules) {
			lines.push(m.moduleId);
			for (const t of m.children.allTests()) {
				const r = t.result();
				if (r.state === "failed") failed++;
				lines.push(`  ${MARK[r.state] ?? r.state} ${t.fullName}`);
				for (const e of r.errors ?? []) lines.push(...errorLines(e));
			}
			for (const e of m.errors()) lines.push(...errorLines(e));
			lines.push("");
		}
		for (const e of unhandled) lines.push("unhandled error", ...errorLines(e), "");
		lines.push(`${failed} failed, ${unhandled.length} unhandled`);
		fs.mkdirSync(this.dir, { recursive: true });
		const file = path.join(this.dir, `results-${stampOf(this.started)}.log`);
		fs.writeFileSync(file, `${lines.join("\n")}\n`);
		process.stdout.write(`\n[live] results: ${file}\n`);
	}
}

#!/usr/bin/env node
/**
 * parity-digests.mjs — re-derive the CON-6 parity digests (PRE_SPEC) of
 * test/integration/viewLayouts.integration.test.ts from a pre-spec commit (spec 021 T6.1).
 *
 * Usage: node scripts/parity-digests.mjs [<ref>] [--keep]     (default ref: cf39b5c)
 *
 * 1. `git archive <ref>` into a fresh temp dir; node_modules symlinked, dist/*.json copied (gitignored).
 * 2. The CURRENT test file is copied in, with its parity assertion replaced by a line that appends
 *    `{ name: { head, body } }` digests to a file. Everything else is the same: the PARITY fixture,
 *    the AnvilView set-up and `withoutAdditions` (on a pre-spec DOM there is nothing to strip, so
 *    only the id and swimlane-select normalisation acts: the same normalisation as on HEAD).
 * 3. vitest runs the 11 "draws the pre-spec DOM" cases there against the pre-spec src/.
 * 4. The PRE_SPEC object is printed, ready to paste over the one in the test.
 *
 * Not part of `npm test`. Writes nothing in this checkout.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const keep = args.includes("--keep");
const ref = args.find((a) => !a.startsWith("--")) ?? "cf39b5c";
const repo = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const TEST = "test/integration/viewLayouts.integration.test.ts";
const ASSERTION =
	"expect({ head: sha256(head), body: sha256(body) }, `${c.name}\\nhead: ${head}\\nbody: ${body}`).toEqual(PRE_SPEC[c.name]);";

const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "sf-parity-"));
try {
	const tar = execFileSync("git", ["archive", "--format=tar", ref], { cwd: repo, maxBuffer: 1 << 30 });
	execFileSync("tar", ["-x", "-C", dir], { input: tar });
	symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
	const dist = join(repo, "dist");
	if (existsSync(dist)) {
		mkdirSync(join(dir, "dist"), { recursive: true });
		for (const f of readdirSync(dist).filter((n) => n.endsWith(".json"))) copyFileSync(join(dist, f), join(dir, "dist", f));
	}

	const source = readFileSync(join(repo, TEST), "utf8");
	if (!source.includes(ASSERTION)) throw new Error(`the parity assertion in ${TEST} changed; update ASSERTION here`);
	const out = join(dir, "digests.jsonl");
	const dump = "(await import(\"node:fs\")).appendFileSync(process.env.SF_PARITY_OUT, " +
		"JSON.stringify({ [c.name]: { head: sha256(head), body: sha256(body) } }) + \"\\n\");";
	writeFileSync(join(dir, TEST), source.replace(ASSERTION, dump));

	execFileSync("npx", ["vitest", "run", TEST, "-t", "draws the pre-spec DOM"], {
		// stdout carries only PRE_SPEC; vitest's report goes to stderr.
		cwd: dir, stdio: ["ignore", process.stderr, "inherit"], env: { ...process.env, SF_PARITY_OUT: out },
	});

	const rows = readFileSync(out, "utf8").trim().split("\n").map((l) => JSON.parse(l));
	const entries = rows.flatMap((r) => Object.entries(r));
	if (entries.length !== 11) throw new Error(`expected 11 parity cases, got ${entries.length}`);
	const body = entries.map(([name, d]) => `\t"${name}": {\n\t\thead: "${d.head}",\n\t\tbody: "${d.body}",\n\t},`).join("\n");
	process.stdout.write(`// from ${ref}\nconst PRE_SPEC: Record<string, { head: string; body: string }> = {\n${body}\n};\n`);
} finally {
	if (keep) process.stderr.write(`kept ${dir}\n`);
	else rmSync(dir, { recursive: true, force: true });
}

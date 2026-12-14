/**
 * schema-check script behaviour, run in temp vaults so the real
 * tree is never touched.
 *
 *  - the check gate takes its type list from schema/*.json, so a new type is gated
 */

import { execFileSync, spawnSync } from "node:child_process";
import {
	appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";

const ROOT = path.resolve(__dirname, "../..");
const NEW_TYPE = {
	entity: "zine",
	icon: "book",
	folder: "40 Zines",
	tag: "canon/zine",
	note: "A test-only type.",
	idPrefix: "z",
	fields: [
		{ name: "type", type: "fixed", value: "zine", description: "Fixed classifier." },
		{ name: "name", type: "text", description: "Text." },
	],
};

let work = "";
beforeEach(() => { work = mkdtempSync(path.join(tmpdir(), "schema-scripts-")); });
afterEach(() => { rmSync(work, { recursive: true, force: true }); });

/** The kinds module gen writes and check reads: per test, so a temp schema never meets the real one. */
const kindsFile = (): string => path.join(work, "generatedKinds.ts");

function gen(vault: string, schemaDir: string = path.join(ROOT, "schema")): void {
	execFileSync(
		"node",
		["scripts/schema-gen.mjs", "--vault", vault, "--schema", schemaDir, "--no-ui-hints", "--kinds", kindsFile()],
		{ cwd: ROOT, stdio: "pipe" },
	);
}

/**
 * `dist` defaults to a directory with no index, so a temp schema is not judged against the repo's dist/.
 * `catalog` defaults to the repo's catalog/ (the script's own default).
 * `--kinds` reads the module `gen` wrote for this test's schema.
 */
function check(
	vault: string,
	schemaDir: string,
	dist: string = path.join(work, "no-dist"),
	catalog?: string,
): { status: number | null; out: string } {
	const r = spawnSync(
		"node",
		[
			"scripts/schema-check.mjs", "--vault", vault, "--schema", schemaDir, "--dist", dist, "--kinds", kindsFile(),
			...(catalog ? ["--catalog", catalog] : []),
		],
		{ cwd: ROOT, encoding: "utf8" },
	);
	return { status: r.status, out: r.stdout };
}

/** schema/ copied into a temp dir, plus one type the repo has never heard of. */
function schemaWithNewType(): string {
	const dir = path.join(work, "schema");
	cpSync(path.join(ROOT, "schema"), dir, { recursive: true });
	writeFileSync(path.join(dir, "zine.json"), JSON.stringify(NEW_TYPE));
	return dir;
}

describe("schema-check type list", () => {
	it("gates a type that exists only as a schema file", () => {
		const schemaDir = schemaWithNewType();
		const vault = path.join(work, "vault");
		gen(vault, schemaDir);

		const ok = check(vault, schemaDir);
		expect(ok.out).toContain("✓ zine: 2 properties documented");
		expect(ok.status).toBe(0);

		rmSync(path.join(vault, "00 Meta/Schema/zine.md"));
		const broken = check(vault, schemaDir);
		expect(broken.out).toContain("✗ zine: missing reference note");
		expect(broken.status).toBe(1);
	});
});

describe("schema-check shipped artifacts", () => {
	const SCENE_FILES = [
		"00 Meta/FileClasses/fc-scene.md",
		"00 Meta/Templates/scene.md",
		"00 Meta/Schema/scene.md",
	];

	function genVault(schemaDir: string = path.join(ROOT, "schema")): string {
		const vault = path.join(work, "vault");
		gen(vault, schemaDir);
		return vault;
	}

	it("passes on a freshly generated vault", () => {
		const vault = genVault();
		const r = check(vault, path.join(ROOT, "schema"));
		expect(r.out).toMatch(/✓ artifacts: \d+ dev-vault file\(s\) equal the shipped set/);
		expect(r.status).toBe(0);
	});

	it.each(SCENE_FILES)("fails naming %s when one byte differs", (rel) => {
		const vault = genVault();
		appendFileSync(path.join(vault, rel), " ");
		const r = check(vault, path.join(ROOT, "schema"));
		expect(r.out).toContain(`✗ artifacts: ${rel}`);
		expect(r.status).toBe(1);
	});

	it("fails when a shipped artifact is missing from the dev vault", () => {
		const vault = genVault();
		rmSync(path.join(vault, "00 Meta/FileClasses/fc-scene.md"));
		const r = check(vault, path.join(ROOT, "schema"));
		expect(r.out).toContain("✗ artifacts: missing 00 Meta/FileClasses/fc-scene.md");
		expect(r.status).toBe(1);
	});

	it("verifies the shipped section views in 00 Meta/Sections (spec 016, ADR-2)", () => {
		const vault = genVault();
		const rel = "00 Meta/Sections/appears-in.md";
		expect(readFileSync(path.join(vault, rel), "utf8")).toContain("FROM #manuscript/scene");
		appendFileSync(path.join(vault, rel), " ");
		const changed = check(vault, path.join(ROOT, "schema"));
		expect(changed.out).toContain(`✗ artifacts: ${rel}`);
		expect(changed.status).toBe(1);
		rmSync(path.join(vault, rel));
		const missing = check(vault, path.join(ROOT, "schema"));
		expect(missing.out).toContain(`✗ artifacts: missing ${rel}`);
		expect(missing.status).toBe(1);
	});

	it("ignores files in those folders that are not shipped", () => {
		const vault = genVault();
		writeFileSync(path.join(vault, "00 Meta/Templates/my-own.md"), "mine");
		expect(check(vault, path.join(ROOT, "schema")).status).toBe(0);
	});

	describe("artifact index", () => {
		function buildDist(): string {
			const dist = path.join(work, "dist");
			execFileSync("node", ["scripts/build-artifacts.mjs", "--out", dist], { cwd: ROOT, stdio: "pipe" });
			return dist;
		}

		it("passes when the index equals a fresh build", () => {
			const vault = genVault();
			const r = check(vault, path.join(ROOT, "schema"), buildDist());
			expect(r.out).toContain("✓ artifact index");
			expect(r.status).toBe(0);
		});

		it("fails with the artifacts:build hint when an entry source is stale", () => {
			const vault = genVault();
			const dist = buildDist();
			const file = path.join(dist, "artifact-index.json");
			const idx = JSON.parse(readFileSync(file, "utf8"));
			idx.entries[0].source += "x";
			writeFileSync(file, JSON.stringify(idx, null, 2) + "\n");
			const r = check(vault, path.join(ROOT, "schema"), dist);
			expect(r.out).toContain("stale");
			expect(r.out).toContain("npm run artifacts:build");
			expect(r.status).toBe(1);
		});
	});

	describe("banned text in shipped sources", () => {
		it.each([
			"00 Meta/", "30 Canon", "10 Manuscript", "20 Planning",
			"95 Assets", "%title%", "%name%", "\"Forge\"",
		])("fails naming %s", (banned) => {
			const schemaDir = path.join(work, "schema");
			cpSync(path.join(ROOT, "schema"), schemaDir, { recursive: true });
			appendFileSync(path.join(schemaDir, "templates/entity-character.md"), `\nleak: ${banned}\n`);
			const vault = genVault(schemaDir);
			const r = check(vault, schemaDir);
			expect(r.out).toContain(`banned text ${JSON.stringify(banned)}`);
			expect(r.status).toBe(1);
		});
	});

	describe("default tag literal in a shipped source (spec 011, ADR-58)", () => {
		const leak = (text: string): { status: number | null; out: string } => {
			const schemaDir = path.join(work, "schema");
			cpSync(path.join(ROOT, "schema"), schemaDir, { recursive: true });
			appendFileSync(path.join(schemaDir, "templates/entity-character.md"), `\nleak: #${text}\n`);
			const vault = genVault(schemaDir);
			return check(vault, schemaDir);
		};

		it.each(Object.values(DEFAULT_ENTITY_TAGS))("fails naming %s", (tag) => {
			const r = leak(tag);
			expect(r.out).toContain(`templates/entity-character.md contains the default tag ${JSON.stringify(tag)}`);
			expect(r.status).toBe(1);
		});

		it("fails on a literal in another casing", () => {
			const r = leak(DEFAULT_ENTITY_TAGS.lore.toUpperCase());
			expect(r.out).toContain(`contains the default tag ${JSON.stringify(DEFAULT_ENTITY_TAGS.lore)}`);
			expect(r.status).toBe(1);
		});

		it("passes the repo's own sources", () => {
			const r = check(genVault(), path.join(ROOT, "schema"));
			expect(r.out).not.toContain("default tag");
			expect(r.status).toBe(0);
		});
	});

	describe("default tag literal in a catalog source (spec 011, AC Drift and build)", () => {
		const catalogWith = (text: string): string => {
			const dir = path.join(work, "catalog");
			cpSync(path.join(ROOT, "catalog"), dir, { recursive: true });
			appendFileSync(path.join(dir, "characters-by-role.base"), text);
			return dir;
		};

		it.each(Object.values(DEFAULT_ENTITY_TAGS))("fails naming %s", (tag) => {
			const r = check(genVault(), path.join(ROOT, "schema"), undefined, catalogWith(`# ${tag}\n`));
			expect(r.out).toContain(`✗ catalog: characters-by-role.base contains the default tag ${JSON.stringify(tag)}`);
			expect(r.status).toBe(1);
		});

		it("fails on a literal in another casing", () => {
			const tag = DEFAULT_ENTITY_TAGS.scene;
			const r = check(genVault(), path.join(ROOT, "schema"), undefined, catalogWith(`# ${tag.toUpperCase()}\n`));
			expect(r.out).toContain(`contains the default tag ${JSON.stringify(tag)}`);
			expect(r.status).toBe(1);
		});

		it("passes the repo's own catalog/, and says it checked it", () => {
			const r = check(genVault(), path.join(ROOT, "schema"));
			expect(r.out).toMatch(/✓ catalog: \d+ source\(s\) free of tag literals/);
			expect(r.status).toBe(0);
		});
	});

	describe("unknown placeholder in a shipped source", () => {
		it("is reported as an error line, not a crash", () => {
			const vault = genVault();
			const schemaDir = path.join(work, "schema");
			cpSync(path.join(ROOT, "schema"), schemaDir, { recursive: true });
			const file = path.join(schemaDir, "book.json");
			const json = JSON.parse(readFileSync(file, "utf8"));
			json.fields[1].description += " {{sf:nope}}";
			writeFileSync(file, JSON.stringify(json));
			const r = spawnSync(
				"node",
				["scripts/schema-check.mjs", "--vault", vault, "--schema", schemaDir, "--dist", path.join(work, "no-dist")],
				{ cwd: ROOT, encoding: "utf8" },
			);
			expect(r.status).toBe(1);
			expect(r.stdout).toContain("✗ artifacts:");
			expect(r.stdout).toContain("nope");
			expect(r.stdout + r.stderr).not.toContain("    at ");
		});
	});
});

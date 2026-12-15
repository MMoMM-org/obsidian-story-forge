/**
 * generatedRelationTargets.test.ts — T1.2 (spec 017-relation-editing, Phase 1):
 * the kinds a relation field may point at come from `schema/*.json`, never from
 * a hand list.
 *
 * A field's targets are its `relation` key, or — when it has a `query` instead —
 * the kinds named by the query's `{{sf:tag.<kind>}}` tokens. The schema list is
 * read off disk (CLAUDE.md).
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-1
 */

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	collectRelationTargets,
	RELATION_TARGETS_FILE,
	renderRelationTargetsModule,
} from "../../scripts/schema-relation-targets.mjs";
import { GENERATED_RELATION_TARGETS } from "../../src/editor/generatedRelationTargets";

const ROOT = path.resolve(__dirname, "../..");

interface SchemaField { name: string; type: string; relation?: string; query?: string }
interface SchemaFile { entity: string; fields: SchemaField[] }

function loadSchemas(): SchemaFile[] {
	const dir = path.join(ROOT, "schema");
	return readdirSync(dir)
		.filter((f) => f.endsWith(".json"))
		.sort()
		.map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as SchemaFile);
}

describe("collectRelationTargets", () => {
	it("takes a field's targets from its relation key, keyed by fc-<type>", () => {
		const schemas: SchemaFile[] = [
			{ entity: "demo", fields: [{ name: "owner", type: "relation", relation: "character" }] },
		];
		expect(collectRelationTargets(schemas)).toEqual({ "fc-demo": { owner: ["character"] } });
	});

	it("takes a query field's targets from its sf:tag tokens, in order, without repeats", () => {
		const query = 'dv.pages("#{{sf:tag.zine}} or #{{sf:tag.atlas}} or #{{sf:tag.zine}}")';
		const schemas: SchemaFile[] = [{ entity: "demo", fields: [{ name: "refs", type: "list", query }] }];
		expect(collectRelationTargets(schemas)).toEqual({ "fc-demo": { refs: ["zine", "atlas"] } });
	});

	it("leaves out a field with neither relation nor query, and a query with no sf:tag token", () => {
		const schemas: SchemaFile[] = [
			{
				entity: "demo",
				fields: [
					{ name: "owner", type: "relation", relation: "character" },
					{ name: "title", type: "text" },
					{ name: "loose", type: "list", query: 'dv.pages("#plain")' },
				],
			},
		];
		expect(collectRelationTargets(schemas)).toEqual({ "fc-demo": { owner: ["character"] } });
	});

	it("leaves out a type with no relation field entirely", () => {
		const schemas: SchemaFile[] = [{ entity: "plain", fields: [{ name: "a", type: "text" }] }];
		expect(collectRelationTargets(schemas)).toEqual({});
	});
});

describe("the shipped schema", () => {
	it("lists every relation field under its fc-<type> with [relation]", () => {
		const relationFields = loadSchemas().flatMap((s) =>
			s.fields.filter((f) => f.relation !== undefined).map((f) => ({ fc: `fc-${s.entity}`, f })),
		);
		expect(relationFields.length).toBeGreaterThan(0);
		for (const { fc, f } of relationFields) {
			expect(GENERATED_RELATION_TARGETS[fc]?.[f.name], `${fc}.${f.name}`).toEqual([f.relation]);
		}
	});

	it("derives fc-lore.related from its query tokens", () => {
		expect(GENERATED_RELATION_TARGETS["fc-lore"]?.related).toEqual(["character", "location", "object", "lore"]);
	});

	it("targets fc-scene.plotlines at plotlines (spec 017 T1.3, ADR-8)", () => {
		expect(GENERATED_RELATION_TARGETS["fc-scene"]?.plotlines).toEqual(["plotline"]);
	});

	it("carries no field without relation or query, and no type without such a field", () => {
		for (const s of loadSchemas()) {
			const targeted = s.fields.filter((f) => f.relation !== undefined || f.query !== undefined).map((f) => f.name);
			const entry = GENERATED_RELATION_TARGETS[`fc-${s.entity}`];
			if (targeted.length === 0) {
				expect(entry, `fc-${s.entity}`).toBeUndefined();
				continue;
			}
			expect(Object.keys(entry ?? {}).sort(), `fc-${s.entity}`).toEqual([...targeted].sort());
		}
	});

	it("keeps GENERATED_RELATION_TARGETS equal to what schema/*.json declares (drift)", () => {
		expect(GENERATED_RELATION_TARGETS).toEqual(collectRelationTargets(loadSchemas()));
	});

	it("keeps the checked-in generated module byte-equal to a fresh render (drift)", () => {
		const onDisk = readFileSync(path.join(ROOT, RELATION_TARGETS_FILE), "utf8");
		expect(onDisk).toBe(renderRelationTargetsModule(collectRelationTargets(loadSchemas())));
	});
});

describe("schema-check and the relation targets module", () => {
	let work = "";
	beforeEach(() => { work = mkdtempSync(path.join(tmpdir(), "schema-relation-targets-")); });
	afterEach(() => { rmSync(work, { recursive: true, force: true }); });

	function gen(vault: string, targets: string): void {
		execFileSync(
			"node",
			["scripts/schema-gen.mjs", "--vault", vault, "--no-ui-hints", "--kinds", path.join(work, "unused-kinds.ts"), "--relation-targets", targets],
			{ cwd: ROOT, stdio: "pipe" },
		);
	}

	function check(vault: string, targets: string): { status: number | null; out: string } {
		const r = spawnSync(
			"node",
			["scripts/schema-check.mjs", "--vault", vault, "--dist", path.join(work, "no-dist"), "--relation-targets", targets],
			{ cwd: ROOT, encoding: "utf8" },
		);
		return { status: r.status, out: r.stdout };
	}

	/** A copy of the checked-in module, so the real one is never touched. */
	function targetsCopy(): string {
		const file = path.join(work, "generatedRelationTargets.ts");
		cpSync(path.join(ROOT, RELATION_TARGETS_FILE), file);
		return file;
	}

	it("passes the checked-in module, and says it checked it", () => {
		const vault = path.join(work, "vault");
		gen(vault, path.join(work, "unused-targets.ts"));
		const r = check(vault, targetsCopy());
		expect(r.out).toContain("✓ relation targets:");
		expect(r.status).toBe(0);
	});

	it("fails when the module drifts from the schema", () => {
		const vault = path.join(work, "vault");
		gen(vault, path.join(work, "unused-targets.ts"));
		const targets = targetsCopy();
		writeFileSync(targets, readFileSync(targets, "utf8").replace('"lore"', '"zine"'));
		const r = check(vault, targets);
		expect(r.out).toContain("✗ relation targets:");
		expect(r.out).toContain("schema:gen");
		expect(r.status).toBe(1);
	});

	it("writes the module where --relation-targets points", () => {
		const vault = path.join(work, "vault");
		const out = path.join(work, "fresh-targets.ts");
		gen(vault, out);
		expect(readFileSync(out, "utf8")).toBe(readFileSync(path.join(ROOT, RELATION_TARGETS_FILE), "utf8"));
	});
});

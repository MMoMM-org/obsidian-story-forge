/**
 * sceneStages.test.ts — T1.2 (spec 020, Phase 1).
 *
 * The scene stage list one vault offers the management views (ADR-1), and the
 * stages that count as written for the Navigator's progress (ADR-5). One case
 * per traced vault (A–H) of the SDD's Implementation Examples, plus the edges.
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Internal API Changes, Implementation Examples
 */

import { describe, expect, it } from "vitest";
import type { Claim, Claimants } from "fileclass/fileClassVault";
import { FORGE_STAGES, sceneStages, writtenStages, type StageFileClasses } from "workspace/sceneStages";

const FOLDER = "00 Meta/FileClasses";
const TAG = "manuscript/scene";
const noPaths = (): readonly string[] => [];

function statusField(type: string, options: Record<string, unknown>, id = "f-status"): Record<string, unknown> {
	return { name: "status", type, options, path: "", id };
}

function valuesList(...values: unknown[]): Record<string, unknown> {
	return { sourceType: "ValuesList", valuesList: Object.fromEntries(values.map((v, i) => [String(i + 1), v])) };
}

interface FakeVault {
	/** FileClass name → raw frontmatter. */
	readonly classes: Record<string, unknown>;
	readonly byTag?: readonly string[];
	readonly byFolder?: readonly string[];
	/** Names `pathOf` does not resolve. */
	readonly unresolved?: readonly string[];
}

const pathFor = (name: string): string => `${FOLDER}/${name}.md`;

/** A plain-data StageFileClasses: claimants are given by name, paths follow the folder. */
function fake(vault: FakeVault): StageFileClasses {
	const claim = (name: string): Claim => ({ name, path: pathFor(name) });
	return {
		lookup: { getFileClassFrontmatter: (name: string): unknown => vault.classes[name] },
		claimants: (): Claimants => ({
			byTag: (vault.byTag ?? []).map(claim),
			byFolder: (vault.byFolder ?? []).map(claim),
		}),
		pathOf: (name: string): string | undefined =>
			vault.unresolved?.includes(name) === true || vault.classes[name] === undefined ? undefined : pathFor(name),
	};
}

const SIX = ["idea", "outline", "draft", "revised", "done", "final"];
const FC_SCENE = { fields: [statusField("Select", valuesList(...SIX))] };

describe("FORGE_STAGES", () => {
	it("is the six _forge stages in order", () => {
		expect(FORGE_STAGES).toEqual(SIX);
	});
});

describe("sceneStages — claim and chain", () => {
	it("Vault A: the shipped fc-scene gives its six stages, claimed by tag", () => {
		const result = sceneStages(fake({ classes: { "fc-scene": FC_SCENE }, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result).toEqual({
			stages: SIX,
			source: {
				kind: "fileclass",
				name: "fc-scene",
				path: pathFor("fc-scene"),
				claimedBy: "tag",
				claimant: "fc-scene",
				alsoClaimedBy: [],
				sceneTag: TAG,
			},
		});
	});

	it("Vault C: the base's status declaration wins over the leaf's redeclaration", () => {
		const classes = {
			"fc-scene": FC_SCENE,
			"fc-scene-mine": { extends: "fc-scene", fields: [statusField("Select", valuesList("a", "b"), "m-status")] },
		};
		const result = sceneStages(fake({ classes, byTag: ["fc-scene-mine"] }), TAG, noPaths);
		expect(result.stages).toEqual(SIX);
		expect(result.source).toEqual({
			kind: "fileclass",
			name: "fc-scene",
			path: pathFor("fc-scene"),
			claimedBy: "tag",
			claimant: "fc-scene-mine",
			alsoClaimedBy: [],
			sceneTag: TAG,
		});
	});

	it("Vault C variant: the first status declaration decides even when it has no values (editor rule)", () => {
		const classes = {
			"fc-scene": { fields: [statusField("Input", {})] },
			"fc-scene-mine": { extends: "fc-scene", fields: [statusField("Select", valuesList("a", "b"), "m-status")] },
		};
		const result = sceneStages(fake({ classes, byTag: ["fc-scene-mine"] }), TAG, noPaths);
		expect(result.stages).toEqual(SIX);
		expect(result.source).toEqual({ kind: "builtin", reason: "no-status-values", name: "fc-scene", path: pathFor("fc-scene") });
	});

	it("falls back to the claimant's path when pathOf cannot resolve the declaring link", () => {
		const result = sceneStages(
			fake({ classes: { "fc-scene": FC_SCENE }, byTag: ["fc-scene"], unresolved: ["fc-scene"] }),
			TAG,
			noPaths,
		);
		expect(result.source).toMatchObject({ kind: "fileclass", path: pathFor("fc-scene") });
	});

	it("Vault D: two tag claimants — the first by path wins, the other is listed", () => {
		const classes = { "fc-scene": FC_SCENE, "fc-scene-alt": { fields: [statusField("Select", valuesList("x", "y"))] } };
		const result = sceneStages(fake({ classes, byTag: ["fc-scene-alt", "fc-scene"] }), TAG, noPaths);
		expect(result.stages).toEqual(["x", "y"]);
		expect(result.source).toMatchObject({ kind: "fileclass", claimant: "fc-scene-alt", alsoClaimedBy: ["fc-scene"] });
	});

	it("Vault E: a folder claim when nothing claims the tag", () => {
		const classes = { "fc-manuscript": { fields: [statusField("Cycle", valuesList("plan", "write"))] } };
		const result = sceneStages(fake({ classes, byFolder: ["fc-manuscript"] }), TAG, () => ["10 Manuscript/s1.md"]);
		expect(result).toEqual({
			stages: ["plan", "write"],
			source: {
				kind: "fileclass",
				name: "fc-manuscript",
				path: pathFor("fc-manuscript"),
				claimedBy: "folder",
				claimant: "fc-manuscript",
				alsoClaimedBy: [],
				sceneTag: TAG,
			},
		});
	});

	it("a tag claim wins over a folder claim", () => {
		const classes = { "fc-scene": FC_SCENE, "fc-manuscript": { fields: [statusField("Cycle", valuesList("plan", "write"))] } };
		const result = sceneStages(fake({ classes, byTag: ["fc-scene"], byFolder: ["fc-manuscript"] }), TAG, noPaths);
		expect(result.stages).toEqual(SIX);
		expect(result.source).toMatchObject({ claimedBy: "tag", claimant: "fc-scene", alsoClaimedBy: [] });
	});

	it("a Multi status counts as a stage list", () => {
		const classes = { "fc-scene": { fields: [statusField("Multi", valuesList("p", "q"))] } };
		expect(sceneStages(fake({ classes, byTag: ["fc-scene"] }), TAG, noPaths).stages).toEqual(["p", "q"]);
	});
});

describe("sceneStages — values", () => {
	it("Vault B: trims, drops blanks and de-duplicates (first occurrence wins)", () => {
		const classes = { "fc-scene": { fields: [statusField("Select", valuesList(" todo", "writing", "", "done", "writing"))] } };
		const result = sceneStages(fake({ classes, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result.stages).toEqual(["todo", "writing", "done"]);
		expect(result.source.kind).toBe("fileclass");
	});

	it("Vault B: a list of blanks only falls back with no-status-values", () => {
		const classes = { "fc-scene": { fields: [statusField("Select", valuesList(" ", "", "\t"))] } };
		const result = sceneStages(fake({ classes, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result).toEqual({
			stages: SIX,
			source: { kind: "builtin", reason: "no-status-values", name: "fc-scene", path: pathFor("fc-scene") },
		});
	});
});

describe("sceneStages — fallback reasons", () => {
	it("Vault F: nothing claims → no-fileclass with the scene tag", () => {
		expect(sceneStages(fake({ classes: {} }), TAG, noPaths)).toEqual({
			stages: SIX,
			source: { kind: "builtin", reason: "no-fileclass", sceneTag: TAG },
		});
	});

	it("a null source → no-fileclass", () => {
		expect(sceneStages(null, TAG, noPaths)).toEqual({
			stages: SIX,
			source: { kind: "builtin", reason: "no-fileclass", sceneTag: TAG },
		});
	});

	it.each([
		["Input", statusField("Input", {})],
		["Select without values", statusField("Select", { sourceType: "ValuesList", valuesList: {} })],
		["an unknown type with values", statusField("Lookup", valuesList("a"))],
	])("Vault G: first status declaration is %s → no-status-values", (_label, field) => {
		const result = sceneStages(fake({ classes: { "fc-scene": { fields: [field] } }, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result).toEqual({
			stages: SIX,
			source: { kind: "builtin", reason: "no-status-values", name: "fc-scene", path: pathFor("fc-scene") },
		});
	});

	it("Vault G: no link declares status → no-status-values naming the claimant", () => {
		const classes = {
			"fc-base": { fields: [{ name: "pov", type: "Input", options: {}, id: "b-pov" }] },
			"fc-scene": { extends: "fc-base", fields: [] },
		};
		const result = sceneStages(fake({ classes, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result.source).toEqual({ kind: "builtin", reason: "no-status-values", name: "fc-scene", path: pathFor("fc-scene") });
	});

	it("Vault H: sourceType ValuesListNotePath → unreadable-values-source", () => {
		const field = statusField("Select", { sourceType: "ValuesListNotePath", valuesList: { "1": "a" }, valuesListNotePath: "Stages.md" });
		const result = sceneStages(fake({ classes: { "fc-scene": { fields: [field] } }, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result).toEqual({
			stages: SIX,
			source: {
				kind: "builtin",
				reason: "unreadable-values-source",
				name: "fc-scene",
				path: pathFor("fc-scene"),
				valuesSource: "ValuesListNotePath",
			},
		});
	});

	it("Vault H precedence: a note-path source without a valuesList is unreadable, not no-values", () => {
		const field = statusField("Select", { sourceType: "ValuesListNotePath", valuesListNotePath: "Stages.md" });
		const result = sceneStages(fake({ classes: { "fc-scene": { fields: [field] } }, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(result.source).toMatchObject({ reason: "unreadable-values-source", valuesSource: "ValuesListNotePath" });
	});

	it.each<[string, unknown]>([
		["null frontmatter", null],
		["a string", "garbage"],
		["fields not a list", { fields: "status" }],
		["fields with junk entries", { fields: [null, 3, "x", { name: "status" }, { id: "f", name: 5 }] }],
		["valuesList not a record", { fields: [statusField("Select", { sourceType: "ValuesList", valuesList: ["a"] })] }],
		["non-string values", { fields: [statusField("Select", valuesList(3, null, true))] }],
	])("never throws on malformed frontmatter: %s", (_label, frontmatter) => {
		const run = (): unknown => sceneStages(fake({ classes: { "fc-scene": frontmatter }, byTag: ["fc-scene"] }), TAG, noPaths);
		expect(run).not.toThrow();
		expect(sceneStages(fake({ classes: { "fc-scene": frontmatter }, byTag: ["fc-scene"] }), TAG, noPaths).stages).toEqual(SIX);
	});
});

describe("writtenStages", () => {
	it("forge list, null → revised and later, rule revised", () => {
		const result = writtenStages(SIX, null);
		expect(result.threshold).toBe("revised");
		expect([...result.written]).toEqual(["revised", "done", "final"]);
		expect(result.fellBack).toBe(false);
		expect(result.rule).toBe("revised");
	});

	it("forge list, done → done and final, rule chosen", () => {
		const result = writtenStages(SIX, "done");
		expect(result).toMatchObject({ threshold: "done", fellBack: false, rule: "chosen" });
		expect([...result.written]).toEqual(["done", "final"]);
	});

	it("forge list, stale 'written' → revised, fellBack", () => {
		const result = writtenStages(SIX, "written");
		expect(result).toMatchObject({ threshold: "revised", fellBack: true, rule: "revised" });
		expect([...result.written]).toEqual(["revised", "done", "final"]);
	});

	it("three stages, null → the last stage, rule last, not fellBack", () => {
		const result = writtenStages(["todo", "writing", "done"], null);
		expect(result).toMatchObject({ threshold: "done", fellBack: false, rule: "last" });
		expect([...result.written]).toEqual(["done"]);
	});

	it("three stages, stale 'revised' → the last stage, fellBack, rule last", () => {
		const result = writtenStages(["todo", "writing", "done"], "revised");
		expect(result).toMatchObject({ threshold: "done", fellBack: true, rule: "last" });
		expect([...result.written]).toEqual(["done"]);
	});

	it("one stage → that stage", () => {
		const result = writtenStages(["only"], null);
		expect(result).toMatchObject({ threshold: "only", fellBack: false, rule: "last" });
		expect([...result.written]).toEqual(["only"]);
	});

	it("the chosen first stage counts every stage", () => {
		expect([...writtenStages(SIX, "idea").written]).toEqual(SIX);
	});
});

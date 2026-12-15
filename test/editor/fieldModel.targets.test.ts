/**
 * fieldModel relation targets — spec 017 T1.4.
 *
 * Behaviour under test (via the public `buildFieldModel` API):
 *  - a chain field gets the kinds its FileClass declares for it (`targets`)
 *  - a user FileClass redeclaring a generated field name gets none: targets are
 *    keyed by FileClass, never by field name alone
 *  - tier 2 (no chain) and tier 3 ("Other properties") fields get none
 *  - ADR-8: a stale `Multi` with targets becomes `MultiFile`; a `File` keeps
 *    its cardinality
 *  - a list holding a non-string stays read-only with its declared type
 *  - without the 4th argument the model is exactly what it was before
 *
 * @ref SDD/Application Data Models — FieldDef.targets
 * @ref SDD/Known Technical Issues — stale fc-scene `plotlines: Multi`
 * @ref PRD/F2 AC-1, AC-2, AC-3
 */

import { describe, it, expect } from "vitest";
import { buildFieldModel, type FieldDef, type RelationTargetsByFileClass } from "editor/fieldModel";
import { GENERATED_RELATION_TARGETS } from "editor/generatedRelationTargets";
import type { ParsedFileClass } from "fileclass/fileClassTypes";

/** fc-scene as an existing vault may still have it: `plotlines` predates ADR-8 and is `Multi`. */
function makeStaleSceneClass(): ParsedFileClass {
	return {
		name: "fc-scene",
		fields: [
			{ id: "s-pov", name: "pov", type: "File" },
			{ id: "s-plotlines", name: "plotlines", type: "Multi" },
			{ id: "s-summary", name: "summary", type: "Input" },
		],
	};
}

function fieldOf(fields: readonly FieldDef[], name: string): FieldDef {
	const def = fields.find((f) => f.name === name);
	if (def === undefined) throw new Error(`no field ${name}`);
	return def;
}

function chainField(
	chain: ParsedFileClass[],
	frontmatter: Record<string, unknown> | undefined,
	name: string,
	targets: RelationTargetsByFileClass = GENERATED_RELATION_TARGETS,
): FieldDef {
	const model = buildFieldModel(chain, frontmatter, {}, targets);
	return fieldOf(model.sections[0]?.fields ?? [], name);
}

describe("buildFieldModel — relation targets on chain fields", () => {
	it("gives fc-scene's pov the kinds the schema declares for it", () => {
		const pov = chainField([makeStaleSceneClass()], {}, "pov");
		expect(pov.targets).toEqual(["character"]);
		expect(pov.type).toBe("File");
	});

	it("leaves a field the FileClass declares no targets for without any", () => {
		expect(chainField([makeStaleSceneClass()], {}, "summary").targets).toBeUndefined();
	});

	it("gives a user FileClass that redeclares a generated field name no targets", () => {
		const user: ParsedFileClass = {
			name: "fc-isekai-scene",
			fields: [{ id: "u-pov", name: "pov", type: "Multi" }],
		};
		const pov = chainField([user], {}, "pov");
		expect(pov.targets).toBeUndefined();
		expect(pov.type).toBe("Multi");
	});
});

describe("buildFieldModel — no targets outside the chain", () => {
	it("gives a tier-2 field none, even under a generated field name", () => {
		const model = buildFieldModel([], { pov: "[[Mara]]" }, {}, GENERATED_RELATION_TARGETS);
		expect(fieldOf(model.sections[0]?.fields ?? [], "pov").targets).toBeUndefined();
	});

	it("gives a tier-3 field none, even under a generated field name", () => {
		const chain: ParsedFileClass[] = [{ name: "fc-scene", fields: [{ id: "s-summary", name: "summary", type: "Input" }] }];
		const model = buildFieldModel(chain, { pov: "[[Mara]]" }, {}, GENERATED_RELATION_TARGETS);
		const other = model.sections.find((s) => s.origin === "other");
		expect(fieldOf(other?.fields ?? [], "pov").targets).toBeUndefined();
	});
});

describe("buildFieldModel — ADR-8 link-field rule", () => {
	it("promotes a stale Multi with targets to MultiFile, full width", () => {
		const plotlines = chainField([makeStaleSceneClass()], { plotlines: ["Main"] }, "plotlines");
		expect(plotlines.type).toBe("MultiFile");
		expect(plotlines.width).toBe("full");
		expect(plotlines.targets).toEqual(["plotline"]);
	});

	it("promotes it with no stored value too", () => {
		expect(chainField([makeStaleSceneClass()], undefined, "plotlines").type).toBe("MultiFile");
	});

	it("keeps a single File with targets a File (cardinality from the declared type)", () => {
		expect(chainField([makeStaleSceneClass()], { pov: "[[Mara]]" }, "pov").type).toBe("File");
	});

	it("keeps a targets field holding a non-string list read-only, with its declared type", () => {
		const plotlines = chainField([makeStaleSceneClass()], { plotlines: [1, "[[Main]]"] }, "plotlines");
		expect(plotlines.readOnly).toBe(true);
		expect(plotlines.type).toBe("Multi");

		const pov = chainField([makeStaleSceneClass()], { pov: [1] }, "pov");
		expect(pov.readOnly).toBe(true);
		expect(pov.type).toBe("File");
	});
});

describe("buildFieldModel — without relation targets", () => {
	it("behaves exactly as before the 4th argument existed", () => {
		const chain = [makeStaleSceneClass()];
		const frontmatter = { plotlines: ["Main"], pov: "[[Mara]]" };
		const model = buildFieldModel(chain, frontmatter);
		expect(model).toEqual(buildFieldModel(chain, frontmatter, {}, {}));
		const plotlines = fieldOf(model.sections[0]?.fields ?? [], "plotlines");
		expect(plotlines).toEqual({ name: "plotlines", type: "Multi", width: "full" });
		expect(fieldOf(model.sections[0]?.fields ?? [], "pov")).not.toHaveProperty("targets");
	});
});

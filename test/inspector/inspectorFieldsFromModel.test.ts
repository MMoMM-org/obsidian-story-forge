/**
 * inspectorFieldsFromModel — the FieldModel as the Workbench editor's `FieldSpec[]`
 * (T6.3). `specFor` alone is the Anvil's write map; these are the three places
 * where the Workbench deliberately differs from it.
 *
 * @ref docs/XDD/specs/008-codex-surface/plan/phase-6.md — T6.3
 */

import { describe, expect, it } from "vitest";
import { buildFieldModel, type FieldModel } from "editor/fieldModel";
import type { FieldType } from "fileclass/fileClassTypes";
import { isChipEditable } from "inspector/editableFields";
import type { FieldSpec } from "inspector/frontmatterWriter";
import { inspectorFieldsFromModel, inspectorHeadings, type InspectorField } from "inspector/inspectorFieldsFromModel";
import { generatedChain, holdsLinks, loadSchemas, type SchemaField } from "../helpers/generatedFileClasses";

function specsFor(entity: string): InspectorField[] {
	return inspectorFieldsFromModel(buildFieldModel(generatedChain(entity), {}));
}

/** What a schema field must reach the Workbench as. */
function expectedSpec(field: SchemaField): InspectorField {
	switch (field.type) {
		case "fixed": return { name: field.name, type: "fixed" };
		case "media": return { name: field.name, type: "text" };
		case "number": return { name: field.name, type: "number" };
		case "select": return { name: field.name, type: "select", values: field.values ?? [] };
		case "relation": return { name: field.name, type: "relation", chips: { link: true, max: 1 } };
		case "list": return holdsLinks(field)
			? { name: field.name, type: "relation", chips: { link: true } }
			: { name: field.name, type: "list", chips: { link: false } };
		default: return { name: field.name, type: "text" };
	}
}

function declared(type: FieldType, frontmatter: Record<string, unknown> = {}): FieldModel {
	return buildFieldModel([{ name: "fc-note", fields: [{ id: "f", name: "subject", type }] }], frontmatter);
}

const schemas = loadSchemas();

describe("inspectorFieldsFromModel, over the generated FileClasses", () => {
	it.each(schemas.map((schema) => [schema.entity, schema] as const))(
		"%s: every schema field except tags arrives with its Workbench type",
		(entity, schema) => {
			const byName = new Map(specsFor(entity).map((spec) => [spec.name, spec]));
			for (const field of schema.fields.filter((candidate) => candidate.type !== "tags")) {
				expect(byName.get(field.name), `${entity}.${field.name}`).toEqual(expectedSpec(field));
			}
		},
	);

	it("every `fixed` schema field comes out fixed, not as a one-value Select", () => {
		const fixed = schemas.flatMap((schema) =>
			schema.fields.filter((field) => field.type === "fixed").map((field) => [schema.entity, field.name] as const),
		);
		expect(fixed.length).toBeGreaterThan(0);
		for (const [entity, name] of fixed) {
			expect(specsFor(entity).find((spec) => spec.name === name)?.type, `${entity}.${name}`).toBe("fixed");
		}
	});
});

describe("inspectorFieldsFromModel, field by field", () => {
	it("maps a read-only field to fixed, whatever its type", () => {
		const model: FieldModel = {
			sections: [{ label: "x", source: "x", origin: "other", fields: [
				{ name: "stats", type: "Unknown", width: "half", readOnly: true },
				{ name: "nick", type: "Input", width: "half", readOnly: true },
			] }],
		};
		expect(inspectorFieldsFromModel(model)).toEqual([
			{ name: "stats", type: "fixed" },
			{ name: "nick", type: "fixed" },
		]);
	});

	it("makes a declared scalar holding a map fixed, so it is never overwritten", () => {
		expect(inspectorFieldsFromModel(declared("Input", { subject: { a: 1 } }))).toEqual([{ name: "subject", type: "fixed" }]);
		expect(inspectorFieldsFromModel(declared("Number", { subject: { a: 1 } }))).toEqual([{ name: "subject", type: "fixed" }]);
	});

	it("keeps the declared control for an empty list in a Number or Select, as unset", () => {
		expect(inspectorFieldsFromModel(declared("Number", { subject: [] }))).toEqual([{ name: "subject", type: "number" }]);
		expect(inspectorFieldsFromModel(declared("Boolean", { subject: [] }))).toEqual([{ name: "subject", type: "boolean" }]);
		expect(inspectorFieldsFromModel(declared("Select", { subject: [] }))).toEqual([{ name: "subject", type: "select" }]);
	});

	it("makes a Multi or MultiFile holding numbers fixed", () => {
		expect(inspectorFieldsFromModel(declared("Multi", { subject: [1, 2] }))).toEqual([{ name: "subject", type: "fixed" }]);
		expect(inspectorFieldsFromModel(declared("MultiFile", { subject: [1, 2] }))).toEqual([{ name: "subject", type: "fixed" }]);
	});

	it("reads an undeclared list of links as a relation, and plain strings as a list", () => {
		expect(inspectorFieldsFromModel(buildFieldModel([], { allies: ["[[A]]"], skills: ["x"] }))).toEqual([
			{ name: "allies", type: "relation", chips: { link: true } },
			{ name: "skills", type: "list", chips: { link: false } },
		]);
	});

	it("keeps Media a text field, which writes a string", () => {
		expect(inspectorFieldsFromModel(declared("Media"))).toEqual([{ name: "subject", type: "text" }]);
	});

	it("keeps MultiMedia a relation: it holds links and has no Workbench control", () => {
		expect(inspectorFieldsFromModel(declared("MultiMedia"))).toEqual([{ name: "subject", type: "relation" }]);
	});

	it("takes the remaining types from the Anvil's map", () => {
		expect(inspectorFieldsFromModel(declared("Boolean"))).toEqual([{ name: "subject", type: "boolean" }]);
		expect(inspectorFieldsFromModel(declared("Date"))).toEqual([{ name: "subject", type: "text" }]);
		expect(inspectorFieldsFromModel(declared("MultiFile"))).toEqual([
			{ name: "subject", type: "relation", chips: { link: true } },
		]);
	});

	it("fixes a field named type in every tier", () => {
		const tier2 = buildFieldModel([], { type: "character" });
		const tier3 = buildFieldModel([{ name: "fc-note", fields: [] }], { type: "character" });
		expect(inspectorFieldsFromModel(tier2)).toEqual([{ name: "type", type: "fixed" }]);
		expect(inspectorFieldsFromModel(tier3)).toEqual([{ name: "type", type: "fixed" }]);
	});

	it("fixes type even when it holds a list", () => {
		const model = buildFieldModel([], { type: ["character", "scene"] });
		expect(inspectorFieldsFromModel(model)).toEqual([{ name: "type", type: "fixed" }]);
	});
});

describe("inspectorFieldsFromModel, chips (spec 017 T4.1)", () => {
	const ARC: readonly string[] = ["plotline"];

	function single(field: FieldModel["sections"][number]["fields"][number]): InspectorField[] {
		return inspectorFieldsFromModel({ sections: [{ label: "x", source: "x", origin: "builtin", fields: [field] }] });
	}

	it("gives a File one linked chip at most, with its targets", () => {
		expect(single({ name: "pov", type: "File", width: "half", targets: ARC })).toEqual([
			{ name: "pov", type: "relation", chips: { link: true, max: 1, targets: ARC } },
		]);
	});

	it("gives a MultiFile unbounded linked chips, with its targets", () => {
		expect(single({ name: "plotlines", type: "MultiFile", width: "full", targets: ARC })).toEqual([
			{ name: "plotlines", type: "relation", chips: { link: true, targets: ARC } },
		]);
	});

	it("gives a Multi free, unbounded chips", () => {
		expect(inspectorFieldsFromModel(declared("Multi"))).toEqual([
			{ name: "subject", type: "list", chips: { link: false } },
		]);
	});

	it("gives a read-only relation or list no chips: it stays fixed", () => {
		for (const type of ["File", "MultiFile", "Multi"] as const) {
			expect(single({ name: "x", type, width: "half", readOnly: true }), type).toEqual([{ name: "x", type: "fixed" }]);
		}
	});

	it("gives Media no chips: it stays a text box", () => {
		const [media] = inspectorFieldsFromModel(declared("Media"));
		expect(media).toEqual({ name: "subject", type: "text" });
		expect(media && "chips" in media).toBe(false);
	});

	it("leaves the writer's types alone: chips sit beside relation and list", () => {
		const types = ["File", "MultiFile", "Multi"].map((type) =>
			inspectorFieldsFromModel(declared(type as FieldType))[0]?.type);
		expect(types).toEqual(["relation", "relation", "list"]);
	});

	it("isChipEditable is true exactly when chips are set", () => {
		const fields = (["Input", "Number", "Boolean", "Select", "Date", "Media", "MultiMedia", "File", "MultiFile", "Multi"] as const)
			.flatMap((type) => inspectorFieldsFromModel(declared(type)));
		expect(fields.length).toBeGreaterThan(0);
		for (const field of fields) expect(isChipEditable(field), field.type).toBe(field.chips !== undefined);
		expect(fields.filter(isChipEditable).map((field) => field.type)).toEqual(["relation", "relation", "list"]);
	});

	it("marks every relation and list field of every shipped kind chip-editable", () => {
		let seen = 0;
		for (const schema of schemas) {
			const byName = new Map(specsFor(schema.entity).map((spec) => [spec.name, spec]));
			for (const field of schema.fields.filter((candidate) => candidate.type === "relation" || candidate.type === "list")) {
				const spec = byName.get(field.name);
				expect(spec && isChipEditable(spec), `${schema.entity}.${field.name}`).toBe(true);
				seen++;
			}
		}
		expect(seen).toBeGreaterThan(0);
	});
});

describe("inspectorHeadings", () => {
	it("heads the first undeclared field with the section's own label", () => {
		const headings = inspectorHeadings(declared("Input", { other: 1, more: 2 }));
		expect([...headings]).toEqual([["other", "Other properties"]]);
	});

	it("heads nothing when every field is declared", () => {
		expect(inspectorHeadings(declared("Input")).size).toBe(0);
	});

	it("heads nothing in tier 2, where the note's keys are the whole list", () => {
		expect(inspectorHeadings(buildFieldModel([], { other: 1 })).size).toBe(0);
	});
});

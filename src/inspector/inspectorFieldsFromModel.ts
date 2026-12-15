/**
 * inspectorFieldsFromModel — the `FieldModel` as the Workbench editor's fields.
 *
 * The Workbench and the Anvil read the same model (ADR-0002), but `specFor` is
 * the Anvil's write map, and the Workbench differs from it in two ways:
 *
 *  - `readOnly` has no equivalent in `specFor`. It becomes `fixed`. That covers
 *    `type`, which the model marks read-only for both surfaces because
 *    `classifyEntityKind` reads it (see `fieldModel.ts`).
 *  - `Media` stays text. `SPEC_TYPE` says `relation` because the Anvil has a
 *    `Media` control, which the Workbench does not; its plain text box already
 *    edits the `[[wikilink]]` as the string it is.
 *
 * On top of the writer's `FieldSpec`, a writable `File`, `MultiFile` or `Multi`
 * carries `chips`: how the Workbench edits it. The writer ignores the extra key;
 * its `relation`/`list` type stays what decides the write shape.
 *
 * @ref docs/XDD/adr/0002-fileclass-driven-editor.md
 * @ref docs/XDD/specs/008-codex-surface/plan/phase-6.md — T6.3
 * @ref docs/XDD/specs/017-relation-editing/solution.md — Application Data Models
 */

import { specFor } from "editor/fieldCommit";
import type { FieldDef, FieldModel, FieldSection } from "editor/fieldModel";
import type { FieldSpec } from "./frontmatterWriter";

/** How the Workbench edits a list or link field: as chips. */
export interface ChipSpec {
	/** Chips are `[[links]]` (`File`, `MultiFile`), not free text (`Multi`). */
	readonly link: boolean;
	/** `1` for a single-link field: no add while it holds a value. */
	readonly max?: 1;
	/** The entity kinds a link chip suggests; absent means any note. */
	readonly targets?: readonly string[];
}

/** A Workbench field: the writer's spec, plus chips when it is edited as chips. */
export type InspectorField = FieldSpec & { readonly chips?: ChipSpec };

/** Every field of `model`, in render order, as `InspectorController` takes them. */
export function inspectorFieldsFromModel(model: FieldModel): InspectorField[] {
	return model.sections.flatMap((section) => section.fields).map(inspectorSpec);
}

function inspectorSpec(field: FieldDef): InspectorField {
	if (field.readOnly) return { name: field.name, type: "fixed" };
	if (field.type === "Media") return { name: field.name, type: "text" };
	const chips = chipSpec(field);
	return chips === undefined ? specFor(field) : { ...specFor(field), chips };
}

function chipSpec(field: FieldDef): ChipSpec | undefined {
	if (field.type !== "File" && field.type !== "MultiFile" && field.type !== "Multi") return undefined;
	return {
		link: field.type !== "Multi",
		...(field.type === "File" ? { max: 1 as const } : {}),
		...(field.targets === undefined ? {} : { targets: field.targets }),
	};
}

/**
 * The headings the flat field list needs: first field's name -> label.
 *
 * Only the trailing *Other properties* section takes one, so a note's undeclared
 * keys read as such, as they do in the Anvil. A model with one section is tier 2,
 * where the note's own keys are the whole list and there is nothing to set apart.
 */
export function inspectorHeadings(model: FieldModel): ReadonlyMap<string, string> {
	const undeclared = model.sections.length > 1 ? model.sections.filter(isUndeclared) : [];
	return new Map(undeclared.flatMap((section) => {
		const first = section.fields[0];
		return first ? [[first.name, section.label] as const] : [];
	}));
}

function isUndeclared(section: FieldSection): boolean {
	return section.origin === "other";
}

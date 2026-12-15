/**
 * sectionPlan — which Codex sections a kind shows, in which order, from which source (spec 016).
 *
 * Pure: settings, view records and artifact records in, a list of planned sections out. File
 * existence and Dataview readiness are injected, so the planner never touches the vault.
 *
 * Rules (SDD Complex Logic):
 * - candidates: the built-ins of that kind, plus `ViewRecord`s of kind `section` whose
 *   `sectionKinds` include it;
 * - order: `codexSections[kind].order`, unknown ids dropped, missing ids appended in the default
 *   order (built-ins in registry order, then user sections by name);
 * - ids in `off` are dropped: no view, no native fallback;
 * - source, decided per section (one unusable view never takes the others down):
 *   built-in → its installed view when Dataview is ready and the file exists, else native;
 *   user → its view note when Dataview is ready (a missing note stays a `view` source, so the
 *   slot reports "Dataview: The view note <path> is missing."), else hidden and counted for the
 *   Dataview hint.
 * - empty rule: a user section's `sectionEmpty`; a built-in drawn from its installed note reads
 *   that note's `sf-empty`, a natively drawn one keeps its native empty text.
 *
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Traced example, Error Handling, Complex Logic
 */

import type { ArtifactRecords } from "artifacts/artifactTypes";
import { recordLabel } from "library/collectionStore";
import type { SchemaKind } from "schema/generatedKinds";
import type { SectionEmpty, ViewRecord } from "store/types";
import type { PluginSettings } from "types";
import { BUILT_IN_SECTIONS, type BuiltInSection } from "sections/builtinSections";

export type SectionSource =
	/** Installed/imported view note, Dataview ready. */
	| { type: "view"; path: string }
	/** Built-in with no usable view. */
	| { type: "native" }
	/** User section while Dataview is absent or its index not ready. */
	| { type: "hidden-needs-dataview" };

export interface PlannedSection {
	/** Built-in registry id, or the user section's ViewRecord id. */
	id: string;
	label: string;
	source: SectionSource;
	empty: SectionEmpty;
	/** Built-ins only: the native empty text. */
	nativeEmpty?: string;
	builtIn?: BuiltInSection;
}

export interface SectionPlanInputs {
	settings: Pick<PluginSettings, "codexSections">;
	views: Record<string, ViewRecord>;
	artifacts: ArtifactRecords;
	fileExists: (path: string) => boolean;
	/** A view note's `sf-empty`; for built-ins drawn from their installed note (C4a/C4b). */
	viewEmpty: (path: string) => SectionEmpty;
	dataviewReady: boolean;
}

function builtInSource(b: BuiltInSection, inputs: SectionPlanInputs): SectionSource {
	if (!inputs.dataviewReady) return { type: "native" };
	const path = inputs.artifacts[b.artifactId]?.path;
	return path !== undefined && inputs.fileExists(path) ? { type: "view", path } : { type: "native" };
}

function userSource(rec: ViewRecord, inputs: SectionPlanInputs): SectionSource {
	return inputs.dataviewReady ? { type: "view", path: rec.source } : { type: "hidden-needs-dataview" };
}

/** The candidates of a kind, in the default order. */
function candidates(kind: SchemaKind, inputs: SectionPlanInputs): PlannedSection[] {
	const builtIns = BUILT_IN_SECTIONS.filter((b) => b.kind === kind).map(
		(b): PlannedSection => {
			const source = builtInSource(b, inputs);
			return {
				id: b.id,
				label: b.label,
				source,
				empty: source.type === "view" ? inputs.viewEmpty(source.path) : "native",
				nativeEmpty: b.nativeEmpty,
				builtIn: b,
			};
		},
	);
	const users = Object.entries(inputs.views)
		.filter(([, rec]) => rec.kind === "section" && (rec.sectionKinds ?? []).includes(kind))
		.map(
			([id, rec]): PlannedSection => ({
				id,
				label: recordLabel(rec),
				source: userSource(rec, inputs),
				empty: rec.sectionEmpty ?? "native",
			}),
		)
		.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
	return [...builtIns, ...users];
}

export function planSections(kind: SchemaKind, inputs: SectionPlanInputs): PlannedSection[] {
	const byDefault = candidates(kind, inputs);
	const entry = inputs.settings.codexSections[kind];
	const byId = new Map(byDefault.map((s) => [s.id, s]));
	const ordered: PlannedSection[] = [];
	for (const id of entry?.order ?? []) {
		const s = byId.get(id);
		if (s === undefined) continue;
		ordered.push(s);
		byId.delete(id);
	}
	ordered.push(...byDefault.filter((s) => byId.has(s.id)));
	const off = new Set(entry?.off ?? []);
	return ordered.filter((s) => !off.has(s.id));
}

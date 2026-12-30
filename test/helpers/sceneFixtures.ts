/**
 * sceneFixtures — the shipped scene FileClass as integration suites seed it into a vault (#152).
 *
 * `fc-scene.md` comes from the generated artifacts (never a hand-written copy), so a schema change
 * reaches every suite. `fcSceneWith` edits only its `status` Select values: what a writer does when
 * they rename, add or drop a stage in the FileClass (spec 020).
 */

import { generatedLookup } from "./generatedFileClasses";

export const FC_FOLDER = "00 Meta/FileClasses";
export const FC_PATH = `${FC_FOLDER}/fc-scene.md`;

interface FcField { name: string; options?: { valuesList?: Record<string, string> } }

/** The shipped `fc-scene.md` frontmatter, as `metadataCache` hands it over; a fresh copy each call. */
export function shippedFcScene(): Record<string, unknown> {
	const fm = generatedLookup.getFileClassFrontmatter("fc-scene");
	if (typeof fm !== "object" || fm === null) throw new Error("fc-scene.md has no frontmatter");
	return structuredClone(fm as Record<string, unknown>);
}

/** The shipped `fc-scene` with its `status` Select's values replaced by `values`, in that order. */
export function fcSceneWith(values: readonly string[]): Record<string, unknown> {
	const fm = shippedFcScene();
	const status = (fm.fields as FcField[]).find((f) => f.name === "status");
	if (!status?.options) throw new Error("fc-scene.md declares no status options");
	status.options.valuesList = Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
	return fm;
}

/** The Board column keys of a status grouping: `status:<stage>`, in stage order. */
export const statusKeys = (stages: readonly string[]): string[] => stages.map((s) => `status:${s}`);

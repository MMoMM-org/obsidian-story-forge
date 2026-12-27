/**
 * sceneStages — the scene status vocabulary the management views follow (spec 020).
 *
 * One stage list per vault: the FileClass that claims the scene tag (else a scene's folder)
 * decides, through its `extends` chain and the editor's first-declaration rule, and the six
 * `_forge` stages stand in whenever it cannot. Raw FileClass frontmatter is never read here:
 * the chain comes from `resolveFileClassChain` as `FileClassField`s (ADR-31 firewall).
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — ADR-1, ADR-5, Internal API Changes
 */

import { resolveFileClassChain } from "fileclass/fileClassReader";
import type { FieldType, FileClassField } from "fileclass/fileClassTypes";
import type { Claim, FileClassSource } from "fileclass/fileClassVault";

/** The six `_forge` stages, in order: the fallback list (schema/scene.json). */
export const FORGE_STAGES: readonly string[] = Object.freeze(["idea", "outline", "draft", "revised", "done", "final"]);

export type StageSource =
	| {
			kind: "fileclass";
			/** The chain link that declares `status`. */
			name: string;
			path: string;
			claimedBy: "tag" | "folder";
			/** The claiming FileClass (the chain's start). */
			claimant: string;
			/** Other claimants of the same kind, by path. */
			alsoClaimedBy: readonly string[];
			/** The scene tag the claim was looked up for (the Settings source line names it). */
			sceneTag: string;
	  }
	| { kind: "builtin"; reason: "no-fileclass"; sceneTag: string }
	| { kind: "builtin"; reason: "no-status-values"; name: string; path: string }
	| { kind: "builtin"; reason: "unreadable-values-source"; name: string; path: string; valuesSource: string };

export interface SceneStages {
	/** Ordered, trimmed, empty entries dropped, de-duplicated (first occurrence wins); never empty. */
	stages: readonly string[];
	source: StageSource;
}

export type StageFileClasses = Pick<FileClassSource, "lookup" | "claimants" | "pathOf">;

const STATUS = "status";
const LIST_TYPES: ReadonlySet<FieldType> = new Set<FieldType>(["Select", "Cycle", "Multi"]);
const FIXED_LIST_SOURCE = "ValuesList";

/**
 * The scene stage list (ADR-1):
 * 1. claimant = claimants(sceneTag, scenePaths).byTag[0] ?? .byFolder[0]; none → FORGE_STAGES, no-fileclass.
 * 2. chain = resolveFileClassChain(claimant.name); the first field named "status", base first, decides
 *    (the editor's first-declaration rule, fieldModel.ts).
 * 3. In this order: valuesSource present and not "ValuesList" → FORGE_STAGES, unreadable-values-source;
 *    no status declaration, not Select / Cycle / Multi, or no values → FORGE_STAGES, no-status-values
 *    (name/path of the declaring link, or of the claimant when no link declares status).
 * 4. Values: trim, drop "", dedupe; nothing left → FORGE_STAGES, no-status-values.
 * Never throws.
 */
export function sceneStages(
	fileClasses: StageFileClasses | null,
	sceneTag: string,
	scenePaths: () => readonly string[],
): SceneStages {
	if (fileClasses === null) return builtinNoFileClass(sceneTag);

	const { byTag, byFolder } = fileClasses.claimants(sceneTag, scenePaths);
	const claimedBy = byTag.length > 0 ? "tag" : "folder";
	const claims: readonly Claim[] = claimedBy === "tag" ? byTag : byFolder;
	const claimant = claims[0];
	if (claimant === undefined) return builtinNoFileClass(sceneTag);

	const declaration = firstStatusDeclaration(claimant.name, fileClasses);
	const name = declaration?.link ?? claimant.name;
	const path = fileClasses.pathOf(name) ?? claimant.path;
	const field = declaration?.field;

	if (field?.valuesSource !== undefined && field.valuesSource !== FIXED_LIST_SOURCE) {
		return {
			stages: FORGE_STAGES,
			source: { kind: "builtin", reason: "unreadable-values-source", name, path, valuesSource: field.valuesSource },
		};
	}
	const stages = field !== undefined && LIST_TYPES.has(field.type) ? cleanStages(field.values ?? []) : [];
	if (stages.length === 0) {
		return { stages: FORGE_STAGES, source: { kind: "builtin", reason: "no-status-values", name, path } };
	}
	return {
		stages,
		source: {
			kind: "fileclass",
			name,
			path,
			claimedBy,
			claimant: claimant.name,
			alsoClaimedBy: claims.slice(1).map((claim) => claim.name),
			sceneTag,
		},
	};
}

export interface WrittenStages {
	threshold: string;
	written: ReadonlySet<string>;
	/** writtenFrom !== null && !stages.includes(writtenFrom). Never true for null. */
	fellBack: boolean;
	/** Which default rule picked the threshold when writtenFrom did not: "revised" or "last". */
	rule: "chosen" | "revised" | "last";
}

/**
 * The stages that count as written (ADR-5): the threshold and every later stage in `stages`.
 * Threshold = `writtenFrom` when it is in `stages`; else "revised" when present; else the last stage.
 * `stages` is a `SceneStages.stages` list, so never empty.
 */
export function writtenStages(stages: readonly string[], writtenFrom: string | null): WrittenStages {
	const chosen = writtenFrom !== null && stages.includes(writtenFrom);
	const fellBack = writtenFrom !== null && !chosen;
	let rule: WrittenStages["rule"];
	let index: number;
	if (chosen) {
		rule = "chosen";
		index = stages.indexOf(writtenFrom);
	} else if (stages.includes("revised")) {
		rule = "revised";
		index = stages.indexOf("revised");
	} else {
		rule = "last";
		index = stages.length - 1;
	}
	const written = stages.slice(index);
	return { threshold: written[0] ?? "", written: new Set(written), fellBack, rule };
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function builtinNoFileClass(sceneTag: string): SceneStages {
	return { stages: FORGE_STAGES, source: { kind: "builtin", reason: "no-fileclass", sceneTag } };
}

/** The first `status` field along the chain, base first, and the link that declares it. */
function firstStatusDeclaration(
	claimantName: string,
	fileClasses: StageFileClasses,
): { link: string; field: FileClassField } | undefined {
	for (const link of resolveFileClassChain(claimantName, fileClasses.lookup)) {
		const field = link.fields.find((candidate) => candidate.name === STATUS);
		if (field !== undefined) return { link: link.name, field };
	}
	return undefined;
}

/** Trim, drop empty entries, de-duplicate (first occurrence wins). */
function cleanStages(values: readonly string[]): string[] {
	const stages: string[] = [];
	for (const value of values) {
		const stage = value.trim();
		if (stage !== "" && !stages.includes(stage)) stages.push(stage);
	}
	return stages;
}

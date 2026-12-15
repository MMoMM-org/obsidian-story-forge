/**
 * linkCandidates — which notes a relation field offers, and how a pick is stored.
 *
 * Candidates are the vault's Markdown files in folder scope, of one of the field's
 * target kinds (any kind when it has none), minus the notes the field already holds
 * and the note being edited (no field in the schema means a self-link; typing the
 * name still adds one, #104), fuzzy-matched on the basename. The folder scope is a getter read on every query,
 * so a settings change applies on the next keystroke. A pick is stored as
 * `[[fileToLinktext(file, sourcePath, true)]]` — the shortest unambiguous link.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — Example: Candidate selection, ADR-3, ADR-5
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F2 AC-1..AC-6, AC-9
 */

import { prepareFuzzySearch, type App, type TFile } from "obsidian";
import type { ScopingService } from "../scoping/ScopingService";
import { inFolderScope, type FolderScope } from "../scoping/folderScope";
import { wikilinkTarget } from "./wikilinkText";

export interface LinkCandidateSource {
	/** Files matching `query`, of `targets` kinds (any kind when undefined), in folder scope, minus `held` and `sourcePath`. */
	candidates(query: string, targets: readonly string[] | undefined, held: readonly string[], sourcePath: string): TFile[];
	/** `[[shortest unambiguous link text]]` for `file` as seen from `sourcePath`. */
	linkTo(file: TFile, sourcePath: string): string;
	/** Whether `raw` resolves to an existing note from `sourcePath`. */
	resolves(raw: string, sourcePath: string): boolean;
}

const DEFAULT_LIMIT = 50;

export function createLinkCandidateSource(
	app: App,
	scoping: Pick<ScopingService, "classify">,
	folderScope: () => FolderScope,
	limit: number = DEFAULT_LIMIT,
): LinkCandidateSource {
	/** The note a stored value points at: a wikilink's target, or bare text as a link path. */
	const resolve = (raw: string, sourcePath: string): TFile | null =>
		app.metadataCache.getFirstLinkpathDest(wikilinkTarget(raw) ?? raw.trim(), sourcePath);

	return {
		candidates(query, targets, held, sourcePath) {
			const heldPaths = new Set(held.map((raw) => resolve(raw, sourcePath)?.path).filter(Boolean));
			const needle = query.trim();
			const match = prepareFuzzySearch(needle);
			const scope = folderScope();
			return app.vault
				.getMarkdownFiles()
				.filter((file) => inFolderScope(file.path, scope))
				.filter((file) => targets === undefined || targets.includes(scoping.classify(file)))
				.filter((file) => file.path !== sourcePath && !heldPaths.has(file.path))
				.map((file) => ({ file, score: needle === "" ? 0 : match(file.basename)?.score ?? null }))
				.filter((hit): hit is { file: TFile; score: number } => hit.score !== null)
				.sort((a, b) => b.score - a.score || a.file.basename.localeCompare(b.file.basename))
				.slice(0, limit)
				.map((hit) => hit.file);
		},

		linkTo(file, sourcePath) {
			return `[[${app.metadataCache.fileToLinktext(file, sourcePath, true)}]]`;
		},

		resolves(raw, sourcePath) {
			return resolve(raw, sourcePath) !== null;
		},
	};
}

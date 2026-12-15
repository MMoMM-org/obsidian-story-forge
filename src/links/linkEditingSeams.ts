/**
 * linkEditingSeams — the host side of a relation field's link editing (spec 017).
 *
 * `src/editor/*` stays vault-free: its chip rows take completion and resolution as
 * `LinkEditingSeams`. This factory is the one place that builds them from a
 * `LinkCandidateSource`, so the Anvil and the Workbench wire the same thing: the
 * popover from `attachLinkSuggest`, links written and resolved as seen from the
 * note being edited (`sourcePath`), and a multi-kind row labelled with the note's
 * kind as the scoping service classifies it (P1). `viewLinkEditing` is how a view
 * holds it: one candidate source over live getters, seams per note drawn.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — Runtime View, ADR-2, ADR-5
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K7, P1, P4
 */

import type { App, TFile } from "obsidian";
import type { LinkEditingSeams } from "../editor/chipEditor";
import type { ScopingService } from "../scoping/ScopingService";
import type { FolderScope } from "../scoping/folderScope";
import { createLinkCandidateSource, type LinkCandidateSource } from "./linkCandidates";
import { attachLinkSuggest } from "./linkSuggest";

/** The link seams for one note's editor: `sourcePath` is the note being edited. */
export function createLinkEditingSeams(
	app: App,
	source: LinkCandidateSource,
	scoping: Pick<ScopingService, "classify">,
	sourcePath: string,
): LinkEditingSeams {
	const kindOf = (file: TFile): string | null => {
		const kind = scoping.classify(file);
		return kind === "unknown" ? null : kind;
	};
	return {
		attachSuggest: (input, ctx) => attachLinkSuggest(app, input, { source, sourcePath, kindOf, ...ctx }),
		resolves: (raw) => source.resolves(raw, sourcePath),
	};
}

/**
 * One view's link editing (Anvil, Workbench): a single `LinkCandidateSource` reading
 * the folder scope through `folderScope` on every query, and the seams for the note
 * being edited, built per render with its path.
 */
export function viewLinkEditing(
	app: App,
	scoping: Pick<ScopingService, "classify">,
	folderScope: () => FolderScope,
): (sourcePath: string) => LinkEditingSeams {
	const source = createLinkCandidateSource(app, scoping, folderScope);
	return (sourcePath) => createLinkEditingSeams(app, source, scoping, sourcePath);
}

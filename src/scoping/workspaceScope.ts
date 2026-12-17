/**
 * workspaceScope — the M5 scope seam (ADR-4).
 *
 * Derives, from the active note, the workspace scope ({book|plotline|none}) and the set
 * of in-scope scene notes. Reuses ScopingService (classification + resolve/backlinks)
 * rather than re-implementing the reverse-lookup: a book/plotline's scenes are its typed
 * backlinks; a scene scopes to its book; anything else falls back to whole-vault scenes.
 *
 * Also exports `resolveEntityScope` (spec 019 ADR-6): ALL notes of one entity kind in scope,
 * resolved as Link objects — the Board's character / location columns — and
 * `resolvePlotlineScope`, its plotline case, for the Plotgrid read-only view.
 *
 * Structure-agnostic (CON-7): scenes are INCLUDED by kind (tag/type), and membership by
 * folder is decided by the caller-supplied `FolderScope` via `inFolderScope` only (spec 015):
 * a note must lie under an included folder (none = whole vault) and under no excluded one,
 * so template/meta notes never surface. Both public functions take the scope as a
 * parameter (defaulting to `DEFAULT_FOLDER_SCOPE`) rather than reading `PluginSettings`
 * directly — this module stays a pure scope helper, testable without a plugin
 * instance; callers (AnvilView, SidebarView) thread the live setting through.
 * The entity tags arrive the same way (spec 011, T3.2): a getter the callers feed from
 * the plugin's tag registry, so scenes and plotlines are picked by the configured tags.
 *
 * @ref docs/XDD/specs/006-declarative-views/solution.md — ADR-1, ADR-4
 * @ref docs/XDD/specs/008-codex-surface/plan/phase-3.md — T3.5
 * @ref PRD/F3
 * @ref docs/XDD/specs/015-folder-scope/plan/phase-2.md — T2.1
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-1.md — T1.5
 */

import { TFile, type App } from "obsidian";
import { ScopingService } from "./ScopingService";
import type { Link } from "../workspace/workspaceModel";
import { DEFAULT_EXCLUDED_FOLDERS } from "../types/index";
import { inFolderScope, type FolderScope } from "./folderScope";
import type { EntityTags } from "../tags/entityTags";

export type WorkspaceScope =
	| { kind: "book"; ref: TFile }
	| { kind: "plotline"; ref: TFile }
	| { kind: "none" };

export interface ResolvedScope {
	scope: WorkspaceScope;
	scenes: TFile[];
}

/** The scope a caller gets when it passes none: the whole vault minus the shipped excluded folders. */
export const DEFAULT_FOLDER_SCOPE: FolderScope = { included: [], excluded: DEFAULT_EXCLUDED_FOLDERS };

function uniqueByPath(files: TFile[]): TFile[] {
	const seen = new Set<string>();
	const out: TFile[] = [];
	for (const f of files) {
		if (seen.has(f.path)) continue;
		seen.add(f.path);
		out.push(f);
	}
	return out;
}

/** The entity kinds whose in-scope notes become columns (Plotgrid, Board — spec 019 ADR-6). */
export type ScopedEntityKind = "character" | "location" | "plotline";

/**
 * Gather ALL notes of `kind` in scope as Link objects, sorted by name. Each note has
 * `name = file.basename` and `path = file.path`. Notes outside `folderScope` (spec 015) are
 * left out; the kind comes from the configured entity tags (spec 011).
 *
 * The one in-scope rule for entity columns (spec 019 ADR-6): the Plotgrid's plotline columns
 * and the Board's character / location columns, so a column exists even when no scene
 * references the entity. Characters are vault-wide within the folder scope, not book-bound.
 */
export function resolveEntityScope(
	app: App,
	tags: () => Readonly<EntityTags>,
	folderScope: FolderScope,
	kind: ScopedEntityKind,
): Link[] {
	const scoping = new ScopingService(app, tags);
	return app.vault
		.getMarkdownFiles()
		.filter((f) => inFolderScope(f.path, folderScope) && scoping.classify(f) === kind)
		.map((f) => ({ name: f.basename, path: f.path }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Gather ALL plotline-type notes in scope as Link objects (for the Plotgrid read-only
 * coverage view): `resolveEntityScope(…, "plotline")` (spec 019 ADR-6).
 *
 * This is the persistent column set: the Plotgrid will never collapse even if no scene
 * references a given plotline, because columns come from this scope-wide list.
 *
 * @param tags - reads the entity tags in use (spec 011); classifies the plotlines.
 * @param folderScope - which folders are looked at (spec 015: the global FolderScope);
 *   defaults to DEFAULT_FOLDER_SCOPE so existing callers are unaffected.
 */
export function resolvePlotlineScope(
	app: App,
	tags: () => Readonly<EntityTags>,
	folderScope: FolderScope = DEFAULT_FOLDER_SCOPE,
): Link[] {
	return resolveEntityScope(app, tags, folderScope, "plotline");
}

/**
 * Resolve the active note to a workspace scope + its in-scope scene notes. Never throws.
 *
 * @param tags - reads the entity tags in use (spec 011); classifies the scenes and scope.
 * @param folderScope - which folders are looked at (spec 015: the global FolderScope);
 *   defaults to DEFAULT_FOLDER_SCOPE so existing callers are unaffected. Backlinked
 *   scenes outside it are dropped too, for book and plotline scopes alike.
 */
export function resolveWorkspaceScope(
	app: App,
	activeFile: TFile | null,
	tags: () => Readonly<EntityTags>,
	folderScope: FolderScope = DEFAULT_FOLDER_SCOPE,
): ResolvedScope {
	const scoping = new ScopingService(app, tags);
	const keep = (scenes: TFile[]): TFile[] =>
		uniqueByPath(scenes).filter((f) => inFolderScope(f.path, folderScope));

	const wholeVault = (): TFile[] =>
		keep(app.vault.getMarkdownFiles().filter((f) => scoping.classify(f) === "scene"));

	const scenesLinking = (ref: TFile, field: string): TFile[] =>
		keep(
			scoping
				.resolve(ref)
				.backlinks.filter((b) => b.kind === "scene" && b.field === field)
				.map((b) => b.file),
		);

	const none = (): ResolvedScope => ({ scope: { kind: "none" }, scenes: wholeVault() });

	if (!activeFile) return none();

	const ctx = scoping.resolve(activeFile);
	switch (ctx.activeKind) {
		case "book":
			return { scope: { kind: "book", ref: activeFile }, scenes: scenesLinking(activeFile, "book") };
		case "plotline":
			return {
				scope: { kind: "plotline", ref: activeFile },
				scenes: scenesLinking(activeFile, "plotlines"),
			};
		case "scene": {
			const bookLink = ctx.entities.find((e) => e.field === "book" && e.unresolved !== true);
			if (bookLink) {
				return { scope: { kind: "book", ref: bookLink.file }, scenes: scenesLinking(bookLink.file, "book") };
			}
			return none();
		}
		default:
			return none();
	}
}

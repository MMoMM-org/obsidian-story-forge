/**
 * folderScope.ts — which notes Story Forge looks at (spec 015).
 *
 * A note is in scope when it lies under some included folder (or included is empty,
 * meaning the whole vault) and under no excluded folder. "Under" is a path-segment
 * prefix match: `Novels/Ash` does not contain `Novels/Ashfall/x.md`.
 *
 * @ref docs/XDD/specs/015-folder-scope/solution.md (Internal API, Implementation Examples)
 */

/**
 * The folder lists that decide scope. Contract: both lists are already normalised with
 * `normalizeFolderList`; `inFolderScope` and `folderScopeFilterItems` rely on that and do
 * not normalise again. Build one from settings with `globalFolderScope`.
 */
export type FolderScope = {
	readonly included: readonly string[];
	readonly excluded: readonly string[];
};

/** Trim, strip leading/trailing `/`, drop blanks, dedupe keeping first-occurrence order. */
export function normalizeFolderList(raw: readonly string[]): string[] {
	const cleaned = raw.map((entry) => entry.trim().replace(/^\/+|\/+$/g, "")).filter((entry) => entry !== "");
	return [...new Set(cleaned)];
}

/** The settings members a global `FolderScope` is built from. */
export type FolderScopeSettings = {
	readonly includedFolders: readonly string[];
	readonly excludedFolders: readonly string[];
};

/** The global `FolderScope` of the settings, with both lists normalised (fresh arrays). */
export function globalFolderScope(settings: FolderScopeSettings): FolderScope {
	return {
		included: normalizeFolderList(settings.includedFolders),
		excluded: normalizeFolderList(settings.excludedFolders),
	};
}

/** `(included empty || under some included) && not under any excluded`. */
export function inFolderScope(path: string, scope: FolderScope): boolean {
	const under = (dir: string): boolean => path === dir || path.startsWith(`${dir}/`);
	const included = scope.included.length === 0 || scope.included.some(under);
	return included && !scope.excluded.some(under);
}

/** Order-sensitive list equality after normalisation. */
export function sameFolderScope(a: FolderScope, b: FolderScope): boolean {
	return sameList(a.included, b.included) && sameList(a.excluded, b.excluded);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
	const left = normalizeFolderList(a);
	const right = normalizeFolderList(b);
	return left.length === right.length && left.every((entry, i) => entry === right[i]);
}

/**
 * YAML lines (without indent) for a Bases `and:` filter list: an `or:` block over the
 * included folders, then a `not:` block over the excluded ones; `[]` when both are empty.
 * Each expression is a single-quoted YAML scalar around a JSON string literal, so spaces,
 * `:`, `#`, quotes and backslashes in folder names survive.
 */
export function folderScopeFilterItems(scope: FolderScope): string[] {
	return [...filterBlock("or", scope.included), ...filterBlock("not", scope.excluded)];
}

function filterBlock(key: "or" | "not", folders: readonly string[]): string[] {
	if (folders.length === 0) return [];
	return [`- ${key}:`, ...folders.map((folder) => `    - ${inFolderScalar(folder)}`)];
}

function inFolderScalar(folder: string): string {
	const expression = `file.inFolder(${JSON.stringify(folder)})`;
	return `'${expression.replace(/'/g, "''")}'`;
}

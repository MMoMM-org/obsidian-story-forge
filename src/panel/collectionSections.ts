/**
 * collectionSections — the Workbench Codex tab's sections, one per built-in collection (spec 008
 * T7.1d3; mockups-library.html L7a, P6, D3).
 *
 * A note's links into the four built-in collections are regrouped by the collection their target
 * belongs to, in Library order, with the relation key on the right. A note linked through several
 * fields is one row listing every key, in link order (#67); the section counts notes, not links. A collection whose Workbench
 * switch is off has no section, and its links are shown nowhere else: that is what the switch is
 * for. A link whose target belongs to no built-in stays wherever its panel drew it before.
 *
 * Membership is the Library's own rule (`resolveCollection`, case-insensitive): the collection's tag (for a
 * built-in, its kind's entity tag), inside the collection's folder scope (Scope's Included folders, the collection's
 * Excluded folders in force; spec 015). The panel renderers stay
 * pure; they are handed `PanelCollections` and never see the vault.
 */

import { getAllTags, type App, type TFile } from "obsidian";
import { resolveCollection } from "codex/collectionResolver";
import { normalizeTag } from "codex/noteIndex";
import { collectionFolderScope, type LibraryCollection } from "library/collectionStore";
import { linkRow, section } from "panel/components";
import type { ResolvedEntity } from "scoping/NoteContext";

/** What a renderer needs to group links by collection. */
export interface PanelCollections {
	/** The built-ins with Workbench on, in Library order. A section is drawn only when it has entries. */
	readonly sections: ReadonlyArray<{ readonly id: string; readonly label: string }>;
	/** The built-in a note belongs to (on or off), or `null` when none claims it. */
	readonly collectionOf: (file: TFile) => string | null;
}

/** A link a section may list, with the relation key drawn on the right. */
export interface SectionCandidate {
	readonly entity: ResolvedEntity;
	readonly key: string;
}

type BuiltInRow = Pick<LibraryCollection, "id" | "label" | "tag" | "includedFolders" | "excludedFolders" | "effective" | "provenance">;

function tagsOf(app: App, file: TFile): string[] {
	const cache = app.metadataCache.getFileCache(file);
	return cache ? (getAllTags(cache) ?? []).map(normalizeTag) : [];
}

/** Does `row` hold the one-note index? A misconfigured row (no tag) holds nothing. */
function claims(row: BuiltInRow, index: Array<{ path: string; tags: string[] }>): boolean {
	const found = resolveCollection(row.id, { [row.id]: { tag: row.tag } }, { folderScope: collectionFolderScope(row) }, index);
	return found.status === "resolved" && found.notes.length > 0;
}

/** Build the sections from the Library's rows (only built-ins count), against `app`'s tags. */
export function buildPanelCollections(app: App, rows: readonly BuiltInRow[]): PanelCollections {
	const builtIns = rows.filter((r) => r.provenance === "built-in");
	return {
		sections: builtIns.filter((r) => r.effective.workbench).map((r) => ({ id: r.id, label: r.label })),
		collectionOf: (file) => {
			const index = [{ path: file.path, tags: tagsOf(app, file) }];
			return builtIns.find((r) => claims(r, index))?.id ?? null;
		},
	};
}

/** A drawn row: one note and every key that links it, in link order. */
interface SectionRow {
	readonly entity: ResolvedEntity;
	readonly keys: string[];
}

/**
 * One row per note: a further link to a note already listed adds its key, unless that key is
 * already there (a note both linked to and linking back with one key is listed once).
 */
function withRow(rows: SectionRow[], next: SectionCandidate): SectionRow[] {
	const row = rows.find((r) => r.entity.file.path === next.entity.file.path);
	if (row === undefined) return [...rows, { entity: next.entity, keys: [next.key] }];
	if (!row.keys.includes(next.key)) row.keys.push(next.key);
	return rows;
}

function drawSection(el: HTMLElement, label: string, rows: readonly SectionRow[]): void {
	const { bodyEl } = section(el, label, { count: rows.length });
	for (const { entity, keys } of rows) {
		linkRow(bodyEl, entity.file.basename, { tag: keys.join(" · "), path: entity.file.path });
	}
}

/**
 * Draw one section per Workbench-on built-in that has entries (none when empty: P6).
 * Returns the candidates no built-in claims, for the caller to place as before.
 */
export function renderCollectionSections(
	el: HTMLElement,
	candidates: readonly SectionCandidate[],
	collections: PanelCollections,
): SectionCandidate[] {
	const unclaimed: SectionCandidate[] = [];
	const byCollection = new Map<string, SectionRow[]>();
	for (const candidate of candidates) {
		const id = collections.collectionOf(candidate.entity.file);
		if (id === null) unclaimed.push(candidate);
		else byCollection.set(id, withRow(byCollection.get(id) ?? [], candidate));
	}
	for (const { id, label } of collections.sections) {
		const rows = byCollection.get(id) ?? [];
		if (rows.length > 0) drawSection(el, label, rows);
	}
	return unclaimed;
}

/**
 * A panel's one call (T7.1d3): draw the sections for the links it holds to built-in collections and
 * learn which entities stay in the panel's own sections. Without a Library every entity stays and
 * nothing is drawn. An unresolved link has no target to belong to, so it always stays.
 */
export function claimLinks(
	el: HTMLElement,
	candidates: readonly SectionCandidate[],
	collections: PanelCollections | undefined,
): (entity: ResolvedEntity) => boolean {
	if (!collections) return () => true;
	const real = candidates.filter((c) => !c.entity.unresolved);
	renderCollectionSections(el, real, collections);
	const claimed = new Set(candidates.map((c) => c.entity).filter((e) => isClaimedByCollection(collections, e)));
	return (entity) => !claimed.has(entity);
}

/**
 * The claim rule `claimLinks` applies, for a drawer that must leave out what the collection
 * sections list without drawing them again: a resolved link whose target a built-in claims.
 */
export function isClaimedByCollection(collections: PanelCollections, entity: ResolvedEntity): boolean {
	return !entity.unresolved && collections.collectionOf(entity.file) !== null;
}

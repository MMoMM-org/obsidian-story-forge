/**
 * planTagChange — the snapshot of what a tag change would do, for the tag change dialog
 * (spec 011, SDD Primary Flow step 4; PRD F3-AC1, F3-AC6, F7-AC1, F7-AC2).
 *
 * Reads only, writes nothing. Four parts:
 * - notes: `findTagOccurrences` over the vault's Markdown files and the metadata cache, leaving
 *   out the files of artifact and catalog records (those follow the tag through their own plans);
 * - story files: `planSetup` with the new tags, kept to the `retag` / `skip-edited` items whose
 *   `tagChanges` include this kind (a file pending a retag for another kind is not this change's);
 * - catalog: `CatalogService.planReresolve` with the new tags and the folder scope in force;
 *   unlike story files it is not filtered to this change, so it also lists installs pending only
 *   because the folder scope drifted. Harmless: every write is checksum-gated and re-validated;
 * - own collections: imported collection records (no catalog install) whose source file names the
 *   old tag or a child of it, case-insensitively and at tag boundaries, so a tag that only starts
 *   with the old tag's text (`<old>s`) does not name it.
 *
 * @ref spec 011 SDD/Interface Specifications — TagChangePlan
 * @ref spec 011 SDD/Runtime View — Primary Flow step 4
 */

import { normalizePath, type App, type TFile } from "obsidian";
import { planSetup } from "../artifacts/planSetup";
import { ARTIFACT_SETS, type ArtifactFileRead, type ArtifactRecord, type ArtifactFolders, type ArtifactIndex, type ArtifactRecords, type PlanItem } from "../artifacts/artifactTypes";
import type { InstallParams } from "../artifacts/resolvePlaceholders";
import type { CatalogRetagItem } from "../catalog/CatalogService";
import type { FolderScope } from "../scoping/folderScope";
import { recordLabel } from "../library/collectionStore";
import type { ViewRecord } from "../store/types";
import { readExisting } from "../vault/managedFileWriter";
import type { EntityTags, TaggedEntityKind } from "./entityTags";
import { findTagOccurrences, type NoteTagOccurrences } from "./findTagOccurrences";

/** A story file the change rewrites (`retag`) or keeps because it was edited (`skip-edited`). */
export interface StoryFileRetag {
	readonly id: string;
	readonly path: string;
	readonly action: "retag" | "skip-edited";
	/** The plan item itself, for `executePlan` and the dialog's "still uses" note. */
	readonly item: PlanItem;
}

/** One of the writer's own collections that still selects the old tag (PRD F7). */
export interface OwnCollectionHit {
	readonly viewId: string;
	/** The Library label: the record's name, else the file's basename. */
	readonly name: string;
	readonly path: string;
	readonly engine: ViewRecord["engine"];
}

/** What a change of `kind`'s tag from `from` to `to` would touch, as the vault is now. */
export interface TagChangePlan {
	readonly kind: TaggedEntityKind;
	readonly from: string;
	readonly to: string;
	readonly notes: readonly NoteTagOccurrences[];
	readonly noteCount: number;
	readonly childCount: number;
	readonly mergeCount: number;
	readonly storyFiles: readonly StoryFileRetag[];
	readonly catalog: readonly CatalogRetagItem[];
	readonly ownCollections: readonly OwnCollectionHit[];
	/**
	 * True when the setting already uses `to` (mockup D2, **Rename them…**): the change renames the
	 * notes still carrying `from` and rewrites what still uses it, and saves no setting.
	 */
	readonly remaining?: true;
}

/** How a plan is read: `remaining` plans the notes still on `from` once the setting uses `to`. */
export interface TagChangePlanOptions {
	readonly remaining?: boolean;
}

export interface TagChangePlanDeps {
	/** The entity tags in force, before the change. */
	readonly tags: Readonly<EntityTags>;
	/** The current story-file folder settings. */
	readonly folders: ArtifactFolders;
	/** The folder scope in force (spec 015): catalog installs are re-resolved with it alongside the new tags. */
	readonly folderScope: FolderScope;
	readonly artifactIndex: ArtifactIndex;
	readonly artifactRecords: Readonly<ArtifactRecords>;
	/** The view store's records (`ViewStore.getViews`). */
	readonly views: () => Promise<Record<string, ViewRecord>>;
	readonly catalog: { planReresolve(params: InstallParams): Promise<CatalogRetagItem[]> };
}

const READ_PREFIX = "Tag change";

/** Whether `rec` is a catalog install rather than something the writer brought in. */
const isCatalogInstall = (rec: ViewRecord): boolean => rec.provenance === "curated" || rec.catalogId !== undefined;

/** The files Story Forge manages: never scanned as notes (here and in the "still carry" count). */
export function managedPaths(records: Readonly<Record<string, Pick<ArtifactRecord, "path">>>, views: Record<string, ViewRecord>): Set<string> {
	const paths = new Set(Object.values(records).map((r) => normalizePath(r.path)));
	for (const rec of Object.values(views)) {
		if (!isCatalogInstall(rec)) continue;
		paths.add(normalizePath(rec.source));
		if (rec.generated !== undefined) paths.add(normalizePath(rec.generated.filePath));
	}
	return paths;
}

async function readArtifact(app: App, path: string): Promise<ArtifactFileRead> {
	const found = await readExisting(app, path, READ_PREFIX);
	if ("refusal" in found) return { kind: "unreadable", reason: found.refusal };
	if ("absent" in found) return { kind: "absent" };
	return { kind: "content", text: found.content };
}

/** The story-file items this change of `kind` causes. */
async function planStoryFiles(app: App, kind: TaggedEntityKind, next: EntityTags, deps: TagChangePlanDeps): Promise<StoryFileRetag[]> {
	const values = { folders: { ...deps.folders }, tags: next };
	const items = await planSetup(deps.artifactIndex, { ...deps.artifactRecords }, (p) => readArtifact(app, p), values, ARTIFACT_SETS);
	const out: StoryFileRetag[] = [];
	for (const item of items) {
		if (item.action !== "retag" && item.action !== "skip-edited") continue;
		if (!(item.tagChanges ?? []).some((c) => c.kind === kind)) continue;
		out.push({ id: item.entry.id, path: item.path, action: item.action, item });
	}
	return out;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Matches `tag` or a child of it as a whole tag: not preceded by a tag character or `/`, and not
 * followed by a tag character (a following `/` is a child, which still selects through the tag).
 * It reads the query as plain text, so a bare single-segment tag (`hero`) also matches the plain
 * word in a query (`WHERE hero = true`). That over-reports, never under-reports: the dialog only
 * lists the collections for the writer to check and rewrites none of them.
 */
function tagNameRegExp(tag: string): RegExp {
	return new RegExp(`(?<![\\p{L}\\p{N}_\\-/])${escapeRegExp(tag)}(?![\\p{L}\\p{N}_\\-])`, "iu");
}

/** The source text of `rec`, or null when it is gone or unreadable. */
async function sourceText(app: App, rec: ViewRecord): Promise<string | null> {
	const found = await readExisting(app, rec.source, READ_PREFIX);
	if ("content" in found) return found.content;
	if ("refusal" in found) console.debug(`[StoryForge] ${found.refusal}`);
	return null;
}

/** Imported collections whose source names `from` (PRD F7), in record order; empty when none does. */
async function planOwnCollections(app: App, from: string, views: Record<string, ViewRecord>): Promise<OwnCollectionHit[]> {
	const pattern = tagNameRegExp(from);
	const own = Object.entries(views).filter(([, rec]) => rec.kind === "collection" && !isCatalogInstall(rec));
	const read = await Promise.all(own.map(async ([viewId, rec]) => ({ viewId, rec, text: await sourceText(app, rec) })));
	return read
		.filter(({ text }) => text !== null && pattern.test(text))
		.map(({ viewId, rec }) => ({ viewId, name: recordLabel(rec), path: rec.source, engine: rec.engine }));
}

/**
 * The plan for changing `kind`'s tag from `from` (its tag in force) to `to` (already validated
 * and normalised). Throws when `from` is not `kind`'s current tag: the plan would describe a
 * change that is not the one in force. With `remaining`, `to` must be the tag in force instead
 * and `from` a previous tag: the plan renames what still carries it.
 */
export async function planTagChange(
	app: App,
	kind: TaggedEntityKind,
	from: string,
	to: string,
	deps: TagChangePlanDeps,
	opts: TagChangePlanOptions = {},
): Promise<TagChangePlan> {
	const inForce = opts.remaining === true ? to : from;
	if (deps.tags[kind] !== inForce) {
		throw new Error(`[StoryForge] planTagChange: "${inForce}" is not the current ${kind} tag "${deps.tags[kind]}".`);
	}
	const next: EntityTags = { ...deps.tags, [kind]: to };
	const views = await deps.views();
	const excludedPaths = managedPaths(deps.artifactRecords, views);
	const cacheOf = (file: TFile) => app.metadataCache.getFileCache(file);
	const occurrences = findTagOccurrences(app.vault.getMarkdownFiles(), cacheOf, { from, to, excludedPaths });
	return {
		kind,
		from,
		to,
		...occurrences,
		storyFiles: await planStoryFiles(app, kind, next, deps),
		catalog: await deps.catalog.planReresolve({ tags: next, folders: deps.folderScope }),
		ownCollections: await planOwnCollections(app, from, views),
		...(opts.remaining === true ? { remaining: true as const } : {}),
	};
}

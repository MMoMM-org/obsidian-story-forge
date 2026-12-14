/**
 * artifactTypes.ts — types and the closed placeholder list for shipped vault
 * artifacts (FileClasses, Templates, Schema reference, Codex sections).
 *
 * Only relative imports: Node scripts load this file through jiti, where the
 * tsconfig `baseUrl` imports (e.g. "types") do not resolve.
 *
 * @ref SDD/Data model — ArtifactIndex
 * @ref SDD/ADR-38 (closed placeholder list)
 * @ref spec 011 SDD/ADR-58 (tag placeholders)
 */

import { KIND_ORDER, type EntityTags, type TaggedEntityKind } from "../tags/entityTags";

/** Folder placeholders: `{{sf:<folder>}}`, one per artifact set. */
export const FOLDER_PLACEHOLDERS = [
	"fileClassesFolder",
	"templatesFolder",
	"schemaFolder",
	"sectionsFolder",
] as const;

export type FolderPlaceholder = (typeof FOLDER_PLACEHOLDERS)[number];

/** Tag placeholders: `{{sf:tag.<kind>}}`, one per tag-carrying entity kind. */
export type TagPlaceholder = `tag.${TaggedEntityKind}`;

export const TAG_PLACEHOLDERS: readonly TagPlaceholder[] = Object.freeze(
	KIND_ORDER.map((kind): TagPlaceholder => `tag.${kind}`),
);

export type ArtifactPlaceholder = FolderPlaceholder | TagPlaceholder;

/** The closed list of placeholder names usable as `{{sf:<name>}}`. */
export const ARTIFACT_PLACEHOLDERS: readonly ArtifactPlaceholder[] = Object.freeze([
	...FOLDER_PLACEHOLDERS,
	...TAG_PLACEHOLDERS,
]);

/** Folder value for each folder placeholder. */
export type ArtifactFolders = Record<FolderPlaceholder, string>;

/**
 * Dev-vault defaults. `fileClassesFolder` equals DEFAULT_FILE_CLASSES_FOLDER in
 * src/types/index.ts (duplicated here to stay import-free; a test pins them). `sectionsFolder`
 * is the default of the sectionsFolder setting (spec 016, ADR-2).
 */
export const DEFAULT_ARTIFACT_FOLDERS: ArtifactFolders = {
	fileClassesFolder: "00 Meta/FileClasses",
	templatesFolder: "00 Meta/Templates",
	schemaFolder: "00 Meta/Schema",
	sectionsFolder: "00 Meta/Sections",
};

/** The folder values of `settings`, one per folder placeholder: what the planner resolves with. */
export function artifactFoldersOf(settings: Readonly<ArtifactFolders>): ArtifactFolders {
	const out = {} as ArtifactFolders;
	for (const name of FOLDER_PLACEHOLDERS) out[name] = settings[name];
	return out;
}

/**
 * Every artifact set, in setup order. `section` (spec 016, ADR-2): the shipped Codex section
 * views, from catalog/sections/.
 */
export const ARTIFACT_SETS = ["fileclasses", "templates", "schema", "section"] as const;

export type ArtifactSet = (typeof ARTIFACT_SETS)[number];

export interface ArtifactEntry {
	id: string;
	set: ArtifactSet;
	relPath: string;
	source: string;
	checksum: string;
	placeholders: ArtifactPlaceholder[];
}

export interface ArtifactIndex {
	version: "1";
	entries: ArtifactEntry[];
}

/**
 * What Story Forge wrote for one artifact id, kept in data.json "artifacts".
 * Operational state, not story data.
 *
 * @ref SDD/Data storage — artifact record
 */
export interface ArtifactRecord {
	/** Vault path written (normalised). */
	path: string;
	/** "sha256:…" of the unresolved source that was installed. */
	sourceChecksum: string;
	/** "sha256:…" of the resolved bytes actually written. */
	instanceChecksum: string;
	/** Folder values the placeholders were resolved with. */
	params: ArtifactFolders;
	/** Manifest version at write time (diagnostics only). */
	pluginVersion: string;
	/**
	 * The full tag map the placeholders were resolved with (spec 011, ADR-59). Absent on records
	 * written before spec 011: those read as DEFAULT_ENTITY_TAGS, the tags they were written with.
	 */
	tags: EntityTags;
}

/** Records keyed by artifact id. */
export type ArtifactRecords = Record<string, ArtifactRecord>;

/**
 * Planned action for one artifact. "refused" is an addition to the SDD union:
 * an index entry whose checksum does not match its source (fail closed). "retag" (spec 011,
 * ADR-59): source and file unchanged, but a tag the source uses differs from the record's.
 */
export type PlanAction =
	| "create"
	| "up-to-date"
	| "update"
	| "retag"
	| "skip-exists"
	| "skip-edited"
	| "missing"
	| "unreadable"
	| "refused";

/** A tag a story file uses whose setting changed since it was written (spec 011, ADR-59). */
export interface TagChange {
	kind: TaggedEntityKind;
	/** The tag the file was written with, without `#`. */
	from: string;
	/** The current tag, without `#`. */
	to: string;
}

/** An update or a retag: rewrites a file Story Forge wrote, at its record path. */
export const rewritesFile = (action: PlanAction): boolean => action === "update" || action === "retag";

/** @ref SDD/Application Data Models — PlanItem */
export interface PlanItem {
	entry: ArtifactEntry;
	/** Target vault path (the record's path when a record exists). */
	path: string;
	action: PlanAction;
	/**
	 * e.g. "setting now points to <folder>", a read failure, "checksum mismatch", or on a
	 * skip-edited item kept by a tag change "still uses #<old tag>".
	 */
	note?: string;
	/**
	 * retag, or skip-edited kept by a tag change: each changed tag the file uses, in kind order —
	 * the record's tag (`from`) and the current one (`to`).
	 */
	tagChanges?: readonly TagChange[];
	/**
	 * skip-exists only: the file's bytes equal the shipped copy resolved with the current folders and tags.
	 * Shown in the dialog's reason line; it never makes Story Forge claim the file (ADR-41).
	 */
	sameContent?: boolean;
}

/** Result of reading one vault path for planning. */
export type ArtifactFileRead =
	| { kind: "content"; text: string }
	| { kind: "absent" }
	| { kind: "unreadable"; reason: string };

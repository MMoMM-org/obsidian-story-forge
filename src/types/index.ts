import { BUILT_IN_COLLECTIONS } from "codex/builtinCollections";
import { DEFAULT_ARTIFACT_FOLDERS } from "artifacts/artifactTypes";
import { SCHEMA_KINDS, type SchemaKind } from "schema/generatedKinds";
import { normalizeFolderList } from "scoping/folderScope";
import { BOARD_GROUP_BY, type BoardGroupBy } from "workspace/boardGrouping";
import { isSwimlaneKey, type SwimlaneKey } from "workspace/workspaceModel";
import { LAYOUT_FIELDS, LAYOUT_VIEWS, type LayoutField, type LayoutView, type StoredLayout, type ViewLayouts } from "workspace/viewLayout";
import { normalizePreviousEntityTags, toEntityTagOverrides, type EntityTagOverrides, type PreviousEntityTags } from "tags/entityTagOverrides";

export interface PluginSettings {
	/** ADR-5: link-click action; modifier-click inverts. Default: "drill". */
	linkClickAction: "drill" | "open";
	/** A plain click on a Codex Card title opens the note in a new tab; off, it shows it in the editor pane. */
	cardTitleOpensNote: boolean;
	/**
	 * Vault folder where curated .base files are materialised on install.
	 * Default "00 Meta/Bases" (colocates with M3-seeded Canon.base/Manuscript.base).
	 * Falls back to the default when unset or empty.
	 * @ref SDD/ADR-5, SDD/Data Storage Changes — Settings.curatedBasesFolder
	 */
	curatedBasesFolder: string;
	/**
	 * Vault folder containing metadata-menu FileClass definitions (fc-*.md).
	 * Default "00 Meta/FileClasses". Falls back to the default when unset or empty.
	 * @ref SDD/Data Storage Changes — Settings.fileClassesFolder
	 */
	fileClassesFolder: string;
	/**
	 * Vault folder the shipped entity and scene Templates are written to.
	 * Default "00 Meta/Templates". Falls back to the default when unset or empty.
	 * @ref SDD/Data Storage Changes — Settings.templatesFolder
	 */
	templatesFolder: string;
	/**
	 * Vault folder the shipped Schema reference notes are written to.
	 * Default "00 Meta/Schema". Falls back to the default when unset or empty.
	 * @ref SDD/Data Storage Changes — Settings.schemaFolder
	 */
	schemaFolder: string;
	/**
	 * Folders a note must lie under to be in scope (spec 015). Default `[]`: the whole
	 * vault, which reproduces membership before spec 015 exactly. CON-7 as amended
	 * (2026-12-09): notes are selected by tag; folders may include and exclude but only
	 * narrow that selection, and no feature may require a folder layout. Normalised with
	 * `normalizeFolderList`; a malformed persisted value fails closed to `[]`.
	 * @ref docs/XDD/specs/015-folder-scope/solution.md — Data Storage Changes
	 */
	includedFolders: string[];
	/**
	 * Folders whose notes are excluded from every collection/scope resolution. CON-7 as
	 * amended (2026-12-09): folders only narrow the tag selection, together with
	 * `includedFolders`. Default ["00 Meta"]. Normalised with `normalizeFolderList`; falls
	 * back to the default when the persisted value is not an array of strings. An explicit
	 * empty array is a valid choice ("exclude nothing"), not malformed.
	 * @ref SDD/Data Storage Changes — Settings.excludedFolders
	 * @ref src/scoping/workspaceScope.ts — the consuming seam
	 */
	excludedFolders: string[];
	/**
	 * The editor pane's dock position (PRD/F5, ADR-33). Set manually by the user —
	 * never changed automatically (e.g. on window resize). Default "bottom".
	 * @ref SDD/Data Storage Changes — Settings.editorDock
	 */
	editorDock: "bottom" | "right";
	/**
	 * The Board's grouping per Anvil scope (spec 019, ADR-5), keyed by the AnvilView scope key
	 * (`"book:<path>"`, `"plotline:<path>"`, `"none"`). Operational state (CON-2), never written
	 * to a note. Status is the default and is never stored: choosing it deletes the scope's
	 * entry, and an absent scope reads as `"status"`. Default `{}`.
	 * @ref SDD/Data Storage Changes — boardGroupBy
	 */
	boardGroupBy: Record<string, BoardGroupBy>;
	/**
	 * The stage from which a scene counts as written (spec 020, ADR-5): a stage name of the
	 * scene FileClass's list. Operational state (CON-2), never written to a note. `null` (the
	 * default) means the default rule — `revised` if the list holds it, else the last stage.
	 * A stored name no longer in the list falls back the same way; `writtenStages()` decides.
	 * @ref SDD/Data Storage Changes — writtenFrom
	 */
	writtenFrom: string | null;
	/**
	 * The Timeline's swimlane key per Anvil scope (spec 020, ADR-6), keyed like `boardGroupBy`.
	 * Operational state (CON-2). An absent scope reads as `"plotline"`; choosing plotline
	 * deletes the scope's entry. Readers read own keys only. Default `{}`.
	 * @ref SDD/Data Storage Changes — timelineSwimlaneBy
	 */
	timelineSwimlaneBy: Record<string, SwimlaneKey>;
	/**
	 * What each workspace view shows (spec 021, ADR-2): view → Anvil scope key (as
	 * `boardGroupBy`) → grouping → `{ order, hidden, collapsed }`. Operational state (CON-2),
	 * never written to a note. A layout equal to the default is never stored; an absent entry
	 * reads as the default layout. `LAYOUT_FIELDS` limits the fields per (view, grouping), so
	 * Status never stores an order. Readers read own keys only. Default `{}`.
	 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Data Storage Changes
	 */
	viewLayouts: ViewLayouts;
	/**
	 * The Card a collection is rendered with (T4.4), keyed by collection id. Operational
	 * state (CON-2) — which Card draws a collection's entries, never story data, and never
	 * written to a note. Default `{}`: every collection renders the registry default
	 * (Hero) until the user picks one. A collection id absent from this record, or one
	 * whose Card id no longer resolves (a removed Card), degrades to the registry default
	 * rather than throwing (`CardRegistry.resolve`, `cardRegistry.ts`).
	 * @ref SDD/Data Storage Changes — Settings.cardByCollection
	 */
	cardByCollection: Record<string, string>;
	/**
	 * Ids of one-time hints the user has dismissed (T4.6, ADR-36), e.g.
	 * `"bases-disabled"`. Operational state (CON-2) — never story data, never
	 * written to a note. Dismissal is permanent: once an id is present here it
	 * stays hidden across every future render and every reload. Default `[]`:
	 * every eligible hint shows until explicitly dismissed.
	 * @ref SDD/Data Storage Changes — Settings.dismissedHints
	 * @ref SDD/ADR-36 — core may be suggested once; community never
	 */
	dismissedHints: string[];
	/**
	 * Keep the undo history across restarts (spec 009, ADR-48). The history file holds
	 * copies of frontmatter values; turning this off deletes it.
	 */
	keepUndoHistory: boolean;
	/**
	 * Per-built-in-collection state of the Library (spec 008 F7, P1/P10), keyed by the
	 * built-in id (`character`, `location`, …). Operational state (CON-2). Every member is
	 * optional: an absent id or member means "the shipped default" (enabled, shown on both
	 * surfaces, excluded folders same as Scope). The switch values are kept while `enabled`
	 * is false. A built-in's tag is its kind's entity tag, never stored here (spec 011, ADR-56).
	 */
	builtInCollections: Record<string, BuiltInCollectionOverride>;
	/**
	 * The entity tags the user changed (spec 011, ADR-55), keyed by kind, without a leading
	 * `#`. Partial: an absent kind means its shipped default, and a default is never written
	 * here. Read through `EntityTagRegistry`, which derives the full seven-kind map.
	 */
	entityTags: EntityTagOverrides;
	/**
	 * The tag each kind had before its last change (spec 011 T8.4, mockup E1b): what the Entity
	 * tags row counts as "still carry" and offers to rename. Operational state, written on every
	 * registry change; it survives a restart and an interrupted rename.
	 */
	previousEntityTags: PreviousEntityTags;
	/**
	 * Ids of built-in Cards the user disabled (F7). Hero is the fallback Card and is never
	 * honoured here (P19). Default `[]`: every Card is available.
	 */
	disabledCards: string[];
	/**
	 * How many legacy Dataview views the Library migration moved into collections and has
	 * not yet announced (D2, P13). The notice shows while this is above zero and
	 * `LIBRARY_MIGRATED_HINT_ID` is not in `dismissedHints`. Default `0`.
	 */
	libraryMigratedCount: number;
	/**
	 * Vault folder the section artifacts are written to (spec 016). Default
	 * `DEFAULT_SECTIONS_FOLDER`; normalised like the other artifact folders.
	 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Data Storage Changes
	 */
	sectionsFolder: string;
	/**
	 * Per-kind Codex section order and the sections switched off (spec 016, ADR-4: the only
	 * on/off switch for sections). Operational state. Partial: an absent kind means the default
	 * order with every section on. Ids are only shape-checked here; the section planner drops
	 * unknown ids and appends missing ones.
	 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Data Storage Changes
	 */
	codexSections: CodexSections;
}

/** One kind's stored section layout: ids in display order, and ids not drawn in any form. */
export interface CodexSectionsEntry {
	order: string[];
	off: string[];
}

/** `codexSections`, keyed by schema kind. */
export type CodexSections = Partial<Record<SchemaKind, CodexSectionsEntry>>;

/** What the user changed on one built-in collection; absent members mean the default. */
export interface BuiltInCollectionOverride {
	enabled?: boolean;
	anvil?: boolean;
	workbench?: boolean;
	/** Own excluded-folder list; absent means "same as Scope" (P10). */
	excludedFolders?: string[];
}

/** `dismissedHints` id for the one-time "your views are now collections" line (P13). */
export const LIBRARY_MIGRATED_HINT_ID = "library-migrated";

/**
 * Shipped default for `fileClassesFolder`. Exported for tests that build a
 * FileClass cache over the shipped folder; two copies of a path string is
 * exactly how they drift.
 */
export const DEFAULT_FILE_CLASSES_FOLDER = "00 Meta/FileClasses";
/** Shipped default for `sectionsFolder` (spec 016, mockup P4). */
export const DEFAULT_SECTIONS_FOLDER = DEFAULT_ARTIFACT_FOLDERS.sectionsFolder;
const DEFAULT_EDITOR_DOCK: PluginSettings["editorDock"] = "bottom";

/**
 * Shipped default for `excludedFolders` (T3.5) — folders whose notes are kept out of
 * every collection/scope resolution (templates/meta). This file is the source of truth
 * (it defines `PluginSettings`); `src/scoping/workspaceScope.ts` re-exports this same
 * constant for its own callers, so the two stay identical by construction — exactly one
 * literal, imported by the other side.
 */
export const DEFAULT_EXCLUDED_FOLDERS: readonly string[] = ["00 Meta"];

export const DEFAULT_SETTINGS: PluginSettings = {
	linkClickAction: "drill",
	cardTitleOpensNote: true,
	curatedBasesFolder: "00 Meta/Bases",
	fileClassesFolder: DEFAULT_FILE_CLASSES_FOLDER,
	templatesFolder: DEFAULT_ARTIFACT_FOLDERS.templatesFolder,
	schemaFolder: DEFAULT_ARTIFACT_FOLDERS.schemaFolder,
	includedFolders: [],
	excludedFolders: [...DEFAULT_EXCLUDED_FOLDERS],
	editorDock: DEFAULT_EDITOR_DOCK,
	boardGroupBy: {},
	writtenFrom: null,
	timelineSwimlaneBy: {},
	viewLayouts: {},
	cardByCollection: {},
	dismissedHints: [],
	keepUndoHistory: true,
	builtInCollections: {},
	entityTags: {},
	previousEntityTags: {},
	disabledCards: [],
	libraryMigratedCount: 0,
	sectionsFolder: DEFAULT_SECTIONS_FOLDER,
	codexSections: {},
};

/** Type guard: returns true if `v` is a valid `linkClickAction` value. */
export function isLinkClickAction(v: unknown): v is PluginSettings["linkClickAction"] {
	return v === "drill" || v === "open";
}

/** Normalizer: returns `v` if it is a valid `linkClickAction`, otherwise `"drill"`. */
export function normalizeLinkClickAction(v: unknown): PluginSettings["linkClickAction"] {
	return isLinkClickAction(v) ? v : "drill";
}

/** Normalizer: only a real boolean is kept; anything else fails closed to the default (`true`). */
export function normalizeCardTitleOpensNote(v: unknown): boolean {
	return typeof v === "boolean" ? v : DEFAULT_SETTINGS.cardTitleOpensNote;
}

/** Type guard: returns true if `v` is a valid `editorDock` value. */
export function isEditorDock(v: unknown): v is PluginSettings["editorDock"] {
	return v === "bottom" || v === "right";
}

/** Normalizer: returns `v` if it is a valid `editorDock`, otherwise `"bottom"`. */
export function normalizeEditorDock(v: unknown): PluginSettings["editorDock"] {
	return isEditorDock(v) ? v : DEFAULT_EDITOR_DOCK;
}

/** Type guard: returns true if `v` is a valid folder list (`excludedFolders` / `includedFolders`): an array of strings. */
export function isFolderList(v: unknown): v is string[] {
	return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/**
 * Normalizer: returns `v` normalised with `normalizeFolderList` (spec 015) if it is a
 * valid excludedFolders array, otherwise a copy of the shipped default. A malformed value
 * (not an array, or an array containing a non-string) falls back; a legitimate empty array
 * ("exclude nothing") is NOT malformed and stays empty. Always returns a fresh array —
 * never the same reference as `DEFAULT_SETTINGS.excludedFolders` — so a future in-place
 * mutation (e.g. an "Add folder" button doing `.push()`) cannot corrupt the default.
 */
export function normalizeExcludedFolders(v: unknown): string[] {
	return isFolderList(v) ? normalizeFolderList(v) : [...DEFAULT_EXCLUDED_FOLDERS];
}

/**
 * Normalizer for `includedFolders` (spec 015): a valid array of strings goes through
 * `normalizeFolderList`; anything else fails closed to a fresh `[]` (the whole vault).
 */
export function normalizeIncludedFolders(v: unknown): string[] {
	return isFolderList(v) ? normalizeFolderList(v) : [];
}

/** Type guard: returns true if `v` is a valid `fileClassesFolder` value (a non-empty string). */
export function isFileClassesFolder(v: unknown): v is string {
	return typeof v === "string" && v.length > 0;
}

/**
 * Normalizer: returns `v` without trailing slashes if it is a non-empty string,
 * otherwise the shipped default. A setting of only slashes names no folder, so
 * it fails closed to the default as an empty one does.
 */
export function normalizeFileClassesFolder(v: unknown): string {
	if (!isFileClassesFolder(v)) return DEFAULT_FILE_CLASSES_FOLDER;
	const trimmed = v.replace(/\/+$/, "");
	return trimmed === "" ? DEFAULT_FILE_CLASSES_FOLDER : trimmed;
}

/**
 * Shared guard for the artifact folder settings: a non-blank string. The new keys reject
 * whitespace-only on purpose; `fileClassesFolder` predates that and still accepts it.
 */
function isFolderSetting(v: unknown): v is string {
	return typeof v === "string" && v.trim().length > 0;
}

/** Shared normalizer: trailing slashes stripped; unset, blank or slashes-only fails closed to `fallback`. */
function normalizeFolderSetting(v: unknown, fallback: string): string {
	if (!isFolderSetting(v)) return fallback;
	const trimmed = v.replace(/\/+$/, "");
	return trimmed.trim() === "" ? fallback : trimmed;
}

/** Type guard: returns true if `v` is a valid `templatesFolder` value (a non-blank string). */
export function isTemplatesFolder(v: unknown): v is string {
	return isFolderSetting(v);
}

/** Normalizer for `templatesFolder`; see `normalizeFolderSetting`. */
export function normalizeTemplatesFolder(v: unknown): string {
	return normalizeFolderSetting(v, DEFAULT_ARTIFACT_FOLDERS.templatesFolder);
}

/** Type guard: returns true if `v` is a valid `schemaFolder` value (a non-blank string). */
export function isSchemaFolder(v: unknown): v is string {
	return isFolderSetting(v);
}

/** Normalizer for `schemaFolder`; see `normalizeFolderSetting`. */
export function normalizeSchemaFolder(v: unknown): string {
	return normalizeFolderSetting(v, DEFAULT_ARTIFACT_FOLDERS.schemaFolder);
}

/** Normalizer for `sectionsFolder`; see `normalizeFolderSetting`. */
export function normalizeSectionsFolder(v: unknown): string {
	return normalizeFolderSetting(v, DEFAULT_SECTIONS_FOLDER);
}

/** Type guard: returns true if `v` is a valid `curatedBasesFolder` value (a non-empty string). */
export function isCuratedBasesFolder(v: unknown): v is string {
	return typeof v === "string" && v.length > 0;
}

/**
 * Normalizer: returns `v` if it is a non-empty string, otherwise the shipped default.
 * Mirrors the fallback `StoryForgePlugin._getCuratedBasesFolder()` already applied at
 * read time (main.ts) — normalizing here too means `settings.curatedBasesFolder` is a
 * valid string immediately after load, not just when read through that helper.
 */
export function normalizeCuratedBasesFolder(v: unknown): string {
	return isCuratedBasesFolder(v) ? v : DEFAULT_SETTINGS.curatedBasesFolder;
}

/** Type guard: true if `v` is a plain record of string → string (T4.4: cardByCollection). */
export function isCardByCollection(v: unknown): v is Record<string, string> {
	if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
	return Object.values(v as Record<string, unknown>).every((x) => typeof x === "string");
}

/**
 * Normalizer: returns a copy of `v` if it is a valid `cardByCollection` record, otherwise
 * `{}`. An empty record is not malformed — it is the shipped default ("nothing chosen
 * yet"). Always returns a fresh object, never the same reference across calls, matching
 * `normalizeExcludedFolders`'s discipline — a future in-place write (`onCardSelect`)
 * mutating the returned object must never corrupt `DEFAULT_SETTINGS.cardByCollection`.
 */
export function normalizeCardByCollection(v: unknown): Record<string, string> {
	return isCardByCollection(v) ? { ...v } : {};
}

/**
 * Normalizer for `boardGroupBy` (ADR-5): keeps the string-keyed entries whose value is one of
 * `BOARD_GROUP_BY` and drops the rest; a non-object fails closed to `{}`. Always a fresh object.
 */
export function normalizeBoardGroupBy(v: unknown): Record<string, BoardGroupBy> {
	if (v === null || typeof v !== "object" || Array.isArray(v)) return {};
	const valid = Object.entries(v).filter((e): e is [string, BoardGroupBy] => (BOARD_GROUP_BY as readonly unknown[]).includes(e[1]));
	return Object.fromEntries(valid);
}

/**
 * Normalizer for `writtenFrom` (ADR-5): a non-blank string, trimmed; anything else is `null`
 * (the default rule). Whether the name is in the stage list is decided on read, not here.
 */
export function normalizeWrittenFrom(v: unknown): string | null {
	if (typeof v !== "string") return null;
	const name = v.trim();
	return name === "" ? null : name;
}

/**
 * Normalizer for `timelineSwimlaneBy` (ADR-6): keeps the own string-keyed entries whose value
 * is a swimlane key and drops the rest; a non-object fails closed to `{}`. A valid `"plotline"`
 * entry is kept (not storing the default is a write rule). Always a fresh object.
 */
export function normalizeTimelineSwimlaneBy(v: unknown): Record<string, SwimlaneKey> {
	if (v === null || typeof v !== "object" || Array.isArray(v)) return {};
	const valid = Object.entries(v).filter((e): e is [string, SwimlaneKey] => isSwimlaneKey(e[1]));
	return Object.fromEntries(valid);
}

function hasOwnKey(o: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(o, key);
}

/** The non-empty string entries of `v`, de-duplicated (first occurrence wins); `[]` when not an array. */
function normalizeLayoutEntries(v: unknown): string[] {
	if (!Array.isArray(v)) return [];
	return [...new Set(v.filter((x): x is string => typeof x === "string" && x !== ""))];
}

/** The allowed, non-empty fields of one stored layout; `null` when nothing is left. */
function normalizeStoredLayout(v: unknown, allowed: readonly LayoutField[]): StoredLayout | null {
	if (!isRecordObject(v)) return null;
	const kept = allowed
		.filter((field) => hasOwnKey(v, field))
		.map((field): [LayoutField, string[]] => [field, normalizeLayoutEntries(v[field])])
		.filter(([, entries]) => entries.length > 0);
	return kept.length > 0 ? Object.fromEntries(kept) : null;
}

/** The grouping map of one scope: groupings the view knows, each with a non-empty layout. */
function normalizeLayoutGroupings(v: unknown, fields: Readonly<Record<string, readonly LayoutField[]>>): Record<string, StoredLayout> | null {
	if (!isRecordObject(v)) return null;
	const kept = Object.keys(v)
		.filter((grouping) => hasOwnKey(fields, grouping))
		.map((grouping): [string, StoredLayout | null] => [grouping, normalizeStoredLayout(v[grouping], fields[grouping] ?? [])])
		.filter((e): e is [string, StoredLayout] => e[1] !== null);
	return kept.length > 0 ? Object.fromEntries(kept) : null;
}

/** The scope map of one view; any string scope key, built as data properties (`__proto__` too). */
function normalizeLayoutScopes(v: unknown, view: LayoutView): Record<string, Record<string, StoredLayout>> | null {
	if (!isRecordObject(v)) return null;
	const kept = Object.keys(v)
		.map((scope): [string, Record<string, StoredLayout> | null] => [scope, normalizeLayoutGroupings(v[scope], LAYOUT_FIELDS[view])])
		.filter((e): e is [string, Record<string, StoredLayout>] => e[1] !== null);
	return kept.length > 0 ? Object.fromEntries(kept) : null;
}

/**
 * Normalizer for `viewLayouts` (spec 021, ADR-2), fail closed: a non-object is `{}`; own keys
 * only; unknown views and groupings, disallowed fields (a `board/status` order) and non-array
 * fields are dropped; entries are non-empty strings, first occurrence wins; empty fields,
 * layouts, scopes and views are pruned. Never throws, idempotent, always a fresh object.
 */
export function normalizeViewLayouts(v: unknown): ViewLayouts {
	if (!isRecordObject(v)) return {};
	const out: ViewLayouts = {};
	for (const view of LAYOUT_VIEWS) {
		if (!hasOwnKey(v, view)) continue;
		const scopes = normalizeLayoutScopes(v[view], view);
		if (scopes) out[view] = scopes;
	}
	return out;
}

/** Type guard: returns true if `v` is a valid `dismissedHints` value (an array of strings). */
export function isDismissedHints(v: unknown): v is string[] {
	return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/**
 * Normalizer: returns a copy of `v` if it is a valid `dismissedHints` array, otherwise a
 * fresh empty array. A malformed value (not an array, or an array containing a non-string)
 * falls back to "nothing dismissed yet"; a legitimate empty array passes through unchanged
 * (copied). Always returns a fresh array — same discipline as `normalizeExcludedFolders` —
 * so a future in-place mutation (dismissing a hint) cannot corrupt
 * `DEFAULT_SETTINGS.dismissedHints`.
 */
export function normalizeDismissedHints(v: unknown): string[] {
	return isDismissedHints(v) ? [...v] : [];
}

function isRecordObject(v: unknown): v is Record<string, unknown> {
	return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Copies the known members only, so a stale `tag` from before spec 011 is dropped (ADR-56, no migration). */
function normalizeOverride(v: unknown): BuiltInCollectionOverride {
	if (!isRecordObject(v)) return {};
	const out: BuiltInCollectionOverride = {};
	if (typeof v.enabled === "boolean") out.enabled = v.enabled;
	if (typeof v.anvil === "boolean") out.anvil = v.anvil;
	if (typeof v.workbench === "boolean") out.workbench = v.workbench;
	if (isFolderList(v.excludedFolders)) out.excludedFolders = [...v.excludedFolders];
	return out;
}

/**
 * Normalizer: keeps only built-in collection ids (an unknown or stale id, `__proto__`
 * included, is dropped) and only well-formed members of each override.
 */
export function normalizeBuiltInCollections(v: unknown): Record<string, BuiltInCollectionOverride> {
	if (!isRecordObject(v)) return {};
	const out: Record<string, BuiltInCollectionOverride> = {};
	for (const { id } of BUILT_IN_COLLECTIONS) {
		if (Object.prototype.hasOwnProperty.call(v, id)) out[id] = normalizeOverride(v[id]);
	}
	return out;
}

/** Normalizer: a fresh string array, or `[]` when malformed. */
export function normalizeDisabledCards(v: unknown): string[] {
	return Array.isArray(v) && v.every((x) => typeof x === "string") ? [...v] : [];
}

/** Normalizer: a non-negative integer, or `0`. */
export function normalizeLibraryMigratedCount(v: unknown): number {
	return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0;
}

/** A fresh list of the string members of `v`, first occurrence kept; `[]` when `v` is not an array. */
function normalizeSectionIds(v: unknown): string[] {
	if (!Array.isArray(v)) return [];
	return [...new Set(v.filter((x): x is string => typeof x === "string"))];
}

/**
 * Normalizer for `codexSections`: keeps only `SCHEMA_KINDS` keys (an unknown kind, `__proto__`
 * included, is dropped) and cleans each entry's shape. Always returns fresh arrays.
 */
export function normalizeCodexSections(v: unknown): CodexSections {
	if (!isRecordObject(v)) return {};
	const out: CodexSections = {};
	for (const kind of SCHEMA_KINDS) {
		if (!Object.prototype.hasOwnProperty.call(v, kind)) continue;
		const entry = v[kind];
		const raw = isRecordObject(entry) ? entry : {};
		out[kind] = { order: normalizeSectionIds(raw.order), off: normalizeSectionIds(raw.off) };
	}
	return out;
}

/**
 * Build a `PluginSettings` from a persisted (untyped) `settings` blob, keeping only the
 * fields `PluginSettings` declares — every other own-enumerable key on `raw` (e.g. a
 * removed field like the pre-Phase-3 `exampleSetting`, G17) is dropped rather than
 * carried through.
 *
 * Each field is read from `raw` and passed through its own normalizer, falling back to
 * `DEFAULT_SETTINGS` for anything absent or malformed — same fail-closed pattern as the
 * individual normalizers above, just applied field-by-field instead of via a blind merge.
 *
 * This function returns an object literal typed as `PluginSettings`, not a spread of
 * `raw` — so adding a field to `PluginSettings` without adding a line here is a
 * compile error (a missing property on the return value), not a silent runtime gap.
 * If you add a field to `PluginSettings`, you must add its normalization here.
 */
export function normalizeSettings(raw: unknown): PluginSettings {
	const stored: Record<string, unknown> =
		raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	return {
		linkClickAction: normalizeLinkClickAction(stored.linkClickAction),
		cardTitleOpensNote: normalizeCardTitleOpensNote(stored.cardTitleOpensNote),
		curatedBasesFolder: normalizeCuratedBasesFolder(stored.curatedBasesFolder),
		fileClassesFolder: normalizeFileClassesFolder(stored.fileClassesFolder),
		templatesFolder: normalizeTemplatesFolder(stored.templatesFolder),
		schemaFolder: normalizeSchemaFolder(stored.schemaFolder),
		includedFolders: normalizeIncludedFolders(stored.includedFolders),
		excludedFolders: normalizeExcludedFolders(stored.excludedFolders),
		editorDock: normalizeEditorDock(stored.editorDock),
		boardGroupBy: normalizeBoardGroupBy(stored.boardGroupBy),
		writtenFrom: normalizeWrittenFrom(stored.writtenFrom),
		timelineSwimlaneBy: normalizeTimelineSwimlaneBy(stored.timelineSwimlaneBy),
		viewLayouts: normalizeViewLayouts(stored.viewLayouts),
		cardByCollection: normalizeCardByCollection(stored.cardByCollection),
		dismissedHints: normalizeDismissedHints(stored.dismissedHints),
		keepUndoHistory: typeof stored.keepUndoHistory === "boolean" ? stored.keepUndoHistory : DEFAULT_SETTINGS.keepUndoHistory,
		builtInCollections: normalizeBuiltInCollections(stored.builtInCollections),
		// Normalised on its own: builtInCollections keys by collection id, entityTags by kind (spec 011).
		entityTags: toEntityTagOverrides(stored.entityTags),
		previousEntityTags: normalizePreviousEntityTags(stored.previousEntityTags),
		disabledCards: normalizeDisabledCards(stored.disabledCards),
		libraryMigratedCount: normalizeLibraryMigratedCount(stored.libraryMigratedCount),
		sectionsFolder: normalizeSectionsFolder(stored.sectionsFolder),
		codexSections: normalizeCodexSections(stored.codexSections),
	};
}

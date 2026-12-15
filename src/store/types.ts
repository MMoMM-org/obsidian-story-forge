/**
 * View store — data model and low-level helpers.
 *
 * ADR-1: flat Record<id, ViewRecord> in data.json (shared with settings),
 * NO schemaVersion/migration, fail-closed applyDefaults.
 */

import { isFolderList, type PluginSettings } from "types/index";
import type { ArtifactRecords } from "artifacts/artifactTypes";
import { normalizeEntityTags, type EntityTags } from "tags/entityTags";
import { normalizeFolderList, type FolderScope } from "scoping/folderScope";
import { SCHEMA_KINDS, type SchemaKind } from "schema/generatedKinds";

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

export interface ViewRecord {
  provenance: "curated" | "imported";
  /** Whether the view is active in the sidebar/note panel. Defaults to false. */
  enabled: boolean;
  /**
   * Consent slot (M2). null until the user explicitly okays the view after
   * reviewing its source. Any malformed shape is treated as not-consented.
   */
  okayed: { version: number; checksum: string } | null;
  /** Vault path or catalog ref. */
  source: string;
  /** Query engine discriminant (DESIGN §4). */
  engine: "bases" | "dataview-dql" | "dataviewjs";
  /** Whether this view can be bound to a command palette entry. */
  command: boolean;
  /** Catalog blurb (optional). */
  description?: string;
  /** User-chosen sidebar tab label (optional). */
  commandName?: string;
  /**
   * Stable catalog entry id (slug, e.g. "overview-characters") set on install.
   * Optional for backward-compatibility with records persisted before T4.5.
   * Used by BrowseOfficialModal to match installed records to catalog entries
   * without relying on the mutable entry.name (which can change on catalog rename).
   */
  catalogId?: string;
  /**
   * Checksum of the whole file a catalog install wrote: since spec 011 (ADR-60) the text resolved
   * with the entity tags, so it differs from the catalog checksum whenever a tag was resolved (an
   * older `.base` keeps it as `generated.instanceChecksum`). Update compares the file on disk with
   * it, so an edit anywhere in the note — prose included — is not overwritten. Absent on older
   * Dataview records: the query block is compared instead.
   */
  installedSourceChecksum?: string;
  /**
   * Checksum of the unresolved catalog source a catalog install wrote (spec 011 ADR-60): which
   * catalog version is installed. "Up to date" compares it with the index checksum, while
   * `installedSourceChecksum` (the resolved file) answers "was it edited". Absent on records
   * installed before it existed: `okayed.checksum` is compared instead.
   */
  catalogChecksum?: string;
  /**
   * What a catalog install resolved its file with: the entity tags (ADR-60; absent: the shipped
   * tags) and the folder scope (spec 015; absent: installed before spec 015, so a folder change
   * does not re-resolve it).
   */
  installedParams?: { tags: EntityTags; folders?: FolderScope };
  /**
   * Palette command display name (optional). Distinct from `commandName`,
   * which is the sidebar tab label.
   */
  commandLabel?: string;
  /**
   * Discriminant (ADR-29): collections and cards need different fields; a
   * single flat ViewRecord would collect optional members that are
   * meaningless for two of the three kinds. Legacy records (no `kind`) and
   * any unrecognised value default to "view" (fail-closed).
   *
   * "section" (spec 016, ADR-3): a user Codex section. It never gets a Workbench tab, an Anvil
   * pill, a Library row or a command; whether it shows is `settings.codexSections` (ADR-4), not
   * `enabled`.
   */
  kind: "view" | "collection" | "card" | "section";
  /** kind:"section" only: the entity kinds the section shows on, ⊆ SCHEMA_KINDS. Always set on a section. */
  sectionKinds?: SchemaKind[];
  /**
   * kind:"section" only: what an empty result shows — the engine's own empty state ("native",
   * the default), nothing ("hide"), or a message of the user's. Always set on a section.
   */
  sectionEmpty?: SectionEmpty;
  /** Per-entry surface binding (F7). Always materialises; defaults to both false. */
  surfaces: { anvil: boolean; workbench: boolean };
  /**
   * Curated-collection provenance (ADR-0003) — present only for kind:"collection"
   * entries rendered from a catalog template. Absent for anything hand-authored
   * or imported. Any malformed shape degrades to "not generated" (field absent).
   */
  generated?: {
    /** The template's checksum — "did upstream change". */
    sourceChecksum: string;
    /** What it was rendered with. */
    params: { tag: string; excludedFolders: string[] };
    /** The written file's checksum — "was it edited". */
    instanceChecksum: string;
    /** The artifact's path in the vault. */
    filePath: string;
    /** false = "this file is yours now" (ADR-0003 §7). */
    verify: boolean;
  };
}

/** What an empty section shows (spec 016). */
export type SectionEmpty = "native" | "hide" | { text: string };

/**
 * Top-level data.json — shared blob with settings (mason PluginData shape).
 * StoryForgeSettings is the existing settings type; they coexist in one JSON blob.
 */
export interface StoryForgeData {
  settings?: StoryForgeSettings;
  /** Keyed by view id — NOT an array, NO schemaVersion. */
  views?: Record<string, ViewRecord>;
  /** Shipped-artifact install records (spec 010). Operational state; never a view. */
  artifacts?: ArtifactRecords;
}

/** Re-exported alias so store code doesn't need to import from types/index. */
export type StoryForgeSettings = PluginSettings;

/**
 * Injected Obsidian IO — makes ViewStore unit-testable with a fake port.
 * In production this wraps Plugin.loadData / Plugin.saveData.
 */
export interface PluginDataPort {
  load(): Promise<unknown>;
  save(data: unknown): Promise<void>;
}

// ---------------------------------------------------------------------------
// Helpers (exported for testing)
// ---------------------------------------------------------------------------

const ENGINES = new Set(["bases", "dataview-dql", "dataviewjs"] as const);

/**
 * Type guard — returns true only for the three known engine strings.
 */
export function isEngine(value: unknown): value is ViewRecord["engine"] {
  return typeof value === "string" && ENGINES.has(value as ViewRecord["engine"]);
}

/**
 * parseOkayed — accepts only {version: number, checksum: string}.
 * Any other shape (number, string, {}, missing fields, wrong types) → null.
 */
export function parseOkayed(
  raw: unknown,
): { version: number; checksum: string } | null {
  if (!isPlainObject(raw)) return null;
  const obj = raw;
  if (typeof obj["version"] !== "number") return null;
  if (typeof obj["checksum"] !== "string") return null;
  return { version: obj["version"], checksum: obj["checksum"] };
}

const KINDS = new Set(["view", "collection", "card", "section"] as const);

/**
 * Type guard — returns true only for the known kind strings.
 */
export function isKind(value: unknown): value is ViewRecord["kind"] {
  return typeof value === "string" && KINDS.has(value as ViewRecord["kind"]);
}

const SCHEMA_KIND_SET: ReadonlySet<string> = new Set(SCHEMA_KINDS);

/** Type guard: one of the schema's entity kinds (`SCHEMA_KINDS`), matched exactly. */
export function isSchemaKind(value: unknown): value is SchemaKind {
  return typeof value === "string" && SCHEMA_KIND_SET.has(value);
}

/**
 * parseSectionKinds — a stored kind list (or a single kind) reduced to the schema's kinds, in
 * order, without duplicates. Anything else is an empty list.
 */
export function parseSectionKinds(raw: unknown): SchemaKind[] {
  const list: unknown[] = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw : [];
  const kinds = list.filter(isSchemaKind);
  return [...new Set(kinds)];
}

/**
 * parseSectionEmpty — "hide", or `{ text }` with a non-blank text; anything else (a blank text
 * included) is the default "native".
 */
export function parseSectionEmpty(raw: unknown): SectionEmpty {
  if (raw === "hide") return "hide";
  if (isPlainObject(raw) && typeof raw["text"] === "string" && raw["text"].trim() !== "") {
    return { text: raw["text"] };
  }
  return "native";
}

/**
 * readSfEmpty — a view note's `sf-empty` frontmatter value: "hide", "native", or any other
 * non-blank text as the empty message; anything else is "native".
 */
export function readSfEmpty(raw: unknown): SectionEmpty {
  if (raw === "hide" || raw === "native") return raw;
  return parseSectionEmpty({ text: raw });
}

/**
 * isPlainObject — true for non-null, non-array objects. Shared shape guard
 * for the parse* helpers below (each still validates its own fields).
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * parseSurfaces — accepts only {anvil: boolean, workbench: boolean}, field
 * by field. Any missing or malformed member falls back to false; the object
 * itself always materialises (never null/undefined).
 */
export function parseSurfaces(raw: unknown): ViewRecord["surfaces"] {
  if (!isPlainObject(raw)) {
    return { anvil: false, workbench: false };
  }
  const obj = raw;
  return {
    anvil: obj["anvil"] === true,
    workbench: obj["workbench"] === true,
  };
}

/**
 * parseGenerated — accepts only a fully well-formed generated block (ADR-0003).
 * Any malformed shape (wrong field types, missing fields, non-object, array)
 * degrades to "not generated" (undefined) rather than throwing.
 */
export function parseGenerated(raw: unknown): ViewRecord["generated"] | undefined {
  if (!isPlainObject(raw)) {
    return undefined;
  }
  const obj = raw;

  if (typeof obj["sourceChecksum"] !== "string") return undefined;
  if (typeof obj["instanceChecksum"] !== "string") return undefined;
  if (typeof obj["filePath"] !== "string") return undefined;
  if (typeof obj["verify"] !== "boolean") return undefined;

  const params = obj["params"];
  if (!isPlainObject(params)) {
    return undefined;
  }
  const paramsObj = params;
  if (typeof paramsObj["tag"] !== "string") return undefined;
  const excludedFolders = paramsObj["excludedFolders"];
  if (
    !Array.isArray(excludedFolders) ||
    !excludedFolders.every((entry) => typeof entry === "string")
  ) {
    return undefined;
  }

  return {
    sourceChecksum: obj["sourceChecksum"],
    instanceChecksum: obj["instanceChecksum"],
    filePath: obj["filePath"],
    verify: obj["verify"],
    params: { tag: paramsObj["tag"], excludedFolders },
  };
}

/**
 * `installedParams` with its tags and folder lists normalised; undefined unless it holds a tags
 * object. Malformed `folders` (not two string lists) is dropped, keeping the tags.
 */
export function parseInstalledParams(raw: unknown): ViewRecord["installedParams"] {
  if (!isPlainObject(raw) || !isPlainObject(raw["tags"])) return undefined;
  const tags = normalizeEntityTags(raw["tags"]);
  const folders = parseFolderScope(raw["folders"]);
  return folders === undefined ? { tags } : { tags, folders };
}

/** A stored `FolderScope` with both lists normalised; undefined unless both are string lists. */
function parseFolderScope(raw: unknown): FolderScope | undefined {
  if (!isPlainObject(raw) || !isFolderList(raw["included"]) || !isFolderList(raw["excluded"])) return undefined;
  return { included: normalizeFolderList(raw["included"]), excluded: normalizeFolderList(raw["excluded"]) };
}

/**
 * applyDefaults — fail-closed: any missing or malformed field gets a safe
 * default (disabled, not-consented, curated, bases engine).
 */
export function applyDefaults(
  raw: Partial<ViewRecord> | undefined,
): ViewRecord {
  const base: ViewRecord = {
    provenance: raw?.provenance === "imported" ? "imported" : "curated",
    enabled: raw?.enabled === true,
    okayed: parseOkayed(raw?.okayed),
    source: typeof raw?.source === "string" ? raw.source : "",
    engine: isEngine(raw?.engine) ? raw.engine : "bases",
    command: raw?.command === true,
    kind: isKind(raw?.kind) ? raw.kind : "view",
    surfaces: parseSurfaces(raw?.surfaces),
  };

  // A section never gets a command (ADR-3): forcing it here covers every reader of the store.
  if (base.kind === "section") {
    base.command = false;
    base.sectionKinds = parseSectionKinds(raw?.sectionKinds);
    base.sectionEmpty = parseSectionEmpty(raw?.sectionEmpty);
  }

  // Optional fields — only include when present so callers can do `'description' in result`
  if (raw?.description !== undefined) {
    base.description = raw.description;
  }
  if (raw?.commandName !== undefined) {
    base.commandName = raw.commandName;
  }
  if (raw?.commandLabel !== undefined) {
    base.commandLabel = raw.commandLabel;
  }
  if (raw?.catalogId !== undefined) {
    base.catalogId = raw.catalogId;
  }
  if (typeof raw?.installedSourceChecksum === "string") {
    base.installedSourceChecksum = raw.installedSourceChecksum;
  }
  if (typeof raw?.catalogChecksum === "string") {
    base.catalogChecksum = raw.catalogChecksum;
  }
  const installedParams = parseInstalledParams(raw?.installedParams);
  if (installedParams !== undefined) {
    base.installedParams = installedParams;
  }
  const generated = parseGenerated(raw?.generated);
  if (generated !== undefined) {
    base.generated = generated;
  }

  return base;
}

/**
 * defaultSurfaces — where a new collection shows before the user chooses (P2).
 * A Bases grid is the Anvil's job; a Dataview query is usually written against the
 * current note, so it starts in the Workbench. Applied at record creation (import,
 * catalog install) and by the legacy-view migration.
 */
export function defaultSurfaces(engine: ViewRecord["engine"]): ViewRecord["surfaces"] {
  return engine === "bases" ? { anvil: true, workbench: false } : { anvil: false, workbench: true };
}

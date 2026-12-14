/**
 * ViewImporter — stateless service for scanning the vault and parsing
 * view-definition notes into ViewDefinitions and ViewRecords.
 *
 * Auto-scan uses metadataCache only (no vault reads for the listing step, ADR-6).
 * Parsing reads the note file once via readFencedBlock to extract the fenced block.
 *
 * @ref SDD/Interface Specifications — ViewDefinition + ViewImporter
 * @ref SDD/ADR-6 (view-definition format; metadataCache scan; exactly-one-block rule)
 * @ref SDD/ADR-9 (store-generated id; source = vault path; no UUID to vault)
 */

import { parseYaml } from "obsidian";
import type { App, TFile } from "obsidian";
import { readNoteContent } from "import/fencedBlock";
import { sectionEngineRefused, sectionKindsMissing, sectionKindsUnknown, sectionQueryRefused } from "import/importMessages";
import { dqlQueryKeyword, extractQueryBlocks } from "import/queryBlocks";
import { validateBasesConfig } from "bases/basesConfig";
import { computeChecksum } from "consent/checksum";
import { ImportError } from "import/ViewDefinition";
import type { ViewDefinition } from "import/ViewDefinition";
import type { ViewStore } from "store/ViewStore";
import type { ArtifactRecords } from "artifacts/artifactTypes";
import type { SchemaKind } from "schema/generatedKinds";
import { defaultSurfaces, isSchemaKind, parseSectionEmpty, type SectionEmpty, type ViewRecord } from "store/types";

export { ImportError } from "import/ViewDefinition";

/** The extension of a Bases file; such a file imports as a Bases collection (T7.2). */
const BASE_EXTENSION = "base";

/** The frontmatter value that makes a view note a Codex section (spec 016 ADR-3). */
const SECTION_PLACEMENT = "section";
/** The DQL query types a section can draw (ADR-3 / PRD F6): anything else is refused. */
const SECTION_QUERIES = new Set(["TABLE", "LIST"]);
export type { ViewDefinition } from "import/ViewDefinition";

/**
 * ViewImporter — stateless service.
 *
 * Injected dependencies: `app` (for vault + metadataCache) and `store` (for
 * duplicate detection and record persistence). No other state is held.
 *
 * @ref SDD/Key Decisions — "ViewImporter is STATELESS"
 */
export class ViewImporter {
	/**
	 * @param installed  the story files' install records (spec 010). A note they installed is the
	 *        plugin's own (a shipped section keeps `sf-view: true`), so the scan never lists it.
	 *        Omitted: no note counts as installed.
	 */
	constructor(
		private readonly app: App,
		private readonly store: ViewStore,
		private readonly installed: () => ArtifactRecords = () => ({}),
	) {}

	// -------------------------------------------------------------------------
	// parse() — T2.1
	// -------------------------------------------------------------------------

	/**
	 * Parse a view-definition note into a ViewDefinition.
	 *
	 * Validates:
	 * - Exactly one fenced block with language "dataview" or "dataviewjs".
	 * - sf-version: present and a non-float integer (typeof number && Number.isInteger).
	 * - sf-name: non-empty string (or absent — defaults to file.basename).
	 * - sf-engine if present: must match the inferred engine.
	 *
	 * @throws ImportError on any validation failure.
	 * @ref SDD/ADR-6; SDD/Implementation Examples — ViewImporter.parse()
	 */
	async parse(file: TFile): Promise<ViewDefinition> {
		if (file.extension === BASE_EXTENSION) return this._parseBase(file);
		// 1. Read frontmatter from metadataCache — no extra vault.read(). A section declaring
		//    Bases is refused first: such a note has no Dataview block to look for (C8).
		const cache = this.app.metadataCache.getFileCache(file);
		const fm: Record<string, unknown> = cache?.frontmatter ?? {};
		const isSection = fm["sf-placement"] === SECTION_PLACEMENT;
		if (isSection && fm["sf-engine"] === "bases") {
			throw new ImportError("NOT_A_SECTION", sectionEngineRefused(this._displayName(fm, file), "Bases", "note"));
		}

		// 2. Read the note content ONCE and derive the single query block.
		//    _readBlock reuses the shared extractQueryBlocks (single source of
		//    truth) to distinguish 0 (NO_QUERY_BLOCK) vs >1 (MULTIPLE_QUERY_BLOCKS).
		const block = await this._readBlock(file);

		// 3. Validate sf-version (must be an integer).
		const rawVersion: unknown = fm["sf-version"];
		if (
			rawVersion === undefined ||
			rawVersion === null ||
			typeof rawVersion !== "number" ||
			!Number.isInteger(rawVersion)
		) {
			throw new ImportError(
				"INVALID_FRONTMATTER",
				"sf-version must be an integer",
				"sf-version",
			);
		}
		// rawVersion is now narrowed to number (integer)
		const version: number = rawVersion;

		// 4. Validate sf-name (may be absent — defaults to file.basename; but if
		//    present, must be a non-empty string).
		const rawName: unknown = fm["sf-name"];
		if (rawName !== undefined && rawName !== null) {
			if (typeof rawName !== "string" || rawName.trim() === "") {
				throw new ImportError(
					"INVALID_FRONTMATTER",
					"sf-name must be a non-empty string",
					"sf-name",
				);
			}
		}
		const name: string =
			typeof rawName === "string" && rawName.length > 0
				? rawName
				: file.basename;

		// 5. Infer engine from fence language tag.
		const engine: "dataview-dql" | "dataviewjs" =
			block.lang === "dataviewjs" ? "dataviewjs" : "dataview-dql";

		// 6. Cross-check sf-engine if present.
		const sfEngine: unknown = fm["sf-engine"];
		if (sfEngine !== undefined && sfEngine !== null) {
			// Only compare if sf-engine is a string (non-string values are ignored).
			if (typeof sfEngine === "string" && sfEngine !== engine) {
				throw new ImportError(
					"ENGINE_MISMATCH",
					`sf-engine "${sfEngine}" contradicts the fenced block language "${block.lang}"`,
				);
			}
		}

		// 7. sf-placement: section — refused unless DQL TABLE/LIST for known kinds (C8).
		const section = isSection ? this._readSection(fm, name, engine, block.body) : undefined;

		// 8. Compute checksum over the block body (Web Crypto, cross-platform).
		const checksum = await computeChecksum(block.body);

		const rawDesc: unknown = fm["sf-description"];
		return {
			sourcePath: file.path,
			engine,
			version,
			name,
			description: typeof rawDesc === "string" ? rawDesc : undefined,
			command: fm["sf-command"] === true,
			querySource: block.body,
			checksum,
			...section,
		};
	}

	// -------------------------------------------------------------------------
	// toRecord() — T2.2
	// -------------------------------------------------------------------------

	/**
	 * Convert a ViewDefinition into a new (not yet consented) ViewRecord.
	 *
	 * - kind: "collection" (T7.1d1) — an import is born a Library collection; migrate() is for legacy records only
	 * - provenance: "imported"
	 * - enabled: false (ADR-5 safe default)
	 * - okayed: null (not yet consented; ADR-9)
	 *
	 * @ref SDD/Interface Specifications — ViewRecord mapping from ViewDefinition
	 */
	toRecord(def: ViewDefinition): ViewRecord {
		if (def.placement === SECTION_PLACEMENT) return this._sectionRecord(def);
		const rec: ViewRecord = {
			provenance: "imported",
			enabled: false,
			okayed: null,
			source: def.sourcePath,
			engine: def.engine,
			command: def.command,
			commandName: def.name,
			kind: "collection",
			surfaces: defaultSurfaces(def.engine),
		};
		if (def.description !== undefined) {
			rec.description = def.description;
		}
		return rec;
	}

	// -------------------------------------------------------------------------
	// importToStore() — T2.2
	// -------------------------------------------------------------------------

	/**
	 * Persist a ViewDefinition as a new ViewRecord in the store.
	 *
	 * - Checks store.getViews() for an existing record whose source matches
	 *   def.sourcePath; throws ImportError("DUPLICATE") without writing if found.
	 *   Duplicate detection runs FIRST, before any store write.
	 * - Generates a new UUID via crypto.randomUUID() (Web Crypto, all platforms).
	 * - Builds the record via toRecord(def), then applies optional `opts`
	 *   overrides so the one-flow import can commit a fully-formed record
	 *   atomically. With NO opts the written record is byte-identical to the
	 *   default (enabled:false, okayed:null, commandName:def.name; ADR-9, ADR-5).
	 * - Calls store.setRecord(newId, record) exactly once.
	 *
	 * @returns The newly-assigned view id.
	 * @ref SDD/Key Decisions — duplicate detection, store-generated id
	 */
	async importToStore(
		def: ViewDefinition,
		opts?: {
			/** Override provenance for curated catalog installs. Defaults to "imported". @ref SDD/ADR-6 T4.3 */
			provenance?: "curated" | "imported";
			okayed?: { version: number; checksum: string } | null;
			enabled?: boolean;
			commandName?: string;
		},
	): Promise<string> {
		// Duplicate detection: check existing source paths (before any write).
		const views = await this.store.getViews();
		for (const rec of Object.values(views)) {
			if (rec.source === def.sourcePath) {
				throw new ImportError("DUPLICATE", "Collection already imported");
			}
		}

		const newId = crypto.randomUUID();
		const record = this.toRecord(def);
		if (opts?.provenance !== undefined) {
			record.provenance = opts.provenance;
		}
		if (opts?.enabled !== undefined) {
			record.enabled = opts.enabled;
		}
		if (opts?.okayed !== undefined) {
			record.okayed = opts.okayed;
		}
		if (opts?.commandName !== undefined) {
			record.commandName = opts.commandName;
		}
		await this.store.setRecord(newId, record);
		return newId;
	}

	// -------------------------------------------------------------------------
	// scanVault() — T2.3
	// -------------------------------------------------------------------------

	/**
	 * Return all vault notes whose CachedMetadata has sf-view === true (strict
	 * boolean), then every `.base` file (T7.2), excluding any paths already
	 * present in the store and any note a story file installed (spec 016).
	 *
	 * Uses vault.getMarkdownFiles() / getFiles() + metadataCache.getFileCache — NO
	 * vault.read() calls. (ADR-6: auto-scan is cache-only.)
	 *
	 * @ref SDD/ADR-6 — metadataCache-only scan; no vault reads at scan time
	 */
	async scanVault(): Promise<TFile[]> {
		// Pre-load the paths that are not offered: already imported, or installed by a story file.
		const views = await this.store.getViews();
		const excluded = new Set([
			...Object.values(views).map((r) => r.source),
			...Object.values(this.installed()).map((r) => r.path),
		]);

		const notes = this.app.vault.getMarkdownFiles().filter((file) => {
			// Strict boolean true — exclude absent, false, or non-boolean truthy.
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
			return fm?.["sf-view"] === true;
		});
		const bases = this.app.vault.getFiles().filter((file) => file.extension === BASE_EXTENSION);
		return [...notes, ...bases].filter((file) => !excluded.has(file.path));
	}

	// -------------------------------------------------------------------------
	// Private helpers
	// -------------------------------------------------------------------------

	/** The name a refusal uses: a usable sf-name, else the file's basename. */
	private _displayName(fm: Record<string, unknown>, file: TFile): string {
		const rawName = fm["sf-name"];
		return typeof rawName === "string" && rawName.trim() !== "" ? rawName : file.basename;
	}

	/**
	 * The section fields of a note with `sf-placement: section` (spec 016 F6). Refuses (C8) a
	 * DataviewJS block, a query other than TABLE or LIST, a missing `sf-kinds` and any kind outside
	 * SCHEMA_KINDS.
	 */
	private _readSection(
		fm: Record<string, unknown>,
		name: string,
		engine: ViewDefinition["engine"],
		query: string,
	): { placement: "section"; kinds: SchemaKind[]; empty: SectionEmpty } {
		if (engine === "dataviewjs") {
			throw new ImportError("NOT_A_SECTION", sectionEngineRefused(name, "DataviewJS", "note"));
		}
		const keyword = dqlQueryKeyword(query);
		if (!SECTION_QUERIES.has(keyword)) {
			throw new ImportError("NOT_A_SECTION", sectionQueryRefused(name, keyword));
		}
		return { placement: SECTION_PLACEMENT, kinds: this._readKinds(fm["sf-kinds"], name), empty: this._readEmpty(fm["sf-empty"]) };
	}

	/**
	 * `sf-kinds` — a string or a list — as schema kinds, in order, without duplicates. An entry that
	 * is no text is an unknown kind, named in the refusal as JSON (`{"region":"north"}`, `3`).
	 */
	private _readKinds(raw: unknown, name: string): SchemaKind[] {
		const list: unknown[] = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw];
		const named = list.map((k) => (typeof k === "string" ? k.trim() : k)).filter((k) => k !== "");
		if (named.length === 0) throw new ImportError("NOT_A_SECTION", sectionKindsMissing(name));
		const unknown = named.filter((k) => !isSchemaKind(k)).map((k) => (typeof k === "string" ? k : JSON.stringify(k) ?? String(k)));
		if (unknown.length > 0) throw new ImportError("NOT_A_SECTION", sectionKindsUnknown(name, unknown));
		return [...new Set(named.filter(isSchemaKind))];
	}

	/** `sf-empty`: "hide", "native", or any other (non-blank) text as the empty message. */
	private _readEmpty(raw: unknown): SectionEmpty {
		if (raw === "hide" || raw === "native") return raw;
		return parseSectionEmpty({ text: raw });
	}

	/** A section record (ADR-3): no command and no Workbench or Anvil surface. */
	private _sectionRecord(def: ViewDefinition): ViewRecord {
		const rec: ViewRecord = {
			provenance: "imported",
			enabled: false,
			okayed: null,
			source: def.sourcePath,
			engine: def.engine,
			command: false,
			commandName: def.name,
			kind: "section",
			sectionKinds: def.kinds ?? [],
			sectionEmpty: def.empty ?? "native",
			surfaces: { anvil: false, workbench: false },
		};
		if (def.description !== undefined) rec.description = def.description;
		return rec;
	}

	/**
	 * Parse a vault `.base` file (T7.2). The file is the query: its YAML must parse and pass
	 * `validateBasesConfig` (CON-6), or the import is refused with the reason. The YAML is read
	 * here only to validate and checksum it; the record stores the path (ADR-35).
	 */
	private async _parseBase(file: TFile): Promise<ViewDefinition> {
		const content = await readNoteContent(this.app, file.path);
		if (content === null) throw new ImportError("INVALID_BASE", "This .base file could not be found", "base-not-found");
		const yaml = this._readYaml(content);
		if (this._declaresSection(yaml)) {
			throw new ImportError("NOT_A_SECTION", sectionEngineRefused(file.basename, "Bases", "file"));
		}
		const result = validateBasesConfig(yaml);
		if (!result.ok) {
			throw new ImportError("INVALID_BASE", `This .base file is not a valid Bases file: ${result.error}`, "base-invalid");
		}
		return {
			sourcePath: file.path,
			engine: "bases",
			version: 0,
			name: file.basename,
			command: false,
			querySource: content,
			checksum: await computeChecksum(content),
		};
	}

	/** A `.base` whose top level carries `sf-placement: section` (C8: Bases cannot be a section). */
	private _declaresSection(yaml: unknown): boolean {
		return typeof yaml === "object" && yaml !== null && !Array.isArray(yaml)
			&& (yaml as Record<string, unknown>)["sf-placement"] === SECTION_PLACEMENT;
	}

	private _readYaml(content: string): unknown {
		try {
			return parseYaml(content);
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			throw new ImportError("INVALID_BASE", `This .base file could not be read: ${reason}`, "base-unreadable");
		}
	}

	/**
	 * Read the single fenced block from `file`, distinguishing 0-block
	 * (NO_QUERY_BLOCK) from >1-block (MULTIPLE_QUERY_BLOCKS) cases.
	 *
	 * Reads the note content ONCE via `readNoteContent`, then derives both the
	 * block count and the single block from the shared `extractQueryBlocks`
	 * helper (single source of truth — same parser `readFencedBlock` uses).
	 */
	private async _readBlock(
		file: TFile,
	): Promise<{ lang: string; body: string }> {
		const content = await readNoteContent(this.app, file.path);
		// Missing note (or non-TFile path) → no query block.
		if (content === null) {
			throw new ImportError("NO_QUERY_BLOCK", "No query block found");
		}

		const blocks = extractQueryBlocks(content);
		if (blocks.length === 0) {
			throw new ImportError("NO_QUERY_BLOCK", "No query block found");
		}
		if (blocks.length > 1) {
			throw new ImportError(
				"MULTIPLE_QUERY_BLOCKS",
				"A collection must contain exactly one query block",
			);
		}
		return blocks[0]!;
	}
}

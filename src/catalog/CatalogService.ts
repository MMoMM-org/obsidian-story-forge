/**
 * CatalogService — T4.4 curated-catalog install, verify, materialise, persist.
 * Record shape reworked at T3.3 to close the double-copy defect (ADR-35).
 *
 * The CatalogIndex is provided via constructor injection (never read from dist/
 * at runtime) so this service is fully testable without build artifacts.
 *
 * Install order (SDD Runtime View — curated-install algorithm):
 *   1. VERIFY      — computeChecksum(entry.source) vs entry.checksum; fail-closed
 *                    on mismatch (nothing written, reason surfaced). The index
 *                    checksums the UNRESOLVED source (spec 011 ADR-60).
 *   1b. RESOLVE    — replace the source's `{{sf:tag.<kind>}}` with the tags in
 *                    force (`deps.tags`, the registry's `current()`) and expand
 *                    `- {{sf:folderScope}}` with the folder scope (`deps.folders`,
 *                    spec 015); fail-closed on any other placeholder.
 *   2. MATERIALISE — write the resolved .base YAML into curatedBasesFolder,
 *                    normalizePath'd; create folder on demand. The vault file is
 *                    the single copy of the YAML.
 *   3. PERSIST     — store.setRecord with engine:"bases", kind:"collection",
 *                    source:<vault path — NOT the YAML>, provenance:"curated",
 *                    okayed:{checksum} and installedSourceChecksum, both over the
 *                    resolved bytes written, plus catalogChecksum (the unresolved
 *                    source: which catalog version) and installedParams (tags, folders).
 *                    Since T7.3 (reduced) there is no `generated` block: nothing
 *                    regenerates a curated `.base` from settings; it changes only
 *                    by Update or by the user in Bases. Records installed earlier
 *                    still carry `generated` and keep working (ConsentGate,
 *                    `installedPath`). Records without catalogChecksum compare
 *                    their catalog version through okayed (`isCurrentInstall`).
 *   If PERSIST fails after MATERIALISE, the write is undone (a new file trashed, a
 *   replaced one restored) so no partial state is left. An Update replaces the
 *   stale record in place and refuses when the user edited the installed file
 *   (T7.2). install() NEVER throws — always returns InstallResult.
 *
 * Why the record no longer stores the YAML (ADR-35, closes the double-copy defect):
 *   Storing `record.source` as a second copy of the YAML meant drift detection
 *   (ConsentGate._evaluateBasesRecord) checksummed the STORE's copy while
 *   the removed Open Codex command opened the VAULT file — editing the rendered file was invisible.
 *   The vault file is now the single artifact; `record.source` is its path, and
 *   `record.installedSourceChecksum` is the checksum of the (resolved) bytes
 *   actually written, so Update can detect a hand-edit against what is really on disk.
 *
 * The renderer half of ADR-35 (closed in T7.1): BasesFenceEngine branches on
 * `kind` and reads the vault file for a kind:"collection" record, so the path
 * stored in `source` never reaches the YAML parser. ConsentGate does not gate a
 * `.base` collection (Bases runs no code; ConsentGate.ts).
 *
 * Why bases entries bypass importToStore (ADR-5):
 *   ViewDefinition.engine is typed "dataview-dql"|"dataviewjs" — "bases" is not
 *   in the union. Routing through toRecord() would either (a) require lying about
 *   the engine or (b) require touching src/import/* in a way that risks T4.3
 *   regressions. Writing directly is the minimal, correct path.
 *
 * Spec 011 T5.3, spec 015 T3.2: `planReresolve` / `reresolve` rewrite unedited installs whose used
 * tag or folder scope changed (ADR-60, mirroring ADR-59 for story files), and hand the journal a
 * `managed` entry per rewritten file.
 *
 * T7.2: the catalog also emits curated Dataview notes (engine "dataview-dql" /
 * "dataviewjs"), installed by `_installDataviewEntry` into the same folder. An
 * exhaustive guard ensures a future CatalogEntry variant fails to compile until handled.
 *
 * @ref PRD/AC-F4.5 (fail-closed on mismatch)
 * @ref PRD/AC-F4.6 (surfaced via existing view surfaces)
 * @ref PRD/AC-F4.7 (offline — zero network on any path, CON-9)
 * @ref SDD/ADR-35 (single artifact copy; record.source is a vault path)
 * @ref SDD/Known Technical Issues (the double-copy defect this closes)
 */

import { normalizePath } from "obsidian";
import type { App } from "obsidian";
import { computeChecksum } from "consent/checksum";
import type { ViewStore } from "store/ViewStore";
import { defaultSurfaces, type ViewRecord } from "store/types";
import type { ConsentGate } from "consent/ConsentGate";
import { isCurrentInstall } from "catalog/catalogTypes";
import type { BasesCatalogEntry, CatalogEntry, CatalogIndex, DataviewCatalogEntry } from "catalog/catalogTypes";
import { extractQueryBlocks } from "import/queryBlocks";
import { FOLDER_SCOPE_PLACEHOLDER, placeholdersIn, resolveCatalogPlaceholders, type InstallParams } from "artifacts/resolvePlaceholders";
import { sameFolderScope, type FolderScope } from "scoping/folderScope";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, normalizeEntityTags, type EntityTags } from "tags/entityTags";
import { checkOccupied, editedRefusal, messageOf, readExisting, undo, write, type Written } from "vault/managedFileWriter";
import type { ManagedEntry, ManagedEntrySink } from "undo/journalTypes";

export type { ManagedEntry } from "undo/journalTypes";

// ---------------------------------------------------------------------------
// Public result type
// ---------------------------------------------------------------------------

export type InstallResult =
	| { ok: true; path?: string }
	| { ok: false; reason: string };

/**
 * One install a tag or folder scope change touches (SDD `TagChangePlan.catalog`). The "retag" names
 * stay on purpose (the UI matches the `retag` action value), though the API is now planReresolve/reresolve.
 */
export interface CatalogRetagItem {
	viewId: string;
	path: string;
	action: "retag" | "skip-edited";
}

/** Where `reresolve` hands its journal entries (`managed` entries of the undo journal v2, ADR-63). */
export type { ManagedEntrySink };

/** What `reresolve` did: rewritten installs, and the ones it left alone with why. */
export interface CatalogRetagResult {
	updated: { viewId: string; path: string }[];
	skipped: { path: string; reason: string }[];
}

/** Why `reresolve` left an item alone. Write and persist failures carry the error after a colon. */
export const RETAG_SKIP = {
	edited: "edited",
	missing: "missing",
	stale: "no longer a retag",
	write: "write failed",
} as const;

/** A planned retag, checked again just before writing it. */
interface RetagCheck {
	record: ViewRecord;
	entry: BasesCatalogEntry | DataviewCatalogEntry;
	resolved: Resolved;
	content: string;
}

// ---------------------------------------------------------------------------
// Deps interface
// ---------------------------------------------------------------------------

/** What `_findInstalled` found for an entry. */
type Lookup =
	| { state: "none" }
	| { state: "up-to-date" | "failed"; result: InstallResult }
	| { state: "stale"; id: string; record: ViewRecord };

/** What an installed file's checksums were: the whole file, or (older Dataview records) its query block. */
interface Installed {
	whole?: string | undefined;
	queryBlock?: string | undefined;
}

/** An entry's source resolved with install params: what an install writes, and what it records. */
interface Resolved {
	text: string;
	/** Checksum of `text`: the file on disk, so "was it edited" (`installedSourceChecksum`). */
	checksum: string;
	/** What `text` was resolved with (fresh copies, safe to store). */
	params: { tags: EntityTags; folders: FolderScope };
}

/** The stale Dataview record's installed checksums. */
function installedOf(record: ViewRecord): Installed {
	return record.installedSourceChecksum !== undefined
		? { whole: record.installedSourceChecksum }
		: { queryBlock: record.okayed?.checksum };
}

/** Does `content` still have the checksum it was installed with? */
async function matchesInstalled(content: string, installed: Installed): Promise<boolean> {
	if (installed.whole !== undefined) return (await computeChecksum(content)) === installed.whole;
	const blocks = extractQueryBlocks(content);
	return blocks.length === 1 && (await computeChecksum(blocks[0]!.body)) === installed.queryBlock;
}

// ---------------------------------------------------------------------------
// Refusal wording (mockups-catalog.html L10f, Q8)
// ---------------------------------------------------------------------------

/**
 * The machine reasons `install()` returns, by their leading text. `describeRefusal` maps each to
 * the sentence the catalog browser shows; the raw reason stays in the result (and is shown as a
 * faint second line) so a bug report still carries it.
 */
const RAW = {
	upToDate: "up-to-date",
	checksum: "checksum mismatch",
	queryChecksum: "query checksum mismatch",
	materialise: "materialise failed",
	resolve: "resolve failed",
	persist: "persist failed",
	storeRead: "store read failed",
	consentDeclined: "consent declined",
} as const;

/**
 * How a refusal that already reads as a sentence begins. `_editedRefusal` and `_occupiedRefusal`
 * produce them (wording in `managedFileWriter`); `describeRefusal` passes anything starting with one through as is.
 */
const REFUSED_PREFIX = { install: "Not installed", update: "Not updated" } as const;

const UP_TO_DATE: InstallResult = { ok: false, reason: `${RAW.upToDate}: already installed` };

/** What the catalog browser shows for a refused install: a sentence, and the raw reason when it was reworded. */
export interface RefusalNote {
	text: string;
	raw?: string;
	/** "neutral" for a closed DataviewJS review: not an error, nothing was written. */
	tone: "error" | "neutral";
}

/** The sentence for each reworded reason; `p` is one of `REFUSED_PREFIX`. */
function rewordRaw(reason: string, p: string, path: string, update: boolean): string {
	if (reason.startsWith(RAW.checksum) || reason.startsWith(RAW.queryChecksum)) {
		return `${p}: the bundled copy of this collection is damaged, so nothing was written. Reinstalling Story Forge restores it.`;
	}
	if (reason.startsWith(RAW.materialise)) return `${p}: could not write ${path}. Nothing was changed.`;
	if (reason.startsWith(RAW.persist)) {
		return update
			? `${p}: could not save it to the Library, so the previous file was restored.`
			: `${p}: could not save it to the Library, so the file was removed again.`;
	}
	if (reason.startsWith(RAW.storeRead)) return `${p}: could not read the Library's records. Nothing was written.`;
	if (reason.startsWith(RAW.upToDate)) return `${p}: this collection is already installed and up to date.`;
	return `${p}.`;
}

/**
 * Word a refused `install()` for the user (Q8). The three T7.2 refusals that already read well
 * ("Not updated: … was edited…", "Not installed: … already exists…", "…: could not read …") pass
 * through word for word. Every other reason gets one sentence plus its raw text. `path` is the
 * file the install was going to write; `update` picks "Not updated" over "Not installed".
 */
export function describeRefusal(reason: string, path: string, update: boolean): RefusalNote {
	const p = update ? REFUSED_PREFIX.update : REFUSED_PREFIX.install;
	if (reason.startsWith(REFUSED_PREFIX.install) || reason.startsWith(REFUSED_PREFIX.update)) return { text: reason, tone: "error" };
	if (reason === RAW.consentDeclined) {
		return { text: `${p}. You closed the review, so nothing was written.`, tone: "neutral" };
	}
	return { text: rewordRaw(reason, p, path, update), raw: reason, tone: "error" };
}

/**
 * Where a stale record's file is: its `generated.filePath`, else its `source` for a
 * `kind:"collection"` record (ADR-35: a path). A legacy `kind:"view"` Bases record keeps YAML in
 * `source`, not a path, so its update is written to `fallback` (the current folder).
 */
export function installedPath(stale: ViewRecord, fallback: string): string {
	if (stale.generated !== undefined) return stale.generated.filePath;
	return stale.kind === "collection" ? stale.source : fallback;
}

/** An updated record keeps what the user chose on the record it replaces. */
function keepUserChoices(fresh: ViewRecord, stale: ViewRecord): ViewRecord {
	return {
		...fresh,
		enabled: stale.enabled,
		surfaces: { ...stale.surfaces },
		command: stale.command,
		...(stale.commandName !== undefined ? { commandName: stale.commandName } : {}),
		...(stale.commandLabel !== undefined ? { commandLabel: stale.commandLabel } : {}),
	};
}

/** Does `entry` use a param (a tag, or the folder scope) that `params` gives differently from `record`'s? */
function usesChangedParam(entry: CatalogEntry, record: ViewRecord, params: InstallParams): boolean {
	const used = placeholdersIn(entry.source);
	return usesChangedTag(used, record, params.tags) || usesChangedFolders(used, record, params.folders);
}

/**
 * Do the `used` placeholders include a tag (`tag.<kind>`) that `tags` gives differently from
 * `record`'s `installedParams.tags` (absent: the shipped tags)? Case-sensitive, over normalised
 * maps, as `planSetup`'s `changedTagsOf` (ADR-59).
 */
function usesChangedTag(used: readonly string[], record: ViewRecord, tags: Readonly<EntityTags>): boolean {
	const recorded = normalizeEntityTags(record.installedParams?.tags);
	const current = normalizeEntityTags(tags);
	return KIND_ORDER.some((kind) => used.includes(`tag.${kind}`) && recorded[kind] !== current[kind]);
}

/**
 * Do the `used` placeholders include `folderScope`, recorded with folders that differ from `folders`?
 * A record without recorded folders (installed before spec 015) never is: its catalog version
 * differs anyway, so it is offered an Update instead (ADR-4).
 */
function usesChangedFolders(used: readonly string[], record: ViewRecord, folders: FolderScope): boolean {
	const recorded = record.installedParams?.folders;
	return used.includes(FOLDER_SCOPE_PLACEHOLDER) && recorded !== undefined && !sameFolderScope(recorded, folders);
}

/** A fresh copy of `params`, safe to store on a record. */
function copyParams(params: InstallParams): Resolved["params"] {
	return { tags: { ...params.tags }, folders: { included: [...params.folders.included], excluded: [...params.folders.excluded] } };
}

/** Hand `entry` to the journal sink; a failing sink must not turn a done rewrite into a skip. */
function journal(sink: ManagedEntrySink, entry: ManagedEntry): void {
	try {
		sink(entry);
	} catch (err) {
		console.debug("[StoryForge] CatalogService: journal sink failed", entry.path, err);
	}
}

export interface CatalogServiceDeps {
	app: App;
	gate: ConsentGate;
	store: ViewStore;
	/** Vault folder where curated .base files are materialised. Default "00 Meta/Bases". */
	curatedBasesFolder: string;
	/** The entity tags in force (`registry.current()`), read per install. Absent: the shipped tags. */
	tags?: () => Readonly<EntityTags>;
	/** The folder scope a `{{sf:folderScope}}` item expands to, read per install (spec 015). Absent: `DEFAULT_FOLDER_SCOPE`. */
	folders?: () => FolderScope;
}

// ---------------------------------------------------------------------------
// CatalogService
// ---------------------------------------------------------------------------

/**
 * Stateless service for browsing and installing curated catalog entries.
 *
 * The index is injected at construction time (from the bundled asset or a test
 * fixture) — never fetched from the network and never read from dist/ at runtime.
 */
export class CatalogService {
	private readonly index: CatalogIndex;
	private readonly deps: CatalogServiceDeps;

	constructor(index: CatalogIndex, deps: CatalogServiceDeps) {
		this.index = index;
		this.deps = deps;
	}

	/** Return all entries from the injected index. */
	getEntries(): CatalogEntry[] {
		return this.index.entries;
	}

	/**
	 * Where a fresh install of `entry` writes: `<Folder for collections from the repo>/<id>.base`
	 * for a Bases entry, `<id>.md` for a Dataview note. The catalog browser shows it as "Installs to".
	 */
	targetPath(entry: CatalogEntry): string {
		return this._targetPath(entry, entry.engine === "bases" ? "base" : "md");
	}

	/**
	 * Install a catalog entry by id.
	 *
	 * Follows the curated-install algorithm (SDD Runtime View):
	 * VERIFY → MATERIALISE → PERSIST.
	 *
	 * Never throws — always returns InstallResult. If PERSIST fails after
	 * MATERIALISE, the write is undone to avoid partial state.
	 */
	async install(id: string): Promise<InstallResult> {
		const entry = this.index.entries.find((e) => e.id === id);
		if (!entry) {
			return { ok: false, reason: `not-found: no catalog entry with id "${id}"` };
		}

		switch (entry.engine) {
			case "bases":
				return this._installBasesEntry(entry);
			case "dataview-dql":
			case "dataviewjs":
				return this._installDataviewEntry(entry);
			default: {
				// Exhaustive guard: a future CatalogEntry variant must be handled here
				// before it reaches production. This will fail to compile until done.
				const _exhaustive: never = entry;
				return { ok: false, reason: `unsupported engine: ${String(_exhaustive)}` };
			}
		}
	}

	/**
	 * The installs a change to `params` touches (spec 011 ADR-60, mirroring ADR-59 for story files;
	 * spec 015): a catalog install whose catalog version is unchanged (`catalogChecksum` equals the
	 * index entry's; a moved-on version is an Update instead) and whose source uses a tag that
	 * differs, case-sensitively, from the one its record was written with, or the folder scope when
	 * its recorded folders differ from `params.folders`. Unedited → `retag`; edited or unreadable →
	 * `skip-edited`. Left out: legacy records without `catalogChecksum`, records without recorded
	 * folders for a folder change, DataviewJS installs (ADR-62: rewriting them would change code
	 * the user consented to), and installs whose file is gone. Writes nothing; a store read failure rejects.
	 */
	async planReresolve(params: InstallParams): Promise<CatalogRetagItem[]> {
		const items: CatalogRetagItem[] = [];
		for (const [viewId, record] of Object.entries(await this.deps.store.getViews())) {
			const target = this._retagTarget(record, params);
			if (target === null) continue;
			const action = await this._retagAction(target.path, record);
			if (action !== null) items.push({ viewId, path: target.path, action });
		}
		return items;
	}

	/**
	 * Rewrite the `retag` items with `params` (SDD Primary Flow 6.4): each is checked again just
	 * before writing (still a retag, source verified, file unedited), written through the Vault API,
	 * and its record updated in place (catalog version and user choices kept). `sink` gets one
	 * `managed` entry per rewritten file. An item that fails is skipped with its reason, its file and
	 * record as they were (it stays a pending retag), and the others go on. Never throws.
	 */
	async reresolve(items: readonly CatalogRetagItem[], params: InstallParams, sink: ManagedEntrySink): Promise<CatalogRetagResult> {
		const result: CatalogRetagResult = { updated: [], skipped: [] };
		for (const item of items) {
			const reason = item.action === "retag" ? await this._retagOne(item, params, sink) : RETAG_SKIP.edited;
			if (reason === null) result.updated.push({ viewId: item.viewId, path: item.path });
			else result.skipped.push({ path: item.path, reason });
		}
		return result;
	}

	// ---------------------------------------------------------------------------
	// Private — re-resolve (spec 011 T5.3, spec 015 T3.2)
	// ---------------------------------------------------------------------------

	/** `record`'s catalog entry and file when `params` make it a re-resolve candidate; else null. */
	private _retagTarget(record: ViewRecord, params: InstallParams): { entry: CatalogEntry; path: string } | null {
		const entry = this.index.entries.find((e) => e.id === record.catalogId);
		if (entry === undefined || entry.engine === "dataviewjs") return null;
		if (record.catalogChecksum === undefined || record.catalogChecksum !== entry.checksum) return null;
		if (record.installedSourceChecksum === undefined) return null;
		if (!usesChangedParam(entry, record, params)) return null;
		const path = installedPath(record, this._targetPath(entry, entry.engine === "bases" ? "base" : "md"));
		return { entry, path };
	}

	/** `retag` when the file at `path` is what `record` installed, `skip-edited` when not; null when it is gone. */
	private async _retagAction(path: string, record: ViewRecord): Promise<CatalogRetagItem["action"] | null> {
		const read = await readExisting(this.deps.app, path, REFUSED_PREFIX.update);
		if ("absent" in read) return null;
		if ("refusal" in read) return "skip-edited";
		return (await computeChecksum(read.content)) === record.installedSourceChecksum ? "retag" : "skip-edited";
	}

	/** Retag one item; null when done, else why it was skipped. */
	private async _retagOne(item: CatalogRetagItem, params: InstallParams, sink: ManagedEntrySink): Promise<string | null> {
		try {
			const check = await this._checkRetag(item, params);
			return "reason" in check ? check.reason : await this._applyRetag(item, check, sink);
		} catch (err) {
			return messageOf(err);
		}
	}

	/** The planned item checked again: still a retag of the same file, source intact, file unedited. */
	private async _checkRetag(item: CatalogRetagItem, params: InstallParams): Promise<RetagCheck | { reason: string }> {
		const record = (await this.deps.store.getViews())[item.viewId];
		const target = record === undefined ? null : this._retagTarget(record, params);
		if (record === undefined || target === null || target.path !== item.path) return { reason: RETAG_SKIP.stale };
		const entry = target.entry;
		const mismatch = await this._verifySource(entry);
		if (mismatch !== null) return { reason: mismatch };
		const resolved = await this._resolve(entry, params);
		if ("reason" in resolved) return resolved;
		const read = await readExisting(this.deps.app, item.path, REFUSED_PREFIX.update);
		if ("refusal" in read) return { reason: read.refusal };
		if ("absent" in read) return { reason: RETAG_SKIP.missing };
		if ((await computeChecksum(read.content)) !== record.installedSourceChecksum) return { reason: RETAG_SKIP.edited };
		return { record, entry, resolved, content: read.content };
	}

	/**
	 * Write the resolved text, update the record, journal the change. The new record is computed
	 * before the write, so nothing that can fail runs between the write and the restore. A file that
	 * changed between the check and the write gets its content back and is reported edited; one
	 * deleted in between is trashed again and reported missing; a record that cannot be saved has
	 * its file restored.
	 */
	private async _applyRetag(item: CatalogRetagItem, check: RetagCheck, sink: ManagedEntrySink): Promise<string | null> {
		const after = await this._retaggedRecord(check, item.path);
		let written: Written;
		try {
			written = await this._materialise(check.resolved.text, item.path);
		} catch (err) {
			return `${RETAG_SKIP.write}: ${messageOf(err)}`;
		}
		if (written.previous !== check.content) {
			await this._undoWrite(written);
			return written.previous === null ? RETAG_SKIP.missing : RETAG_SKIP.edited;
		}
		try {
			await this.deps.store.setRecord(item.viewId, after);
		} catch (err) {
			await this._undoWrite(written);
			return `${RAW.persist}: ${messageOf(err)}`;
		}
		journal(sink, {
			kind: "managed", path: written.path, store: "views", id: item.viewId,
			text: { before: written.previous, after: check.resolved.text },
			record: { before: check.record, after },
		});
		return null;
	}

	/** The record after a re-resolve: new okayed, file checksum and params; catalog version and user choices kept. */
	private async _retaggedRecord(check: RetagCheck, path: string): Promise<ViewRecord> {
		const { entry, resolved, record } = check;
		const okayed = entry.engine === "bases"
			? { version: 1, checksum: resolved.checksum }
			: await this._dataviewApproval(entry, resolved.text, path);
		return { ...record, okayed, ...this._installedVersions(entry.checksum, resolved) };
	}

	/** Fail closed on a damaged bundled source, as install does. */
	private async _verifySource(entry: CatalogEntry): Promise<string | null> {
		if (entry.engine !== "bases") return this._verifyDataview(entry);
		const computed = await computeChecksum(entry.source);
		return computed === entry.checksum ? null : `${RAW.checksum}: expected ${entry.checksum}, got ${computed}`;
	}

	// ---------------------------------------------------------------------------
	// Private — bases install path
	// ---------------------------------------------------------------------------

	/**
	 * Install a bases entry atomically:
	 *   duplicate/stale check → (update: edited-file refusal) → materialise → persist.
	 *
	 * Atomic guarantee: if store.setRecord throws after the .base file was written,
	 * the write is undone (best-effort): a new file is removed, a replaced one gets
	 * its previous content back.
	 *
	 * Duplicate detection matches on rec.catalogId === entry.id — the stable slug,
	 * mirroring BrowseOfficialModal's own installed-record lookup (which pairs the
	 * same catalogId match with `isCurrentInstall` to tell "up to date" apart from
	 * "update available" — F7). The paired version comparison is what keeps
	 * BrowseOfficialModal's "Update" affordance working: it also calls install()
	 * on the same entry.id, and a stale record (not `isCurrentInstall`) is
	 * updated in place under its own id (T7.2) rather than
	 * being reported as an already-installed duplicate. Records persisted before
	 * catalogId existed (pre-T4.5) have none; for those we fall back to the
	 * legacy source === source comparison.
	 */
	private async _installBasesEntry(entry: BasesCatalogEntry): Promise<InstallResult> {
		// 1. VERIFY checksum before any side effect.
		const computed = await computeChecksum(entry.source);
		if (computed !== entry.checksum) {
			return {
				ok: false,
				reason: `${RAW.checksum}: expected ${entry.checksum}, got ${computed}`,
			};
		}

		// 1b. RESOLVE the placeholders with the tags in force (ADR-60) and the folder scope (spec 015).
		const resolved = await this._resolve(entry, this._paramsInForce());
		if ("reason" in resolved) return { ok: false, reason: resolved.reason };

		// 2. Duplicate / stale check (see the method docstring and `_findInstalled`).
		const found = await this._findInstalled(entry);
		if (found.state === "up-to-date" || found.state === "failed") return found.result;
		const stale = found.state === "stale" ? found : null;
		const path = stale ? installedPath(stale.record, this._targetPath(entry, "base")) : this._targetPath(entry, "base");
		const refusal = stale
			? await this._editedRefusal(path, {
				whole: stale.record.installedSourceChecksum ?? stale.record.generated?.instanceChecksum ?? stale.record.okayed?.checksum,
			})
			: await this._occupiedRefusal(path, resolved.text);
		if (refusal !== null) return refusal;

		// 3. MATERIALISE: write the resolved .base YAML file into the vault folder.
		let written: Written;
		try {
			written = await this._materialise(resolved.text, path);
		} catch (err) {
			const msg = messageOf(err);
			return { ok: false, reason: `${RAW.materialise}: ${msg}` };
		}
		const writtenPath = written.path;

		// 4. PERSIST: write ViewRecord (ADR-35 shape). On failure, undo the write
		// (remove a new file, restore a replaced one).
		//
		// T7.3 (reduced): nothing regenerates the file, so the record carries no `generated`
		// block. ADR-60: `resolved.checksum` is over the bytes `_materialise` wrote, so it is both
		// the consent token and the whole-file checksum Update compares the file on disk with;
		// `computed` (from VERIFY, the unresolved source) is the catalog version.
		const record: ViewRecord = {
			provenance: "curated",
			enabled: true,
			okayed: { version: 1, checksum: resolved.checksum },
			// ADR-35: source is the vault PATH, not the YAML — the vault file is
			// the single copy (closes the double-copy defect).
			source: writtenPath,
			engine: "bases",
			command: false,
			commandName: entry.name,
			kind: "collection",
			surfaces: defaultSurfaces("bases"),
			// catalogId is the stable entry slug — never changes for an existing entry,
			// survives catalog renames. Used by BrowseOfficialModal for update detection.
			catalogId: entry.id,
			...this._installedVersions(computed, resolved),
			...(entry.description !== undefined ? { description: entry.description } : {}),
		};

		return this._persist(stale, record, written);
	}

	// ---------------------------------------------------------------------------
	// Private — Dataview install path (T7.2)
	// ---------------------------------------------------------------------------

	/**
	 * Install a curated Dataview note: verify → duplicate-check → (DataviewJS: consent) →
	 * materialise `<folder>/<id>.md` → persist. The note lands in the same folder as a `.base`
	 * ("Folder for collections from the repo", P14). The record carries no `generated` block:
	 * the note is copied verbatim and is not a template (ADR-0003 covers `.base` templates).
	 *
	 * `okayed` is what ConsentGate computes from the written note (block checksum, sf-version),
	 * so a DQL entry draws with no modal (PRD F7 AC 8). Drift applies to DataviewJS only: an edited
	 * DQL note simply draws (2026-11-17), an edited DataviewJS note asks again. DataviewJS asks
	 * BEFORE anything is written; a decline writes nothing.
	 */
	private async _installDataviewEntry(entry: DataviewCatalogEntry): Promise<InstallResult> {
		const mismatch = await this._verifyDataview(entry);
		if (mismatch !== null) return { ok: false, reason: mismatch };
		const resolved = await this._resolve(entry, this._paramsInForce());
		if ("reason" in resolved) return { ok: false, reason: resolved.reason };
		const found = await this._findInstalled(entry);
		if (found.state === "up-to-date" || found.state === "failed") return found.result;
		const stale = found.state === "stale" ? found : null;
		const path = stale ? installedPath(stale.record, this._targetPath(entry, "md")) : this._targetPath(entry, "md");
		const refusal = stale
			? await this._editedRefusal(path, installedOf(stale.record))
			: await this._occupiedRefusal(path, resolved.text);
		if (refusal !== null) return refusal;

		const okayed = await this._dataviewApproval(entry, resolved.text, path);
		if (okayed === null) return { ok: false, reason: RAW.consentDeclined };

		let written: Written;
		try {
			written = await this._materialise(resolved.text, path);
		} catch (err) {
			const msg = messageOf(err);
			return { ok: false, reason: `${RAW.materialise}: ${msg}` };
		}
		return this._persist(stale, this._dataviewRecord(entry, path, okayed, resolved), written);
	}

	/** Fail closed: the note's bytes and its one query block must match what the catalog recorded. */
	private async _verifyDataview(entry: DataviewCatalogEntry): Promise<string | null> {
		const computed = await computeChecksum(entry.source);
		if (computed !== entry.checksum) {
			return `${RAW.checksum}: expected ${entry.checksum}, got ${computed}`;
		}
		const blocks = extractQueryBlocks(entry.source);
		const query = blocks.length === 1 ? await computeChecksum(blocks[0]!.body) : null;
		if (query !== entry.queryChecksum) {
			return `${RAW.queryChecksum}: expected ${entry.queryChecksum}, got ${query ?? "no single query block"}`;
		}
		return null;
	}

	/**
	 * DQL: approved by provenance, with the checksum ConsentGate computes from the written (resolved)
	 * note's block. DataviewJS: the full consent modal over that block, before any write.
	 */
	private async _dataviewApproval(entry: DataviewCatalogEntry, text: string, path: string): Promise<{ version: number; checksum: string } | null> {
		// Safe: _resolve (run first) refused any resolved note without exactly one query block.
		const query = extractQueryBlocks(text)[0]!;
		if (entry.engine === "dataview-dql") return { version: entry.version, checksum: await computeChecksum(query.body) };
		return this.deps.gate.requestConsentForQuery({
			engine: entry.engine,
			name: entry.name,
			...(entry.description !== undefined ? { description: entry.description } : {}),
			body: query.body,
			version: entry.version,
			sourcePath: path,
		});
	}

	private _dataviewRecord(entry: DataviewCatalogEntry, path: string, okayed: { version: number; checksum: string }, resolved: Resolved): ViewRecord {
		return {
			provenance: "curated",
			enabled: true,
			okayed,
			source: path,
			engine: entry.engine,
			command: false,
			commandName: entry.name,
			kind: "collection",
			surfaces: defaultSurfaces(entry.engine),
			catalogId: entry.id,
			...this._installedVersions(entry.checksum, resolved),
			...(entry.description !== undefined ? { description: entry.description } : {}),
		};
	}

	// ---------------------------------------------------------------------------
	// Private — shared by both paths
	// ---------------------------------------------------------------------------

	/**
	 * Resolve `entry`'s placeholders with `params`: the tags (ADR-60) and the folder scope (spec 015).
	 * Fails closed, without throwing, on a placeholder that is not a catalog placeholder, a misplaced
	 * folder scope, an empty tag, or a resolved Dataview note that no longer has exactly one query block.
	 */
	private async _resolve(entry: CatalogEntry, params: InstallParams): Promise<Resolved | { reason: string }> {
		let text: string;
		try {
			text = resolveCatalogPlaceholders(entry.source, params);
		} catch (err) {
			return { reason: `${RAW.resolve}: ${messageOf(err)}` };
		}
		if (entry.engine !== "bases" && extractQueryBlocks(text).length !== 1) {
			return { reason: `${RAW.resolve}: the resolved note has no single query block` };
		}
		return { text, checksum: await computeChecksum(text), params: copyParams(params) };
	}

	/**
	 * What an install resolves with: the registry's tags (else the shipped ones) and the settings'
	 * folder scope (else the default, meta folder excluded). For a curated record the global scope
	 * is its collection's scope.
	 */
	private _paramsInForce(): InstallParams {
		return { tags: this.deps.tags?.() ?? DEFAULT_ENTITY_TAGS, folders: this.deps.folders?.() ?? DEFAULT_FOLDER_SCOPE };
	}

	/** What a record says it installed: the catalog version, the file on disk, and the tags and folders. */
	private _installedVersions(catalogChecksum: string, resolved: Resolved): Pick<ViewRecord, "catalogChecksum" | "installedSourceChecksum" | "installedParams"> {
		return { catalogChecksum, installedSourceChecksum: resolved.checksum, installedParams: resolved.params };
	}

	/**
	 * Is `entry` installed? "up-to-date" when a record of it holds its current version
	 * (`isCurrentInstall`); "stale" (with that record's id) when a record of it holds an older
	 * one, so Update replaces that record in place; "none" otherwise. Match by catalogId when the
	 * record has one; fall back to source equality only for pre-T4.5 records that predate it.
	 */
	private async _findInstalled(entry: CatalogEntry): Promise<Lookup> {
		let existing: Record<string, ViewRecord>;
		try {
			existing = await this.deps.store.getViews();
		} catch (err) {
			const msg = messageOf(err);
			return { state: "failed", result: { ok: false, reason: `${RAW.storeRead}: ${msg}` } };
		}
		for (const [id, rec] of Object.entries(existing)) {
			if (rec.catalogId === undefined) {
				if (rec.source === entry.source) return { state: "up-to-date", result: UP_TO_DATE };
				continue;
			}
			if (rec.catalogId !== entry.id) continue;
			if (isCurrentInstall(rec, entry)) return { state: "up-to-date", result: UP_TO_DATE };
			return { state: "stale", id, record: rec };
		}
		return { state: "none" };
	}

	/**
	 * Refuse an Update that would overwrite the user's edits: the file at `path` no longer has the
	 * checksum the stale record installed. `installed.whole` is the whole file's checksum; when a
	 * (pre-`installedSourceChecksum`) Dataview record has none, `installed.queryBlock` is compared
	 * with the note's query block instead. A missing file has nothing to lose, and the update
	 * proceeds. An unreadable file fails closed.
	 */
	private async _editedRefusal(path: string, installed: Installed): Promise<InstallResult | null> {
		const read = await readExisting(this.deps.app, path, REFUSED_PREFIX.update);
		if ("refusal" in read) return { ok: false, reason: read.refusal };
		if ("absent" in read) return null;
		if (await matchesInstalled(read.content, installed)) return null;
		return { ok: false, reason: editedRefusal(path, REFUSED_PREFIX.update) };
	}

	/**
	 * Refuse a fresh install onto a file the catalog did not write (no record of it): it would be
	 * overwritten. A file with exactly the bytes the install would write (`text`, the resolved
	 * source) is the same install with a lost record, and is adopted (`adoptIdentical`, the catalog's
	 * rule only). The entry's source was verified against its checksum before this runs. Checked
	 * before any consent modal.
	 */
	private async _occupiedRefusal(path: string, text: string): Promise<InstallResult | null> {
		const refusal = await checkOccupied(this.deps.app, path, text, REFUSED_PREFIX.install, { adoptIdentical: true });
		return refusal === null ? null : { ok: false, reason: refusal };
	}

	/**
	 * Write `record` — under the stale record's id, keeping what the user set on it (enabled, the
	 * two surfaces, the command), or under a new id. On failure undo the file write: a file that
	 * did not exist is trashed, one that did gets its previous content back.
	 */
	private async _persist(stale: { id: string; record: ViewRecord } | null, record: ViewRecord, written: Written): Promise<InstallResult> {
		const id = stale?.id ?? crypto.randomUUID();
		const merged = stale ? keepUserChoices(record, stale.record) : record;
		try {
			await this.deps.store.setRecord(id, merged);
		} catch (err) {
			await this._undoWrite(written);
			const msg = messageOf(err);
			return { ok: false, reason: `${RAW.persist}: ${msg}` };
		}
		return { ok: true, path: written.path };
	}

	/** Best-effort rollback of `_materialise`; a failure is logged, never masks the original error. */
	private async _undoWrite(written: Written): Promise<void> {
		try {
			await undo(this.deps.app, written);
		} catch {
			console.debug("[StoryForge] CatalogService: rollback failed", written.path);
		}
	}

	// ---------------------------------------------------------------------------
	// Private — vault materialise helper
	// ---------------------------------------------------------------------------

	/**
	 * Write an entry's resolved `text` (`.base` or, T7.2, a Dataview `.md`) to `filePath` through `managedFileWriter`
	 * (Vault API, ADR-41), remembering what was there before so `_persist` can undo the write.
	 * `write` creates every missing folder level of `filePath` first.
	 *
	 * Throws on any vault error — the callers (_installBasesEntry, _installDataviewEntry) catch and
	 * return { ok:false }.
	 */
	private async _materialise(text: string, filePath: string): Promise<Written> {
		return write(this.deps.app, filePath, text);
	}

	/** Where `entry` is written: `<curatedBasesFolder>/<id>.<extension>`. */
	private _targetPath(entry: CatalogEntry, extension: "base" | "md"): string {
		return normalizePath(`${this.deps.curatedBasesFolder}/${entry.id}.${extension}`);
	}
}

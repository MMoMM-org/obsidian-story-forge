/**
 * collectionStore — the Library's data layer (spec 008 F7, Phase 7 T7.1a).
 *
 * Built-in collections and user collections (imported, or installed from the repo)
 * are one ordered list. Each carries an enable checkbox, which is the master, and two
 * surface toggles (Anvil, Workbench) whose values are kept while the checkbox is off
 * (P1, L9). The Cards list is the same idea without surfaces, plus "used by".
 *
 * Pure: no DOM and no Obsidian runtime. All IO goes through `LibraryPort`, which
 * `ViewStore` (records) and the plugin's settings (everything else) satisfy. This module
 * never touches a vault file: removing an entry drops the record, never the file (P16).
 *
 * @ref docs/XDD/specs/008-codex-surface/mockups-library.html — P1, P2, P5, P10, P13, P16, P19, L9
 */

import { BUILT_IN_COLLECTIONS, type BuiltInCollectionDef, type CodexCollection } from "codex/builtinCollections";
import { BUILT_IN_CARD_IDS, CODEX_CARD_REGISTRY } from "codex/builtinCards";
import { globalFolderScope, normalizeFolderList, sameFolderScope, type FolderScope } from "scoping/folderScope";
import { defaultSurfaces, type ViewRecord } from "store/types";
import type { EntityTags } from "tags/entityTags";
import {
	LIBRARY_MIGRATED_HINT_ID,
	type BuiltInCollectionOverride,
	type PluginSettings,
} from "types/index";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Engine = ViewRecord["engine"];
export type Surface = "anvil" | "workbench";
export type SurfaceFlags = Record<Surface, boolean>;
/** Three-valued provenance as the Library shows it (L2, L4). */
export type LibraryProvenance = "built-in" | "from-repo" | "imported";
export type Outcome = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Everything the store reads and writes. `ViewStore` covers the first three members. */
export interface LibraryPort {
	getViews(): Promise<Record<string, ViewRecord>>;
	setRecord(id: string, record: ViewRecord): Promise<void>;
	deleteRecord(id: string): Promise<void>;
	loadSettings(): Promise<PluginSettings>;
	/** Merge `patch` into the persisted settings. */
	saveSettings(patch: Partial<PluginSettings>): Promise<void>;
}

/** A collection row. Assignable to `CodexCollection`, so a pill list feeds `renderCodexTab` as is. */
export interface LibraryCollection extends CodexCollection {
	readonly provenance: LibraryProvenance;
	/** Undefined for a built-in, which is a native tag query. */
	readonly engine?: Engine;
	/** The toggle values, kept while the checkbox is off. */
	readonly surfaces: SurfaceFlags;
	/** What actually shows: the checkbox AND the toggle (L9 table). */
	readonly effective: SurfaceFlags;
	/** The tag in force; `""` when the collection has none (a file or a script is the query). */
	readonly tag: string;
	/** Excluded folders in force (Scope's list unless the built-in has its own), normalised. */
	readonly excludedFolders: readonly string[];
	/** Scope's Included folders, normalised: global only, no collection has its own (spec 015). */
	readonly includedFolders: readonly string[];
	readonly sameAsScope: boolean;
}

/** A Scope write (spec 015): only the lists given are saved. */
export interface ScopePatch {
	readonly included?: readonly string[];
	readonly excluded?: readonly string[];
}

export interface LibraryCard {
	readonly id: string;
	readonly label: string;
	readonly provenance: LibraryProvenance;
	readonly enabled: boolean;
	/** False only for Hero, the fallback Card (P19). */
	readonly canDisable: boolean;
}

/** A built-in's tag is its kind's entity tag (spec 011, ADR-56), so it is not configured here. */
export interface BuiltInConfigPatch {
	/** An own list, or `null` for "same as Scope". */
	readonly excludedFolders?: readonly string[] | null;
}

const HERO_ID = CODEX_CARD_REGISTRY.defaultId;
const BUILT_IN_ENABLED: SurfaceFlags = { anvil: true, workbench: true };

// ---------------------------------------------------------------------------
// Pure model
// ---------------------------------------------------------------------------

function effectiveOf(enabled: boolean, surfaces: SurfaceFlags): SurfaceFlags {
	return { anvil: enabled && surfaces.anvil, workbench: enabled && surfaces.workbench };
}

/** A built-in's tag is its kind's entity tag (ADR-56); a stale stored tag is never read. */
function builtInRow(
	base: BuiltInCollectionDef,
	o: BuiltInCollectionOverride,
	scope: FolderScope,
	entityTags: Readonly<EntityTags>,
): LibraryCollection {
	const enabled = o.enabled ?? true;
	const surfaces = { anvil: o.anvil ?? BUILT_IN_ENABLED.anvil, workbench: o.workbench ?? BUILT_IN_ENABLED.workbench };
	return {
		id: base.id,
		label: base.label,
		provenance: "built-in",
		enabled,
		surfaces,
		effective: effectiveOf(enabled, surfaces),
		tag: entityTags[base.id],
		excludedFolders: o.excludedFolders === undefined ? scope.excluded : normalizeFolderList(o.excludedFolders),
		includedFolders: scope.included,
		sameAsScope: o.excludedFolders === undefined,
	};
}

function basename(path: string): string {
	const file = path.split("/").pop() ?? path;
	const dot = file.lastIndexOf(".");
	return dot > 0 ? file.slice(0, dot) : file;
}

/** The Library label of a record: its command name, else its source file's basename. */
export function recordLabel(rec: Pick<ViewRecord, "commandName" | "source">): string {
	return rec.commandName ?? basename(rec.source);
}

function recordRow(id: string, rec: ViewRecord, scope: FolderScope): LibraryCollection {
	const surfaces = { ...rec.surfaces };
	return {
		id,
		label: recordLabel(rec),
		provenance: rec.provenance === "curated" ? "from-repo" : "imported",
		engine: rec.engine,
		enabled: rec.enabled,
		surfaces,
		effective: effectiveOf(rec.enabled, surfaces),
		tag: rec.generated?.params.tag ?? "",
		excludedFolders: rec.generated ? normalizeFolderList(rec.generated.params.excludedFolders) : scope.excluded,
		includedFolders: scope.included,
		sameAsScope: recordFollowsScope(rec, scope),
	};
}

/**
 * A curated install follows Scope only when the folders it was resolved with are Scope's (spec 015
 * L2); an imported record has no folders of its own, a legacy generated one keeps its own list.
 */
function recordFollowsScope(rec: ViewRecord, scope: FolderScope): boolean {
	if (rec.generated !== undefined) return false;
	if (rec.provenance !== "curated") return true;
	const recorded = rec.installedParams?.folders;
	return recorded !== undefined && sameFolderScope(recorded, scope);
}

/** Built-ins first (shipped order), then the collection records in record order. */
export function buildCollections(
	views: Record<string, ViewRecord>,
	settings: PluginSettings,
	entityTags: Readonly<EntityTags>,
): LibraryCollection[] {
	const scope = globalFolderScope(settings);
	const builtIns = BUILT_IN_COLLECTIONS.map((c) =>
		builtInRow(c, settings.builtInCollections[c.id] ?? {}, scope, entityTags),
	);
	const records = Object.entries(views)
		.filter(([, rec]) => rec.kind === "collection")
		.map(([id, rec]) => recordRow(id, rec, scope));
	return [...builtIns, ...records];
}

/** A row's folder scope: Scope's Included folders plus the row's Excluded folders in force. */
export function collectionFolderScope(row: Pick<LibraryCollection, "includedFolders" | "excludedFolders">): FolderScope {
	return { included: row.includedFolders, excluded: row.excludedFolders };
}

/** Built-in Cards first (registry order), then card records in record order. */
export function buildCards(views: Record<string, ViewRecord>, settings: PluginSettings): LibraryCard[] {
	const builtIns = CODEX_CARD_REGISTRY.list()
		.filter((c) => BUILT_IN_CARD_IDS.has(c.id))
		.map((c): LibraryCard => {
			const canDisable = c.id !== HERO_ID;
			const enabled = !canDisable || !settings.disabledCards.includes(c.id);
			return { id: c.id, label: c.label, provenance: "built-in", enabled, canDisable };
		});
	const records = Object.entries(views)
		.filter(([, rec]) => rec.kind === "card")
		.map(([id, rec]): LibraryCard => ({
			id,
			label: recordLabel(rec),
			provenance: rec.provenance === "curated" ? "from-repo" : "imported",
			enabled: rec.enabled,
			canDisable: true,
		}));
	return [...builtIns, ...records];
}

/** Anvil pills: enabled collections with Anvil on, in Library order. */
export function anvilPills(list: readonly LibraryCollection[]): LibraryCollection[] {
	return list.filter((c) => c.effective.anvil);
}

/** P15: the enabled collections whose Anvil switch is off, in Library order: what "+ Collection" offers. */
export function addableCollections(list: readonly LibraryCollection[]): LibraryCollection[] {
	return list.filter((c) => c.enabled && !c.surfaces.anvil);
}

/** Workbench Codex-tab sections (D3, P6): built-ins with Workbench on. */
export function workbenchSections(list: readonly LibraryCollection[]): LibraryCollection[] {
	return list.filter((c) => c.provenance === "built-in" && c.effective.workbench);
}

/** Workbench tabs (P7): imported and from-repo collections with Workbench on. */
export function workbenchTabs(list: readonly LibraryCollection[]): LibraryCollection[] {
	return list.filter((c) => c.provenance !== "built-in" && c.effective.workbench);
}

/**
 * The collections whose chosen Card is `cardId` (an unknown or absent choice means Hero).
 * Dataview collections never use a Card (P8), so they are left out.
 */
export function collectionsUsingCard(
	cardId: string,
	list: readonly LibraryCollection[],
	cards: readonly LibraryCard[],
	cardByCollection: Record<string, string>,
): LibraryCollection[] {
	const known = new Set(cards.map((c) => c.id));
	const chosen = (id: string): string => {
		const pick = cardByCollection[id];
		return pick !== undefined && known.has(pick) ? pick : HERO_ID;
	};
	return list.filter((c) => c.engine !== "dataview-dql" && c.engine !== "dataviewjs" && chosen(c.id) === cardId);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

const REFUSE = (reason: string): Outcome => ({ ok: false, reason });
const OK: Outcome = { ok: true };
const isOk = (o: Outcome): boolean => o.ok;
const isBuiltInId = (id: string): boolean => BUILT_IN_COLLECTIONS.some((c) => c.id === id);

export class CollectionStore {
	private tail: Promise<void> = Promise.resolve();
	private inFlight = 0;
	/** A record signal was dropped by a host while a write ran, and nothing has signalled since. */
	private droppedSignal = false;
	private readonly listeners = new Set<() => void>();

	/**
	 * @param port        everything the store reads and writes
	 * @param entityTags  the entity tags in use (the plugin's tag registry, spec 011). Read on
	 *                    every collection read, so a built-in shows its kind's current tag.
	 */
	constructor(
		private readonly port: LibraryPort,
		private readonly entityTags: () => Readonly<EntityTags>,
	) {}

	/**
	 * The one change signal (T7.1d1): fires after every write that changed something, once the
	 * change can be read back. Returns the unsubscribe function.
	 */
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener); };
	}

	/**
	 * True from the moment a write is requested until it has run. A host that also listens to `ViewStore` can drop that
	 * store's signal while this is set: the write's own signal follows and covers it.
	 */
	get writing(): boolean {
		return this.inFlight > 0;
	}

	/**
	 * A host that drops the record store's signal while `writing` calls this, so the signal is not
	 * lost when the write turns out to change nothing: the write then signals once anyway.
	 */
	noteDroppedSignal(): void {
		this.droppedSignal = true;
	}

	private notify(): void {
		this.droppedSignal = false;
		for (const listener of [...this.listeners]) {
			try {
				listener();
			} catch (e) {
				console.error("[StoryForge] collection subscriber failed", e);
			}
		}
	}

	// --- reads ---------------------------------------------------------------

	async collections(): Promise<LibraryCollection[]> {
		return buildCollections(await this.port.getViews(), await this.port.loadSettings(), this.entityTags());
	}

	async cards(): Promise<LibraryCard[]> {
		return buildCards(await this.port.getViews(), await this.port.loadSettings());
	}

	/** Scope's Included folders plus the collection's Excluded folders in force; Scope alone for an unknown id. */
	async folderScopeOf(collectionId: string): Promise<FolderScope> {
		const settings = await this.port.loadSettings();
		const row = buildCollections(await this.port.getViews(), settings, this.entityTags()).find((c) => c.id === collectionId);
		return row ? collectionFolderScope(row) : globalFolderScope(settings);
	}

	async anvilPills(): Promise<LibraryCollection[]> {
		return anvilPills(await this.collections());
	}

	async workbenchSections(): Promise<LibraryCollection[]> {
		return workbenchSections(await this.collections());
	}

	async workbenchTabs(): Promise<LibraryCollection[]> {
		return workbenchTabs(await this.collections());
	}

	async usedBy(cardId: string): Promise<LibraryCollection[]> {
		const [views, settings] = [await this.port.getViews(), await this.port.loadSettings()];
		const collections = buildCollections(views, settings, this.entityTags());
		return collectionsUsingCard(cardId, collections, buildCards(views, settings), settings.cardByCollection);
	}

	// --- collection writes ---------------------------------------------------

	/** The checkbox. The surface toggles are not touched (P1). */
	private async setEnabledNow(id: string, enabled: boolean): Promise<Outcome> {
		return this.patchCollection(id, { enabled }, (rec) => ({ ...rec, enabled }));
	}

	/** One surface toggle; saved at once, kept while the checkbox is off. */
	private async setSurfaceNow(id: string, surface: Surface, on: boolean): Promise<Outcome> {
		return this.patchCollection(id, { [surface]: on }, (rec) => ({ ...rec, surfaces: { ...rec.surfaces, [surface]: on } }));
	}

	/** P10: a built-in's excluded folders (its tag is its kind's entity tag, ADR-56). */
	private async configureBuiltInNow(id: string, patch: BuiltInConfigPatch): Promise<Outcome> {
		if (!isBuiltInId(id)) return REFUSE(`"${id}" is not a built-in collection`);
		const next: BuiltInCollectionOverride = { ...(await this.builtInOverride(id)) };
		if (patch.excludedFolders !== undefined) {
			setOrDrop(next, "excludedFolders", patch.excludedFolders === null ? undefined : [...patch.excludedFolders]);
		}
		await this.saveBuiltIn(id, next);
		return OK;
	}

	/**
	 * Scope's Included and/or Excluded folders; only the lists in `patch` are saved. Every row
	 * follows Scope's Included folders, and a built-in with no list of its own its Excluded ones,
	 * so the change must reach everything that shows a row: it is a store write like any other.
	 */
	private async setScopeNow(patch: ScopePatch): Promise<Outcome> {
		const save: Partial<PluginSettings> = {};
		if (patch.included !== undefined) save.includedFolders = [...patch.included];
		if (patch.excluded !== undefined) save.excludedFolders = [...patch.excluded];
		await this.port.saveSettings(save);
		return OK;
	}

	/** P5, P16: drop the record and its Card choice. Never a built-in, never a file. */
	private async removeNow(id: string): Promise<Outcome> {
		if (isBuiltInId(id)) return REFUSE("A built-in collection can be disabled, not removed");
		const rec = (await this.port.getViews())[id];
		if (rec?.kind !== "collection") return REFUSE(`No collection "${id}"`);
		await this.port.deleteRecord(id);
		await this.forgetCardChoices((collectionId) => collectionId === id);
		return OK;
	}

	// --- card writes ---------------------------------------------------------

	/** P19: Hero cannot be disabled. */
	private async setCardEnabledNow(cardId: string, enabled: boolean): Promise<Outcome> {
		if (cardId === HERO_ID && !enabled) return REFUSE("Hero is the fallback Card and cannot be disabled");
		const views = await this.port.getViews();
		const rec = views[cardId];
		if (rec?.kind === "card") {
			await this.port.setRecord(cardId, { ...rec, enabled });
			return OK;
		}
		if (!BUILT_IN_CARD_IDS.has(cardId)) return REFUSE(`No card "${cardId}"`);
		const disabled = (await this.port.loadSettings()).disabledCards.filter((id) => id !== cardId);
		await this.port.saveSettings({ disabledCards: enabled ? disabled : [...disabled, cardId] });
		return OK;
	}

	/** L8c: drop a card record; collections that chose it fall back to Hero. Never a file. */
	private async removeCardNow(cardId: string): Promise<Outcome> {
		if (BUILT_IN_CARD_IDS.has(cardId)) return REFUSE("A built-in Card can be disabled, not removed");
		const rec = (await this.port.getViews())[cardId];
		if (rec?.kind !== "card") return REFUSE(`No card "${cardId}"`);
		await this.port.deleteRecord(cardId);
		const choices = (await this.port.loadSettings()).cardByCollection;
		await this.forgetCardChoices((collectionId) => choices[collectionId] === cardId);
		return OK;
	}

	// --- migration (D2, P13) -------------------------------------------------

	/**
	 * Turn every legacy Dataview / DataviewJS view into an imported collection with
	 * Workbench on and Anvil off, so today's Workbench tabs stay. Returns how many moved.
	 * Idempotent: a moved record is a collection, so a second run finds nothing and writes
	 * nothing. A legacy Bases view has no valid collection shape (its source is YAML, not a
	 * path), so it is left alone.
	 */
	private async migrateNow(): Promise<number> {
		const legacy = Object.entries(await this.port.getViews()).filter(
			([, rec]) => rec.kind === "view" && rec.engine !== "bases",
		);
		// The count first: if this write fails nothing has moved, so a retry still finds the
		// legacy records and announces them. Records first would lose the notice for good.
		if (legacy.length > 0) await this.addToMigrationCount(legacy.length);
		for (const [id, rec] of legacy) {
			await this.port.setRecord(id, {
				...rec,
				kind: "collection",
				// D2: migrated views are listed as imported, even a curated legacy one.
				provenance: "imported",
				surfaces: defaultSurfaces(rec.engine),
			});
		}
		return legacy.length;
	}

	/** The one-time "your views are now collections" line, or null. */
	async migrationNotice(): Promise<{ moved: number } | null> {
		const s = await this.port.loadSettings();
		const shown = s.libraryMigratedCount > 0 && !s.dismissedHints.includes(LIBRARY_MIGRATED_HINT_ID);
		return shown ? { moved: s.libraryMigratedCount } : null;
	}

	/** True when the hint was newly recorded; false when it already was. */
	private async dismissMigrationNoticeNow(): Promise<boolean> {
		const { dismissedHints } = await this.port.loadSettings();
		if (dismissedHints.includes(LIBRARY_MIGRATED_HINT_ID)) return false;
		await this.port.saveSettings({ dismissedHints: [...dismissedHints, LIBRARY_MIGRATED_HINT_ID] });
		return true;
	}

	// --- serialised writes -------------------------------------------------
	// Every write is a read-modify-write on the port, so two un-awaited calls would each
	// read the same state and the second would erase the first. They run one at a time.

	setEnabled(id: string, enabled: boolean): Promise<Outcome> {
		return this.serial(() => this.setEnabledNow(id, enabled), isOk);
	}

	setSurface(id: string, surface: Surface, on: boolean): Promise<Outcome> {
		return this.serial(() => this.setSurfaceNow(id, surface, on), isOk);
	}

	configureBuiltIn(id: string, patch: BuiltInConfigPatch): Promise<Outcome> {
		return this.serial(() => this.configureBuiltInNow(id, patch), isOk);
	}

	setScope(patch: ScopePatch): Promise<Outcome> {
		return this.serial(() => this.setScopeNow(patch), isOk);
	}

	remove(id: string): Promise<Outcome> {
		return this.serial(() => this.removeNow(id), isOk);
	}

	setCardEnabled(cardId: string, enabled: boolean): Promise<Outcome> {
		return this.serial(() => this.setCardEnabledNow(cardId, enabled), isOk);
	}

	removeCard(cardId: string): Promise<Outcome> {
		return this.serial(() => this.removeCardNow(cardId), isOk);
	}

	migrate(): Promise<number> {
		return this.serial(() => this.migrateNow(), (moved) => moved > 0);
	}

	dismissMigrationNotice(): Promise<void> {
		return this.serial(() => this.dismissMigrationNoticeNow(), Boolean).then(() => undefined);
	}

	/** Runs `task` after the earlier writes; signals the listeners when `changed(result)` holds. */
	private serial<T>(task: () => Promise<T>, changed: (result: T) => boolean): Promise<T> {
		this.inFlight++;
		const run = this.tail.then(task).finally(() => { this.inFlight--; });
		this.tail = run.then(() => undefined, () => undefined);
		return run.then(
			(result) => {
				if (changed(result) || this.droppedSignal) this.notify();
				return result;
			},
			(err: unknown) => {
				if (this.droppedSignal) this.notify();
				throw err;
			},
		);
	}

	// --- private -------------------------------------------------------------

	private async addToMigrationCount(moved: number): Promise<void> {
		const s = await this.port.loadSettings();
		if (s.dismissedHints.includes(LIBRARY_MIGRATED_HINT_ID)) return;
		await this.port.saveSettings({ libraryMigratedCount: s.libraryMigratedCount + moved });
	}

	/** Route a collection write to the settings (built-in) or its record. */
	private async patchCollection(
		id: string,
		override: BuiltInCollectionOverride,
		onRecord: (rec: ViewRecord) => ViewRecord,
	): Promise<Outcome> {
		if (isBuiltInId(id)) {
			await this.saveBuiltIn(id, { ...(await this.builtInOverride(id)), ...override });
			return OK;
		}
		const rec = (await this.port.getViews())[id];
		if (rec?.kind !== "collection") return REFUSE(`No collection "${id}"`);
		await this.port.setRecord(id, onRecord(rec));
		return OK;
	}

	private async builtInOverride(id: string): Promise<BuiltInCollectionOverride> {
		return (await this.port.loadSettings()).builtInCollections[id] ?? {};
	}

	private async saveBuiltIn(id: string, override: BuiltInCollectionOverride): Promise<void> {
		const all = (await this.port.loadSettings()).builtInCollections;
		await this.port.saveSettings({ builtInCollections: { ...all, [id]: override } });
	}

	private async forgetCardChoices(shouldForget: (collectionId: string) => boolean): Promise<void> {
		const current = (await this.port.loadSettings()).cardByCollection;
		const kept = Object.fromEntries(Object.entries(current).filter(([id]) => !shouldForget(id)));
		await this.port.saveSettings({ cardByCollection: kept });
	}
}

function setOrDrop<K extends keyof BuiltInCollectionOverride>(
	target: BuiltInCollectionOverride,
	key: K,
	value: BuiltInCollectionOverride[K] | undefined,
): void {
	if (value === undefined) delete target[key];
	else target[key] = value;
}

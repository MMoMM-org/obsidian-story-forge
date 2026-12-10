/**
 * journalTypes — the shared vocabulary of the undo journal (spec 009; v2 entries: spec 011 ADR-63/64).
 *
 * Type-only: the writer (`frontmatterWriter.ts`) and the journal
 * (`undoJournal.ts`) both import from here, which keeps them from importing
 * each other. `JournalGroup`, `PendingReason` and `JournalStore` live here
 * rather than in `undoJournal.ts` for that reason (plan deviation, recorded).
 */
import type { FolderScope } from "../scoping/folderScope";
import type { EntityTags, TaggedEntityKind } from "../tags/entityTags";

/** One frontmatter key's state: absent is not the same as an empty value. */
export type Slot = { readonly present: false } | { readonly present: true; readonly value: unknown };

export interface FieldChange {
	readonly key: string;
	/** What undo writes back. */
	readonly before: Slot;
	/** What undo expects to find, and what redo writes. */
	readonly after: Slot;
}

/** Frontmatter keys of one note (the spec 009 record; a v1 file's `files[]` load as these). */
export interface FieldEntry {
	readonly kind: "field";
	readonly path: string;
	readonly changes: readonly FieldChange[];
	/**
	 * Tag renames only (spec 011, PRD F6-AC2): lower-case hex SHA-256 of the whole note after the
	 * rename. In a `skip-changed` step, undo leaves a note whose text no longer hashes to it, and redo
	 * puts back a note its writes do not bring back to it, so any change since the step is named.
	 */
	readonly afterHash?: string;
}

/** One inline token replaced in a note body. */
export interface TokenEdit {
	/** Offset in the AFTER text (undo applies back to front; redo maps it to the BEFORE text). */
	readonly offset: number;
	readonly before: string;
	readonly after: string;
}

/** Inline tag edits in a note body: the tokens and SHA-256 hashes of the text, never the text (CON-6). */
export interface TokensEntry {
	readonly kind: "tokens";
	readonly path: string;
	/**
	 * Lower-case hex SHA-256 of the INTERMEDIATE text: the final text with these edits reversed and the
	 * new frontmatter still in place (what undo reaches after this entry, and redo starts from).
	 */
	readonly beforeHash: string;
	/** Lower-case hex SHA-256 of the note text after the rename (body and frontmatter). */
	readonly afterHash: string;
	readonly edits: readonly TokenEdit[];
}

/** The entity tag registry changed by a tag change (spec 011). Applied via `UndoTargets.entityTags`. */
export interface EntityTagsSettingEntry {
	readonly kind: "setting";
	readonly key: "entityTags";
	readonly before: Readonly<EntityTags>;
	readonly after: Readonly<EntityTags>;
}

/** Both folder lists changed by a folder change (spec 015). Applied via `UndoTargets.folderScope`. */
export interface FolderScopeSettingEntry {
	readonly kind: "setting";
	readonly key: "folderScope";
	readonly before: FolderScope;
	readonly after: FolderScope;
}

/** A plugin setting change, keyed by the setting; it has no path, so path upkeep leaves it alone. */
export type SettingEntry = EntityTagsSettingEntry | FolderScopeSettingEntry;

/** A file Story Forge generated and rewrote (story files, catalog installs), with its install record. */
export interface ManagedEntry {
	readonly kind: "managed";
	readonly path: string;
	readonly store: "artifacts" | "views";
	readonly id: string;
	/** Story Forge's own generated text; `before` is null when the file did not exist. */
	readonly text: { readonly before: string | null; readonly after: string };
	/** The install record; `before` is null when there was none. `after` carries the checksum undo compares with. */
	readonly record: { readonly before: unknown; readonly after: unknown };
}

/** Where a writer of managed files hands its `managed` entries (story files, catalog installs). */
export type ManagedEntrySink = (entry: ManagedEntry) => void;

export type Entry = FieldEntry | TokensEntry | SettingEntry | ManagedEntry;

/** The entries that name a vault path: the ones rename, delete and prune look at. */
export type PathEntry = Exclude<Entry, SettingEntry>;

/** `overwrite`: spec 009 (ADR-46). `skip-changed`: an entry whose current state is not its `after` is skipped (ADR-64). */
export type StepPolicy = "overwrite" | "skip-changed";

/** What a tag change step says it was, for its notice and control label. */
export interface RetagLabel {
	readonly kind: "retag";
	readonly entityKind: TaggedEntityKind;
	readonly from: string;
	readonly to: string;
}

/** What a folder change step says it was (spec 015): the scope before and after it. */
export interface RescopeLabel {
	readonly kind: "rescope";
	readonly from: FolderScope;
	readonly to: FolderScope;
}

export type StepLabel = RetagLabel | RescopeLabel;

export interface Step {
	readonly id: string;
	readonly at: number;
	readonly policy: StepPolicy;
	readonly label?: StepLabel;
	readonly entries: readonly Entry[];
	/** false when any value exceeds MAX_VALUE_CHARS: kept this session, never persisted (ADR-48). */
	readonly persist: boolean;
}

/** What `beginStep` takes: the step's policy and, optionally, its label. */
export interface StepOptions {
	readonly policy: StepPolicy;
	readonly label?: StepLabel;
}

export interface StepSummary {
	/** The step's id, so a caller can bind an action to it (spec 011 ADR-65). */
	readonly id: string;
	readonly label: string;
	readonly fieldCount: number;
	readonly noteCount: number;
}

export interface ConflictReport {
	readonly path: string;
	readonly key: string;
	/** What the step expected to find. */
	readonly expected: Slot;
	/** What was actually there. */
	readonly found: Slot;
	/** What the undo/redo wrote over it. */
	readonly written: Slot;
}

export type UndoDirection = "undo" | "redo";

/** What `undo` takes (spec 011 ADR-65). */
export interface UndoOptions {
	/** Undo only if this step is on top; another step on top gives a `blocked` outcome, none an `empty` one. */
	readonly expectTop?: string;
}

/** How many field changes each note of the whole step held, by path; only the notice wording reads it (P10). */
export type ChangeCounts = Readonly<Record<string, number>>;

export type UndoOutcome =
	| {
			kind: "applied";
			direction: UndoDirection;
			/** The part of the step that was applied. */
			step: Step;
			conflicts: readonly ConflictReport[];
			failedPaths: readonly string[];
			vanishedPaths: readonly string[];
			changeCounts: ChangeCounts;
			/** Entries left as they were; present only when there is one (spec 011 ADR-64). */
			skipped?: readonly SkippedEntry[];
	  }
	| { kind: "empty"; direction: UndoDirection }
	| { kind: "refused"; direction: UndoDirection; path: string; reason: "draft" | "write" }
	/**
	 * An explicit step (a tag or folder change) is still open: nothing was written (spec 011 T8.2).
	 * `label` is the open step's, when it has one, so the notice names the change (spec 015).
	 */
	| { kind: "busy"; direction: UndoDirection; label?: StepLabel }
	/** `expectTop` named `step`, but a newer step is above it: nothing was written (ADR-65). */
	| { kind: "blocked"; direction: UndoDirection; step: Step }
	| {
			kind: "failed";
			direction: UndoDirection;
			step: Step;
			vanishedPaths: readonly string[];
			changeCounts: ChangeCounts;
			skipped?: readonly SkippedEntry[];
	  }
	| { kind: "vanished"; direction: UndoDirection; paths: readonly string[]; changeCounts: ChangeCounts; skipped?: readonly SkippedEntry[] }
	/** Nothing was written and nothing failed: every entry left was skipped, and the step is gone. */
	| {
			kind: "skipped";
			direction: UndoDirection;
			skipped: readonly SkippedEntry[];
			vanishedPaths: readonly string[];
			changeCounts: ChangeCounts;
			/** The step's label, for the notice; present only when the step had one. */
			label?: StepLabel;
	  };

/**
 * Why an entry was left as it is. `changed`: its target is no longer in the state the step left it
 * in. `mismatch`: a `tokens` entry's edits did not reproduce the recorded hash (the file is untouched).
 */
export type SkipReason = "changed" | "mismatch";

/** The tag a skipped `setting` entry left in force, for the one kind its step changed. */
export interface KeptTag {
	readonly entityKind: TaggedEntityKind;
	readonly tag: string;
}

/** An entry undo/redo left alone, for the notice: `name` is its path, or the setting's name (`settingEntryName`, journalEntries). */
export interface SkippedEntry {
	readonly kind: Entry["kind"];
	readonly name: string;
	readonly reason: SkipReason;
	/** A `managed` entry's store: story files or collections. */
	readonly store?: ManagedEntry["store"];
	/** A `setting` entry that changed one kind: the tag that stays (spec 011 T6.3, E6). */
	readonly kept?: KeptTag;
}

/** Where `setting` entries are applied: the entity tag registry (`current`/`set`). */
export interface EntityTagsTarget {
	current(): EntityTags;
	set(tags: EntityTags): Promise<void>;
}

/** Where folder scope `setting` entries are applied: both lists of the global scope (`current`/`set`). */
export interface FolderScopeTarget {
	current(): FolderScope;
	set(scope: FolderScope): Promise<void>;
}

/** One install-record store (`ArtifactStore` or `ViewStore`) as `managed` entries need it. Records are opaque here. */
export interface ManagedRecordTarget {
	/** The record stored for `id`, or `undefined` when there is none. */
	get(id: string): Promise<unknown>;
	/** Store `record` for `id`; rejects when it is not a valid record of this store. */
	set(id: string, record: unknown): Promise<void>;
	delete(id: string): Promise<void>;
	/** The "sha256:…" checksum `record` holds for the file it installed, or null when it holds none. */
	checksumOf(record: unknown): string | null;
}

/** What the journal writes besides notes (spec 011 ADR-63), injected by `wireUndoJournal`. */
export interface UndoTargets {
	readonly entityTags: EntityTagsTarget;
	readonly folderScope: FolderScopeTarget;
	readonly managed: Readonly<Record<ManagedEntry["store"], ManagedRecordTarget>>;
}

/** Why a note cannot be undone right now: unsaved text, or a write in flight or pending. */
export type PendingReason = "draft" | "write";

/** Does this vault path have unsaved text, or a write in flight or pending? (ADR-39) */
export type PendingProbe = (path: string) => PendingReason | null;

export interface JournalGroup {
	readonly id: string;
	/** Another holder joins (nesting = join). Each join needs one close. */
	join(): JournalGroup;
	/** The group commits only after `p` settles (resolved or rejected). Returns `p`. */
	track<T>(p: Promise<T>): Promise<T>;
	/** Release one hold. At zero holds and zero unsettled tracked promises, the step commits. */
	close(): void;
	/** Resolves once the group has committed (or was empty). */
	readonly settled: Promise<void>;
}

/** Both stacks, oldest first, top of stack last. */
export interface JournalSnapshot {
	readonly undo: readonly Step[];
	readonly redo: readonly Step[];
}

/**
 * What the journal needs from its persistence file (ADR-40, ADR-48). The
 * store owns validation, the size cap and the write schedule; the journal
 * only hands over snapshots. Steps with `persist: false` are never written.
 */
export interface JournalStore {
	/** Empty snapshot when the file is missing, unreadable or invalid (the store warns). */
	load(): Promise<JournalSnapshot>;
	/** Schedule a debounced save of the whole snapshot. */
	save(snapshot: JournalSnapshot): void;
	/** Write any scheduled save now. */
	flushNow(): Promise<void>;
	/** Delete the file and cancel any scheduled save. */
	remove(): Promise<void>;
}

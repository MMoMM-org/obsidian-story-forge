/**
 * journalStore — the `undo-journal.json` file (spec 009 T2.6, ADR-40, ADR-48; v2: spec 011 ADR-63).
 *
 * The only writer of the file. Always writes version 2; reads version 1 too, as
 * `overwrite` steps of `field` entries. Validation is strict but local: a file
 * that is not JSON, has an unknown version, lacks a stack or repeats a step id
 * gives an empty snapshot; a malformed entry is dropped on its own, and so is a
 * malformed step or one left without entries. Either way one warning, never a
 * throw. Serialises steps with `persist !== false` within a 1 MiB cap, and
 * writes at most once a second: a save after a quiet second is written at once,
 * the saves of the following second together at its end (#68). A failed read,
 * write or remove is a warning: no throw crosses the journal boundary.
 *
 * @ref docs/XDD/specs/009-undo-journal/solution.md — Data Storage Changes, ADR-48
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — undo-journal.json v2, ADR-63, ADR-64
 */
import { normalizePath } from "obsidian";
import { normalizeFolderList, type FolderScope } from "scoping/folderScope";
import { fitsPersistLimit } from "undo/undoJournal";
import { KIND_ORDER, type EntityTags, type TaggedEntityKind } from "tags/entityTags";
import type {
	Entry, FieldChange, FieldEntry, JournalSnapshot, JournalStore, ManagedEntry, SettingEntry, Slot, Step, StepLabel,
	StepPolicy, TokenEdit, TokensEntry,
} from "undo/journalTypes";

/** The file may not exceed this many characters (ADR-48). */
export const MAX_FILE_CHARS = 1_048_576;
/**
 * The journal file is written at most once in this many ms (ADR-48). The first save after a quiet
 * spell is written at once, not at the end of it: a window reload or a crash runs no unload code,
 * so a step still waiting would be lost (#68).
 */
export const SAVE_DEBOUNCE_MS = 1_000;
const FILE_VERSION = 2;
/** The spec 009 format, still read (ADR-63). */
const V1 = 1;
const EMPTY: JournalSnapshot = { undo: [], redo: [] };

/** The part of `vault.adapter` (obsidian.d.ts DataAdapter) the store uses. */
export interface StoreAdapter {
	read(normalizedPath: string): Promise<string>;
	write(normalizedPath: string, data: string): Promise<void>;
	exists(normalizedPath: string): Promise<boolean>;
	remove(normalizedPath: string): Promise<void>;
}

export interface JournalStoreDeps {
	readonly adapter: StoreAdapter;
	/** Vault-relative path of the file; see `undoJournalPath`. */
	readonly path: string;
	readonly now?: () => number;
	readonly debounceMs?: number;
}

/** `<manifest.dir>/undo-journal.json`, or under `<configDir>/plugins/<id>` when `dir` is unset (ADR-40). */
export function undoJournalPath(manifest: { readonly id: string; readonly dir?: string }, configDir: string): string {
	const dir = manifest.dir ?? `${configDir}/plugins/${manifest.id}`;
	return normalizePath(`${dir}/undo-journal.json`);
}

export function createJournalStore(deps: JournalStoreDeps): JournalStore {
	const now = deps.now ?? Date.now;
	let pending: JournalSnapshot | null = null;
	let chain: Promise<void> = Promise.resolve();
	const onChain = (task: () => Promise<void>): Promise<void> => {
		// A task that rejects is logged and absorbed, so the chain itself never stays rejected.
		chain = chain.then(task).catch((err: unknown) => {
			console.warn("[StoryForge] Undo journal: a history file task failed.", err);
		});
		return chain;
	};
	const writePending = (): Promise<void> => {
		const snapshot = pending;
		pending = null;
		if (snapshot === null) return chain;
		return onChain(() => writeFile(deps, snapshot, now()));
	};
	const quietMs = deps.debounceMs ?? SAVE_DEBOUNCE_MS;
	// Set while a write happened less than `quietMs` ago; a save meanwhile waits for it to end.
	let busy: number | null = null;
	const endBusy = (): void => {
		busy = null;
		if (pending !== null) writeAndRest();
	};
	const writeAndRest = (): void => {
		void writePending();
		busy = window.setTimeout(endBusy, quietMs);
	};
	const stopWaiting = (): void => {
		if (busy !== null) window.clearTimeout(busy);
		busy = null;
	};
	return {
		load: () => loadFile(deps),
		save: (snapshot) => {
			pending = snapshot;
			if (busy === null) writeAndRest();
		},
		flushNow: () => {
			stopWaiting();
			return writePending();
		},
		remove: () => {
			stopWaiting();
			pending = null;
			return onChain(() => removeFile(deps));
		},
	};
}

async function writeFile(deps: JournalStoreDeps, snapshot: JournalSnapshot, savedAt: number): Promise<void> {
	try {
		// Serialising can throw (a BigInt or cyclic value), so it belongs inside the try.
		await deps.adapter.write(deps.path, serialise(snapshot, savedAt));
	} catch (err) {
		console.warn("[StoryForge] Undo journal: couldn't save the history file; it stays in memory.", err);
	}
}

async function removeFile(deps: JournalStoreDeps): Promise<void> {
	try {
		if (await deps.adapter.exists(deps.path)) await deps.adapter.remove(deps.path);
	} catch (err) {
		console.warn("[StoryForge] Undo journal: couldn't delete the history file.", err);
	}
}

async function loadFile(deps: JournalStoreDeps): Promise<JournalSnapshot> {
	try {
		if (!(await deps.adapter.exists(deps.path))) return EMPTY;
		const parsed = parseFile(await deps.adapter.read(deps.path));
		if (parsed === null) {
			console.warn("[StoryForge] Undo journal: the history file is invalid; starting with an empty history.");
			return EMPTY;
		}
		if (parsed.dropped > 0) {
			console.warn(`[StoryForge] Undo journal: dropped ${parsed.dropped} invalid part(s) of the history file; the rest is kept.`);
		}
		return parsed.snapshot;
	} catch (err) {
		console.warn("[StoryForge] Undo journal: couldn't read the history file; starting with an empty history.", err);
	}
	return EMPTY;
}

// --- serialising ---------------------------------------------------------

/**
 * The file text. Steps are taken undo newest-first, then redo newest-first,
 * until the next one would not fit; older steps are left out (ADR-48), so the
 * undo stack, which the user reaches for first, is kept before redo.
 */
function serialise(snapshot: JournalSnapshot, savedAt: number): string {
	const budget = { used: JSON.stringify({ version: FILE_VERSION, savedAt, undo: [], redo: [] }).length, full: false };
	const undo = takeWithin(budget, snapshot.undo);
	const redo = takeWithin(budget, snapshot.redo);
	return JSON.stringify({ version: FILE_VERSION, savedAt, undo: undo.map(persisted), redo: redo.map(persisted) });
}

interface Budget {
	used: number;
	full: boolean;
}

/** The newest persistable steps of `stack` that still fit; spends from `budget`, which stays full once a step is refused. */
function takeWithin(budget: Budget, stack: readonly Step[]): Step[] {
	const persistable = stack.filter((s) => s.persist);
	const kept: Step[] = [];
	for (const step of persistable.reverse()) {
		const cost = JSON.stringify(persisted(step)).length + (kept.length > 0 ? 1 : 0); // the comma before all but a stack's first
		if (budget.full || budget.used + cost > MAX_FILE_CHARS) {
			budget.full = true;
			break;
		}
		budget.used += cost;
		kept.unshift(step);
	}
	return kept;
}

/** Fields are listed one by one, so nothing outside the file format reaches the file. */
function persisted(step: Step): unknown {
	const label = step.label === undefined ? {} : { label: persistedLabel(step.label) };
	return { id: step.id, at: step.at, policy: step.policy, ...label, entries: step.entries.map(persistedEntry) };
}

function persistedLabel(l: StepLabel): unknown {
	if (l.kind === "rescope") return { kind: l.kind, from: pickScope(l.from), to: pickScope(l.to) };
	return { kind: l.kind, entityKind: l.entityKind, from: l.from, to: l.to };
}

function persistedEntry(e: Entry): unknown {
	switch (e.kind) {
		case "field":
			return { kind: e.kind, path: e.path, changes: e.changes.map(persistedChange), ...(e.afterHash === undefined ? {} : { afterHash: e.afterHash }) };
		case "tokens":
			return { kind: e.kind, path: e.path, beforeHash: e.beforeHash, afterHash: e.afterHash, edits: e.edits.map((t) => ({ offset: t.offset, before: t.before, after: t.after })) };
		case "setting":
			return persistedSetting(e);
		case "managed":
			// `?? null`: JSON drops an undefined property, and the reader requires both keys.
			return { kind: e.kind, path: e.path, store: e.store, id: e.id, text: { before: e.text.before, after: e.text.after }, record: { before: e.record.before ?? null, after: e.record.after ?? null } };
	}
}

function persistedSetting(e: SettingEntry): unknown {
	if (e.key === "folderScope") return { kind: e.kind, key: e.key, before: pickScope(e.before), after: pickScope(e.after) };
	return { kind: e.kind, key: e.key, before: pickTags(e.before), after: pickTags(e.after) };
}

function persistedChange(c: FieldChange): unknown {
	return { key: c.key, before: persistedSlot(c.before), after: persistedSlot(c.after) };
}

function persistedSlot(s: Slot): unknown {
	return s.present ? { v: s.value } : {};
}

function pickTags(tags: Readonly<EntityTags>): EntityTags {
	return Object.fromEntries(KIND_ORDER.map((k) => [k, tags[k]])) as EntityTags;
}

/** Both lists, normalised; other keys are not kept. */
function pickScope(scope: FolderScope): FolderScope {
	return { included: normalizeFolderList(scope.included), excluded: normalizeFolderList(scope.excluded) };
}

// --- validating ----------------------------------------------------------

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isNonEmptyArray = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0;
const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v !== "";
const SHA256_HEX = /^[0-9a-f]{64}$/;
const isHash = (v: unknown): v is string => typeof v === "string" && SHA256_HEX.test(v);
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((item) => typeof item === "string");
const POLICIES: readonly StepPolicy[] = ["overwrite", "skip-changed"];
const STORES: readonly ManagedEntry["store"][] = ["artifacts", "views"];

/** What a load kept, and how many entries and steps it dropped as malformed. */
interface Parsed {
	readonly snapshot: JournalSnapshot;
	readonly dropped: number;
}

/** Counts what the readers drop, so `loadFile` can warn once. */
interface Drops {
	count: number;
}

/** The snapshot, or null when the text is not a version 1 or 2 file as a whole. */
function parseFile(text: string): Parsed | null {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	if (!isObject(raw) || (raw.version !== FILE_VERSION && raw.version !== V1)) return null;
	const readStep = raw.version === V1 ? parseV1Step : parseStep;
	const drops: Drops = { count: 0 };
	const ids = new Set<string>();
	const undo = parseStack(raw.undo, ids, (s) => readStep(s, drops), drops);
	const redo = parseStack(raw.redo, ids, (s) => readStep(s, drops), drops);
	return undo === null || redo === null ? null : { snapshot: { undo, redo }, dropped: drops.count };
}

/** The valid steps of a stack; null when it is not an array or repeats an id (the file is then not trusted). */
function parseStack(raw: unknown, ids: Set<string>, readStep: (raw: unknown) => Step | null, drops: Drops): Step[] | null {
	if (!Array.isArray(raw)) return null;
	const steps: Step[] = [];
	for (const item of raw) {
		const step = readStep(item);
		if (step === null) {
			drops.count += 1;
			continue;
		}
		if (ids.has(step.id)) return null;
		ids.add(step.id);
		steps.push(step);
	}
	return steps;
}

/** The id and time every step has; null when either is malformed. */
function stepShell(raw: unknown): { id: string; at: number; raw: Json } | null {
	if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.at !== "number" || !Number.isFinite(raw.at)) return null;
	return { id: raw.id, at: raw.at, raw };
}

/** A v1 step: `files[]` become `field` entries, the policy is `overwrite` (ADR-63). */
function parseV1Step(raw: unknown, drops: Drops): Step | null {
	const shell = stepShell(raw);
	if (shell === null) return null;
	const files = Array.isArray(shell.raw.files) ? shell.raw.files : [];
	const entries = keepValid(files.map(parseField), drops);
	return withEntries(shell, "overwrite", undefined, entries);
}

function parseStep(raw: unknown, drops: Drops): Step | null {
	const shell = stepShell(raw);
	if (shell === null || !POLICIES.includes(shell.raw.policy as StepPolicy)) return null;
	const label = shell.raw.label === undefined ? undefined : parseLabel(shell.raw.label);
	if (label === null) return null;
	const items = Array.isArray(shell.raw.entries) ? shell.raw.entries : [];
	return withEntries(shell, shell.raw.policy as StepPolicy, label, keepValid(items.map(parseEntry), drops));
}

/** The step, or null when no entry survived (an empty step undoes nothing). */
function withEntries(shell: { id: string; at: number }, policy: StepPolicy, label: StepLabel | undefined, entries: Entry[]): Step | null {
	if (entries.length === 0) return null;
	const labelled = label === undefined ? {} : { label };
	return { id: shell.id, at: shell.at, policy, ...labelled, entries, persist: fitsPersistLimit(entries) };
}

function keepValid(entries: readonly (Entry | null)[], drops: Drops): Entry[] {
	const kept = entries.filter((e): e is Entry => e !== null);
	drops.count += entries.length - kept.length;
	return kept;
}

function parseLabel(raw: unknown): StepLabel | null {
	if (!isObject(raw)) return null;
	return raw.kind === "rescope" ? parseRescope(raw) : parseRetag(raw);
}

function parseRetag(raw: Json): StepLabel | null {
	if (raw.kind !== "retag" || !KIND_ORDER.includes(raw.entityKind as TaggedEntityKind)) return null;
	if (!isNonEmptyString(raw.from) || !isNonEmptyString(raw.to)) return null;
	return { kind: "retag", entityKind: raw.entityKind as TaggedEntityKind, from: raw.from, to: raw.to };
}

function parseRescope(raw: Json): StepLabel | null {
	const from = parseScope(raw.from);
	const to = parseScope(raw.to);
	return from === null || to === null ? null : { kind: "rescope", from, to };
}

function parseEntry(raw: unknown): Entry | null {
	if (!isObject(raw)) return null;
	switch (raw.kind) {
		case "field":
			return parseField(raw);
		case "tokens":
			return parseTokens(raw);
		case "setting":
			return parseSetting(raw);
		case "managed":
			return parseManaged(raw);
		default:
			return null;
	}
}

function parseField(raw: unknown): FieldEntry | null {
	if (!isObject(raw) || !isNonEmptyString(raw.path) || !isNonEmptyArray(raw.changes)) return null;
	if (raw.afterHash !== undefined && !isHash(raw.afterHash)) return null;
	const changes = raw.changes.map(parseChange);
	if (changes.some((c) => c === null)) return null;
	const hash = raw.afterHash === undefined ? {} : { afterHash: raw.afterHash };
	return { kind: "field", path: raw.path, changes: changes as FieldChange[], ...hash };
}

function parseChange(raw: unknown): FieldChange | null {
	if (!isObject(raw) || typeof raw.key !== "string") return null;
	const before = parseSlot(raw.before);
	const after = parseSlot(raw.after);
	return before === null || after === null ? null : { key: raw.key, before, after };
}

/** `{}` is an absent key, `{"v": x}` a present one; anything else is malformed. */
function parseSlot(raw: unknown): Slot | null {
	if (!isObject(raw)) return null;
	const keys = Object.keys(raw);
	if (keys.length === 0) return { present: false };
	return keys.length === 1 && keys[0] === "v" ? { present: true, value: raw.v } : null;
}

function parseTokens(raw: Json): TokensEntry | null {
	if (!isNonEmptyString(raw.path) || !isHash(raw.beforeHash) || !isHash(raw.afterHash) || !isNonEmptyArray(raw.edits)) return null;
	const edits = raw.edits.map(parseTokenEdit);
	if (edits.some((t) => t === null)) return null;
	return { kind: "tokens", path: raw.path, beforeHash: raw.beforeHash, afterHash: raw.afterHash, edits: edits as TokenEdit[] };
}

function parseTokenEdit(raw: unknown): TokenEdit | null {
	if (!isObject(raw) || !Number.isInteger(raw.offset) || (raw.offset as number) < 0) return null;
	if (typeof raw.before !== "string" || typeof raw.after !== "string") return null;
	return { offset: raw.offset as number, before: raw.before, after: raw.after };
}

function parseSetting(raw: Json): SettingEntry | null {
	if (raw.key === "folderScope") return parseFolderScopeSetting(raw);
	if (raw.key !== "entityTags") return null;
	const before = parseTags(raw.before);
	const after = parseTags(raw.after);
	return before === null || after === null ? null : { kind: "setting", key: "entityTags", before, after };
}

function parseFolderScopeSetting(raw: Json): SettingEntry | null {
	const before = parseScope(raw.before);
	const after = parseScope(raw.after);
	return before === null || after === null ? null : { kind: "setting", key: "folderScope", before, after };
}

/** Both lists as arrays of strings, normalised; other keys are not kept. */
function parseScope(raw: unknown): FolderScope | null {
	if (!isObject(raw) || !isStringList(raw.included) || !isStringList(raw.excluded)) return null;
	return pickScope({ included: raw.included, excluded: raw.excluded });
}

/** Every tag kind as a non-empty string; other keys are not kept. */
function parseTags(raw: unknown): EntityTags | null {
	if (!isObject(raw) || !KIND_ORDER.every((k) => isNonEmptyString(raw[k]))) return null;
	return pickTags(raw as EntityTags);
}

function parseManaged(raw: Json): ManagedEntry | null {
	if (!isNonEmptyString(raw.path) || !STORES.includes(raw.store as ManagedEntry["store"]) || !isNonEmptyString(raw.id)) return null;
	const { text, record } = raw;
	if (!isObject(text) || (text.before !== null && typeof text.before !== "string") || typeof text.after !== "string") return null;
	if (!isObject(record) || !("before" in record) || !("after" in record)) return null;
	return {
		kind: "managed", path: raw.path, store: raw.store as ManagedEntry["store"], id: raw.id,
		text: { before: text.before, after: text.after }, record: { before: record.before, after: record.after },
	};
}

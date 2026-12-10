/**
 * undoJournal — the two stacks behind "Undo/Redo last change" (spec 009).
 *
 * The writer reports every successful write through `record` (ADR-44); each
 * report is one step on top of the undo stack, and a new step clears redo.
 * `undo`/`redo` run one at a time on a promise chain (ADR-46): undo writes
 * `before` expecting `after`, redo writes `after` expecting `before`, file by
 * file through the late-bound `restore` capability. A conflict is written
 * anyway; the moved step keeps what the write found, so nothing is lost.
 * Failed files stay on top as a reduced step with the same id, and files whose
 * note is gone are dropped. The journal never creates, renames or deletes a note.
 *
 * Before choosing a step, undo/redo run the registered flushers, wait for open groups, then ask
 * the probes about every path of the top step; a busy note refuses and writes nothing (ADR-39).
 *
 * Built so far (T3.4): record, stacks, apply, outcomes, `load` from the store, path upkeep
 * (rename, delete, startup prune), the persistence gate with `flushNow`, gesture groups
 * (ADR-38), probes with flushers, `settle` for the shutdown, and `clear` (T5.5).
 *
 * Journal v2 (spec 011 T6.1): steps hold kind-tagged entries and a policy; an explicit step
 * (`beginStep`/`recordEntry`/`commitStep`) is pushed once and no timer cuts it (ADR-64). Path
 * upkeep and probes look only at entries with a path (ADR-63).
 *
 * Applying v2 entries (T6.2): in `inApplyOrder` (undo: tokens, field, managed, setting; redo the
 * reverse). In a `skip-changed` step a note's `tokens` and `field` entries are applied all-or-nothing
 * (`noteGroup.ts`) and a `field` entry is written only if it still holds its expected value; `tokens`,
 * `managed` and `setting` entries always check (`entryAppliers.ts`). An `overwrite` step applies per
 * entry (spec 009). A skipped entry leaves the step and is named in the outcome's `skipped`. Path
 * upkeep spares an undone creation on the redo stack: its file is absent by design (`expectsNoFile`).
 *
 * Step-bound undo (T6.3, ADR-65): `undo({ expectTop })` undoes only that step; another step on top
 * gives `blocked` (nothing written), a step no longer on the stack `empty`. `peek()` names the ids;
 * `onUndoStack(id)` says whether a step is anywhere on the undo stack, not only on top.
 *
 * While an explicit step is open (a tag change writing the vault), undo and redo refuse with `busy`
 * and write nothing (T8.2): the open step is not on the stack yet, so they would act on the one below.
 *
 * @ref docs/XDD/specs/009-undo-journal/solution.md — ADR-46, ADR-48, Complex Logic
 * @ref docs/XDD/specs/011-configurable-entity-tags/solution.md — ADR-63, ADR-64, ADR-65
 */
import { TFolder, type App, type TAbstractFile, type TFile } from "obsidian";
import type { RestoreFn, RestoreOp, WriteRecorder } from "../inspector/frontmatterWriter";
import type {
	ChangeCounts, ConflictReport, Entry, FieldChange, FieldEntry, JournalSnapshot, JournalStore, PathEntry, SkippedEntry, Slot, Step,
	StepLabel, StepOptions, StepSummary, JournalGroup, PendingProbe, UndoDirection, UndoOptions, UndoOutcome, UndoTargets,
} from "undo/journalTypes";
import { applyManaged, applySetting, applyTokens, type ApplierContext, type Verdict } from "undo/entryAppliers";
import { expectsNoFile, fieldEntries, hasPath, inApplyOrder, noteUnits, skippedEntry, type NoteEntry } from "undo/journalEntries";
import { applyNote, type NoteVerdict } from "undo/noteGroup";
import { outcomeNotice, summariseStep } from "undo/stepLabel";
import { slotsEqual, valueSize } from "undo/yamlValue";

/** Steps kept per stack; the oldest is dropped (ADR-48). */
export const MAX_STEPS = 50;
/** A step holding a longer value (JSON length) is kept this session but never persisted (ADR-48). */
export const MAX_VALUE_CHARS = 16_384;

/** An unclosed group force-commits after this long, with a warning (ADR-38). */
export const GROUP_TIMEOUT_MS = 10_000;

export interface StackPeek {
	readonly undo: StepSummary | null;
	readonly redo: StepSummary | null;
}

export type OutcomeListener = (outcome: UndoOutcome, message: string) => void;

export interface UndoJournal {
	/** Open a gesture group: writes passing it collect into one step (ADR-38). */
	openGroup(): JournalGroup;
	/** Open a group, await `fn`, close it in `finally`. */
	group<T>(fn: (g: JournalGroup) => Promise<T>): Promise<T>;
	/** Ask `probe` about every path of a step before it is applied. @returns the call that removes it */
	registerProbe(probe: PendingProbe): () => void;
	/**
	 * Run `flush` (and await it) before each undo/redo picks its step. @returns the call that removes it
	 * A flusher may write, but must not call `undo`/`redo` itself: it runs inside their queue.
	 */
	registerFlusher(flush: () => Promise<void>): () => void;
	/** Undo the top step; with `expectTop`, only if it is that step (ADR-65). While an explicit step is open: `busy`. */
	undo(options?: UndoOptions): Promise<UndoOutcome>;
	redo(): Promise<UndoOutcome>;
	/** The top step of each stack, with its id. */
	peek(): StackPeek;
	/** Whether step `stepId` is anywhere on the undo stack (ADR-65: a newer step on top does not remove it). */
	onUndoStack(stepId: string): boolean;
	/** Called after any stack change. @returns the call that stops it */
	subscribe(listener: () => void): () => void;
	/** Called with each undo/redo outcome and its notice text. @returns the call that stops it */
	onOutcome(listener: OutcomeListener): () => void;
	/**
	 * Open an explicit step (ADR-64): entries handed to `recordEntry` collect into it, and
	 * `commitStep` pushes it once. No timer commits or splits it, and nothing of it is saved
	 * or shown before the commit. One at a time: a second `beginStep` while one is open throws.
	 * Writes reported through `record` meanwhile stay steps of their own.
	 * @returns the id the step will have on the stack
	 */
	beginStep(options: StepOptions): string;
	/** Add an entry to the open step. With none open it warns and becomes its own `overwrite` step. */
	recordEntry(entry: Entry): void;
	/** Push the open step. @returns its id, or null when it held no entry or none was open (warns) */
	commitStep(): string | null;
	/** Drop the open step without pushing it (an interrupted change leaves no partial undo entry). */
	discardStep(): void;
}

/** The plugin's handle: only `main.ts` holds it (ADR-43). */
export interface OwnedUndoJournal extends UndoJournal, WriteRecorder {
	/** Take the stored stacks; steps recorded before this resolves stay on top. */
	load(): Promise<void>;
	/** A vault `rename`: rewrite the path (a folder: every path under it) on both stacks. */
	onRename(file: TAbstractFile, oldPath: string): Promise<void>;
	/** A vault `delete`: drop the file's records (a folder: those under it) and empty steps. */
	onDelete(file: TAbstractFile): Promise<void>;
	/** Drop every record whose path is no longer a note (renamed or deleted while the plugin was off). */
	pruneUnresolvable(): Promise<void>;
	/**
	 * Persistence on or off: off deletes the file and stops saving; on saves the current state.
	 *
	 * Not guarded against running before `load()`: with persistence off at startup `load()` reads
	 * nothing, and switching on later must save the in-memory state (the file was deleted when it
	 * went off). A caller that has persistence on at startup must `await load()` before it wires
	 * the settings toggle, or this save would replace the stored history before it is read.
	 */
	setPersistence(on: boolean): Promise<void>;
	/**
	 * Empty both stacks, delete the stored file and notify subscribers (ADR-48). Queued like
	 * undo/redo: an apply in flight finishes first, then its settled stacks are emptied. The
	 * emptied state is not saved over the deleted file; the next change saves again.
	 */
	clear(): Promise<void>;
	/**
	 * Finish pending gestures: run the flushers, then wait until no group is open (the
	 * pre-apply part of undo/redo, queued like them). Writes nothing itself. Shutdown runs
	 * it before `flushNow`, so a gesture still pending at unload is in the saved state;
	 * `dispose` would commit an open group without saving it.
	 */
	settle(): Promise<void>;
	/** Write any pending save now (no-op with persistence off). */
	flushNow(): Promise<void>;
	/**
	 * Drop every listener and stop asking the store to save: no new save follows, not even from an
	 * apply in flight. An open explicit step is discarded, not committed. It does not flush. A save
	 * the store has already debounced stays pending there, and is written only by the store's own
	 * timer or `flushNow`.
	 *
	 * Unload order: `await journal.flushNow()` first, then `journal.dispose()`. Disposing first
	 * makes `flushNow` a no-op, so the last change (up to the debounce window) is lost.
	 */
	dispose(): void;
}

export interface UndoJournalDeps {
	readonly app: App;
	/** Late-bound: `installWriteRecorder` runs after the journal exists. */
	readonly restore: () => RestoreFn;
	readonly store: JournalStore;
	/** Whether the history is kept across restarts (`settings.keepUndoHistory`). Read once, then `setPersistence` rules. */
	readonly persist: () => boolean;
	/** Shows one notice per outcome (`new Notice(message)`). */
	readonly notify: (message: string) => void;
	readonly now?: () => number;
	/** Where `setting` and `managed` entries are applied (spec 011). Absent: those entries fail and stay. */
	readonly targets?: UndoTargets;
}

interface Stacks {
	readonly undo: Step[];
	readonly redo: Step[];
}

interface ApplyResult {
	readonly moved: Entry[];
	/** Entries that stay on the stack: their write failed. */
	readonly failed: Entry[];
	readonly vanished: string[];
	readonly conflicts: ConflictReport[];
	/** Entries left as they were; they leave the step (no retry stack). */
	readonly skipped: SkippedEntry[];
}

export function createUndoJournal(deps: UndoJournalDeps): OwnedUndoJournal {
	const stacks: Stacks = { undo: [], redo: [] };
	const subscribers = new Set<() => void>();
	const outcomeListeners = new Set<OutcomeListener>();
	const tell = (): void => runEach(subscribers, (l) => l());
	const gate: Gate = { on: null, disposed: false, loaded: false };
	const persisting = (): boolean => !gate.disposed && (gate.on ??= deps.persist());
	const saveNow = (): void => deps.store.save({ undo: [...stacks.undo], redo: [...stacks.redo] });
	const changed = (): void => {
		if (persisting()) saveNow();
		tell();
	};
	const notify = (message: string): void => isolated(() => deps.notify(message), "notify failed");
	const enqueue = serialQueue();
	const pusher = stepPusher(stacks, deps.now ?? Date.now, changed);
	const pushStep = (entries: readonly Entry[]): void => pusher.push(pusher.next({ policy: "overwrite" }), entries);
	const groups = createGroups(pushStep);
	const explicit = explicitSteps(pusher, pushStep);
	const probes = new Set<PendingProbe>();
	const flushers = new Set<() => Promise<void>>();
	const settlePending = async (): Promise<void> => {
		await runFlushers(flushers);
		await groups.idle();
	};
	const apply = (direction: UndoDirection, expectTop?: string): Promise<UndoOutcome> =>
		enqueue(async () => {
			await settlePending();
			// An open explicit step is not on the stack yet: undo would act on the step below it.
			const busy: UndoOutcome | null = explicit.isOpen() ? busyOutcome(direction, explicit.openLabel()) : null;
			const refused = busy ?? notTop(stacks[direction], direction, expectTop) ?? refusal(stacks[direction][stacks[direction].length - 1], probes, direction);
			const outcome = refused ?? (await applyTop(deps, stacks, direction, changed));
			return announce(outcome, outcomeListeners, notify);
		});
	return {
		record: (path, changes, group) => {
			if (changes.length === 0) return;
			if (group !== undefined && groups.add(group, path, changes)) return;
			if (group !== undefined) console.warn("[StoryForge] Undo journal: a write named a group that is closed or unknown; it becomes its own step.");
			pushStep([{ kind: "field", path, changes: [...changes] }]);
		},
		openGroup: () => groups.open(),
		group: async (fn) => {
			const g = groups.open();
			try {
				return await fn(g);
			} finally {
				g.close();
			}
		},
		registerProbe: (probe) => addTo(probes, probe),
		registerFlusher: (flush) => addTo(flushers, flush),
		undo: (options) => apply("undo", options?.expectTop),
		redo: () => apply("redo"),
		peek: () => ({ undo: summaryOf(stacks.undo), redo: summaryOf(stacks.redo) }),
		onUndoStack: (stepId) => stacks.undo.some((s) => s.id === stepId),
		subscribe: (listener) => addTo(subscribers, listener),
		onOutcome: (listener) => addTo(outcomeListeners, listener),
		beginStep: (options) => explicit.begin(options),
		recordEntry: (entry) => explicit.add(entry),
		commitStep: () => explicit.commit(),
		discardStep: () => explicit.discard(),
		load: () => enqueue(() => (persisting() && !gate.loaded ? loadInto(deps.store, stacks, changed, tell, gate) : undefined)),
		setPersistence: (on) => {
			gate.on = on;
			if (on) saveNow();
			return on ? Promise.resolve() : deps.store.remove();
		},
		clear: () => enqueue(() => {
			stacks.undo.length = 0;
			stacks.redo.length = 0;
			tell();
			return deps.store.remove();
		}),
		settle: () => enqueue(settlePending),
		flushNow: () => (persisting() ? deps.store.flushNow() : Promise.resolve()),
		// Queued, like undo/redo: an apply in flight holds its step and file list, so
		// a path edit must wait for it to settle, then act on the settled stacks.
		onRename: (file, oldPath) => enqueue(() => rewriteAll(stacks, changed, (p) => renamedPath(p, file, oldPath))),
		onDelete: (file) => enqueue(() => dropAll(stacks, changed, (p) => isUnder(file, p))),
		pruneUnresolvable: () => enqueue(() => dropAll(stacks, changed, (p) => deps.app.vault.getFileByPath(p) === null)),
		dispose: () => {
			gate.disposed = true;
			subscribers.clear();
			outcomeListeners.clear();
			probes.clear();
			flushers.clear();
			groups.closeAll();
			explicit.discard();
		},
	};
}

/** Run every flusher at once and wait for all; one that fails is logged and the rest still count. */
async function runFlushers(flushers: ReadonlySet<() => Promise<void>>): Promise<void> {
	const runs = [...flushers].map(async (flush) => {
		try {
			await flush();
		} catch (err) {
			console.warn("[StoryForge] Undo journal: a flusher failed; continuing.", err);
		}
	});
	await Promise.all(runs);
}

/**
 * The outcome when `expectTop` names a step that is not on top (ADR-65): `blocked` while it is
 * lower on the stack, `empty` when it is gone. Null when it is on top, or none was named.
 */
function notTop(stack: readonly Step[], dir: UndoDirection, expectTop: string | undefined): UndoOutcome | null {
	if (expectTop === undefined || stack[stack.length - 1]?.id === expectTop) return null;
	const step = stack.find((s) => s.id === expectTop);
	return step === undefined ? { kind: "empty", direction: dir } : { kind: "blocked", direction: dir, step };
}

/**
 * The refusal for `step`, or null when no probe reports its notes busy. Paths go in step order,
 * probes in registration order; the first busy answer wins. No step: nothing to refuse.
 */
function refusal(step: Step | undefined, probes: ReadonlySet<PendingProbe>, dir: UndoDirection): UndoOutcome | null {
	if (step === undefined) return null;
	for (const { path } of step.entries.filter(hasPath)) {
		for (const probe of probes) {
			const reason = askProbe(probe, path);
			if (reason !== null) return { kind: "refused", direction: dir, path, reason };
		}
	}
	return null;
}

/** A probe that throws counts as not busy: it is logged, and undo is not held hostage by it. */
function askProbe(probe: PendingProbe, path: string): ReturnType<PendingProbe> {
	try {
		return probe(path);
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: a pending-work probe failed for ${path}; treating it as not busy.`, err);
		return null;
	}
}

/** One notice per outcome: every listener gets it with the outcome, then `notify` shows it. */
function announce(outcome: UndoOutcome, listeners: ReadonlySet<OutcomeListener>, notify: (m: string) => void): UndoOutcome {
	const message = outcomeNotice(outcome);
	runEach(listeners, (l) => l(outcome, message));
	notify(message);
	return outcome;
}

/** A promise chain: each task starts after the previous one settled, and a rejection never blocks the next. */
function serialQueue(): <T>(task: () => T | Promise<T>) => Promise<T> {
	let tail: Promise<unknown> = Promise.resolve();
	return <T>(task: () => T | Promise<T>): Promise<T> => {
		const run = tail.then(task);
		tail = run.catch(() => undefined);
		return run;
	};
}

/** A rename's new path for `path`, or `path` itself when the rename does not touch it. */
function renamedPath(path: string, file: TAbstractFile, oldPath: string): string {
	if (path === oldPath) return file.path;
	// Folders only, and only below `oldPath + "/"`: "Notes" must not touch "Notes2/x.md".
	const below = file instanceof TFolder && path.startsWith(`${oldPath}/`);
	return below ? file.path + path.slice(oldPath.length) : path;
}

/** Whether a record at `path` is the deleted file, or sits under the deleted folder. */
function isUnder(file: TAbstractFile, path: string): boolean {
	return path === file.path || (file instanceof TFolder && path.startsWith(`${file.path}/`));
}

/**
 * Rewrite record paths on both stacks. Obsidian never renames onto an existing
 * note, so a record already at the new path in the same step is stale: the
 * renamed record wins and the stale one is dropped, keeping one record per path.
 */
function rewriteAll(stacks: Stacks, changed: () => void, rename: (path: string) => string): void {
	let touched = false;
	for (const stack of [stacks.undo, stacks.redo]) {
		stack.forEach((step, i) => {
			if (!step.entries.some((e) => hasPath(e) && rename(e.path) !== e.path)) return;
			stack[i] = { ...step, entries: renamedEntries(step.entries, rename) };
			touched = true;
		});
	}
	if (touched) changed();
}

/** A record that stays put but sits where another record in the step is being renamed to: the renamed one wins. */
function isStaleTarget(e: PathEntry, paths: readonly PathEntry[], rename: (path: string) => string): boolean {
	if (rename(e.path) !== e.path) return false;
	return paths.some((o) => o !== e && rename(o.path) !== o.path && rename(o.path) === e.path);
}

/** Path entries renamed (stale targets dropped); entries without a path pass through unchanged. */
function renamedEntries(entries: readonly Entry[], rename: (path: string) => string): Entry[] {
	const paths = entries.filter(hasPath);
	const kept = entries.filter((e) => !hasPath(e) || !isStaleTarget(e, paths, rename));
	return kept.map((e) => (hasPath(e) ? { ...e, path: rename(e.path) } : e));
}

/**
 * Drop the path entries whose path matches, then any step left with no entries, on both stacks. An
 * entry that expects its file to be absent (an undone creation on redo) is kept: the file is gone
 * because the undo trashed it, and redo creates it again.
 */
function dropAll(stacks: Stacks, changed: () => void, drop: (path: string) => boolean): void {
	let touched = false;
	for (const side of ["undo", "redo"] as const) {
		const stack = stacks[side];
		const next: Step[] = [];
		for (const step of stack) {
			const entries = step.entries.filter((e) => !hasPath(e) || expectsNoFile(e, side) || !drop(e.path));
			if (entries.length !== step.entries.length) touched = true;
			if (entries.length === step.entries.length) next.push(step);
			else if (entries.length > 0) next.push({ ...step, entries });
		}
		stack.splice(0, stack.length, ...next);
	}
	if (touched) changed();
}

/** A step's identity and options before its entries are known. */
type StepHead = Pick<Step, "id" | "at" | "policy" | "label">;

interface StepPusher {
	/** A fresh head: id `u-<at>-<counter>`, taken now. */
	next(options: StepOptions): StepHead;
	/** Put one step on top of undo (clears redo, caps the stack, saves, notifies). No entries: no-op. */
	push(head: StepHead, entries: readonly Entry[]): void;
}

function stepPusher(stacks: Stacks, now: () => number, changed: () => void): StepPusher {
	let seq = 0;
	return {
		next: ({ policy, label }) => {
			const at = now();
			seq += 1;
			return { id: `u-${at}-${seq}`, at, policy, ...(label === undefined ? {} : { label }) };
		},
		push: (head, entries) => {
			if (entries.length === 0) return;
			pushTrimmed(stacks.undo, stepWith(head, entries));
			stacks.redo.length = 0;
			changed();
		},
	};
}

/** The `busy` refusal; it carries the open step's label only when there is one. */
function busyOutcome(direction: UndoDirection, label: StepLabel | undefined): UndoOutcome {
	return label === undefined ? { kind: "busy", direction } : { kind: "busy", direction, label };
}

interface ExplicitSteps {
	isOpen(): boolean;
	openLabel(): StepLabel | undefined;
	begin(options: StepOptions): string;
	add(entry: Entry): void;
	commit(): string | null;
	discard(): void;
}

/** The one explicit step (ADR-64): held in memory until `commit`; no timer, no save before. */
function explicitSteps(pusher: StepPusher, pushAlone: (entries: readonly Entry[]) => void): ExplicitSteps {
	let open: { head: StepHead; entries: Entry[] } | null = null;
	return {
		isOpen: () => open !== null,
		openLabel: () => open?.head.label,
		begin: (options) => {
			if (open !== null) throw new Error(`[StoryForge] Undo journal: step ${open.head.id} is already open; commit or discard it first.`);
			open = { head: pusher.next(options), entries: [] };
			return open.head.id;
		},
		add: (entry) => {
			const copy = structuredClone(entry); // the caller's object may change later; the step must not
			if (open !== null) return void open.entries.push(copy);
			console.warn("[StoryForge] Undo journal: an entry arrived with no step open; it becomes its own step.");
			pushAlone([copy]);
		},
		commit: () => {
			const step = open;
			open = null;
			if (step === null) console.warn("[StoryForge] Undo journal: commitStep was called with no step open.");
			if (step === null || step.entries.length === 0) return null;
			pusher.push(step.head, step.entries);
			return step.head.id;
		},
		discard: () => {
			open = null;
		},
	};
}

/** What a group has collected so far: per file, per key, in first-write order. */
interface GroupState {
	holds: number;
	pending: number;
	done: boolean;
	timer: number | undefined;
	readonly settled: Promise<void>;
	readonly files: Map<string, Map<string, FieldChange>>;
	finish(): void;
}

interface Groups {
	open(): JournalGroup;
	/** Collect the changes; false when `group` is not open here (unknown or already committed). */
	add(group: JournalGroup, path: string, changes: readonly FieldChange[]): boolean;
	closeAll(): void;
	/** Resolves once no group is open, including groups opened while it waited. */
	idle(): Promise<void>;
}

/** Gesture groups (ADR-38): ref-counted holds plus tracked promises; the merged step is pushed once. */
function createGroups(pushStep: (entries: readonly FieldEntry[]) => void): Groups {
	const open = new Set<GroupState>();
	const states = new WeakMap<JournalGroup, GroupState>();
	let seq = 0;
	const create = (): JournalGroup => {
		seq += 1;
		let resolve!: () => void;
		const settled = new Promise<void>((r) => (resolve = r));
		const state: GroupState = {
			holds: 1, pending: 0, done: false, timer: undefined, settled, files: new Map(),
			finish: () => {
				if (state.done) return;
				state.done = true;
				window.clearTimeout(state.timer);
				open.delete(state);
				try {
					pushStep(mergedFiles(state.files));
				} finally {
					resolve();
				}
			},
		};
		const settle = (): void => {
			state.pending -= 1;
			commitIfIdle(state);
		};
		const handle: JournalGroup = {
			id: `g-${seq}`,
			join: () => {
				state.holds += 1;
				return handle;
			},
			// `p.then(settle, settle)` marks p as handled, so a rejection the caller drops is not reported as unhandled.
			track: (p) => {
				state.pending += 1;
				p.then(settle, settle);
				return p;
			},
			close: () => {
				if (state.holds === 0) return;
				state.holds -= 1;
				commitIfIdle(state);
			},
			settled,
		};
		state.timer = window.setTimeout(() => {
			console.warn(`[StoryForge] Undo journal: group ${handle.id} was still open after ${GROUP_TIMEOUT_MS} ms; committing it now.`);
			state.finish();
		}, GROUP_TIMEOUT_MS);
		states.set(handle, state);
		open.add(state);
		return handle;
	};
	return {
		open: create,
		add: (group, path, changes) => {
			const state = states.get(group);
			if (state === undefined || state.done) return false;
			collect(state.files, path, changes);
			return true;
		},
		closeAll: () => [...open].forEach((s) => s.finish()),
		idle: async () => {
			while (open.size > 0) await Promise.all([...open].map((s) => s.settled));
		},
	};
}

function commitIfIdle(state: GroupState): void {
	if (state.holds === 0 && state.pending === 0) state.finish();
}

/** Same key twice: the first `before` stays, the last `after` wins (Implementation Gotchas). */
function collect(files: Map<string, Map<string, FieldChange>>, path: string, changes: readonly FieldChange[]): void {
	const keys = files.get(path) ?? new Map<string, FieldChange>();
	files.set(path, keys);
	for (const c of changes) keys.set(c.key, { key: c.key, before: keys.get(c.key)?.before ?? c.before, after: c.after });
}

/** The collected changes minus those that ended where they began, and files left with none. */
function mergedFiles(files: ReadonlyMap<string, ReadonlyMap<string, FieldChange>>): FieldEntry[] {
	const merged: FieldEntry[] = [];
	for (const [path, keys] of files) {
		const changes = [...keys.values()].filter((c) => !slotsEqual(c.before, c.after));
		if (changes.length > 0) merged.push({ kind: "field", path, changes });
	}
	return merged;
}

/** Journal-wide switches: persistence (null = ask `deps.persist` once), dispose, and whether the file was taken. */
interface Gate {
	on: boolean | null;
	disposed: boolean;
	loaded: boolean;
}

async function loadInto(store: JournalStore, stacks: Stacks, changed: () => void, tell: () => void, gate: Gate): Promise<void> {
	const loaded: JournalSnapshot = await store.load();
	gate.loaded = true; // only a load that read the file counts, so a failed one can be retried
	const fresh = stacks.undo.length === 0 && stacks.redo.length === 0;
	stacks.undo.splice(0, stacks.undo.length, ...[...loaded.undo, ...stacks.undo].slice(-MAX_STEPS));
	if (!fresh) return changed(); // the store's file must now include what was recorded meanwhile
	stacks.redo.splice(0, stacks.redo.length, ...loaded.redo.slice(-MAX_STEPS));
	tell();
}

/** One direction of apply on the top step of its stack (ADR-46, Complex Logic steps 3, 5–7). */
async function applyTop(deps: UndoJournalDeps, stacks: Stacks, dir: UndoDirection, changed: () => void): Promise<UndoOutcome> {
	const step = stacks[dir][stacks[dir].length - 1];
	if (step === undefined) return { kind: "empty", direction: dir };
	const r: ApplyResult = { moved: [], failed: [], vanished: [], conflicts: [], skipped: [] };
	const ctx: ApplierContext = { app: deps.app, targets: deps.targets, restore: deps.restore };
	if (step.policy === "skip-changed") await applyByNote(ctx, step, dir, r);
	else await applyByEntry(deps, ctx, step, dir, r);
	const moved = r.moved.length > 0 ? stepWith(step, r.moved) : null;
	const failed = r.failed.length > 0 ? stepWith(step, r.failed) : null;
	settleStacks(stacks, dir, step, moved, failed);
	if (moved !== null || r.vanished.length > 0 || r.skipped.length > 0) changed();
	return outcomeOf(dir, r, { moved, failed, label: step.label }, countChanges(step));
}

/** `skip-changed`: each note's entries all-or-nothing, `managed` and `setting` entries on their own. */
async function applyByNote(ctx: ApplierContext, step: Step, dir: UndoDirection, r: ApplyResult): Promise<void> {
	for (const unit of noteUnits(inApplyOrder(step.entries, dir))) {
		if (unit.kind === "note") collectNote(r, unit.entries, await applyNote(ctx, unit.entries, dir));
		else collectVerdict(r, unit.entry, await applyOther(ctx, unit.entry, dir));
	}
}

/** `overwrite` (spec 009): entry by entry; a field is written whatever it finds. */
async function applyByEntry(deps: UndoJournalDeps, ctx: ApplierContext, step: Step, dir: UndoDirection, r: ApplyResult): Promise<void> {
	for (const e of inApplyOrder(step.entries, dir)) {
		if (e.kind === "field") await applyFile(deps, e, dir, r);
		else collectVerdict(r, e, await applyOther(ctx, e, dir));
	}
}

function collectNote(r: ApplyResult, group: readonly [NoteEntry, ...NoteEntry[]], v: NoteVerdict): void {
	if (v.kind === "moved") r.moved.push(...v.entries);
	else if (v.kind === "failed") r.failed.push(...group);
	else if (v.kind === "skipped") r.skipped.push(v.skipped);
	else r.vanished.push(group[0].path);
}

/** Dispatch a non-field entry to its applier. */
function applyOther(ctx: ApplierContext, e: Exclude<Entry, FieldEntry>, dir: UndoDirection): Promise<Verdict> {
	switch (e.kind) {
		case "tokens":
			return applyTokens(ctx, e, dir);
		case "managed":
			return applyManaged(ctx, e, dir);
		case "setting":
			return applySetting(ctx, e, dir);
	}
}

function collectVerdict(r: ApplyResult, e: Entry, v: Verdict): void {
	if (v.kind === "moved") r.moved.push(v.entry);
	else if (v.kind === "failed") r.failed.push(e);
	else if (v.kind === "skipped") r.skipped.push(skippedEntry(e, v.reason, v.kept));
	else if (hasPath(e)) r.vanished.push(e.path);
}

/** What one apply left of its step: the part moved, the part that stays, and the step's label. */
interface ApplyParts {
	readonly moved: Step | null;
	readonly failed: Step | null;
	readonly label: StepLabel | undefined;
}

/** The outcome: applied when anything moved, else failed, else skipped, else vanished. `skipped` only when non-empty. */
function outcomeOf(dir: UndoDirection, r: ApplyResult, { moved, failed, label }: ApplyParts, changeCounts: ChangeCounts): UndoOutcome {
	const skipped = r.skipped.length > 0 ? { skipped: r.skipped } : {};
	const vanishedPaths = [...new Set(r.vanished)];
	if (moved !== null) {
		const failedPaths = [...new Set(r.failed.filter(hasPath).map((e) => e.path))];
		return { kind: "applied", direction: dir, step: moved, conflicts: r.conflicts, failedPaths, vanishedPaths, changeCounts, ...skipped };
	}
	if (failed !== null) return { kind: "failed", direction: dir, step: failed, vanishedPaths, changeCounts, ...skipped };
	if (r.skipped.length > 0) return { kind: "skipped", direction: dir, skipped: r.skipped, vanishedPaths, changeCounts, ...(label === undefined ? {} : { label }) };
	return { kind: "vanished", direction: dir, paths: vanishedPaths, changeCounts };
}

function countChanges(step: Step): ChangeCounts {
	return Object.fromEntries(fieldEntries(step.entries).map((f) => [f.path, f.changes.length]));
}

/**
 * Take `step` off its stack by identity, not by popping: a write recorded while
 * the apply ran may sit above it, and on redo a new step may have cleared it.
 * The reduced step takes its place; the moved step goes on the other stack.
 */
function settleStacks(stacks: Stacks, dir: UndoDirection, step: Step, moved: Step | null, failed: Step | null): void {
	const src = stacks[dir];
	const at = src.indexOf(step);
	if (at !== -1) {
		if (failed !== null) src[at] = failed;
		else src.splice(at, 1);
	}
	if (moved !== null) pushTrimmed(stacks[dir === "undo" ? "redo" : "undo"], moved);
}

/**
 * Write one note's field changes in an `overwrite` step (ADR-46): written whatever is found, a
 * difference is a conflict. `skip-changed` field entries go through `noteGroup.ts`.
 */
async function applyFile(deps: UndoJournalDeps, f: FieldEntry, dir: UndoDirection, r: ApplyResult): Promise<void> {
	// getFileByPath, not getAbstractFileByPath: a folder at this path is not the note.
	const file = deps.app.vault.getFileByPath(f.path);
	if (file === null) {
		r.vanished.push(f.path);
		return;
	}
	const ops: RestoreOp[] = f.changes.map((c) => ({ key: c.key, target: dir === "undo" ? c.before : c.after }));
	const found = await tryRestore(deps, file, ops);
	if (found === null) {
		r.failed.push(f);
		return;
	}
	r.moved.push({ kind: "field", path: f.path, changes: f.changes.map((c, i) => reoriented(c, found[i] ?? ABSENT, dir)) });
	f.changes.forEach((c, i) => {
		const expected = dir === "undo" ? c.after : c.before;
		const got = found[i] ?? ABSENT;
		if (!slotsEqual(got, expected)) r.conflicts.push({ path: f.path, key: c.key, expected, found: got, written: ops[i]?.target ?? ABSENT });
	});
}

const ABSENT: Slot = { present: false };

/** The written slots, or null when the write failed (logged; the step stays). */
async function tryRestore(deps: UndoJournalDeps, file: TFile, ops: readonly RestoreOp[]): Promise<readonly Slot[] | null> {
	try {
		const found = await deps.restore()(file, ops);
		if (found.length !== ops.length) throw new Error(`restore answered ${found.length} slots for ${ops.length} keys`);
		return found;
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: couldn't write ${file.path}; its change stays on the stack.`, err);
		return null;
	}
}

/** The moved step restores what THIS write overwrote (F3 AC2). */
function reoriented(c: FieldChange, found: Slot, dir: UndoDirection): FieldChange {
	return dir === "undo" ? { key: c.key, before: c.before, after: found } : { key: c.key, before: found, after: c.after };
}

/** A step with these entries, keeping id, time, policy and label; `persist` follows the values it now holds (ADR-48). */
function stepWith(head: StepHead, entries: readonly Entry[]): Step {
	const label = head.label === undefined ? {} : { label: head.label };
	return { id: head.id, at: head.at, policy: head.policy, ...label, entries, persist: fitsPersistLimit(entries) };
}

/**
 * True when no value in `entries` is longer than MAX_VALUE_CHARS (ADR-48), measured as JSON text:
 * field slots, and `managed.text` before and after (spec 011 T6.1). Tokens, settings and records are
 * small by construction and are not measured; they still count toward the store's 1 MiB file cap.
 */
export function fitsPersistLimit(entries: readonly Entry[]): boolean {
	return entries.every(entryFits);
}

function entryFits(e: Entry): boolean {
	const fits = (s: Slot): boolean => valueSize(s) <= MAX_VALUE_CHARS;
	if (e.kind === "field") return e.changes.every((c) => fits(c.before) && fits(c.after));
	if (e.kind === "managed") return [e.text.before, e.text.after].every((t) => t === null || fits({ present: true, value: t }));
	return true;
}

function pushTrimmed(stack: Step[], step: Step): void {
	stack.push(step);
	if (stack.length > MAX_STEPS) stack.splice(0, stack.length - MAX_STEPS);
}

function summaryOf(stack: readonly Step[]): StepSummary | null {
	const top = stack[stack.length - 1];
	return top === undefined ? null : summariseStep(top);
}

function addTo<T>(set: Set<T>, item: T): () => void {
	set.add(item);
	return () => {
		set.delete(item);
	};
}

/** Run one callback; a throw is logged and goes no further. */
function isolated(call: () => void, what: string): void {
	try {
		call();
	} catch (err) {
		console.warn(`[StoryForge] Undo journal: ${what}.`, err);
	}
}

/** Call each listener in isolation: one that throws is logged and the rest still run. */
function runEach<T>(listeners: ReadonlySet<T>, call: (listener: T) => void): void {
	for (const listener of [...listeners]) {
		try {
			call(listener);
		} catch (err) {
			console.warn("[StoryForge] Undo journal: a listener failed.", err);
		}
	}
}

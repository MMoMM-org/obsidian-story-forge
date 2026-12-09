/**
 * applyTagChange — a confirmed tag change, applied as one explicit undo step (spec 011 T8.2, SDD
 * Primary Flow step 6 and Error Handling; ADR-64, ADR-66).
 *
 * Order (ADR-66, setting first):
 * 1. `beginStep` (`skip-changed`, labelled as a retag; ADR-64: built explicitly, no timer cuts it);
 * 2. `registry.set(next)`: the setting is saved and every view re-classifies; the `setting` entry is
 *    recorded;
 * 3. story files: every planned item (retags and the edited ones it keeps) through the injected
 *    `executePlan`, with the tags now in force; each file written hands its `managed` entry in;
 * 4. catalog: `CatalogService.reresolve` likewise, with the folder scope in force;
 * 5. "rename" only: each planned note through `renameNoteTags`, its entries recorded, with progress;
 * 6. `commitStep` once.
 *
 * A `remaining` plan (mockup D2, **Rename them…**) skips step 2: the setting already uses `to`.
 *
 * Per-item failures never throw: notes go to `skipped` or `halfRenamed`, story files and catalog
 * installs to their own skipped/failed lists (a story file that fails keeps its record, so it stays a
 * pending update). An exception mid-way discards the step (no partial undo entry) and rethrows; the
 * setting stays saved, as it does when Obsidian closes mid-rename (the journal discards on dispose).
 *
 * @ref spec 011 SDD/Runtime View — Primary Flow step 6, Error Handling
 * @ref spec 011 SDD/ADR-64, ADR-66
 */
import type { App } from "obsidian";
import type { ExecutePlanResult } from "../artifacts/executePlan";
import type { PlanItem } from "../artifacts/artifactTypes";
import type { InstallParams } from "../artifacts/resolvePlaceholders";
import type { CatalogRetagItem, CatalogRetagResult } from "../catalog/CatalogService";
import type { FolderScope } from "../scoping/folderScope";
import type { Entry, ManagedEntrySink, SettingEntry } from "../undo/journalTypes";
import type { UndoJournal } from "../undo/undoJournal";
import type { EntityTags, TaggedEntityKind } from "./entityTags";
import type { NoteTagOccurrences } from "./findTagOccurrences";
import type { TagChangePlan } from "./planTagChange";
import { renameNoteTags, type NoteRenameResult, type RenameSkipReason } from "./tagRenamer";

/** What the writer chose in the tag change dialog. */
export type TagChangeChoice = "rename" | "setting-only";

/** Called with the notes done so far and the total: at the start, at least every 10 notes, at the end. */
export type TagChangeProgress = (done: number, total: number) => void;

/** A note the rename left out. `missing`: no file at the planned path any more. */
export interface SkippedNote {
	readonly path: string;
	readonly reason: RenameSkipReason | "missing";
	readonly message: string;
}

/** Everything the completion notice (T8.3) and the tag field (T8.4) need. */
export interface TagChangeOutcome {
	readonly kind: TaggedEntityKind;
	readonly from: string;
	readonly to: string;
	readonly choice: TagChangeChoice;
	/** The committed step, for the notice's Undo button (ADR-65). */
	readonly stepId: string | null;
	/** Notes renamed and recorded in the step, in plan order. */
	readonly renamed: readonly string[];
	/** Notes left as they were, with why (nothing of them is in the step). */
	readonly skipped: readonly SkippedNote[];
	/** Notes written but not recorded: undo cannot reach them, so the notice must name them. */
	readonly halfRenamed: readonly SkippedNote[];
	/** Notes planned with the tag in their `tags` property that came back without a property change. */
	readonly tagsPropertyNotUpdated: readonly string[];
	/**
	 * Notes that still carry, or may still carry, the old tag: setting-only, every planned note
	 * (the plan's `noteCount`); rename, the skipped, half-renamed and property-not-updated notes.
	 */
	readonly stillCarry: number;
	readonly storyFiles: ExecutePlanResult;
	readonly catalog: CatalogRetagResult;
}

/** The writers and state a tag change goes through; `main.ts` binds them to the plugin. */
export interface ApplyTagChangeDeps {
	readonly app: App;
	readonly registry: { current(): EntityTags; set(next: EntityTags): Promise<void> };
	readonly journal: Pick<UndoJournal, "beginStep" | "recordEntry" | "commitStep" | "discardStep">;
	/** `executePlan` bound to the app, the artifact store and the folders; `sink` gets each write. */
	readonly storyFiles: (items: readonly PlanItem[], tags: Readonly<EntityTags>, sink: ManagedEntrySink) => Promise<ExecutePlanResult>;
	readonly catalog: { reresolve(items: readonly CatalogRetagItem[], params: InstallParams, sink: ManagedEntrySink): Promise<CatalogRetagResult> };
	/** The folder scope in force (spec 015): the catalog re-resolves with it alongside the tags. */
	readonly folderScope: FolderScope;
}

/** At most this many notes between two progress reports (SDD Quality Requirements). */
export const PROGRESS_EVERY = 10;

interface NotesResult {
	readonly renamed: string[];
	readonly skipped: SkippedNote[];
	readonly halfRenamed: SkippedNote[];
	readonly tagsPropertyNotUpdated: string[];
}

const emptyNotes = (): NotesResult => ({ renamed: [], skipped: [], halfRenamed: [], tagsPropertyNotUpdated: [] });

/**
 * Apply `plan` with `choice` as one undo step. Resolves with what was done; rejects (step discarded,
 * setting kept if it was saved) on an unexpected error, or before writing anything when `plan.from`
 * is no longer the tag in force.
 */
export async function applyTagChange(
	plan: TagChangePlan,
	choice: TagChangeChoice,
	deps: ApplyTagChangeDeps,
	progress?: TagChangeProgress,
): Promise<TagChangeOutcome> {
	const prev = deps.registry.current();
	const inForce = plan.remaining === true ? plan.to : plan.from;
	if (prev[plan.kind] !== inForce) {
		throw new Error(`[StoryForge] applyTagChange: "${inForce}" is not the current ${plan.kind} tag "${prev[plan.kind]}".`);
	}
	deps.journal.beginStep({ policy: "skip-changed", label: { kind: "retag", entityKind: plan.kind, from: plan.from, to: plan.to } });
	try {
		const done = await applyInStep(plan, choice, prev, deps, progress);
		return { ...done, stepId: deps.journal.commitStep() };
	} catch (err) {
		deps.journal.discardStep();
		throw err;
	}
}

async function applyInStep(
	plan: TagChangePlan, choice: TagChangeChoice, prev: EntityTags, deps: ApplyTagChangeDeps, progress: TagChangeProgress | undefined,
): Promise<Omit<TagChangeOutcome, "stepId">> {
	// A remaining plan (D2) runs with the setting already in force: nothing to save or record.
	const tags = plan.remaining === true ? prev : await saveSetting(plan, prev, deps);
	const sink: ManagedEntrySink = (entry) => { deps.journal.recordEntry(entry); };
	const storyFiles = await deps.storyFiles(plan.storyFiles.map((s) => s.item), tags, sink);
	const catalog = await deps.catalog.reresolve(plan.catalog, { tags, folders: deps.folderScope }, sink);
	const notes = choice === "rename" ? await renameNotes(plan, deps, progress) : emptyNotes();
	const stillCarry = choice === "rename"
		? notes.skipped.length + notes.halfRenamed.length + notes.tagsPropertyNotUpdated.length
		: plan.noteCount;
	return { kind: plan.kind, from: plan.from, to: plan.to, choice, ...notes, stillCarry, storyFiles, catalog };
}

/** Save the new tag through the registry and record the `setting` entry; returns the tags now in force. */
async function saveSetting(plan: TagChangePlan, prev: EntityTags, deps: ApplyTagChangeDeps): Promise<EntityTags> {
	await deps.registry.set({ ...prev, [plan.kind]: plan.to });
	const after = deps.registry.current();
	const entry: SettingEntry = { kind: "setting", key: "entityTags", before: prev, after };
	deps.journal.recordEntry(entry);
	return after;
}

/** Rename every planned note in plan order, recording each note's entries into the open step. */
async function renameNotes(plan: TagChangePlan, deps: ApplyTagChangeDeps, progress: TagChangeProgress | undefined): Promise<NotesResult> {
	const out = emptyNotes();
	const total = plan.notes.length;
	report(progress, 0, total);
	for (const [i, note] of plan.notes.entries()) {
		const result = await renameOne(deps.app, note, plan);
		collect(out, note, result, (entry) => { deps.journal.recordEntry(entry); });
		const done = i + 1;
		if (done % PROGRESS_EVERY === 0 || done === total) report(progress, done, total);
	}
	return out;
}

async function renameOne(app: App, note: NoteTagOccurrences, plan: TagChangePlan): Promise<NoteRenameResult | SkippedNote> {
	const file = app.vault.getFileByPath(note.path);
	if (file === null) return { path: note.path, reason: "missing", message: "no longer at this path" };
	return renameNoteTags(app, file, note.inline, plan.from, plan.to);
}

/** Sort one note's result into the lists, recording its entries when it was renamed. */
function collect(out: NotesResult, note: NoteTagOccurrences, result: NoteRenameResult | SkippedNote, record: (e: Entry) => void): void {
	if (!("status" in result)) return void out.skipped.push(result);
	if (result.status === "skipped") {
		const skipped: SkippedNote = { path: result.path, reason: result.reason, message: result.message };
		return void (result.reason === "half-renamed" ? out.halfRenamed : out.skipped).push(skipped);
	}
	const entries = result.status === "renamed" ? result.entries : [];
	for (const entry of entries) record(entry);
	if (entries.length > 0) out.renamed.push(note.path);
	if (note.inFrontmatter && !(result.status === "renamed" && result.frontmatterRenamed)) out.tagsPropertyNotUpdated.push(note.path);
}

/** Progress is UI: a callback that throws must not stop the rename and lose its undo step. */
function report(progress: TagChangeProgress | undefined, done: number, total: number): void {
	try {
		progress?.(done, total);
	} catch (err) {
		console.debug("[StoryForge] applyTagChange: progress callback failed", err);
	}
}

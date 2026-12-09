/**
 * applyFolderScopeChange — a committed folder change as one undo step, with its notice (spec 015
 * T3.4, SDD Primary Flow steps 4-5 and Error Handling; mockups N1-N4).
 *
 * The setting is already saved (the field saves live); this records it and brings the curated Bases
 * that use the folders along, mirroring `applyTagChange`:
 * 1. `beginStep` (`skip-changed`, labelled as a rescope);
 * 2. the `setting` entry `folderScope`, `before: from`, `after: to`, so undo restores `from`;
 * 3. `catalog.planReresolve` with the tags in force and `to`, then `catalog.reresolve` into the step;
 * 4. `commitStep` when a file was rewritten; otherwise `discardStep` (nothing in the vault to undo).
 *
 * Notices: none when nothing was planned (N3). Otherwise "Folders changed": the one file named (N1)
 * or a count, one Kept line per edited Base (N2), and per file that could not be written a retry
 * line under the N4 heading (a moved or deleted file: N9, no retry hint). An exception discards the
 * step, shows N4 and rethrows.
 *
 * @ref spec 015 SDD/Runtime View — Primary Flow steps 3-5, Error Handling
 * @ref spec 015 PRD/F3 AC 3, 4
 */
import type { Notice } from "obsidian";
import type { InstallParams } from "../artifacts/resolvePlaceholders";
import { RETAG_SKIP, type CatalogRetagItem, type CatalogRetagResult } from "../catalog/CatalogService";
import type { EntityTags } from "../tags/entityTags";
import type { ManagedEntrySink, SettingEntry } from "../undo/journalTypes";
import type { UndoJournal } from "../undo/undoJournal";
import {
	keepInMainWindow, showLastingNotice, showStepNotice, type NoticeContent, type StepUndoJournal,
} from "../undo/undoNotice";
import { sameFolderScope, type FolderScope } from "./folderScope";

/** A notice to show: its content, and the step its Undo button undoes (null: no Undo button). */
export interface FolderScopeNotice {
	readonly content: NoticeContent;
	readonly stepId: string | null;
}

/** The journal, catalog and notice a folder change goes through; `main.ts` binds them to the plugin. */
export interface ApplyFolderScopeChangeDeps {
	readonly journal: Pick<UndoJournal, "beginStep" | "recordEntry" | "commitStep" | "discardStep">;
	/** The entity tags in force: the catalog re-resolves with them alongside the new folders. */
	readonly tags: () => Readonly<EntityTags>;
	readonly catalog: {
		planReresolve(params: InstallParams): Promise<CatalogRetagItem[]>;
		reresolve(items: readonly CatalogRetagItem[], params: InstallParams, sink: ManagedEntrySink): Promise<CatalogRetagResult>;
	};
	/** Shows the notice; production binds `showFolderScopeNotice`. */
	readonly notice: (notice: FolderScopeNotice) => void;
}

/** What the folder change did (SDD interface). */
export interface FolderScopeChangeResult {
	/** Curated Bases rewritten to the new folders, recorded in the step. */
	readonly rewritten: string[];
	/** Bases left as they were, with why (`edited`, or the write's failure). */
	readonly skipped: { path: string; reason: string }[];
	/** The committed step, for the notice's Undo; null when nothing was rewritten. */
	readonly stepId: string | null;
}

const HEAD = "Folders changed";
const FAILED_HEAD = "Folders changed, but a collection file could not be updated";
const RETRY = "Commit the field again to retry.";

const copyScope = (s: FolderScope): FolderScope => ({ included: [...s.included], excluded: [...s.excluded] });
const fileName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const failedLine = (path: string): string => `${fileName(path)}: the file could not be written. ${RETRY}`;
/** N9: a moved or deleted Base; committing again cannot help, so no retry hint. */
const skippedLine = (s: { path: string; reason: string }): string =>
	s.reason === RETAG_SKIP.missing ? `${fileName(s.path)}: the file was moved or deleted.` : failedLine(s.path);

/**
 * Record the folder change `from` → `to` (already saved) as one undo step and re-resolve the
 * curated Bases that use the folders. Equal scopes: nothing happens. Rejects (step discarded, N4
 * shown) on an unexpected error.
 */
export async function applyFolderScopeChange(from: FolderScope, to: FolderScope, deps: ApplyFolderScopeChangeDeps): Promise<FolderScopeChangeResult> {
	if (sameFolderScope(from, to)) return { rewritten: [], skipped: [], stepId: null };
	deps.journal.beginStep({ policy: "skip-changed", label: { kind: "rescope", from: copyScope(from), to: copyScope(to) } });
	let planned: readonly CatalogRetagItem[] | null = null;
	try {
		const entry: SettingEntry = { kind: "setting", key: "folderScope", before: copyScope(from), after: copyScope(to) };
		deps.journal.recordEntry(entry);
		const params: InstallParams = { tags: deps.tags(), folders: copyScope(to) };
		planned = await deps.catalog.planReresolve(params);
		const result = await deps.catalog.reresolve(planned, params, (e) => { deps.journal.recordEntry(e); });
		return finish(planned, result, deps);
	} catch (err) {
		deps.journal.discardStep();
		deps.notice({ content: errorContent(planned), stepId: null });
		throw err;
	}
}

/** Commit the step when a file was rewritten (else discard it) and show the notice, if any. */
function finish(planned: readonly CatalogRetagItem[], result: CatalogRetagResult, deps: ApplyFolderScopeChangeDeps): FolderScopeChangeResult {
	const rewritten = result.updated.map((u) => u.path);
	const stepId = rewritten.length > 0 ? deps.journal.commitStep() : discard(deps);
	for (const s of result.skipped) if (s.reason !== RETAG_SKIP.edited) console.debug(`[StoryForge] Folder change: ${s.path}: ${s.reason}`);
	if (planned.length > 0) deps.notice({ content: folderScopeNoticeContent(rewritten, result.skipped), stepId });
	return { rewritten, skipped: result.skipped, stepId };
}

function discard(deps: ApplyFolderScopeChangeDeps): null {
	deps.journal.discardStep();
	return null;
}

/** The notice's heading and lines (mockups N1, N2, N4, N9). */
export function folderScopeNoticeContent(rewritten: readonly string[], skipped: CatalogRetagResult["skipped"]): NoticeContent {
	const edited = skipped.filter((s) => s.reason === RETAG_SKIP.edited).map((s) => s.path);
	const failed = skipped.filter((s) => s.reason !== RETAG_SKIP.edited);
	const lines = [
		...updatedLines(rewritten, skipped.length === 0),
		...edited.map((path) => `Kept ${fileName(path)} as it is: edited since it was installed.`),
		...failed.map(skippedLine),
	];
	return { head: failed.length > 0 ? FAILED_HEAD : HEAD, lines };
}

/** N1 names the one file when it is the whole story; otherwise a count (N2). */
function updatedLines(rewritten: readonly string[], alone: boolean): string[] {
	const [only] = rewritten;
	if (only === undefined) return [];
	if (rewritten.length === 1 && alone) return [`Updated ${fileName(only)} to the new folders.`];
	const files = rewritten.length === 1 ? "file" : "files";
	return [`Updated ${rewritten.length} collection ${files} to the new folders.`];
}

/** N4 after an exception: the planned files that were to be written, or that the files could not be checked. */
function errorContent(planned: readonly CatalogRetagItem[] | null): NoticeContent {
	const toWrite = (planned ?? []).filter((i) => i.action === "retag").map((i) => i.path);
	const lines = toWrite.length > 0 ? toWrite.map(failedLine) : [`The collection files could not be checked. ${RETRY}`];
	return { head: FAILED_HEAD, lines };
}

/**
 * Show `notice` in the main window `main` (`keepInMainWindow`): with an Undo button bound to its step,
 * or with no step the same text without one. No timeout either way (spec 011 D5).
 */
export function showFolderScopeNotice(journal: StepUndoJournal, notice: FolderScopeNotice, main: Document): Notice {
	const shown = notice.stepId === null ? showLastingNotice(notice.content) : showStepNotice(journal, notice.stepId, notice.content);
	return keepInMainWindow(shown, main);
}

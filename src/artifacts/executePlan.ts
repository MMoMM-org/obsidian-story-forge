/**
 * executePlan.ts — run a setup plan (planSetup) through the managed writer, recording each write.
 *
 * Writes `create`, `update`, `retag` and `missing` items in plan order; every other action is skipped with
 * its reason. Each write is followed by its record save; when that save fails the write is undone
 * (a new file trashed, a replaced file restored), so a failure never claims a write (PRD Rule 5).
 * Folder placeholders resolve with the `folders` the plan was computed with (an update or missing
 * item: its record's; a retag is written as an update), and the record keeps them as `params`. Tag placeholders resolve with the
 * `tags` given, the tags in force at confirm, for every write; the record keeps the full map as
 * `tags` (spec 011, ADR-59).
 *
 * Planning and writing are apart in time, so each write is re-checked first: a create (or
 * missing) target must still be free, an update or retag target must still hold the bytes Story Forge
 * wrote. A create or missing item is written create-only (`createNew`), so a file that slips in
 * after the check makes the create fail and is never overwritten. An update that finds other
 * bytes inside its atomic write is restored; a failed restore is reported. A file Story Forge
 * did not write is never changed (PRD Rule 2).
 *
 * Folders: only a create or missing item needs one, and it is the parent of that item's own
 * path (a missing item writes at its record path, which can lie outside the configured folder).
 * Each parent is ensured once; a parent that cannot be created fails only the items under it.
 *
 * Journal (spec 011 T8.2, ADR-63): with a `sink`, each file written hands one `managed` entry
 * (store "artifacts": the text and record before and after) to it, after its record is saved. A
 * skipped or failed item hands nothing, so it stays a pending update and no step claims it. A sink
 * that throws is logged; the file still counts as written.
 *
 * Never throws: every failure lands in the result.
 *
 * @ref SDD/Primary Flow (step 5)
 * @ref SDD/Error Handling
 * @ref PRD/F2.8, PRD/F4 Rule 5, PRD/F5.8
 */

import type { App } from "obsidian";
import { computeChecksum } from "../consent/checksum";
import {
	checkOccupied,
	createNew,
	editedRefusal,
	ensureFolder,
	occupiedRefusal,
	parentFolderOf,
	readExisting,
	undo,
	write,
	type Written,
} from "../vault/managedFileWriter";
import type { ArtifactStore } from "./ArtifactStore";
import { rewritesFile, type ArtifactRecord, type PlanItem } from "./artifactTypes";
import { resolvePlaceholders, type PlaceholderValues } from "./resolvePlaceholders";
import { editedItemRefusal } from "./storyFilesReasons";
import { normalizeEntityTags } from "../tags/entityTags";
import type { ManagedEntry, ManagedEntrySink } from "../undo/journalTypes";

export interface ExecutePlanDeps {
	app: App;
	/** Loaded store: an update's record is read from it. */
	store: ArtifactStore;
	/** Manifest version, kept in each record (diagnostics only). */
	pluginVersion: string;
}

export interface PlanOutcome {
	path: string;
	reason: string;
}

export interface ExecutePlanResult {
	written: string[];
	skipped: PlanOutcome[];
	failed: PlanOutcome[];
}

const INSTALLED = "Not installed";
const UPDATED = "Not updated";

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** An update or a retag: rewrites a file Story Forge wrote, at its record path. */
const rewrites = (item: PlanItem): boolean => rewritesFile(item.action);

const writes = (item: PlanItem): boolean => rewrites(item) || item.action === "create" || item.action === "missing";

/** Why a non-writing item is skipped. */
function skipReason(item: PlanItem): string {
	switch (item.action) {
		case "up-to-date":
			return item.note === undefined ? "up to date" : `up to date; ${item.note}`;
		case "skip-exists":
			return occupiedRefusal(item.path, INSTALLED);
		case "skip-edited":
			return editedItemRefusal(item, UPDATED);
		default:
			return item.note ?? item.action;
	}
}

/** Thrown inside one item to land it in `skipped` rather than `failed`. */
class Skip extends Error {}

const creates = (item: PlanItem): boolean => item.action === "create" || item.action === "missing";

const prefixOf = (item: PlanItem): string => (rewrites(item) ? UPDATED : INSTALLED);

// Kept although createNew ensures parents too: dedupes per parent and gives the "could not create folder" reason.
/**
 * Ensure the parent folder of each create/missing item's own path, once per parent. Returns the
 * failure (without prefix) per parent folder that could not be created.
 */
async function ensureItemFolders(app: App, plan: readonly PlanItem[]): Promise<Map<string, string>> {
	const failures = new Map<string, string>();
	const done = new Set<string>();
	for (const item of plan) {
		if (!creates(item)) continue;
		const parent = parentFolderOf(item.path);
		if (parent === "" || done.has(parent)) continue;
		done.add(parent);
		try {
			await ensureFolder(app, parent);
		} catch (err) {
			failures.set(parent, `could not create folder ${parent}: ${messageOf(err)}`);
		}
	}
	return failures;
}

/** Undo `written`; returns `ok` on success, else "; undoing the write failed: <err>". */
async function undoNote(app: App, written: Written, ok = ""): Promise<string> {
	try {
		await undo(app, written);
		return ok;
	} catch (undoErr) {
		return `; undoing the write failed: ${messageOf(undoErr)}`;
	}
}

/** Hand `entry` to the sink; a failing sink must not turn a done write into a failure. */
function journal(sink: ManagedEntrySink | undefined, entry: ManagedEntry): void {
	if (sink === undefined) return;
	try {
		sink(entry);
	} catch (err) {
		console.debug("[StoryForge] executePlan: journal sink failed", entry.path, err);
	}
}

/** Write one item and save its record; throws a Skip or an Error with the reported reason. Returns the journal entry. */
async function writeItem(item: PlanItem, values: PlaceholderValues, deps: ExecutePlanDeps): Promise<ManagedEntry> {
	const { app, store } = deps;
	const { entry, path } = item;
	const prefix = prefixOf(item);

	if ((await computeChecksum(entry.source)) !== entry.checksum) {
		throw new Error(`${prefix}: ${path} — the shipped source no longer matches its checksum`);
	}
	// An update, retag or missing item stays at its record path, so its content keeps naming the folders its
	// siblings were written to; only a create uses the folders currently configured.
	const record = item.action === "create" ? undefined : store.get(entry.id);
	const params = record?.params ?? values.folders;
	const tags = normalizeEntityTags(values.tags);
	let content: string;
	try {
		content = resolvePlaceholders(entry.source, { folders: params, tags });
	} catch (err) {
		throw new Error(`${prefix}: ${messageOf(err)}`, { cause: err });
	}

	let expectedPrevious: string | null = null;
	if (rewrites(item)) {
		if (record === undefined) throw new Error(`${prefix}: no install record for ${path}`);
		const existing = await readExisting(app, path, prefix);
		if ("refusal" in existing) throw new Skip(existing.refusal);
		if ("absent" in existing) throw new Error(`${prefix}: ${path} no longer exists`);
		if ((await computeChecksum(existing.content)) !== record.instanceChecksum) {
			throw new Skip(editedRefusal(path, prefix));
		}
		expectedPrevious = existing.content;
	} else {
		const refusal = await checkOccupied(app, path, content, prefix, { adoptIdentical: false });
		if (refusal !== null) throw new Skip(refusal);
	}

	let written: Written;
	try {
		written = rewrites(item) ? await write(app, path, content) : await createNew(app, path, content);
	} catch (err) {
		throw new Error(`${prefix}: could not write ${path}: ${messageOf(err)}`, { cause: err });
	}
	if (written.previous !== expectedPrevious) {
		// Only an update or retag gets here: its file held other bytes inside the atomic write (or was gone).
		throw new Error(`${prefix}: ${path} changed while updating${await undoNote(app, written, "; it was left as it was.")}`);
	}

	const after: ArtifactRecord = {
		path: written.path,
		sourceChecksum: entry.checksum,
		instanceChecksum: await computeChecksum(content),
		params: { ...params },
		pluginVersion: deps.pluginVersion,
		tags,
	};
	try {
		await store.setRecord(entry.id, after);
	} catch (err) {
		throw new Error(`${prefix}: could not record ${path}: ${messageOf(err)}${await undoNote(app, written)}`, { cause: err });
	}
	return {
		kind: "managed", path: written.path, store: "artifacts", id: entry.id,
		text: { before: written.previous, after: content },
		record: { before: record ?? null, after },
	};
}

/**
 * Execute `plan` (from planSetup, computed with `values`). The result lists the paths written,
 * and each skipped or failed item with its reason, in plan order. `sink` gets one `managed` entry
 * per file written.
 */
export async function executePlan(
	plan: readonly PlanItem[],
	values: PlaceholderValues,
	deps: ExecutePlanDeps,
	sink?: ManagedEntrySink,
): Promise<ExecutePlanResult> {
	const result: ExecutePlanResult = { written: [], skipped: [], failed: [] };
	const folderFailures = await ensureItemFolders(deps.app, plan);

	for (const item of plan) {
		if (!writes(item)) {
			result.skipped.push({ path: item.path, reason: skipReason(item) });
			continue;
		}
		const folderFailure = creates(item) ? folderFailures.get(parentFolderOf(item.path)) : undefined;
		if (folderFailure !== undefined) {
			result.failed.push({ path: item.path, reason: `${prefixOf(item)}: ${folderFailure}` });
			continue;
		}
		try {
			journal(sink, await writeItem(item, values, deps));
			result.written.push(item.path);
		} catch (err) {
			const outcome = { path: item.path, reason: messageOf(err) };
			(err instanceof Skip ? result.skipped : result.failed).push(outcome);
		}
	}
	return result;
}

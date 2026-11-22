/**
 * planSetup.ts — pure per-file plan for setting up and updating shipped vault
 * artifacts. Reads through an injected `readFile`; writes nothing.
 *
 * A file Story Forge did not write is never claimed (no record → skip-exists,
 * even with identical bytes). A record's path wins over the current folder
 * setting. An index entry whose checksum does not match its source is refused
 * (fail closed, as the catalog). A skip-exists item says whether the file already holds
 * the shipped bytes (`sameContent`), for the dialog's reason line only (R1).
 *
 * @ref SDD/Application Data Models — planSetup decision table
 * @ref PRD/F4.1, F4.3, F4.4, F4.5, F4.6, F3.4
 */

import { computeChecksum } from "../consent/checksum";
import type {
	ArtifactEntry,
	ArtifactFileRead,
	ArtifactFolders,
	ArtifactIndex,
	FolderPlaceholder,
	ArtifactRecords,
	ArtifactSet,
	PlanItem,
} from "./artifactTypes";
import { normalizeFolder, resolvePlaceholders } from "./resolvePlaceholders";
import { DEFAULT_ENTITY_TAGS } from "../tags/entityTags";

const FOLDER_OF: Record<ArtifactSet, FolderPlaceholder> = {
	fileclasses: "fileClassesFolder",
	templates: "templatesFolder",
	schema: "schemaFolder",
};

/** Normalised vault path for `entry` under the current folder settings. */
export function targetPathOf(entry: ArtifactEntry, folders: ArtifactFolders): string {
	return normalizeFolder(`${normalizeFolder(folders[FOLDER_OF[entry.set]])}/${entry.relPath}`);
}

/** Whether `text` equals `entry`'s shipped copy resolved with `folders`; an unresolvable copy never does. */
function sameAsShipped(entry: ArtifactEntry, text: string, folders: ArtifactFolders): boolean {
	try {
		// Tags: defaults until T4.2/T4.3 pass the current tags (spec 011).
		return text === resolvePlaceholders(entry.source, { folders, tags: DEFAULT_ENTITY_TAGS });
	} catch {
		return false;
	}
}

async function planEntry(
	entry: ArtifactEntry,
	records: ArtifactRecords,
	readFile: (path: string) => Promise<ArtifactFileRead>,
	folders: ArtifactFolders,
): Promise<PlanItem> {
	const target = targetPathOf(entry, folders);
	if ((await computeChecksum(entry.source)) !== entry.checksum) {
		return { entry, path: target, action: "refused", note: "checksum mismatch" };
	}

	const record = records[entry.id];
	const path = record ? normalizeFolder(record.path) : target;
	const settingNote =
		path !== target
			? `setting now points to ${normalizeFolder(folders[FOLDER_OF[entry.set]])}`
			: undefined;
	const item = (action: PlanItem["action"], extra?: string): PlanItem => {
		const note = [settingNote, extra].filter((n) => n !== undefined).join("; ");
		return note === "" ? { entry, path, action } : { entry, path, action, note };
	};

	const file = await readFile(path);
	if (file.kind === "unreadable") return item("unreadable", file.reason);

	if (!record) {
		if (file.kind === "absent") return item("create");
		// Without a record the path is the target, so the shipped copy resolves with `folders` (R1).
		return { ...item("skip-exists"), sameContent: sameAsShipped(entry, file.text, folders) };
	}
	if (file.kind === "absent") return item("missing");
	if (entry.checksum === record.sourceChecksum) return item("up-to-date");
	if ((await computeChecksum(file.text)) === record.instanceChecksum) return item("update");
	return item("skip-edited");
}

/** One PlanItem per index entry in a selected set, in index order. */
export async function planSetup(
	index: ArtifactIndex,
	records: ArtifactRecords,
	readFile: (path: string) => Promise<ArtifactFileRead>,
	folders: ArtifactFolders,
	selectedSets: readonly ArtifactSet[],
): Promise<PlanItem[]> {
	const plan: PlanItem[] = [];
	for (const entry of index.entries) {
		if (!selectedSets.includes(entry.set)) continue;
		plan.push(await planEntry(entry, records, readFile, folders));
	}
	return plan;
}

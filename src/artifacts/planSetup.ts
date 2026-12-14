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
 * Tags (spec 011, ADR-59): with source and file unchanged, a tag the source uses that differs
 * from the record's (case-sensitive) makes a `retag`; an edited file is kept as `skip-edited`
 * with a "still uses #<old tag>" note. Both carry `tagChanges` for the dialog's reason lines.
 *
 * @ref SDD/Application Data Models — planSetup decision table
 * @ref PRD/F4.1, F4.3, F4.4, F4.5, F4.6, F3.4
 * @ref spec 011 SDD/Complex Logic — Planner decision for story files; PRD/F4-AC2, F4-AC4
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
	TagChange,
} from "./artifactTypes";
import { normalizeFolder, resolvePlaceholders, type PlaceholderValues } from "./resolvePlaceholders";
import { KIND_ORDER, normalizeEntityTags, type EntityTags, type TaggedEntityKind } from "../tags/entityTags";

const FOLDER_OF: Record<ArtifactSet, FolderPlaceholder> = {
	fileclasses: "fileClassesFolder",
	templates: "templatesFolder",
	schema: "schemaFolder",
	section: "sectionsFolder",
};

/** Normalised vault path for `entry` under the current folder settings. */
export function targetPathOf(entry: ArtifactEntry, folders: ArtifactFolders): string {
	return normalizeFolder(`${normalizeFolder(folders[FOLDER_OF[entry.set]])}/${entry.relPath}`);
}

/**
 * Whether `text` equals `entry`'s shipped copy resolved with `values` — what a create would write
 * now; an unresolvable copy never does.
 */
function sameAsShipped(entry: ArtifactEntry, text: string, values: PlaceholderValues): boolean {
	try {
		return text === resolvePlaceholders(entry.source, values);
	} catch {
		return false;
	}
}

/**
 * The kinds `entry` uses whose record tag differs from the current one, with both tags. Compared
 * case-sensitively: a case-only change rewrites the file too.
 */
function changedTagsOf(entry: ArtifactEntry, recorded: EntityTags, current: EntityTags): TagChange[] {
	const used = (kind: TaggedEntityKind): boolean => entry.placeholders.includes(`tag.${kind}`);
	return KIND_ORDER.filter((k) => used(k) && recorded[k] !== current[k])
		.map((kind) => ({ kind, from: recorded[kind], to: current[kind] }));
}

function stillUses(changes: readonly TagChange[]): string {
	const named = changes.map((c) => `#${c.from}`);
	const list = named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0];
	return `still uses ${list}`;
}

async function planEntry(
	entry: ArtifactEntry,
	records: ArtifactRecords,
	readFile: (path: string) => Promise<ArtifactFileRead>,
	values: PlaceholderValues,
): Promise<PlanItem> {
	const { folders } = values;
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
		// Without a record the path is the target, and no tags were recorded: the shipped copy
		// resolves with the current folders and tags, as a create would write it (R1).
		return { ...item("skip-exists"), sameContent: sameAsShipped(entry, file.text, values) };
	}
	if (file.kind === "absent") return item("missing");
	const unedited = (await computeChecksum(file.text)) === record.instanceChecksum;
	if (entry.checksum !== record.sourceChecksum) return item(unedited ? "update" : "skip-edited");
	const changed = changedTagsOf(entry, normalizeEntityTags(record.tags), normalizeEntityTags(values.tags));
	if (changed.length === 0) return item("up-to-date");
	const planned = unedited ? item("retag") : item("skip-edited", stillUses(changed));
	return { ...planned, tagChanges: changed };
}

/**
 * One PlanItem per index entry in a selected set, in index order. `values` are the folders and
 * tags to plan with: the caller's current ones (spec 011, ADR-59).
 */
export async function planSetup(
	index: ArtifactIndex,
	records: ArtifactRecords,
	readFile: (path: string) => Promise<ArtifactFileRead>,
	values: PlaceholderValues,
	selectedSets: readonly ArtifactSet[],
): Promise<PlanItem[]> {
	const plan: PlanItem[] = [];
	for (const entry of index.entries) {
		if (!selectedSets.includes(entry.set)) continue;
		plan.push(await planEntry(entry, records, readFile, values));
	}
	return plan;
}

/**
 * storyFilesWiring — what `main.ts` hands the command palette, the capability screen and the
 * settings tab for the story files (spec 010 T3.3, S1, S1c, S6, S7). Kept here so `main.ts` stays
 * lifecycle wiring and the settings → folders mapping lives in exactly one place.
 *
 * - `command`: `set-up-story-files`, "Set up story files", no default hotkey (S1c, ADR-42).
 * - `open(onClose?)`: the setup dialog; `onClose` runs after it closes (the settings tab redraws
 *   its status line and hint then).
 * - `getStatus()`: the read-only status (S1b) with the current three folders and entity tags.
 * - `isHintDismissed(kind, pending?)` / `dismissHint(kind, pending?)`: the Library hints' dismissals, one id each in
 *   `dismissedHints` — operational state in data.json, never story data. `setup` is S7a's
 *   "Don't show again"; `updates` is R3's "Not now", one id per plugin version and pending tag changes.
 *
 * Nothing here writes a vault file; only the dialog's own confirm does.
 *
 * @ref SDD/ADR-42
 * @ref PRD/F2.2, F2.4, F3.2
 */

import type { App } from "obsidian";
import { normalizeExcludedFolders, type PluginSettings } from "types/index";
import { openStoryFiles } from "artifacts/StoryFilesModal";
import { readStoryFilesStatus, type StoryFilesStatus } from "artifacts/storyFilesStatus";
import type { ArtifactStore } from "./ArtifactStore";
import type { ArtifactFolders, ArtifactIndex, TagChange } from "./artifactTypes";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags } from "../tags/entityTags";

export const STORY_FILES_COMMAND_ID = "set-up-story-files";
/** `dismissedHints` id for the Library tab's "Story files are not set up" hint (S7, O8). */
export const STORY_FILES_HINT_ID = "story-files-not-set-up";

/** FNV-1a (32 bit) of the lines, base 36: short and stable across sessions. */
function fingerprint(lines: readonly string[]): string {
	let hash = 0x811c9dc5;
	for (const ch of lines.join("\n")) {
		hash ^= ch.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return hash.toString(36);
}

/** What the updates hint id depends on beyond the version: the status's pending retags (spec 011, T4.4). */
export type PendingRetags = Pick<StoryFilesStatus, "retags" | "retagChanges">;

const NOTHING_PENDING: PendingRetags = { retags: 0, retagChanges: [] };

/** The pending tag changes, each once, in a stable order. */
function changeLines(changes: readonly TagChange[]): string[] {
	return [...new Set(changes.map((c) => `${c.kind}\t${c.from}\t${c.to}`))].sort();
}

/**
 * `dismissedHints` id for the Library hint for available updates (R3): one per plugin version and,
 * while retags are pending, per entity tags and pending tag changes too, so a tag change brings a
 * dismissed hint back (spec 011, ADR-59). With no retag pending the id is the spec 010 one, so
 * existing dismissals still hold.
 */
export const storyFilesUpdatesHintId = (
	pluginVersion: string,
	tags: Readonly<EntityTags> = DEFAULT_ENTITY_TAGS,
	pending: PendingRetags = NOTHING_PENDING,
): string => {
	const base = `story-files-updates-${pluginVersion}`;
	if (pending.retags === 0) return base;
	return `${base}-${fingerprint([...KIND_ORDER.map((k) => tags[k]), ...changeLines(pending.retagChanges)])}`;
};

/** Which Library hint: S7a "not set up" (`setup`) or R3 "updates available" (`updates`). */
export type StoryFilesHintKind = "setup" | "updates";

export interface StoryFilesWiringDeps {
	app: App;
	/** The live settings, read on every call (never a snapshot). */
	settings: () => PluginSettings;
	/** Merge `patch` into the settings and save them (data.json). */
	saveSettings: (patch: Partial<PluginSettings>) => Promise<void>;
	/** The Scope tab's Excluded folders write: the collection store's `setScope`. */
	setScope: (patch: { readonly excluded: readonly string[] }) => Promise<unknown>;
	/** Record a dismissed hint id (main's `_dismissHint`). */
	dismissHint: (id: string) => void;
	store: ArtifactStore;
	index: ArtifactIndex;
	pluginVersion: string;
	/** The entity tags in force (the registry's `current()`), read on every call (spec 011). */
	tags: () => Readonly<EntityTags>;
}

export interface StoryFilesWiring {
	command: { id: string; name: string; callback: () => void };
	open: (onClose?: () => void) => void;
	getStatus: () => Promise<StoryFilesStatus>;
	/** `updates` needs the rendered status's pending retags: the id depends on them (T4.4). */
	isHintDismissed(kind: "setup"): boolean;
	isHintDismissed(kind: "updates", pending: PendingRetags): boolean;
	dismissHint(kind: "setup"): void;
	dismissHint(kind: "updates", pending: PendingRetags): void;
}

export function wireStoryFiles(d: StoryFilesWiringDeps): StoryFilesWiring {
	const folders = (): ArtifactFolders => {
		const s = d.settings();
		return { fileClassesFolder: s.fileClassesFolder, templatesFolder: s.templatesFolder, schemaFolder: s.schemaFolder };
	};
	const hintId = (kind: StoryFilesHintKind, pending?: PendingRetags): string =>
		kind === "setup" ? STORY_FILES_HINT_ID : storyFilesUpdatesHintId(d.pluginVersion, d.tags(), pending);
	const open = (onClose?: () => void): void => {
		const modal = openStoryFiles({
			app: d.app,
			settings: d.settings,
			saveFolders: (f) => d.saveSettings({ ...f }),
			addExcludedFolder: async (folder) => {
				const current = normalizeExcludedFolders(d.settings().excludedFolders);
				if (current.includes(folder)) return;
				await d.setScope({ excluded: [...current, folder] });
			},
			store: d.store,
			index: d.index,
			pluginVersion: d.pluginVersion,
			tags: d.tags,
		});
		if (onClose) modal.setCloseCallback(onClose);
	};
	return {
		command: { id: STORY_FILES_COMMAND_ID, name: "Set up story files", callback: () => open() },
		open,
		getStatus: () => readStoryFilesStatus(d.app, d.index, d.store.all(), { folders: folders(), tags: d.tags() }),
		isHintDismissed: (kind: StoryFilesHintKind, pending?: PendingRetags) =>
			d.settings().dismissedHints.includes(hintId(kind, pending)),
		dismissHint: (kind: StoryFilesHintKind, pending?: PendingRetags) => d.dismissHint(hintId(kind, pending)),
	};
}

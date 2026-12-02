/**
 * A scenario's world: what its temp vault holds (`worldSpec`, pure) and what is set up through the
 * plugin after launch (`setUpWorld`): story files with install records, the "Characters by role"
 * collection from the repo, own collections imported from the vault, and writer edits that make a
 * story file or a repo collection "edited" (mockup E3d). Real data, real flows (live-testing.md §2).
 */
import type { Driver } from "./driver";
import { baseFixtureFiles, bulkNotes, crowdFiles, OLD_CHARACTER_TAG, STORY_FILE_FOLDERS } from "./fixtures";
import { appendToNote, importFromVault, installFromRepo, setUpStoryFiles } from "./flows";
import { filesNaming, type VaultSpec } from "./vault";

export const CATALOG_NAME = "Characters by role";
export const CATALOG_PATH = "00 Meta/Bases/characters-by-role.base";
export const EDITED_STORY_FILE = "00 Meta/FileClasses/fc-scene.md";
export const OWN_NAMES = ["My villains", "Cast list"] as const;

export interface World {
	/** Add the villain and the two own-collection files (default true). */
	readonly fixtures?: boolean;
	/** Notes carrying `people`, for the merge line (E3b) and E2a's match count. */
	readonly crowd?: number;
	/** Bulk character notes, for the progress state (E4a). */
	readonly bulk?: number;
	/** Drop every note outside 00 Meta naming these tags (E1d, E3c: "no note carries"). */
	readonly dropCarrying?: readonly string[];
	readonly storyFiles?: boolean;
	readonly catalog?: boolean;
	readonly own?: boolean;
	/** Edit a story file and the repo collection after setup (E3d). */
	readonly edited?: boolean;
}

/** The temp vault for `world`, from the source vault at `source`. */
export function worldSpec(world: World, source: string): VaultSpec {
	const dropped = (world.dropCarrying ?? []).flatMap((tag) => filesNaming(source, tag, ["00 Meta"]));
	return {
		// Story files are written by "Set up story files" so they carry install records.
		drop: [...STORY_FILE_FOLDERS, CATALOG_PATH, ...dropped],
		files: {
			...(world.fixtures === false ? {} : baseFixtureFiles()),
			...crowdFiles(world.crowd ?? 0, "people"),
			...bulkNotes(world.bulk ?? 0, OLD_CHARACTER_TAG),
		},
	};
}

/** Set up `world` in the running Obsidian through the plugin's UI. */
export async function setUpWorld(d: Driver, world: World): Promise<void> {
	if (world.storyFiles === true || world.edited === true) await setUpStoryFiles(d);
	if (world.catalog === true || world.edited === true) await installFromRepo(d, CATALOG_NAME);
	if (world.own === true) {
		const imported = await importFromVault(d, OWN_NAMES);
		d.log.line(`[live] imported own collections: ${imported.join(", ") || "(none)"}`);
		if (!imported.includes("My villains")) throw new Error("the own Bases collection My villains could not be imported");
	}
	if (world.edited === true) {
		await appendToNote(d, EDITED_STORY_FILE, "\nA note the writer added.\n");
		await appendToNote(d, CATALOG_PATH, "\n# edited by the writer\n");
	}
	await d.closeAll();
}

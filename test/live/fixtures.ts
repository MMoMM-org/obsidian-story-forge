/**
 * Notes and files the live scenarios add to the temp vault, so each mockup state's data mix is
 * real data (live-testing.md §2) and the rename's edge cases are on disk to compare byte for byte.
 *
 * Every tag occurrence a rename must change is written through `{T}` (the character tag): the
 * expected text after a rename to `cast` is the same template rendered with `cast`. Everything
 * else — a fenced block, inline code, a URL fragment, a tag that only starts the same — is literal
 * and must come back byte-identical.
 */

export const OLD_CHARACTER_TAG = "canon/character";
export const NEW_CHARACTER_TAG = "cast";

export const VILLAIN_PATH = "30 Canon/31 Characters/Live Villain.md";
export const PLAIN_CHARACTER_PATH = "30 Canon/31 Characters/Mara Stoneway.md";
/** A note whose only `canon/character` is inside a Dataview code block: never touched. */
export const QUERY_NOTE_PATH = "sf-views/characters-in-scene.md";
export const OWN_BASE_PATH = "Codex/My villains.base";
export const OWN_DATAVIEW_PATH = "Codex/Cast list.md";

/** The character fixture with child tags in the `tags` Property and inline (mockup E3a). */
export function villainNote(tag: string): string {
	return [
		"---",
		"type: character",
		"name: Live Villain",
		"role: antagonist",
		"tags:",
		`  - ${tag}`,
		`  - ${tag}/villain`,
		"---",
		"",
		`The villain of the live test. Inline: #${tag} and a child tag #${tag}/villain.`,
		"",
		"A tag that only starts the same stays: #canon/characters.",
		"Inline code stays: `#canon/character`. So does a link: https://example.com/#canon/character",
		"",
		"```",
		"#canon/character inside a fenced code block",
		"```",
		"",
		"~~~md",
		"#canon/character/villain inside a tilde fence",
		"~~~",
		"",
	].join("\n");
}

/** Notes already carrying the new tag, for the merge line (mockup E3b). */
export function crowdNote(n: number, tag: string): string {
	return ["---", "type: character", `name: Crowd ${n}`, "tags:", `  - ${tag}`, "---", "", `Crowd member ${n}.`, ""].join("\n");
}

/** Many character notes, so the rename runs long enough to capture its progress (mockup E4a). */
export function bulkNotes(count: number, tag: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (let i = 1; i <= count; i++) {
		const id = String(i).padStart(4, "0");
		out[`90 Inbox/Live Bulk/Bulk ${id}.md`] = ["---", "tags:", `  - ${tag}`, "---", "", `Bulk note ${id}, #${tag}.`, ""].join("\n");
	}
	return out;
}

/** An own Bases collection that selects the old tag (mockup E3d, PRD F7). */
export function ownBase(tag: string): string {
	return [
		"filters:",
		"  and:",
		`    - file.hasTag("${tag}")`,
		"views:",
		"  - type: table",
		"    name: My villains",
		"",
	].join("\n");
}

/** An own Dataview collection that selects the old tag (mockup E3d, PRD F7). */
export function ownDataview(tag: string): string {
	return [
		"---",
		"sf-view: true",
		"sf-version: 1",
		"sf-name: Cast list",
		"sf-engine: dataview-dql",
		"---",
		"",
		"```dataview",
		"TABLE role",
		`FROM #${tag}`,
		"```",
		"",
	].join("\n");
}

/** The files every scenario vault gets: the villain and the two own collections. */
export function baseFixtureFiles(): Record<string, string> {
	return {
		[VILLAIN_PATH]: villainNote(OLD_CHARACTER_TAG),
		[OWN_BASE_PATH]: ownBase(OLD_CHARACTER_TAG),
		[OWN_DATAVIEW_PATH]: ownDataview(OLD_CHARACTER_TAG),
	};
}

export function crowdFiles(count: number, tag: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (let i = 1; i <= count; i++) out[`30 Canon/31 Characters/Crowd ${i}.md`] = crowdNote(i, tag);
	return out;
}

/**
 * The story files Story Forge ships. A temp vault drops the source vault's copies, so "Set up
 * story files" writes them with install records (they then follow a tag change, PRD F4).
 */
export const STORY_FILE_FOLDERS = ["00 Meta/FileClasses", "00 Meta/Templates", "00 Meta/Schema"] as const;

/**
 * Read-back from disk: a byte snapshot of the temp vault and the difference between two.
 * Used to prove "undo → vault byte-identical except the notes edited in between" (spec 011 T9.3)
 * and that a refusal or a setting-only change writes no note.
 */
import fs from "node:fs";
import path from "node:path";

export type Snapshot = ReadonlyMap<string, Buffer>;

export interface SnapshotDiff {
	readonly changed: readonly string[];
	readonly added: readonly string[];
	readonly removed: readonly string[];
}

/** Every file under `root` except `.obsidian/` (Obsidian's own state), keyed `/`-relative. */
export function snapshotVault(root: string): Snapshot {
	const out = new Map<string, Buffer>();
	const walk = (rel: string): void => {
		for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
			const child = rel === "" ? e.name : `${rel}/${e.name}`;
			if (child === ".obsidian" || child === ".trash") continue;
			if (e.isDirectory()) walk(child);
			else if (e.isFile()) out.set(child, fs.readFileSync(path.join(root, child)));
		}
	};
	walk("");
	return out;
}

export function diffSnapshots(before: Snapshot, after: Snapshot): SnapshotDiff {
	const changed: string[] = [];
	const removed: string[] = [];
	for (const [p, buf] of before) {
		const now = after.get(p);
		if (now === undefined) removed.push(p);
		else if (!now.equals(buf)) changed.push(p);
	}
	const added = [...after.keys()].filter((p) => !before.has(p));
	return { changed: changed.sort(), added: added.sort(), removed: removed.sort() };
}

/** True when nothing differs. */
export function isSameSnapshot(d: SnapshotDiff): boolean {
	return d.changed.length === 0 && d.added.length === 0 && d.removed.length === 0;
}

/** One line per difference, for an assertion message. */
export function describeDiff(d: SnapshotDiff): string {
	const lines = [
		...d.changed.map((p) => `changed ${p}`),
		...d.added.map((p) => `added ${p}`),
		...d.removed.map((p) => `removed ${p}`),
	];
	return lines.length === 0 ? "(no differences)" : lines.join("\n");
}

export function readVaultText(root: string, rel: string): string {
	return fs.readFileSync(path.join(root, rel), "utf8");
}

/** The fenced code blocks of `text`, verbatim, fences included. */
export function codeBlocks(text: string): string[] {
	return text.match(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm) ?? [];
}

/** The note's text after its frontmatter block (the whole text when it has none). */
export function bodyOf(text: string): string {
	const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text);
	return m === null ? text : text.slice(m[0].length);
}

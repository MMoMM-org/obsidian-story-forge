/**
 * renameRig — the shared test rig for `renameNoteTags` (spec 011 T7.4/T7.5).
 *
 * The vault is the in-memory one and each note's text holds its frontmatter as YAML (the `yaml`
 * package behind the mock's `parseYaml`/`stringifyYaml`). `processFrontMatter` parses that text, runs
 * the callback and writes the note back, as Obsidian does; `getFileCache` reports the frontmatter
 * parsed from the same text. Undo and redo go through the real journal and the real `restore`.
 */
import { vi } from "vitest";
import { App, createMockCachedMetadata, parseYaml, stringifyYaml, wireMemoryVault, type MemoryVault, type TFile } from "../../__mocks__/obsidian";
import { installWriteRecorder } from "inspector/frontmatterWriter";
import { createUndoJournal, type OwnedUndoJournal } from "undo/undoJournal";
import { fakeStore } from "../../undo/journalHarness";

const live: (() => void)[] = [];

/** Tear down every rig built since the last call; call it from `afterEach`. */
export function stopRigs(): void {
	for (const stop of live.splice(0)) stop();
}

// --- the note text -----------------------------------------------------------

export type Fm = Record<string, unknown>;

/** A note as `processFrontMatter` writes it: a YAML header (none when empty), then the body. */
export function note(fm: Fm, body: string): string {
	return Object.keys(fm).length === 0 ? body : `---\n${stringifyYaml(fm)}---\n${body}`;
}

/** The parsed header and the body; a malformed header throws (YAMLParseError). */
export function split(text: string): { fm: Fm; body: string } {
	if (!text.startsWith("---\n")) return { fm: {}, body: text };
	const end = text.indexOf("\n---\n", 3);
	if (end < 0) return { fm: {}, body: text };
	const yaml = text.slice(4, end + 1);
	return { fm: (parseYaml(yaml) as Fm | null) ?? {}, body: text.slice(end + 5) };
}

export type ProcessFrontMatter = (file: TFile, fn: (fm: Fm) => void) => Promise<void>;

/** `processFrontMatter` as Obsidian does it: parse the header, run `fn`, write the note back. */
function frontmatterInText(app: App, vault: MemoryVault): ProcessFrontMatter {
	const real: ProcessFrontMatter = async (file, fn) => {
		const text = vault.files.get(file.path);
		if (text === undefined) throw new Error(`File not found: ${file.path}`);
		const { fm, body } = split(text);
		fn(fm);
		vault.files.set(file.path, note(fm, body));
	};
	vi.mocked(app.fileManager.processFrontMatter).mockImplementation(real);
	return real;
}

function cacheFromText(app: App, vault: MemoryVault): void {
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((file: TFile) => {
		const text = vault.files.get(file.path);
		if (text === undefined) return null;
		try {
			return createMockCachedMetadata({ frontmatter: split(text).fm });
		} catch {
			return createMockCachedMetadata();
		}
	});
}

// --- the rig -----------------------------------------------------------------

export interface Rig {
	readonly app: App;
	readonly vault: MemoryVault;
	readonly journal: OwnedUndoJournal;
	/** The text-backed processFrontMatter, for a test that wraps it. */
	readonly processFrontMatter: ProcessFrontMatter;
	file(path: string, text: string): TFile;
	text(path: string): string | undefined;
}

export function rig(): Rig {
	const app = new App();
	const vault = wireMemoryVault(app);
	const processFrontMatter = frontmatterInText(app, vault);
	cacheFromText(app, vault);
	let restore: ReturnType<typeof installWriteRecorder>["restore"] | null = null;
	const journal = createUndoJournal({ app, store: fakeStore(), persist: () => true, notify: () => undefined, now: () => 1_000, restore: () => restore! });
	const handle = installWriteRecorder(app, journal);
	restore = handle.restore;
	live.push(() => { handle.uninstall(); journal.dispose(); });
	return {
		app, vault, journal, processFrontMatter,
		file: (path, text) => {
			vault.files.set(path, text);
			return app.vault.getFileByPath(path)!;
		},
		text: (path) => vault.files.get(path),
	};
}

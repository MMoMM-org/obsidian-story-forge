/**
 * fileClassVault.claimants.test.ts — T1.1 (spec 020, Phase 1).
 *
 * Which FileClasses claim the scene tag (or, failing that, a scene folder), the
 * path a FileClass name resolves to, and the path order that makes the
 * editor's own claim deterministic when two FileClasses claim one tag.
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Internal API Changes, ADR-1
 */

import { describe, expect, it, vi } from "vitest";
import { App, type TFile } from "obsidian";
import { createMockCachedMetadata, createMockTagCache, createMockTFile, type CachedMetadata } from "../__mocks__/obsidian";
import { createFileClassCache, type FileClassSource, type OwnedFileClassCache } from "fileclass/fileClassVault";

const FOLDER = "00 Meta/FileClasses";

function cacheOver(app: App): OwnedFileClassCache {
	return createFileClassCache(app, () => FOLDER, () => {});
}

interface Note {
	readonly file: TFile;
	readonly frontmatter?: Record<string, unknown>;
	readonly tags?: string[];
}

function fc(name: string, frontmatter: Record<string, unknown>, sub = ""): Note {
	const dir = sub === "" ? FOLDER : `${FOLDER}/${sub}`;
	return { file: createMockTFile({ basename: name, path: `${dir}/${name}.md` }), frontmatter: { fields: [], ...frontmatter } };
}

/** Seed the vault; `getMarkdownFiles` returns the notes in the order given (the "vault order"). */
function seed(app: App, notes: readonly Note[]): void {
	const caches = new Map<TFile, CachedMetadata>();
	for (const note of notes) {
		caches.set(
			note.file,
			createMockCachedMetadata({
				...(note.frontmatter ? { frontmatter: note.frontmatter } : {}),
				...(note.tags ? { tags: note.tags.map((tag) => createMockTagCache(tag)) } : {}),
			}),
		);
	}
	const files = notes.map((n) => n.file);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => files.find((f) => f.path === p) ?? null);
}

const noPaths = (): readonly string[] => [];

describe("FileClassSource.claimants — byTag", () => {
	it("matches tagNames exactly, with or without '#', ignoring null entries", () => {
		const app = new App();
		seed(app, [
			fc("fc-scene", { tagNames: ["scene"] }),
			fc("fc-hashed", { tagNames: [null, "#scene"] }),
			fc("fc-other", { tagNames: ["canon/character"] }),
		]);

		const { byTag, byFolder } = cacheOver(app).claimants("scene", noPaths);

		expect(byTag.map((c) => c.name)).toEqual(["fc-hashed", "fc-scene"]);
		expect(byFolder).toEqual([]);
	});

	it("is case-sensitive and does not match child or parent tags", () => {
		const app = new App();
		seed(app, [
			fc("fc-upper", { tagNames: ["Scene"] }),
			fc("fc-child", { tagNames: ["scene/act1"] }),
			fc("fc-parent", { tagNames: ["story"] }),
		]);

		expect(cacheOver(app).claimants("scene", noPaths).byTag).toEqual([]);
		expect(cacheOver(app).claimants("story/scene", noPaths).byTag).toEqual([]);
	});

	it("sorts claimants by path in code-unit order, not vault order", () => {
		const app = new App();
		// Vault order puts fc-scene first; code-unit order puts "-" (0x2D) before "." (0x2E).
		seed(app, [
			fc("fc-scene", { tagNames: ["scene"] }),
			fc("fc-scene-alt", { tagNames: ["scene"] }),
			fc("Zeta", { tagNames: ["scene"] }),
		]);

		const { byTag } = cacheOver(app).claimants("scene", noPaths);

		// Uppercase sorts before lowercase in code-unit order; localeCompare would put Zeta last.
		expect(byTag).toEqual([
			{ name: "Zeta", path: `${FOLDER}/Zeta.md` },
			{ name: "fc-scene-alt", path: `${FOLDER}/fc-scene-alt.md` },
			{ name: "fc-scene", path: `${FOLDER}/fc-scene.md` },
		]);
	});

	it("does not read scenePaths when a FileClass claims the tag", () => {
		const app = new App();
		seed(app, [fc("fc-scene", { tagNames: ["scene"], filesPaths: ["10 Scenes"] })]);
		const scenePaths = vi.fn(() => ["10 Scenes/One.md"]);

		const { byFolder } = cacheOver(app).claimants("scene", scenePaths);

		expect(scenePaths).not.toHaveBeenCalled();
		expect(byFolder).toEqual([]);
	});
});

describe("FileClassSource.claimants — byFolder", () => {
	it("is filled from filesPaths covering a scene's folder when no FileClass claims the tag", () => {
		const app = new App();
		seed(app, [
			fc("fc-scene", { tagNames: [null], filesPaths: ["10 Story"] }),
			fc("fc-deep", { filesPaths: ["10 Story/11 Scenes"] }),
			fc("fc-elsewhere", { filesPaths: ["30 Canon"] }),
			// "10 Sto" is a prefix of the string, not a folder of the scene.
			fc("fc-prefix", { filesPaths: ["10 Sto", null] }),
		]);
		const scenePaths = vi.fn(() => ["10 Story/11 Scenes/Opening.md"]);

		const { byTag, byFolder } = cacheOver(app).claimants("scene", scenePaths);

		expect(byTag).toEqual([]);
		expect(scenePaths).toHaveBeenCalled();
		expect(byFolder).toEqual([
			{ name: "fc-deep", path: `${FOLDER}/fc-deep.md` },
			{ name: "fc-scene", path: `${FOLDER}/fc-scene.md` },
		]);
	});

	it("is empty when neither the tag nor a scene folder is claimed", () => {
		const app = new App();
		seed(app, [fc("fc-elsewhere", { filesPaths: ["30 Canon"] })]);

		expect(cacheOver(app).claimants("scene", () => ["10 Story/A.md"])).toEqual({ byTag: [], byFolder: [] });
	});
});

describe("FileClassSource.pathOf", () => {
	it("returns the direct path, a subfolder path, or undefined", () => {
		const app = new App();
		seed(app, [fc("fc-scene", {}), fc("fc-nested", {}, "Custom")]);
		const source: FileClassSource = cacheOver(app);

		expect(source.pathOf("fc-scene")).toBe(`${FOLDER}/fc-scene.md`);
		expect(source.pathOf("fc-nested")).toBe(`${FOLDER}/Custom/fc-nested.md`);
		expect(source.pathOf("fc-missing")).toBeUndefined();
	});
});

describe("nameFor — two FileClasses claim a note's tag (editor regression)", () => {
	it("picks the first by path, not the first in vault order", () => {
		const app = new App();
		const note = createMockTFile({ basename: "Opening", path: "10 Story/Opening.md" });
		seed(app, [
			fc("fc-scene", { tagNames: ["scene"] }),
			fc("fc-scene-alt", { tagNames: ["scene"] }),
			{ file: note, tags: ["#scene"] },
		]);

		expect(cacheOver(app).nameFor(note)).toBe("fc-scene-alt");
	});
});

/**
 * linkCandidates — which notes a relation field offers, and how a pick is stored
 * (spec 017, ADR-3 / ADR-5).
 *
 * Candidates are the vault's Markdown files in folder scope, of a target kind,
 * minus the ones the field already holds, fuzzy-matched on the basename. A pick
 * is stored as `[[fileToLinktext(file, sourcePath, true)]]`.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — Example: Candidate selection, ADR-3, ADR-5
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F2 AC-1..AC-6, AC-9
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, type TFile } from "obsidian";
import { createMockCachedMetadata, createMockTagCache, createMockTFile } from "../__mocks__/obsidian";
import { createLinkCandidateSource, type LinkCandidateSource } from "links/linkCandidates";
import { ScopingService } from "scoping/ScopingService";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import type { FolderScope } from "scoping/folderScope";
import type { EntityKind } from "scoping/NoteContext";

const SOURCE = "10 Manuscript/Scene 5.md";

function note(path: string): TFile {
	const name = path.split("/").pop() ?? path;
	return createMockTFile({ path, name, basename: name.replace(/\.md$/, "") });
}

const MARA = note("20 Canon/Characters/Mara Stoneway.md");
const MARKET = note("20 Canon/Locations/Moonharbor Market.md");
const TEMPLATE = note("00 Meta/Templates/Character.md");
const TOMAS = note("20 Canon/Characters/Tomas Ferro.md");
const JONAS = note("20 Canon/Characters/Jonas Kell.md");

const BASE_KINDS: Readonly<Record<string, EntityKind>> = {
	[MARA.path]: "character",
	[MARKET.path]: "location",
	[TEMPLATE.path]: "character",
	[TOMAS.path]: "character",
	[JONAS.path]: "character",
};

const WALKTHROUGH_SCOPE: FolderScope = { included: ["20 Canon", "10 Manuscript"], excluded: ["00 Meta"] };

let app: App;
let KINDS: Record<string, EntityKind>;
let scope: FolderScope;

function source(limit?: number): LinkCandidateSource {
	return createLinkCandidateSource(
		app,
		{ classify: (f: TFile): EntityKind => KINDS[f.path] ?? "unknown" },
		() => scope,
		limit,
	);
}

function paths(files: TFile[]): string[] {
	return files.map((f) => f.path);
}

beforeEach(() => {
	app = new App();
	KINDS = { ...BASE_KINDS };
	scope = WALKTHROUGH_SCOPE;
	const files = [MARA, MARKET, TEMPLATE, TOMAS, JONAS];
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
	// Resolve by basename, the way a bare `[[Name]]` link resolves in a vault without clashes.
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation(
		(linkpath: string) => files.find((f) => f.basename === linkpath || f.path === linkpath) ?? null,
	);
});

describe("candidates — the traced walkthrough", () => {
	it("offers Mara then Tomas for `ma`, dropping kind, scope and match misses", () => {
		expect(paths(source().candidates("ma", ["character"], [], SOURCE))).toEqual([MARA.path, TOMAS.path]);
	});

	it("drops a note of another kind (Moonharbor Market is a location)", () => {
		expect(paths(source().candidates("ma", ["location"], [], SOURCE))).toEqual([MARKET.path]);
	});

	it("drops a note out of folder scope even when kind and match fit", () => {
		expect(paths(source().candidates("char", ["character"], [], SOURCE))).not.toContain(TEMPLATE.path);
	});

	it("drops a held note", () => {
		expect(paths(source().candidates("ma", ["character"], ["[[Mara Stoneway]]"], SOURCE))).toEqual([TOMAS.path]);
	});
});

describe("candidates — rules", () => {
	it("leaves out the note being edited: no self-links (#104)", () => {
		expect(paths(source().candidates("", ["character"], [], MARA.path))).toEqual([JONAS.path, TOMAS.path]);
	});

	it("offers every in-scope note when targets is undefined", () => {
		expect(paths(source().candidates("", undefined, [], SOURCE))).toEqual([
			JONAS.path,
			MARA.path,
			MARKET.path,
			TOMAS.path,
		]);
	});

	it("counts alias and heading forms as held, matched by resolved path", () => {
		const held = ["[[Mara Stoneway|Mara]]", "[[Tomas Ferro#Past]]"];
		expect(paths(source().candidates("", ["character"], held, SOURCE))).toEqual([JONAS.path]);
	});

	it("passes the source path to resolution of held links", () => {
		source().candidates("", ["character"], ["[[Mara Stoneway]]"], SOURCE);
		expect(app.metadataCache.getFirstLinkpathDest).toHaveBeenCalledWith("Mara Stoneway", SOURCE);
	});

	it("ignores a held plain-text value that resolves to nothing", () => {
		expect(paths(source().candidates("", ["character"], ["Nobody"], SOURCE))).toEqual([
			JONAS.path,
			MARA.path,
			TOMAS.path,
		]);
	});

	it("lists by name for an empty or blank query", () => {
		expect(paths(source().candidates("  ", ["character"], [], SOURCE))).toEqual([JONAS.path, MARA.path, TOMAS.path]);
	});

	it("ranks by score, then by name on equal score", () => {
		const anna = note("20 Canon/Characters/Anna Ma.md");
		const zora = note("20 Canon/Characters/Zora Ma.md");
		KINDS[anna.path] = "character";
		KINDS[zora.path] = "character";
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([zora, TOMAS, anna, MARA]);
		// Mara (match at 0) beats Tomas (at 2); Anna Ma and Zora Ma tie (at 5) and sort by name.
		expect(paths(source().candidates("ma", ["character"], [], SOURCE))).toEqual([
			MARA.path,
			TOMAS.path,
			anna.path,
			zora.path,
		]);
	});

	it("respects the cap", () => {
		expect(paths(source(2).candidates("", ["character"], [], SOURCE))).toEqual([JONAS.path, MARA.path]);
	});

	it("caps at 50 by default", () => {
		const many = Array.from({ length: 60 }, (_, i) => note(`20 Canon/Characters/C${String(i).padStart(2, "0")}.md`));
		for (const f of many) KINDS[f.path] = "character";
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(many);
		expect(source().candidates("", ["character"], [], SOURCE)).toHaveLength(50);
	});

	it("reads the folder scope on every call", () => {
		const candidates = source();
		expect(paths(candidates.candidates("", ["character"], [], SOURCE))).not.toContain(TEMPLATE.path);
		scope = { included: [], excluded: [] };
		expect(paths(candidates.candidates("", ["character"], [], SOURCE))).toContain(TEMPLATE.path);
	});

	it("reads the entity tags on every call: a renamed kind tag applies to the next query (F2 AC-9)", () => {
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) =>
			f === MARA ? createMockCachedMetadata({ tags: [createMockTagCache("#story/hero")] }) : null);
		let tags: EntityTags = DEFAULT_ENTITY_TAGS;
		const candidates = createLinkCandidateSource(app, new ScopingService(app, () => tags), () => scope);
		expect(paths(candidates.candidates("", ["character"], [], SOURCE))).toEqual([]);
		tags = { ...DEFAULT_ENTITY_TAGS, character: "story/hero" };
		expect(paths(candidates.candidates("", ["character"], [], SOURCE))).toEqual([MARA.path]);
	});
});

describe("linkTo", () => {
	it("wraps the shortest link text in brackets", () => {
		expect(source().linkTo(MARA, SOURCE)).toBe("[[Mara Stoneway]]");
	});

	it("asks Obsidian for the extension-less link text from the source", () => {
		source().linkTo(MARA, SOURCE);
		expect(app.metadataCache.fileToLinktext).toHaveBeenCalledWith(MARA, SOURCE, true);
	});

	it("stores the path form Obsidian returns for an ambiguous name", () => {
		vi.mocked(app.metadataCache.fileToLinktext).mockImplementation(
			(file: TFile, _source: string, omitMdExtension?: boolean) =>
				omitMdExtension === true ? "Characters/Mara Stoneway" : file.path,
		);
		expect(source().linkTo(MARA, SOURCE)).toBe("[[Characters/Mara Stoneway]]");
	});
});

describe("resolves", () => {
	it("is true for a link to an existing note", () => {
		expect(source().resolves("[[Mara Stoneway|M]]", SOURCE)).toBe(true);
		expect(app.metadataCache.getFirstLinkpathDest).toHaveBeenCalledWith("Mara Stoneway", SOURCE);
	});

	it("is false for a link to nothing", () => {
		expect(source().resolves("[[Nobody]]", SOURCE)).toBe(false);
	});

	it("asks the vault on every call: a link to nothing resolves once its note exists (F3 AC-3)", () => {
		const candidates = source();
		expect(candidates.resolves("[[Captain Vell]]", SOURCE)).toBe(false);
		const vell = note("20 Canon/Characters/Captain Vell.md");
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => (l === "Captain Vell" ? vell : null));
		expect(candidates.resolves("[[Captain Vell]]", SOURCE)).toBe(true);
	});

	it("resolves bare text as a link path", () => {
		expect(source().resolves("Tomas Ferro", SOURCE)).toBe(true);
	});
});

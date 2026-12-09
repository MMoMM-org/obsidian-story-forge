/**
 * collectionSections.membership.test.ts — which built-in claims a linked note (spec 011, ADR-57).
 *
 * `buildPanelCollections(...).collectionOf` reads the note's tags from the metadata cache and asks
 * the Library's own membership rule. Obsidian treats tags case-insensitively, so a note tagged
 * `#Canon/Character` belongs to the Characters built-in just as `#canon/character` does.
 */
import { describe, expect, it, vi } from "vitest";
import { createMockTagCache, App, createMockCachedMetadata, createMockTFile } from "../__mocks__/obsidian";
import type { App as ObsidianApp } from "obsidian";
import { buildPanelCollections } from "panel/collectionSections";

type Row = Parameters<typeof buildPanelCollections>[1][number];

const ROWS: readonly Row[] = [
	{ id: "character", label: "Characters", tag: "canon/character", includedFolders: [], excludedFolders: [], effective: { anvil: true, workbench: true }, provenance: "built-in" as const },
	{ id: "location", label: "Locations", tag: "Canon/Location", includedFolders: [], excludedFolders: [], effective: { anvil: true, workbench: true }, provenance: "built-in" as const },
];

function claimOf(tag: string, rows: typeof ROWS = ROWS, path = "30 Canon/Elke.md"): string | null {
	const app = new App();
	const note = createMockTFile({ path, basename: "Elke" });
	vi.mocked(app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ tags: [createMockTagCache(tag)] }));
	return buildPanelCollections(app as unknown as ObsidianApp, rows).collectionOf(note);
}

describe("buildPanelCollections — collectionOf matches tags case-insensitively", () => {
	it("claims a note whose tag differs from the built-in's tag only in case", () => {
		expect(claimOf("#Canon/Character")).toBe("character");
	});

	it("claims a note for a built-in whose tag carries the capitals", () => {
		expect(claimOf("#canon/location")).toBe("location");
	});

	it("claims nothing for a tag no built-in uses", () => {
		expect(claimOf("#canon/creature")).toBeNull();
	});
});

describe("buildPanelCollections — collectionOf honours Included folders (spec 015)", () => {
	const included = (folders: string[]): typeof ROWS => ROWS.map((r) => ({ ...r, includedFolders: folders }));

	it("claims nothing for a tagged note outside every included folder", () => {
		expect(claimOf("#canon/character", included(["Novels"]), "30 Canon/Elke.md")).toBeNull();
	});

	it("claims a tagged note under an included folder", () => {
		expect(claimOf("#canon/character", included(["Novels"]), "Novels/Elke.md")).toBe("character");
	});
});

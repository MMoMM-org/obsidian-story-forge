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

const ROWS = [
	{ id: "character", label: "Characters", tag: "canon/character", excludedFolders: [], effective: { anvil: true, workbench: true }, provenance: "built-in" as const },
	{ id: "location", label: "Locations", tag: "Canon/Location", excludedFolders: [], effective: { anvil: true, workbench: true }, provenance: "built-in" as const },
];

function claimOf(tag: string): string | null {
	const app = new App();
	const note = createMockTFile({ path: "30 Canon/Elke.md", basename: "Elke" });
	vi.mocked(app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ tags: [createMockTagCache(tag)] }));
	return buildPanelCollections(app as unknown as ObsidianApp, ROWS).collectionOf(note);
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

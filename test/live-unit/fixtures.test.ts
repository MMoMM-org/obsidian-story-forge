/**
 * The live fixtures document what a rename must and must not change, so they are checked here:
 * rendering the villain with the new tag changes only the `{T}` occurrences, and the parts that
 * must stay byte-identical (code, URL, look-alike tag) are the same in both renderings.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bodyOf, codeBlocks } from "../live/disk";
import { bulkNotes, crowdFiles, NEW_CHARACTER_TAG, OLD_CHARACTER_TAG, villainNote } from "../live/fixtures";
import { worldSpec } from "../live/world";

const SOURCE = path.resolve(__dirname, "../StoryForge");

describe("villainNote", () => {
	const before = villainNote(OLD_CHARACTER_TAG);
	const after = villainNote(NEW_CHARACTER_TAG);

	it("has exact and child tags in the tags Property and inline", () => {
		expect(before).toMatch(/^tags:\n {2}- canon\/character\n {2}- canon\/character\/villain$/m);
		expect(bodyOf(before)).toContain("#canon/character and a child tag #canon/character/villain.");
	});

	it("the rename changes the inline tags only; code, links and look-alikes are identical", () => {
		expect(bodyOf(after)).toContain("#cast and a child tag #cast/villain.");
		expect(codeBlocks(after)).toEqual(codeBlocks(before));
		expect(codeBlocks(before)).toHaveLength(2);
		for (const kept of ["#canon/characters", "`#canon/character`", "https://example.com/#canon/character"]) {
			expect(before).toContain(kept);
			expect(after).toContain(kept);
		}
	});

	it("every line that differs between the two renderings is a tag line", () => {
		const a = before.split("\n");
		const b = after.split("\n");
		const differing = a.map((line, i) => [line, b[i]] as const).filter(([x, y]) => x !== y).map(([x]) => x);
		expect(differing).toEqual(["  - canon/character", "  - canon/character/villain", "The villain of the live test. Inline: #canon/character and a child tag #canon/character/villain."]);
	});
});

describe("data-mix files", () => {
	it("crowd notes carry the merge tag; bulk notes carry the character tag", () => {
		expect(Object.keys(crowdFiles(3, "people"))).toHaveLength(3);
		expect(Object.values(crowdFiles(1, "people"))[0]).toContain("  - people");
		const bulk = bulkNotes(12, OLD_CHARACTER_TAG);
		expect(Object.keys(bulk)).toHaveLength(12);
		expect(Object.keys(bulk)[11]).toBe("90 Inbox/Live Bulk/Bulk 0012.md");
	});
});

describe("worldSpec", () => {
	it("drops the shipped story files so Set up story files writes them with records", () => {
		const spec = worldSpec({}, SOURCE);
		expect(spec.drop).toEqual(expect.arrayContaining(["00 Meta/FileClasses", "00 Meta/Templates", "00 Meta/Schema"]));
		expect(Object.keys(spec.files ?? {})).toEqual(expect.arrayContaining(["30 Canon/31 Characters/Live Villain.md", "Codex/My villains.base"]));
	});

	it("E3c's world drops every plotline note of the test vault, and only notes outside 00 Meta", () => {
		const dropped = (worldSpec({ dropCarrying: ["planning/plotline"] }, SOURCE).drop ?? []).filter((p) => p.endsWith(".md"));
		expect(dropped.length).toBeGreaterThan(0);
		expect(dropped.every((p) => p.startsWith("20 Planning/"))).toBe(true);
	});

	it("E1d's world has no character note left and no villain", () => {
		const spec = worldSpec({ fixtures: false, dropCarrying: ["canon/character"] }, SOURCE);
		expect(spec.drop).toEqual(expect.arrayContaining(["30 Canon/31 Characters/Mara Stoneway.md"]));
		expect(Object.keys(spec.files ?? {})).toEqual([]);
	});
});

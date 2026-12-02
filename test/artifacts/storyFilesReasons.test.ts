/**
 * T4.4 – storyFilesReasons: the reason lines for story files a tag change touches (spec 011,
 * ADR-59): a `retag` names the tag change; an edited file kept by it says it keeps the old tag.
 *
 * @ref PRD/F4-AC4; SDD/AC Feature 4, item 2
 */

import { describe, expect, it } from "vitest";
import { editedItemRefusal, retagReason } from "../../src/artifacts/storyFilesReasons";
import type { PlanItem, TagChange } from "../../src/artifacts/artifactTypes";

const CHARACTER: TagChange = { kind: "character", from: "canon/character", to: "cast" };
const LOCATION: TagChange = { kind: "location", from: "canon/location", to: "places" };
const SCENE: TagChange = { kind: "scene", from: "manuscript/scene", to: "beat" };

function edited(tagChanges?: readonly TagChange[]): PlanItem {
	const entry = { id: "fileclasses/fc-scene.md", set: "fileclasses" as const, relPath: "fc-scene.md", source: "", checksum: "", placeholders: [] };
	return tagChanges === undefined
		? { entry, path: "00 Meta/FileClasses/fc-scene.md", action: "skip-edited" }
		: { entry, path: "00 Meta/FileClasses/fc-scene.md", action: "skip-edited", tagChanges };
}

const EDITED = "Not updated: 00 Meta/FileClasses/fc-scene.md was edited after it was installed, and updating would overwrite those edits.";

describe("retagReason", () => {
	it("names one changed tag by its kind and new tag", () => {
		expect(retagReason([CHARACTER])).toBe("The character tag changed to #cast.");
	});

	it("names two changed tags", () => {
		expect(retagReason([CHARACTER, LOCATION])).toBe("The character and location tags changed to #cast and #places.");
	});

	it("names three changed tags with commas", () => {
		expect(retagReason([CHARACTER, LOCATION, SCENE])).toBe(
			"The character, location and scene tags changed to #cast, #places and #beat.",
		);
	});
});

describe("editedItemRefusal", () => {
	it("is the plain edited refusal without a tag change", () => {
		expect(editedItemRefusal(edited(), "Not updated")).toBe(EDITED);
		expect(editedItemRefusal(edited([]), "Not updated")).toBe(EDITED);
	});

	it("adds that the file keeps the old tag", () => {
		expect(editedItemRefusal(edited([CHARACTER]), "Not updated")).toBe(`${EDITED} It keeps #canon/character.`);
	});

	it("names every old tag the file keeps", () => {
		expect(editedItemRefusal(edited([CHARACTER, LOCATION]), "Not updated")).toBe(
			`${EDITED} It keeps #canon/character and #canon/location.`,
		);
	});
});

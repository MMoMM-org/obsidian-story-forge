/**
 * T1.4 (spec 016, ADR-3) — the "section" ViewRecord kind.
 *
 * Contracts under test:
 *   - applyDefaults keeps kind:"section" (no fail-closed fallback to "view")
 *   - sectionKinds: a string becomes a one-item list; unknown kinds, non-strings and
 *     duplicates are dropped; anything else is an empty list. Absent on other kinds.
 *   - sectionEmpty: "native" (default) | "hide" | { text }; a blank text falls back to
 *     "native". Absent on other kinds.
 *   - a section record never gets a command (applyDefaults forces command:false), never a
 *     Workbench tab, Anvil pill, Library collection row or Card row.
 */

import { describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import { applyDefaults, isKind, isSchemaKind, type ViewRecord } from "../../src/store/types";
import { SCHEMA_KINDS } from "../../src/schema/generatedKinds";
import {
	addableCollections,
	anvilPills,
	buildCards,
	buildCollections,
	workbenchTabs,
} from "../../src/library/collectionStore";
import { DEFAULT_SETTINGS } from "../../src/types/index";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";

/** A raw stored record, as data.json might hold it (fields may be malformed). */
function raw(fields: Record<string, unknown>): Partial<ViewRecord> {
	return fields as Partial<ViewRecord>;
}

function sectionRecord(overrides: Record<string, unknown> = {}): ViewRecord {
	return applyDefaults(
		raw({
			kind: "section",
			provenance: "imported",
			enabled: true,
			source: "Views/Allies.md",
			engine: "dataview-dql",
			command: true,
			surfaces: { anvil: true, workbench: true },
			sectionKinds: ["character"],
			...overrides,
		}),
	);
}

describe("applyDefaults — kind:\"section\"", () => {
	it("keeps the section kind", () => {
		expect(isKind("section")).toBe(true);
		expect(sectionRecord().kind).toBe("section");
	});

	it("keeps a list of known kinds, in order", () => {
		expect(sectionRecord({ sectionKinds: ["scene", "character"] }).sectionKinds).toEqual(["scene", "character"]);
	});

	it("turns a single string into a one-item list", () => {
		expect(sectionRecord({ sectionKinds: "location" }).sectionKinds).toEqual(["location"]);
	});

	it("drops unknown kinds, non-strings and duplicates", () => {
		const rec = sectionRecord({ sectionKinds: ["character", "dragon", 7, null, "character", "lore"] });
		expect(rec.sectionKinds).toEqual(["character", "lore"]);
	});

	it("an unknown single string becomes an empty list", () => {
		expect(sectionRecord({ sectionKinds: "dragon" }).sectionKinds).toEqual([]);
	});

	it("a missing or malformed list becomes an empty list", () => {
		expect(sectionRecord({ sectionKinds: undefined }).sectionKinds).toEqual([]);
		expect(sectionRecord({ sectionKinds: { character: true } }).sectionKinds).toEqual([]);
	});

	it("sectionEmpty defaults to \"native\"", () => {
		expect(sectionRecord().sectionEmpty).toBe("native");
	});

	it("sectionEmpty keeps \"hide\" and \"native\"", () => {
		expect(sectionRecord({ sectionEmpty: "hide" }).sectionEmpty).toBe("hide");
		expect(sectionRecord({ sectionEmpty: "native" }).sectionEmpty).toBe("native");
	});

	it("sectionEmpty keeps a { text } message", () => {
		expect(sectionRecord({ sectionEmpty: { text: "No allies yet" } }).sectionEmpty).toEqual({ text: "No allies yet" });
	});

	it("sectionEmpty with a blank or non-string text falls back to \"native\"", () => {
		expect(sectionRecord({ sectionEmpty: { text: "   " } }).sectionEmpty).toBe("native");
		expect(sectionRecord({ sectionEmpty: { text: 3 } }).sectionEmpty).toBe("native");
		expect(sectionRecord({ sectionEmpty: "shout" }).sectionEmpty).toBe("native");
		expect(sectionRecord({ sectionEmpty: ["hide"] }).sectionEmpty).toBe("native");
	});

	it("a section record never asks for a command", () => {
		expect(sectionRecord({ command: true }).command).toBe(false);
	});

	it("other kinds carry neither section field", () => {
		const rec = applyDefaults(raw({ kind: "collection", sectionKinds: ["character"], sectionEmpty: "hide" }));
		expect("sectionKinds" in rec).toBe(false);
		expect("sectionEmpty" in rec).toBe(false);
	});

	it("other kinds keep their command flag", () => {
		expect(applyDefaults(raw({ kind: "collection", command: true })).command).toBe(true);
	});
});

describe("a section record has no Library row, tab or pill", () => {
	const views: Record<string, ViewRecord> = { sec: sectionRecord() };
	const collections = buildCollections(views, DEFAULT_SETTINGS, DEFAULT_ENTITY_TAGS);

	it("is not a Library collection", () => {
		expect(collections.map((c) => c.id)).not.toContain("sec");
	});

	it("is not a Card", () => {
		expect(buildCards(views, DEFAULT_SETTINGS).map((c) => c.id)).not.toContain("sec");
	});

	it("gets no Workbench tab", () => {
		expect(workbenchTabs(collections).map((c) => c.id)).not.toContain("sec");
	});

	it("gets no Anvil pill and is not offered by + Collection", () => {
		expect(anvilPills(collections).map((c) => c.id)).not.toContain("sec");
		expect(addableCollections(collections).map((c) => c.id)).not.toContain("sec");
	});
});

describe("a section record registers no command", () => {
	it("_restoreViewCommands skips a stored section with command:true", async () => {
		const { default: StoryForgePlugin } = await import("main");
		const plugin = new StoryForgePlugin(new App());
		plugin.loadData.mockResolvedValue({
			views: {
				sec: { ...sectionRecord(), command: true, commandName: "Allies" },
				col: applyDefaults(raw({ kind: "collection", command: true, commandName: "Cast", engine: "dataview-dql" })),
			},
		});
		await plugin.onload();
		await vi.waitFor(() =>
			expect(plugin.addCommand).toHaveBeenCalledWith(expect.objectContaining({ id: "view-col" })),
		);
		const restore = (plugin as unknown as { _restoreViewCommands: () => Promise<void> })._restoreViewCommands;
		vi.mocked(plugin.addCommand).mockClear();
		await restore.call(plugin);

		expect(plugin.addCommand).not.toHaveBeenCalledWith(expect.objectContaining({ id: "view-sec" }));
		expect(plugin.addCommand).toHaveBeenCalledWith(expect.objectContaining({ id: "view-col" }));
	});
});

describe("isSchemaKind — the one schema-kind guard (importer and stored records)", () => {
	it("accepts every schema kind", () => {
		for (const kind of SCHEMA_KINDS) expect(isSchemaKind(kind)).toBe(true);
	});

	it.each([["character-fantasy"], ["Location"], [" location"], [""], [3], [null], [undefined], [{ kind: "location" }]])(
		"refuses %j",
		(value) => { expect(isSchemaKind(value)).toBe(false); },
	);
});

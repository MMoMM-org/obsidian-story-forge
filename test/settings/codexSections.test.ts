/**
 * codexSections.test.ts — T1.3 (spec 016-catalog-sections, Phase 1)
 *
 * `PluginSettings.codexSections` holds the per-kind section order and the sections the user
 * switched off (ADR-4: the only on/off switch for sections; operational state in data.json).
 * The normaliser only cleans the shape: known kind keys, string ids, no duplicates. Dropping
 * unknown section ids and appending missing ones is the planner's job, not this one.
 * `sectionsFolder` is the vault folder for the section artifacts, normalised like the other
 * artifact folders.
 *
 * @ref docs/XDD/specs/016-catalog-sections/plan/phase-1.md — T1.3
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Data Storage Changes
 */

import { describe, expect, it } from "vitest";
import { SCHEMA_KINDS } from "../../src/schema/generatedKinds";
import {
	DEFAULT_SECTIONS_FOLDER,
	DEFAULT_SETTINGS,
	normalizeCodexSections,
	normalizeSectionsFolder,
	normalizeSettings,
} from "../../src/types/index";

describe("codexSections defaults", () => {
	it("defaults to an empty record", () => {
		expect(DEFAULT_SETTINGS.codexSections).toEqual({});
	});

	it("loads {} when the stored settings have no codexSections", () => {
		expect(normalizeSettings({}).codexSections).toEqual({});
	});

	it("loads {} for a non-object value", () => {
		for (const bad of [null, undefined, 42, "x", ["character"]]) {
			expect(normalizeCodexSections(bad)).toEqual({});
		}
	});
});

describe("normalizeCodexSections — kind keys", () => {
	it("keeps every schema kind", () => {
		const raw = Object.fromEntries(SCHEMA_KINDS.map((k) => [k, { order: ["a"], off: ["b"] }]));
		expect(Object.keys(normalizeCodexSections(raw)).sort()).toEqual([...SCHEMA_KINDS].sort());
	});

	it("ignores an unknown kind key, __proto__ included", () => {
		const raw = JSON.parse('{"dragon":{"order":["a"],"off":[]},"__proto__":{"order":["x"],"off":[]},"character":{"order":["a"],"off":[]}}') as unknown;
		const out = normalizeCodexSections(raw);
		expect(Object.keys(out)).toEqual(["character"]);
		expect(Object.prototype.hasOwnProperty.call(out, "__proto__")).toBe(false);
	});
});

describe("normalizeCodexSections — order and off lists", () => {
	it("loads [] for a non-array order or off", () => {
		const out = normalizeCodexSections({ character: { order: "facts", off: { a: 1 } } });
		expect(out.character).toEqual({ order: [], off: [] });
	});

	it("loads [] for missing order and off, and for a non-object kind value", () => {
		expect(normalizeCodexSections({ character: {}, scene: 7 })).toEqual({
			character: { order: [], off: [] },
			scene: { order: [], off: [] },
		});
	});

	it("drops non-string ids", () => {
		const out = normalizeCodexSections({ character: { order: ["facts", 3, null, "relations"], off: [true, "notes"] } });
		expect(out.character).toEqual({ order: ["facts", "relations"], off: ["notes"] });
	});

	it("removes duplicates, keeping the first occurrence", () => {
		const out = normalizeCodexSections({ character: { order: ["b", "a", "b", "c", "a"], off: ["x", "x"] } });
		expect(out.character).toEqual({ order: ["b", "a", "c"], off: ["x"] });
	});

	it("keeps ids it does not know — the planner drops those", () => {
		const out = normalizeCodexSections({ location: { order: ["no-such-section"], off: [] } });
		expect(out.location).toEqual({ order: ["no-such-section"], off: [] });
	});

	it("returns fresh copies, never the stored arrays", () => {
		const order = ["a", "b"];
		const off = ["c"];
		const entry = { order, off };
		const raw = { character: entry };
		const out = normalizeCodexSections(raw);
		expect(out).not.toBe(raw);
		expect(out.character).not.toBe(entry);
		expect(out.character?.order).not.toBe(order);
		expect(out.character?.off).not.toBe(off);
		out.character?.order.push("z");
		expect(order).toEqual(["a", "b"]);
	});

	it("survives a save/load round trip", () => {
		const settings = normalizeSettings({ codexSections: { scene: { order: ["b", "a"], off: ["a"] } } });
		const reloaded = normalizeSettings(JSON.parse(JSON.stringify(settings)) as unknown);
		expect(reloaded.codexSections).toEqual({ scene: { order: ["b", "a"], off: ["a"] } });
	});
});

describe("sectionsFolder", () => {
	it("defaults to 00 Meta/Sections", () => {
		expect(DEFAULT_SECTIONS_FOLDER).toBe("00 Meta/Sections");
		expect(DEFAULT_SETTINGS.sectionsFolder).toBe("00 Meta/Sections");
		expect(normalizeSettings({}).sectionsFolder).toBe("00 Meta/Sections");
	});

	it("keeps a valid folder and strips trailing slashes", () => {
		expect(normalizeSectionsFolder("Story/Sections")).toBe("Story/Sections");
		expect(normalizeSectionsFolder("Story/Sections//")).toBe("Story/Sections");
	});

	it("falls back to the default for unset, blank, slashes-only or non-string values", () => {
		for (const bad of [undefined, null, "", "   ", "///", 5, ["x"]]) {
			expect(normalizeSectionsFolder(bad)).toBe(DEFAULT_SECTIONS_FOLDER);
		}
	});

	it("is read by normalizeSettings", () => {
		expect(normalizeSettings({ sectionsFolder: "Meta/Sec/" }).sectionsFolder).toBe("Meta/Sec");
	});
});

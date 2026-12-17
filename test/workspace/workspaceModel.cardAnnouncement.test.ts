/**
 * workspaceModel.cardAnnouncement.test.ts — T1.3 (spec 018 Phase 1)
 *
 * Covers cardAnnouncement — the kanban card's accessible name (mockup K8).
 * Pure model, no DOM.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — Implementation Examples (cardAnnouncement K8)
 * @ref docs/XDD/specs/018-kanban-card-fields/requirements.md — F6 AC-1, AC-2
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import { cardAnnouncement, type Link, type SceneRow } from "workspace/workspaceModel";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ basename: o.title, path: `${o.title}.md` }),
		title: o.title,
		act: o.act ?? null,
		order: o.order ?? null,
		storyDay: o.storyDay ?? null,
		when: o.when ?? "",
		status: o.status ?? "",
		pov: o.pov ?? null,
		location: o.location ?? null,
		characters: o.characters ?? [],
		plotline: o.plotline ?? null,
		plotlines: o.plotlines ?? [],
		beat: o.beat ?? "",
		beatName: o.beatName ?? "",
		beatPath: o.beatPath ?? "",
		chapter: "",
		actText: "",
		wordcount: o.wordcount ?? null,
		subtitle: o.subtitle ?? "",
	};
}

function person(name: string, label?: string): Link {
	return label === undefined
		? { name, path: `Characters/${name}.md` }
		: { name, path: `Characters/${name}.md`, label };
}

function place(name: string, label?: string): Link {
	return label === undefined
		? { name, path: `Locations/${name}.md` }
		: { name, path: `Locations/${name}.md`, label };
}

const MARA = person("Mara Stoneway");
const JONAS = person("Jonas Kell");
const DOCKS = place("Moonharbor Docks");
const SUBTITLE = "Mara learns the ledger was altered before the fire.";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("cardAnnouncement", () => {
	it("full card equals the K8 string exactly", () => {
		const scene = row({
			title: "The Harbor Meeting",
			status: "draft",
			pov: MARA,
			characters: [MARA, JONAS],
			location: DOCKS,
			subtitle: SUBTITLE,
		});
		expect(cardAnnouncement(scene, "draft")).toBe(
			"The Harbor Meeting — draft. POV Mara Stoneway, with Jonas Kell. At Moonharbor Docks. " +
				"Mara learns the ledger was altered before the fire.",
		);
	});

	it('no POV gives "… — draft. With Jonas Kell. …" form', () => {
		const scene = row({
			title: "The Harbor Meeting",
			characters: [JONAS],
			location: DOCKS,
			subtitle: SUBTITLE,
		});
		expect(cardAnnouncement(scene, "draft")).toBe(
			"The Harbor Meeting — draft. With Jonas Kell. At Moonharbor Docks. " +
				"Mara learns the ledger was altered before the fire.",
		);
	});

	it("hidden people are included", () => {
		const scene = row({
			title: "Council",
			pov: MARA,
			characters: [JONAS, person("Elke Varn"), person("Tobin Rusk"), person("Ida Moor")],
		});
		expect(cardAnnouncement(scene, "draft")).toBe(
			"Council — draft. POV Mara Stoneway, with Jonas Kell, Elke Varn, Tobin Rusk, Ida Moor",
		);
	});

	it("labels are used", () => {
		const scene = row({
			title: "The Harbor Meeting",
			pov: person("Mara Stoneway", "Mara"),
			characters: [person("Jonas Kell", "Jonas")],
			location: place("Moonharbor Docks", "the docks"),
		});
		expect(cardAnnouncement(scene, "draft")).toBe(
			"The Harbor Meeting — draft. POV Mara, with Jonas. At the docks",
		);
	});

	it("each missing part (subtitle, location, people) is left out with no empty label or double separator", () => {
		const full = { title: "T", pov: MARA, characters: [JONAS], location: DOCKS, subtitle: SUBTITLE };
		const cases: Array<[Partial<SceneRow>, string]> = [
			[{ subtitle: "" }, "T — draft. POV Mara Stoneway, with Jonas Kell. At Moonharbor Docks"],
			[{ location: null }, `T — draft. POV Mara Stoneway, with Jonas Kell. ${SUBTITLE}`],
			[{ characters: [] }, `T — draft. POV Mara Stoneway. At Moonharbor Docks. ${SUBTITLE}`],
			[{ pov: null, characters: [] }, `T — draft. At Moonharbor Docks. ${SUBTITLE}`],
			[{ location: null, subtitle: "" }, "T — draft. POV Mara Stoneway, with Jonas Kell"],
		];
		for (const [override, expected] of cases) {
			const text = cardAnnouncement(row({ ...full, ...override }), "draft");
			expect(text).toBe(expected);
			expect(text).not.toMatch(/\.\s*\.|,\s*,|\. $|, $|With $|At $|POV $/);
		}
	});

	it('nothing set equals "Interlude — idea"', () => {
		expect(cardAnnouncement(row({ title: "Interlude" }), "idea")).toBe("Interlude — idea");
	});

	it('empty status gives "— no status"', () => {
		expect(cardAnnouncement(row({ title: "Interlude" }), "")).toBe("Interlude — no status");
		expect(cardAnnouncement(row({ title: "Interlude", characters: [JONAS] }), "")).toBe(
			"Interlude — no status. With Jonas Kell",
		);
	});
});

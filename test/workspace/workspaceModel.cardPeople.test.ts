/**
 * workspaceModel.cardPeople.test.ts — T1.2 (spec 018 Phase 1)
 *
 * Covers cardPeople (which people a kanban card shows) and linkText (label ?? name).
 * Pure model, no DOM.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — Implementation Examples (K4a trace)
 * @ref docs/XDD/specs/018-kanban-card-fields/requirements.md — F2 Rules 1-4, 6
 */

import { describe, it, expect } from "vitest";
import { createMockTFile } from "../__mocks__/obsidian";
import { cardPeople, linkText, type Link, type SceneRow } from "workspace/workspaceModel";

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
		subtitle: "",
	};
}

function person(name: string, label?: string): Link {
	return label === undefined
		? { name, path: `Characters/${name}.md` }
		: { name, path: `Characters/${name}.md`, label };
}

function unresolved(name: string): Link {
	return { name, path: "" };
}

function names(links: Link[]): string[] {
	return links.map((l) => l.name);
}

// ---------------------------------------------------------------------------
// cardPeople
// ---------------------------------------------------------------------------

describe("cardPeople", () => {
	it("POV is listed first; other characters follow in stored order", () => {
		const scene = row({
			title: "S",
			pov: person("Mara"),
			characters: [person("Jonas"), person("Elke")],
		});
		const people = cardPeople(scene);
		expect(people.pov?.name).toBe("Mara");
		expect(names(people.shown)).toEqual(["Jonas", "Elke"]);
		expect(people.hidden).toEqual([]);
	});

	it("POV present in characters (same path, different label) is not repeated", () => {
		const scene = row({
			title: "S",
			pov: person("Mara Stoneway"),
			characters: [person("Mara Stoneway", "Mara"), person("Jonas")],
		});
		const people = cardPeople(scene);
		expect(people.pov?.name).toBe("Mara Stoneway");
		expect(names(people.shown)).toEqual(["Jonas"]);
		expect(people.hidden).toEqual([]);
	});

	it("duplicate character is shown once", () => {
		const scene = row({
			title: "S",
			characters: [person("Jonas"), person("Jonas", "Jo"), person("Elke")],
		});
		const people = cardPeople(scene);
		expect(names(people.shown)).toEqual(["Jonas", "Elke"]);
		expect(people.hidden).toEqual([]);

		// Same basename, different notes: resolved links are compared by path, so both count.
		const twins = row({
			title: "T",
			characters: [
				{ name: "Jonas", path: "Characters/Jonas.md" },
				{ name: "Jonas", path: "Archive/Jonas.md" },
			],
		});
		expect(cardPeople(twins).shown.map((l) => l.path)).toEqual(["Characters/Jonas.md", "Archive/Jonas.md"]);
	});

	it("unresolved characters are compared by name", () => {
		const scene = row({
			title: "S",
			pov: unresolved("Captain Vell"),
			characters: [unresolved("Captain Vell"), unresolved("Bosun"), unresolved("Bosun"), unresolved("Cook")],
		});
		const people = cardPeople(scene);
		expect(people.pov?.name).toBe("Captain Vell");
		expect(names(people.shown)).toEqual(["Bosun", "Cook"]);
		expect(people.hidden).toEqual([]);
	});

	it("cap 3 with POV shows POV plus 2 others, rest hidden", () => {
		const scene = row({
			title: "S",
			pov: person("Mara"),
			characters: [person("A"), person("B"), person("C"), person("D")],
		});
		const people = cardPeople(scene, 3);
		expect(names(people.shown)).toEqual(["A", "B"]);
		expect(names(people.hidden)).toEqual(["C", "D"]);
	});

	it("cap 3 without POV shows 3 characters", () => {
		const scene = row({
			title: "S",
			characters: [person("A"), person("B"), person("C"), person("D")],
		});
		const people = cardPeople(scene);
		expect(people.pov).toBeNull();
		expect(names(people.shown)).toEqual(["A", "B", "C"]);
		expect(names(people.hidden)).toEqual(["D"]);
	});

	it("no POV and no characters yields empty list", () => {
		const people = cardPeople(row({ title: "S" }));
		expect(people).toEqual({ pov: null, shown: [], hidden: [] });
	});

	it("K4a trace: shown [Jonas, Elke], hidden [Tomas, Captain Vell]", () => {
		const scene = row({
			title: "The Gathering",
			pov: person("Mara Stoneway"),
			characters: [
				person("Jonas"),
				person("Mara Stoneway", "Mara"),
				person("Elke"),
				person("Tomas"),
				unresolved("Captain Vell"),
			],
		});
		const people = cardPeople(scene);
		expect(people.pov?.name).toBe("Mara Stoneway");
		expect(names(people.shown)).toEqual(["Jonas", "Elke"]);
		expect(names(people.hidden)).toEqual(["Tomas", "Captain Vell"]);
	});
});

// ---------------------------------------------------------------------------
// cardPeople — omitPov (spec 019 T1.4, mockup K7a / G6)
// ---------------------------------------------------------------------------

describe("cardPeople with omitPov", () => {
	it("leaves the POV out of the result", () => {
		const scene = row({ title: "S", pov: person("Mara"), characters: [person("Jonas")] });
		expect(cardPeople(scene, 3, { omitPov: true }).pov).toBeNull();
	});

	it("gives all three places to the other characters; +N counts the rest", () => {
		const scene = row({
			title: "S",
			pov: person("Mara"),
			characters: [person("A"), person("B"), person("C"), person("D"), person("E")],
		});
		const people = cardPeople(scene, 3, { omitPov: true });
		expect(names(people.shown)).toEqual(["A", "B", "C"]);
		expect(names(people.hidden)).toEqual(["D", "E"]);
	});

	it("a POV listed in characters is still not shown", () => {
		const scene = row({
			title: "S",
			pov: person("Mara Stoneway"),
			characters: [person("Jonas"), person("Mara Stoneway", "Mara"), person("Elke")],
		});
		const people = cardPeople(scene, 3, { omitPov: true });
		expect(people.pov).toBeNull();
		expect(names(people.shown)).toEqual(["Jonas", "Elke"]);
		expect(people.hidden).toEqual([]);
	});

	it("without the option the result is identical to today", () => {
		const scene = row({
			title: "The Gathering",
			pov: person("Mara Stoneway"),
			characters: [
				person("Jonas"),
				person("Mara Stoneway", "Mara"),
				person("Elke"),
				person("Tomas"),
				unresolved("Captain Vell"),
			],
		});
		const today = cardPeople(scene);
		expect(cardPeople(scene, 3, {})).toEqual(today);
		expect(cardPeople(scene, 3, { omitPov: false })).toEqual(today);
		expect(today.pov?.name).toBe("Mara Stoneway");
		expect(names(today.shown)).toEqual(["Jonas", "Elke"]);
	});
});

// ---------------------------------------------------------------------------
// linkText
// ---------------------------------------------------------------------------

describe("linkText", () => {
	it("linkText returns label ?? name", () => {
		expect(linkText(person("Mara Stoneway", "Mara"))).toBe("Mara");
		expect(linkText(person("Jonas"))).toBe("Jonas");
		expect(linkText(unresolved("Captain Vell"))).toBe("Captain Vell");
	});
});

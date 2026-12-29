/**
 * workspaceModel.characterLanes.test.ts — T2.1 (spec 021, Phase 2)
 *
 * The Character swimlane key (PRD F8): a scene sits once in the lane of each distinct
 * listed character (F8-2); no characters → "No characters", last; an unresolved link →
 * its own flagged lane (F8-3); the POV is never added (F8-4). `SwimlaneLane.count` is the
 * distinct-path count for every key, the plotline double push included (SDD Complex Logic).
 * `GroupKind` "character" reaches every consumer: the Timeline lane class mapping and the
 * Plotlines / Navigator dots.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Secondary flow: Timeline lanes by Character, Runtime View W7, Complex Logic, Implementation Gotchas
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-2.md §T2.1
 * @ref schema/scene.json — characters
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
	App,
	augmentEl,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import {
	laneKeysFor,
	swimlaneGrid,
	swimlaneModel,
	type Group,
	type Link,
	type LinkResolver,
	type SceneRow,
	type SwimlaneKey,
} from "workspace/workspaceModel";
import { mapSceneRow } from "workspace/sceneMapper";
import { renderTimeline } from "workspace/renderTimeline";
import { renderPlotlines } from "workspace/renderPlotlines";
import { renderNavigator } from "workspace/renderNavigator";
import { NEUTRAL_DOT_COLOR } from "workspace/renderShared";
import { FORGE_STAGES } from "workspace/sceneStages";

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
		beat: "",
		beatName: "",
		beatPath: "",
		chapter: "",
		actText: "",
		wordcount: null,
		subtitle: "",
	};
}

/** A resolved character link, optionally with its `[[Note|Label]]` display text. */
function who(name: string, label?: string): Link {
	return label ? { name, path: `Characters/${name}.md`, label } : { name, path: `Characters/${name}.md` };
}

function ghost(name: string): Link {
	return { name, path: "" };
}

/** The W7 Character fixture (SDD Runtime View W7). */
function w7(): SceneRow[] {
	return [
		row({ title: "C1", order: 10, characters: [who("Ada"), who("Bo"), who("Ada", "A")] }),
		row({ title: "C2", order: 20, characters: [] }),
		row({ title: "C3", order: 30, characters: [ghost("Ghost")] }),
		row({ title: "C4", order: 40, pov: who("Ada"), characters: [who("Bo")] }),
	];
}

function lane(groups: Group[], key: string): Group | undefined {
	return groups.find((g) => g.key === key);
}

function titles(g: Group | undefined): string[] {
	return (g?.scenes ?? []).map((s) => s.title);
}

// ---------------------------------------------------------------------------
// The Character branch of swimlaneModel and laneKeysFor (W7)
// ---------------------------------------------------------------------------

describe("swimlaneModel — character (W7)", () => {
	it("draws one lane per distinct character, an unresolved lane, and No characters last", () => {
		const groups = swimlaneModel(w7(), "character");
		expect(groups.map((g) => [g.key, g.label, g.kind])).toEqual([
			["character:Ada", "Ada", "character"],
			["character:Bo", "Bo", "character"],
			["unresolved:Ghost", "Ghost", "unresolved"],
			["neutral", "No characters", "unassigned"],
		]);
	});

	it("puts a scene listing [[Ada]] and [[Ada|A]] in the Ada lane once (F8-2)", () => {
		const groups = swimlaneModel(w7(), "character");
		expect(titles(lane(groups, "character:Ada"))).toEqual(["C1"]);
		expect(titles(lane(groups, "character:Bo"))).toEqual(["C1", "C4"]);
	});

	it("never adds the POV to the character lanes (F8-4)", () => {
		const groups = swimlaneModel([row({ title: "C4", pov: who("Ada"), characters: [who("Bo")] })], "character");
		expect(groups.map((g) => g.key)).toEqual(["character:Bo"]);
	});

	it("collects a scene without characters in No characters, and an unresolved one in its flagged lane (F8-3)", () => {
		const groups = swimlaneModel(w7(), "character");
		expect(titles(lane(groups, "neutral"))).toEqual(["C2"]);
		expect(titles(lane(groups, "unresolved:Ghost"))).toEqual(["C3"]);
	});

	it("keys a lane by the note's name, not the link's label", () => {
		const groups = swimlaneModel([row({ title: "S", characters: [who("Ada", "The Countess")] })], "character");
		expect(groups.map((g) => [g.key, g.label])).toEqual([["character:Ada", "Ada"]]);
	});

	it("orders lanes by name with unresolved ones among them, neutral last", () => {
		const rows = [
			row({ title: "S1", characters: [who("Zed"), ghost("Mallory"), who("Ann")] }),
			row({ title: "S2" }),
		];
		expect(swimlaneModel(rows, "character").map((g) => g.label)).toEqual(["Ann", "Mallory", "Zed", "No characters"]);
	});

	it("fans a scene with 12 characters into 12 lanes", () => {
		const cast = Array.from({ length: 12 }, (_, i) => who(`Person ${String(i + 1).padStart(2, "0")}`));
		const groups = swimlaneModel([row({ title: "Crowd", characters: cast })], "character");
		expect(groups).toHaveLength(12);
		for (const g of groups) expect(titles(g)).toEqual(["Crowd"]);
	});

	it("sorts scenes within a lane by coalesce(storyDay, order), then title", () => {
		const rows = [
			row({ title: "Late", order: 30, characters: [who("Ada")] }),
			row({ title: "Day 1", storyDay: 1, order: 99, characters: [who("Ada")] }),
			row({ title: "Early", order: 5, characters: [who("Ada")] }),
		];
		expect(titles(lane(swimlaneModel(rows, "character"), "character:Ada"))).toEqual(["Day 1", "Early", "Late"]);
	});
});

describe("laneKeysFor — character (W7)", () => {
	it("returns de-duplicated keys in listed order, the unresolved key, or neutral", () => {
		const [c1, c2, c3, c4] = w7();
		expect(laneKeysFor(c1!, "character")).toEqual(["character:Ada", "character:Bo"]);
		expect(laneKeysFor(c2!, "character")).toEqual(["neutral"]);
		expect(laneKeysFor(c3!, "character")).toEqual(["unresolved:Ghost"]);
		expect(laneKeysFor(c4!, "character")).toEqual(["character:Bo"]);
	});

	it("matches the lanes swimlaneModel draws, for every scene", () => {
		const rows = w7();
		const groups = swimlaneModel(rows, "character");
		for (const r of rows) {
			const drawn = groups.filter((g) => g.scenes.includes(r)).map((g) => g.key);
			expect(laneKeysFor(r, "character"), r.title).toEqual(drawn);
		}
	});
});

// ---------------------------------------------------------------------------
// Mapping: [[Ada#Intro]] reads Ada (scene.json characters)
// ---------------------------------------------------------------------------

describe("mapSceneRow — a character link with a heading", () => {
	let app: App;
	const scene = createMockTFile({ basename: "C5", path: "Scenes/C5.md" });
	const ada = createMockTFile({ basename: "Ada", path: "Characters/Ada.md" });

	beforeEach(() => {
		app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null =>
			f === scene
				? createMockCachedMetadata({
					frontmatter: { characters: ["[[Ada#Intro]]", "[[Nobody#Scene 2]]"] },
					frontmatterLinks: [createMockFrontmatterLink("characters.0", "Ada#Intro"), createMockFrontmatterLink("characters.1", "Nobody#Scene 2")],
				})
				: null,
		);
		// The real API takes a linkpath (no #subpath): only "Ada" resolves.
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => (link === "Ada" ? ada : null));
	});

	it("resolves [[Ada#Intro]] to Ada and lands it in the Ada lane", () => {
		const mapped = mapSceneRow(app, scene);
		expect(mapped.characters[0]).toMatchObject({ name: "Ada", path: "Characters/Ada.md" });
		expect(laneKeysFor(mapped, "character")).toEqual(["character:Ada", "unresolved:Nobody"]);
	});

	it("keeps an unresolved link's note name without the heading", () => {
		expect(mapSceneRow(app, scene).characters[1]).toMatchObject({ name: "Nobody", path: "" });
	});
});

// ---------------------------------------------------------------------------
// SwimlaneLane.count: distinct scenes, every key
// ---------------------------------------------------------------------------

describe("swimlaneGrid — SwimlaneLane.count is the distinct-path count", () => {
	const resolve: LinkResolver = (t) => (t === "Heist" ? { basename: "Heist" } : null);

	it("counts each lane's scenes for the character key", () => {
		const counts = swimlaneGrid(w7(), "character").lanes.map((l) => [l.key, l.count]);
		expect(counts).toEqual([["character:Ada", 1], ["character:Bo", 2], ["unresolved:Ghost", 1], ["neutral", 1]]);
	});

	it("counts [[Heist]] plus [[Heist|H]] once, while Group.scenes keeps the double push (parity)", () => {
		const rows = [row({ title: "P1", plotlines: ["[[Heist]]", "[[Heist|H]]"] }), row({ title: "P2", plotlines: ["[[Heist]]"] })];
		expect(titles(lane(swimlaneModel(rows, "plotline", resolve), "plotline:Heist"))).toEqual(["P1", "P1", "P2"]);
		expect(swimlaneGrid(rows, "plotline", resolve).lanes.map((l) => [l.key, l.count])).toEqual([["plotline:Heist", 2]]);
	});

	it.each<SwimlaneKey>(["pov", "location", "plotline", "character"])("counts every lane under %s, neutral included", (key) => {
		const rows = [
			row({ title: "A", pov: who("Ada"), location: who("Rome"), plotlines: ["[[Heist]]"], characters: [who("Ada")] }),
			row({ title: "B", pov: who("Ada"), location: who("Rome"), plotlines: ["[[Heist]]"], characters: [who("Ada")] }),
			row({ title: "C" }),
		];
		const lanes = swimlaneGrid(rows, key, resolve).lanes;
		expect(lanes.map((l) => l.count), key).toEqual([2, 1]);
		expect(lanes.at(-1)?.key).toBe("neutral");
	});
});

// ---------------------------------------------------------------------------
// GroupKind "character" consumers
// ---------------------------------------------------------------------------

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

describe("GroupKind character — consumers", () => {
	it("renderTimeline draws a character lane head as a named lane, not neutral or unresolved", () => {
		const el = host();
		const rows = w7().map((r) => ({ ...r, act: 1 }));
		renderTimeline(el, [], { isCollapsed: () => false }, "swimlane", { stages: FORGE_STAGES, swimlane: swimlaneGrid(rows, "character") });
		const heads = [...el.querySelectorAll(".sf-sw-lanehead")].map((h) => [h.textContent, h.className]);
		expect(heads).toEqual([
			["Ada", "sf-sw-lanehead"],
			["Bo", "sf-sw-lanehead"],
			["Ghost", "sf-sw-lanehead sf-sw-lanehead--unresolved"],
			["No characters", "sf-sw-lanehead sf-sw-lanehead--neutral"],
		]);
	});

	it("renderPlotlines gives a character group the neutral dot", () => {
		const el = host();
		renderPlotlines(el, [{ key: "character:Ada", label: "Ada", kind: "character", scenes: [row({ title: "S" })] }], { isCollapsed: () => false });
		const dot = el.querySelector(".sf-pl-dot") as HTMLElement;
		expect(dot.style.getPropertyValue("--sf-dot-color")).toBe(NEUTRAL_DOT_COLOR);
	});

	it("renderNavigator gives a character group's filter row the neutral dot", () => {
		const el = host();
		const scene = row({ title: "S", act: 1 });
		const data = { actGroups: [{ key: "act:1", label: "Act 1", kind: "act" as const, scenes: [scene] }], plotlineGroups: [{ key: "character:Ada", label: "Ada", kind: "character" as const, scenes: [row({ title: "S" })] }], tally: {}, written: new Set<string>(), stages: FORGE_STAGES };
		renderNavigator(el, data, { plotlineFilter: null }, { isCollapsed: () => false });
		const name = [...el.querySelectorAll(".sf-nav-pl-name")].find((n) => n.textContent === "Ada");
		const dot = name?.parentElement?.querySelector(".sf-nav-dot") as HTMLElement | null;
		expect(dot?.style.getPropertyValue("--sf-dot-color")).toBe(NEUTRAL_DOT_COLOR);
	});
});

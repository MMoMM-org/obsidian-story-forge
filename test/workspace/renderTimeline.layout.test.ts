/**
 * renderTimeline.layout.test.ts — the swimlane grid with a view layout (spec 021, T4.3).
 *
 * The caller passes the filtered grid from `laneLayout` (ADR-1) plus `TimelineLayoutDeps`
 * (plain data and callbacks). The renderer draws the shown lanes only, keeps every act and
 * scene row, draws the "only in a hidden lane" note above the lanes (P11, mockup T1a) and the
 * "No lanes shown." fallback when a stale layout hides every lane. Without a layout the
 * output is identical to today (CON-6).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Implementation Gotchas (Swimlane grid), Error Handling
 */

import { describe, it, expect, vi } from "vitest";
import { augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { swimlaneGrid, type Link, type SceneRow } from "workspace/workspaceModel";
import { renderTimeline, type TimelineLayoutDeps } from "workspace/renderTimeline";
import { laneLayout, type LaidLanes } from "workspace/layoutViews";
import { EMPTY_LAYOUT, type ViewLayout } from "workspace/viewLayout";
import { FORGE_STAGES } from "workspace/sceneStages";

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

const person = (name: string): Link => ({ name, path: `${name}.md` });

function row(title: string, act: number, order: number, characters: string[]): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `${title}.md` }),
		title,
		act,
		order,
		storyDay: null,
		when: "",
		status: "",
		pov: null,
		location: null,
		characters: characters.map(person),
		plotline: null,
		plotlines: [],
		beat: "",
		beatName: "",
		beatPath: "",
		chapter: "",
		actText: "",
		wordcount: null,
		subtitle: "",
	};
}

/** Eight character lanes (seven people + "No characters"); "Lonely" has only Jonas. */
function eightLaneRows(): SceneRow[] {
	return [
		row("Cliffs", 1, 10, ["Mara", "Tobias"]),
		row("Tower", 1, 20, ["Mara", "Tobias", "Ada"]),
		row("Lonely", 1, 30, ["Jonas"]),
		row("Gull", 2, 40, ["Mara", "Elke", "Bo", "Cy"]),
		row("Watch", 2, 50, []),
	];
}

const layout = (hidden: string[]): ViewLayout => ({ ...EMPTY_LAYOUT, hidden });

function laidLanes(rows: SceneRow[], hidden: string[]): LaidLanes {
	return laneLayout(swimlaneGrid(rows, "character"), "character", layout(hidden), "book:B");
}

function deps(laid: LaidLanes) {
	return { summary: laid.summary, openPanel: vi.fn<() => void>(), showAll: vi.fn<() => void>() } satisfies TimelineLayoutDeps;
}

const expanded = { isCollapsed: () => false };

function draw(el: HTMLElement, laid: LaidLanes, d?: TimelineLayoutDeps): void {
	renderTimeline(el, [], expanded, "swimlane", { stages: FORGE_STAGES, swimlane: laid.grid, ...(d ? { layout: d } : {}) });
}

const HIDE_FIVE = ["character:Jonas", "character:Ada", "character:Elke", "character:Bo", "character:Cy"];

const laneHeads = (el: HTMLElement): string[] =>
	[...el.querySelectorAll(".sf-sw-lanehead")].map((h) => h.textContent ?? "");

/** The mini-card titles drawn in the grid, in DOM order. */
const minis = (el: HTMLElement): string[] =>
	[...el.querySelectorAll(".sf-sw-mini-title")].map((t) => t.textContent ?? "");

describe("renderTimeline swimlane with a view layout", () => {
	it("draws three of eight lanes and sizes --sf-sw-cols from the shown lanes (F3-1)", () => {
		const laid = laidLanes(eightLaneRows(), HIDE_FIVE);
		expect(laid.laid.items).toHaveLength(8);
		const el = host();
		draw(el, laid, deps(laid));

		expect(laneHeads(el)).toEqual(["Mara", "Tobias", "No characters"]);
		const grid = el.querySelector(".sf-sw-grid") as HTMLElement;
		expect(grid.style.getPropertyValue("--sf-sw-cols")).toBe("80px repeat(3, minmax(180px, 1fr))");
		// One seq cell + three lane cells per scene.
		expect(grid.querySelectorAll(".sf-sw-cell")).toHaveLength(5 * 3);
	});

	it("draws a scene whose only lane is hidden in no lane, and keeps its row (F3-3)", () => {
		const laid = laidLanes(eightLaneRows(), HIDE_FIVE);
		const el = host();
		draw(el, laid, deps(laid));

		expect(minis(el)).not.toContain("Lonely");
		const seqs = [...el.querySelectorAll(".sf-sw-seqn")].map((s) => s.textContent);
		expect(seqs).toEqual(["1", "2", "3", "4", "5"]);
		expect([...el.querySelectorAll(".sf-sw-actrow")].map((a) => a.textContent)).toEqual(["Act 1", "Act 2"]);
		// A scene in a hidden and a shown lane is drawn once, in the shown lane only.
		expect(minis(el).filter((t) => t === "Tower")).toHaveLength(2);
	});

	it("draws the note above the lanes; its link opens the panel (F5-3, P11)", () => {
		const laid = laidLanes(eightLaneRows(), HIDE_FIVE);
		const d = deps(laid);
		const el = host();
		draw(el, laid, d);

		const note = el.querySelector(".sf-lp-note") as HTMLElement;
		expect(note.querySelector(".sf-lp-note-text")?.textContent).toBe("1 scene only in a hidden lane · ");
		const link = note.querySelector("button.sf-lp-note-action") as HTMLButtonElement;
		expect(link.textContent).toBe("Lanes…");
		expect(el.firstElementChild).toBe(note);
		expect(note.nextElementSibling?.classList.contains("sf-sw-grid")).toBe(true);

		link.click();
		expect(d.openPanel).toHaveBeenCalledTimes(1);
		expect(d.showAll).not.toHaveBeenCalled();
	});

	it("uses the plural note for several scenes shown nowhere", () => {
		const laid = laidLanes(eightLaneRows(), [...HIDE_FIVE, "neutral"]);
		const el = host();
		draw(el, laid, deps(laid));
		expect(el.querySelector(".sf-lp-note-text")?.textContent).toBe("2 scenes only in hidden lanes · ");
	});

	it("draws no note when hidden lanes leave every scene in a shown lane", () => {
		const laid = laidLanes(eightLaneRows(), ["character:Ada", "character:Bo"]);
		expect(laid.summary.hiddenCount).toBe(2);
		expect(laid.summary.hiddenScenes).toBe(0);
		const el = host();
		draw(el, laid, deps(laid));
		expect(el.querySelector(".sf-lp-note")).toBeNull();
	});

	it("draws 'No lanes shown.' with Show all when a stale layout hides every lane; rows stay", () => {
		const rows = eightLaneRows();
		const every = swimlaneGrid(rows, "character").lanes.map((l) => l.key);
		const laid = laidLanes(rows, every);
		expect(laid.summary.allHidden).toBe(true);
		const d = deps(laid);
		const el = host();
		draw(el, laid, d);

		expect(el.querySelector(".sf-emptyline")).toBeNull();
		const notes = el.querySelectorAll(".sf-lp-note");
		expect(notes).toHaveLength(1);
		const note = notes.item(0);
		expect(note.querySelector(".sf-lp-note-text")?.textContent).toBe("No lanes shown.");
		const action = note.querySelector("button.sf-lp-note-action") as HTMLButtonElement;
		expect(action.textContent).toBe("Show all");
		expect(el.firstElementChild).toBe(note);

		expect(el.querySelectorAll(".sf-sw-actrow")).toHaveLength(2);
		expect(el.querySelectorAll(".sf-sw-seq")).toHaveLength(5);
		expect(el.querySelectorAll(".sf-sw-lanehead")).toHaveLength(0);

		action.click();
		expect(d.showAll).toHaveBeenCalledTimes(1);
		expect(d.openPanel).not.toHaveBeenCalled();
	});

	it("keeps 'No scenes to place.' for a grid without scenes, even with a layout", () => {
		const laid = laidLanes([], []);
		const el = host();
		draw(el, laid, deps(laid));
		expect(el.querySelector(".sf-emptyline")?.textContent).toContain("No scenes to place.");
		expect(el.querySelector(".sf-lp-note")).toBeNull();
	});

	it("draws the same DOM for an unfiltered layout as without one (CON-6 parity)", () => {
		const rows = eightLaneRows();
		const plain = host();
		renderTimeline(plain, [], expanded, "swimlane", { stages: FORGE_STAGES, swimlane: swimlaneGrid(rows, "character") });
		const laid = laidLanes(rows, []);
		const withLayout = host();
		draw(withLayout, laid, deps(laid));
		expect(withLayout.innerHTML).toBe(plain.innerHTML);
	});

	it("leaves Rail mode unchanged when a layout is passed (T1b: lanes are a swimlane thing)", () => {
		const rows = eightLaneRows();
		const groups = [{ key: "act:1", label: "Act 1", kind: "act" as const, scenes: rows }];
		const plain = host();
		renderTimeline(plain, groups, expanded, "rail", { stages: FORGE_STAGES });
		const laid = laidLanes(rows, HIDE_FIVE);
		const withLayout = host();
		renderTimeline(withLayout, groups, expanded, "rail", { stages: FORGE_STAGES, swimlane: laid.grid, layout: deps(laid) });
		expect(withLayout.innerHTML).toBe(plain.innerHTML);
	});
});

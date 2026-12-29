/**
 * renderPlotgrid.layout.test.ts — spec 021 Phase 4, T4.4: the Plotgrid draws its laid-out columns.
 *
 * The renderer gets the filtered model (`plotgridLayout(...).model`, ADR-1): only the shown plotline
 * columns are drawn, every scene row stays (F3-4), a row whose plotlines are all hidden keeps empty
 * cells (F3-5), an unresolved column is drawn flagged while shown (F3-6). A stale layout that hides
 * every column draws "No plotline columns shown." with Show all, and the rows still (SDD Error
 * Handling). Without layout deps and with an unfiltered model the output is unchanged (CON-6). The
 * Plotgrid has no collapse (PRD Won't Have).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-4.md (T4.4)
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Error Handling, Building Block View (renderPlotgrid)
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — P1, P3a
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { renderPlotgrid, type PlotgridLayoutDeps } from "workspace/renderPlotgrid";
import { FORGE_STAGES } from "workspace/sceneStages";
import { plotgridLayout, type LaidPlotgrid } from "workspace/layoutViews";
import { EMPTY_LAYOUT, type ViewLayout } from "workspace/viewLayout";
import { plotgridModelFromScope, type Link, type LinkResolver, type PlotgridModel, type SceneRow } from "workspace/workspaceModel";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(title: string, plotlines: string[], status = "draft"): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `scenes/${title}.md` }),
		title, act: null, actText: "", chapter: "", order: null, storyDay: null, when: "", status,
		pov: null, location: null, characters: [], plotline: null, plotlines,
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

const link = (name: string): Link => ({ name, path: `20 Planning/${name}.md` });

const resolver = (known: string[]): LinkResolver => (text) => {
	const name = text.replace(/^\[\[|\]\]$/g, "").trim();
	return known.includes(name) ? { basename: name } : null;
};

const TWELVE = ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09", "P10", "P11", "P12"];

/** Twelve plotlines; S1 in P01+P05, S2 in P02, S3 in P12 only, S4 in none. */
function twelveModel(): PlotgridModel {
	const rows = [row("S1", ["[[P01]]", "[[P05]]"]), row("S2", ["[[P02]]"]), row("S3", ["[[P12]]"]), row("S4", [])];
	return plotgridModelFromScope(rows, TWELVE.map(link), resolver(TWELVE));
}

const hide = (...names: string[]): ViewLayout => ({ ...EMPTY_LAYOUT, hidden: names.map((n) => `plotline:${n}`) });

const deps = (laid: LaidPlotgrid, showAll = vi.fn()): PlotgridLayoutDeps => ({ summary: laid.summary, showAll });

const colNames = (host: HTMLElement): string[] =>
	Array.from(host.querySelectorAll("[data-sf-plotline-col]")).map((el) => el.getAttribute("data-sf-plotline-col") ?? "");

const rowTitles = (host: HTMLElement): string[] =>
	Array.from(host.querySelectorAll(".sf-pg-scene-title")).map((el) => el.textContent ?? "");

const cellsOf = (host: HTMLElement, scene: string): HTMLElement[] =>
	Array.from(host.querySelectorAll<HTMLElement>(`[role='cell'][data-sf-scene='scenes/${scene}.md']`));

describe("renderPlotgrid — layout (spec 021 T4.4)", () => {
	let host: HTMLElement;

	beforeEach(() => {
		host = augmentEl(document.createElement("div"));
		document.body.appendChild(host);
	});

	afterEach(() => {
		host.remove();
	});

	it("draws three of twelve columns, every scene row, and no cell of a hidden plotline (F3-4)", () => {
		const shown = ["P01", "P02", "P12"];
		const laid = plotgridLayout(twelveModel(), hide(...TWELVE.filter((n) => !shown.includes(n))), "book");

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		expect(colNames(host)).toEqual(shown);
		expect(rowTitles(host)).toEqual(["S1", "S2", "S3", "S4"]);
		const drawnPlotlines = new Set(
			Array.from(host.querySelectorAll("[role='cell']")).map((el) => el.getAttribute("data-sf-plotline")),
		);
		expect([...drawnPlotlines].sort()).toEqual(shown);
		expect(host.querySelectorAll("[role='cell']").length).toBe(4 * 3);
		expect(host.querySelector("[data-sf-plotline='P05']")).toBeNull();
	});

	it("keeps a row whose plotlines are all hidden, with empty cells (F3-5)", () => {
		// S1 sits in P01 and P05 only; both hidden.
		const laid = plotgridLayout(twelveModel(), hide("P01", "P05"), "book");

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		expect(rowTitles(host)).toContain("S1");
		const cells = cellsOf(host, "S1");
		expect(cells.length).toBe(10);
		expect(cells.every((c) => !c.classList.contains("sf-pg-cell--filled") && c.childElementCount === 0)).toBe(true);
	});

	it("draws a shown unresolved column flagged (F3-6)", () => {
		// "Salt Pact" is referenced by a scene but has no note: an unresolved column.
		const rows = [row("S1", ["[[Heist]]", "[[Salt Pact]]"])];
		const model = plotgridModelFromScope(rows, [link("Heist")], resolver(["Heist"]));
		const laid = plotgridLayout(model, EMPTY_LAYOUT, "book");

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		const head = host.querySelector<HTMLElement>("[data-sf-plotline-col='Salt Pact']");
		expect(head).not.toBeNull();
		expect(head?.classList.contains("sf-pg-col-head--unresolved")).toBe(true);
		expect(head?.getAttribute("title")).toBe("Salt Pact (unresolved)");
		expect(cellsOf(host, "S1").find((c) => c.dataset.sfPlotline === "Salt Pact")?.getAttribute("aria-disabled")).toBe("true");
	});

	it("hides an unresolved column by its unresolved: key", () => {
		const rows = [row("S1", ["[[Heist]]", "[[Salt Pact]]"])];
		const model = plotgridModelFromScope(rows, [link("Heist")], resolver(["Heist"]));
		const laid = plotgridLayout(model, { ...EMPTY_LAYOUT, hidden: ["unresolved:Salt Pact"] }, "book");

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		expect(colNames(host)).toEqual(["Heist"]);
	});

	describe("every column hidden by a stale layout", () => {
		function renderAllHidden(showAll = vi.fn()): void {
			const laid = plotgridLayout(twelveModel(), hide(...TWELVE), "book");
			expect(laid.summary.allHidden).toBe(true);
			renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid, showAll));
		}

		it("draws \"No plotline columns shown.\" with a Show all button before the table", () => {
			renderAllHidden();

			const note = host.querySelector(".sf-lp-note");
			expect(note?.querySelector(".sf-lp-note-text")?.textContent).toBe("No plotline columns shown.");
			const button = note?.querySelector("button");
			expect(button?.textContent).toBe("Show all");
			const table = host.querySelector(".sf-pg-table");
			expect(table).not.toBeNull();
			expect(note?.compareDocumentPosition(table!) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		});

		it("still draws every scene row, with no plotline columns", () => {
			renderAllHidden();

			expect(rowTitles(host)).toEqual(["S1", "S2", "S3", "S4"]);
			expect(colNames(host)).toEqual([]);
			expect(host.querySelectorAll("[role='cell']").length).toBe(0);
		});

		it("Show all calls showAll", () => {
			const showAll = vi.fn();
			renderAllHidden(showAll);

			host.querySelector<HTMLButtonElement>(".sf-lp-note button")?.click();

			expect(showAll).toHaveBeenCalledTimes(1);
		});
	});

	it("an empty scope with every column hidden draws only \"No scenes in scope.\", no note", () => {
		const model = plotgridModelFromScope([], TWELVE.map(link), resolver(TWELVE));
		const laid = plotgridLayout(model, hide(...TWELVE), "book");
		expect(laid.summary.allHidden).toBe(true);

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		expect(host.textContent).toBe("No scenes in scope.");
		expect(host.querySelector(".sf-lp-note")).toBeNull();
		expect(host.querySelector(".sf-pg-table")).toBeNull();
	});

	it("draws no note while a column is shown", () => {
		const laid = plotgridLayout(twelveModel(), hide(...TWELVE.slice(1)), "book");

		renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

		expect(host.querySelector(".sf-lp-note")).toBeNull();
	});

	describe("parity and no collapse", () => {
		it("an unfiltered model draws the same with and without layout deps (CON-6)", () => {
			const model = twelveModel();
			renderPlotgrid(host, model, FORGE_STAGES);
			const before = host.innerHTML;
			host.empty();

			const laid = plotgridLayout(model, EMPTY_LAYOUT, "book");
			renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

			expect(host.innerHTML).toBe(before);
		});

		it("draws no collapse affordance, with or without hidden columns (PRD Won't Have)", () => {
			const laid = plotgridLayout(twelveModel(), hide("P03"), "book");

			renderPlotgrid(host, laid.model, FORGE_STAGES, deps(laid));

			expect(host.querySelector("[aria-expanded]")).toBeNull();
			expect(host.querySelector("button")).toBeNull();
			expect(host.textContent).not.toMatch(/collapse|expand/i);
		});
	});
});

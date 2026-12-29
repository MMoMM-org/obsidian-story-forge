/**
 * renderPlotlines.layout.test.ts — spec 021 Phase 4, T4.5: Plotlines draws its laid-out groups.
 *
 * The renderer gets the filtered groups from `groupLayout` (ADR-1) and never reads settings: the
 * note, its "Groups…" link and the "No groups shown." fallback come from `PlotlinesDeps.layout`
 * (plain data and callbacks); collapse comes from `isCollapsed` (ADR-5, the source is wired in
 * T5.2). With `layout` absent, or an unfiltered layout, the output is identical to today (CON-6).
 * Groups come from the real `plotlineModel` + `groupLayout`.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-4.md (T4.5)
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Secondary flow: section collapse, Error Handling, ADR-1, ADR-5
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — P2
 */

import { describe, expect, it, vi } from "vitest";
import { augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { groupLayout, type LaidGroups } from "workspace/layoutViews";
import type { ViewLayout } from "workspace/viewLayout";
import { plotlineModel, type Group, type SceneRow } from "workspace/workspaceModel";
import { renderPlotlines, type PlotlinesDeps } from "workspace/renderPlotlines";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

function row(title: string, order: number, plotlines: string[] = []): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `scenes/${title}.md` }),
		title, act: null, actText: "", chapter: "", order, storyDay: null, when: "", status: "",
		pov: null, location: null, characters: [], plotline: null, plotlines,
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

const KNOWN = ["The Lantern Mystery", "Smugglers' Tide", "The Old Debt"];
const resolve = (t: string): { basename: string } | null => (KNOWN.includes(t) ? { basename: t } : null);

/**
 * Mockup P2: "The Old Debt" holds three scenes; one of them (The Long Watch) also sits under
 * The Lantern Mystery, so hiding The Old Debt leaves 2 scenes shown nowhere. Salt Pact is
 * unresolved; The Extinguished Fire is unassigned.
 */
function groups(): Group[] {
	return plotlineModel(
		[
			row("The Black Cliffs", 1, ["[[The Lantern Mystery]]"]),
			row("The Signal Tower", 2, ["[[The Lantern Mystery]]"]),
			row("The Long Watch", 3, ["[[The Lantern Mystery]]", "[[The Old Debt]]"]),
			row("Harbour Lights", 4, ["[[Smugglers' Tide]]"]),
			row("Low Water", 5, ["[[Smugglers' Tide]]"]),
			row("A Message in Salt", 6, ["[[Salt Pact]]"]),
			row("The Debt Comes Due", 7, ["[[The Old Debt]]"]),
			row("A Ledger Burned", 8, ["[[The Old Debt]]"]),
			row("The Extinguished Fire", 9),
		],
		resolve,
	);
}

function layout(parts: Partial<ViewLayout> = {}): ViewLayout {
	return { order: [], hidden: [], collapsed: [], ...parts };
}

interface Drawn {
	el: HTMLElement;
	laid: LaidGroups;
	openPanel: ReturnType<typeof vi.fn>;
	showAll: ReturnType<typeof vi.fn>;
}

/** Draws as the Anvil will (T5.2): filtered groups, collapse and summary from the same `laid`. */
function draw(parts: Partial<ViewLayout> = {}): Drawn {
	const el = host();
	const laid = groupLayout(groups(), layout(parts), "book:B");
	const collapsed = new Set(laid.laid.items.filter((i) => i.collapsed).map((i) => i.key));
	const openPanel = vi.fn();
	const showAll = vi.fn();
	const deps: PlotlinesDeps = {
		isCollapsed: (key) => collapsed.has(key),
		layout: { summary: laid.summary, openPanel, showAll },
	};
	renderPlotlines(el, laid.groups, deps);
	return { el, laid, openPanel, showAll };
}

const headKeys = (el: HTMLElement): (string | null)[] =>
	[...el.querySelectorAll(".sf-sec-head")].map((h) => h.getAttribute("data-sf-group-key"));

const sectionOf = (el: HTMLElement, key: string): HTMLElement => {
	const head = el.querySelector(`.sf-sec-head[data-sf-group-key="${key}"]`);
	const sec = head?.closest(".sf-section");
	if (!(sec instanceof HTMLElement)) throw new Error(`no section ${key}`);
	return sec;
};

const rowTitles = (sec: HTMLElement): (string | null)[] =>
	[...sec.querySelectorAll(".sf-pl-row [data-sf-link]")].map((a) => a.textContent);

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("renderPlotlines — layout (spec 021 T4.5)", () => {
	describe("parity (CON-6)", () => {
		it("an unfiltered layout draws exactly what a call without layout deps draws", () => {
			const plain = host();
			renderPlotlines(plain, groups(), { isCollapsed: () => false });
			const { el } = draw();
			expect(el.innerHTML).toBe(plain.innerHTML);
			expect(el.querySelector(".sf-lp-note")).toBeNull();
		});

		it("without layout deps, an empty list still reads \"No scenes to group.\"", () => {
			const el = host();
			renderPlotlines(el, [], { isCollapsed: () => false });
			expect(el.textContent).toBe("No scenes to group.");
		});
	});

	describe("hidden groups (F3-7)", () => {
		it("a hidden group is not drawn; its scenes stay under their other groups", () => {
			const { el } = draw({ hidden: ["plotline:The Old Debt"] });
			expect(headKeys(el)).not.toContain("plotline:The Old Debt");
			expect(el.textContent).not.toContain("The Debt Comes Due");
			expect(rowTitles(sectionOf(el, "plotline:The Lantern Mystery"))).toContain("The Long Watch");
		});

		it("draws \"Unassigned\" last, after a reordered list (P2)", () => {
			const { el } = draw({
				order: ["unassigned", "plotline:Smugglers' Tide"],
				hidden: ["plotline:The Old Debt"],
			});
			const keys = headKeys(el);
			expect(keys[0]).toBe("plotline:Smugglers' Tide");
			expect(keys[keys.length - 1]).toBe("unassigned");
		});
	});

	describe("the note (F5-3)", () => {
		it("reads \"2 scenes only in hidden groups · Groups…\" above the groups", () => {
			const { el } = draw({ hidden: ["plotline:The Old Debt"] });
			const note = el.querySelector(".sf-lp-note");
			expect(note?.textContent).toBe("2 scenes only in hidden groups · Groups…");
			expect(el.firstElementChild).toBe(note);
			expect(el.querySelectorAll(".sf-section").length).toBe(4);
		});

		it("its \"Groups…\" link is a native button that opens the panel", () => {
			const { el, openPanel, showAll } = draw({ hidden: ["plotline:The Old Debt"] });
			const link = el.querySelector(".sf-lp-note-action");
			expect(link?.tagName).toBe("BUTTON");
			expect(link?.textContent).toBe("Groups…");
			(link as HTMLElement).click();
			expect(openPanel).toHaveBeenCalledTimes(1);
			expect(showAll).not.toHaveBeenCalled();
		});

		it("counts the distinct scenes whose groups are all hidden", () => {
			const { el, laid } = draw({ hidden: ["plotline:Smugglers' Tide", "plotline:The Lantern Mystery"] });
			expect(laid.summary.hiddenCount).toBe(2);
			// The Long Watch stays under The Old Debt; the four other scenes are shown nowhere.
			expect(el.querySelector(".sf-lp-note")?.textContent).toBe("4 scenes only in hidden groups · Groups…");
		});

		it("is absent when every scene of the hidden group sits under a shown group", () => {
			const shared = groupLayout(
				plotlineModel([row("Both", 1, ["[[The Old Debt]]", "[[Smugglers' Tide]]"])], resolve),
				layout({ hidden: ["plotline:The Old Debt"] }),
				"book:B",
			);
			const el = host();
			renderPlotlines(el, shared.groups, {
				isCollapsed: () => false,
				layout: { summary: shared.summary, openPanel: vi.fn(), showAll: vi.fn() },
			});
			expect(el.querySelector(".sf-lp-note")).toBeNull();
			expect(rowTitles(sectionOf(el, "plotline:Smugglers' Tide"))).toEqual(["Both"]);
		});

		it("is absent when the hidden key is stale and matches no group (ADR-4)", () => {
			// Salt Pact is unresolved: its key is "unresolved:Salt Pact", so this key hides nothing.
			const { el, laid } = draw({ hidden: ["plotline:Salt Pact"] });
			expect(laid.summary.hiddenCount).toBe(0);
			expect(el.querySelector(".sf-lp-note")).toBeNull();
		});
	});

	describe("collapse from the layout (F4-11, ADR-5)", () => {
		it("draws a group collapsed from isCollapsed; the header keeps its toggle markers", () => {
			const { el } = draw({ collapsed: ["plotline:Smugglers' Tide"] });
			const sec = sectionOf(el, "plotline:Smugglers' Tide");
			const head = sec.querySelector(".sf-sec-head");
			expect(head?.hasAttribute("data-sf-section-toggle")).toBe(true);
			expect(head?.getAttribute("data-sf-group-key")).toBe("plotline:Smugglers' Tide");
			expect(head?.getAttribute("aria-expanded")).toBe("false");
			expect(sec.querySelector(".sf-sec-body")?.classList.contains("sf-sec-body--collapsed")).toBe(true);
			const open = sectionOf(el, "plotline:The Lantern Mystery").querySelector(".sf-sec-head");
			expect(open?.getAttribute("aria-expanded")).toBe("true");
		});

		it("a collapsed group is neither hidden nor counted by the note", () => {
			const { el } = draw({ collapsed: ["plotline:The Old Debt"] });
			expect(headKeys(el)).toContain("plotline:The Old Debt");
			expect(el.querySelector(".sf-lp-note")).toBeNull();
		});
	});

	describe("all groups hidden (Error Handling, C11)", () => {
		const ALL = [
			"plotline:The Lantern Mystery", "plotline:Smugglers' Tide", "plotline:The Old Debt",
			"unresolved:Salt Pact", "unassigned",
		];

		it("draws \"No groups shown.\" with Show all in place of the list", () => {
			const { el, laid } = draw({ hidden: ALL });
			expect(laid.summary.allHidden).toBe(true);
			expect(el.querySelectorAll(".sf-section").length).toBe(0);
			expect(el.querySelectorAll(".sf-lp-note").length).toBe(1);
			expect(el.textContent).toBe("No groups shown.Show all");
			expect(el.textContent).not.toContain("No scenes to group.");
			expect(el.textContent).not.toContain("only in hidden");
		});

		it("Show all runs showAll, not the panel", () => {
			const { el, openPanel, showAll } = draw({ hidden: ALL });
			const action = el.querySelector(".sf-lp-note-action");
			expect(action?.tagName).toBe("BUTTON");
			(action as HTMLElement).click();
			expect(showAll).toHaveBeenCalledTimes(1);
			expect(openPanel).not.toHaveBeenCalled();
		});
	});
});

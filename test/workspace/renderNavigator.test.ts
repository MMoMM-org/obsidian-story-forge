/**
 * renderNavigator.test.ts — M5 Phase 3 (RED). Sidebar Navigator (mockup S59).
 *
 * @ref docs/XDD/specs/006-declarative-views/plan/phase-3.md (T3.3)
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi } from "vitest";
import { augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { timelineModel, plotlineModel, statusTally, type SceneRow } from "workspace/workspaceModel";
import { orderedTally, renderNavigator, type NavigatorData } from "workspace/renderNavigator";
import { FORGE_STAGES, writtenStages } from "workspace/sceneStages";

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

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

const resolverFor = (known: string[]) => (t: string) => (known.includes(t) ? { basename: t } : null);
const expanded = { isCollapsed: () => false };

function dataFrom(
	rows: SceneRow[],
	known: string[],
	stages: readonly string[] = FORGE_STAGES,
	writtenFrom: string | null = null,
): NavigatorData {
	return {
		actGroups: timelineModel(rows),
		plotlineGroups: plotlineModel(rows, resolverFor(known)),
		tally: statusTally(rows),
		written: writtenStages(stages, writtenFrom).written,
		stages,
	};
}

const progress = (el: HTMLElement): string =>
	(el.querySelector(".sf-nav-prog-bar i") as HTMLElement).style.getPropertyValue("--sf-nav-progress");
const progressLabel = (el: HTMLElement): string | null | undefined => el.querySelector(".sf-nav-prog-label")?.textContent;

describe("renderNavigator", () => {
	const rows = [
		row({ title: "The Extinguished Fire", act: 1, order: 1, when: "Night 1", status: "draft", plotlines: ["[[The Dying Light]]"] }),
		row({ title: "The Salty Gull", act: 1, order: 2, when: "Night 1", status: "draft", plotlines: ["[[The Dying Light]]"] }),
		row({ title: "The Signal Tower", act: 2, order: 4, when: "Night 3", status: "outline", plotlines: ["[[The Warden's Oath]]"] }),
	];

	it("renders a filter box and a plotline filter list with an All row + counts + data-sf-plotline", () => {
		const el = host();
		renderNavigator(el, dataFrom(rows, ["The Dying Light", "The Warden's Oath"]), { plotlineFilter: null }, expanded);

		expect(el.querySelector(".sf-nav-filter")).not.toBeNull();
		const plRows = [...el.querySelectorAll(".sf-nav-pl-row")];
		const labels = plRows.map((r) => r.getAttribute("data-sf-plotline"));
		expect(labels).toContain(""); // All
		expect(labels).toContain("The Dying Light");
		expect(labels).toContain("The Warden's Oath");
		// All row selected when no filter
		const all = plRows.find((r) => r.getAttribute("data-sf-plotline") === "");
		expect(all!.classList.contains("sf-nav-pl-row--sel")).toBe(true);
	});

	it("marks the active plotline filter as selected", () => {
		const el = host();
		renderNavigator(el, dataFrom(rows, ["The Dying Light", "The Warden's Oath"]), { plotlineFilter: "The Warden's Oath" }, expanded);
		const sel = el.querySelector(".sf-nav-pl-row--sel");
		expect(sel?.getAttribute("data-sf-plotline")).toBe("The Warden's Oath");
	});

	it("renders act-grouped scene rows (dot + order + clickable title + when)", () => {
		const el = host();
		renderNavigator(el, dataFrom(rows, ["The Dying Light", "The Warden's Oath"]), { plotlineFilter: null }, expanded);
		const scRow = el.querySelector(".sf-nav-sc-row") as HTMLElement;
		expect(scRow.querySelector(".sf-nav-dot")).not.toBeNull();
		expect(scRow.querySelector(".sf-nav-idx")?.textContent).toBe("1");
		expect(scRow.querySelector(".sf-lrow-lnk")?.getAttribute("data-sf-link")).toBe("The Extinguished Fire.md");
		expect(scRow.querySelector(".sf-nav-when")?.textContent).toBe("Night 1");
	});

	it("renders a progress indicator derived from the status tally", () => {
		const el = host();
		renderNavigator(el, dataFrom(rows, ["The Dying Light", "The Warden's Oath"]), { plotlineFilter: null }, expanded);
		const prog = el.querySelector(".sf-nav-prog");
		expect(prog).not.toBeNull();
		expect(prog?.textContent).toContain("draft 2");
	});

	it("drives the progress fill through a CSS custom property (#49)", () => {
		const el = host();
		// One of four scenes revised (written under the default forge rule) → 25%.
		const data = { ...dataFrom(rows, ["The Dying Light"]), tally: { revised: 1, draft: 3 } };
		renderNavigator(el, data, { plotlineFilter: null }, expanded);
		const fill = el.querySelector(".sf-nav-prog-bar i") as HTMLElement;
		expect(fill.style.getPropertyValue("--sf-nav-progress")).toBe("25%");
		expect(fill.style.width).toBe("");
	});

	it("renders an empty-state when there are no scenes", () => {
		const el = host();
		renderNavigator(
			el,
			{ actGroups: [], plotlineGroups: [], tally: {}, written: new Set(), stages: FORGE_STAGES },
			{ plotlineFilter: null },
			expanded,
		);
		expect(el.querySelector(".sf-emptyline")).not.toBeNull();
		expect(el.querySelector(".sf-nav-sc-row")).toBeNull();
	});
});

// Spec 020 M6: the tally label order (ADR-5, Internal API Changes).
describe("orderedTally (spec 020 M6)", () => {
	it("lists stages in list order, then values not in the list in code-unit order, without \"\"", () => {
		const tally = { plan: 1, final: 1, "": 1, draft: 2, revised: 1 };
		expect(orderedTally(tally, FORGE_STAGES)).toEqual([
			["draft", 2], ["revised", 1], ["final", 1], ["plan", 1],
		]);
	});

	it("lists only the stages that have scenes", () => {
		expect(orderedTally({ done: 1 }, ["todo", "writing", "done"])).toEqual([["done", 1]]);
	});

	it("orders the values not in the list by code unit, not by locale or by first appearance", () => {
		// Code-unit order puts "Zeta" (Z = 0x5A) before "alpha" and "Émile" (É = 0xC9) last;
		// localeCompare would give alpha, Émile, Zeta. Insertion order is the reverse of the answer.
		const tally = { "Émile": 1, alpha: 1, Zeta: 1 };
		expect(orderedTally(tally, ["todo"]).map(([k]) => k)).toEqual(["Zeta", "alpha", "Émile"]);
	});

	it("is empty for an empty tally or one holding only \"\"", () => {
		expect(orderedTally({}, FORGE_STAGES)).toEqual([]);
		expect(orderedTally({ "": 3 }, FORGE_STAGES)).toEqual([]);
	});
});

// Spec 020 M6a/M6b: progress counts data.written only; the label follows orderedTally.
describe("renderNavigator — progress follows the stage list (spec 020 M6)", () => {
	// The test vault's six scenes (M6a): three outline, three draft.
	const vault = [
		row({ title: "The Extinguished Fire", act: 1, order: 1, status: "outline" }),
		row({ title: "The Salty Gull", act: 1, order: 2, status: "draft" }),
		row({ title: "The Black Cliffs", act: 1, order: 3, status: "outline" }),
		row({ title: "The Signal Tower", act: 2, order: 4, status: "draft" }),
		row({ title: "A Message in Salt", act: 2, order: 5, status: "outline" }),
		row({ title: "The Last Watch", act: 2, order: 6, status: "draft" }),
	];

	it("M6a: the default list with nothing chosen shows 0 % and \"outline 3 · draft 3\"", () => {
		const el = host();
		renderNavigator(el, dataFrom(vault, []), { plotlineFilter: null }, expanded);
		expect(progress(el)).toBe("0%");
		expect(progressLabel(el)).toBe("outline 3 · draft 3");
	});

	it("M6b: three stages, written from done → 17 %; values not in the list listed after, not counted", () => {
		// After the M2 moves: one todo, one writing, The Signal Tower done; draft 2 and outline 1 stay.
		const m6b = [
			row({ title: "The Extinguished Fire", act: 1, order: 1, status: "todo" }),
			row({ title: "The Salty Gull", act: 1, order: 2, status: "draft" }),
			row({ title: "The Black Cliffs", act: 1, order: 3, status: "outline" }),
			row({ title: "The Signal Tower", act: 2, order: 4, status: "done" }),
			row({ title: "A Message in Salt", act: 2, order: 5, status: "writing" }),
			row({ title: "The Last Watch", act: 2, order: 6, status: "draft" }),
		];
		const el = host();
		renderNavigator(el, dataFrom(m6b, [], ["todo", "writing", "done"], "done"), { plotlineFilter: null }, expanded);
		expect(progress(el)).toBe("17%");
		expect(progressLabel(el)).toBe("todo 1 · writing 1 · done 1 · draft 2 · outline 1");
	});

	it("counts only data.written: the old \"written\" status no longer counts", () => {
		const el = host();
		const data = { ...dataFrom(vault, []), tally: { written: 1, draft: 3 } };
		renderNavigator(el, data, { plotlineFilter: null }, expanded);
		expect(progress(el)).toBe("0%");
	});

	it("counts what data.written holds, even a stage the old constant did not know", () => {
		const el = host();
		const data = { ...dataFrom(vault, []), tally: { polished: 1, draft: 1 }, written: new Set(["polished"]) };
		renderNavigator(el, data, { plotlineFilter: null }, expanded);
		expect(progress(el)).toBe("50%");
	});

	it("SDD trace: forge list, tally with plan and \"\" → 33 % and the ordered label", () => {
		const el = host();
		const data = {
			...dataFrom(vault, []),
			tally: { plan: 1, final: 1, "": 1, draft: 2, revised: 1 },
		};
		renderNavigator(el, data, { plotlineFilter: null }, expanded);
		expect(progress(el)).toBe("33%");
		expect(progressLabel(el)).toBe("draft 2 · revised 1 · final 1 · plan 1");
	});
});

// #42, spec 012 mockups N1–N4: the "Filter scenes…" box filters the scene rows.
describe("renderNavigator — the scene filter (#42, spec 012)", () => {
	const rows = [
		row({ title: "The Extinguished Fire", act: 1, order: 1, when: "Night 1", status: "draft" }),
		row({ title: "The Salty Gull", act: 1, order: 2, when: "Night 1", status: "draft" }),
		row({ title: "The Black Cliffs", act: 1, order: 3, when: "Night 2", status: "outline" }),
		row({ title: "The Signal Tower", act: 2, order: 4, when: "Night 3", status: "outline" }),
		row({ title: "A Message in Salt", act: 2, order: 5, when: "", status: "outline" }),
	];
	const data = (): NavigatorData => dataFrom(rows, []);

	function draw(text = "", onText = (_t: string): void => undefined): HTMLElement {
		const el = host();
		document.body.appendChild(el);
		renderNavigator(el, data(), { plotlineFilter: null, text }, { ...expanded, onText });
		return el;
	}
	const field = (el: HTMLElement): HTMLInputElement => el.querySelector<HTMLInputElement>(".sf-nav-filter input")!;
	const type = (el: HTMLElement, value: string): void => {
		field(el).value = value;
		field(el).dispatchEvent(new Event("input", { bubbles: true }));
	};
	const shown = (el: HTMLElement): string[] =>
		[...el.querySelectorAll<HTMLElement>(".sf-nav-sc-row")].filter((r) => !r.hidden).map((r) => r.querySelector("[data-sf-link]")?.textContent ?? "");
	const actCounts = (el: HTMLElement): string[] =>
		[...el.querySelectorAll<HTMLElement>(".sf-section")].filter((s) => s.querySelector("[data-sf-group-key^='act']") && !s.hidden)
			.map((s) => s.querySelector(".sf-count")?.textContent ?? "");

	it("N1: a real text field with the placeholder, no clear button while empty", () => {
		const el = draw();
		expect(field(el).placeholder).toBe("Filter scenes…");
		expect(field(el).getAttribute("aria-label")).toBe("Filter scenes");
		expect(el.querySelector<HTMLElement>(".sf-nav-filter-clear")?.hidden ?? true).toBe(true);
		expect(shown(el)).toHaveLength(5);
	});

	it("N2: typing keeps only matching titles, case-insensitive, highlights the match and counts n of m", () => {
		const onText = vi.fn();
		const el = draw("", onText);
		type(el, "salt");
		expect(shown(el)).toEqual(["The Salty Gull", "A Message in Salt"]);
		expect(actCounts(el)).toEqual(["1 of 3", "1 of 2"]);
		expect([...el.querySelectorAll(".sf-nav-sc-row:not([hidden]) mark")].map((m) => m.textContent)).toEqual(["Salt", "Salt"]);
		expect(onText).toHaveBeenLastCalledWith("salt");
		expect(el.querySelector<HTMLElement>(".sf-nav-filter-clear")?.hidden).toBe(false);
	});

	it("N3: no match says so; the plotline list and progress stay", () => {
		const el = draw();
		type(el, "lighthouse");
		expect(shown(el)).toEqual([]);
		expect(el.querySelector(".sf-nav-nomatch")?.textContent).toBe("No scene matches “lighthouse”.");
		expect(el.querySelector(".sf-nav-prog")).not.toBeNull();
		expect(el.querySelectorAll(".sf-nav-pl-row").length).toBeGreaterThan(0);
	});

	it("N4: matches the when text and hides an act without a match", () => {
		const el = draw();
		type(el, "night 3");
		expect(shown(el)).toEqual(["The Signal Tower"]);
		expect(actCounts(el)).toEqual(["1 of 2"]);
		expect(el.querySelector(".sf-nav-sc-row:not([hidden]) .sf-nav-when mark")?.textContent).toBe("Night 3");
	});

	it("draws with the text it is given (kept across a re-render)", () => {
		const el = draw("gull");
		expect(field(el).value).toBe("gull");
		expect(shown(el)).toEqual(["The Salty Gull"]);
	});

	it("✕ and Escape clear the filter and show every scene again", () => {
		const onText = vi.fn();
		const el = draw("", onText);
		type(el, "salt");
		el.querySelector<HTMLElement>(".sf-nav-filter-clear")!.click();
		expect(field(el).value).toBe("");
		expect(shown(el)).toHaveLength(5);
		expect(onText).toHaveBeenLastCalledWith("");
		expect(el.querySelector<HTMLElement>(".sf-nav-nomatch")?.hidden ?? true).toBe(true);

		type(el, "tower");
		field(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(field(el).value).toBe("");
		expect(shown(el)).toHaveLength(5);
		expect(actCounts(el)).toEqual(["3", "2"]);
		expect(el.querySelectorAll(".sf-nav-sc-row mark")).toHaveLength(0);
	});
});

// Live check of PR #73: jsdom applies no CSS, and `.sf-nav-sc-row` / `.sf-section` set `display:
// flex`, which beats the UA's `[hidden] { display: none }`. Every hidden element must have a rule.
describe("styles.css hides what the scene filter hides (#42)", () => {
	const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	it.each([".sf-nav-sc-row", ".sf-section", ".sf-nav-nomatch", ".sf-nav-filter-clear"])("%s[hidden] is display: none", (cls) => {
		const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) =>
			(m[1] ?? "").split(",").map((sel) => sel.trim()).includes(`${cls}[hidden]`));
		expect(rule?.[2]).toMatch(/display:\s*none/);
	});
});

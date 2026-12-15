/**
 * drawViewSection.test.ts — drawing a Dataview section result in the Codex tab (spec 016 T3.4).
 *
 * A view section looks like a native section (header, count, rows that drill like native
 * rows) plus a small "view" label whose `title` names the view note (P1). TABLE results become
 * `table.sf-vtable`, LIST results become link rows; empty results follow the view's `empty`
 * rule; a broken query shows Dataview's error inside that section only (C5b).
 *
 * @ref spec 016 SDD/Implementation Examples — Drawing a TABLE result
 * @ref spec 016 mockups.html C1, C3, C4, C5
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { augmentEl, createMockDataArray, createMockDataviewApi } from "../__mocks__/obsidian";
import { drawLoadingSection, drawViewSection } from "sections/drawViewSection";
import type { PlannedSection } from "sections/sectionPlan";
import type { SectionResult } from "sections/SectionQuery";

const dv = createMockDataviewApi();
const VIEW_PATH = "00 Meta/Sections/scenes-here.md";

function container(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

function planned(over: Partial<PlannedSection> = {}): PlannedSection {
	return {
		id: "location.scenes-here",
		label: "Scenes here",
		source: { type: "view", path: VIEW_PATH },
		empty: "native",
		nativeEmpty: "No scenes here yet.",
		...over,
	};
}

const TABLE: SectionResult = {
	ok: true,
	type: "table",
	headers: ["Scene", "Day", "Status"],
	rows: [
		[dv.link("Scenes/The Salty Gull.md"), 1, "draft"],
		[dv.link("Scenes/Night Watch.md", "Watch at night"), 2, "draft"],
		[dv.link("Scenes/The Extinguished Fire.md"), 5, null],
	],
};

function draw(result: SectionResult, s: PlannedSection = planned()): HTMLElement {
	const el = container();
	drawViewSection(el, s, result, dv.value);
	return el;
}

describe("drawViewSection — header (C1, P1)", () => {
	it("draws the section label and a count equal to the number of rows", () => {
		const el = draw(TABLE);
		expect(el.querySelector(".sf-sec-label")?.textContent).toBe("Scenes here");
		// 3 rows, 3 headers: a 4-row table tells the two apart below.
		expect(el.querySelector(".sf-count")?.textContent).toBe("3");
	});

	it("counts rows, not columns", () => {
		const el = draw({ ok: true, type: "table", headers: ["Scene", "Day"], rows: [[1, 2], [3, 4], [5, 6], [7, 8]] });
		expect(el.querySelector(".sf-count")?.textContent).toBe("4");
	});

	it("adds a 'view' label and names the view note in the header title", () => {
		const el = draw(TABLE);
		const head = el.querySelector(".sf-sec-head");
		expect(head?.querySelector(".sf-sec-view")?.textContent).toBe("View");
		expect(head?.getAttribute("title")).toBe(VIEW_PATH);
	});
});

describe("drawViewSection — TABLE (C1, P2)", () => {
	it("draws table.sf-vtable with a column header per Dataview header", () => {
		const el = draw(TABLE);
		const table = el.querySelector(".sf-sec-body table.sf-vtable");
		expect(table).not.toBeNull();
		const ths = [...table!.querySelectorAll("th")];
		expect(ths.map((th) => th.textContent)).toEqual(["Scene", "Day", "Status"]);
		expect(ths.every((th) => th.getAttribute("scope") === "col")).toBe(true);
		expect(table!.querySelectorAll("tbody tr")).toHaveLength(3);
	});

	it("keeps a blank header (the pov marker column) as a th scope=col", () => {
		const el = draw({ ok: true, type: "table", headers: ["Scene", " "], rows: [[dv.link("A.md"), "pov"]] });
		const ths = [...el.querySelectorAll("table.sf-vtable th")];
		expect(ths).toHaveLength(2);
		expect(ths[1]!.getAttribute("scope")).toBe("col");
	});

	it("draws a Link cell as a native link carrying data-sf-link = Link.path", () => {
		const el = draw(TABLE);
		const cells = [...el.querySelectorAll("tbody tr:first-child td")];
		const lnk = cells[0]!.querySelector(".sf-lrow-lnk");
		expect(lnk?.getAttribute("data-sf-link")).toBe("Scenes/The Salty Gull.md");
		expect(lnk?.getAttribute("role")).toBe("link");
		expect(lnk?.getAttribute("tabindex")).toBe("0");
		// The file's basename, as native rows name links — never Dataview's [[path|display]].
		expect(cells[0]!.textContent).toBe("The Salty Gull");
	});

	it("uses the link's display when Dataview gives one", () => {
		const el = draw(TABLE);
		const lnk = el.querySelector("tbody tr:nth-child(2) td .sf-lrow-lnk");
		expect(lnk?.textContent).toBe("Watch at night");
		expect(lnk?.getAttribute("data-sf-link")).toBe("Scenes/Night Watch.md");
	});

	it("draws every other value through value.toString", () => {
		const el = draw(TABLE);
		const rows = [...el.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
		expect(rows[0]!.slice(1)).toEqual(["1", "draft"]);
	});

	it("draws an empty value as Dataview shows it: renderNullAs with its markdown escape read", () => {
		// renderNullAs is markdown ("\-" by default); Dataview's own tables show "-", never the backslash.
		expect(dv.value.toString(null)).toBe("\\-");
		const el = draw(TABLE);
		const cell = el.querySelectorAll("tbody tr")[2]!.querySelectorAll("td")[2]!;
		expect(cell.textContent).toBe("-");
	});

	it("joins array cells with ', ' and keeps the links inside them links", () => {
		const el = draw({
			ok: true,
			type: "table",
			headers: ["Scene", "Characters"],
			rows: [[dv.link("A.md"), [dv.link("People/Mara Stoneway.md"), "a stranger", dv.link("People/Tobias Ferro.md")]]],
		});
		const cell = el.querySelectorAll("tbody td")[1]!;
		expect(cell.textContent).toBe("Mara Stoneway, a stranger, Tobias Ferro");
		expect([...cell.querySelectorAll("[data-sf-link]")].map((a) => a.getAttribute("data-sf-link"))).toEqual([
			"People/Mara Stoneway.md",
			"People/Tobias Ferro.md",
		]);
	});
});

describe("drawViewSection — Dataview DataArray cells", () => {
	it("joins a DataArray cell like an array and keeps the links inside it links", () => {
		const cellValue = createMockDataArray([dv.link("People/Mara Stoneway.md"), "a stranger", dv.link("People/Tobias Ferro.md")]);
		const el = draw({ ok: true, type: "table", headers: ["Scene", "Characters"], rows: [[dv.link("A.md"), cellValue]] });
		const cell = el.querySelectorAll("tbody td")[1]!;
		expect(cell.textContent).toBe("Mara Stoneway, a stranger, Tobias Ferro");
		expect([...cell.querySelectorAll("[data-sf-link]")].map((a) => a.getAttribute("data-sf-link"))).toEqual([
			"People/Mara Stoneway.md",
			"People/Tobias Ferro.md",
		]);
	});
});

describe("drawViewSection — LIST (C1 user section, C3)", () => {
	it("draws each Link as a native link row", () => {
		const el = draw({ ok: true, type: "list", rows: [dv.link("Plot/The Warden's Oath.md"), dv.link("Plot/Fire in the Harbour.md")] });
		expect(el.querySelector(".sf-count")?.textContent).toBe("2");
		const rows = [...el.querySelectorAll(".sf-sec-body .sf-lrow")];
		expect(rows).toHaveLength(2);
		expect(rows.map((r) => r.querySelector(".sf-lrow-lnk")?.getAttribute("data-sf-link"))).toEqual([
			"Plot/The Warden's Oath.md",
			"Plot/Fire in the Harbour.md",
		]);
		expect(rows[0]!.textContent).toBe("The Warden's Oath");
		expect(el.querySelector("table")).toBeNull();
	});

	it("draws a non-link list value as text through value.toString", () => {
		const el = draw({ ok: true, type: "list", rows: ["a loose note", 7] });
		const rows = [...el.querySelectorAll(".sf-sec-body .sf-lrow")];
		expect(rows.map((r) => r.textContent)).toEqual(["a loose note", "7"]);
		expect(el.querySelector("[data-sf-link]")).toBeNull();
	});
});

describe("drawViewSection — empty (C4)", () => {
	const EMPTY_TABLE: SectionResult = { ok: true, type: "table", headers: ["Scene", "Day"], rows: [] };
	const EMPTY_LIST: SectionResult = { ok: true, type: "list", rows: [] };

	it("hide → draws nothing at all, not even a header", () => {
		const el = draw(EMPTY_TABLE, planned({ empty: "hide" }));
		expect(el.childElementCount).toBe(0);
	});

	it("{text} → that text under a header with count 0", () => {
		const el = draw(EMPTY_LIST, planned({ empty: { text: "Not woven in yet." } }));
		expect(el.querySelector(".sf-count")?.textContent).toBe("0");
		expect(el.querySelector(".sf-sec-body .sf-emptyline")?.textContent).toBe("Not woven in yet.");
		expect(el.querySelector("table")).toBeNull();
	});

	it("native → the built-in's native empty text, never Dataview's", () => {
		const el = draw(EMPTY_TABLE, planned({ empty: "native" }));
		expect(el.querySelector(".sf-emptyline")?.textContent).toBe("No scenes here yet.");
		expect(el.querySelector("table")).toBeNull();
	});

	it("native without a nativeEmpty (a user section) → 'Nothing yet.'", () => {
		const el = draw(EMPTY_LIST, planned({ id: "v-events", label: "Events here", empty: "native", nativeEmpty: undefined }));
		expect(el.querySelector(".sf-emptyline")?.textContent).toBe("Nothing yet.");
	});
});

describe("drawViewSection — error (C5b)", () => {
	it("shows Dataview's error inside the section, prefixed 'Dataview: '", () => {
		const el = draw({ ok: false, error: 'Error parsing query: unexpected "SORTT" at line 4' });
		expect(el.querySelector(".sf-sec-label")?.textContent).toBe("Scenes here");
		expect(el.querySelector(".sf-sec-head")?.getAttribute("title")).toBe(VIEW_PATH);
		expect(el.querySelector(".sf-sec-body .sf-sec-err")?.textContent).toBe('Dataview: Error parsing query: unexpected "SORTT" at line 4');
		expect(el.querySelector(".sf-count")).toBeNull();
	});
});

describe("drawLoadingSection (C5a, P3)", () => {
	it("draws the header with the view label and a busy skeleton body, and returns the section", () => {
		const el = container();
		const sectionEl = drawLoadingSection(el, planned({ label: "Appears in" }));
		expect(sectionEl.parentElement).toBe(el);
		expect(sectionEl.classList.contains("sf-section")).toBe(true);
		expect(el.querySelector(".sf-sec-label")?.textContent).toBe("Appears in");
		expect(el.querySelector(".sf-sec-head .sf-sec-view")?.textContent).toBe("View");
		expect(el.querySelector(".sf-count")).toBeNull();
		const body = el.querySelector(".sf-sec-body");
		expect(body?.getAttribute("aria-busy")).toBe("true");
		expect(body?.querySelectorAll(":scope > .sf-skel").length).toBe(2);
	});
});

// The shared `.sf-skel` shimmer also draws the sidebar's resolving/loading skeletons (S5, S13):
// the section skeleton (C5a) may only add widths and sizing under its busy body, never restyle it.
describe("styles.css — the section skeleton is scoped (C5a)", () => {
	const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
		selectors: (m[1] ?? "").split(",").map((sel) => sel.trim()),
		body: m[2] ?? "",
	}));
	const SCOPE = '.sf-sec-body[aria-busy="true"] > .sf-skel';

	it("declares the bare .sf-skel only as the shared shimmer and its reduced-motion override", () => {
		const bare = rules.filter((r) => r.selectors.includes(".sf-skel"));
		expect(bare).toHaveLength(2);
		expect(bare[0]?.body).toMatch(/animation:\s*sf-shimmer/);
		expect(bare[1]?.body).toMatch(/animation:\s*none/);
	});

	it("scopes every other .sf-skel rule to the sidebar's nth-of-type widths or the busy section body", () => {
		const other = rules
			.flatMap((r) => r.selectors)
			.filter((sel) => sel.includes(".sf-skel") && sel !== ".sf-skel" && !/^\.sf-skel:nth-of-type\(\d\)$/.test(sel));
		expect(other.length).toBeGreaterThan(0);
		for (const sel of other) expect(sel.startsWith(SCOPE)).toBe(true);
	});

	it("draws the section lines at 70% and 45% (C5a)", () => {
		const width = (sel: string) => rules.find((r) => r.selectors.includes(sel))?.body.match(/width:\s*([^;]+);/)?.[1];
		expect(width(SCOPE)).toBe("70%");
		expect(width(`${SCOPE} + .sf-skel`)).toBe("45%");
	});
});

describe("drawViewSection — no inline styles", () => {
	it("sets no style attribute on any drawn element", () => {
		const el = container();
		drawViewSection(el, planned(), TABLE, dv.value);
		drawViewSection(el, planned(), { ok: false, error: "x" }, dv.value);
		drawLoadingSection(el, planned());
		expect(el.querySelectorAll("[style]")).toHaveLength(0);
	});
});

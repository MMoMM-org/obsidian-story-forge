/**
 * The spec 016 live helpers: the Workbench Codex probe runs in jsdom here exactly as it runs in
 * Obsidian over CDP (as one expression string), against the DOM drawViewSection and SectionSlots
 * draw; the pure checks are tested on their own.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
	ascendingColumn, breakSort, codexProbe, labels, listCellsSection, markdownCells, redrawVerdict, sectionNamed, settled,
	type CodexProbe, type ProbedCell,
} from "../live/sections";

async function run<T>(expr: string): Promise<T> {
	return (await new Function(`return ${expr};`)()) as T;
}

afterEach(() => {
	document.body.innerHTML = "";
});

const WORKBENCH = `<div class="workspace-leaf-content" data-type="story-forge-panel">
	<div class="sf-chead"><span class="sf-back" style="display: none;">‹ Back</span><span class="sf-title">The Salty Gull</span></div>
	<div class="sf-tabs"><div class="sf-tab" data-view-id="__context__" aria-selected="true">Codex</div></div>
	<div class="sf-body">
		<div class="sf-section"><div class="sf-sec-head"><span class="sf-sec-label">Facts</span></div><div class="sf-sec-body"></div></div>
		<div class="sf-section"><div class="sf-sec-head" title="00 Meta/Sections/scenes-here.md"><span class="sf-sec-label">Scenes here</span><span class="sf-count">2</span><span class="sf-sec-view">View</span></div>
			<div class="sf-sec-body"><table class="sf-vtable"><thead><tr><th>Scene</th><th>Day</th><th>Status</th></tr></thead><tbody>
				<tr><td><span class="sf-lrow-lnk" data-sf-link="10 M/Scene 2.md">Scene 2</span></td><td>1</td><td>draft</td></tr>
				<tr><td><span class="sf-lrow-lnk" data-sf-link="10 M/Scene 5.md">Scene 5</span></td><td>3</td><td>idea</td></tr>
			</tbody></table></div></div>
		<div class="sf-section"><div class="sf-sec-head" title="sf-views/timeline-here.md"><span class="sf-sec-label">Timeline here</span><span class="sf-sec-view">View</span></div>
			<div class="sf-sec-body" aria-busy="true"><div class="sf-skel"></div></div></div>
		<div class="sf-section"><div class="sf-sec-head"><span class="sf-sec-label">Broken</span><span class="sf-sec-view">View</span></div>
			<div class="sf-sec-body"><div class="sf-sec-err">Dataview: Error parsing</div></div></div>
		<div class="sf-section"><div class="sf-sec-head"><span class="sf-sec-label">Characters</span><span class="sf-count">1</span></div>
			<div class="sf-sec-body"><div class="sf-lrow"><span class="sf-lrow-lnk" data-sf-link="30/Mara.md">Mara</span><span class="sf-trail">pov</span></div></div></div>
		<div class="sf-dv-hint" role="status">1 section needs Dataview. <button class="sf-dv-hint-link">Sections in the Library…</button></div>
	</div>
</div>`;

describe("codexProbe", () => {
	it("reads the title, the tab, each section's header, rows, items and error, and the hint", async () => {
		document.body.innerHTML = WORKBENCH;
		const p = await run<CodexProbe>(codexProbe());
		expect(p).toMatchObject({ open: true, title: "The Salty Gull", back: false, tab: "Codex" });
		expect(labels(p)).toEqual(["Facts", "Scenes here", "Timeline here", "Broken", "Characters"]);
		expect(sectionNamed(p, "Scenes here")).toMatchObject({
			count: 2, view: true, viewTitle: "00 Meta/Sections/scenes-here.md", busy: false, headers: ["Scene", "Day", "Status"], error: null,
		});
		expect(sectionNamed(p, "Scenes here")?.rows?.[1]).toEqual([
			{ text: "Scene 5", links: ["10 M/Scene 5.md"] }, { text: "3", links: [] }, { text: "idea", links: [] },
		]);
		expect(sectionNamed(p, "Timeline here")).toMatchObject({ busy: true, count: null, rows: null });
		expect(sectionNamed(p, "Broken")?.error).toBe("Dataview: Error parsing");
		expect(sectionNamed(p, "Characters")).toMatchObject({ view: false, viewTitle: null, headers: null, items: [{ text: "Marapov", links: ["30/Mara.md"] }] });
		expect(p.hint).toEqual({ text: "1 section needs Dataview.", link: "Sections in the Library…" });
		expect(settled(p)).toBe(false);
	});

	it("reports a shown Back and no hint", async () => {
		document.body.innerHTML = WORKBENCH.replace(' style="display: none;"', "").replace(/<div class="sf-dv-hint"[\s\S]*?<\/div>/, "");
		const p = await run<CodexProbe>(codexProbe());
		expect(p.back).toBe(true);
		expect(p.hint).toBeNull();
	});

	it("reports a closed Workbench", async () => {
		const p = await run<CodexProbe>(codexProbe());
		expect(p).toEqual({ open: false, title: "", back: false, tab: "", sections: [], hint: null });
		expect(settled(p)).toBe(false);
	});
});

const cell = (text: string, links: string[] = []): ProbedCell => ({ text, links });

describe("ascendingColumn", () => {
	it("accepts ascending numbers and skips blanks", () => {
		expect(ascendingColumn([[cell("a"), cell("1")], [cell("b"), cell("")], [cell("c"), cell("1")], [cell("d"), cell("4")]], 1)).toBe(true);
	});

	it("refuses a descending pair and a non-number", () => {
		expect(ascendingColumn([[cell("a"), cell("3")], [cell("b"), cell("2")]], 1)).toBe(false);
		expect(ascendingColumn([[cell("a"), cell("Night 1")]], 1)).toBe(false);
	});
});

describe("markdownCells", () => {
	it("names cells that show wikilink text and passes links", () => {
		expect(markdownCells([[cell("Scene 2, Scene 5", ["a", "b"]), cell("[[Mara Stoneway]], [[Jonas Kell]]")]])).toEqual(["[[Mara Stoneway]], [[Jonas Kell]]"]);
		expect(markdownCells([[cell("Mara Stoneway", ["m"])]])).toEqual([]);
	});
});

describe("breakSort", () => {
	it("breaks the SORT line only", () => {
		const text = "---\nsf-name: Scenes here\n---\n\n```dataview\nTABLE x\nSORT storyDay ASC\n```\n";
		expect(breakSort(text)).toBe(text.replace("SORT storyDay", "SORTT storyDay"));
	});

	it("throws when there is no SORT line", () => {
		expect(() => breakSort("```dataview\nLIST\n```\n")).toThrow("no SORT line");
	});
});

describe("redrawVerdict", () => {
	const edits = [1000, 1060, 1120, 1180];

	it("accepts one redraw after the debounce following the last edit", () => {
		expect(redrawVerdict(edits, [500, 1420], 200)).toEqual({ during: [], early: [], count: 1 });
	});

	it("flags a redraw while typing and one sooner than the debounce", () => {
		expect(redrawVerdict(edits, [1100, 1420], 200)).toEqual({ during: [1100], early: [1100], count: 2 });
	});
});

describe("listCellsSection", () => {
	it("is a scene section with one GROUP BY dataview block", () => {
		const t = listCellsSection();
		expect(t).toMatch(/^sf-placement: section$/m);
		expect(t).toMatch(/^sf-kinds: \[scene\]$/m);
		expect(t.match(/^```dataview$/gm)).toHaveLength(1);
		expect(t).toMatch(/^GROUP BY location$/m);
	});
});

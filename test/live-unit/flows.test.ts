/**
 * The spec 017 live helpers in flows.ts: the chip-row probe runs in jsdom against the DOM the real
 * `renderChipEditor` draws (as it runs in Obsidian over CDP, as one expression string); the
 * suggestion probe against Obsidian's popover markup; the key events and the tap-target check are
 * pure.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderChipEditor } from "editor/chipEditor";
import {
	chipRowProbe, keyEvents, suggestionsProbe, tapTargetProblems,
	type ChipRowView, type SuggestionsView, type TapTarget,
} from "../live/flows";

type G = typeof globalThis & { __laidOut?: (el: Element) => boolean };

async function run<T>(expr: string): Promise<T> {
	return (await new Function(`return ${expr};`)()) as T;
}

beforeEach(() => {
	(globalThis as G).__laidOut = (el) => el.closest("[hidden]") === null;
});
afterEach(() => {
	document.body.innerHTML = "";
	delete (globalThis as G).__laidOut;
});

const ROW = '.workspace-leaf-content[data-type="story-forge-panel"] .sf-ed-chips[aria-label="characters"]';

function mountRow(values: readonly string[], opts: { resolves?: (raw: string) => boolean; pending?: (raw: string) => boolean } = {}): HTMLElement {
	const leaf = document.createElement("div");
	leaf.className = "workspace-leaf-content";
	leaf.setAttribute("data-type", "story-forge-panel");
	const host = document.createElement("div");
	host.tabIndex = -1;
	leaf.appendChild(host);
	document.body.appendChild(leaf);
	renderChipEditor(host, values, {
		label: "characters",
		link: true,
		onChange: () => undefined,
		...(opts.resolves ? { resolves: opts.resolves } : {}),
		...(opts.pending ? { pending: (raw: string) => opts.pending?.(raw) ?? false } : {}),
	});
	return host;
}

describe("chipRowProbe", () => {
	it("reads each chip's label, link, unresolved and pending state, and the add affordance", async () => {
		mountRow(["[[Mara Stoneway]]", "[[Captain Vell]]", "[[Tobias Ferro]]"], {
			resolves: (raw) => raw !== "[[Captain Vell]]",
			pending: (raw) => raw === "[[Tobias Ferro]]",
		});
		const v = await run<ChipRowView>(chipRowProbe(ROW));
		expect(v.chips).toEqual([
			{ label: "Mara Stoneway", link: "Mara Stoneway", unresolved: false, pending: false, title: null },
			{ label: "Captain Vell", link: null, unresolved: true, pending: false, title: "No note with this name yet" },
			{ label: "Tobias Ferro", link: "Tobias Ferro", unresolved: false, pending: true, title: null },
		]);
		expect(v).toMatchObject({ add: true, input: false, focus: null });
	});

	it("reports the open entry box holding focus, then the add affordance once the box is dropped", async () => {
		const host = mountRow(["[[Mara Stoneway]]"]);
		host.querySelector<HTMLElement>(".sf-ed-chip-add")?.click();
		expect(await run<ChipRowView>(chipRowProbe(ROW))).toMatchObject({ input: true, focus: "input" });
		const box = host.querySelector<HTMLInputElement>(".sf-ed-chip-input");
		box?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(await run<ChipRowView>(chipRowProbe(ROW))).toMatchObject({ input: false, add: true, focus: "add" });
	});

	it("returns null when the row is not shown", async () => {
		mountRow(["[[Mara Stoneway]]"]).closest(".workspace-leaf-content")?.setAttribute("hidden", "");
		expect(await run<ChipRowView | null>(chipRowProbe(ROW))).toBeNull();
	});
});

describe("suggestionsProbe", () => {
	it("reads names, kind labels and the highlighted row", async () => {
		document.body.innerHTML = `<div class="suggestion-container"><div class="suggestion">
			<div class="suggestion-item"><span>Mara Stoneway</span><span class="sf-link-suggest-kind">character</span></div>
			<div class="suggestion-item is-selected"><span>Moonharbor</span><span class="sf-link-suggest-kind">location</span></div>
		</div></div>`;
		expect(await run<SuggestionsView>(suggestionsProbe())).toEqual({
			open: true,
			items: [{ name: "Mara Stoneway", kind: "character", hint: null }, { name: "Moonharbor", kind: "location", hint: null }],
			selected: 1,
		});
	});

	it("reads the no-match hint row, and a closed popover", async () => {
		document.body.innerHTML = `<div class="suggestion-container"><div class="suggestion">
			<div class="suggestion-item is-selected"><span class="sf-link-suggest-hint">No matching characters — Enter adds “Captain Vell” as a new link</span></div>
		</div></div>`;
		expect((await run<SuggestionsView>(suggestionsProbe())).items).toEqual([
			{ name: "", kind: null, hint: "No matching characters — Enter adds “Captain Vell” as a new link" },
		]);
		document.body.innerHTML = "";
		expect(await run<SuggestionsView>(suggestionsProbe())).toEqual({ open: false, items: [], selected: -1 });
	});
});

describe("keyEvents", () => {
	it("sends Enter as a keyDown carrying its text, then keyUp", () => {
		expect(keyEvents("Enter")).toEqual([
			{ type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" },
			{ type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 },
		]);
	});

	it("sends the arrows and Escape as rawKeyDown without text", () => {
		expect(keyEvents("ArrowDown")[0]).toEqual({ type: "rawKeyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
		expect(keyEvents("Escape").map((e) => e["windowsVirtualKeyCode"])).toEqual([27, 27]);
	});

	it("sends ← and → (a Board card's key move) with their key codes", () => {
		expect(keyEvents("ArrowRight")).toEqual([
			{ type: "rawKeyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 },
			{ type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 },
		]);
		expect(keyEvents("ArrowLeft").map((e) => e["windowsVirtualKeyCode"])).toEqual([37, 37]);
	});
});

describe("tapTargetProblems", () => {
	const t = (what: string, left: number, top: number, width = 32, height = 32): TapTarget => ({ what, left, top, width, height });

	it("accepts targets of at least 32 px that only touch", () => {
		expect(tapTargetProblems([t("Remove Mara", 0, 0), t("Remove Jonas", 32, 0), t("+ link", 64, 0, 60)])).toEqual([]);
	});

	it("names a target under 32 px either way", () => {
		expect(tapTargetProblems([t("Remove Mara", 0, 0, 31.9, 40), t("+ link", 100, 0, 60, 24)])).toEqual([
			"Remove Mara is 31.9x40 px, under 32",
			"+ link is 60x24 px, under 32",
		]);
	});

	it("names a pair whose boxes overlap", () => {
		expect(tapTargetProblems([t("Remove Tobias", 0, 0), t("+ link", 20, 10, 60)])).toEqual(["Remove Tobias overlaps + link"]);
	});
});

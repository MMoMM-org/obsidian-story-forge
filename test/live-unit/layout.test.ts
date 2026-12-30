/**
 * The spec 021 live helpers (test/live/layout.ts): the layout probes run in jsdom against the DOM the
 * real `openLayoutPanel` and `renderKanban` draw (as they run in Obsidian over CDP, as one expression
 * string); the placement, touch-size, layout-only and data.json checks and the key events are pure.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { boardModel } from "workspace/boardGrouping";
import { InteractionHandler } from "workspace/interactionHandler";
import { labelLayoutButton, openLayoutPanel, type LayoutPanelHandle, type PanelActions } from "workspace/layoutPanel";
import { boardLayout, type PanelItem, type PanelModel } from "workspace/layoutViews";
import { renderKanban } from "workspace/renderKanban";
import type { SceneRow } from "workspace/workspaceModel";
import { diffSnapshots } from "../live/disk";
import {
	chipProbe, focusProbe, SETTINGS_ROW, settingsRowFocusProbe, settingsRowProbe, settingsRowStampProbe, settledStamp, layoutButtonProbe, layoutKeyEvents, layoutNotesProbe, layoutOnlyProblems, LP, panelPlacementProblems,
	panelProbe, sheetPlacementProblems, snapshotPluginDir, storedLayout, stripProbe, tapPointProbe, touchSizeProblems,
	type ChipView, type FocusView, type SettingsRowView, type LayoutButtonView, type PanelView, type StampReading, type StripView, type TapPoint,
} from "../live/layout";

type G = typeof globalThis & { __laidOut?: (el: Element) => boolean };

async function run<T>(expr: string): Promise<T> {
	return (await new Function(`return ${expr};`)()) as T;
}

const STATUSES = ["idea", "outline", "draft", "revised", "done", "final"];

/** The Anvil leaf as Obsidian draws it: `.workspace-leaf-content[data-type=…]` around the view. */
function anvilLeaf(): HTMLElement {
	const leaf = document.createElement("div");
	leaf.className = "workspace-leaf-content";
	leaf.setAttribute("data-type", "story-forge-workspace");
	const host = augmentEl(document.createElement("div"));
	leaf.appendChild(host);
	document.body.appendChild(leaf);
	return host;
}

const stage = (key: string, count: number, over: Partial<PanelItem> = {}): PanelItem => ({
	key: `status:${key}`, label: key, count, kind: "movable", shown: true, canToggle: true, canUp: false, canDown: false, ...over,
});

/** C2a in this vault: outline hidden, No status fixed. */
function statusModel(): PanelModel {
	return {
		id: "board|book:B.md|status",
		title: "Board columns",
		noun: { one: "column", many: "columns" },
		items: [
			stage("idea", 0), stage("outline", 3, { shown: false }), stage("draft", 3),
			{ key: "none", label: "No status", count: 0, kind: "fixed", shown: true, canToggle: false, whyNot: "Keeps clearing a field by drag", canUp: false, canDown: false },
		],
		orderNote: "The order follows the scene FileClass.",
		isDefault: false,
		summary: { hiddenCount: 1, hiddenScenes: 3, allHidden: false },
	};
}

const actions = (): PanelActions => ({ toggle: vi.fn(), move: vi.fn(), showAll: vi.fn(), reset: vi.fn() });

describe("the layout panel probes against openLayoutPanel", () => {
	let host: HTMLElement;
	let button: HTMLElement;
	let panel: LayoutPanelHandle | null;

	beforeEach(() => {
		(globalThis as G).__laidOut = () => true;
		host = anvilLeaf();
		const bar = host.createDiv({ cls: "sf-ws-kbbar" });
		button = bar.createEl("button", { cls: "sf-ws-layout-btn", attr: { type: "button" } });
		labelLayoutButton(button, "board", 1, false);
		panel = null;
	});

	afterEach(() => {
		panel?.close(false);
		document.body.innerHTML = "";
		document.body.className = "";
		delete (globalThis as G).__laidOut;
	});

	it("reads the bar button: text, accessible name, aria-expanded", async () => {
		expect(await run<LayoutButtonView | null>(layoutButtonProbe("board"))).toEqual({ text: "Columns · 1 hidden", label: "Columns, 1 hidden", expanded: false, visible: true });
		expect(await run<LayoutButtonView | null>(layoutButtonProbe("timeline"))).toBeNull();
	});

	it("reads no panel when none is open", async () => {
		expect(await run<PanelView | null>(panelProbe())).toBeNull();
	});

	it("reads the popover: title, order note, rows with their state and names, the focused control", async () => {
		panel = openLayoutPanel(host, button, statusModel(), actions(), () => undefined);
		const view = await run<PanelView | null>(panelProbe());
		expect(view).toEqual({
			title: "Board columns",
			orderNote: "The order follows the scene FileClass.",
			sheet: false,
			scrim: false,
			rows: [
				{ key: "status:idea", label: "idea", flag: null, count: "0", checked: true, disabled: false, hidden: false, name: "idea, 0 scenes, shown", moves: false },
				{ key: "status:outline", label: "outline", flag: null, count: "3", checked: false, disabled: false, hidden: true, name: "outline, 3 scenes, hidden", moves: false },
				{ key: "status:draft", label: "draft", flag: null, count: "3", checked: true, disabled: false, hidden: false, name: "draft, 3 scenes, shown", moves: false },
				{ key: "none", label: "No status", flag: null, count: "0", checked: true, disabled: true, hidden: false, name: "No status, 0 scenes, shown", moves: false },
			],
			footer: "Display only. Your notes are not changed.",
			focus: { key: "status:idea", control: "check" },
		});
	});

	it("reads the sheet and the scrim under body.is-mobile", async () => {
		document.body.classList.add("is-mobile");
		panel = openLayoutPanel(host, button, statusModel(), actions(), () => undefined);
		expect(await run<PanelView | null>(panelProbe())).toMatchObject({ sheet: true, scrim: true });
	});

	it("reads where focus is, and whether it is on a given element", async () => {
		panel = openLayoutPanel(host, button, statusModel(), actions(), () => undefined);
		expect(await run<FocusView | null>(focusProbe(LP.check("status:idea")))).toMatchObject({ tag: "input", key: "status:idea", inPanel: true, matches: true });
		panel.close(true);
		panel = null;
		expect(await run<FocusView | null>(focusProbe(LP.button("board")))).toMatchObject({ tag: "button", text: "Columns · 1 hidden", inPanel: false, matches: true });
	});

	it("selects a row's checkbox by its key, quotes included", () => {
		panel = openLayoutPanel(host, button, statusModel(), actions(), () => undefined);
		expect(document.querySelector(LP.check("status:draft"))?.getAttribute("aria-label")).toBe("draft, 3 scenes, shown");
		expect(LP.check(`plotline:The "Warden's" Oath`)).toContain(`data-key="plotline:The \\"Warden's\\" Oath"`);
	});
});

describe("the Board layout probes against renderKanban", () => {
	let host: HTMLElement;
	let handler: InteractionHandler;
	const app = new App();
	const row = (name: string, status: string): SceneRow => ({
		file: createMockTFile({ path: `s/${name}.md`, basename: name }), title: name, act: null, order: 1, storyDay: null, when: "",
		status, pov: null, location: null, characters: [], plotline: null, plotlines: [], beat: "", beatName: "", beatPath: "",
		chapter: "", actText: "", wordcount: null, subtitle: "",
	});

	beforeEach(() => {
		(globalThis as G).__laidOut = () => true;
		host = anvilLeaf();
		handler = new InteractionHandler(app, host, { onWrite: vi.fn(), onAfter: vi.fn(), debounceMs: 0, dragThreshold: 5 });
		const rows = [row("A", "outline"), row("B", "outline"), row("C", "outline"), row("D", "draft"), row("E", "done")];
		const columns = boardModel(rows, "status", { statuses: STATUSES, characters: [], locations: [] });
		const board = boardLayout(columns, "status", { order: [], hidden: ["status:outline"], collapsed: ["status:done"] }, "book:B.md");
		const layout = { toggleCollapsed: vi.fn(), hide: vi.fn(), move: vi.fn(), openPanel: vi.fn(), showAll: vi.fn(), caps: vi.fn(), summary: board.summary };
		renderKanban(host, board.columns, "status", { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUSES, popoverHost: host, layout }, handler);
	});

	afterEach(() => {
		handler.destroy();
		document.body.innerHTML = "";
		delete (globalThis as G).__laidOut;
	});

	it("reads the chip with the columns on either side: after the last value column, before No status", async () => {
		expect(await run<ChipView | null>(chipProbe())).toEqual({ text: "1 hidden column, 3 scenes", action: "Show…", prevKey: "status:final", nextKey: "none" });
	});

	it("reads a collapsed strip: label, count, name, aria-expanded; null for an expanded column", async () => {
		expect(await run<StripView | null>(stripProbe("status:done"))).toEqual({ label: "done", count: "1", name: "done, collapsed, 1 scene. Expand", expanded: false });
		expect(await run<StripView | null>(stripProbe("status:draft"))).toBeNull();
	});

	it("reads no layout note on a board with a chip", async () => {
		expect(await run<string[]>(layoutNotesProbe())).toEqual([]);
	});

	it("selects the header chevron of an expanded column", () => {
		expect(document.querySelector(LP.chevron("status:draft"))?.getAttribute("aria-label")).toBe("Collapse draft");
		expect(document.querySelector(LP.chevron("status:done"))).toBeNull();
	});

	describe("tapPointProbe: where a finger tap on an element lands", () => {
		/** The draft chevron, scrolled to `left` once scrollIntoView runs (jsdom has no layout). */
		function placeChevron(before: number, after: number): { el: HTMLElement; scroll: ReturnType<typeof vi.fn> } {
			const el = document.querySelector<HTMLElement>(LP.chevron("status:draft"));
			if (el === null) throw new Error("no draft chevron");
			let left = before;
			const scroll = vi.fn(() => { left = after; });
			el.scrollIntoView = scroll;
			el.getBoundingClientRect = () => ({ left, top: 100, width: 24, height: 24, right: left + 24, bottom: 124, x: left, y: 100, toJSON: () => ({}) });
			return { el, scroll };
		}
		const hitBy = (el: Element | null): void => { document.elementFromPoint = () => el; };
		afterEach(() => { Reflect.deleteProperty(document, "elementFromPoint"); });

		it("scrolls the element into view before it measures, so an off-screen column header is tapped where it now is", async () => {
			const { el, scroll } = placeChevron(window.innerWidth + 200, 300);
			hitBy(el.querySelector("svg") ?? el);
			const at = await run<TapPoint | null>(tapPointProbe(LP.chevron("status:draft")));
			expect(scroll).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
			expect(at).toMatchObject({ x: 312, y: 112, inView: true, hits: true });
		});

		it("reports a centre outside the window as not in view, and does not hit-test it", async () => {
			const { el } = placeChevron(window.innerWidth + 200, window.innerWidth + 200);
			hitBy(el);
			expect(await run<TapPoint | null>(tapPointProbe(LP.chevron("status:draft")))).toMatchObject({ inView: false, hits: false, hit: null });
		});

		it("reports an element covered by another one as not hit, naming what is on top", async () => {
			placeChevron(300, 300);
			const scrim = document.createElement("div");
			scrim.className = "sf-lp-scrim";
			document.body.appendChild(scrim);
			hitBy(scrim);
			expect(await run<TapPoint | null>(tapPointProbe(LP.chevron("status:draft")))).toMatchObject({ inView: true, hits: false, hit: "div.sf-lp-scrim" });
		});

		it("is null when there is no such element", async () => {
			expect(await run<TapPoint | null>(tapPointProbe(LP.chevron("status:nope")))).toBeNull();
		});
	});
});

describe("the settings row probes", () => {
	beforeEach(() => {
		(globalThis as G).__laidOut = () => true;
		document.body.innerHTML = `<div class="setting-group"><div class="setting-item setting-item-heading"><div class="setting-item-name">View layouts</div></div>
<div class="setting-items"><div class="setting-item"><div class="setting-item-info"><div class="setting-item-name">Reset all view layouts</div>
<div class="setting-item-description">Shows every column again.</div></div><div class="setting-item-control"><button>Reset…</button></div></div></div></div>`;
	});

	afterEach(() => {
		document.body.innerHTML = "";
		delete (globalThis as G).__laidOut;
	});

	it("reads a row by its name with its group heading, and marks it for the capture", async () => {
		expect(await run<SettingsRowView | null>(settingsRowProbe("Reset all view layouts"))).toEqual({ desc: "Shows every column again.", buttons: ["Reset…"], heading: "View layouts" });
		expect(document.querySelector(SETTINGS_ROW)?.querySelector(".setting-item-name")?.textContent).toBe("Reset all view layouts");
		expect(await run<SettingsRowView | null>(settingsRowProbe("Reset all view layouts?"))).toBeNull();
	});

	it("reads the focused element of the marked row's window", async () => {
		await run(settingsRowProbe("Reset all view layouts"));
		document.querySelector("button")?.focus();
		expect(await run<unknown>(settingsRowFocusProbe())).toEqual({ tag: "button", text: "Reset…", inRow: true });
	});

	it("stamps a row once: the same element keeps its stamp, also renamed to its confirm step; a redrawn row gets a new one", async () => {
		const first = await run<string | null>(settingsRowStampProbe("Reset all view layouts"));
		expect(first).toMatch(/./);
		expect(await run<string | null>(settingsRowStampProbe("Reset all view layouts"))).toBe(first);
		const name = document.querySelector(".setting-items .setting-item-name");
		if (name === null) throw new Error("no row name");
		name.textContent = "Reset all view layouts?";
		expect(await run<string | null>(settingsRowStampProbe("Reset all view layouts?"))).toBe(first);
		const items = document.querySelector(".setting-items");
		items?.replaceChildren(...Array.from(items.children).map((c) => c.cloneNode(true)));
		items?.querySelector(".setting-item")?.removeAttribute("data-sf-live-stamp");
		const redrawn = await run<string | null>(settingsRowStampProbe("Reset all view layouts?"));
		expect(redrawn).not.toBeNull();
		expect(redrawn).not.toBe(first);
		expect(await run<string | null>(settingsRowStampProbe("No such row"))).toBeNull();
	});
});

describe("settledStamp", () => {
	const at = (ms: number, stamp: string | null): StampReading => ({ at: ms, stamp });

	it("settles once one stamp has held for the quiet time over at least two readings", () => {
		expect(settledStamp([at(0, "1"), at(250, "1"), at(500, "1")], 500)).toEqual({ stamp: "1", redraws: 0 });
		expect(settledStamp([at(0, "1"), at(400, "1")], 500)).toEqual({ stamp: null, redraws: 0 });
		expect(settledStamp([at(0, "1")], 0)).toEqual({ stamp: null, redraws: 0 });
	});

	it("restarts the quiet time on a redraw and counts it", () => {
		const r = [at(0, "1"), at(100, "1"), at(200, "2"), at(600, "2")];
		expect(settledStamp(r, 500)).toEqual({ stamp: null, redraws: 1 });
		expect(settledStamp([...r, at(700, "2")], 500)).toEqual({ stamp: "2", redraws: 1 });
	});

	it("does not settle while the row is missing, and a missing reading between two stamps is no redraw by itself", () => {
		expect(settledStamp([at(0, "1"), at(600, null)], 500)).toEqual({ stamp: null, redraws: 0 });
		expect(settledStamp([at(0, "1"), at(100, null), at(200, "1"), at(800, "1")], 500)).toEqual({ stamp: "1", redraws: 0 });
		expect(settledStamp([at(0, "1"), at(100, null), at(200, "2"), at(800, "2")], 500)).toEqual({ stamp: "2", redraws: 1 });
	});
});

describe("layoutKeyEvents", () => {
	it("sends Tab as a raw key down and up", () => {
		expect(layoutKeyEvents("Tab")).toEqual([
			{ type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 },
			{ type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 },
		]);
	});

	it("sends Space with its text, so a checkbox toggles on the key up", () => {
		expect(layoutKeyEvents("Space")).toEqual([
			{ type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32, text: " ", unmodifiedText: " " },
			{ type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 },
		]);
	});
});

describe("panelPlacementProblems", () => {
	const leaf = { left: 300, top: 40, width: 1600, height: 1150 };
	const button = { left: 700, top: 80, width: 90, height: 26 };
	const at = (left: number, top: number) => ({ left, top, width: 260, height: 300 });

	it("accepts a panel directly under the button, left-aligned with it, inside the leaf", () => {
		expect(panelPlacementProblems({ button, panel: at(700, 108), leaf, viewport: { width: 1920, height: 1200 } })).toEqual([]);
	});

	it("flags a panel that is not under the button (the leaf-relative offset bug)", () => {
		expect(panelPlacementProblems({ button, panel: at(700, 148), leaf, viewport: { width: 1920, height: 1200 } })).toEqual([
			"panel top 148 px is not under the button (108 px)",
		]);
	});

	it("flags a panel shifted off the button's left edge", () => {
		expect(panelPlacementProblems({ button, panel: at(1000, 108), leaf, viewport: { width: 1920, height: 1200 } })).toEqual([
			"panel left 1000 px, not 700 px",
		]);
	});

	it("accepts a panel moved left only as far as the window demands", () => {
		const right = { left: 1800, top: 80, width: 90, height: 26 };
		expect(panelPlacementProblems({ button: right, panel: at(1660, 108), leaf: { ...leaf, width: 1620 }, viewport: { width: 1920, height: 1200 } })).toEqual([]);
	});

	it("flags a panel outside the leaf", () => {
		expect(panelPlacementProblems({ button: { ...button, left: 100 }, panel: at(100, 108), leaf, viewport: { width: 1920, height: 1200 } })).toEqual([
			"panel (100, 108, 260x300) is not inside the leaf (300, 40, 1600x1150)",
		]);
	});
});

describe("sheetPlacementProblems", () => {
	// The emulated phone: the Anvil leaf ends above the mobile navbar, 60 px short of the window.
	const viewport = { width: 390, height: 844 };
	const leaf = { left: 0, top: 0, width: 390, height: 784 };

	it("accepts a sheet as wide as the leaf on the leaf's bottom edge, at most 70 % of the window high", () => {
		expect(sheetPlacementProblems({ panel: { left: 0, top: 384, width: 390, height: 400 }, leaf, viewport })).toEqual([]);
	});

	it("measures against the leaf, not the window: a sheet on the window's bottom edge is off the leaf", () => {
		expect(sheetPlacementProblems({ panel: { left: 0, top: 444, width: 390, height: 400 }, leaf, viewport })).toEqual([
			"sheet bottom 844 px is not the leaf bottom 784 px",
		]);
	});

	it("flags a sheet that does not reach the leaf's bottom or its full width", () => {
		expect(sheetPlacementProblems({ panel: { left: 0, top: 340, width: 300, height: 400 }, leaf, viewport })).toEqual([
			"sheet is 300 px wide at 0 px, not the leaf's 390 px at 0 px",
			"sheet bottom 740 px is not the leaf bottom 784 px",
		]);
	});

	it("follows a leaf that does not start at the window's left edge", () => {
		const inset = { left: 20, top: 0, width: 370, height: 784 };
		expect(sheetPlacementProblems({ panel: { left: 20, top: 384, width: 370, height: 400 }, leaf: inset, viewport })).toEqual([]);
		expect(sheetPlacementProblems({ panel: { left: 0, top: 384, width: 390, height: 400 }, leaf: inset, viewport })).toEqual([
			"sheet is 390 px wide at 0 px, not the leaf's 370 px at 20 px",
		]);
	});

	it("caps the height at 70 % of the window (70vh), not of the leaf", () => {
		expect(sheetPlacementProblems({ panel: { left: 0, top: 194, width: 390, height: 590 }, leaf, viewport })).toEqual([]);
		expect(sheetPlacementProblems({ panel: { left: 0, top: 0, width: 390, height: 784 }, leaf, viewport })).toEqual([
			"sheet is 784 px high, over 70 % of the 844 px window (591 px)",
		]);
	});
});

describe("touchSizeProblems", () => {
	it("accepts targets of at least 44 px either way", () => {
		expect(touchSizeProblems([{ what: "row idea", width: 358, height: 44 }, { what: "▲ Act 1", width: 44, height: 44 }])).toEqual([]);
	});

	it("names each target under the minimum", () => {
		expect(touchSizeProblems([{ what: "row idea", width: 358, height: 43.5 }, { what: "Reset layout", width: 40, height: 50 }])).toEqual([
			"row idea is 358x43.5 px, under 44",
			"Reset layout is 40x50 px, under 44",
		]);
	});
});

describe("layoutOnlyProblems", () => {
	const none = { changed: [], added: [], removed: [] };

	it("accepts a layout action that changed data.json and nothing else", () => {
		expect(layoutOnlyProblems(none, { changed: ["data.json"], added: [], removed: [] })).toEqual([]);
	});

	it("flags a note or FileClass change, and any other plugin file", () => {
		expect(layoutOnlyProblems(
			{ changed: ["10 Manuscript/S1.md"], added: ["00 Meta/FileClasses/fc-x.md"], removed: [] },
			{ changed: ["data.json", "undo-journal.json"], added: [], removed: [] },
		)).toEqual([
			"vault: changed 10 Manuscript/S1.md",
			"vault: added 00 Meta/FileClasses/fc-x.md",
			"plugin dir: changed undo-journal.json",
		]);
	});

	it("flags a layout action that saved nothing", () => {
		expect(layoutOnlyProblems(none, none)).toEqual(["data.json did not change"]);
	});
});

describe("storedLayout", () => {
	const data = { settings: { viewLayouts: { board: { "book:B.md": { status: { hidden: ["status:outline"], collapsed: ["status:done"] } } } } } };

	it("reads (view, scope, grouping) from data.json", () => {
		expect(storedLayout(data, "board", "book:B.md", "status")).toEqual({ hidden: ["status:outline"], collapsed: ["status:done"] });
	});

	it("is null where nothing is stored", () => {
		expect(storedLayout(data, "board", "book:B.md", "act")).toBeNull();
		expect(storedLayout(data, "timeline", "book:B.md", "character")).toBeNull();
		expect(storedLayout({ settings: {} }, "board", "book:B.md", "status")).toBeNull();
		expect(storedLayout(null, "board", "book:B.md", "status")).toBeNull();
	});
});

describe("snapshotPluginDir", () => {
	let root: string;

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "sf-layout-unit-"));
		fs.mkdirSync(path.join(root, ".obsidian", "plugins", "story-forge"), { recursive: true });
		fs.writeFileSync(path.join(root, ".obsidian", "plugins", "story-forge", "data.json"), "{}");
		fs.writeFileSync(path.join(root, ".obsidian", "plugins", "story-forge", "main.js"), "x");
	});

	afterEach(() => {
		fs.rmSync(root, { recursive: true, force: true });
	});

	it("snapshots Story Forge's plugin folder, so a diff names data.json alone", () => {
		const before = snapshotPluginDir(root);
		expect([...before.keys()].sort()).toEqual(["data.json", "main.js"]);
		fs.writeFileSync(path.join(root, ".obsidian", "plugins", "story-forge", "data.json"), `{"settings":{}}`);
		expect(diffSnapshots(before, snapshotPluginDir(root))).toEqual({ changed: ["data.json"], added: [], removed: [] });
	});
});

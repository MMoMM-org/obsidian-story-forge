/**
 * makeBoardDraggable.layout.test.ts — spec 021 Phase 4, T4.2: the Board strategy under a layout.
 *
 * The strategy gets every column, hidden ones flagged (ADR-1). ←/→ skip hidden columns and may
 * land on a collapsed one, announced ", collapsed" (W3, F7-5); a drop on a collapsed strip writes
 * as for any column and `describeDrop` names it (W2, F7-3); a hidden column, or an unknown stage
 * other than the card's own, is refused from the model, independent of the DOM (ADR-6). Writes
 * are those before this spec: reordering columns never changes an entry (F6-7, F9-2).
 *
 * Drives the real InteractionHandler and commitMany against the mock vault, as
 * makeBoardDraggable.test.ts does; columns come from the real boardModel + boardLayout.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-4.md (T4.2)
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Runtime View W2, W3; Error Handling; Implementation Gotchas; ADR-6
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C4a, C4b, C9
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App, createMockTFile, type TFile } from "../__mocks__/obsidian";
import { makeBoardDraggable, renderKanban, type KanbanDeps, type KanbanLayoutDeps } from "workspace/renderKanban";
import { InteractionHandler } from "workspace/interactionHandler";
import { boardModel, type BoardColumn, type BoardGroupBy } from "workspace/boardGrouping";
import { boardLayout, columnCaps } from "workspace/layoutViews";
import { EMPTY_LAYOUT, type ViewLayout } from "workspace/viewLayout";
import type { SceneRow } from "workspace/workspaceModel";
import { commitMany, type CommitEntry, type CommitResult } from "inspector/frontmatterWriter";

// ---------------------------------------------------------------------------
// jsdom shims (as makeBoardDraggable.test.ts)
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}

let underPointer: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => underPointer,
	writable: true,
	configurable: true,
});

// ---------------------------------------------------------------------------
// Fixtures — SDD "Common data": S1 idea, S2 S3 outline, S4 draft, S5 final, S6 no status
// ---------------------------------------------------------------------------

const STAGES = ["idea", "outline", "draft", "revised", "done", "final"];

function scene(title: string, status: string, o: { act?: number | null; chapter?: string; order?: number | null } = {}): SceneRow {
	return {
		file: createMockTFile({ path: `scenes/${title}.md`, basename: title }),
		title, act: o.act ?? null, actText: "", chapter: o.chapter ?? "", order: o.order === undefined ? 10 : o.order,
		storyDay: null, when: "", status, pov: null, location: null, characters: [], plotline: null, plotlines: [],
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

const common = (): SceneRow[] => [
	scene("S1", "idea", { order: 1 }), scene("S2", "outline", { order: 1 }), scene("S3", "outline", { order: 2 }),
	scene("S4", "draft", { order: 1 }), scene("S5", "final", { order: 1 }), scene("S6", ""),
];

const lay = (parts: Partial<ViewLayout> = {}): ViewLayout => ({ order: [], hidden: [], collapsed: [], ...parts });

/** W2's layout: outline hidden, done collapsed. */
const W2 = lay({ hidden: ["status:outline"], collapsed: ["status:done"] });

interface Board {
	app: App;
	host: HTMLElement;
	handler: InteractionHandler;
	writes: { path: string; entries: CommitEntry[] }[];
	renumber: Mock;
	announce: Mock;
	promptNewChapter: Mock;
	layout: KanbanLayoutDeps;
	columns: BoardColumn[];
	deps: KanbanDeps;
}

let board: Board | null = null;

function seed(app: App, rows: SceneRow[]): void {
	for (const r of rows) {
		const fm: Record<string, unknown> = { status: r.status, order: r.order };
		if (r.act !== null) fm["act"] = r.act;
		if (r.chapter !== "") fm["chapter"] = r.chapter;
		app.fileManager._setFrontmatter(r.file.path, fm);
	}
}

/** Renders `rows` laid out by `layout`, as the Anvil will: boardLayout columns plus layout deps. */
function render(rows: SceneRow[], groupBy: BoardGroupBy, layout: ViewLayout, stages: readonly string[] = STAGES): Board {
	const app = new App();
	seed(app, rows);
	const host = document.createElement("div");
	document.body.appendChild(host);
	const writes: Board["writes"] = [];
	const announce = vi.fn();
	const handler = new InteractionHandler(app, host, {
		onWrite: (file: TFile, entries: CommitEntry[]): Promise<CommitResult> => {
			writes.push({ path: file.path, entries });
			return commitMany(app, file, entries);
		},
		onAfter: () => {},
		announce,
		debounceMs: 0,
		dragThreshold: 5,
	});
	const laid = boardLayout(boardModel(rows, groupBy, { statuses: stages, characters: [], locations: [] }), groupBy, layout, "book:B");
	const layoutDeps: KanbanLayoutDeps = {
		toggleCollapsed: vi.fn(), hide: vi.fn(), move: vi.fn(), openPanel: vi.fn(), showAll: vi.fn(),
		caps: (key) => columnCaps(laid.laid, key, layout),
		summary: laid.summary,
	};
	const renumber = vi.fn(async (): Promise<void> => {});
	const promptNewChapter = vi.fn();
	const deps: KanbanDeps = { app, renumber, stages: () => stages, promptNewChapter, layout: layoutDeps };
	renderKanban(host, laid.columns, groupBy, deps, handler);
	board = { app, host, handler, writes, renumber, announce, promptNewChapter, layout: layoutDeps, columns: laid.columns, deps };
	return board;
}

const card = (b: Board, title: string): HTMLElement =>
	b.host.querySelector(`.sf-kb-card[data-sf-card-path='scenes/${title}.md']`) as HTMLElement;
const col = (b: Board, key: string): HTMLElement =>
	b.host.querySelector(`.sf-kb-board > [data-sf-col-key='${key}']`) as HTMLElement;
const row = (b: Board, title: string): SceneRow =>
	b.columns.flatMap((c) => c.scenes).find((s) => s.title === title)!;
const strategy = (b: Board, title: string) => makeBoardDraggable(row(b, title), b.columns, "status", b.deps);
const shape = (entries: CommitEntry[]): { key: string; value: unknown }[] => entries.map((e) => ({ key: e.key, value: e.value }));

/** A stale element carrying a column key, as a DOM drawn from another layout would. */
function staleColumn(b: Board, key: string, attrs: Record<string, string> = {}): HTMLElement {
	const el = b.host.querySelector<HTMLElement>(".sf-kb-board")!.createDiv({ cls: "sf-kb-col" });
	el.setAttribute("data-sf-col-key", key);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	return el;
}

function pointer(type: string, target: EventTarget, x: number): void {
	target.dispatchEvent(new PointerEvent(type, {
		bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons: type === "pointerup" ? 0 : 1,
	}));
}

async function drop(from: HTMLElement, target: Element): Promise<void> {
	pointer("pointerdown", from, 100);
	underPointer = target;
	pointer("pointermove", window, 120);
	pointer("pointerup", window, 120);
	await vi.runAllTimersAsync();
}

/** An armed drag held over `target`, not released. */
function hover(from: HTMLElement, target: Element): void {
	pointer("pointerdown", from, 100);
	underPointer = target;
	pointer("pointermove", window, 120);
}

async function press(el: HTMLElement, key: "ArrowLeft" | "ArrowRight"): Promise<void> {
	el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
	await vi.runAllTimersAsync();
}

const GESTURE = { group: null };

beforeEach(() => {
	vi.useFakeTimers();
	underPointer = null;
});

afterEach(() => {
	board?.handler.destroy();
	board = null;
	document.body.replaceChildren();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// W3 — keyboard
// ---------------------------------------------------------------------------

describe("←/→ under a layout (W3)", () => {
	it.each([
		["S1", "ArrowRight", "draft", "Moved S1 to draft, position 2 of 2"],
		["S4", "ArrowLeft", "idea", "Moved S4 to idea, position 2 of 2"],
		["S4", "ArrowRight", "revised", "Moved S4 to revised, position 1 of 1"],
		["S5", "ArrowRight", undefined, "Moved S5 to No status"],
	] as const)("%s %s skips the hidden outline and lands on %s", async (title, key, status, text) => {
		const b = render(common(), "status", W2);
		await press(card(b, title), key);
		expect(b.writes).toHaveLength(1);
		expect(b.writes[0]!.entries[0]).toMatchObject({ key: "status", value: status });
		expect(b.announce).toHaveBeenCalledWith(text);
	});

	it("lands on a collapsed column and announces it collapsed (C9)", async () => {
		const rows = common().filter((r) => r.title !== "S4").concat(scene("S4", "revised", { order: 1 }));
		const b = render(rows, "status", W2);
		await press(card(b, "S4"), "ArrowRight");
		expect(shape(b.writes[0]!.entries)).toEqual([{ key: "status", value: "done" }, { key: "order", value: 10 }]);
		expect(b.announce).toHaveBeenCalledWith("Moved S4 to done, collapsed, position 1 of 1");
	});

	it("a move into a collapsed 'No status' is announced collapsed", () => {
		const b = render(common(), "status", lay({ collapsed: ["none"] }));
		expect(strategy(b, "S5").describeKeyMove!(card(b, "S5"), "ArrowRight")).toBe("Moved S5 to No status, collapsed");
	});
});

// ---------------------------------------------------------------------------
// W2 — drops
// ---------------------------------------------------------------------------

describe("drops under a layout (W2)", () => {
	it("a drop on a visible column writes [status, order] as before, with no drop announcement", async () => {
		const b = render(common(), "status", W2);
		await drop(card(b, "S4"), col(b, "status:revised").querySelector(".sf-kb-col-body")!);
		expect(shape(b.writes[0]!.entries)).toEqual([{ key: "status", value: "revised" }, { key: "order", value: 10 }]);
		expect(b.announce).not.toHaveBeenCalled();
	});

	// SDD W2 says order 1; placeInColumn (CON-5, untouched) gives an empty column STEP = 10, as before this spec.
	it("a drop on a collapsed known strip writes [done, 10], renumbers no sibling and announces it", async () => {
		const b = render(common(), "status", W2);
		const strip = col(b, "status:done");
		expect(strip.tagName).toBe("BUTTON");
		await drop(card(b, "S4"), strip);
		expect(shape(b.writes[0]!.entries)).toEqual([{ key: "status", value: "done" }, { key: "order", value: 10 }]);
		expect(b.renumber).not.toHaveBeenCalled();
		expect(b.app.fileManager._getFrontmatter("scenes/S4.md")["status"]).toBe("done");
		expect(b.announce).toHaveBeenCalledExactlyOnceWith("Dropped in done, collapsed");
	});

	it("describeDrop names a collapsed target and returns null for a visible or the own column", () => {
		const b = render(common(), "status", W2);
		const s = strategy(b, "S4");
		const c = card(b, "S4");
		expect(s.describeDrop!(c, col(b, "status:done"))).toBe("Dropped in done, collapsed");
		expect(s.describeDrop!(c, col(b, "status:revised"))).toBeNull();
		expect(s.describeDrop!(c, col(b, "status:draft"))).toBeNull();
		expect(s.describeDrop!(c, null)).toBeNull();
	});

	it("a drop on the gap of a hidden column (pointer over the board) writes nothing", async () => {
		const b = render(common(), "status", W2);
		await drop(card(b, "S4"), b.host.querySelector(".sf-kb-board")!);
		expect(b.writes).toEqual([]);
	});

	it("a hidden model column is refused even when a stale DOM element carries its key", async () => {
		const b = render(common(), "status", W2);
		await drop(card(b, "S4"), staleColumn(b, "status:outline", { "data-sf-status": "outline" }));
		expect(b.writes).toEqual([]);
		expect(strategy(b, "S4").computeDrop(card(b, "S4"), staleColumn(b, "status:outline"), GESTURE)).toEqual([]);
	});

	it("a drop onto a collapsed 'No status' still clears the field (F7-6)", async () => {
		const b = render(common(), "status", lay({ collapsed: ["none"] }));
		await drop(card(b, "S4"), col(b, "none"));
		expect(b.writes[0]!.entries[0]).toMatchObject({ key: "status" });
		expect(b.writes[0]!.entries[0]!.value).toBeUndefined();
		expect("status" in b.app.fileManager._getFrontmatter("scenes/S4.md")).toBe(false);
		expect(b.announce).toHaveBeenCalledExactlyOnceWith("Dropped in No status, collapsed");
	});

	it("a card dropped on a collapsed unknown-stage strip writes nothing", async () => {
		// "outline" left the stage list: S2 and S3 sit in an unknown column, collapsed.
		const stages = STAGES.filter((s) => s !== "outline");
		const b = render(common(), "status", lay({ collapsed: ["unknown:status:outline"] }), stages);
		// (a) the strip as drawn
		await drop(card(b, "S4"), col(b, "status:outline"));
		// (b) a strip drawn without data-sf-col-unknown: only the model-side refusal stands
		await drop(card(b, "S4"), staleColumn(b, "status:outline"));
		expect(b.writes).toEqual([]);
		expect(b.app.fileManager._getFrontmatter("scenes/S4.md")["status"]).toBe("draft");
	});
});

// ---------------------------------------------------------------------------
// Drag outline (F7-4)
// ---------------------------------------------------------------------------

describe("drag over a strip (F7-4)", () => {
	it("a collapsed known strip takes the over class", () => {
		const b = render(common(), "status", W2);
		hover(card(b, "S4"), col(b, "status:done"));
		expect(col(b, "status:done").classList.contains("sf-kb-col--over")).toBe(true);
	});

	it("a collapsed unknown strip takes the refuse class", () => {
		const b = render(common(), "status", lay({ collapsed: ["unknown:status:outline"] }), STAGES.filter((s) => s !== "outline"));
		hover(card(b, "S4"), col(b, "status:outline"));
		const strip = col(b, "status:outline");
		expect(strip.classList.contains("sf-kb-col--refuse")).toBe(true);
		expect(strip.classList.contains("sf-kb-col--over")).toBe(false);
	});

	it("a stale element of a hidden column takes the refuse class, not the outline", () => {
		const b = render(common(), "status", W2);
		const stale = staleColumn(b, "status:outline");
		hover(card(b, "S4"), stale);
		expect(stale.classList.contains("sf-kb-col--over")).toBe(false);
		expect(stale.classList.contains("sf-kb-col--refuse")).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// Hidden columns still count (F2-4, ADR-1)
// ---------------------------------------------------------------------------

describe("hidden columns stay in the strategy's array (F2-4)", () => {
	const acts = (): SceneRow[] => [scene("A1", "draft", { act: 1 }), scene("A2", "draft", { act: 2 }), scene("A3", "draft", { act: 3 })];

	it("'+ New act' with Act 3 hidden numbers after the highest act in scope", async () => {
		const b = render(acts(), "act", lay({ hidden: ["act:3"] }));
		expect(col(b, "act:3")).toBeNull();
		await drop(card(b, "A1"), col(b, "new"));
		expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "act", value: 4 });
	});

	it("the hovered '+ New act' hint names act 4 with Act 3 hidden", () => {
		const b = render(acts(), "act", lay({ hidden: ["act:3"] }));
		hover(card(b, "A1"), col(b, "new"));
		expect(col(b, "new").querySelector(".sf-kb-col-hint")!.textContent).toBe("Act 4");
	});

	it("the chapter prompt sees hidden chapters", async () => {
		const rows = [scene("C1", "draft", { chapter: "1" }), scene("C6", "draft", { chapter: "6" })];
		const b = render(rows, "chapter", lay({ hidden: ["chapter:6"] }));
		await drop(card(b, "C1"), col(b, "new"));
		expect(b.writes).toEqual([]);
		expect(b.promptNewChapter).toHaveBeenCalledWith(expect.objectContaining({ title: "C1" }), "7", ["1", "6"]);
	});
});

// ---------------------------------------------------------------------------
// Writes are those before this spec (F6-7, F9-2)
// ---------------------------------------------------------------------------

describe("card writes under a layout (F6-7, F9-2)", () => {
	const acts = (): SceneRow[] => [
		scene("A1", "draft", { act: 1, order: 1 }), scene("A2", "draft", { act: 2, order: 1 }),
		scene("B2", "draft", { act: 2, order: 2 }), scene("A3", "draft", { act: 3, order: 1 }),
	];

	async function dropEntries(layout: ViewLayout): Promise<{ entries: CommitEntry[]; renumbered: unknown[] }> {
		const b = render(acts(), "act", layout);
		await drop(card(b, "A1"), card(b, "B2"));
		const result = { entries: b.writes[0]!.entries, renumbered: b.renumber.mock.calls.map((c) => c[0]) };
		b.handler.destroy();
		document.body.replaceChildren();
		return result;
	}

	it("a drop on reordered Act columns gives the same entries as on natural order", async () => {
		const natural = await dropEntries(EMPTY_LAYOUT);
		const reordered = await dropEntries(lay({ order: ["act:3", "act:1", "act:2"] }));
		expect(natural.entries.length).toBeGreaterThan(0);
		expect(shape(reordered.entries)).toEqual(shape(natural.entries));
		expect(reordered.renumbered).toEqual(natural.renumbered);
	});

	it("no layout control writes a note or renumbers", async () => {
		const b = render(acts(), "act", lay({ hidden: ["act:3"], collapsed: ["act:2"] }));
		const buttons = Array.from(b.host.querySelectorAll<HTMLButtonElement>(".sf-kb-col-tool--collapse, .sf-kb-col--collapsed, .sf-kb-hidden-chip"));
		expect(buttons.length).toBeGreaterThanOrEqual(3);
		for (const button of buttons) button.click();
		await vi.runAllTimersAsync();
		expect(b.writes).toEqual([]);
		expect(b.renumber).not.toHaveBeenCalled();
	});

	it("with any middle column hidden, no key move or drop ever targets it", () => {
		const rows = STAGES.map((s, i) => scene(`T${i}`, s, { order: 1 }));
		for (const hidden of STAGES.slice(1, -1)) {
			const b = render(rows, "status", lay({ hidden: [`status:${hidden}`] }));
			for (const r of b.columns.filter((c) => c.hidden !== true).flatMap((c) => c.scenes)) {
				const s = makeBoardDraggable(r, b.columns, "status", b.deps);
				const c = card(b, r.title);
				const entries = [
					...s.computeKey(c, "ArrowLeft", GESTURE),
					...s.computeKey(c, "ArrowRight", GESTURE),
					...s.computeDrop(c, staleColumn(b, `status:${hidden}`, { "data-sf-status": hidden }), GESTURE),
				];
				expect(entries.filter((e) => e.key === "status").map((e) => e.value)).not.toContain(hidden);
			}
			b.handler.destroy();
			document.body.replaceChildren();
		}
	});
});

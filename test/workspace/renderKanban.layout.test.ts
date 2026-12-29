/**
 * renderKanban.layout.test.ts — spec 021 Phase 4, T4.1: the Board draws its laid-out columns.
 *
 * With `KanbanDeps.layout` absent the Board draws exactly as before (parity, CON-6). With it, a
 * hidden column is omitted from the DOM (ADR-1, ADR-6), a collapsed column is one native button
 * strip without cards (F7-1, F10-3), each header carries a chevron and a "…" button (F11-1), and
 * a chip or the "No columns shown." note sits after the last value column, before the fixed ones
 * (P4, C7b). Columns come from the real `boardModel` + `boardLayout`, caps from `columnCaps`.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-4.md (T4.1)
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Runtime View W1, UI Visualization Guide, ADR-1, ADR-6
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C1, C3, C4a, C4b, C7b, C10a; P4, P5, P6
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Menu } from "obsidian";
import { App, createMockTFile, type MenuItemEntry } from "../__mocks__/obsidian";
import { renderKanban, type KanbanDeps, type KanbanLayoutDeps } from "workspace/renderKanban";
import { InteractionHandler } from "workspace/interactionHandler";
import { boardModel, type BoardColumn, type BoardGroupBy } from "workspace/boardGrouping";
import { boardLayout, columnCaps, type LaidBoard } from "workspace/layoutViews";
import { EMPTY_LAYOUT, type ViewLayout } from "workspace/viewLayout";
import type { SceneRow } from "workspace/workspaceModel";
import type { CommitResult } from "inspector/frontmatterWriter";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(title: string, status: string, act: number | null = 1): SceneRow {
	return {
		file: createMockTFile({ basename: title, path: `scenes/${title}.md` }),
		title, act, actText: "", chapter: "", order: null, storyDay: null, when: "", status,
		pov: null, location: null, characters: [], plotline: null, plotlines: [],
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

const STAGES = ["idea", "outline", "draft", "revised", "done", "final"];

/** SDD "Common data" with a third draft: S1 idea, S2 S3 outline, S4 S7 S8 draft, S5 final, S6 none. */
function rows(): SceneRow[] {
	return [
		row("S1", "idea", 1), row("S2", "outline", 1), row("S3", "outline", 2), row("S4", "draft", 2),
		row("S7", "draft", 2), row("S8", "draft", 3), row("S5", "final", 3), row("S6", "", null),
	];
}

function layout(parts: Partial<ViewLayout> = {}): ViewLayout {
	return { order: [], hidden: [], collapsed: [], ...parts };
}

const modelColumns = (groupBy: BoardGroupBy, stages: readonly string[] = STAGES, data = rows()): BoardColumn[] =>
	boardModel(data, groupBy, { statuses: stages, characters: [], locations: [] });

describe("renderKanban — layout (spec 021 T4.1)", () => {
	let app: App;
	let host: HTMLElement;
	let handler: InteractionHandler;
	let onWrite: Mock;

	beforeEach(() => {
		app = new App();
		host = document.createElement("div");
		document.body.appendChild(host);
		onWrite = vi.fn(async (): Promise<CommitResult> => ({ ok: true }));
		handler = new InteractionHandler(app, host, { onWrite, onAfter: vi.fn(), debounceMs: 0, dragThreshold: 5 });
	});

	afterEach(() => {
		handler.destroy();
		host.remove();
		vi.restoreAllMocks();
	});

	function baseDeps(stages: readonly string[] = STAGES): KanbanDeps {
		return { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => stages };
	}

	/** Draws without layout deps (today's call). */
	function drawPlain(columns: BoardColumn[], groupBy: BoardGroupBy = "status"): void {
		host.replaceChildren();
		renderKanban(host, columns, groupBy, baseDeps(), handler);
	}

	interface Drawn { deps: KanbanLayoutDeps; board: LaidBoard }

	/** Draws as production will: boardLayout(...) columns, caps from columnCaps, every action a spy. */
	function draw(lay: ViewLayout, groupBy: BoardGroupBy = "status", stages: readonly string[] = STAGES, data = rows()): Drawn {
		host.replaceChildren();
		const board = boardLayout(modelColumns(groupBy, stages, data), groupBy, lay, "book:B");
		const deps: KanbanLayoutDeps = {
			toggleCollapsed: vi.fn(),
			hide: vi.fn(),
			move: vi.fn(),
			openPanel: vi.fn(),
			showAll: vi.fn(),
			caps: vi.fn((key: string) => columnCaps(board.laid, key, lay)),
			summary: board.summary,
		};
		renderKanban(host, board.columns, groupBy, { ...baseDeps(stages), layout: deps }, handler);
		return { deps, board };
	}

	const boardEl = (): HTMLElement => host.querySelector<HTMLElement>(".sf-kb-board")!;
	const children = (): HTMLElement[] => Array.from(boardEl().children) as HTMLElement[];
	const col = (key: string): HTMLElement | null => host.querySelector<HTMLElement>(`.sf-kb-board > [data-sf-col-key="${key}"]`);
	const keys = (): string[] => children().map((c) => c.getAttribute("data-sf-col-key") ?? `.${c.className}`);
	const strip = (key: string): HTMLButtonElement => {
		const el = col(key);
		if (!(el instanceof HTMLButtonElement)) throw new Error(`no strip ${key}`);
		return el;
	};
	const tool = (key: string, which: "collapse" | "menu"): HTMLButtonElement | null =>
		col(key)?.querySelector<HTMLButtonElement>(`.sf-kb-col-tools > button.sf-kb-col-tool--${which}`) ?? null;

	/** Every element's tag, classes and attributes, in document order: the structure the styles and helpers read. */
	function structure(): string[] {
		return Array.from(host.querySelectorAll("*")).map((el) =>
			[el.tagName, ...Array.from(el.attributes).map((a) => `${a.name}=${a.value}`).sort()].join(" "));
	}

	// -------------------------------------------------------------------------
	// Parity (CON-6)
	// -------------------------------------------------------------------------

	describe("without deps.layout", () => {
		it("draws the Status board as before this spec (classes and attributes)", () => {
			drawPlain(modelColumns("status"));
			expect(structure()).toMatchSnapshot();
		});

		it("draws the Act board as before this spec (classes and attributes)", () => {
			drawPlain(modelColumns("act"), "act");
			expect(structure()).toMatchSnapshot();
		});

		it("draws laid-out columns with nothing hidden or collapsed exactly as the model columns", () => {
			drawPlain(modelColumns("status"));
			const plain = host.innerHTML;
			drawPlain(boardLayout(modelColumns("status"), "status", EMPTY_LAYOUT, "book:B").columns);
			expect(host.innerHTML).toBe(plain);
		});
	});

	// -------------------------------------------------------------------------
	// Hidden columns (F2-1, ADR-1)
	// -------------------------------------------------------------------------

	describe("hidden columns", () => {
		it("omits a hidden column from the DOM", () => {
			draw(layout({ hidden: ["status:outline", "status:final"] }));
			expect(col("status:outline")).toBeNull();
			expect(col("status:final")).toBeNull();
			expect(host.querySelector('[data-sf-card-path="scenes/S2.md"]')).toBeNull();
			expect(host.innerHTML).not.toContain("status:outline");
		});

		it("keeps every attribute of the drawn columns and their cards", () => {
			drawPlain(modelColumns("status"));
			const before = structure().filter((s) => !s.includes("status:outline") && !s.includes("S2.md") && !s.includes("S3.md"));
			draw(layout({ hidden: ["status:outline"] }));
			const draft = col("status:draft")!;
			expect(draft.getAttribute("data-sf-status")).toBe("draft");
			expect(draft.querySelector(".sf-kb-card")!.getAttribute("data-sf-card-col")).toBe("status:draft");
			const kept = new Set(structure());
			const missing = before.filter((s) => s.startsWith("DIV") && s.includes("data-sf-") && !kept.has(s));
			expect(missing).toEqual([]);
		});

		it("keeps data-sf-col-unknown on a drawn unknown-stage column", () => {
			draw(layout(), "status", STAGES.filter((s) => s !== "outline"));
			expect(col("status:outline")!.hasAttribute("data-sf-col-unknown")).toBe(true);
		});

		it("draws the visible and fixed columns and the chip when every scene sits in hidden columns (F2-5)", () => {
			const { deps } = draw(layout({ hidden: ["status:draft"] }), "status", STAGES, [row("D1", "draft"), row("D2", "draft")]);
			expect(host.textContent).not.toContain("No scenes in scope.");
			expect(col("status:idea")).not.toBeNull();
			expect(col("none")).not.toBeNull();
			expect(host.querySelector(".sf-kb-hidden-chip")?.textContent).toContain("1 hidden column, 2 scenes");
			expect(deps.summary.hiddenScenes).toBe(2);
		});
	});

	// -------------------------------------------------------------------------
	// Collapsed strip (F7-1, F7-2, F10-3, P5)
	// -------------------------------------------------------------------------

	describe("collapsed strip", () => {
		it("is one native button with dot, label, count and aria-expanded false", () => {
			draw(layout({ collapsed: ["status:draft"] }));
			const s = strip("status:draft");
			expect(s.getAttribute("type")).toBe("button");
			expect(s.classList.contains("sf-kb-col--collapsed")).toBe(true);
			expect(s.getAttribute("aria-expanded")).toBe("false");
			expect(s.getAttribute("aria-label")).toBe("draft, collapsed, 3 scenes. Expand");
			expect(s.getAttribute("data-sf-status")).toBe("draft");
			expect(s.querySelector(".sf-kb-col-dot")).not.toBeNull();
			expect(s.querySelector(".sf-kb-col-label")?.textContent).toBe("draft");
			expect(s.querySelector(".sf-kb-col-count")?.textContent).toBe("3");
		});

		it("draws no cards and no Tab stops inside the strip", () => {
			draw(layout({ collapsed: ["status:draft"] }));
			const s = strip("status:draft");
			expect(s.querySelector(".sf-kb-card")).toBeNull();
			expect(s.querySelector("[tabindex], button, a, input")).toBeNull();
			expect(host.querySelector('[data-sf-card-path="scenes/S4.md"]')).toBeNull();
		});

		it("calls toggleCollapsed with the column's layout key when activated", () => {
			const { deps } = draw(layout({ collapsed: ["status:draft"] }));
			strip("status:draft").click();
			expect(deps.toggleCollapsed).toHaveBeenCalledExactlyOnceWith("status:draft");
		});

		it("a collapsed unknown-stage strip keeps data-sf-col-unknown, the dashed class and a title (P5)", () => {
			const { deps } = draw(layout({ collapsed: ["unknown:status:outline"] }), "status", STAGES.filter((s) => s !== "outline"));
			const s = strip("status:outline");
			expect(s.hasAttribute("data-sf-col-unknown")).toBe(true);
			expect(s.classList.contains("sf-kb-col--unknown")).toBe(true);
			expect(s.getAttribute("title")).toBe("outline · not in the list");
			expect(s.getAttribute("aria-label")).toBe("outline · not in the list, collapsed, 2 scenes. Expand");
			s.click();
			expect(deps.toggleCollapsed).toHaveBeenCalledExactlyOnceWith("unknown:status:outline");
		});

		it("a collapsed 'No status' strip keeps its key", () => {
			draw(layout({ collapsed: ["none"] }));
			expect(strip("none").getAttribute("aria-label")).toBe("No status, collapsed, 1 scene. Expand");
		});
	});

	// -------------------------------------------------------------------------
	// Header controls (F11-1, F11-2, F7-6, P6)
	// -------------------------------------------------------------------------

	describe("header controls", () => {
		it("the chevron is a native button, aria-expanded true, and calls toggleCollapsed", () => {
			const { deps } = draw(layout());
			const chevron = tool("status:draft", "collapse")!;
			expect(chevron.getAttribute("type")).toBe("button");
			expect(chevron.getAttribute("aria-expanded")).toBe("true");
			expect(chevron.getAttribute("aria-label")).toBe("Collapse draft");
			chevron.click();
			expect(deps.toggleCollapsed).toHaveBeenCalledExactlyOnceWith("status:draft");
		});

		it("the '…' button opens the column menu with caps(key) and wires its actions", () => {
			const { deps } = draw(layout(), "act");
			const show = vi.spyOn(Menu.prototype, "showAtPosition");
			const more = tool("act:2", "menu")!;
			expect(more.getAttribute("aria-label")).toBe("Options for Act 2");
			more.click();
			expect(deps.caps).toHaveBeenCalledExactlyOnceWith("act:2");
			const menu = show.mock.instances[0] as unknown as { _items: MenuItemEntry[] };
			expect(menu._items.map((i) => i.title)).toEqual(["Hide", "Collapse", "Move left", "Move right"]);
			for (const i of menu._items) i.onClickFn?.(new MouseEvent("click"));
			expect(deps.hide).toHaveBeenCalledExactlyOnceWith("act:2");
			expect(deps.toggleCollapsed).toHaveBeenCalledExactlyOnceWith("act:2");
			expect((deps.move as Mock).mock.calls).toEqual([["act:2", -1], ["act:2", 1]]);
		});

		it("an unknown-stage column's menu asks caps with its unknown: key", () => {
			const { deps } = draw(layout(), "status", STAGES.filter((s) => s !== "outline"));
			tool("status:outline", "menu")!.click();
			expect(deps.caps).toHaveBeenCalledExactlyOnceWith("unknown:status:outline");
		});

		it("'+ New act' has no chevron and no menu; 'No act' has both", () => {
			draw(layout(), "act");
			expect(col("new")!.querySelector("button")).toBeNull();
			expect(tool("none", "collapse")).not.toBeNull();
			expect(tool("none", "menu")).not.toBeNull();
		});

		it("both buttons carry the tool class the touch rule keeps visible (F11-2)", () => {
			draw(layout());
			const buttons = Array.from(col("status:idea")!.querySelectorAll(".sf-kb-col-tools > button"));
			expect(buttons).toHaveLength(2);
			expect(buttons.every((b) => b.classList.contains("sf-kb-col-tool"))).toBe(true);
		});

		it("draws no header controls without deps.layout", () => {
			drawPlain(modelColumns("status"));
			expect(host.querySelector(".sf-kb-col-tools")).toBeNull();
		});
	});

	// -------------------------------------------------------------------------
	// Chip (F5-2, P4) and the allHidden note (C7b)
	// -------------------------------------------------------------------------

	describe("chip", () => {
		it("sits after the last value column and before the fixed columns (P4)", () => {
			draw(layout({ hidden: ["status:outline", "status:final"] }));
			expect(keys()).toEqual(["status:idea", "status:draft", "status:revised", "status:done", ".sf-kb-hidden-chip", "none"]);
		});

		it("sits before '+ New act' and 'No act' under Act", () => {
			draw(layout({ hidden: ["act:3"] }), "act");
			expect(keys()).toEqual(["act:1", "act:2", ".sf-kb-hidden-chip", "new", "none"]);
		});

		it("is a native button with chipText and Show…, calling openPanel", () => {
			const { deps } = draw(layout({ hidden: ["status:outline", "status:final"] }));
			const chip = host.querySelector<HTMLButtonElement>("button.sf-kb-hidden-chip")!;
			expect(chip.getAttribute("type")).toBe("button");
			expect(chip.querySelector(".sf-kb-hidden-chip-text")?.textContent).toBe("2 hidden columns, 3 scenes");
			expect(chip.querySelector(".sf-kb-hidden-chip-action")?.textContent).toBe("Show…");
			chip.click();
			expect(deps.openPanel).toHaveBeenCalledOnce();
		});

		it("is absent when the hidden columns hold no scene (F5-2)", () => {
			draw(layout({ hidden: ["status:revised"] }));
			expect(host.querySelector(".sf-kb-hidden-chip")).toBeNull();
		});

		it("is absent when nothing is hidden (C1)", () => {
			draw(layout());
			expect(host.querySelector(".sf-kb-hidden-chip")).toBeNull();
		});
	});

	describe("every value column hidden by a stale layout (C7b)", () => {
		const ALL = STAGES.map((s) => `status:${s}`);

		it("draws 'No columns shown.' with Show all before the fixed columns, and no chip", () => {
			draw(layout({ hidden: ALL }));
			expect(keys()).toEqual([".sf-lp-note", "none"]);
			expect(host.querySelector(".sf-lp-note-text")?.textContent).toBe("No columns shown.");
			expect(host.querySelector(".sf-kb-hidden-chip")).toBeNull();
		});

		it("Show all calls showAll", () => {
			const { deps } = draw(layout({ hidden: ALL }));
			const action = host.querySelector<HTMLButtonElement>(".sf-lp-note-action")!;
			expect(action.textContent).toBe("Show all");
			action.click();
			expect(deps.showAll).toHaveBeenCalledOnce();
		});
	});
});

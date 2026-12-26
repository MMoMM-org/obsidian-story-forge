/**
 * hiddenNamesList.test.ts — spec 018 T2.3 (RED → GREEN)
 *
 * Hovering `+N` on a kanban card lists the hidden people in a small popover
 * mounted in the Anvil's contentEl (`position: fixed`, ADR-5). Mouse only; it
 * closes after a grace when the pointer leaves `+N` and the list, on Esc, on a
 * click in it, and when the board re-renders. jsdom provides PointerEvent.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/plan/phase-2.md — T2.3
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-5, Runtime View, Error Handling
 * @ref docs/XDD/specs/018-kanban-card-fields/mockups.html — K4d
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachHiddenNames, closeHiddenNames } from "workspace/hiddenNamesList";
import type { Link, SceneRow } from "workspace/workspaceModel";
import { renderKanban } from "workspace/renderKanban";
import { boardModel, type BoardColumn } from "workspace/boardGrouping";
import { InteractionHandler } from "workspace/interactionHandler";
import { App, createMockTFile } from "../__mocks__/obsidian";

const UNRESOLVED_TIP = "No note with this name yet";
const GRACE_MS = 150;

const link = (name: string, label?: string): Link => ({ name, path: `characters/${name}.md`, label });
const unresolved = (name: string): Link => ({ name, path: "" });

const HIDDEN: Link[] = [link("Tomas Reed"), link("Elke Stoneway", "Elke"), unresolved("Captain Vell")];

function makeScene(characters: Link[]): SceneRow {
	return {
		file: createMockTFile({ path: "scenes/The Gathering.md", basename: "The Gathering" }),
		title: "The Gathering", act: null, order: 10, storyDay: null, when: "", status: "draft",
		pov: null, location: null, characters, plotline: null, plotlines: [],
		beat: "", beatName: "", beatPath: "", chapter: "", actText: "", wordcount: null, subtitle: "",
	};
}

function pointer(el: Element, type: string, pointerType = "mouse"): void {
	el.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: type !== "pointerenter" && type !== "pointerleave" }));
}


/** The status Board's columns (spec 019): what AnvilView draws by default. */
const statusBoard = (rows: SceneRow[], statuses: readonly string[]): BoardColumn[] =>
	boardModel(rows, "status", { statuses, characters: [], locations: [] });

describe("hiddenNamesList — the +N hover list (spec 018 T2.3)", () => {
	let host: HTMLElement;
	let board: HTMLElement;
	let more: HTMLElement;

	beforeEach(() => {
		vi.useFakeTimers();
		host = document.createElement("div");
		document.body.appendChild(host);
		board = host.createDiv({ cls: "sf-kb-board" });
		more = board.createSpan({ cls: "sf-kb-card-more", text: `+${HIDDEN.length}` });
	});

	afterEach(() => {
		closeHiddenNames(host);
		host.remove();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	const lists = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(".sf-kb-more-list"));
	const theList = (): HTMLElement => {
		const all = lists();
		expect(all).toHaveLength(1);
		return all[0] as HTMLElement;
	};

	it("mouse pointerenter on +N opens one list with one name per hidden person", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");

		const list = theList();
		expect(list.parentElement).toBe(host);
		expect(board.contains(list)).toBe(false);
		const items = Array.from(list.children) as HTMLElement[];
		expect(items.map((i) => i.textContent)).toEqual(["Tomas Reed", "Elke", "Captain Vell"]);
		for (const i of items) expect(i.classList.contains("sf-kb-more-item")).toBe(true);
	});

	it("resolved names are links and unresolved names are muted with a tooltip", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		const [tomas, elke, vell] = Array.from(theList().children) as HTMLElement[];

		expect(tomas?.getAttribute("data-sf-link")).toBe("characters/Tomas Reed.md");
		expect(tomas?.getAttribute("role")).toBe("link");
		expect(tomas?.hasAttribute("tabindex")).toBe(false);
		expect(elke?.getAttribute("data-sf-link")).toBe("characters/Elke Stoneway.md");

		expect(vell?.hasAttribute("data-sf-link")).toBe(false);
		expect(vell?.hasAttribute("role")).toBe(false);
		expect(vell?.getAttribute("title")).toBe(UNRESOLVED_TIP);
		expect(vell?.classList.contains("sf-kb-more-item--unresolved")).toBe(true);
		expect(tomas?.classList.contains("sf-kb-more-item--unresolved")).toBe(false);
	});

	it("touch and pen pointers do not open the list", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter", "touch");
		pointer(more, "pointerenter", "pen");
		expect(lists()).toHaveLength(0);
	});

	it("leaving +N and the list closes after the grace", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		pointer(more, "pointerleave");
		vi.advanceTimersByTime(GRACE_MS - 1);
		expect(lists()).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(lists()).toHaveLength(0);

		// Leaving the list itself closes it too.
		pointer(more, "pointerenter");
		const list = theList();
		pointer(more, "pointerleave");
		pointer(list, "pointerenter");
		pointer(list, "pointerleave");
		vi.advanceTimersByTime(GRACE_MS);
		expect(lists()).toHaveLength(0);
	});

	it("moving into the list keeps it open", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		pointer(more, "pointerleave");
		vi.advanceTimersByTime(GRACE_MS / 2);
		pointer(theList(), "pointerenter");
		vi.advanceTimersByTime(GRACE_MS * 4);
		expect(lists()).toHaveLength(1);

		// Back onto +N from the list: still open.
		pointer(theList(), "pointerleave");
		pointer(more, "pointerenter");
		vi.advanceTimersByTime(GRACE_MS * 4);
		expect(lists()).toHaveLength(1);
	});

	it("Escape closes the list and removes its key listener", () => {
		const add = vi.spyOn(document, "addEventListener");
		const remove = vi.spyOn(document, "removeEventListener");
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");

		const keyAdds = add.mock.calls.filter((c) => c[0] === "keydown");
		expect(keyAdds).toHaveLength(1);
		const listener = keyAdds[0]?.[1];

		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		expect(lists()).toHaveLength(1);
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(lists()).toHaveLength(0);
		expect(remove.mock.calls.some((c) => c[0] === "keydown" && c[1] === listener)).toBe(true);
	});

	// The Anvil drew another layout: the +N left the DOM while its list was open.
	it("a detached +N closes its list on the next key", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		more.remove();
		expect(lists()).toHaveLength(1);
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
		expect(lists()).toHaveLength(0);
	});

	it("a detached +N closes its list on the next pointer move", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		more.remove();
		expect(lists()).toHaveLength(1);
		pointer(document.body, "pointermove");
		expect(lists()).toHaveLength(0);
	});

	it("a click on a name closes the list and reaches the host", () => {
		const seen: (string | null)[] = [];
		host.addEventListener("click", (e) => {
			seen.push((e.target as HTMLElement).getAttribute("data-sf-link"));
		});
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		const tomas = theList().querySelector("[data-sf-link]") as HTMLElement;

		tomas.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		expect(seen).toEqual(["characters/Tomas Reed.md"]);
		expect(lists()).toHaveLength(0);
	});

	it("closeHiddenNames removes an open list", () => {
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		expect(lists()).toHaveLength(1);
		closeHiddenNames(host);
		expect(lists()).toHaveLength(0);
		// A stale grace timer after close does nothing harmful.
		vi.advanceTimersByTime(GRACE_MS * 2);
		expect(lists()).toHaveLength(0);
	});

	it("a second open replaces the first", () => {
		const other = board.createSpan({ cls: "sf-kb-card-more", text: "+1" });
		attachHiddenNames(more, HIDDEN, host);
		attachHiddenNames(other, [link("Jonas Kell")], host);
		pointer(more, "pointerenter");
		pointer(other, "pointerenter");
		const list = theList();
		expect(Array.from(list.children).map((c) => c.textContent)).toEqual(["Jonas Kell"]);
	});

	it("no host means no list", () => {
		host.replaceChildren();
		const app = new App();
		const handler = new InteractionHandler(app, host, { onWrite: vi.fn(), onAfter: vi.fn(), debounceMs: 0 });
		try {
			const scene = makeScene([link("A"), link("B"), link("C"), link("D")]);
			renderKanban(host, statusBoard([scene], ["draft"]), "status", { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => ["draft"] }, handler);
			const plus = host.querySelector(".sf-kb-card-more") as HTMLElement;
			expect(plus.textContent).toBe("+1");
			pointer(plus, "pointerenter");
			expect(lists()).toHaveLength(0);
		} finally {
			handler.destroy();
		}
	});

	// jsdom has no layout: each test stubs the +N's rect, the list's size and the anchor window's size.
	describe("placement", () => {
		const WINDOW = { width: 800, height: 600 };
		const LIST = { width: 200, height: 100 };
		const ANCHOR = { width: 20, height: 16 };

		/** Open the list for a +N whose top-left corner is at `at`; read where the list went. */
		function openAt(
			at: { left: number; top: number },
			windowSize: Partial<typeof WINDOW> = {},
			origin: { left: number; top: number } = { left: 0, top: 0 },
		): { top: string; left: string } {
			const win = { ...WINDOW, ...windowSize };
			// The list's rect follows its CSS vars, shifted by a containing block at `origin`
			// (a `contain` ancestor anchors fixed descendants, not the viewport).
			vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
				if (this === more) return new DOMRect(at.left, at.top, ANCHOR.width, ANCHOR.height);
				if (!this.classList.contains("sf-kb-more-list")) return new DOMRect();
				const css = (name: string): number => parseFloat(this.style.getPropertyValue(name)) || 0;
				return new DOMRect(origin.left + css("--sf-kb-more-left"), origin.top + css("--sf-kb-more-top"), LIST.width, LIST.height);
			});
			const listSize = (key: "offsetWidth" | "offsetHeight", value: number): void => {
				vi.spyOn(HTMLElement.prototype, key, "get").mockImplementation(function (this: HTMLElement) {
					return this.classList.contains("sf-kb-more-list") ? value : 0;
				});
			};
			listSize("offsetWidth", LIST.width);
			listSize("offsetHeight", LIST.height);
			const anchorWindow = more.ownerDocument.defaultView;
			if (anchorWindow === null) throw new Error("the +N has no window");
			vi.spyOn(anchorWindow, "innerWidth", "get").mockReturnValue(win.width);
			vi.spyOn(anchorWindow, "innerHeight", "get").mockReturnValue(win.height);

			attachHiddenNames(more, HIDDEN, host);
			pointer(more, "pointerenter");
			const list = theList();
			return {
				top: list.style.getPropertyValue("--sf-kb-more-top"),
				left: list.style.getPropertyValue("--sf-kb-more-left"),
			};
		}

		it("opens 2px under +N, at its left edge, when the list fits below", () => {
			// +N spans 100–116: the list spans 118–218 of a 600px window.
			expect(openAt({ left: 50, top: 100 })).toEqual({ top: "118px", left: "50px" });
		});

		it("still opens below when the list ends exactly at the window bottom", () => {
			// +N spans 482–498: the list spans 500–600.
			expect(openAt({ left: 50, top: 482 }).top).toBe("500px");
		});

		it("flips 2px above +N when the room below is too small", () => {
			// +N spans 540–556: below would end at 658, so the list spans 438–538.
			expect(openAt({ left: 50, top: 540 }).top).toBe("438px");
		});

		it("stays below when the list fits neither below nor above", () => {
			// A 150px window, +N spans 60–76: below would end at 178, above would start at -42.
			expect(openAt({ left: 50, top: 60 }, { height: 150 }).top).toBe("78px");
		});

		it("a +N near the right edge keeps the list inside the window", () => {
			// From 700 the list would end at 900: it moves left until it ends at 800.
			expect(openAt({ left: 700, top: 100 }).left).toBe("600px");
		});

		it("a window narrower than the list pins the list to its left edge", () => {
			expect(openAt({ left: 20, top: 100 }, { width: 150 }).left).toBe("0px");
		});

		describe("inside a containing block that does not start at the viewport origin", () => {
			// Obsidian's workspace leaf uses CSS `contain`, so it — not the viewport — anchors the fixed list.
			const ORIGIN = { left: 344, top: 40 };
			const landing = (at: { left: number; top: number }, windowSize: Partial<typeof WINDOW> = {}): { top: number; left: number } => {
				const css = openAt(at, windowSize, ORIGIN);
				return { top: ORIGIN.top + parseFloat(css.top), left: ORIGIN.left + parseFloat(css.left) };
			};

			it("still lands 2px under +N, at its left edge", () => {
				expect(landing({ left: 400, top: 100 })).toEqual({ top: 118, left: 400 });
			});

			it("still flips above +N when the room below is too small", () => {
				expect(landing({ left: 400, top: 540 }).top).toBe(438);
			});

			it("still clamps against the window, not the containing block", () => {
				expect(landing({ left: 700, top: 100 }).left).toBe(600);
			});
		});
	});
});

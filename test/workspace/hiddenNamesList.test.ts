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
import { kanbanModel, type Link, type SceneRow } from "workspace/workspaceModel";
import { renderKanban } from "workspace/renderKanban";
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
		beat: "", beatName: "", beatPath: "", wordcount: null, subtitle: "",
	};
}

function pointer(el: Element, type: string, pointerType = "mouse"): void {
	el.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: type !== "pointerenter" && type !== "pointerleave" }));
}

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
		// A list whose +N left the DOM (board re-drawn elsewhere) closes on its next key.
		attachHiddenNames(more, HIDDEN, host);
		pointer(more, "pointerenter");
		more.remove();
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
		expect(lists()).toHaveLength(0);
		// ... or on its next pointer move.
		board.appendChild(more);
		pointer(more, "pointerenter");
		more.remove();
		pointer(document.body, "pointermove");
		expect(lists()).toHaveLength(0);
		more = board.createSpan({ cls: "sf-kb-card-more", text: "+3" });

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
			renderKanban(host, kanbanModel([scene], ["draft"]), { app }, handler);
			const plus = host.querySelector(".sf-kb-card-more") as HTMLElement;
			expect(plus.textContent).toBe("+1");
			pointer(plus, "pointerenter");
			expect(lists()).toHaveLength(0);
		} finally {
			handler.destroy();
		}
	});
});

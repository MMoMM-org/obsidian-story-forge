/**
 * layoutPanel.test.ts — spec 021 T3.2 (RED → GREEN)
 *
 * The layout panel (desktop popover, phone sheet): it draws a `PanelModel` with native
 * checkboxes and buttons, calls `PanelActions`, and keeps no state but focus and the
 * open flag. jsdom asserts roles, names, handlers and focus; placement and the sheet
 * look are live-tested (the Obsidian keymap note).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-3.md — T3.2
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, User Interface & UX, ADR-3
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C2a, C2b, C6, C7a, C10b, P3b; P2, P3, P9, P12
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labelLayoutButton, openLayoutPanel, renderLayoutNote, type LayoutPanelHandle, type PanelActions } from "workspace/layoutPanel";
import type { PanelItem, PanelModel } from "workspace/layoutViews";
import { placeFixed } from "workspace/placeFixed";

vi.mock("workspace/placeFixed", async (importOriginal) => {
	const real = await importOriginal<typeof import("workspace/placeFixed")>();
	return { placeFixed: vi.fn(real.placeFixed) };
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const movable = (key: string, count: number, position: number, of: number, over: Partial<PanelItem> = {}): PanelItem => ({
	key, label: key, count, kind: "movable", shown: true, canToggle: true,
	canUp: position > 1, canDown: position < of, position, of, ...over,
});

/** A fixed row; `count` absent as the Board adapter gives "+ New" (mockup C6: empty count cell). */
const fixed = (key: string, label: string, whyNot: string, count?: number): PanelItem => ({
	key, label, ...(count === undefined ? {} : { count }), kind: "fixed", shown: true, canToggle: false, whyNot, canUp: false, canDown: false,
});

const ACT_ITEMS: readonly PanelItem[] = [
	movable("1", 6, 1, 4, { label: "Act 1" }),
	movable("3", 4, 2, 4, { label: "Act 3" }),
	movable("2", 9, 3, 4, { label: "Act 2 · The Failing Light", flag: "unresolved" }),
	movable("4", 2, 4, 4, { label: "Act 4", shown: false }),
	fixed("new", "+ New act", "Keeps creating a group reachable"),
	fixed("none", "No act", "Keeps clearing a field by drag", 0),
];

/** C6: an Act grouping, Act 4 hidden, "+ New act" and "No act" fixed at the end. */
function actModel(items: readonly PanelItem[] = ACT_ITEMS): PanelModel {
	return {
		id: "board|Book|act",
		title: "Board columns",
		noun: { one: "column", many: "columns" },
		items: [...items],
		orderNote: null,
		isDefault: false,
		summary: { hiddenCount: 1, hiddenScenes: 2, allHidden: false },
	};
}

const stage = (key: string, count: number): PanelItem => ({
	key, label: key, count, kind: "movable", shown: true, canToggle: true, canUp: false, canDown: false,
});

/** C2b: Status grouping, nothing customised. */
function statusModel(items?: PanelItem[]): PanelModel {
	return {
		id: "board|Book|status",
		title: "Board columns",
		noun: { one: "column", many: "columns" },
		items: items ?? [stage("idea", 0), stage("outline", 3), stage("draft", 3), fixed("none", "No status", "Keeps clearing a field by drag", 0)],
		orderNote: "The order follows the scene FileClass.",
		isDefault: true,
		summary: { hiddenCount: 0, hiddenScenes: 0, allHidden: false },
	};
}

const without = (...keys: string[]): PanelItem[] => ACT_ITEMS.filter((i) => !keys.includes(i.key));
function itemOf(key: string): PanelItem {
	const item = ACT_ITEMS.find((i) => i.key === key);
	if (item === undefined) throw new Error(`no fixture item ${key}`);
	return item;
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let host: HTMLElement;
let anchor: HTMLButtonElement;
let actions: { toggle: ReturnType<typeof vi.fn>; move: ReturnType<typeof vi.fn>; showAll: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };
let onClosed: ReturnType<typeof vi.fn>;
let handle: LayoutPanelHandle | null;

function open(model: PanelModel = actModel()): LayoutPanelHandle {
	handle?.close(false);
	handle = openLayoutPanel(host, anchor, model, actions as PanelActions, onClosed as () => void);
	return handle;
}

const panel = (): HTMLElement | null => host.querySelector<HTMLElement>(".sf-lp");
function rowOf(key: string): HTMLElement {
	const row = host.querySelector<HTMLElement>(`.sf-lp-row[data-key="${key}"]`);
	if (row === null) throw new Error(`no row ${key}`);
	return row;
}
function checkOf(key: string): HTMLInputElement {
	const input = rowOf(key).querySelector<HTMLInputElement>("input.sf-lp-check");
	if (input === null) throw new Error(`no checkbox in row ${key}`);
	return input;
}
const upOf = (key: string): HTMLButtonElement | null => rowOf(key).querySelector<HTMLButtonElement>("button.sf-lp-up");
const downOf = (key: string): HTMLButtonElement | null => rowOf(key).querySelector<HTMLButtonElement>("button.sf-lp-down");
function button(cls: string): HTMLButtonElement {
	const b = host.querySelector<HTMLButtonElement>(`button.${cls}`);
	if (b === null) throw new Error(`no button .${cls}`);
	return b;
}
/** The text of the elements an ARIA id-list attribute points at. */
const idText = (el: HTMLElement, attr: string): string =>
	(el.getAttribute(attr) ?? "").split(" ").filter(Boolean)
		.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" ");
const describedText = (el: HTMLElement): string => idText(el, "aria-describedby");

function key(target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(e);
	return e;
}

const pointerDown = (el: Element): void => {
	el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
};

beforeEach(() => {
	host = document.body.createDiv({ cls: "sf-host" });
	anchor = host.createDiv({ cls: "sf-ws-kbbar" }).createEl("button", { text: "Columns · 1 hidden" });
	actions = { toggle: vi.fn(), move: vi.fn(), showAll: vi.fn(), reset: vi.fn() };
	onClosed = vi.fn();
	handle = null;
	vi.mocked(placeFixed).mockClear();
});

afterEach(() => {
	handle?.close(false);
	document.body.replaceChildren();
	document.body.removeClass("is-mobile");
});

// ---------------------------------------------------------------------------
// DOM per PanelModel
// ---------------------------------------------------------------------------

describe("layoutPanel — DOM per PanelModel (C2a, C6, P3)", () => {
	it("draws the title, the order note under it, and one row per item", () => {
		open(statusModel());
		const root = panel() as HTMLElement;
		expect(root.querySelector(".sf-lp-title")?.textContent).toBe("Board columns");
		const note = root.querySelector(".sf-lp-order-note");
		expect(note?.textContent).toBe("The order follows the scene FileClass.");
		expect(note?.previousElementSibling?.classList.contains("sf-lp-title")).toBe(true);
		expect([...root.querySelectorAll(".sf-lp-row")].map((r) => r.getAttribute("data-key"))).toEqual(["idea", "outline", "draft", "none"]);
	});

	it("is a labelled, non-modal dialog", () => {
		open();
		const root = panel() as HTMLElement;
		expect(root.getAttribute("role")).toBe("dialog");
		expect(root.hasAttribute("aria-modal")).toBe(false);
		expect(idText(root, "aria-labelledby")).toBe("Board columns");
	});

	it("has no order note when the view can be reordered", () => {
		open();
		expect(panel()?.querySelector(".sf-lp-order-note")).toBeNull();
	});

	it("a row: native checkbox checked when shown, label, count; hidden rows unchecked and marked", () => {
		open();
		expect(checkOf("1").type).toBe("checkbox");
		expect(checkOf("1").checked).toBe(true);
		expect(rowOf("1").querySelector(".sf-lp-label")?.textContent).toBe("Act 1");
		expect(rowOf("1").querySelector(".sf-lp-count")?.textContent).toBe("6");
		expect(checkOf("4").checked).toBe(false);
		expect(rowOf("4").classList.contains("sf-lp-row--hidden")).toBe(true);
		expect(rowOf("1").classList.contains("sf-lp-row--hidden")).toBe(false);
	});

	it("draws the flag with the '· ' prefix, and none on unflagged rows", () => {
		open(actModel(ACT_ITEMS.map((i) => (i.key === "3" ? { ...i, flag: "not in the list" as const } : i))));
		expect(rowOf("2").querySelector(".sf-lp-flag")?.textContent).toBe("· unresolved");
		expect(rowOf("3").querySelector(".sf-lp-flag")?.textContent).toBe("· not in the list");
		expect(rowOf("1").querySelector(".sf-lp-flag")).toBeNull();
	});

	it("draws move buttons only where the item has a position", () => {
		open();
		expect(upOf("1")).not.toBeNull();
		expect(downOf("4")).not.toBeNull();
		expect(upOf("none")).toBeNull();
		expect(downOf("new")).toBeNull();
		open(statusModel());
		expect(upOf("outline")).toBeNull();
		expect(downOf("outline")).toBeNull();
	});

	it("fixed rows are checked and disabled, with the reason line (P3); '+ New' keeps its label", () => {
		open();
		expect(checkOf("new").checked).toBe(true);
		expect(checkOf("new").disabled).toBe(true);
		expect(rowOf("new").querySelector(".sf-lp-label")?.textContent).toBe("+ New act");
		expect(rowOf("new").querySelector(".sf-lp-reason")?.textContent).toBe("Keeps creating a group reachable");
		expect(rowOf("none").querySelector(".sf-lp-reason")?.textContent).toBe("Keeps clearing a field by drag");
		expect(rowOf("1").querySelector(".sf-lp-reason")).toBeNull();
	});

	it("draws the footer, Show all and Reset layout (F6-8, F1-3)", () => {
		open();
		expect(panel()?.querySelector(".sf-lp-footer")?.textContent).toBe("Display only. Your notes are not changed.");
		expect(button("sf-lp-show-all").textContent).toBe("Show all");
		expect(button("sf-lp-reset").textContent).toBe("Reset layout");
		expect(button("sf-lp-reset").getAttribute("aria-disabled")).toBeNull();
		expect(panel()?.querySelector(".sf-lp-nothing")).toBeNull();
	});

	it("a default layout: Reset layout disabled, 'Nothing to reset' shown and named (F1-7)", () => {
		open(statusModel());
		const reset = button("sf-lp-reset");
		expect(reset.getAttribute("aria-disabled")).toBe("true");
		expect(panel()?.querySelector(".sf-lp-nothing")?.textContent).toBe("Nothing to reset");
		expect(describedText(reset)).toBe("Nothing to reset");
		reset.click();
		expect(actions.reset).not.toHaveBeenCalled();
	});

	it("no items: 'Nothing to show' and still the footer (F1-10)", () => {
		open(actModel([]));
		expect(panel()?.querySelector(".sf-lp-empty")?.textContent).toBe("Nothing to show");
		expect(panel()?.querySelectorAll(".sf-lp-row")).toHaveLength(0);
		expect(button("sf-lp-show-all").textContent).toBe("Show all");
	});

	it("uses no role=button divs, no PopoverSuggest and no Menu (ADR-3)", () => {
		open();
		expect(panel()?.querySelectorAll("[role='button']")).toHaveLength(0);
		expect(document.querySelector(".suggestion-container, .menu")).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Accessible names (F10-2, F6-3)
// ---------------------------------------------------------------------------

describe("layoutPanel — names and disabled states (F10-2, F6-3)", () => {
	it("names a checkbox by label, count and state", () => {
		open(statusModel());
		expect(checkOf("draft").getAttribute("aria-label")).toBe("draft, 3 scenes, shown");
		open(actModel());
		expect(checkOf("4").getAttribute("aria-label")).toBe("Act 4, 2 scenes, hidden");
		expect(checkOf("none").getAttribute("aria-label")).toBe("No act, 0 scenes, shown");
	});

	it("names one scene in the singular and keeps the flag in the name", () => {
		open(actModel([movable("p", 1, 1, 1, { label: "Salt Pact", flag: "unresolved" })]));
		expect(checkOf("p").getAttribute("aria-label")).toBe("Salt Pact, unresolved, 1 scene, shown");
	});

	it("a row without a count: empty count cell, name without a count (C6 '+ New act')", () => {
		open();
		expect(rowOf("new").querySelector(".sf-lp-count")?.textContent).toBe("");
		expect(checkOf("new").getAttribute("aria-label")).toBe("+ New act, shown");
		expect(rowOf("none").querySelector(".sf-lp-count")?.textContent).toBe("0");
	});

	it("names the move buttons", () => {
		open();
		expect(upOf("3")?.getAttribute("aria-label")).toBe("Move Act 3 up");
		expect(downOf("3")?.getAttribute("aria-label")).toBe("Move Act 3 down");
	});

	it("gives the disabled reason as aria-describedby text", () => {
		open();
		expect(describedText(checkOf("none"))).toBe("Keeps clearing a field by drag");
		expect(checkOf("1").hasAttribute("aria-describedby")).toBe(false);
	});

	it("the last visible checkbox is a real disabled input with its reason (C7a)", () => {
		const items = statusModel().items.map((i): PanelItem => {
			if (i.key === "draft") return { ...i, canToggle: false, whyNot: "At least one stays visible" };
			return i.kind === "fixed" ? i : { ...i, shown: false };
		});
		open(statusModel(items));
		expect(checkOf("draft").disabled).toBe(true);
		expect(checkOf("draft").checked).toBe(true);
		expect(rowOf("draft").querySelector(".sf-lp-reason")?.textContent).toBe("At least one stays visible");
		expect(describedText(checkOf("draft"))).toBe("At least one stays visible");
	});

	it("end Up/Down are aria-disabled, still focusable, and do nothing", () => {
		open();
		const up = upOf("1") as HTMLButtonElement;
		const down = downOf("4") as HTMLButtonElement;
		for (const b of [up, down]) {
			expect(b.getAttribute("aria-disabled")).toBe("true");
			expect(b.disabled).toBe(false);
			b.focus();
			expect(document.activeElement).toBe(b);
			b.click();
		}
		expect(up.title).toBe("Already first");
		expect(down.title).toBe("Already last");
		expect(actions.move).not.toHaveBeenCalled();
		expect(downOf("1")?.getAttribute("aria-disabled")).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Actions (F1-4, F6-1, F6-2)
// ---------------------------------------------------------------------------

describe("layoutPanel — actions", () => {
	it("a checkbox change calls toggle(key, shown)", () => {
		open();
		checkOf("1").click();
		expect(actions.toggle).toHaveBeenCalledWith("1", false);
		checkOf("4").click();
		expect(actions.toggle).toHaveBeenLastCalledWith("4", true);
	});

	it("Up and Down call move(key, -1 / 1)", () => {
		open();
		upOf("3")?.click();
		expect(actions.move).toHaveBeenCalledWith("3", -1);
		downOf("3")?.click();
		expect(actions.move).toHaveBeenLastCalledWith("3", 1);
	});

	it("Alt+ArrowUp / Alt+ArrowDown on any row control move it, and stop there", () => {
		open();
		const outer = vi.fn();
		host.addEventListener("keydown", outer);
		const e1 = key(checkOf("3"), "ArrowUp", { altKey: true });
		const e2 = key(downOf("2") as HTMLButtonElement, "ArrowDown", { altKey: true });
		expect(actions.move.mock.calls).toEqual([["3", -1], ["2", 1]]);
		expect(e1.defaultPrevented).toBe(true);
		expect(e2.defaultPrevented).toBe(true);
		expect(outer).not.toHaveBeenCalled();
	});

	it("Alt+arrows do nothing past an end, on a fixed row, or without Alt", () => {
		open();
		key(checkOf("1"), "ArrowUp", { altKey: true });
		key(checkOf("4"), "ArrowDown", { altKey: true });
		key(checkOf("none"), "ArrowUp", { altKey: true });
		key(checkOf("3"), "ArrowUp");
		expect(actions.move).not.toHaveBeenCalled();
	});

	it("Show all and Reset layout call theirs; nothing else is called", () => {
		open();
		button("sf-lp-show-all").click();
		button("sf-lp-reset").click();
		expect(actions.showAll).toHaveBeenCalledTimes(1);
		expect(actions.reset).toHaveBeenCalledTimes(1);
		expect(actions.toggle).not.toHaveBeenCalled();
		expect(actions.move).not.toHaveBeenCalled();
		expect(panel()).not.toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Focus (F1-4, F6-1, F10-1)
// ---------------------------------------------------------------------------

describe("layoutPanel — focus", () => {
	it("open moves focus to the first row's checkbox and sets aria-expanded", () => {
		open();
		expect(document.activeElement).toBe(checkOf("1"));
		expect(anchor.getAttribute("aria-expanded")).toBe("true");
	});

	it("with no items, open focuses Show all", () => {
		open(actModel([]));
		expect(document.activeElement).toBe(button("sf-lp-show-all"));
	});

	it("update keeps the panel open and focus on the same control of the same item (moved)", () => {
		const h = open();
		upOf("3")?.focus();
		h.update(actModel([{ ...itemOf("3"), position: 1, canUp: false }, { ...itemOf("1"), position: 2, canUp: true }, ...without("1", "3")]));
		expect(panel()).not.toBeNull();
		expect(rowOf("3").nextElementSibling?.getAttribute("data-key")).toBe("1");
		expect(document.activeElement).toBe(upOf("3"));
		expect(upOf("3")?.getAttribute("aria-disabled")).toBe("true");
	});

	it("update after a toggle keeps focus on that checkbox", () => {
		const h = open();
		checkOf("2").focus();
		h.update(actModel(ACT_ITEMS.map((i) => (i.key === "2" ? { ...i, shown: false } : i))));
		expect(document.activeElement).toBe(checkOf("2"));
		expect(checkOf("2").checked).toBe(false);
	});

	it("update keeps focus on Reset layout", () => {
		const h = open();
		button("sf-lp-reset").focus();
		h.update({ ...actModel(), isDefault: true });
		expect(document.activeElement).toBe(button("sf-lp-reset"));
	});

	it("if the item left, focus goes to the same control of the next row", () => {
		const h = open();
		downOf("3")?.focus();
		h.update(actModel(without("3")));
		expect(document.activeElement).toBe(downOf("2"));
	});

	it("if no later row has that control, focus goes to the previous row", () => {
		const h = open();
		upOf("4")?.focus();
		h.update(actModel(without("4")));
		expect(document.activeElement).toBe(upOf("2"));
	});

	it("if the same control is now disabled, focus goes to the next row's", () => {
		const h = open();
		checkOf("1").focus();
		h.update(actModel(ACT_ITEMS.map((i) => (i.key === "1" ? { ...i, canToggle: false, whyNot: "At least one stays visible" } : i))));
		expect(document.activeElement).toBe(checkOf("3"));
	});

	it("if no row is left, focus goes to the bar button", () => {
		const h = open(actModel([movable("1", 6, 1, 1)]));
		checkOf("1").focus();
		h.update(actModel([]));
		expect(document.activeElement).toBe(anchor);
		expect(panel()).not.toBeNull();
	});

	it("update does not take focus when it was outside the panel", () => {
		const h = open();
		const other = host.createEl("button", { text: "elsewhere" });
		other.focus();
		h.update(actModel());
		expect(document.activeElement).toBe(other);
	});
});

// ---------------------------------------------------------------------------
// Keys and closing (F10-1)
// ---------------------------------------------------------------------------

describe("layoutPanel — keys and closing", () => {
	it("Tab order: rows (checkbox, Up, Down), then Show all, Reset layout; not trapped", () => {
		open(actModel([movable("1", 6, 1, 2, { label: "Act 1" }), movable("3", 4, 2, 2, { label: "Act 3" }), itemOf("none")]));
		const order = [...(panel() as HTMLElement).querySelectorAll<HTMLElement>("input, button")]
			.filter((el) => !(el as HTMLInputElement).disabled)
			.map((el) => el.getAttribute("aria-label") ?? el.textContent);
		expect(order).toEqual([
			"Act 1, 6 scenes, shown", "Move Act 1 up", "Move Act 1 down",
			"Act 3, 4 scenes, shown", "Move Act 3 up", "Move Act 3 down",
			"Show all", "Reset layout",
		]);
		expect(panel()?.querySelectorAll("[tabindex]")).toHaveLength(0);
		expect(key(button("sf-lp-reset"), "Tab").defaultPrevented).toBe(false);
		expect(panel()).not.toBeNull();
	});

	it("Esc closes, calls onClosed, focuses the bar button and stops propagation", () => {
		open();
		const outer = vi.fn();
		host.addEventListener("keydown", outer);
		const e = key(upOf("3") as HTMLButtonElement, "Escape");
		expect(panel()).toBeNull();
		expect(onClosed).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(anchor);
		expect(anchor.getAttribute("aria-expanded")).toBe("false");
		expect(e.defaultPrevented).toBe(true);
		expect(outer).not.toHaveBeenCalled();
	});

	it("a click outside closes without moving focus; clicks inside or on the bar button do not", () => {
		open();
		pointerDown(panel()?.querySelector(".sf-lp-title") as Element);
		pointerDown(anchor);
		expect(panel()).not.toBeNull();
		pointerDown(host.createDiv({ cls: "sf-kb-board" }));
		expect(panel()).toBeNull();
		expect(onClosed).toHaveBeenCalledTimes(1);
		expect(document.activeElement).not.toBe(anchor);
	});

	it("close(true) returns focus, close(false) does not; either closes once and cleans up", () => {
		open().close(true);
		expect(document.activeElement).toBe(anchor);
		anchor.blur();
		const h = open();
		h.close(false);
		h.close(true);
		expect(document.activeElement).not.toBe(anchor);
		expect(onClosed).toHaveBeenCalledTimes(2);
		pointerDown(host.createDiv());
		key(host, "Escape");
		expect(onClosed).toHaveBeenCalledTimes(2);
	});

	it("close removes the document listener it added", () => {
		const add = vi.spyOn(document, "addEventListener");
		const remove = vi.spyOn(document, "removeEventListener");
		open().close(false);
		const added = add.mock.calls.filter(([type]) => type === "pointerdown");
		expect(added).toHaveLength(1);
		expect(remove.mock.calls).toContainEqual(added[0]);
		add.mockRestore();
		remove.mockRestore();
	});

	it("carries the model id on the handle", () => {
		expect(open().id).toBe("board|Book|act");
	});
});

// ---------------------------------------------------------------------------
// Placement and the phone sheet (F10-4, P9)
// ---------------------------------------------------------------------------

describe("layoutPanel — placement and sheet", () => {
	it("desktop: a popover placed under the bar button with placeFixed", () => {
		open();
		const root = panel() as HTMLElement;
		expect(root.classList.contains("sf-lp--sheet")).toBe(false);
		expect(host.querySelector(".sf-lp-scrim")).toBeNull();
		expect(placeFixed).toHaveBeenCalledWith(root, anchor, window);
	});

	it("is-mobile: a sheet with a scrim, not measured", () => {
		document.body.addClass("is-mobile");
		open();
		expect(panel()?.classList.contains("sf-lp--sheet")).toBe(true);
		expect(host.querySelector(".sf-lp-scrim")).not.toBeNull();
		expect(placeFixed).not.toHaveBeenCalled();
	});

	it("a scrim tap closes the sheet without moving focus (P9)", () => {
		document.body.addClass("is-mobile");
		open();
		const scrim = host.querySelector<HTMLElement>(".sf-lp-scrim") as HTMLElement;
		// The tap's pointerdown must not close it: the click would then land on the board below.
		pointerDown(scrim);
		expect(panel()).not.toBeNull();
		scrim.click();
		expect(panel()).toBeNull();
		expect(host.querySelector(".sf-lp-scrim")).toBeNull();
		expect(onClosed).toHaveBeenCalledTimes(1);
		expect(document.activeElement).not.toBe(anchor);
	});

	it("Esc on the sheet returns focus to the bar button (F10-1)", () => {
		document.body.addClass("is-mobile");
		open();
		key(checkOf("1"), "Escape");
		expect(panel()).toBeNull();
		expect(host.querySelector(".sf-lp-scrim")).toBeNull();
		expect(document.activeElement).toBe(anchor);
	});
});

// ---------------------------------------------------------------------------
// Bar button and the note line
// ---------------------------------------------------------------------------

describe("labelLayoutButton", () => {
	it("sets text and aria-label from buttonText, and aria-expanded", () => {
		labelLayoutButton(anchor, "board", 2, false);
		expect(anchor.textContent).toBe("Columns · 2 hidden");
		expect(anchor.getAttribute("aria-label")).toBe("Columns, 2 hidden");
		expect(anchor.getAttribute("aria-expanded")).toBe("false");
		labelLayoutButton(anchor, "plotlines", 0, true);
		expect(anchor.textContent).toBe("Groups");
		expect(anchor.getAttribute("aria-label")).toBe("Groups");
		expect(anchor.getAttribute("aria-expanded")).toBe("true");
	});
});

describe("renderLayoutNote", () => {
	it("draws one line with the text and a native button that calls onAction", () => {
		const onAction = vi.fn();
		const el = renderLayoutNote(host, "2 scenes only in hidden groups", "Groups…", onAction);
		expect(el.parentElement).toBe(host);
		expect(el.querySelector(".sf-lp-note-text")?.textContent).toBe("2 scenes only in hidden groups");
		expect(el.querySelectorAll("button")).toHaveLength(1);
		const b = el.querySelector("button") as HTMLButtonElement;
		expect(b.textContent).toBe("Groups…");
		b.click();
		expect(onAction).toHaveBeenCalledTimes(1);
	});
});

/**
 * chipEditor.test.ts — T3.1 (spec 017-relation-editing, Phase 3).
 *
 * The shared chip row: chips with ×, an add box, a cap, the unresolved look and
 * the two link seams. It reports the whole list on every change and never writes
 * (ADR-2). The Anvil-level chip tests in `fieldControls.test.ts` and
 * `chipLinks.test.ts` stay where they are and run through the thin adapters.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-2
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F3 AC-1..AC-4, F4 AC-1..AC-3
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K5, K6; P4
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { PENDING_CHIP_CLASS, renderChipEditor, type ChipEditorHandle, type ChipEditorOptions, type SuggestContext } from "editor/chipEditor";
import { CHIP_ADD_ATTR, CHIP_INPUT_ATTR, CHIP_REMOVE_ATTR } from "editor/fieldControls";
import { attachLinkSuggest, type LinkSuggestOptions } from "links/linkSuggest";
import { App } from "../__mocks__/obsidian";

const mounted: HTMLElement[] = [];
afterEach(() => {
	while (mounted.length > 0) mounted.pop()?.remove();
});

interface Mounted {
	readonly host: HTMLElement;
	readonly changes: (readonly string[])[];
	readonly handle: ChipEditorHandle;
	values(): readonly string[];
}

function mount(initial: readonly string[], opts: Partial<ChipEditorOptions> = {}): Mounted {
	const host = document.createElement("div");
	host.setAttribute("tabindex", "-1");
	document.body.appendChild(host);
	mounted.push(host);
	const changes: (readonly string[])[] = [];
	const handle = renderChipEditor(host, initial, {
		label: "allies",
		link: true,
		...opts,
		onChange: (values) => { changes.push(values); opts.onChange?.(values); },
	});
	return { host, changes, handle, values: () => handle.values() };
}

const labels = (host: HTMLElement): string[] =>
	Array.from(host.querySelectorAll<HTMLElement>(".sf-ed-chip-label")).map((l) => l.textContent ?? "");
const chips = (host: HTMLElement): HTMLElement[] => Array.from(host.querySelectorAll<HTMLElement>(".sf-ed-chip"));
const removes = (host: HTMLElement): HTMLElement[] => Array.from(host.querySelectorAll<HTMLElement>(`[${CHIP_REMOVE_ATTR}]`));
const addButton = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>(`[${CHIP_ADD_ATTR}]`);
const entry = (host: HTMLElement): HTMLInputElement | null => host.querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`);

function click(el: Element | null | undefined): void {
	if (!el) throw new Error("no element to click");
	el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function press(el: Element | null | undefined, key: string): void {
	if (!el) throw new Error("no element to press");
	// Cancelable, as a real key press is: a handler's preventDefault must be observable.
	el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function openAndType(host: HTMLElement, text: string): HTMLInputElement {
	click(addButton(host));
	const box = entry(host);
	if (!box) throw new Error("no entry box");
	box.value = text;
	box.dispatchEvent(new Event("input", { bubbles: true }));
	return box;
}

/** A fake `attachSuggest` that records each call; the test drives its callbacks. */
function fakeSuggest(): { attachSuggest: NonNullable<ChipEditorOptions["attachSuggest"]>; calls: { input: HTMLInputElement; ctx: SuggestContext }[] } {
	const calls: { input: HTMLInputElement; ctx: SuggestContext }[] = [];
	return { attachSuggest: (input, ctx) => { calls.push({ input, ctx }); }, calls };
}

describe("chipEditor — chips and remove", () => {
	it("renders one chip per value, each with a ×", () => {
		const c = mount(["[[Tobias Ferro]]", "[[Elke Stoneway]]"]);
		expect(labels(c.host)).toEqual(["Tobias Ferro", "Elke Stoneway"]);
		expect(removes(c.host)).toHaveLength(2);
		expect(chips(c.host).every((chip) => chip.querySelector(`[${CHIP_REMOVE_ATTR}]`) !== null)).toBe(true);
	});

	it("names the chip row with the field label as a group", () => {
		const c = mount([], { label: "allies" });
		const row = c.host.querySelector(".sf-ed-chips");
		expect(row?.getAttribute("role")).toBe("group");
		expect(row?.getAttribute("aria-label")).toBe("allies");
	});

	it("× reports the list minus that item and moves focus to the host", () => {
		const c = mount(["[[Tobias Ferro]]", "[[Elke Stoneway]]"]);
		removes(c.host)[0]?.focus();
		press(removes(c.host)[0], "Enter");
		expect(c.changes).toEqual([["[[Elke Stoneway]]"]]);
		expect(c.values()).toEqual(["[[Elke Stoneway]]"]);
		expect(document.activeElement).toBe(c.host);
	});

	it("passes untouched items verbatim — an aliased link survives a remove of another item (F4)", () => {
		const c = mount(["[[Mara Stoneway|Mara]]", "[[Jonas Kell]]"]);
		click(removes(c.host)[1]);
		expect(c.changes.at(-1)).toEqual(["[[Mara Stoneway|Mara]]"]);
	});

	it("labels with wikilinkLabel and marks the link with wikilinkTarget (K6)", () => {
		const c = mount(["[[Mara Stoneway|Mara]]", "[[Tobias Ferro#Youth]]"]);
		expect(labels(c.host)).toEqual(["Mara", "Tobias Ferro"]);
		const targets = Array.from(c.host.querySelectorAll(".sf-ed-chip-label")).map((l) => l.getAttribute("data-sf-link"));
		expect(targets).toEqual(["Mara Stoneway", "Tobias Ferro"]);
	});

	it("names the × after the alias of an aliased chip", () => {
		const c = mount(["[[Mara Stoneway|Mara]]"]);
		expect(removes(c.host)[0]?.getAttribute("aria-label")).toBe("Remove Mara");
	});

	it("draws a plain-text item in a link row as a plain chip and writes it back verbatim", () => {
		const c = mount(["Mara Stoneway", "[[Jonas Kell]]"], { resolves: () => false });
		const plain = c.host.querySelectorAll<HTMLElement>(".sf-ed-chip-label")[0];
		expect(plain?.textContent).toBe("Mara Stoneway");
		expect(plain?.hasAttribute("data-sf-link")).toBe(false);
		expect(chips(c.host)[0]?.classList.contains("sf-ed-chip--unresolved")).toBe(false);
		click(removes(c.host)[1]);
		expect(c.changes.at(-1)).toEqual(["Mara Stoneway"]);
	});
});

describe("chipEditor — max", () => {
	it("max 1 hides add while filled and shows it again after ×", () => {
		const c = mount(["[[Wardens of Moonharbor]]"], { max: 1 });
		expect(addButton(c.host)).toBeNull();
		click(removes(c.host)[0]);
		expect(c.changes).toEqual([[]]);
		expect(addButton(c.host)).not.toBeNull();
	});
});

describe("chipEditor — add without seams (today's chips)", () => {
	it("opens one entry box at a time", () => {
		const c = mount([]);
		click(addButton(c.host));
		click(addButton(c.host));
		expect(c.host.querySelectorAll(`[${CHIP_INPUT_ATTR}]`)).toHaveLength(1);
		expect(document.activeElement).toBe(entry(c.host));
	});

	it("Enter adds toWikilink(text) in a link row", () => {
		const c = mount(["[[Tobias Ferro]]"]);
		press(openAndType(c.host, "Elke Stoneway"), "Enter");
		expect(c.changes).toEqual([["[[Tobias Ferro]]", "[[Elke Stoneway]]"]]);
		expect(labels(c.host)).toEqual(["Tobias Ferro", "Elke Stoneway"]);
	});

	it("Enter adds the typed text in a free row", () => {
		const c = mount([], { link: false });
		press(openAndType(c.host, "shortblade"), "Enter");
		expect(c.changes).toEqual([["shortblade"]]);
	});

	it("ignores a blank entry", () => {
		const c = mount([]);
		press(openAndType(c.host, "   "), "Enter");
		expect(c.changes).toEqual([]);
		expect(labels(c.host)).toEqual([]);
	});

	it("Escape removes the box and adds nothing", () => {
		const c = mount([]);
		press(openAndType(c.host, "Elke"), "Escape");
		expect(entry(c.host)).toBeNull();
		expect(c.changes).toEqual([]);
	});

	it("Escape hands focus back to the add affordance, not to <body>", () => {
		const c = mount([]);
		press(openAndType(c.host, "Elke"), "Escape");
		expect(document.activeElement).toBe(addButton(c.host));
	});

	it("the Escape that drops the box is default-prevented, so Obsidian's workspace leaves focus alone", () => {
		const c = mount([]);
		const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
		openAndType(c.host, "Elke").dispatchEvent(escape);
		expect(entry(c.host)).toBeNull();
		expect(escape.defaultPrevented).toBe(true);
	});

	it("draws every link chip as resolved when no resolves seam is given", () => {
		const c = mount(["[[Nobody Yet]]"]);
		expect(chips(c.host)[0]?.classList.contains("sf-ed-chip--unresolved")).toBe(false);
		expect(c.host.querySelector(".sf-ed-chip-label")?.getAttribute("data-sf-link")).toBe("Nobody Yet");
	});
});

describe("chipEditor — unresolved look (P4, K5)", () => {
	it("a link that does not resolve gets the unresolved class, no link marker and the tooltip", () => {
		const resolves = vi.fn((raw: string) => raw === "[[Mara Stoneway]]");
		const c = mount(["[[Mara Stoneway]]", "[[Captain Vell]]"], { resolves });
		const [resolved, unresolved] = chips(c.host);
		expect(resolved?.classList.contains("sf-ed-chip--unresolved")).toBe(false);
		expect(unresolved?.classList.contains("sf-ed-chip--unresolved")).toBe(true);
		const label = unresolved?.querySelector(".sf-ed-chip-label");
		expect(label?.hasAttribute("data-sf-link")).toBe(false);
		expect(label?.getAttribute("role")).toBeNull();
		expect(unresolved?.getAttribute("title")).toBe("No note with this name yet");
		expect(unresolved?.querySelector(".sf-sr-only")?.textContent).toBe("Unresolved");
		expect(label?.textContent).toBe("Captain Vell");
		expect(resolves).toHaveBeenCalledWith("[[Captain Vell]]");
	});

	it("asks resolves again on the next draw: a note created since shows as a normal link (F3 AC-3)", () => {
		let created = false;
		const c = mount(["[[Captain Vell]]"], { resolves: (raw) => created || raw !== "[[Captain Vell]]" });
		expect(chips(c.host)[0]?.classList.contains("sf-ed-chip--unresolved")).toBe(true);
		created = true;
		openAndType(c.host, "Mara Stoneway");
		press(entry(c.host), "Enter");
		expect(chips(c.host).map((chip) => chip.classList.contains("sf-ed-chip--unresolved"))).toEqual([false, false]);
		expect(chips(c.host)[0]?.querySelector(".sf-ed-chip-label")?.hasAttribute("data-sf-link")).toBe(true);
	});

	it("does not ask resolves about a free row", () => {
		const resolves = vi.fn(() => false);
		const c = mount(["shortblade"], { link: false, resolves });
		expect(resolves).not.toHaveBeenCalled();
		expect(chips(c.host)[0]?.classList.contains("sf-ed-chip--unresolved")).toBe(false);
	});
});

describe("chipEditor — pending look (K3)", () => {
	const pendingOf = (host: HTMLElement): boolean[] => chips(host).map((c) => c.classList.contains(PENDING_CHIP_CLASS));

	it("draws a chip the pending seam names with the pending class, the others without", () => {
		const c = mount(["[[Mara Stoneway]]", "[[Tobias Ferro]]"], { pending: (raw) => raw === "[[Tobias Ferro]]" });
		expect(pendingOf(c.host)).toEqual([false, true]);
	});

	it("asks the seam again on every redraw, with the occurrence of a repeated value", () => {
		const asked: [string, number][] = [];
		const c = mount(["[[Mara Stoneway]]"], { pending: (raw, occurrence) => { asked.push([raw, occurrence]); return occurrence > 0; } });
		click(addButton(c.host));
		entry(c.host)!.value = "Mara Stoneway";
		press(entry(c.host), "Enter");
		expect(pendingOf(c.host)).toEqual([false, true]);
		expect(asked.slice(-2)).toEqual([["[[Mara Stoneway]]", 0], ["[[Mara Stoneway]]", 1]]);
	});

	it("refreshPending re-asks the seam without redrawing the row", () => {
		let saved = false;
		const c = mount(["[[Tobias Ferro]]"], { pending: () => saved === false });
		click(addButton(c.host));
		const box = entry(c.host);
		expect(pendingOf(c.host)).toEqual([true]);
		saved = true;
		c.handle.refreshPending();
		expect(pendingOf(c.host)).toEqual([false]);
		expect(entry(c.host)).toBe(box);
	});

	it("without the seam no chip is pending", () => {
		const c = mount(["[[Mara Stoneway]]"]);
		c.handle.refreshPending();
		expect(pendingOf(c.host)).toEqual([false]);
	});
});

describe("chipEditor — attachSuggest seam", () => {
	it("is called on the entry box with targets, held and the callbacks", () => {
		const s = fakeSuggest();
		const c = mount(["[[Mara Stoneway]]"], { targets: ["character"], attachSuggest: s.attachSuggest });
		click(addButton(c.host));
		expect(s.calls).toHaveLength(1);
		expect(s.calls[0]?.input).toBe(entry(c.host));
		expect(s.calls[0]?.ctx.targets).toEqual(["character"]);
		expect(s.calls[0]?.ctx.held()).toEqual(["[[Mara Stoneway]]"]);
	});

	it("onPick(link) adds the link verbatim", () => {
		const s = fakeSuggest();
		const c = mount(["[[Mara Stoneway]]"], { attachSuggest: s.attachSuggest });
		click(addButton(c.host));
		s.calls[0]?.ctx.onPick("[[Tobias Ferro|Tobias]]");
		expect(c.changes).toEqual([["[[Mara Stoneway]]", "[[Tobias Ferro|Tobias]]"]]);
		expect(entry(c.host)).toBeNull();
	});

	it("held() reflects the current list after a change", () => {
		const s = fakeSuggest();
		const c = mount(["[[Mara Stoneway]]", "[[Jonas Kell]]"], { attachSuggest: s.attachSuggest });
		click(removes(c.host)[0]);
		click(addButton(c.host));
		expect(s.calls[0]?.ctx.held()).toEqual(["[[Jonas Kell]]"]);
	});

	it("onTyped(text) adds toWikilink(text) in a link row and the text in a free row", () => {
		const s = fakeSuggest();
		const link = mount([], { attachSuggest: s.attachSuggest });
		click(addButton(link.host));
		s.calls[0]?.ctx.onTyped("Captain Vell");
		expect(link.changes).toEqual([["[[Captain Vell]]"]]);

		const free = mount([], { link: false, attachSuggest: s.attachSuggest });
		click(addButton(free.host));
		s.calls[1]?.ctx.onTyped("shortblade");
		expect(free.changes).toEqual([["shortblade"]]);
	});

	it("the suggest is the single owner of Enter: the box adds nothing on Enter itself", () => {
		const s = fakeSuggest();
		const c = mount([], { attachSuggest: s.attachSuggest });
		const box = openAndType(c.host, "Elke Stoneway");
		press(box, "Enter");
		// The fake seam took no action, so nothing may have been added.
		expect(c.changes).toEqual([]);
		expect(entry(c.host)).toBe(box);
		// The suggest reports the typed text exactly once → one add.
		s.calls[0]?.ctx.onTyped("Elke Stoneway");
		expect(c.changes).toEqual([["[[Elke Stoneway]]"]]);
	});

	it("the suggest owns Escape: the box stays until onCancel", () => {
		const s = fakeSuggest();
		const c = mount([], { attachSuggest: s.attachSuggest });
		const box = openAndType(c.host, "Elke");
		press(box, "Escape");
		expect(entry(c.host)).toBe(box);
		s.calls[0]?.ctx.onCancel();
		expect(entry(c.host)).toBeNull();
		expect(c.changes).toEqual([]);
	});

	// Live run 2026-12-15 (T5.4): after the second Escape the box was gone but focus was not on the
	// add affordance — Obsidian's Workspace keeps a bubbling `keydown` listener on the window that,
	// for an Escape nobody `preventDefault`ed, focuses the most recent note leaf (Obsidian 1.15.0).
	// Modelled here as that listener, with the real link popover on the box.
	it("two Escapes through the real popover leave focus on the add affordance, not in the note", () => {
		const note = document.body.createEl("textarea");
		mounted.push(note);
		const workspaceEscape = (e: KeyboardEvent): void => { if (!e.defaultPrevented && e.key === "Escape") note.focus(); };
		window.addEventListener("keydown", workspaceEscape);
		try {
			const source = { candidates: () => [], linkTo: () => "", resolves: () => true };
			const c = mount([], { attachSuggest: (input, ctx) => attachLinkSuggest(new App() as never, input, { ...ctx, source, sourcePath: "Scene.md" }) });
			const box = openAndType(c.host, "To");
			expect(document.querySelector(".suggestion-container")).not.toBeNull();
			press(box, "Escape");
			expect(entry(c.host)).toBe(box);
			expect(document.activeElement).toBe(box);
			press(box, "Escape");
			expect(entry(c.host)).toBeNull();
			expect(document.activeElement).toBe(addButton(c.host));
		} finally {
			window.removeEventListener("keydown", workspaceEscape);
		}
	});

	it("onCancel hands focus back to the add affordance, not to <body>", () => {
		const s = fakeSuggest();
		const c = mount([], { attachSuggest: s.attachSuggest });
		openAndType(c.host, "Elke");
		s.calls[0]?.ctx.onCancel();
		expect(document.activeElement).toBe(addButton(c.host));
	});

	it("hands a context that fits attachLinkSuggest's options unchanged", () => {
		const s = fakeSuggest();
		const c = mount([], { attachSuggest: s.attachSuggest });
		click(addButton(c.host));
		// Compile-time: a host passes the context straight through (T3.2).
		const passed: Pick<LinkSuggestOptions, keyof SuggestContext> = s.calls[0]!.ctx;
		expect(passed.held()).toEqual([]);
	});

	it("a callback from a box that is gone adds nothing", () => {
		const s = fakeSuggest();
		const c = mount([], { attachSuggest: s.attachSuggest });
		click(addButton(c.host));
		const ctx = s.calls[0]?.ctx;
		ctx?.onCancel();
		ctx?.onTyped("late");
		ctx?.onPick("[[Late]]");
		expect(c.changes).toEqual([]);
	});
});

describe("chipEditor — new values under an open entry box (#102)", () => {
	it("setValues shows the new chips and keeps the open box, its text and its focus", () => {
		const m = mount(["[[Mara Stoneway]]"]);
		click(addButton(m.host));
		const box = entry(m.host)!;
		box.value = "Tob";

		m.handle.setValues(["[[Jonas Kell]]", "[[Elke Stoneway]]"]);

		expect(labels(m.host)).toEqual(["Jonas Kell", "Elke Stoneway"]);
		expect(entry(m.host)).toBe(box);
		expect(m.handle.entryText()).toBe("Tob");
		expect(document.activeElement).toBe(box);
		expect(m.changes).toEqual([]);
	});

	it("setValues that fills a single link drops the box: the row offers no second link", () => {
		const m = mount([], { max: 1 });
		click(addButton(m.host));
		entry(m.host)!.value = "Tob";

		m.handle.setValues(["[[Jonas Kell]]"]);

		expect(entry(m.host)).toBeNull();
		expect(addButton(m.host)).toBeNull();
		expect(m.handle.entryText()).toBe("");
		expect(document.activeElement).toBe(m.host);
	});

	it("reports a box closed without adding: Escape, or Enter on no text", () => {
		const closed = vi.fn();
		const m = mount([], { onEntryClosed: closed });
		click(addButton(m.host));
		press(entry(m.host), "Escape");
		click(addButton(m.host));
		press(entry(m.host), "Enter");

		expect(closed).toHaveBeenCalledTimes(2);
		expect(m.changes).toEqual([]);
	});
});

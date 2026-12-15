/**
 * T2.2 — the link suggestion popover with the shared Enter rule (spec 017 ADR-4, P1, P2;
 * mockups K2, K5, K9). The mock's `AbstractInputSuggest` is driven through `_byInput` and `_suggest()`;
 * the candidate source is a fake, so only the popover's own rules are under test here.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { AbstractInputSuggest, App, createMockTFile } from "../__mocks__/obsidian";
import type { TFile } from "obsidian";
import { attachLinkSuggest, type LinkSuggestion } from "../../src/links/linkSuggest";

const SOURCE_PATH = "Story/Scenes/Scene 5.md";
const file = (basename: string, folder = "Story/Characters"): TFile =>
	createMockTFile({ path: `${folder}/${basename}.md`, name: `${basename}.md`, basename, extension: "md" }) as unknown as TFile;
const TOBIAS = file("Tobias Ferro");
const TOMAS = file("Tomas Vell");
const LETTER = file("The Salt Letter", "Story/Objects");

function setup(opts: { targets?: readonly string[]; files?: TFile[]; held?: readonly string[]; kinds?: Record<string, string> } = {}) {
	const input = document.body.createEl("input");
	const source = {
		candidates: vi.fn((_q: string, _t: readonly string[] | undefined, _h: readonly string[], _s: string) => opts.files ?? [TOBIAS, TOMAS]),
		linkTo: vi.fn((f: TFile, _s: string) => `[[${f.basename}]]`),
		resolves: vi.fn(() => true),
	};
	const onPick = vi.fn();
	const onTyped = vi.fn();
	const onCancel = vi.fn();
	attachLinkSuggest(new App() as never, input, {
		source,
		...(opts.targets ? { targets: opts.targets } : {}),
		held: () => opts.held ?? [],
		sourcePath: SOURCE_PATH,
		onPick,
		onTyped,
		onCancel,
		kindOf: (f) => opts.kinds?.[f.basename] ?? null,
	});
	const suggest = AbstractInputSuggest._byInput.get(input) as unknown as AbstractInputSuggest<LinkSuggestion> & {
		renderSuggestion(v: LinkSuggestion, el: HTMLElement): void;
	};
	return { input, source, onPick, onTyped, onCancel, suggest };
}

const type = (input: HTMLInputElement, text: string): void => {
	input.value = text;
	input.dispatchEvent(new Event("input", { bubbles: true }));
};
const key = (input: HTMLInputElement, k: string): KeyboardEvent => {
	const evt = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
	input.dispatchEvent(evt);
	return evt;
};
const enter = (): KeyboardEvent => new KeyboardEvent("keydown", { key: "Enter" });
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

afterEach(() => { document.body.innerHTML = ""; AbstractInputSuggest._byInput.clear(); });

describe("link suggestions (K2)", () => {
	it("asks the source with the typed text, the field's targets, the held links and the note's path", async () => {
		const { input, source, suggest } = setup({ targets: ["character"], held: ["[[Mara Stoneway]]"] });
		type(input, "to");
		expect(await suggest._suggest()).toEqual([TOBIAS, TOMAS]);
		expect(source.candidates).toHaveBeenCalledWith("to", ["character"], ["[[Mara Stoneway]]"], SOURCE_PATH);
	});

	it("shows the basename of each suggestion", () => {
		const { suggest } = setup({ targets: ["character"] });
		const el = document.body.createDiv();
		suggest.renderSuggestion(TOBIAS, el);
		expect(el.textContent).toBe("Tobias Ferro");
	});
});

describe("the Enter rule (ADR-4)", () => {
	it("Enter on a merely highlighted suggestion adds the typed text, not the suggestion (F3)", () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		suggest.selectSuggestion(TOBIAS, enter());
		expect(onTyped).toHaveBeenCalledWith("to");
		expect(onPick).not.toHaveBeenCalled();
		expect(suggest.close).toHaveBeenCalled();
	});

	it("↓ then Enter takes the suggestion as [[link]] from the source", () => {
		const { input, suggest, source, onPick, onTyped } = setup();
		type(input, "to");
		key(input, "ArrowDown");
		suggest.selectSuggestion(TOBIAS, enter());
		expect(source.linkTo).toHaveBeenCalledWith(TOBIAS, SOURCE_PATH);
		expect(onPick).toHaveBeenCalledWith("[[Tobias Ferro]]");
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("a click or tap always takes the suggestion", () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		suggest.selectSuggestion(TOMAS, new MouseEvent("click"));
		expect(onPick).toHaveBeenCalledWith("[[Tomas Vell]]");
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("typing after ↓ forgets the arrow, so Enter adds the typed text again", () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		key(input, "ArrowDown");
		type(input, "tob");
		suggest.selectSuggestion(TOBIAS, enter());
		expect(onTyped).toHaveBeenCalledWith("tob");
		expect(onPick).not.toHaveBeenCalled();
	});

	it("a pick uses up the arrow: the next Enter without ↑/↓ adds typed text", () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		key(input, "ArrowUp");
		suggest.selectSuggestion(TOBIAS, enter());
		suggest.selectSuggestion(TOMAS, enter());
		expect(onPick).toHaveBeenCalledTimes(1);
		expect(onTyped).toHaveBeenCalledWith("to");
	});

	it("Enter with the popover closed (nothing listed) adds the typed text from the box itself", async () => {
		const { input, onTyped } = setup({ files: [] });
		type(input, "Captain Vell");
		key(input, "Enter");
		await flush();
		expect(onTyped).toHaveBeenCalledTimes(1);
		expect(onTyped).toHaveBeenCalledWith("Captain Vell");
	});

	it("an Enter the popover took is not added a second time by the box", async () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		const evt = key(input, "Enter");
		suggest.selectSuggestion(TOBIAS, evt);
		await flush();
		expect(onTyped).toHaveBeenCalledTimes(1);
		key(input, "ArrowDown");
		const picked = key(input, "Enter");
		suggest.selectSuggestion(TOBIAS, picked);
		await flush();
		expect(onPick).toHaveBeenCalledTimes(1);
		expect(onTyped).toHaveBeenCalledTimes(1);
	});

	it("an Enter the popover took before the box saw it is added exactly once", async () => {
		const { input, suggest, onPick, onTyped } = setup();
		type(input, "to");
		key(input, "ArrowDown");
		const evt = enter();
		suggest.selectSuggestion(TOBIAS, evt);
		input.dispatchEvent(evt);
		await flush();
		expect(onPick).toHaveBeenCalledTimes(1);
		expect(onPick).toHaveBeenCalledWith("[[Tobias Ferro]]");
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("blank typed text adds nothing", async () => {
		const { input, suggest, onTyped } = setup({ files: [] });
		type(input, "   ");
		key(input, "Enter");
		await flush();
		suggest.selectSuggestion(TOBIAS, enter());
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("Escape closes the popover", () => {
		const { input, suggest } = setup();
		type(input, "to");
		key(input, "Escape");
		expect(suggest.close).toHaveBeenCalled();
	});
});

// Live run 2026-12-15 (T5.4, trusted keys): Obsidian's keymap takes ↑/↓/Enter/Escape for an open
// popover in a window capture listener and stops them there, so the box's own keydown never sees
// them. These tests focus the box and type, so the mock's popover opens and routes keys that way.
describe("keys through Obsidian's keymap, popover open (live T5.4)", () => {
	const focusAndType = (input: HTMLInputElement, text: string): void => {
		input.focus();
		type(input, text);
	};
	const listed = (): string[] => [...document.querySelectorAll(".suggestion-item")].map((el) => el.textContent ?? "");

	it("the popover opens on typing, first suggestion highlighted", () => {
		const { input } = setup();
		focusAndType(input, "to");
		expect(listed()).toEqual(["Tobias Ferro", "Tomas Vell"]);
		expect(document.querySelector(".suggestion-item.is-selected")?.textContent).toBe("Tobias Ferro");
	});

	it("↓ then Enter takes the highlighted suggestion, once", async () => {
		const { input, onPick, onTyped } = setup();
		focusAndType(input, "to");
		key(input, "ArrowDown");
		key(input, "Enter");
		await flush();
		expect(onPick).toHaveBeenCalledTimes(1);
		expect(onPick).toHaveBeenCalledWith("[[Tomas Vell]]");
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("↓ ↑ then Enter takes the first suggestion: any arrow counts, not where it lands", async () => {
		const { input, onPick, onTyped } = setup();
		focusAndType(input, "to");
		key(input, "ArrowDown");
		key(input, "ArrowUp");
		key(input, "Enter");
		await flush();
		expect(onPick).toHaveBeenCalledWith("[[Tobias Ferro]]");
		expect(onTyped).not.toHaveBeenCalled();
	});

	it("Enter without ↑/↓ adds the typed text, once", async () => {
		const { input, onPick, onTyped } = setup();
		focusAndType(input, "to");
		key(input, "Enter");
		await flush();
		expect(onTyped).toHaveBeenCalledTimes(1);
		expect(onTyped).toHaveBeenCalledWith("to");
		expect(onPick).not.toHaveBeenCalled();
	});

	it("typing after ↓ forgets the arrow: Enter adds the typed text", async () => {
		const { input, onPick, onTyped } = setup();
		focusAndType(input, "to");
		key(input, "ArrowDown");
		type(input, "tob");
		key(input, "Enter");
		await flush();
		expect(onTyped).toHaveBeenCalledWith("tob");
		expect(onPick).not.toHaveBeenCalled();
	});
});

describe("Escape: popover first, then the box (spec 017 T3.1)", () => {
	// The first Escape is the open popover's (Obsidian's keymap closes it and stops the key); only
	// the second one reaches the box. Focus and type, so the mock's popover opens and routes it.
	it("with suggestions listed, Escape only closes the popover; the next Escape cancels the box", () => {
		const { input, onCancel } = setup();
		input.focus();
		type(input, "to");
		expect(document.querySelector(".suggestion-container")).not.toBeNull();
		key(input, "Escape");
		expect(document.querySelector(".suggestion-container")).toBeNull();
		expect(onCancel).not.toHaveBeenCalled();
		key(input, "Escape");
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	// Live run 2026-12-15 (T5.4): an Escape left to bubble reaches Obsidian's Workspace listener on
	// the window, which — unless `defaultPrevented` — focuses the last note (and on a phone closes
	// the drawer holding the Workbench). The Escape that cancels the box is the box's, so it is spent.
	it("the Escape that cancels the box is default-prevented", () => {
		const { input, onCancel } = setup();
		input.focus();
		type(input, "to");
		key(input, "Escape");
		const second = key(input, "Escape");
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(second.defaultPrevented).toBe(true);
	});

	it("with nothing listed, Escape cancels the box at once, default-prevented", async () => {
		const { input, suggest, onCancel } = setup({ files: [] });
		await suggest._suggest();
		const evt = key(input, "Escape");
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(evt.defaultPrevented).toBe(true);
	});

	it("a popover closed another way (blur, click outside) needs no extra Escape", async () => {
		const { input, suggest, onCancel } = setup();
		type(input, "to");
		await suggest._suggest();
		suggest.close();
		key(input, "Escape");
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	it("after a suggestion was taken the popover is closed, so Escape cancels the box", async () => {
		const { input, suggest, onCancel } = setup();
		type(input, "to");
		await suggest._suggest();
		suggest.selectSuggestion(TOBIAS, new MouseEvent("click"));
		key(input, "Escape");
		expect(onCancel).toHaveBeenCalledTimes(1);
	});
});

describe("kind label (P1, K9)", () => {
	const kinds = { "The Salt Letter": "object", "Tobias Ferro": "character" };

	it("is shown next to each suggestion when the field accepts more than one kind", () => {
		const { suggest } = setup({ targets: ["character", "location", "object", "lore"], kinds });
		const el = document.body.createDiv();
		suggest.renderSuggestion(LETTER, el);
		expect(el.querySelector(".sf-link-suggest-kind")?.textContent).toBe("object");
		expect(el.textContent).toBe("The Salt Letterobject");
	});

	it("is left out for a single-kind field and for a field of any note", () => {
		for (const targets of [["character"], undefined]) {
			const { suggest } = setup({ ...(targets ? { targets } : {}), kinds });
			const el = document.body.createDiv();
			suggest.renderSuggestion(TOBIAS, el);
			expect(el.querySelector(".sf-link-suggest-kind"), String(targets)).toBeNull();
			expect(el.textContent).toBe("Tobias Ferro");
		}
	});
});

describe("no match (P2, K5)", () => {
	const hintFor = async (targets: readonly string[] | undefined, text: string): Promise<string> => {
		const { input, suggest } = setup({ ...(targets ? { targets } : {}), files: [] });
		type(input, text);
		const items = await suggest._suggest();
		expect(items).toHaveLength(1);
		const el = document.body.createDiv();
		suggest.renderSuggestion(items[0] as LinkSuggestion, el);
		return el.textContent ?? "";
	};

	it("lists one hint line naming the field's kind and the typed text", async () => {
		expect(await hintFor(["character"], "Captain Vell")).toBe("No matching characters — Enter adds “Captain Vell” as a new link");
	});

	it("names notes for a field of several kinds or of any note", async () => {
		expect(await hintFor(["character", "object"], "Bell")).toBe("No matching notes — Enter adds “Bell” as a new link");
		expect(await hintFor(undefined, "Bell")).toBe("No matching notes — Enter adds “Bell” as a new link");
	});

	it("lists nothing while the box is empty", async () => {
		const { input, suggest } = setup({ files: [] });
		type(input, "");
		expect(await suggest._suggest()).toEqual([]);
	});

	it("taking the hint, by Enter or by tap, adds the typed text", async () => {
		const { input, suggest, onPick, onTyped } = setup({ targets: ["character"], files: [] });
		type(input, "Captain Vell");
		const [hint] = await suggest._suggest();
		suggest.selectSuggestion(hint as LinkSuggestion, enter());
		key(input, "ArrowDown");
		suggest.selectSuggestion(hint as LinkSuggestion, enter());
		suggest.selectSuggestion(hint as LinkSuggestion, new MouseEvent("click"));
		expect(onTyped).toHaveBeenCalledTimes(3);
		expect(onTyped).toHaveBeenLastCalledWith("Captain Vell");
		expect(onPick).not.toHaveBeenCalled();
	});
});

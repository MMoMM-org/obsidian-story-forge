/**
 * ChapterNameModal — the "New chapter" prompt (spec 019 T2.4), built to the signed-off mockups
 * G5a–G5c (docs/XDD/specs/019-kanban-group-by/mockups.html) and ADR-4: it asks for the name and
 * calls back only on confirm; the caller writes.
 *
 * @ref PRD/F4 AC-2
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "obsidian";
import { ChapterNameModal } from "workspace/ChapterNameModal";
import { sentenceCaseViolations, visibleStrings } from "../helpers/sentenceCase";

afterEach(() => {
	document.body.empty();
});

function open(sceneTitle: string, suggested: string, existing: readonly string[] = []) {
	const onCreate = vi.fn<(name: string) => void>();
	const modal = new ChapterNameModal(new App(), sceneTitle, suggested, existing, onCreate);
	modal.open();
	const el = modal.modalEl;
	const input = el.querySelector<HTMLInputElement>("input")!;
	const buttons = (): HTMLButtonElement[] => Array.from(el.querySelectorAll<HTMLButtonElement>("button"));
	const button = (label: string): HTMLButtonElement => {
		const found = buttons().find((b) => b.textContent === label);
		if (found === undefined) throw new Error(`no button "${label}" in ${buttons().map((b) => b.textContent).join(", ")}`);
		return found;
	};
	const type = (text: string): void => {
		input.value = text;
		input.dispatchEvent(new Event("input"));
	};
	const enter = (): void => {
		input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
	};
	const isOpen = (): boolean => document.body.contains(el);
	return { modal, el, input, buttons, button, type, enter, onCreate, isOpen };
}

describe("ChapterNameModal — G5a numbered chapters", () => {
	it("is titled New chapter and names the scene", () => {
		const d = open("The Salty Gull", "7", ["5", "6"]);
		expect(d.modal.titleEl.textContent).toBe("New chapter");
		expect(d.el.textContent).toContain("Move “The Salty Gull” to a new chapter.");
	});

	it("is prefilled with the suggestion, focused and selected", () => {
		const d = open("The Salty Gull", "7", ["5", "6"]);
		expect(d.input.value).toBe("7");
		expect(document.activeElement).toBe(d.input);
		expect(d.input.selectionStart).toBe(0);
		expect(d.input.selectionEnd).toBe(1);
	});

	it("shows Cancel and Create, Create enabled", () => {
		const d = open("The Salty Gull", "7", ["5", "6"]);
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Create"]);
		expect(d.button("Create").disabled).toBe(false);
	});

	it("Create calls onCreate with the name once and closes", () => {
		const d = open("The Salty Gull", "7", ["5", "6"]);
		d.button("Create").click();
		expect(d.onCreate).toHaveBeenCalledTimes(1);
		expect(d.onCreate).toHaveBeenCalledWith("7");
		expect(d.isOpen()).toBe(false);
	});

	it("Enter in the field confirms like Create", () => {
		const d = open("The Salty Gull", "7", ["5", "6"]);
		d.enter();
		expect(d.onCreate).toHaveBeenCalledTimes(1);
		expect(d.onCreate).toHaveBeenCalledWith("7");
		expect(d.isOpen()).toBe(false);
	});

	it("a typed name is trimmed before it is handed over", () => {
		const d = open("The Salty Gull", "7");
		d.type("  Epilogue ");
		d.button("Create").click();
		expect(d.onCreate).toHaveBeenCalledWith("Epilogue");
	});
});

describe("ChapterNameModal — G5b no suggestion", () => {
	it("opens empty with the placeholder Chapter name, and Create disabled", () => {
		const d = open("Interlude", "", ["1", "Prologue"]);
		expect(d.input.value).toBe("");
		expect(d.input.placeholder).toBe("Chapter name");
		expect(d.button("Create").disabled).toBe(true);
	});

	it("Create is enabled once a name is typed, and disabled again when it is cleared", () => {
		const d = open("Interlude", "", ["1", "Prologue"]);
		d.type("Interlude");
		expect(d.button("Create").disabled).toBe(false);
		d.type("");
		expect(d.button("Create").disabled).toBe(true);
	});

	it("an all-whitespace name is refused: Create stays disabled and Enter does nothing", () => {
		const d = open("Interlude", "", ["1", "Prologue"]);
		d.type("   ");
		expect(d.button("Create").disabled).toBe(true);
		d.enter();
		d.button("Create").click();
		expect(d.onCreate).not.toHaveBeenCalled();
		expect(d.isOpen()).toBe(true);
	});

	it("Enter on an empty field does nothing", () => {
		const d = open("Interlude", "", ["1"]);
		d.enter();
		expect(d.onCreate).not.toHaveBeenCalled();
		expect(d.isOpen()).toBe(true);
	});
});

describe("ChapterNameModal — G5c a name that already exists", () => {
	it("says the scene joins it, and the button reads Move to chapter 3", () => {
		const d = open("Interlude", "", ["1", "2", "3"]);
		d.type("3");
		expect(d.el.textContent).toContain("Chapter 3 already exists. The scene joins it.");
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Move to chapter 3"]);
	});

	it("matches after trimming, and confirming hands over the existing name", () => {
		const d = open("Interlude", "", ["1", "2", "3"]);
		d.type(" 3 ");
		d.button("Move to chapter 3").click();
		expect(d.onCreate).toHaveBeenCalledWith("3");
	});

	it("a text chapter is named as written", () => {
		const d = open("Interlude", "", ["1", "Prologue"]);
		d.type("Prologue");
		expect(d.el.textContent).toContain("Prologue already exists. The scene joins it.");
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Move to Prologue"]);
	});

	it("the hint goes and the button returns to Create for a new name", () => {
		const d = open("Interlude", "", ["1", "2", "3"]);
		d.type("3");
		d.type("4");
		expect(d.el.textContent).not.toContain("already exists");
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Create"]);
	});

	it("a prefilled suggestion that already exists shows the hint at once", () => {
		const d = open("Interlude", "3", ["3"]);
		expect(d.el.textContent).toContain("Chapter 3 already exists. The scene joins it.");
	});
});

describe("ChapterNameModal — closing", () => {
	it("Cancel closes without a callback", () => {
		const d = open("The Salty Gull", "7");
		d.button("Cancel").click();
		expect(d.onCreate).not.toHaveBeenCalled();
		expect(d.isOpen()).toBe(false);
	});

	it("Escape (Obsidian calls close()) closes without a callback", () => {
		const d = open("The Salty Gull", "7");
		d.modal.close();
		expect(d.onCreate).not.toHaveBeenCalled();
		expect(d.isOpen()).toBe(false);
	});

	it("the ✕ closes without a callback", () => {
		const d = open("The Salty Gull", "7");
		d.modal._closeButtonEl.click();
		expect(d.onCreate).not.toHaveBeenCalled();
	});
});

describe("ChapterNameModal — text", () => {
	it("every visible string is in sentence case", () => {
		for (const [suggested, typed] of [["7", "7"], ["", ""], ["", "3"]] as const) {
			const d = open("Interlude", suggested, ["3"]);
			d.type(typed);
			for (const s of visibleStrings(d.el)) expect(sentenceCaseViolations(s, ["Interlude"]), s).toEqual([]);
			d.modal.close();
		}
	});
});

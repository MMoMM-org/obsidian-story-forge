/**
 * viewLayoutsRow.test.ts — spec 021 T5.3, the "Reset all view layouts" settings row.
 *
 * The texts are checked verbatim against mockup S1. The confirm step replaces the row's own
 * content (open point P10: inline, not a modal). The row is drawn into the mock's `Setting` and
 * driven through its real DOM (button clicks).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Directory Map, settings/viewLayoutsRow.ts
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — S1, P10
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Setting } from "obsidian";
import { renderResetLayoutsRow, type ViewLayoutsDeps } from "../../src/settings/viewLayoutsRow";

afterEach(() => { document.body.innerHTML = ""; });

const FIRST_NAME = "Reset all view layouts";
const FIRST_DESC =
	"Shows every column, lane and group again, in natural order, and expands every collapsed column and section. Group by and swimlane choices stay. Your notes are not changed.";
const CONFIRM_NAME = "Reset all view layouts?";
const CONFIRM_DESC = "This clears the saved layout of every book, plotline and the vault, in all four views.";

interface Drawn {
	setting: Setting;
	reset: ReturnType<typeof vi.fn<() => Promise<void>>>;
}

function draw(reset = vi.fn<() => Promise<void>>(() => Promise.resolve())): Drawn {
	const container = document.body.createDiv();
	const setting = new Setting(container);
	const deps: ViewLayoutsDeps = { resetViewLayouts: reset };
	renderResetLayoutsRow(setting, deps);
	return { setting, reset };
}

function buttonTexts(setting: Setting): string[] {
	return Array.from(setting.settingEl.querySelectorAll("button")).map((b) => b.textContent ?? "");
}

function click(setting: Setting, text: string): void {
	const button = Array.from(setting.settingEl.querySelectorAll("button")).find((b) => b.textContent === text);
	if (button === undefined) throw new Error(`no button "${text}" in [${buttonTexts(setting).join(", ")}]`);
	button.click();
}

/** Lets the reset promise and its then-handlers settle. */
async function settle(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

function expectFirstState(setting: Setting): void {
	expect(setting.nameEl.textContent).toBe(FIRST_NAME);
	expect(setting.descEl.textContent).toBe(FIRST_DESC);
	expect(buttonTexts(setting)).toEqual(["Reset…"]);
}

function expectConfirmState(setting: Setting): void {
	expect(setting.nameEl.textContent).toBe(CONFIRM_NAME);
	expect(setting.descEl.textContent).toBe(CONFIRM_DESC);
	expect(buttonTexts(setting)).toEqual(["Cancel", "Reset all"]);
}

describe("renderResetLayoutsRow (S1)", () => {
	it("first state: the S1 name, description and one Reset… button", () => {
		const { setting, reset } = draw();
		expectFirstState(setting);
		expect(reset).not.toHaveBeenCalled();
	});

	it("Reset… replaces the row content inline with the confirm step (P10), calling nothing yet", () => {
		const { setting, reset } = draw();
		click(setting, "Reset…");
		expectConfirmState(setting);
		expect(document.body.querySelectorAll(".setting-item")).toHaveLength(1);
		expect(document.body.querySelector(".modal")).toBeNull();
		expect(reset).not.toHaveBeenCalled();
	});

	it("the confirm step moves focus to Cancel and marks Reset all as the call to action", () => {
		const { setting } = draw();
		click(setting, "Reset…");
		const buttons = Array.from(setting.settingEl.querySelectorAll("button"));
		const cancel = buttons.find((b) => b.textContent === "Cancel");
		const confirm = buttons.find((b) => b.textContent === "Reset all");
		expect(cancel).toBeDefined();
		expect(document.activeElement).toBe(cancel);
		expect(confirm?.classList.contains("mod-cta")).toBe(true);
	});

	// #150: the confirm buttons are removed, so focus returns to the button that opened the step.
	it("Cancel puts focus back on Reset…", () => {
		const { setting } = draw();
		click(setting, "Reset…");
		click(setting, "Cancel");
		expect(document.activeElement?.textContent).toBe("Reset…");
		expect(setting.settingEl.contains(document.activeElement)).toBe(true);
	});

	it("Reset all puts focus back on Reset… once the reset settles", async () => {
		const { setting } = draw();
		click(setting, "Reset…");
		click(setting, "Reset all");
		await settle();
		expect(document.activeElement?.textContent).toBe("Reset…");
	});

	it("Reset all leaves focus alone when the writer moved it elsewhere meanwhile", async () => {
		let finish: () => void = () => undefined;
		const { setting } = draw(vi.fn<() => Promise<void>>(() => new Promise<void>((resolve) => { finish = resolve; })));
		click(setting, "Reset…");
		click(setting, "Reset all");
		const elsewhere = document.body.createEl("input");
		elsewhere.focus();
		finish();
		await settle();
		expect(document.activeElement).toBe(elsewhere);
		elsewhere.remove();
	});

	it("the first draw takes no focus", () => {
		const outside = document.body.createEl("input");
		outside.focus();
		draw();
		expect(document.activeElement).toBe(outside);
		outside.remove();
	});

	it("Cancel returns to the first state and calls nothing (F12-2)", async () => {
		const { setting, reset } = draw();
		click(setting, "Reset…");
		click(setting, "Cancel");
		await settle();
		expectFirstState(setting);
		expect(reset).not.toHaveBeenCalled();
	});

	it("Reset all calls resetViewLayouts once and returns to the first state when it settles (F12-1)", async () => {
		let finish: () => void = () => undefined;
		const reset = vi.fn<() => Promise<void>>(() => new Promise<void>((resolve) => { finish = resolve; }));
		const { setting } = draw(reset);
		click(setting, "Reset…");
		click(setting, "Reset all");
		click(setting, "Reset all");
		expect(reset).toHaveBeenCalledTimes(1);
		finish();
		await settle();
		expectFirstState(setting);
		expect(reset).toHaveBeenCalledTimes(1);
	});

	it("a rejected reset does not leave the row in the confirm state", async () => {
		const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		const reset = vi.fn<() => Promise<void>>(() => Promise.reject(new Error("disk full")));
		const { setting } = draw(reset);
		click(setting, "Reset…");
		click(setting, "Reset all");
		await settle();
		expectFirstState(setting);
		expect(reset).toHaveBeenCalledTimes(1);
		debug.mockRestore();
	});

	it("the row can go round more than once: Reset…, Cancel, Reset…, Reset all", async () => {
		const { setting, reset } = draw();
		click(setting, "Reset…");
		click(setting, "Cancel");
		click(setting, "Reset…");
		expectConfirmState(setting);
		click(setting, "Reset all");
		await settle();
		expectFirstState(setting);
		expect(reset).toHaveBeenCalledTimes(1);
	});
});

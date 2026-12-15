/**
 * ArrowPick — the shared Enter rule of the input popovers (spec 011 E1c, spec 017 ADR-4).
 */
import { describe, it, expect, afterEach } from "vitest";
import { ArrowPick } from "../../src/ui/arrowPick";

const press = (field: HTMLElement, key: string): KeyboardEvent => {
	const evt = new KeyboardEvent("keydown", { key });
	field.dispatchEvent(evt);
	return evt;
};
const typeInto = (field: HTMLElement): void => {
	field.dispatchEvent(new Event("input"));
};

function setup(): { field: HTMLInputElement; arrows: ArrowPick } {
	const field = document.body.createEl("input");
	return { field, arrows: new ArrowPick(field) };
}

afterEach(() => { document.body.innerHTML = ""; });

describe("ArrowPick", () => {
	it("is inactive until ↑ or ↓, and other keys do not activate it", () => {
		const { field, arrows } = setup();
		expect(arrows.active).toBe(false);
		press(field, "a");
		press(field, "Enter");
		expect(arrows.active).toBe(false);
		press(field, "ArrowDown");
		expect(arrows.active).toBe(true);

		const other = setup();
		press(other.field, "ArrowUp");
		expect(other.arrows.active).toBe(true);
	});

	it("typing clears the arrow", () => {
		const { field, arrows } = setup();
		press(field, "ArrowDown");
		typeInto(field);
		expect(arrows.active).toBe(false);
	});

	it("a mouse or tap selection, or none, always takes", () => {
		const { arrows } = setup();
		expect(arrows.takes(new MouseEvent("click"))).toBe(true);
		expect(arrows.takes()).toBe(true);
	});

	it("a key selection takes only after ↑/↓", () => {
		const { field, arrows } = setup();
		expect(arrows.takes(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(false);
		press(field, "ArrowDown");
		expect(arrows.takes(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(true);
	});

	it("taking uses the arrow up", () => {
		const { field, arrows } = setup();
		press(field, "ArrowUp");
		expect(arrows.takes(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(true);
		expect(arrows.active).toBe(false);
		expect(arrows.takes(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(false);
	});
});

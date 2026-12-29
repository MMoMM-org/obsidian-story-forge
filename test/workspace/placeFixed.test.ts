/**
 * placeFixed.test.ts — spec 021 T3.1 (RED → GREEN)
 *
 * The fixed-position placement extracted from the +N hover list: under the anchor,
 * corrected by the containing block's origin, sized by the anchor's own window.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-3.md — T3.1
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { placeFixed } from "workspace/placeFixed";

const SIZE = { width: 200, height: 100 };

interface Setup {
	at: { left: number; top: number };
	origin?: { left: number; top: number };
	win?: { innerWidth: number; innerHeight: number };
}

/** Place a 200x100 element next to a 20x16 anchor at `at`; read the CSS vars back. */
function place({ at, origin = { left: 0, top: 0 }, win = { innerWidth: 800, innerHeight: 600 } }: Setup): { top: string; left: string } {
	const anchor = document.createElement("span");
	const el = document.createElement("div");
	document.body.append(anchor, el);
	const css = (name: string): number => parseFloat(el.style.getPropertyValue(name)) || 0;
	vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(at.left, at.top, 20, 16));
	vi.spyOn(el, "getBoundingClientRect").mockImplementation(
		() => new DOMRect(origin.left + css("--sf-kb-more-left"), origin.top + css("--sf-kb-more-top"), SIZE.width, SIZE.height),
	);
	vi.spyOn(el, "offsetWidth", "get").mockReturnValue(SIZE.width);
	vi.spyOn(el, "offsetHeight", "get").mockReturnValue(SIZE.height);
	placeFixed(el, anchor, win as unknown as Window);
	return { top: el.style.getPropertyValue("--sf-kb-more-top"), left: el.style.getPropertyValue("--sf-kb-more-left") };
}

describe("placeFixed (spec 021 T3.1)", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.body.replaceChildren();
	});

	it("puts the element 2px under the anchor, at its left edge", () => {
		expect(place({ at: { left: 50, top: 100 } })).toEqual({ top: "118px", left: "50px" });
	});

	it("subtracts the containing block's origin from the viewport coordinates", () => {
		expect(place({ at: { left: 50, top: 100 }, origin: { left: 30, top: 40 } })).toEqual({ top: "78px", left: "20px" });
	});

	it("flips above the anchor when the window has no room below", () => {
		expect(place({ at: { left: 50, top: 560 } }).top).toBe("458px");
	});

	it("sizes the viewport from the window it is given (a popout window)", () => {
		const small = { innerWidth: 800, innerHeight: 300 };
		expect(place({ at: { left: 50, top: 250 }, win: small }).top).toBe("148px");
		expect(place({ at: { left: 50, top: 250 } }).top).toBe("268px");
	});

	it("moves left to end inside the window, never past its left edge", () => {
		expect(place({ at: { left: 700, top: 100 } }).left).toBe("600px");
		expect(place({ at: { left: 10, top: 100 }, win: { innerWidth: 100, innerHeight: 600 } }).left).toBe("0px");
	});
});

/**
 * The page snippets run in jsdom here exactly as they run in Obsidian over CDP: as one expression
 * string. `globalThis.__laidOut` stands in for layout (jsdom has none).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THEME_PROBE } from "../live/capture";
import { clickEl, exists, focusInfo, lit, noticeTexts, openOverlays, snippet, textsOf, typeInto } from "../live/page";

type G = typeof globalThis & { __laidOut?: (el: Element) => boolean };

async function run<T>(expr: string): Promise<T> {
	// The same path CDP takes: the expression is evaluated as a string.
	return (await new Function(`return ${expr};`)()) as T;
}

beforeEach(() => {
	(globalThis as G).__laidOut = (el) => !(el as HTMLElement).hidden && el.closest("[hidden]") === null;
});
afterEach(() => {
	document.body.innerHTML = "";
	delete (globalThis as G).__laidOut;
});

describe("prelude", () => {
	it("keeps regex escapes: whitespace collapses, the letter s survives", async () => {
		document.body.innerHTML = `<p class="t">  sass   is\n\tsassy </p>`;
		expect(await run<string[]>(textsOf(".t"))).toEqual(["sass is sassy"]);
	});

	it("skips hidden elements", async () => {
		document.body.innerHTML = `<p class="t" hidden>a</p><div hidden><p class="t">b</p></div><p class="t">c</p>`;
		expect(await run<string[]>(textsOf(".t"))).toEqual(["c"]);
	});

	it("works without an Obsidian app global", async () => {
		expect(await run<number>(snippet("return __docs().length;"))).toBe(1);
	});
});

describe("exists and clickEl", () => {
	it("matches by contained text, or exact text", async () => {
		let clicked = "";
		document.body.innerHTML = `<button>Cancel</button><button>Only change the setting</button><button class="mod-cta">Rename in 7 notes</button>`;
		for (const b of document.querySelectorAll("button")) b.addEventListener("click", () => { clicked = b.textContent ?? ""; });
		expect(await run<boolean>(exists("button", "Rename in"))).toBe(true);
		expect(await run<boolean>(clickEl("button", "Rename in 7", false))).toBe(true);
		expect(clicked).toBe("Rename in 7 notes");
		expect(await run<boolean>(clickEl("button", "Only change", true))).toBe(false);
		expect(await run<boolean>(clickEl("button", "Only change the setting", true))).toBe(true);
		expect(clicked).toBe("Only change the setting");
	});
});

describe("typeInto", () => {
	it("sets the value, fires input, then commits with Enter", async () => {
		document.body.innerHTML = `<input aria-label="Character tag" value="canon/character">`;
		const input = document.querySelector("input")!;
		const seen: string[] = [];
		input.addEventListener("input", () => seen.push(`input:${input.value}`));
		input.addEventListener("keydown", (e) => seen.push(`key:${e.key}`));
		expect(await run<boolean>(typeInto('input[aria-label="Character tag"]', "cast", "enter"))).toBe(true);
		expect(seen).toEqual(["input:cast", "key:Enter"]);
	});

	it("commits with a change event", async () => {
		document.body.innerHTML = `<input aria-label="Book tag">`;
		let changed = "";
		document.querySelector("input")!.addEventListener("change", (e) => { changed = (e.target as HTMLInputElement).value; });
		await run(typeInto('input[aria-label="Book tag"]', "2026", "change"));
		expect(changed).toBe("2026");
	});

	it("returns false when the field is missing", async () => {
		expect(await run<boolean>(typeInto("input.none", "x", "none"))).toBe(false);
	});
});

describe("focusInfo", () => {
	it("reports the focused field's label and selection", async () => {
		document.body.innerHTML = `<input aria-label="Character tag" value="canon/character">`;
		const input = document.querySelector("input")!;
		input.focus();
		input.select();
		expect(await run(focusInfo())).toEqual({ label: "Character tag", value: "canon/character", start: 0, end: 15 });
	});
});

describe("noticeTexts and openOverlays", () => {
	it("joins a Story Forge notice's heading and lines", async () => {
		document.body.innerHTML = `<div class="notice"><div class="sf-undo-notice"><span class="sf-undo-notice-head">Character tag changed to #cast</span><span class="sf-undo-notice-line">7 notes renamed</span></div></div><div class="notice">Plain</div>`;
		expect(await run<string[]>(noticeTexts())).toEqual(["Character tag changed to #cast | 7 notes renamed", "Plain"]);
	});

	it("names open modals by title", async () => {
		document.body.innerHTML = `<div class="modal"><div class="modal-title">Change the character tag</div></div><div class="menu"></div>`;
		expect(await run(openOverlays())).toEqual({ modals: ["Change the character tag"], prompts: [], menus: 1, notices: 0 });
	});
});

// CodeQL (PR #69): a value put into evaluated code must not carry `<`, `>` or a line terminator raw.
describe("lit", () => {
	it("reads back as the same value, with no raw <, > or line separators in the code", async () => {
		const tricky = { s: "</script><b>a\u2028b\u2029c\n\t\0\b\f\r", n: 3, list: ["x", null] };
		const code = lit(tricky);
		expect(code).not.toMatch(/[<>\u2028\u2029\n\r\t\0\b\f]/);
		expect(await run<unknown>(code)).toEqual(tricky);
	});

	it("keeps undefined as the expression undefined", async () => {
		expect(lit(undefined)).toBe("undefined");
		expect(await run<unknown>(lit(undefined))).toBeUndefined();
	});
});

describe("THEME_PROBE (#141)", () => {
	afterEach(() => {
		document.body.className = "";
		document.body.removeAttribute("style");
	});

	it("reads the theme class and the body background's luminance of each window", async () => {
		document.body.className = "theme-light";
		document.body.style.backgroundColor = "rgb(250, 250, 250)";
		expect(await run<unknown>(THEME_PROBE("theme-light"))).toEqual([{ themed: true, lum: 250 }]);
		document.body.className = "theme-dark";
		document.body.style.backgroundColor = "rgb(32, 32, 32)";
		expect(await run<unknown>(THEME_PROBE("theme-light"))).toEqual([{ themed: false, lum: 32 }]);
	});
});

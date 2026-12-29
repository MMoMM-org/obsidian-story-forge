/**
 * layoutStyles.test.ts — T4.6 (spec 021-visible-columns-lanes, Phase 4).
 *
 * The styles for visible columns and lanes: the layout button in the four bars and the
 * new Plotgrid / Plotlines bars (F1-2, F10-5), the layout panel and its phone sheet
 * (F10-4, P9, P12), the Board's collapsed strip (F7-1), the header tools (F11-2, P6),
 * the hidden-columns chip and the layout note (F5, F10-6), and the reduced-motion guard
 * (F10-7). Obsidian theme variables only, so the light theme follows (L1). styles.css is
 * parsed with postcss, as in the other style tests: a rule is found by its selector and
 * its context (top level, `@media (hover: none)`, `@media (prefers-reduced-motion)`),
 * not by its position. The look is checked in the live run (T6.2).
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — User Interface & UX, Quality Requirements
 * @ref docs/XDD/specs/021-visible-columns-lanes/mockups.html — C3, C4a/b, C10a/b, P3a/b, L1; P6, P9, P12
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type AtRule, type Declaration, type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const CSS_PATH = join(__dirname, "..", "..", "styles.css");
const root: Root = postcss.parse(readFileSync(CSS_PATH, "utf8"), { from: CSS_PATH });

type Context = "top" | "hover-none" | "reduced-motion";

const MIN_TOUCH_PX = 44;

/** The collapsed strip is a native <button>: scoped so it beats Obsidian's button rule. */
const STRIP_BUTTON = ".sf-kb-board button.sf-kb-col--collapsed";

const norm = (s: string): string => s.trim().replace(/\s+/g, " ");

function contextOf(rule: Rule): Context | null {
	const parent = rule.parent;
	if (parent?.type === "root") return "top";
	if (parent?.type !== "atrule" || (parent as AtRule).name !== "media") return null;
	const params = (parent as AtRule).params;
	if (/\(\s*hover:\s*none\s*\)/.test(params)) return "hover-none";
	if (/\(\s*prefers-reduced-motion:\s*reduce\s*\)/.test(params)) return "reduced-motion";
	return null;
}

/** Declarations of rules in `context` that select exactly `target`. */
function declsFor(target: string, context: Context = "top"): Declaration[] {
	const out: Declaration[] = [];
	root.walkRules((rule) => {
		if (contextOf(rule) !== context) return;
		if (rule.selectors.some((s) => norm(s) === target)) rule.walkDecls((d) => void out.push(d));
	});
	return out;
}

function value(target: string, prop: string, context: Context = "top"): string | undefined {
	return [...declsFor(target, context)].reverse().find((d) => d.prop === prop)?.value.trim();
}

function px(target: string, prop: string, context: Context = "top"): number {
	const m = /^(-?\d+(?:\.\d+)?)px$/.exec(value(target, prop, context) ?? "");
	return m ? Number(m[1]) : 0;
}

/** Every rule, in any context, with a selector matching `test`. */
function rulesWhere(test: (selector: string) => boolean): Rule[] {
	const out: Rule[] = [];
	root.walkRules((rule) => { if (rule.selectors.some((s) => test(norm(s)))) out.push(rule); });
	return out;
}

const HIDES = (d: Declaration): boolean =>
	(d.prop === "opacity" && Number.parseFloat(d.value) === 0)
	|| (d.prop === "display" && d.value.trim() === "none")
	|| (d.prop === "visibility" && d.value.trim() === "hidden");

/** The last compound selector (what the rule styles), without pseudo-classes and pseudo-elements. */
function subject(selector: string): string {
	return (selector.split(/\s+|>|\+|~/).filter(Boolean).pop() ?? "").split(":")[0] ?? "";
}

/** Class prefixes this task styles: the colour and motion guards cover every rule naming them. */
const LAYOUT_CLASSES = [
	".sf-ws-layout-btn", ".sf-ws-pgbar", ".sf-ws-plbar", ".sf-lp", ".sf-kb-col--collapsed",
	".sf-kb-col-expand", ".sf-kb-col-tool", ".sf-kb-hidden-chip",
] as const;
const isLayoutSelector = (s: string): boolean => LAYOUT_CLASSES.some((c) => s.includes(c));

describe("layout button and bars (F1-2, F10-5)", () => {
	it("gives the layout button the 26 px bar height, 32 px on the mobile app", () => {
		expect(value(".sf-ws-head button.sf-ws-layout-btn", "height")).toBe("26px");
		expect(value(".sf-ws-head button.sf-ws-layout-btn", "font-size")).toBe(value(".sf-ws-kbkey-select", "font-size"));
		expect(value("body.is-mobile .sf-ws-head button.sf-ws-layout-btn", "height")).toBe("32px");
	});

	for (const bar of [".sf-ws-pgbar", ".sf-ws-plbar"]) {
		it(`draws ${bar} like the Board bar and hides it with its --hidden class`, () => {
			expect(value(bar, "display")).toBe("flex");
			expect(value(bar, "align-items")).toBe(value(".sf-ws-kbbar", "align-items"));
			expect(value(bar, "gap")).toBe(value(".sf-ws-kbbar", "gap"));
			expect(value(`${bar}--hidden`, "display")).toBe("none");
		});
	}

	for (const bar of [".sf-ws-kbbar", ".sf-ws-tlbar", ".sf-ws-pgbar", ".sf-ws-plbar"]) {
		it(`wraps ${bar} on the mobile app`, () => {
			expect(value(`body.is-mobile ${bar}`, "flex-wrap")).toBe("wrap");
		});
	}
});

describe("layout panel and phone sheet (F10-4, P9, P12)", () => {
	it("places the desktop panel by the placeFixed custom properties, like the +N list", () => {
		expect(value(".sf-lp", "position")).toBe("fixed");
		expect(value(".sf-lp", "top")).toBe("var(--sf-fixed-top, 0)");
		expect(value(".sf-lp", "left")).toBe("var(--sf-fixed-left, 0)");
		expect(value(".sf-lp", "z-index")).toBe(value(".sf-kb-more-list", "z-index"));
		expect(value(".sf-lp", "background")).toBe(value(".sf-kb-more-list", "background"));
		expect(value(".sf-lp", "border")).toBe(value(".sf-kb-more-list", "border"));
		expect(value(".sf-lp", "max-height")).toBe("70vh");
		expect(value(".sf-lp", "overflow-y")).toBe("auto");
	});

	it("pins the sheet to the bottom, full width, at most 70 % high, scrolling inside", () => {
		expect(value(".sf-lp--sheet", "top")).toBe("auto");
		expect(value(".sf-lp--sheet", "bottom")).toBe("0");
		expect(value(".sf-lp--sheet", "left")).toBe("0");
		expect(value(".sf-lp--sheet", "right")).toBe("0");
		expect(value(".sf-lp--sheet", "max-width")).toBe("none");
		// Height cap and inner scroll come from .sf-lp (70vh, auto); the sheet must not undo them.
		expect(value(".sf-lp--sheet", "max-height")).toBeUndefined();
		expect(value(".sf-lp--sheet", "overflow-y")).toBeUndefined();
		expect(value(".sf-lp", "max-height")).toBe("70vh");
	});

	it("covers the view with a scrim behind the sheet", () => {
		expect(value(".sf-lp-scrim", "position")).toBe("fixed");
		for (const side of ["top", "right", "bottom", "left"]) expect(value(".sf-lp-scrim", side), side).toBe("0");
		expect(value(".sf-lp-scrim", "z-index")).toBe(value(".sf-lp", "z-index"));
		expect(value(".sf-lp-scrim", "background")).toBe("var(--background-modifier-cover)");
	});

	it("makes rows, Up/Down and the panel buttons at least 44 px on the mobile app", () => {
		expect(px("body.is-mobile .sf-lp-row", "min-height")).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		// Up/Down are sized by --sf-lp-move-w, which the mobile app raises to 44 px.
		expect(px("body.is-mobile .sf-lp", "--sf-lp-move-w")).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		for (const button of [".sf-lp button.sf-lp-up", ".sf-lp button.sf-lp-down"]) {
			expect(value(button, "width"), `${button} width`).toBe("var(--sf-lp-move-w)");
			expect(value(button, "height"), `${button} height`).toBe("var(--sf-lp-move-w)");
		}
		for (const button of [".sf-lp button.sf-lp-show-all", ".sf-lp button.sf-lp-reset"]) {
			expect(px(`body.is-mobile ${button}`, "min-height"), button).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		}
	});

	it("gives the checkbox a 44 px cell the row label covers on the mobile app", () => {
		const check = "body.is-mobile .sf-lp-check";
		// The mobile rule (0,2,1) must still beat the desktop one, scoped above input[type=checkbox].
		expect(value(".sf-lp-row .sf-lp-check", "margin")).toBe("0");
		const margin = /^0 (\d+)px$/.exec(value(check, "margin") ?? "");
		expect(px(check, "width") + 2 * Number(margin?.[1] ?? 0)).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		// The label is `for` the checkbox: its ::before lies over the cell, so a tap there toggles.
		const hit = "body.is-mobile .sf-lp-text::before";
		expect(value(hit, "position")).toBe("absolute");
		expect(value(hit, "top")).toBe("0");
		expect(value(hit, "bottom")).toBe("0");
		expect(value(hit, "left")).toBe("0");
		expect(px(hit, "width")).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		expect(value(".sf-lp-row", "position")).toBe("relative");
		expect(value("body.is-mobile .sf-lp-row", "padding")).toBe("0");
	});

	it("mutes the label and count of a hidden row, without a strikethrough (P12)", () => {
		expect(value(".sf-lp-row--hidden .sf-lp-label", "color")).toBe("var(--text-muted)");
		expect(value(".sf-lp-row--hidden .sf-lp-count", "color")).toBe("var(--text-muted)");
		const struck = rulesWhere((s) => s.includes(".sf-lp")).flatMap((r) => r.nodes)
			.filter((n): n is Declaration => n.type === "decl" && n.value.includes("line-through"));
		expect(struck.map((d) => d.toString())).toEqual([]);
	});
});

describe("collapsed strip (F7-1, C4a/b, C10a, L1)", () => {
	const STRIP = STRIP_BUTTON;

	it("redraws the column look Obsidian's button rule would replace", () => {
		expect(value(STRIP, "display")).toBe("flex");
		expect(value(STRIP, "flex-direction")).toBe("column");
		expect(value(STRIP, "background")).toBe(value(".sf-kb-col", "background"));
		expect(value(STRIP, "border-radius")).toBe(value(".sf-kb-col", "border-radius"));
		expect(value(STRIP, "box-shadow")).toBe("none");
		expect(value(`${STRIP}.sf-kb-col--unknown`, "background")).toBe("transparent");
		expect(value(`${STRIP}.sf-kb-col--neutral`, "background")).toBe("transparent");
	});

	it("is a 40 px strip, 44 px on the mobile app", () => {
		expect(value(STRIP, "flex")).toBe("0 0 40px");
		expect(value(STRIP, "min-width")).toBe("40px");
		expect(value(STRIP, "max-width")).toBe("40px");
		expect(value(STRIP, "height")).toBe("auto");
		expect(value(`body.is-mobile ${STRIP}`, "flex-basis")).toBe("44px");
		expect(value(`body.is-mobile ${STRIP}`, "min-width")).toBe("44px");
		expect(value(`body.is-mobile ${STRIP}`, "max-width")).toBe("44px");
	});

	it("writes the label vertically, label and count in the muted text colour (L1)", () => {
		expect(value(".sf-kb-col--collapsed .sf-kb-col-label", "writing-mode")).toBe("vertical-rl");
		expect(value(".sf-kb-col--collapsed .sf-kb-col-label", "color")).toBe("var(--text-muted)");
		expect(value(".sf-kb-col--collapsed .sf-kb-col-count", "color")).toBe("var(--text-muted)");
	});

	it("draws an unknown-stage strip dashed (C4b)", () => {
		expect(value(`${STRIP}.sf-kb-col--unknown`, "border")).toMatch(/^1px dashed var\(--/);
	});

	it("outlines a strip under an armed drag with the column accent (C4a, F7-4)", () => {
		expect(value(`${STRIP}.sf-kb-col--over`, "outline")).toBe(value(".sf-kb-col--over .sf-kb-col-body", "outline"));
	});
});

describe("hidden chip and layout note (F5, F10-6)", () => {
	it("draws the chip with a dashed border and muted text", () => {
		const chip = ".sf-kb-board button.sf-kb-hidden-chip";
		expect(value(chip, "border")).toBe("1px dashed var(--text-muted)");
		expect(value(chip, "color")).toBe("var(--text-muted)");
		expect(value(chip, "background")).toBe("transparent");
	});

	it("draws the note in the muted text colour", () => {
		expect(value(".sf-lp-note", "color")).toBe("var(--text-muted)");
	});

	it("takes every colour from a theme variable, never a hex or rgb/hsl literal", () => {
		const literal = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\((?!\s*var\()/i;
		const hits = rulesWhere(isLayoutSelector).flatMap((rule) => rule.nodes
			.filter((n): n is Declaration => n.type === "decl" && literal.test(n.value))
			.map((d) => `${rule.selector} { ${d.toString()} }`));
		expect(hits).toEqual([]);
	});
});

describe("column header tools (F11-2, P6)", () => {
	const MENU = ".sf-kb-col-tool--menu";

	it("hides the … button until column hover or keyboard focus on desktop, without removing it", () => {
		expect(value(MENU, "opacity")).toBe("0");
		expect(value(`.sf-kb-col:hover ${MENU}`, "opacity")).toBe("1");
		expect(value(`.sf-kb-col-head:focus-within ${MENU}`, "opacity")).toBe("1");
		const removing = rulesWhere((s) => s.includes(MENU)).flatMap((r) => r.nodes)
			.filter((n): n is Declaration => n.type === "decl"
				&& ((n.prop === "display" && n.value === "none") || (n.prop === "visibility" && n.value === "hidden")));
		expect(removing.map((d) => d.toString())).toEqual([]);
	});

	it("always shows the … button on touch", () => {
		expect(value(`body.is-mobile ${MENU}`, "opacity")).toBe("1");
		expect(value(MENU, "opacity", "hover-none")).toBe("1");
	});

	it("never hides the chevron, in any context", () => {
		const hiding = rulesWhere((s) => [".sf-kb-col-tool", ".sf-kb-col-tool--collapse"].some((c) => subject(s).split(".").includes(c.slice(1))))
			.flatMap((rule) => rule.nodes
				.filter((n): n is Declaration => n.type === "decl" && HIDES(n))
				.map((d) => `${rule.selector} { ${d.toString()} }`));
		expect(hiding).toEqual([]);
	});

	it("gives each tool a 44 px hit area on the mobile app", () => {
		const tool = "body.is-mobile .sf-kb-col-tools button.sf-kb-col-tool";
		const hit = `${tool}::before`;
		expect(value(tool, "position")).toBe("relative");
		expect(value(hit, "position")).toBe("absolute");
		for (const [size, a, b] of [["width", "left", "right"], ["height", "top", "bottom"]] as const) {
			const reach = px(tool, size) - px(hit, a) - px(hit, b);
			expect(reach, size).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
		}
	});
});

describe("reduced motion (F10-7)", () => {
	it("turns off every collapse and reveal transition under prefers-reduced-motion", () => {
		const moving = rulesWhere(isLayoutSelector)
			.filter((r) => contextOf(r) === "top" && r.nodes.some((n) => n.type === "decl" && n.prop === "transition"))
			.flatMap((r) => r.selectors.map(norm).filter(isLayoutSelector));
		expect(moving).toContain(STRIP_BUTTON);
		const still = moving.filter((s) => value(s, "transition", "reduced-motion") !== "none");
		expect(still).toEqual([]);
	});

	it("puts each reduced-motion override after the rule it overrides (same specificity: the later wins)", () => {
		const offset = (s: string, context: Context): number => {
			const rule = rulesWhere((x) => x === s).filter((r) => contextOf(r) === context).pop();
			return rule?.source?.start?.offset ?? -1;
		};
		const moving = rulesWhere(isLayoutSelector)
			.filter((r) => contextOf(r) === "top" && r.nodes.some((n) => n.type === "decl" && n.prop === "transition"))
			.flatMap((r) => r.selectors.map(norm).filter(isLayoutSelector));
		const early = moving.filter((s) => offset(s, "reduced-motion") < offset(s, "top"));
		expect(early).toEqual([]);
	});
});

/**
 * CSS specificity as [ids, classes + attributes + pseudo-classes, elements + pseudo-elements].
 * `:not()`, `:is()` and `:has()` count as their most specific argument.
 */
function specificity(selector: string): [number, number, number] {
	const out: [number, number, number] = [0, 0, 0];
	const identEnd = (i: number): number => { while (i < selector.length && /[\w-]/.test(selector[i] ?? "")) i++; return i; };
	let i = 0;
	while (i < selector.length) {
		const ch = selector[i] ?? "";
		if (ch === "#") { out[0]++; i = identEnd(i + 1); }
		else if (ch === ".") { out[1]++; i = identEnd(i + 1); }
		else if (ch === "[") { out[1]++; i = selector.indexOf("]", i) + 1; }
		else if (ch === ":" && selector[i + 1] === ":") { out[2]++; i = identEnd(i + 2); }
		else if (ch === ":") {
			const end = identEnd(i + 1);
			const name = selector.slice(i + 1, end);
			if (selector[end] !== "(") { out[1]++; i = end; continue; }
			let depth = 0;
			let close = end;
			for (; close < selector.length; close++) {
				if (selector[close] === "(") depth++;
				else if (selector[close] === ")" && --depth === 0) break;
			}
			if (["not", "is", "has"].includes(name)) {
				const inner = selector.slice(end + 1, close).split(",").map((s) => specificity(s.trim()));
				const best = inner.reduce((a, b) => (compare(a, b) >= 0 ? a : b), [0, 0, 0]);
				out[0] += best[0]; out[1] += best[1]; out[2] += best[2];
			} else out[1]++;
			i = close + 1;
		} else if (/[a-z]/i.test(ch)) { out[2]++; i = identEnd(i); }
		else i++;
	}
	return out;
}

function compare(a: readonly number[], b: readonly number[]): number {
	for (let k = 0; k < 3; k++) if ((a[k] ?? 0) !== (b[k] ?? 0)) return (a[k] ?? 0) - (b[k] ?? 0);
	return 0;
}

/** Pseudo-classes (not pseudo-elements, not :not/:has arguments) on the selector's subject. */
function subjectPseudoClasses(selector: string): number {
	const last = selector.split(/\s+|>|\+|~/).filter(Boolean).pop() ?? "";
	return (last.replace(/\((?:[^()]|\([^()]*\))*\)/g, "").match(/(?<!:):(?!:)[a-z-]+/g) ?? []).length;
}

describe("native buttons beat Obsidian's button rule", () => {
	/** Classes this task puts on a native <button>. */
	const BUTTON_CLASSES = [
		"sf-kb-col--collapsed", "sf-kb-hidden-chip", "sf-kb-col-tool", "sf-lp-up", "sf-lp-down",
		"sf-lp-show-all", "sf-lp-reset", "sf-lp-note-action", "sf-ws-layout-btn",
	];
	const BUTTON_LOOK = /^(height|box-shadow|background|padding|border)(-|$)/;

	it("styles their box at a specificity above button:not(.clickable-icon) (0,1,1)", () => {
		const weak: string[] = [];
		root.walkRules((rule) => {
			if (!rule.nodes.some((n) => n.type === "decl" && BUTTON_LOOK.test(n.prop))) return;
			for (const raw of rule.selectors) {
				const s = norm(raw);
				const classes = subject(s).split(".").filter(Boolean);
				if (!BUTTON_CLASSES.some((c) => classes.includes(c))) continue;
				// Obsidian's own state rules (:hover) add their pseudo-class to (0,1,1).
				const floor = [0, 1 + subjectPseudoClasses(s), 1];
				if (compare(specificity(s), floor) <= 0) weak.push(`${s} (${specificity(s).join(",")})`);
			}
		});
		expect(weak).toEqual([]);
	});

	it("computes specificity as the browser does (guard self-check)", () => {
		expect(specificity("button:not(.clickable-icon)")).toEqual([0, 1, 1]);
		expect(specificity(".sf-kb-board button.sf-kb-hidden-chip:hover")).toEqual([0, 3, 1]);
		expect(specificity("body.is-mobile .sf-kb-col-tools button.sf-kb-col-tool::before")).toEqual([0, 3, 3]);
		expect(specificity(".sf-lp-list:has(.sf-lp-up) .sf-lp-row:not(:has(.sf-lp-up)) .sf-lp-count")).toEqual([0, 5, 0]);
		expect(subjectPseudoClasses(".sf-lp button.sf-lp-up[aria-disabled=\"true\"]:hover")).toBe(1);
	});
});

/**
 * stageStyles.test.ts — the stage tokens in styles.css (spec 020 T1.4, ADR-3, P1 option B).
 *
 * Badges are a coloured dot plus muted text: `.sf-st` text stays `--text-muted` (WCAG AA in
 * the light theme), and the stage colour, `--sf-st-color`, is drawn only by the `::before`
 * dot. Each forge stage takes its signed-off theme variable (M1b); a neutral stage is a
 * hollow ring (P4); a value not in the list is a dashed ring with an italic "?" (P2).
 * The old `.sf-tl-st--*` text-colour modifiers are gone; `.sf-tl-st` stays the badge base
 * class, so its mobile rules remain.
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — User Interface & UX
 * @ref docs/XDD/specs/020-management-view-config/mockups.html — M1b, M5, M10
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type Declaration, type Root } from "postcss";
import { describe, expect, it } from "vitest";

const CSS_PATH = join(__dirname, "..", "..", "styles.css");
const root: Root = postcss.parse(readFileSync(CSS_PATH, "utf8"), { from: CSS_PATH });

/** Declarations of top-level rules (not inside an at-rule) that select exactly `target`. */
function declsFor(target: string): Declaration[] {
	const out: Declaration[] = [];
	root.walkRules((rule) => {
		if (rule.parent?.type !== "root") return;
		if (rule.selectors.some((s) => s.trim().replace(/\s+/g, " ") === target)) rule.walkDecls((d) => void out.push(d));
	});
	return out;
}

function value(target: string, prop: string): string | undefined {
	return [...declsFor(target)].reverse().find((d) => d.prop === prop)?.value.trim();
}

/** Every selector in the file, at any depth (media queries included). */
function allSelectors(): string[] {
	const out: string[] = [];
	root.walkRules((rule) => void out.push(...rule.selectors.map((s) => s.trim().replace(/\s+/g, " "))));
	return out;
}

const TONES: Record<string, string> = {
	idea: "var(--text-muted)",
	outline: "var(--color-cyan)",
	draft: "var(--color-orange)",
	revised: "var(--color-blue)",
	done: "var(--color-green)",
	final: "var(--color-purple)",
	neutral: "var(--text-muted)",
};

describe("stage styles (spec 020 T1.4, mockups M1b, M5, M10)", () => {
	it.each(Object.entries(TONES))("sf-st--%s sets --sf-st-color to %s", (name, color) => {
		expect(value(`.sf-st--${name}`, "--sf-st-color")).toBe(color);
	});

	it("keeps the badge text muted; the stage colour is only on the ::before dot", () => {
		expect(value(".sf-st", "color")).toBe("var(--text-muted)");
		expect(value(".sf-st", "display")).toBe("inline-flex");
		expect(value(".sf-st::before", "content")).toBe('""');
		expect(value(".sf-st::before", "width")).toBe("7px");
		expect(value(".sf-st::before", "height")).toBe("7px");
		expect(value(".sf-st::before", "border-radius")).toBe("50%");
		expect(value(".sf-st::before", "background")).toBe("var(--sf-st-color)");
		// No rule paints the text with the stage colour.
		root.walkDecls((d) => {
			if (d.prop === "color") expect(d.value).not.toContain("--sf-st-color");
		});
	});

	it("draws a neutral stage as a hollow ring (P4)", () => {
		expect(value(".sf-st--neutral::before", "background")).toBe("transparent");
		expect(value(".sf-st--neutral::before", "border")).toBe("1.5px solid var(--sf-st-color)");
	});

	it("draws a value not in the list as a dashed ring with an italic ? (P2)", () => {
		expect(value(".sf-st--unknown::before", "border-style")).toBe("dashed");
		expect(value(".sf-st-q", "font-style")).toBe("italic");
		expect(value(".sf-st-q", "font-weight")).toBe("var(--font-normal)");
	});

	it("drops the old .sf-tl-st--* modifiers and keeps the .sf-tl-st mobile rules", () => {
		const selectors = allSelectors();
		expect(selectors.filter((s) => s.includes(".sf-tl-st--"))).toEqual([]);
		expect(selectors).toContain(".sf-tl-st");
		expect(selectors).toContain("body.is-mobile .sf-kb-card-meta .sf-tl-st");
		expect(selectors).toContain(".sf-kb-card-meta .sf-tl-st");
	});

	it("gives the Board column dot the badge shapes through its classes: ring, dashed ring (M2)", () => {
		expect(value(".sf-kb-col-dot.sf-st--neutral", "background")).toBe("transparent");
		expect(value(".sf-kb-col-dot.sf-st--neutral", "border")).toBe("1.5px solid var(--sf-st-color)");
		expect(value(".sf-kb-col-dot.sf-st--neutral", "box-sizing")).toBe("border-box");
		expect(value(".sf-kb-col-dot.sf-st--unknown", "border-style")).toBe("dashed");
	});

	it("draws a Board column not in the list dashed and transparent, its marker italic (M2)", () => {
		expect(value(".sf-kb-col--unknown", "background")).toBe("transparent");
		expect(value(".sf-kb-col--unknown", "border")).toBe("1px dashed var(--text-faint)");
		expect(value(".sf-kb-col--unknown .sf-kb-col-head", "border-bottom-style")).toBe("dashed");
		expect(value(".sf-kb-col-nil", "font-style")).toBe("italic");
		expect(value(".sf-kb-col-nil", "text-transform")).toBe("none");
		expect(value(".sf-kb-col-nil", "font-weight")).toBe("var(--font-normal)");
	});

	it("lets the Plotgrid cell badge ellipsize: block, nowrap, with the dot kept inline before the text", () => {
		const cell = ".sf-pg-cell-inner .sf-pg-cell-status";
		expect(value(cell, "display")).toBe("block");
		expect(value(cell, "white-space")).toBe("nowrap");
		expect(value(cell, "text-overflow")).toBe("ellipsis");
		expect(value(`${cell}::before`, "display")).toBe("inline-block");
		expect(value(`${cell}::before`, "vertical-align")).toBe("middle");
		expect(value(`${cell}::before`, "margin-right")).toBe("4px");
	});

	it("keeps the Plotgrid cell status uppercase 9 px above .sf-tl-st, coloured by the stage, not the plotline (P3, M5c)", () => {
		const cell = ".sf-pg-cell-inner .sf-pg-cell-status";
		expect(value(cell, "font-size")).toBe("9px");
		expect(value(cell, "text-transform")).toBe("uppercase");
		expect(value(cell, "color")).toBeUndefined();
		const selectors = allSelectors();
		expect(selectors).not.toContain(".sf-pg-cell-status");
		expect(selectors.filter((s) => s.includes(".sf-pg-cell-status--"))).toEqual([]);
		root.walkRules((rule) => {
			if (!rule.selector.includes("sf-pg-cell-status")) return;
			rule.walkDecls((d) => expect(d.value).not.toContain("--sf-pg-col-color"));
		});
	});

	it("shows a not-allowed cursor over a refused column, its cards included (P5, M3b)", () => {
		expect(value(".sf-kb-col--refuse", "cursor")).toBe("not-allowed");
		expect(value(".sf-kb-col--refuse .sf-kb-card", "cursor")).toBe("not-allowed");
	});
});

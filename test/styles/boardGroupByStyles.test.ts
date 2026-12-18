/**
 * boardGroupByStyles.test.ts — T3.3 (spec 019-kanban-group-by, Phase 3; PRD F2 AC-8).
 *
 * The Board's Group by styles: the Board bar (G1, G11), the "+ New …" target
 * (G3, G9a), the "No …" column and its hint (G2–G7), the drag outline on a
 * column's card area and on the whole "new" target (G8a, user decision
 * 2026-12-18), the act header's beat (G3), an unresolved header (G7), status
 * labels shown capitalised, and the "New chapter" dialog (G5). Obsidian
 * variables only, so the light theme follows (G12). styles.css is parsed with
 * postcss, as in kanbanCardTouchStyles.test.ts; the live run checks the look.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/mockups.html — G1–G12
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — User Interface & UX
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

const NEW = ".sf-kb-col--new";
const OVER_BODY = ".sf-kb-col--over .sf-kb-col-body";
const NEW_OVER = ".sf-kb-col--new.sf-kb-col--over";
const NEUTRAL = ".sf-kb-col--neutral";

describe("Board Group by styles (spec 019 T3.3, mockups G1–G12)", () => {
	it("styles the Board bar like the Timeline bar, and hides it off the Board tab (G1)", () => {
		expect(value(".sf-ws-kbbar", "display")).toBe("flex");
		expect(value(".sf-ws-kbbar", "align-items")).toBe("center");
		expect(value(".sf-ws-kbbar--hidden", "display")).toBe("none");
		expect(value(".sf-ws-kbbar-label", "color")).toBe("var(--text-muted)");
		expect(value(".sf-ws-kbbar-label", "font-size")).toBe("11px");
		expect(value(".sf-ws-kbkey-select", "font-size")).toBe("11px");
		expect(value(".sf-ws-kbkey-select", "height")).toBe("26px");
	});

	it("enlarges the Board bar on a phone (G11)", () => {
		expect(value("body.is-mobile .sf-ws-kbbar-label", "font-size")).toBe("12.5px");
		expect(value("body.is-mobile .sf-ws-kbkey-select", "font-size")).toBe("13px");
		expect(value("body.is-mobile .sf-ws-kbkey-select", "height")).toBe("32px");
	});

	it("draws the new target as a narrow dashed column (G3)", () => {
		expect(value(NEW, "border")).toBe("1px dashed var(--text-faint)");
		expect(value(NEW, "flex")).toBe("0 0 120px");
		expect(value(NEW, "min-width")).toBe("120px");
		expect(value(NEW, "max-width")).toBe("120px");
		expect(value(NEW, "background")).toBe("transparent");
		expect(value(NEW, "justify-content")).toBe("center");
	});

	it("outlines only the card area of a hovered column (G8a)", () => {
		expect(value(OVER_BODY, "outline")).toBe("2px solid var(--interactive-accent)");
		expect(value(OVER_BODY, "outline-offset")).toBe("-2px");
		expect(value(OVER_BODY, "border-radius")).toBe("0 0 var(--radius-m) var(--radius-m)");
		expect(value(".sf-kb-col--over", "outline")).toBeUndefined();
		expect(value(".sf-kb-col--over .sf-kb-col-head", "outline")).toBeUndefined();
	});

	it("outlines the whole new target while hovered (G9a)", () => {
		expect(value(NEW_OVER, "border-color")).toBe("var(--interactive-accent)");
		expect(value(NEW_OVER, "outline")).toBe("1px solid var(--interactive-accent)");
		expect(value(NEW_OVER, "color")).toBe("var(--text-normal)");
		expect(value(NEW_OVER, "background")).toBe("hsla(var(--interactive-accent-hsl), 0.1)");
	});

	it("draws the none column dashed and transparent (G2)", () => {
		expect(value(NEUTRAL, "border")).toBe("1px dashed var(--background-modifier-border)");
		expect(value(NEUTRAL, "background")).toBe("transparent");
		expect(value(`${NEUTRAL} .sf-kb-col-head`, "border-bottom-style")).toBe("dashed");
	});

	it("styles the column hint as the mockup's empty text (G2, G3)", () => {
		expect(value(".sf-kb-col-hint", "font-style")).toBe("italic");
		expect(value(".sf-kb-col-hint", "text-align")).toBe("center");
		expect(value(".sf-kb-col-hint", "color")).toBe("var(--text-faint)");
		expect(value(".sf-kb-col-hint", "font-size")).toBe("10.5px");
		expect(value(`${NEW_OVER} .sf-kb-col-hint`, "color")).toBe("var(--text-normal)");
	});

	it("draws the new target's hint upright, as in G3/G9", () => {
		expect(value(`${NEW} .sf-kb-col-hint`, "font-style")).toBe("normal");
	});

	it("keeps the act beat in normal case, regular weight and faint (G3)", () => {
		expect(value(".sf-kb-col-beat", "text-transform")).toBe("none");
		expect(value(".sf-kb-col-beat", "letter-spacing")).toBe("0");
		expect(value(".sf-kb-col-beat", "font-weight")).toBe("var(--font-normal)");
		expect(value(".sf-kb-col-beat", "color")).toBe("var(--text-faint)");
	});

	it("shows lowercase status labels capitalised through the header style (G2)", () => {
		expect(value(".sf-kb-col-head", "text-transform")).toBe("uppercase");
		expect(value(".sf-kb-col-label", "text-transform")).toBeUndefined();
	});

	it("draws an unresolved header faint and italic (G7)", () => {
		expect(value(".sf-kb-col-label--unresolved", "font-style")).toBe("italic");
		expect(value(".sf-kb-col-label--unresolved", "color")).toBe("var(--text-faint)");
	});

	it("styles the New chapter dialog (G5)", () => {
		expect(value(".sf-chapter-modal", "--dialog-width")).toBe("360px");
		expect(value(".sf-chapter-input", "width")).toBe("100%");
		expect(value(".sf-chapter-hint", "color")).toBe("var(--text-muted)");
		expect(value(".sf-chapter-hint", "font-size")).toBe("11.5px");
		expect(value(".sf-chapter-hint", "margin-top")).toBe("6px");
	});

	it("uses Obsidian variables, not fixed colours, in the new rules (G12)", () => {
		const targets = [
			".sf-ws-kbbar", ".sf-ws-kbbar-label", NEW, OVER_BODY, NEW_OVER, NEUTRAL, ".sf-kb-col-hint",
			".sf-kb-col-beat", ".sf-kb-col-label--unresolved", ".sf-chapter-hint",
		];
		for (const target of targets) {
			for (const d of declsFor(target)) expect(d.value, `${target} ${d.prop}`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
		}
	});
});

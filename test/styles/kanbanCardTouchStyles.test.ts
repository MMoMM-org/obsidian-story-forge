/**
 * kanbanCardTouchStyles.test.ts — T2.4 (spec 018-kanban-card-fields, Phase 2; F4 AC-4).
 *
 * On a touch screen the character and location names on a Kanban card are not
 * links: they take no pointer events, so a tap falls through to the card body
 * (inspect, as today), and they are drawn without the link colour so nothing
 * looks tappable that is not (mockup K9). The card text grows to the K9 sizes.
 * ADR-4: CSS only, the same rules under `body.is-mobile` and under
 * `@media (hover: none)` (a body class and a media query cannot share one
 * selector). Not `body.is-phone`: desktop's mobile emulation and tablets never
 * set it (spec 017 T5.4). styles.css is parsed with postcss, as in
 * chipTouchStyles.test.ts (whose helpers are local there, so a small local copy
 * lives here); jsdom cannot evaluate the media query, so the live run checks
 * the visual result.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/requirements.md — F4 AC-4
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-4
 * @ref docs/XDD/specs/018-kanban-card-fields/mockups.html — K9
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type AtRule, type Declaration, type Document, type Node, type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const CSS_PATH = join(__dirname, "..", "..", "styles.css");
const BODY_PREFIX = "body.is-mobile ";

const PILL_NAME = ".sf-kb-pill-name[data-sf-link]";
const LOC_NAME = ".sf-kb-card-loc[data-sf-link]";
const NAMES = [PILL_NAME, LOC_NAME] as const;

type TouchContext = "body.is-mobile" | "@media (hover: none)";
const CONTEXTS: readonly TouchContext[] = ["body.is-mobile", "@media (hover: none)"];

/** K9 sizes (mockup `.phone …` rules) mapped onto the Kanban card classes. */
const K9_SIZES: ReadonlyArray<[selector: string, prop: string, value: string]> = [
	[".sf-kb-card", "padding", "8px 10px"],
	[".sf-kb-card-title", "font-size", "15px"],
	[".sf-kb-card-subtitle", "font-size", "13px"],
	[".sf-kb-pill", "font-size", "12.5px"],
	[".sf-kb-pill", "padding", "1px 8px"],
	// The unresolved pill's 1px dashed border comes out of the padding.
	[".sf-kb-pill.sf-kb-pill--unresolved", "padding", "1px 7px"],
	[".sf-kb-card-loc", "font-size", "13px"],
	[".sf-kb-card-meta .sf-tl-st", "font-size", "11.5px"],
	[".sf-kb-card-day", "font-size", "11.5px"],
	[".sf-kb-card-words", "font-size", "11.5px"],
];

const root: Root = postcss.parse(readFileSync(CSS_PATH, "utf8"), { from: CSS_PATH });

function inHoverNone(rule: Rule): boolean {
	let node: Node | Document | undefined = rule.parent ?? undefined;
	while (node && node.type !== "root" && node.type !== "document") {
		if (node.type === "atrule") {
			const at = node as AtRule;
			if (at.name === "media" && /\(\s*hover:\s*none\s*\)/.test(at.params)) return true;
		}
		node = node.parent ?? undefined;
	}
	return false;
}

/** The selector with its touch context stripped, or null when it is not in that context. */
function inContext(context: TouchContext, rule: Rule, selector: string): string | null {
	const s = selector.trim().replace(/\s+/g, " ");
	if (context === "body.is-mobile") return s.startsWith(BODY_PREFIX) ? s.slice(BODY_PREFIX.length) : null;
	return inHoverNone(rule) ? s : null;
}

/** Every declaration whose rule selects exactly `target` in `context`. */
function declsFor(context: TouchContext, target: string): Declaration[] {
	const out: Declaration[] = [];
	root.walkRules((rule) => {
		if (rule.selectors.some((s) => inContext(context, rule, s) === target)) rule.walkDecls((d) => void out.push(d));
	});
	return out;
}

function value(context: TouchContext, target: string, prop: string): string | undefined {
	return [...declsFor(context, target)].reverse().find((d) => d.prop === prop)?.value.trim();
}

/** All Kanban card rules in `context`, as "selector { prop: value }" lines. */
function kanbanTouchRules(context: TouchContext): string[] {
	const out: string[] = [];
	root.walkRules((rule) => {
		for (const s of rule.selectors) {
			const bare = inContext(context, rule, s);
			if (bare === null || !bare.includes(".sf-kb-")) continue;
			rule.walkDecls((d) => void out.push(`${bare} { ${d.prop}: ${d.value.trim()} }`));
		}
	});
	return out.sort();
}

describe("Kanban card touch rules (F4 AC-4, K9, ADR-4)", () => {
	it("touch makes Kanban names inert under body.is-mobile", () => {
		for (const name of NAMES) {
			expect(value("body.is-mobile", name, "pointer-events"), name).toBe("none");
		}
	});

	it("touch makes Kanban names inert under (hover: none)", () => {
		for (const name of NAMES) {
			expect(value("@media (hover: none)", name, "pointer-events"), name).toBe("none");
		}
	});

	it("touch draws names without link colour", () => {
		for (const context of CONTEXTS) {
			expect(value(context, PILL_NAME, "color"), `${context} pill`).toBe("var(--text-normal)");
			expect(value(context, LOC_NAME, "color"), `${context} location`).toBe("var(--text-muted)");
			for (const name of NAMES) {
				expect(value(context, name, "cursor"), `${context} ${name} cursor`).toBe("default");
				expect(value(context, name, "text-decoration"), `${context} ${name} underline`).toBe("none");
			}
		}
	});

	it("touch enlarges the card text as in K9", () => {
		for (const context of CONTEXTS) {
			for (const [selector, prop, expected] of K9_SIZES) {
				expect(value(context, selector, prop), `${context} ${selector} ${prop}`).toBe(expected);
			}
		}
	});

	it("both touch blocks carry the same rules", () => {
		const mobile = kanbanTouchRules("body.is-mobile");
		expect(mobile.length).toBeGreaterThan(0);
		expect(kanbanTouchRules("@media (hover: none)")).toEqual(mobile);
	});
});

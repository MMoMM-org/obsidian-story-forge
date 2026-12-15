/**
 * chipTouchStyles.test.ts — T5.1 (spec 017-relation-editing, Phase 5; F6).
 *
 * On a touch device there is no hover, so the chip row's × and "+ link" must be
 * visible and tappable as drawn: at least 32 px each way, never hidden, never
 * pulled over a neighbour by a negative margin. The touch layer applies on
 * `body.is-mobile` (Obsidian running as the mobile app: phone, tablet, and
 * desktop's mobile emulation) and under `@media (hover: none)` (touch screens
 * outside the mobile app). Not `body.is-phone`: the emulation at a wide window
 * sets `is-tablet` instead, and keeps hover (T5.4 live run). styles.css is parsed with postcss, so a rule is
 * found by its selector and context, not by its position in the file. The
 * visual result is checked in the live run (T5.4).
 *
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F6 AC-1, AC-2
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K8
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type AtRule, type Declaration, type Document, type Node, type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const CSS_PATH = join(__dirname, "..", "..", "styles.css");
const TAP_TARGETS = [".sf-ed-chip-x", ".sf-ed-chip-add"] as const;
const MIN_TAP_PX = 32;

type TouchContext = "body.is-mobile" | "@media (hover: none)";
const CONTEXTS: readonly TouchContext[] = ["body.is-mobile", "@media (hover: none)"];

const root: Root = postcss.parse(readFileSync(CSS_PATH, "utf8"), { from: CSS_PATH });

/** Selector targets `cls` itself (the last compound), with no pseudo-class like :hover. */
function targets(selector: string, cls: string): boolean {
	const last = selector.trim().split(/\s+|>|\+|~/).filter(Boolean).pop() ?? "";
	return last === cls;
}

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

/** Every declaration that reaches `cls` in `context`. */
function declsFor(context: TouchContext, cls: string): Declaration[] {
	const out: Declaration[] = [];
	root.walkRules((rule) => {
		const hit = rule.selectors.some((s) =>
			targets(s, cls) && (context === "body.is-mobile" ? s.trim().startsWith("body.is-mobile ") : inHoverNone(rule)),
		);
		if (hit) rule.walkDecls((d) => void out.push(d));
	});
	return out;
}

function px(decls: readonly Declaration[], prop: string): number {
	const d = [...decls].reverse().find((x) => x.prop === prop);
	const m = d ? /^(\d+(?:\.\d+)?)px$/.exec(d.value.trim()) : null;
	return m ? Number(m[1]) : 0;
}

const HIDES = (d: Declaration): boolean =>
	(d.prop === "opacity" && Number.parseFloat(d.value) === 0)
	|| (d.prop === "display" && d.value.trim() === "none")
	|| (d.prop === "visibility" && d.value.trim() === "hidden");

describe("chip touch targets (F6, K8)", () => {
	for (const context of CONTEXTS) {
		for (const cls of TAP_TARGETS) {
			it(`${context}: ${cls} is at least ${MIN_TAP_PX}px wide and tall`, () => {
				const decls = declsFor(context, cls);
				expect(px(decls, "min-height"), "min-height").toBeGreaterThanOrEqual(MIN_TAP_PX);
				expect(px(decls, "min-width"), "min-width").toBeGreaterThanOrEqual(MIN_TAP_PX);
			});

			it(`${context}: ${cls} is not pulled over its neighbours by a negative margin`, () => {
				const negative = declsFor(context, cls).filter((d) => d.prop.startsWith("margin") && /(^|\s)-\d/.test(d.value));
				expect(negative.map((d) => d.toString())).toEqual([]);
			});
		}
	}

	it("no rule anywhere hides the × (it never depends on hover)", () => {
		const hiding: string[] = [];
		root.walkRules((rule) => {
			if (!rule.selectors.some((s) => s.includes(".sf-ed-chip-x"))) return;
			rule.walkDecls((d) => { if (HIDES(d)) hiding.push(`${rule.selector} { ${d.toString()} }`); });
		});
		expect(hiding).toEqual([]);
	});

	it("no chip rule keys on body.is-phone (desktop mobile emulation and tablets never set it)", () => {
		const phoneOnly: string[] = [];
		root.walkRules((rule) => {
			for (const s of rule.selectors) {
				if (/\bbody\.is-phone\b/.test(s) && s.includes(".sf-ed-chip")) phoneOnly.push(s.trim());
			}
		});
		expect(phoneOnly).toEqual([]);
	});
});

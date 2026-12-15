/**
 * wikilinkText — the one parser for a stored link string (spec 017, ADR-6).
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-6
 * @ref docs/XDD/specs/017-relation-editing/requirements.md — F4 AC-1, AC-2
 */

import { describe, expect, it } from "vitest";
import {
	isWikilink,
	stripLinkSuffix,
	toWikilink,
	wikilinkLabel,
	wikilinkTarget,
} from "links/wikilinkText";

describe("wikilinkLabel", () => {
	it("shows the alias of an aliased link", () => {
		expect(wikilinkLabel("[[A|b]]")).toBe("b");
	});

	it("shows the target of a plain link", () => {
		expect(wikilinkLabel("[[A]]")).toBe("A");
	});

	it("drops a heading suffix when there is no alias", () => {
		expect(wikilinkLabel("[[A#h]]")).toBe("A");
	});

	it("prefers the alias over a heading", () => {
		expect(wikilinkLabel("[[A#h|b]]")).toBe("b");
	});

	it("returns plain text unchanged", () => {
		expect(wikilinkLabel("Elke Stoneway")).toBe("Elke Stoneway");
	});

	it("falls back to the target when the alias is empty", () => {
		expect(wikilinkLabel("[[A|]]")).toBe("A");
	});

	it("returns an empty link as written", () => {
		expect(wikilinkLabel("[[]]")).toBe("[[]]");
	});
});

describe("wikilinkTarget", () => {
	it("takes the target of an aliased link", () => {
		expect(wikilinkTarget("[[A|b]]")).toBe("A");
	});

	it("drops heading and alias", () => {
		expect(wikilinkTarget("[[A#h|b]]")).toBe("A");
	});

	it("drops a heading suffix", () => {
		expect(wikilinkTarget("[[A#h]]")).toBe("A");
	});

	it("reads the embed form", () => {
		expect(wikilinkTarget("![[img.png]]")).toBe("img.png");
	});

	it("returns null for a non-link", () => {
		expect(wikilinkTarget("a/b.png")).toBeNull();
		expect(wikilinkTarget("https://example.com/x.png")).toBeNull();
	});

	it("gives an empty target, not null, for empty brackets (nothing to resolve)", () => {
		expect(wikilinkTarget("[[]]")).toBe("");
	});
});

describe("stripLinkSuffix", () => {
	it("drops alias and heading", () => {
		expect(stripLinkSuffix("a/b.png|alias#x")).toBe("a/b.png");
	});
});

describe("isWikilink", () => {
	it("accepts a link with surrounding whitespace", () => {
		expect(isWikilink("  [[A]]  ")).toBe(true);
		expect(isWikilink("![[img.png]]")).toBe(true);
	});

	it("rejects plain text and empty brackets", () => {
		expect(isWikilink("A")).toBe(false);
		expect(isWikilink("[[]]")).toBe(false);
	});
});

describe("toWikilink", () => {
	it("wraps plain text", () => {
		expect(toWikilink("A")).toBe("[[A]]");
	});

	it("leaves an embed unchanged", () => {
		expect(toWikilink("![[a.png]]")).toBe("![[a.png]]");
	});

	it("never double-wraps", () => {
		expect(toWikilink("[[A]]")).toBe("[[A]]");
	});

	it("trims whitespace", () => {
		expect(toWikilink("  A  ")).toBe("[[A]]");
		expect(toWikilink("  [[A]] ")).toBe("[[A]]");
	});
});

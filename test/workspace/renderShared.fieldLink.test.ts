/**
 * renderShared.fieldLink.test.ts — one definition of "a name" shared by Timeline and
 * Kanban (ADR-3). Kanban needs names without Tab stops; Timeline keeps its Tab stops.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/plan/phase-2.md (T2.1)
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-3
 */

import { describe, it, expect } from "vitest";
import { augmentEl } from "../__mocks__/obsidian";
import { fieldLink } from "workspace/renderShared";

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

describe("fieldLink", () => {
	it("resolved name is a link and a Tab stop by default", () => {
		const el = fieldLink(host(), "sf-x", "Mira", "Characters/Mira.md");
		expect(el.textContent).toBe("Mira");
		expect(el.classList.contains("sf-x")).toBe(true);
		expect(el.getAttribute("data-sf-link")).toBe("Characters/Mira.md");
		expect(el.getAttribute("role")).toBe("link");
		expect(el.getAttribute("tabindex")).toBe("0");
	});

	it("tabStop false leaves the link out of the Tab order", () => {
		const el = fieldLink(host(), "sf-x", "Mira", "Characters/Mira.md", { tabStop: false });
		expect(el.getAttribute("data-sf-link")).toBe("Characters/Mira.md");
		expect(el.getAttribute("role")).toBe("link");
		expect(el.hasAttribute("tabindex")).toBe(false);
	});

	it("unresolved name has no link marker", () => {
		const el = fieldLink(host(), "sf-x", "Ghost", "");
		expect(el.textContent).toBe("Ghost");
		expect(el.hasAttribute("data-sf-link")).toBe(false);
		expect(el.hasAttribute("role")).toBe(false);
		expect(el.hasAttribute("tabindex")).toBe(false);
	});

	it("unresolved name carries the given tooltip", () => {
		const el = fieldLink(host(), "sf-x", "Ghost", "", { unresolvedTitle: "No note for Ghost" });
		expect(el.getAttribute("title")).toBe("No note for Ghost");
	});

	it("unresolved name has no tooltip when none is given", () => {
		const el = fieldLink(host(), "sf-x", "Ghost", "");
		expect(el.hasAttribute("title")).toBe(false);
	});
});

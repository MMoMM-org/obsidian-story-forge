/**
 * stageStyle.test.ts — one stage style for every status badge (spec 020 T1.4, ADR-3).
 *
 * A stage in the list that is named like a `_forge` stage keeps its forge colour; any
 * other stage in the list is neutral; a value not in the list is always neutral and
 * marked unknown, even when it is named like a `_forge` stage (Complex Logic table).
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Internal API Changes, Complex Logic
 * @ref docs/XDD/specs/020-management-view-config/mockups.html — M1b, M5, M10
 */

import { describe, it, expect } from "vitest";
import { augmentEl } from "../__mocks__/obsidian";
import { FORGE_STAGES } from "workspace/sceneStages";
import { FORGE_STAGE_TONES, appendStatusBadge, stageStyle } from "workspace/renderShared";

function host(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

const CUSTOM = ["todo", "writing", "done"] as const;

describe("FORGE_STAGE_TONES", () => {
	it("holds exactly the six forge stages", () => {
		expect([...FORGE_STAGE_TONES]).toEqual([...FORGE_STAGES]);
	});
});

describe("stageStyle", () => {
	it("in the list and a forge name → its forge class", () => {
		expect(stageStyle("draft", FORGE_STAGES)).toEqual({ cls: "sf-st sf-st--draft", known: true });
		expect(stageStyle("done", CUSTOM)).toEqual({ cls: "sf-st sf-st--done", known: true });
	});

	it("in the list but not a forge name → neutral", () => {
		expect(stageStyle("writing", CUSTOM)).toEqual({ cls: "sf-st sf-st--neutral", known: true });
	});

	it("not in the list → neutral and unknown", () => {
		expect(stageStyle("wip", CUSTOM)).toEqual({ cls: "sf-st sf-st--neutral sf-st--unknown", known: false });
	});

	it("a forge name not in the list is neutral and unknown, never its forge colour", () => {
		expect(stageStyle("draft", CUSTOM)).toEqual({ cls: "sf-st sf-st--neutral sf-st--unknown", known: false });
	});

	it("matches the list exactly (case-sensitive)", () => {
		expect(stageStyle("Draft", FORGE_STAGES).known).toBe(false);
	});
});

describe("appendStatusBadge", () => {
	it("a stage in the list: sf-tl-st base class plus the stage style, name as text", () => {
		const parent = host();
		const badge = appendStatusBadge(parent, "draft", FORGE_STAGES);
		expect(badge).not.toBeNull();
		expect(badge!.parentElement).toBe(parent);
		expect(badge!.className).toBe("sf-tl-st sf-st sf-st--draft");
		expect(badge!.textContent).toBe("draft");
		expect(badge!.querySelector(".sf-st-q")).toBeNull();
		expect(badge!.hasAttribute("title")).toBe(false);
		expect(badge!.hasAttribute("aria-label")).toBe(false);
	});

	it("appends extraCls (the Plotgrid's sf-pg-cell-status)", () => {
		const badge = appendStatusBadge(host(), "writing", CUSTOM, "sf-pg-cell-status");
		expect(badge!.className).toBe("sf-tl-st sf-st sf-st--neutral sf-pg-cell-status");
	});

	it("a value not in the list gets the ? mark, a title and an aria label", () => {
		const badge = appendStatusBadge(host(), "draft", CUSTOM, "sf-pg-cell-status");
		expect(badge!.className).toBe("sf-tl-st sf-st sf-st--neutral sf-st--unknown sf-pg-cell-status");
		expect(badge!.firstChild?.textContent).toBe("draft");
		const q = badge!.querySelector("span.sf-st-q");
		expect(q).not.toBeNull();
		expect(q!.textContent).toBe("?");
		expect(q!.getAttribute("aria-hidden")).toBe("true");
		expect(badge!.getAttribute("title")).toBe("Not in the stage list");
		expect(badge!.getAttribute("aria-label")).toBe("draft, not in the stage list");
	});

	it("an empty status draws nothing", () => {
		const parent = host();
		expect(appendStatusBadge(parent, "", FORGE_STAGES)).toBeNull();
		expect(parent.childElementCount).toBe(0);
	});
});

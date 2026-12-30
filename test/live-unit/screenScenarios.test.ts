/**
 * The signed-off mockup is the registry: every state must be captured by a scenario or declared
 * unreachable with a reason, exactly once (live-testing.md §2, spec 011 T9.3).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkCoverage, isCovered, parseMockupStates, screenshotName, variantsFor } from "../live/mockups";
import { SCENARIOS, UNREACHABLE } from "../live/screenScenarios";

const MOCKUPS = path.resolve(__dirname, "../../docs/XDD/specs/011-configurable-entity-tags/mockups.html");
const html = fs.readFileSync(MOCKUPS, "utf8");

describe("parseMockupStates", () => {
	it("reads spec 011's signed-off states in document order", () => {
		expect(parseMockupStates(html).map((s) => s.id)).toEqual([
			"E1a", "E1b", "E1c", "E1f", "E1d", "E1e", "E2a",
			"E3a", "E3b", "E3c", "E3d", "E3e", "E4a", "E5a", "E5b", "E5c", "E6a", "E6b",
		]);
	});

	it("keeps the title and the refs tagged in the caption", () => {
		const e1b = parseMockupStates(html).find((s) => s.id === "E1b");
		expect(e1b).toEqual({ id: "E1b", title: "Character overridden; setting-only change", refs: ["PRD F3-AC3", "D2"] });
	});

	it("ignores markup that is not a state caption and refuses a duplicate id", () => {
		const one = `<figcaption><b>E9a · One.</b> text <span class="mk-tag prop">proposed</span></figcaption>`;
		expect(parseMockupStates(`<p><b>E8a · not a caption</b></p>${one}`)).toEqual([{ id: "E9a", title: "One", refs: [] }]);
		expect(() => parseMockupStates(one + one)).toThrow(/E9a appears twice/);
		// CodeQL (PR #69): one pass of tag removal can leave a tag built from the pieces.
		const [state] = parseMockupStates(`<figcaption><b>E9b · A <<i>script> tag <span class="mk-tag sdd">D<<b>x>1</span></b></figcaption>`);
		expect(state?.title).not.toMatch(/[<>]/);
	});
});

describe("checkCoverage", () => {
	it("SCENARIOS plus UNREACHABLE cover the mockup exactly", () => {
		const report = checkCoverage(parseMockupStates(html).map((s) => s.id), Object.keys(SCENARIOS), UNREACHABLE);
		expect(report).toEqual({ missing: [], unknown: [], both: [], noReason: [] });
	});

	it("every unreachable state has a reason that says why", () => {
		for (const [key, reason] of Object.entries(UNREACHABLE)) expect(reason.length, key).toBeGreaterThan(40);
	});

	it("names a missing state, an unknown one, one listed twice and one without a reason", () => {
		const r = checkCoverage(["E1a", "E1b", "E1c"], ["E1a", "E1c", "E9z"], { E1c: "x", "E1a@phone": " " });
		expect(r).toEqual({ missing: ["E1b"], unknown: ["E9z"], both: ["E1c"], noReason: ["E1a@phone"] });
		expect(isCovered(r)).toBe(false);
	});

	it("a device-scoped key does not cover the whole state", () => {
		expect(checkCoverage(["E4a"], [], { "E4a@phone": "no hover" }).missing).toEqual(["E4a"]);
	});
});

describe("variants and names", () => {
	it("captures desktop and phone in light and dark by default, minus device-scoped keys", () => {
		expect(variantsFor("E3a", undefined, {})).toHaveLength(4);
		expect(variantsFor("E3a", undefined, { "E3a@phone": "r" })).toEqual([
			{ device: "desktop", theme: "light" },
			{ device: "desktop", theme: "dark" },
		]);
		expect(variantsFor("E3a", undefined, { "E3a@desktop-dark": "r" })).toHaveLength(3);
	});

	it("the 400 px dark states are captured only that way", () => {
		expect(SCENARIOS["E1e"]?.variants).toEqual([{ device: "narrow", theme: "dark" }]);
		expect(SCENARIOS["E3e"]?.variants).toEqual([{ device: "narrow", theme: "dark" }]);
	});

	it("names files by state, device, theme and tile", () => {
		expect(screenshotName("E3a", { device: "phone", theme: "dark" })).toBe("E3a-phone-dark.png");
		expect(screenshotName("E3a", { device: "desktop", theme: "light" }, 2)).toBe("E3a-desktop-light-p2.png");
		expect(() => screenshotName("../x", { device: "phone", theme: "dark" })).toThrow(/not a mockup state id/);
		expect(() => screenshotName("E3a", { device: "phone", theme: "dark" }, 0)).toThrow(/tile/);
	});

	it("takes a state id without a letter suffix (spec 021's C3, S1) and still refuses other shapes", () => {
		expect(screenshotName("C3", { device: "desktop", theme: "light" })).toBe("C3-desktop-light.png");
		expect(screenshotName("S1", { device: "phone", theme: "dark" })).toBe("S1-phone-dark.png");
		for (const bad of ["S1-confirm", "c3", "C", "C3ab", "3a", "../C3", ""]) {
			expect(() => screenshotName(bad, { device: "desktop", theme: "light" }), bad).toThrow(/not a mockup state id/);
		}
	});
});

describe("SCENARIOS", () => {
	it("every scenario names the refs it shows and a capture subject", () => {
		for (const [id, sc] of Object.entries(SCENARIOS)) {
			expect(sc.refs.length, id).toBeGreaterThan(0);
			expect(sc.subject, id).not.toBe("");
		}
	});
});

import { describe, expect, it } from "vitest";
import manifest from "../manifest.json";

describe("manifest.json", () => {
	it("minAppVersion is 1.13.0: the settings tab uses getSettingDefinitions() with no fallback (spec 013, #60)", () => {
		expect(manifest.minAppVersion).toBe("1.13.0");
	});
});

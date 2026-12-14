/**
 * Dataview query contract — T1.2 (spec 016).
 *
 * Pins the mock's `query` / `value` / `index` members to the shapes of
 * Dataview's real `plugin-api.ts` (CON-7): `query()` resolves a Result
 * (`{ successful: true, value }` or `{ successful: false, error }`), a TABLE
 * result carries `headers` + `values` rows, `value.isLink` recognises only
 * Link instances, and readiness is `index.initialized` plus the
 * `dataview:index-ready` metadataCache event.
 */

import { describe, it, expect, vi } from "vitest";
import { App, createMockDataviewApi } from "../__mocks__/obsidian";
import type { DataviewApi, DataviewQueryResult } from "types/dataview";

describe("Dataview mock — query()", () => {
	it("resolves a successful TABLE result with headers and rows", async () => {
		const dv = createMockDataviewApi();
		const mara = dv.link("Characters/Mara.md");
		dv.query.mockResolvedValueOnce({
			successful: true,
			value: { type: "table", headers: ["File", "role"], values: [[mara, "lead"]] },
		});

		const result = await dv.query("TABLE role FROM \"Characters\"", "Scenes/One.md");

		expect(result.successful).toBe(true);
		if (!result.successful) throw new Error("expected success");
		expect(result.value.type).toBe("table");
		if (result.value.type !== "table") throw new Error("expected table");
		expect(result.value.headers).toEqual(["File", "role"]);
		expect(result.value.values[0]?.[0]).toBe(mara);
		expect(dv.query).toHaveBeenCalledWith("TABLE role FROM \"Characters\"", "Scenes/One.md");
	});

	it("resolves a successful LIST result with values", async () => {
		const dv = createMockDataviewApi();
		const mara = dv.link("Characters/Mara.md");
		dv.query.mockResolvedValueOnce({ successful: true, value: { type: "list", values: [mara] } });

		const result = await dv.query("LIST FROM \"Characters\"");

		if (!result.successful) throw new Error("expected success");
		expect(result.value).toEqual({ type: "list", values: [mara] });
	});

	it("resolves a failure with an error string and no value", async () => {
		const dv = createMockDataviewApi();
		dv.query.mockResolvedValueOnce({ successful: false, error: "Parsing failed" });

		const result = await dv.query("TABLE nonsense ((");

		expect(result).toEqual({ successful: false, error: "Parsing failed" });
		expect("value" in result).toBe(false);
	});

	it("defaults to a successful empty LIST, never a bare value", async () => {
		const dv = createMockDataviewApi();

		const result = await dv.query("LIST");

		expect(result).toEqual({ successful: true, value: { type: "list", values: [] } });
	});
});

describe("Dataview mock — value.isLink / value.toString", () => {
	it("isLink recognises mock links and rejects look-alike plain objects and strings", () => {
		const dv = createMockDataviewApi();

		expect(dv.value.isLink(dv.link("Characters/Mara.md"))).toBe(true);
		expect(dv.value.isLink({ path: "Characters/Mara.md", type: "file", embed: false })).toBe(false);
		expect(dv.value.isLink("[[Mara]]")).toBe(false);
		expect(dv.value.isLink(null)).toBe(false);
	});

	it("link() carries a vault path, optional display and file type", () => {
		const dv = createMockDataviewApi();
		const link = dv.link("Characters/Mara.md", "Mara Vey");

		expect(link.path).toBe("Characters/Mara.md");
		expect(link.display).toBe("Mara Vey");
		expect(link.type).toBe("file");
		expect(link.embed).toBe(false);
	});

	it("toString renders links as Dataview markdown, arrays joined, nulls as \\-", () => {
		const dv = createMockDataviewApi();

		expect(dv.value.toString(dv.link("Characters/Mara.md"))).toBe("[[Characters/Mara.md|Mara]]");
		expect(dv.value.toString(dv.link("Characters/Mara.md", "Mara Vey"))).toBe(
			"[[Characters/Mara.md|Mara Vey]]",
		);
		expect(dv.value.toString(["a", 2, true])).toBe("a, 2, true");
		expect(dv.value.toString("plain")).toBe("plain");
		expect(dv.value.toString(null)).toBe("\\-");
		expect(dv.value.toString(undefined)).toBe("\\-");
	});
});

describe("Dataview mock — index readiness", () => {
	it("index.initialized defaults to true and can be toggled", () => {
		const dv = createMockDataviewApi();
		expect(dv.index.initialized).toBe(true);

		const cold = createMockDataviewApi({ initialized: false });
		expect(cold.index.initialized).toBe(false);
		cold.index.initialized = true;
		expect(cold.index.initialized).toBe(true);
	});

	it("dataview:index-ready on metadataCache reaches registered listeners", () => {
		const app = new App();
		const listener = vi.fn();
		app.metadataCache.on("dataview:index-ready", listener);

		app.metadataCache.trigger("dataview:index-ready");

		expect(listener).toHaveBeenCalledTimes(1);
	});
});

describe("Dataview mock — structural fit", () => {
	it("is assignable to the DataviewApi declaration src/ code is typed against", () => {
		const dv: DataviewApi = createMockDataviewApi();
		const shape: DataviewQueryResult = { type: "list", values: [] };
		expect(typeof dv.query).toBe("function");
		expect(shape.type).toBe("list");
	});
});

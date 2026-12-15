/**
 * runSectionQuery tests — spec 016 T3.3.
 *
 * Contract (SDD/ADR-1, SDD/Error Handling):
 *  - reads the view note's single ```dataview block and runs it through
 *    dvApi.query(source, subjectPath) — the subject path is the originFile
 *  - rewrites [[this]] to the subject's full-path wikilink (shared helper with
 *    DataviewDqlEngine)
 *  - maps a table result to {ok,type:"table",headers,rows} and a list result
 *    to {ok,type:"list",rows}
 *  - successful:false → {ok:false,error} with Dataview's raw error
 *  - TASK / CALENDAR (by keyword or by result type) → "Sections support TABLE and LIST queries."
 *  - no block / two blocks / a dataviewjs block → "The view note has no single dataview block."
 *  - never throws: Dataview gone, missing note, failing read, throwing query
 */

import { describe, it, expect, vi } from "vitest";
import { App, TFile, createMockDataviewApi, wireDataviewApi } from "../__mocks__/obsidian";
import { runSectionQuery } from "sections/SectionQuery";
import { rewriteThisLink } from "engines/rewriteThisLink";

const VIEW = "Story Forge/sections/appears-in.md";
const SUBJECT = "20 Canon/Characters/Mara Quill.md";
const NO_SINGLE_BLOCK = "The view note has no single dataview block.";
const TABLE_LIST_ONLY = "Sections support TABLE and LIST queries.";

function fence(body: string, lang = "dataview"): string {
	return "```" + lang + "\n" + body + "\n```\n";
}

function makeApp(noteContent: string | null): App {
	const app = new App();
	if (noteContent === null) {
		vi.mocked(app.vault.getAbstractFileByPath).mockReturnValue(null);
	} else {
		vi.mocked(app.vault.getAbstractFileByPath).mockReturnValue(new TFile());
		vi.mocked(app.vault.read).mockResolvedValue(noteContent);
		vi.mocked(app.vault.cachedRead).mockResolvedValue(noteContent);
	}
	return app;
}

function setup(noteContent: string | null) {
	const app = makeApp(noteContent);
	const dvApi = createMockDataviewApi();
	wireDataviewApi(app, dvApi);
	return { app, dvApi };
}

describe("rewriteThisLink", () => {
	it("rewrites every exact [[this]] token to the subject's path wikilink without .md", () => {
		expect(rewriteThisLink("LIST FROM [[this]] WHERE x = [[this]]", "A/B c.md"))
			.toBe("LIST FROM [[A/B c]] WHERE x = [[A/B c]]");
	});

	it("leaves [[this note]] and text without the token unchanged", () => {
		expect(rewriteThisLink("LIST FROM [[this note]]", "A.md")).toBe("LIST FROM [[this note]]");
	});
});

describe("runSectionQuery", () => {
	it("passes the view's query and the subject path as originFile to dvApi.query", async () => {
		const { app, dvApi } = setup("Intro\n\n" + fence("LIST FROM #scene"));

		await runSectionQuery(app, VIEW, SUBJECT);

		expect(app.vault.getAbstractFileByPath).toHaveBeenCalledWith(VIEW);
		expect(dvApi.query).toHaveBeenCalledTimes(1);
		expect(dvApi.query).toHaveBeenCalledWith("LIST FROM #scene\n", SUBJECT);
	});

	it("rewrites [[this]] to the subject's wikilink before querying", async () => {
		const { app, dvApi } = setup(fence("LIST FROM [[this]]"));

		await runSectionQuery(app, VIEW, SUBJECT);

		const source = vi.mocked(dvApi.query).mock.calls[0]?.[0];
		expect(source).toBe("LIST FROM [[20 Canon/Characters/Mara Quill]]\n");
	});

	it("maps a table result to headers and rows", async () => {
		const { app, dvApi } = setup(fence("TABLE WITHOUT ID file.link AS Scene"));
		const link = dvApi.link("10 Manuscript/Scene 1.md");
		vi.mocked(dvApi.query).mockResolvedValue({
			successful: true,
			value: { type: "table", headers: ["Scene", "Day"], values: [[link, 3]] },
		});

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: true, type: "table", headers: ["Scene", "Day"], rows: [[link, 3]] });
	});

	it("maps a list result to rows", async () => {
		const { app, dvApi } = setup(fence("LIST"));
		vi.mocked(dvApi.query).mockResolvedValue({
			successful: true,
			value: { type: "list", values: ["a", 2] },
		});

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: true, type: "list", rows: ["a", 2] });
	});

	it("returns Dataview's raw error when the query is not successful", async () => {
		const { app, dvApi } = setup(fence("TABLE FROM"));
		vi.mocked(dvApi.query).mockResolvedValue({ successful: false, error: "Unexpected end of input" });

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: "Unexpected end of input" });
	});

	it.each([
		["TASK FROM #scene"],
		["calendar file.ctime"],
		["  // a comment\n\n  Task WHERE !completed"],
	])("refuses a TASK/CALENDAR query (%j) without querying", async (body) => {
		const { app, dvApi } = setup(fence(body));

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: TABLE_LIST_ONLY });
		expect(dvApi.query).not.toHaveBeenCalled();
	});

	it("refuses a result whose type is neither table nor list", async () => {
		const { app, dvApi } = setup(fence("LIST"));
		vi.mocked(dvApi.query).mockResolvedValue({ successful: true, value: { type: "task", values: [] } });

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: TABLE_LIST_ONLY });
	});

	it("does not mistake a TABLE whose fields mention task for a TASK query", async () => {
		const { app, dvApi } = setup(fence("TABLE task AS Task"));

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(dvApi.query).toHaveBeenCalled();
		expect(result.ok).toBe(true);
	});

	it.each([
		["no block", "Just prose, no query."],
		["two blocks", fence("LIST") + "\n" + fence("TABLE x")],
		["a dataviewjs block", fence("dv.list([])", "dataviewjs")],
	])("returns the SDD message for %s", async (_label, content) => {
		const { app, dvApi } = setup(content);

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: NO_SINGLE_BLOCK });
		expect(dvApi.query).not.toHaveBeenCalled();
	});

	it("returns an error result when the view note is missing", async () => {
		const { app } = setup(null);

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.error).toContain(VIEW);
	});

	it("returns an error result when reading the view note fails", async () => {
		const { app } = setup(fence("LIST"));
		vi.mocked(app.vault.read).mockRejectedValue(new Error("EIO"));
		vi.mocked(app.vault.cachedRead).mockRejectedValue(new Error("EIO"));

		await expect(runSectionQuery(app, VIEW, SUBJECT)).resolves.toMatchObject({ ok: false });
	});

	it("returns an error result, without throwing, when Dataview is gone at query time", async () => {
		const app = makeApp(fence("LIST"));
		// No wireDataviewApi: the planner saw Dataview, it has since been disabled.

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: "Dataview is not available." });
	});

	it("returns an error result when dvApi.query itself throws", async () => {
		const { app, dvApi } = setup(fence("LIST"));
		vi.mocked(dvApi.query).mockRejectedValue(new Error("index exploded"));

		const result = await runSectionQuery(app, VIEW, SUBJECT);

		expect(result).toEqual({ ok: false, error: "index exploded" });
	});
});

/**
 * boardGrouping.test.ts — spec 019 T1.2: GROUPINGS, boardModel, newColumnValue,
 * groupField, toFrontmatter.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-1.md — T1.2
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — Internal API, Implementation Examples, Complex Logic
 */

import { describe, it, expect } from "vitest";
import { App, TFile, createMockTFile } from "../__mocks__/obsidian";
import { commitMany } from "inspector/frontmatterWriter";
import type { Link, SceneRow } from "workspace/workspaceModel";
import {
	BOARD_GROUP_BY,
	BOARD_GROUP_LABEL,
	STATUS_VOCAB,
	boardModel,
	groupField,
	newColumnValue,
	toFrontmatter,
	type BoardColumn,
	type BoardContext,
	type BoardGroupBy,
} from "workspace/boardGrouping";
import { stageStyle } from "workspace/renderShared";
import { FORGE_STAGES } from "workspace/sceneStages";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function row(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ basename: o.title, path: `${o.title}.md` }),
		title: o.title,
		act: o.act ?? null,
		actText: o.actText ?? "",
		chapter: o.chapter ?? "",
		order: o.order ?? null,
		storyDay: o.storyDay ?? null,
		when: o.when ?? "",
		status: o.status ?? "",
		pov: o.pov ?? null,
		location: o.location ?? null,
		characters: o.characters ?? [],
		plotline: o.plotline ?? null,
		plotlines: o.plotlines ?? [],
		beat: o.beat ?? "",
		beatName: o.beatName ?? "",
		beatPath: o.beatPath ?? "",
		wordcount: o.wordcount ?? null,
		subtitle: o.subtitle ?? "",
	};
}

const link = (name: string, path = `Characters/${name}.md`): Link => ({ name, path });

const ctx = (o: Partial<BoardContext> = {}): BoardContext => ({
	statuses: o.statuses ?? STATUS_VOCAB,
	characters: o.characters ?? [],
	locations: o.locations ?? [],
});

const textOfValue = (c: BoardColumn): string => (c.value?.kind === "text" ? c.value.text : "");
const keys = (cols: BoardColumn[]): string[] => cols.map((c) => c.key);
const labels = (cols: BoardColumn[]): string[] => cols.map((c) => c.label);
const titles = (scenes: SceneRow[]): string[] => scenes.map((s) => s.title);
const col = (cols: BoardColumn[], key: string): BoardColumn => {
	const c = cols.find((x) => x.key === key);
	if (c === undefined) throw new Error(`no column ${key} in ${keys(cols).join(", ")}`);
	return c;
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

describe("BOARD_GROUP_BY / BOARD_GROUP_LABEL / STATUS_VOCAB", () => {
	it("lists the groupings in G1b order with their labels", () => {
		expect(BOARD_GROUP_BY).toEqual(["status", "act", "chapter", "pov", "location"]);
		expect(BOARD_GROUP_BY.map((g) => BOARD_GROUP_LABEL[g])).toEqual(["Status", "Act", "Chapter", "POV", "Location"]);
	});

	it("STATUS_VOCAB is the six statuses in order", () => {
		expect(STATUS_VOCAB).toEqual(["idea", "outline", "draft", "revised", "done", "final"]);
	});

	it("STATUS_VOCAB is the FORGE_STAGES fallback list, not a copy", () => {
		expect(STATUS_VOCAB).toBe(FORGE_STAGES);
	});
});

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

describe("boardModel — status", () => {
	it("draws today's status board for a scope never grouped: six statuses then none", () => {
		const cols = boardModel([], "status", ctx());
		expect(keys(cols)).toEqual([
			"status:idea", "status:outline", "status:draft", "status:revised", "status:done", "status:final", "none",
		]);
		expect(labels(cols)).toEqual(["idea", "outline", "draft", "revised", "done", "final", "No status"]);
		expect(cols.map((c) => c.role)).toEqual(["value", "value", "value", "value", "value", "value", "none"]);
	});

	it("emits the none column even when it is empty", () => {
		const cols = boardModel([row({ title: "A", status: "draft" })], "status", ctx());
		const none = col(cols, "none");
		expect(none.scenes).toEqual([]);
		expect(none.value).toBeNull();
	});

	it("puts an empty status in none, and a value not in the list in its own column", () => {
		const cols = boardModel(
			[row({ title: "Pub", status: "published" }), row({ title: "Empty", status: "" })],
			"status",
			ctx(),
		);
		expect(titles(col(cols, "none").scenes)).toEqual(["Empty"]);
		expect(titles(col(cols, "status:published").scenes)).toEqual(["Pub"]);
		expect(col(cols, "status:published").role).toBe("unknown");
	});

	it("value columns carry the stage classes of stageStyle; none and other groupings carry none; no color", () => {
		const stages = ["todo", "writing", "done"];
		const cols = boardModel([row({ title: "D", status: "draft" })], "status", ctx({ statuses: stages }));
		for (const c of cols.filter((x) => x.role === "value" || x.role === "unknown")) {
			expect(c.stageClass, c.key).toBe(stageStyle(textOfValue(c), stages).cls);
		}
		expect(col(cols, "status:done").stageClass).toBe("sf-st sf-st--done");
		expect(col(cols, "status:todo").stageClass).toBe("sf-st sf-st--neutral");
		expect(col(cols, "status:draft").stageClass).toBe("sf-st sf-st--neutral sf-st--unknown");
		expect(col(cols, "none").stageClass).toBeUndefined();
		expect(cols.every((c) => !("color" in c))).toBe(true);
	});

	it("non-status groupings have no stage class and no colour", () => {
		const rows = [row({ title: "A", act: 1, chapter: "1", status: "draft", pov: link("Mara") })];
		for (const g of BOARD_GROUP_BY.filter((x) => x !== "status")) {
			const cols = boardModel(rows, g, ctx({ characters: [link("Mara")] }));
			expect(cols.every((c) => c.stageClass === undefined && !("color" in c)), g).toBe(true);
		}
	});
});

// ---------------------------------------------------------------------------
// Status — a stage list of its own (spec 020 T2.1, SDD Implementation Examples)
// ---------------------------------------------------------------------------

describe("boardModel — status with values not in the stage list", () => {
	const stages = ["todo", "writing", "done"];
	const sdd = (): SceneRow[] => [
		row({ title: "S1", status: "todo" }),
		row({ title: "S2", status: "writing" }),
		row({ title: "S3", status: "draft" }),
		row({ title: "S4", status: "outline" }),
		row({ title: "S5", status: "draft" }),
		row({ title: "S6", status: "" }),
		row({ title: "S7", status: "done" }),
	];

	it("draws the list in order, then values not in the list in code-unit order, then none", () => {
		const cols = boardModel(sdd(), "status", ctx({ statuses: stages }));
		expect(keys(cols)).toEqual([
			"status:todo", "status:writing", "status:done", "status:draft", "status:outline", "none",
		]);
		expect(cols.map((c) => c.role)).toEqual(["value", "value", "value", "unknown", "unknown", "none"]);
		expect(cols.map((c) => titles(c.scenes))).toEqual([["S1"], ["S2"], ["S7"], ["S3", "S5"], ["S4"], ["S6"]]);
		expect(col(cols, "status:draft").value).toEqual({ kind: "text", text: "draft" });
		expect(col(cols, "none").label).toBe("No status");
	});

	it("draws every list stage even when empty", () => {
		const cols = boardModel([row({ title: "A", status: "draft" })], "status", ctx({ statuses: stages }));
		expect(keys(cols)).toEqual(["status:todo", "status:writing", "status:done", "status:draft", "none"]);
		expect(col(cols, "status:todo").scenes).toEqual([]);
	});

	it("orders unknown values by code unit, not by locale (Draft before draft, Z before a)", () => {
		const rows = ["draft", "a", "Draft", "Z", "b"].map((status, i) => row({ title: `S${i}`, status }));
		const cols = boardModel(rows, "status", ctx({ statuses: stages }));
		expect(keys(cols).filter((k) => k.startsWith("status:") && !stages.includes(k.slice(7)))).toEqual([
			"status:Draft", "status:Z", "status:a", "status:b", "status:draft",
		]);
	});

	it("an unknown column exists only while a scene holds the value", () => {
		const cols = boardModel([row({ title: "A", status: "todo" })], "status", ctx({ statuses: stages }));
		expect(cols.some((c) => c.role === "unknown")).toBe(false);
	});

	it("a forge name not in the list is unknown and neutral", () => {
		const cols = boardModel([row({ title: "A", status: "final" })], "status", ctx({ statuses: stages }));
		expect(col(cols, "status:final").role).toBe("unknown");
		expect(col(cols, "status:final").stageClass).toBe("sf-st sf-st--neutral sf-st--unknown");
	});
});

// ---------------------------------------------------------------------------
// Act
// ---------------------------------------------------------------------------

describe("boardModel — act", () => {
	const vault = (): SceneRow[] => [
		row({ title: "S3", act: 1, order: 30, beatName: "The Failing Light" }),
		row({ title: "S1", act: 1, order: 10, beatName: "The Failing Light" }),
		row({ title: "S2", act: 1, order: 20, beatName: "The Failing Light" }),
		row({ title: "S4", act: 2, order: 40, beatName: "The Gathering Dark" }),
		row({ title: "S6", act: 2, order: 60, beatName: "The Gathering Dark" }),
		row({ title: "S5", act: 2, order: 50, beatName: "The Gathering Dark" }),
	];

	it("traces the test vault: Act 1, Act 2 with beat labels, then new, then none", () => {
		const cols = boardModel(vault(), "act", ctx());
		expect(keys(cols)).toEqual(["act:1", "act:2", "new", "none"]);
		expect(labels(cols)).toEqual([
			"Act 1 · The Failing Light", "Act 2 · The Gathering Dark", "New act", "No act",
		]);
		expect(cols.map((c) => c.role)).toEqual(["value", "value", "new", "none"]);
		expect(titles(col(cols, "act:1").scenes)).toEqual(["S1", "S2", "S3"]);
		expect(titles(col(cols, "act:2").scenes)).toEqual(["S4", "S5", "S6"]);
		expect(col(cols, "act:1").value).toEqual({ kind: "number", n: 1 });
		expect(col(cols, "new").scenes).toEqual([]);
		expect(col(cols, "new").value).toBeNull();
		expect(col(cols, "none").scenes).toEqual([]);
	});

	it("labels an act whose scenes disagree on the beat as Act N alone", () => {
		const cols = boardModel(
			[row({ title: "A", act: 1, beatName: "X" }), row({ title: "B", act: 1, beatName: "Y" })],
			"act",
			ctx(),
		);
		expect(col(cols, "act:1").label).toBe("Act 1");
		expect(col(cols, "act:1").labelParts).toBeUndefined();
	});

	it("carries a shared beat apart from the label's head, for the header (G3)", () => {
		const cols = boardModel(vault(), "act", ctx());
		expect(col(cols, "act:1").labelParts).toEqual({ head: "Act 1", beat: "The Failing Light" });
		expect(col(cols, "act:2").labelParts).toEqual({ head: "Act 2", beat: "The Gathering Dark" });
		expect(col(cols, "new").labelParts).toBeUndefined();
		expect(col(cols, "none").labelParts).toBeUndefined();
	});

	it("a text act and other groupings carry no beat", () => {
		const acts = boardModel([row({ title: "A", actText: "II", beatName: "X" })], "act", ctx());
		expect(col(acts, "act:t:II").labelParts).toBeUndefined();
		const chapters = boardModel([row({ title: "A", chapter: "1", beatName: "X" })], "chapter", ctx());
		expect(chapters.every((c) => c.labelParts === undefined)).toBe(true);
	});

	it("sorts numeric acts ascending", () => {
		const cols = boardModel(
			[row({ title: "A", act: 10 }), row({ title: "B", act: 2 }), row({ title: "C", act: 1 })],
			"act",
			ctx(),
		);
		expect(keys(cols)).toEqual(["act:1", "act:2", "act:10", "new", "none"]);
	});

	it("gives a text act its own column after the numbers, before new", () => {
		const cols = boardModel(
			[row({ title: "T", actText: "II" }), row({ title: "N", act: 2 }), row({ title: "Z", actText: "Coda" })],
			"act",
			ctx(),
		);
		expect(keys(cols)).toEqual(["act:2", "act:t:Coda", "act:t:II", "new", "none"]);
		const ii = col(cols, "act:t:II");
		expect(ii.value).toEqual({ kind: "text", text: "II" });
		expect(ii.label).toBe("Act II");
		expect(titles(ii.scenes)).toEqual(["T"]);
	});

	it("puts a whole-number string act in the numeric column it names", () => {
		const cols = boardModel(
			[row({ title: "Quoted", actText: "2" }), row({ title: "Plain", act: 2 }), row({ title: "Neg", actText: " -1 " })],
			"act",
			ctx(),
		);
		expect(keys(cols)).toEqual(["act:-1", "act:2", "new", "none"]);
		expect(titles(col(cols, "act:2").scenes)).toEqual(["Plain", "Quoted"]);
		expect(col(cols, "act:2").value).toEqual({ kind: "number", n: 2 });
		expect(col(cols, "act:-1").value).toEqual({ kind: "number", n: -1 });
	});

	it("keeps a non-integer string act as text (II, 2.5)", () => {
		const cols = boardModel(
			[row({ title: "R", actText: "II" }), row({ title: "F", actText: "2.5" }), row({ title: "N", act: 1 })],
			"act",
			ctx(),
		);
		expect(keys(cols)).toEqual(["act:1", "act:t:2.5", "act:t:II", "new", "none"]);
	});

	it("newColumnValue counts a whole-number string act", () => {
		const cols = boardModel([row({ title: "N", act: 1 }), row({ title: "Q", actText: "4" })], "act", ctx());
		expect(newColumnValue(cols, "act")).toEqual({ kind: "number", n: 5 });
	});

	it("puts a scene without an act in none", () => {
		const cols = boardModel([row({ title: "Loose" })], "act", ctx());
		expect(titles(col(cols, "none").scenes)).toEqual(["Loose"]);
	});

	it("newColumnValue is max numeric act + 1", () => {
		const cols = boardModel(vault(), "act", ctx());
		expect(newColumnValue(cols, "act")).toEqual({ kind: "number", n: 3 });
	});

	it("newColumnValue is 1 when there are no numeric acts", () => {
		expect(newColumnValue(boardModel([], "act", ctx()), "act")).toEqual({ kind: "number", n: 1 });
		const textOnly = boardModel([row({ title: "T", actText: "II" })], "act", ctx());
		expect(newColumnValue(textOnly, "act")).toEqual({ kind: "number", n: 1 });
	});

	it("newColumnValue is null for the other groupings", () => {
		for (const g of ["status", "chapter", "pov", "location"] as const) {
			expect(newColumnValue(boardModel([], g, ctx()), g)).toBeNull();
		}
	});
});

// ---------------------------------------------------------------------------
// Chapter
// ---------------------------------------------------------------------------

describe("boardModel — chapter", () => {
	it("orders chapters naturally: 1, 1a, 2, 10, Prologue", () => {
		const rows = ["10", "2", "1a", "1", "Prologue"].map((c) => row({ title: `S${c}`, chapter: c }));
		const cols = boardModel(rows, "chapter", ctx());
		expect(keys(cols)).toEqual([
			"chapter:1", "chapter:1a", "chapter:2", "chapter:10", "chapter:Prologue", "new", "none",
		]);
	});

	it("puts values starting with a digit before the others", () => {
		const rows = ["Appendix", "3", "Prologue"].map((c) => row({ title: `S${c}`, chapter: c }));
		expect(keys(boardModel(rows, "chapter", ctx()))).toEqual([
			"chapter:3", "chapter:Appendix", "chapter:Prologue", "new", "none",
		]);
	});

	it("labels digit-led values Chapter N and others as written; then New chapter, No chapter", () => {
		const rows = [row({ title: "A", chapter: "1" }), row({ title: "B", chapter: "Prologue" })];
		const cols = boardModel(rows, "chapter", ctx());
		expect(labels(cols)).toEqual(["Chapter 1", "Prologue", "New chapter", "No chapter"]);
		expect(col(cols, "chapter:1").value).toEqual({ kind: "text", text: "1" });
	});

	it("puts a scene without a chapter in none", () => {
		const cols = boardModel([row({ title: "Loose" })], "chapter", ctx());
		expect(titles(col(cols, "none").scenes)).toEqual(["Loose"]);
	});

	it("does not read the stage list (#142: the New chapter write passes none)", () => {
		const rows = [row({ title: "A", chapter: "draft" }), row({ title: "B", chapter: "2", status: "done" })];
		const without = boardModel(rows, "chapter", ctx({ statuses: [] }));
		expect(boardModel(rows, "chapter", ctx({ statuses: ["draft", "done"] }))).toEqual(without);
		expect(keys(without)).toEqual(["chapter:2", "chapter:draft", "new", "none"]);
	});
});

// ---------------------------------------------------------------------------
// POV / location
// ---------------------------------------------------------------------------

describe("boardModel — pov / location", () => {
	const chars = [link("Mara Stoneway"), link("Elke Stoneway"), link("Jonas Kell")];

	it("draws one column per ctx character, empty ones included, sorted by name, then none; no new", () => {
		const cols = boardModel([row({ title: "A", pov: link("Mara Stoneway") })], "pov", ctx({ characters: chars }));
		expect(keys(cols)).toEqual(["pov:Elke Stoneway", "pov:Jonas Kell", "pov:Mara Stoneway", "none"]);
		expect(labels(cols)).toEqual(["Elke Stoneway", "Jonas Kell", "Mara Stoneway", "No POV"]);
		expect(cols.some((c) => c.role === "new")).toBe(false);
		expect(titles(col(cols, "pov:Mara Stoneway").scenes)).toEqual(["A"]);
		expect(col(cols, "pov:Elke Stoneway").scenes).toEqual([]);
		expect(col(cols, "pov:Jonas Kell").value).toEqual({ kind: "link", link: link("Jonas Kell") });
	});

	it("gives a value outside ctx and an unresolved value columns of their own", () => {
		const outside = link("Abel Outsider", "Elsewhere/Abel Outsider.md");
		const ghost: Link = { name: "Ghost", path: "" };
		const cols = boardModel(
			[row({ title: "O", pov: outside }), row({ title: "G", pov: ghost }), row({ title: "N" })],
			"pov",
			ctx({ characters: chars }),
		);
		expect(keys(cols)).toEqual([
			"pov:Abel Outsider", "pov:Elke Stoneway", "pov:Ghost", "pov:Jonas Kell", "pov:Mara Stoneway", "none",
		]);
		expect(col(cols, "pov:Ghost").unresolved).toBe(true);
		expect(col(cols, "pov:Abel Outsider").unresolved).toBeFalsy();
		expect(col(cols, "pov:Mara Stoneway").unresolved).toBeFalsy();
		expect(titles(col(cols, "none").scenes)).toEqual(["N"]);
	});

	it("location groups by location over ctx.locations, with No location", () => {
		const locs = [link("The Salty Gull", "Locations/The Salty Gull.md"), link("Moonharbor", "Locations/Moonharbor.md")];
		const cols = boardModel(
			[row({ title: "A", location: locs[0] }), row({ title: "B" })],
			"location",
			ctx({ locations: locs, characters: chars }),
		);
		expect(keys(cols)).toEqual(["location:Moonharbor", "location:The Salty Gull", "none"]);
		expect(col(cols, "none").label).toBe("No location");
		expect(titles(col(cols, "location:The Salty Gull").scenes)).toEqual(["A"]);
	});

	it("keys and labels the column by Link.name, not the link's label", () => {
		const aliased: Link = { name: "Mara Stoneway", path: "Characters/Mara Stoneway.md", label: "Mara" };
		const cols = boardModel([row({ title: "A", pov: aliased })], "pov", ctx());
		expect(keys(cols)).toEqual(["pov:Mara Stoneway", "none"]);
		expect(col(cols, "pov:Mara Stoneway").label).toBe("Mara Stoneway");
	});
});

// ---------------------------------------------------------------------------
// All groupings
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32) so the property test is reproducible. */
function rng(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

describe("boardModel — all groupings", () => {
	it("places every row in exactly one column (property, 200 random boards)", () => {
		const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
		const people: (Link | null)[] = [null, link("Mara Stoneway"), link("Jonas Kell"), { name: "Ghost", path: "" }, link("Out", "X/Out.md")];
		const ctxChars = [link("Mara Stoneway"), link("Elke Stoneway")];
		for (let seed = 1; seed <= 200; seed++) {
			const r = rng(seed);
			const n = Math.floor(r() * 12);
			const rows: SceneRow[] = [];
			for (let i = 0; i < n; i++) {
				const actRoll = r();
				rows.push(row({
					title: `S${i}`,
					status: pick(r, ["", "idea", "draft", "final", "weird", "todo", "Draft", "a"]),
					act: actRoll < 0.6 ? pick(r, [0, 1, 2, 3]) : null,
					actText: actRoll >= 0.6 && actRoll < 0.8 ? pick(r, ["II", "Coda", "2", "2.5"]) : "",
					chapter: pick(r, ["", "1", "1a", "10", "Prologue"]),
					pov: pick(r, people),
					location: pick(r, people),
					order: r() < 0.8 ? Math.floor(r() * 50) : null,
				}));
			}
			const pool = ["idea", "draft", "final", "todo", "writing", "Draft"];
			const statuses = pool.filter(() => r() < 0.5);
			for (const g of BOARD_GROUP_BY) {
				const cols = boardModel(rows, g, ctx({ statuses, characters: ctxChars, locations: ctxChars }));
				const placed = cols.flatMap((c) => c.scenes);
				expect(placed.length, `seed ${seed} ${g}`).toBe(rows.length);
				expect(new Set(placed).size, `seed ${seed} ${g}`).toBe(rows.length);
				expect(new Set(keys(cols)).size, `seed ${seed} ${g} unique keys`).toBe(cols.length);
			}
		}
	});

	it("orders cards by order (null last), then by title, in every grouping", () => {
		const rows = [
			row({ title: "Zulu", order: 5 }),
			row({ title: "Alpha", order: 5 }),
			row({ title: "None" }),
			row({ title: "First", order: 1 }),
		];
		for (const g of BOARD_GROUP_BY) {
			const cols = boardModel(rows, g, ctx());
			expect(titles(col(cols, "none").scenes), g).toEqual(["First", "Alpha", "Zulu", "None"]);
		}
	});
});

// ---------------------------------------------------------------------------
// groupField / toFrontmatter
// ---------------------------------------------------------------------------

describe("groupField", () => {
	it("returns the frontmatter key and field spec each grouping writes", () => {
		expect(groupField("status", STATUS_VOCAB)).toEqual({
			key: "status",
			field: { name: "status", type: "select", values: [...STATUS_VOCAB] },
		});
		expect(groupField("act", STATUS_VOCAB)).toEqual({ key: "act", field: { name: "act", type: "number" } });
		expect(groupField("chapter", STATUS_VOCAB)).toEqual({ key: "chapter", field: { name: "chapter", type: "text" } });
		expect(groupField("pov", STATUS_VOCAB)).toEqual({ key: "pov", field: { name: "pov", type: "relation" } });
		expect(groupField("location", STATUS_VOCAB)).toEqual({ key: "location", field: { name: "location", type: "relation" } });
	});

	it("status takes its select values from the stage list it is given, as a copy", () => {
		const stages = ["todo", "writing", "done"];
		const { field } = groupField("status", stages);
		expect(field).toEqual({ name: "status", type: "select", values: ["todo", "writing", "done"] });
		expect(field.type === "select" ? field.values : null).not.toBe(stages);
		expect(groupField("status", [], { kind: "text", text: "todo" }).field).toEqual({ name: "status", type: "select", values: [] });
	});

	it("every other grouping ignores the stage list", () => {
		for (const g of BOARD_GROUP_BY.filter((x) => x !== "status")) {
			expect(groupField(g, ["todo"]), g).toEqual(groupField(g, []));
		}
	});
});

describe("groupField — act value kind", () => {
	it("returns a text spec for a text act value", () => {
		expect(groupField("act", [], { kind: "text", text: "II" })).toEqual({ key: "act", field: { name: "act", type: "text" } });
	});

	it("returns the number spec for a number act value or no value", () => {
		expect(groupField("act", [], { kind: "number", n: 2 })).toEqual({ key: "act", field: { name: "act", type: "number" } });
		expect(groupField("act", [])).toEqual({ key: "act", field: { name: "act", type: "number" } });
	});

	it("other groupings ignore the value", () => {
		expect(groupField("chapter", [], { kind: "number", n: 1 })).toEqual(groupField("chapter", []));
		expect(groupField("status", STATUS_VOCAB, { kind: "text", text: "draft" })).toEqual(groupField("status", STATUS_VOCAB));
	});

	it("a text act column's value passes the writer's validation", async () => {
		const app = new App();
		const file = new TFile();
		file.path = "Scenes/S1.md";
		const cols = boardModel([row({ title: "T", actText: "II" })], "act", ctx());
		const value = col(cols, "act:t:II").value!;
		const { key, field } = groupField("act", [], value);
		const result = await commitMany(app, file, [{ key, value: toFrontmatter(value), field }]);
		expect(result).toEqual({ ok: true });
	});
});

describe("toFrontmatter", () => {
	it("text → string, number → number", () => {
		expect(toFrontmatter({ kind: "text", text: "1a" })).toBe("1a");
		expect(toFrontmatter({ kind: "number", n: 3 })).toBe(3);
	});

	it("link → [[name]], never the label", () => {
		const aliased: Link = { name: "Jonas Kell", path: "Characters/Jonas Kell.md", label: "Jonas" };
		expect(toFrontmatter({ kind: "link", link: aliased })).toBe("[[Jonas Kell]]");
		expect(toFrontmatter({ kind: "link", link: { name: "Ghost", path: "" } })).toBe("[[Ghost]]");
	});

	it("round-trips a POV column's value as the column's link name", () => {
		const groupBy: BoardGroupBy = "pov";
		const aliased: Link = { name: "Mara Stoneway", path: "Characters/Mara Stoneway.md", label: "Mara" };
		const cols = boardModel([row({ title: "A", pov: aliased })], groupBy, ctx());
		const value = col(cols, "pov:Mara Stoneway").value;
		expect(value).not.toBeNull();
		expect(toFrontmatter(value!)).toBe("[[Mara Stoneway]]");
	});
});

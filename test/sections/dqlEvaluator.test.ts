/**
 * The test DQL evaluator the section parity test relies on (spec 016 T2.1): the Dataview
 * semantics it claims, and that it refuses DQL outside its subset instead of guessing.
 */

import { describe, it, expect } from "vitest";
import { DqlLink, runDql, type DqlPage } from "../helpers/dqlEvaluator";

function page(path: string, tags: string[], fields: DqlPage["fields"] = {}, outlinks: string[] = []): DqlPage {
	return { path, name: path.replace(/\.md$/, ""), tags, etags: tags, fields, outlinks: new Set(outlinks) };
}

const SUBJECT = page("Mara.md", ["#canon", "#canon/character"]);
const PAGES = [
	SUBJECT,
	page("B.md", ["#s", "#s/child"], { pov: new DqlLink("Mara.md"), storyDay: 2 }, ["Mara.md"]),
	page("A.md", ["#s"], { characters: [new DqlLink("Mara.md")], storyDay: null }),
	page("C.md", ["#other"], {}, ["Mara.md"]),
];

const paths = (src: string): unknown[] => {
	const r = runDql(src, PAGES, "Mara.md");
	return r.type === "list" ? r.values.map((v) => (v instanceof DqlLink ? v.path : v)) : [];
};

describe("dqlEvaluator", () => {
	it("matches child tags with #tag, and [[]] lists pages linking to the open note", () => {
		expect(paths("LIST FROM #s SORT file.name ASC")).toEqual(["A.md", "B.md"]);
		expect(paths("LIST FROM #s/child")).toEqual(["B.md"]);
		expect(paths("LIST FROM [[]] SORT file.name ASC")).toEqual(["B.md", "C.md"]);
		expect(paths("LIST FROM [[]] AND #s")).toEqual(["B.md"]);
	});

	it("compares links by path through contains, in a value or a list", () => {
		expect(paths("LIST FROM #s WHERE contains(pov, this.file.link) OR contains(characters, this.file.link) SORT file.name ASC")).toEqual(["A.md", "B.md"]);
		expect(paths("LIST FROM #s WHERE contains(pov, this.file.link)")).toEqual(["B.md"]);
	});

	it("sorts null before every value, and DESC reverses the order", () => {
		expect(paths("LIST FROM #s SORT storyDay ASC")).toEqual(["A.md", "B.md"]);
		expect(paths("LIST FROM #s SORT storyDay DESC")).toEqual(["B.md", "A.md"]);
	});

	// Dataview src/expression/functions.ts: `contains` on an array calls `contains` again on each
	// element (string elements are substring-tested); `econtains` compares each element with `=`.
	it("contains substring-matches a list's string elements; econtains needs an equal element", () => {
		const tagged = [SUBJECT, page("T.md", ["#s"], { xs: ["#a/bc"] })];
		const run = (where: string): unknown[] => {
			const r = runDql(`LIST FROM #s WHERE ${where}`, tagged, "Mara.md");
			return r.type === "list" ? r.values.map((v) => (v instanceof DqlLink ? v.path : v)) : [];
		};
		expect(run('contains(xs, "#a/b")')).toEqual(["T.md"]);
		expect(run('econtains(xs, "#a/b")')).toEqual([]);
		expect(run('econtains(xs, "#a/bc")')).toEqual(["T.md"]);
		expect(run('contains("#a/bc", "#a/b")')).toEqual(["T.md"]);
	});

	it("choice picks its second argument when the first is truthy, else its third", () => {
		expect(paths('LIST WITHOUT ID choice(contains(pov, this.file.link), "pov", "other") FROM #s SORT file.name ASC')).toEqual(["other", "pov"]);
	});

	it("FLATTEN gives one row per list element, bound to the name", () => {
		const r = runDql("TABLE c AS Who FROM #s FLATTEN characters AS c WHERE file.name = \"A\"", PAGES, "Mara.md");
		expect(r.type === "table" ? r.values.map((row) => row.map((v) => (v instanceof DqlLink ? v.path : v))) : r).toEqual([["A.md", "Mara.md"]]);
	});

	it("TABLE draws the File column unless WITHOUT ID", () => {
		const withId = runDql("TABLE storyDay AS Day FROM #s/child", PAGES, "Mara.md");
		const withoutId = runDql("TABLE WITHOUT ID storyDay AS Day FROM #s/child", PAGES, "Mara.md");
		expect(withId.type === "table" && [withId.headers, withId.values[0]!.length]).toEqual([["File", "Day"], 2]);
		expect(withoutId.type === "table" && [withoutId.headers, withoutId.values]).toEqual([["Day"], [[2]]]);
	});

	it("reads a field named like an Object prototype member as a missing field, not a FLATTEN binding", () => {
		expect(paths("LIST WITHOUT ID constructor FROM #s")).toEqual([null, null]);
	});

	it.each([
		['a folder source', 'LIST FROM "10 Manuscript"'],
		["an unknown function", "LIST FROM #s WHERE startswith(file.name, \"A\")"],
		["a file field it does not model", "LIST WITHOUT ID file.folder FROM #s"],
		["an unknown clause", "LIST FROM #s GROUP BY status"],
		["an empty field path", "LIST WITHOUT ID this FROM #s"],
	])("refuses %s", (_label, src) => {
		expect(() => runDql(src, PAGES, "Mara.md")).toThrow(/dqlEvaluator/);
	});
});

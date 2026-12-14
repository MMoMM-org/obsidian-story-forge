/**
 * The test DQL evaluator the section parity test relies on (spec 016 T2.1): the Dataview
 * semantics it claims, and that it refuses DQL outside its subset instead of guessing.
 */

import { describe, it, expect } from "vitest";
import { DqlLink, runDql, type DqlPage } from "../helpers/dqlEvaluator";

function page(path: string, tags: string[], fields: DqlPage["fields"] = {}, outlinks: string[] = []): DqlPage {
	return { path, name: path.replace(/\.md$/, ""), tags, fields, outlinks: new Set(outlinks) };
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

	it("sorts null before every value", () => {
		expect(paths("LIST FROM #s SORT storyDay ASC")).toEqual(["A.md", "B.md"]);
	});

	it.each([
		['a folder source', 'LIST FROM "10 Manuscript"'],
		["an unknown function", "LIST FROM #s WHERE startswith(file.name, \"A\")"],
		["a file field it does not model", "LIST WITHOUT ID file.folder FROM #s"],
		["an unknown clause", "LIST FROM #s GROUP BY status"],
	])("refuses %s", (_label, src) => {
		expect(() => runDql(src, PAGES, "Mara.md")).toThrow(/dqlEvaluator/);
	});
});

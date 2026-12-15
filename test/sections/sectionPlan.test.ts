/**
 * sectionPlan.test.ts — `planSections`, the pure Codex section planner (spec 016 T3.2).
 *
 * Covers every row of the SDD's traced location example, the default order (built-ins in registry
 * order, then user sections by name), the stored order (unknown ids dropped, missing ids
 * appended), `off` (no form at all), the per-section source (view / native /
 * hidden-needs-dataview) and the empty-state fields each section carries.
 *
 * @ref docs/XDD/specs/016-catalog-sections/solution.md — Traced example, Error Handling, Complex Logic
 */
import { describe, expect, it } from "vitest";
import { planSections, type PlannedSection } from "sections/sectionPlan";
import { BUILT_IN_SECTIONS } from "sections/builtinSections";
import type { SchemaKind } from "schema/generatedKinds";
import type { ArtifactRecord, ArtifactRecords } from "../../src/artifacts/artifactTypes";
import type { CodexSections } from "../../src/types";
import type { SectionEmpty, ViewRecord } from "../../src/store/types";

function artifact(path: string): ArtifactRecord {
	return {
		path,
		sourceChecksum: "sha256:src",
		instanceChecksum: "sha256:inst",
		params: {} as ArtifactRecord["params"],
		pluginVersion: "0.0.0",
		tags: {} as ArtifactRecord["tags"],
	};
}

function sectionView(source: string, sectionKinds: SchemaKind[], extra: Partial<ViewRecord> = {}): ViewRecord {
	return {
		provenance: "imported",
		enabled: false,
		okayed: null,
		source,
		engine: "dataview-dql",
		command: false,
		kind: "section",
		sectionKinds,
		sectionEmpty: "native",
		surfaces: { anvil: false, workbench: false },
		...extra,
	};
}

interface Inputs {
	codexSections?: CodexSections;
	views?: Record<string, ViewRecord>;
	artifacts?: ArtifactRecords;
	files?: string[];
	dataviewReady?: boolean;
	/** `sf-empty` of view notes, by path; a path not listed reads as "native". */
	viewEmpty?: Record<string, SectionEmpty>;
}

function plan(kind: SchemaKind, i: Inputs = {}): PlannedSection[] {
	const files = new Set(i.files ?? []);
	return planSections(kind, {
		settings: { codexSections: i.codexSections ?? {} },
		views: i.views ?? {},
		artifacts: i.artifacts ?? {},
		fileExists: (p) => files.has(p),
		viewEmpty: (p) => i.viewEmpty?.[p] ?? "native",
		dataviewReady: i.dataviewReady ?? true,
	});
}

const ids = (p: PlannedSection[]): string[] => p.map((s) => s.id);

function find(p: PlannedSection[], id: string): PlannedSection {
	const s = p.find((x) => x.id === id);
	if (s === undefined) throw new Error(`section ${id} not planned`);
	return s;
}

// The SDD's traced example (location).
const TRACE: Inputs = {
	codexSections: { location: { order: ["v-events", "location.scenes-here"], off: [] } },
	artifacts: { "section/scenes-here": artifact("00 Meta/Sections/scenes-here.md") },
	views: { "v-events": sectionView("Notes/Views/events-here.md", ["location"]) },
	files: ["00 Meta/Sections/scenes-here.md", "Notes/Views/events-here.md"],
};

describe("planSections — traced example (location)", () => {
	it("1. candidates: the location built-in and the user section", () => {
		expect(new Set(ids(plan("location", TRACE)))).toEqual(new Set(["location.scenes-here", "v-events"]));
	});

	it("2./3. applies the stored order, drops nothing when off is empty", () => {
		expect(ids(plan("location", TRACE))).toEqual(["v-events", "location.scenes-here"]);
	});

	it("4a./4b. Dataview ready: both sections read their view note", () => {
		const p = plan("location", TRACE);
		expect(find(p, "location.scenes-here").source).toEqual({ type: "view", path: "00 Meta/Sections/scenes-here.md" });
		expect(find(p, "v-events").source).toEqual({ type: "view", path: "Notes/Views/events-here.md" });
	});

	it("4a'./4b'. Dataview not ready: the built-in falls back to native, the user section is hidden", () => {
		const p = plan("location", { ...TRACE, dataviewReady: false });
		expect(find(p, "location.scenes-here").source).toEqual({ type: "native" });
		expect(find(p, "v-events").source).toEqual({ type: "hidden-needs-dataview" });
	});
});

describe("planSections — candidates", () => {
	it("non-section records and sections for other kinds are not candidates", () => {
		const views = {
			v: { ...sectionView("V/v.md", ["location"]), kind: "view" as const },
			c: { ...sectionView("V/c.md", ["location"]), kind: "collection" as const },
			s: sectionView("V/s.md", ["character"]),
		};
		expect(ids(plan("location", { views }))).toEqual(["location.scenes-here"]);
	});

	it("a user section for two kinds appears in both", () => {
		const views = { both: sectionView("V/both.md", ["location", "character"]) };
		expect(ids(plan("location", { views }))).toContain("both");
		expect(ids(plan("character", { views }))).toContain("both");
	});

	it("a section record without sectionKinds is not a candidate", () => {
		const views = { x: sectionView("V/x.md", [], { sectionKinds: undefined }) };
		expect(ids(plan("location", { views }))).toEqual(["location.scenes-here"]);
	});
});

describe("planSections — order", () => {
	const views = {
		"id-z": sectionView("V/zeta.md", ["location"]),
		"id-a": sectionView("V/alpha.md", ["location"]),
		"id-m": sectionView("V/other.md", ["location"], { commandName: "Middle" }),
	};

	it("default order: built-in first, then user sections by name (not by id or insertion)", () => {
		expect(ids(plan("location", { views }))).toEqual(["location.scenes-here", "id-a", "id-m", "id-z"]);
	});

	it("unknown ids in order are dropped", () => {
		const codexSections = { location: { order: ["gone", "id-z", "location.nope", "id-a", "location.scenes-here", "id-m"], off: [] } };
		expect(ids(plan("location", { views, codexSections }))).toEqual(["id-z", "id-a", "location.scenes-here", "id-m"]);
	});

	it("missing ids are appended in default order (built-in, then user by name)", () => {
		const codexSections = { location: { order: ["id-z"], off: [] } };
		expect(ids(plan("location", { views, codexSections }))).toEqual(["id-z", "location.scenes-here", "id-a", "id-m"]);
	});

	it("a duplicated id in order is planned once", () => {
		const codexSections = { location: { order: ["id-a", "id-a"], off: [] } };
		expect(ids(plan("location", { views, codexSections }))).toEqual(["id-a", "location.scenes-here", "id-m", "id-z"]);
	});

	it("another kind's entry does not affect this kind", () => {
		const codexSections = { character: { order: ["id-z"], off: ["location.scenes-here", "id-a"] } };
		expect(ids(plan("location", { views, codexSections }))).toEqual(["location.scenes-here", "id-a", "id-m", "id-z"]);
	});
});

describe("planSections — off", () => {
	it("a built-in id in off is not planned in either form (no view, no native fallback)", () => {
		for (const dataviewReady of [true, false]) {
			const codexSections = { location: { order: [], off: ["location.scenes-here"] } };
			expect(ids(plan("location", { ...TRACE, codexSections, dataviewReady }))).toEqual(["v-events"]);
		}
	});

	it("a user id in off is not planned, Dataview ready or not", () => {
		for (const dataviewReady of [true, false]) {
			const codexSections = { location: { order: ["v-events", "location.scenes-here"], off: ["v-events"] } };
			expect(ids(plan("location", { ...TRACE, codexSections, dataviewReady }))).toEqual(["location.scenes-here"]);
		}
	});
});

describe("planSections — source per section", () => {
	it("built-in without an artifact record → native", () => {
		const s = find(plan("location", { files: ["00 Meta/Sections/scenes-here.md"] }), "location.scenes-here");
		expect(s.source).toEqual({ type: "native" });
	});

	it("built-in whose installed file is missing → native", () => {
		const s = find(plan("location", { artifacts: TRACE.artifacts }), "location.scenes-here");
		expect(s.source).toEqual({ type: "native" });
	});

	it("the fallback is per section: a missing built-in file leaves the user section's view intact", () => {
		const p = plan("location", { ...TRACE, files: ["Notes/Views/events-here.md"] });
		expect(p.find((s) => s.id === "location.scenes-here")?.source).toEqual({ type: "native" });
		expect(p.find((s) => s.id === "v-events")?.source).toEqual({ type: "view", path: "Notes/Views/events-here.md" });
	});

	it("the fallback is per section: a missing user view file leaves the built-in's view intact", () => {
		const p = plan("location", { ...TRACE, files: ["00 Meta/Sections/scenes-here.md"] });
		expect(p.find((s) => s.id === "location.scenes-here")?.source).toEqual({ type: "view", path: "00 Meta/Sections/scenes-here.md" });
	});

	it("a user section whose view note is missing stays a view source (the slot reports 'The view note <path> is missing.')", () => {
		const p = plan("location", { ...TRACE, files: ["00 Meta/Sections/scenes-here.md"] });
		expect(p.find((s) => s.id === "v-events")?.source).toEqual({ type: "view", path: "Notes/Views/events-here.md" });
	});

	it("Dataview not ready: built-in native even with its file present; user hidden even with its file present", () => {
		const p = plan("location", { ...TRACE, dataviewReady: false });
		expect(p.map((s) => s.source.type)).toEqual(["hidden-needs-dataview", "native"]);
	});
});

describe("planSections — labels and empty state", () => {
	it("a built-in carries its registry entry, label, empty 'native' and nativeEmpty", () => {
		const s = find(plan("location"), "location.scenes-here");
		const reg = BUILT_IN_SECTIONS.find((b) => b.id === "location.scenes-here");
		expect(s.builtIn).toBe(reg);
		expect(s.label).toBe("Scenes here");
		expect(s.empty).toBe("native");
		expect(s.nativeEmpty).toBe("No scenes here yet.");
	});

	it("every kind with a built-in plans exactly that built-in by default", () => {
		for (const b of BUILT_IN_SECTIONS) {
			const p = plan(b.kind);
			expect(ids(p)).toEqual([b.id]);
			expect(find(p, b.id).nativeEmpty).toBe(b.nativeEmpty);
		}
	});

	it("a user section is labelled with its view name (commandName, else the source basename)", () => {
		const views = {
			a: sectionView("Notes/Views/events-here.md", ["location"]),
			b: sectionView("Notes/Views/x.md", ["location"], { commandName: "Battles" }),
		};
		const p = plan("location", { views });
		expect(p.find((s) => s.id === "a")?.label).toBe("events-here");
		expect(p.find((s) => s.id === "b")?.label).toBe("Battles");
	});

	it("a user section carries its sectionEmpty and no builtIn / nativeEmpty", () => {
		const cases: SectionEmpty[] = ["native", "hide", { text: "Nothing happened here." }];
		for (const sectionEmpty of cases) {
			const views = { u: sectionView("V/u.md", ["location"], { sectionEmpty }) };
			const s = plan("location", { views }).find((x) => x.id === "u");
			expect(s?.empty).toEqual(sectionEmpty);
			expect(s?.builtIn).toBeUndefined();
			expect(s?.nativeEmpty).toBeUndefined();
		}
	});

	it("a built-in drawn from its installed view takes that note's sf-empty (C4a/C4b)", () => {
		const path = "00 Meta/Sections/scenes-here.md";
		const cases: SectionEmpty[] = ["hide", { text: "Not woven in yet." }, "native"];
		for (const empty of cases) {
			const s = find(plan("location", { ...TRACE, viewEmpty: { [path]: empty } }), "location.scenes-here");
			expect(s.source).toEqual({ type: "view", path });
			expect(s.empty).toEqual(empty);
			expect(s.nativeEmpty).toBe("No scenes here yet.");
		}
	});

	it("a built-in drawn natively ignores its note's sf-empty: the native list keeps its own empty text", () => {
		const path = "00 Meta/Sections/scenes-here.md";
		const s = find(plan("location", { ...TRACE, dataviewReady: false, viewEmpty: { [path]: "hide" } }), "location.scenes-here");
		expect(s.source).toEqual({ type: "native" });
		expect(s.empty).toBe("native");
	});

	it("a user section without sectionEmpty reads as 'native'", () => {
		const views = { u: sectionView("V/u.md", ["location"], { sectionEmpty: undefined }) };
		expect(plan("location", { views }).find((x) => x.id === "u")?.empty).toBe("native");
	});
});

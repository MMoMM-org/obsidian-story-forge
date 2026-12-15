/**
 * builtinSections.test.ts — the built-in section registry (spec 016 T3.1, SDD/ADR-5).
 *
 * Seven entries, one per kind's native relation section: unique `<kind>.<slug>` ids, a schema
 * kind, a shipped `section/<name>` artifact, the native header and empty text, and a `drawNative`
 * that draws exactly what the renderer drew inline before the hook existed.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { augmentEl } from "../__mocks__/obsidian";
import type { ArtifactIndex } from "../../src/artifacts/artifactTypes";
import { BUILT_IN_SECTIONS, type BuiltInSection } from "sections/builtinSections";
import { SCHEMA_KINDS } from "schema/generatedKinds";
import type { PanelDeps } from "panel/renderPanel";
import type { NoteContext } from "scoping/NoteContext";
import { KIND_LINKS, LIBRARY, NO_LINKS, kindContext, kindDeps, kindPanelHtml } from "../panel/kindSectionsFixtures";

type BuildArtifacts = (opts: { outDir: string }) => Promise<ArtifactIndex>;

let builtIds: Set<string>;
let outDir: string;
beforeAll(async () => {
	const { buildArtifacts } = (await import("../../scripts/build-artifacts.mjs")) as { buildArtifacts: BuildArtifacts };
	outDir = mkdtempSync(join(tmpdir(), "sf-builtin-sections-"));
	builtIds = new Set((await buildArtifacts({ outDir })).entries.map((e) => e.id));
});
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

const EXPECTED: Array<Pick<BuiltInSection, "id" | "kind" | "label" | "artifactId" | "nativeEmpty">> = [
	{ id: "character.appears-in", kind: "character", label: "Appears in", artifactId: "section/appears-in", nativeEmpty: "No scenes yet." },
	{ id: "location.scenes-here", kind: "location", label: "Scenes here", artifactId: "section/scenes-here", nativeEmpty: "No scenes here yet." },
	{ id: "object.appears-in", kind: "object", label: "Appears in", artifactId: "section/object-appears-in", nativeEmpty: "No scenes yet." },
	{ id: "lore.referenced-by", kind: "lore", label: "Referenced by", artifactId: "section/referenced-by", nativeEmpty: "Not referenced yet." },
	{ id: "plotline.scenes", kind: "plotline", label: "Scenes", artifactId: "section/plotline-scenes", nativeEmpty: "No scenes in this plotline yet." },
	{ id: "book.scenes", kind: "book", label: "Scenes", artifactId: "section/book-scenes", nativeEmpty: "No scenes in this book yet." },
	{ id: "scene.plotlines", kind: "scene", label: "Plotlines", artifactId: "section/scene-plotlines", nativeEmpty: "No plotlines yet." },
];

describe("BUILT_IN_SECTIONS", () => {
	it("has the seven native relation sections", () => {
		expect(BUILT_IN_SECTIONS.map(({ id, kind, label, artifactId, nativeEmpty }) => ({ id, kind, label, artifactId, nativeEmpty }))).toEqual(EXPECTED);
	});

	it("has unique ids of the form <kind>.<slug>", () => {
		const ids = BUILT_IN_SECTIONS.map((s) => s.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const s of BUILT_IN_SECTIONS) expect(s.id).toMatch(new RegExp(`^${s.kind}\\.[a-z][a-z-]*$`));
	});

	it("binds every entry to a schema kind", () => {
		for (const s of BUILT_IN_SECTIONS) expect(SCHEMA_KINDS).toContain(s.kind);
	});

	it("points every entry at an artifact the build ships", () => {
		for (const s of BUILT_IN_SECTIONS) expect(builtIds.has(s.artifactId), s.artifactId).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// Hook plumbing: wiring `drawNative` through `kindSections` yields the hook-less panel. The renderer
// and `drawNative` call the same drawer, so this proves the plumbing (the entry's drawer, its
// position, its deps), not the section's DOM: test/panel/kindSectionsBaseline.test.ts pins that to
// its pre-refactor snapshot.
// ---------------------------------------------------------------------------

describe.each([
	["without collections", undefined],
	["with collections", LIBRARY],
] as const)("drawNative (%s)", (_name, collections) => {
	it.each(EXPECTED.map((e) => [e.id] as const))("%s wired through the hook yields the hook-less panel", (id) => {
		const entry = BUILT_IN_SECTIONS.find((s) => s.id === id)!;
		const native = (d: PanelDeps) => (el: HTMLElement, ctx: NoteContext) => entry.drawNative(el, ctx, d);
		for (const links of [KIND_LINKS[entry.kind]!, NO_LINKS]) {
			expect(kindPanelHtml(entry.kind, links, collections, native)).toBe(kindPanelHtml(entry.kind, links, collections));
		}
	});
});

describe("drawNative empty state", () => {
	it.each(EXPECTED.map((e) => [e.id] as const))("%s shows its label and nativeEmpty text", (id) => {
		const entry = BUILT_IN_SECTIONS.find((s) => s.id === id)!;
		const el = augmentEl(document.createElement("div"));
		entry.drawNative(el, kindContext(entry.kind, NO_LINKS), kindDeps(undefined));
		expect(el.querySelector(".sf-sec-label")?.textContent).toBe(entry.label);
		expect(el.textContent).toContain(entry.nativeEmpty);
	});
});

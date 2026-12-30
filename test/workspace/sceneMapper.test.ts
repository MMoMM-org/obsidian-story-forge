/**
 * sceneMapper.test.ts — M5 Phase 2 (RED).
 *
 * The impure adapter: a scene TFile → SceneRow, reading metadataCache frontmatter +
 * frontmatterLinks and resolving pov/location/characters basenames and the beat alias.
 *
 * @ref docs/XDD/specs/006-declarative-views/plan/phase-2.md (T2.2)
 * @ref SDD/ADR-11 (beat → act label)
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	App,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
	type FrontmatterLinkCache,
} from "../__mocks__/obsidian";
import { mapSceneRow } from "workspace/sceneMapper";

describe("mapSceneRow", () => {
	let app: App;

	beforeEach(() => {
		app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockReturnValue(null);
	});

	it("maps flat fields, resolves relation basenames, and reads the beat alias", () => {
		const scene = createMockTFile({
			basename: "Scene 1 - The Extinguished Fire",
			path: "10 Manuscript/Wardens of Moonharbor/Scene 1 - The Extinguished Fire.md",
		});
		const mara = createMockTFile({ basename: "Mara Stoneway", path: "30 Canon/31 Characters/Mara Stoneway.md" });
		const tobias = createMockTFile({ basename: "Tobias Ferro", path: "30 Canon/31 Characters/Tobias Ferro.md" });
		const lighthouse = createMockTFile({ basename: "Moonharbor Lighthouse", path: "30 Canon/32 Locations/Moonharbor Lighthouse.md" });
		const beat = createMockTFile({ basename: "201 🎬 The Failing Light", path: "20 Planning/201 🎬 The Failing Light.md" });

		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null => {
			if (f === scene) {
				return createMockCachedMetadata({
					frontmatter: {
						title: "The Extinguished Fire",
						act: 1,
						chapter: "1",
						order: 1,
						storyDay: 1,
						when: "Night 1",
						status: "draft",
						wordcount: 210,
					},
					frontmatterLinks: [
						createMockFrontmatterLink("pov", "Mara Stoneway"),
						createMockFrontmatterLink("characters.0", "Mara Stoneway"),
						createMockFrontmatterLink("characters.1", "Tobias Ferro"),
						createMockFrontmatterLink("location", "Moonharbor Lighthouse"),
						createMockFrontmatterLink("plotlines.0", "The Dying Light"),
						createMockFrontmatterLink("beat", "201 🎬 The Failing Light"),
					],
				});
			}
			if (f === beat) {
				return createMockCachedMetadata({
					frontmatter: { title: "🎬 The Failing Light", aliases: ["The Failing Light"] },
				});
			}
			return null;
		});
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => {
			if (link === "Mara Stoneway") return mara;
			if (link === "Tobias Ferro") return tobias;
			if (link === "Moonharbor Lighthouse") return lighthouse;
			if (link === "201 🎬 The Failing Light") return beat;
			return null; // "The Dying Light" left unresolved on purpose
		});

		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.file).toBe(scene);
		expect(rowResult.title).toBe("The Extinguished Fire");
		expect(rowResult.act).toBe(1);
		expect(rowResult.order).toBe(1);
		expect(rowResult.storyDay).toBe(1);
		expect(rowResult.when).toBe("Night 1");
		expect(rowResult.status).toBe("draft");
		expect(rowResult.wordcount).toBe(210);
		expect(rowResult.pov).toEqual({ name: "Mara Stoneway", path: mara.path });
		expect(rowResult.location).toEqual({ name: "Moonharbor Lighthouse", path: lighthouse.path });
		expect(rowResult.characters).toEqual([
			{ name: "Mara Stoneway", path: mara.path },
			{ name: "Tobias Ferro", path: tobias.path },
		]);
		expect(rowResult.plotlines).toEqual(["The Dying Light"]); // raw, unresolved kept
		expect(rowResult.plotline).toEqual({ name: "The Dying Light", path: "" }); // unresolved → no path
		expect(rowResult.beat).toBe("201 🎬 The Failing Light");
		expect(rowResult.beatName).toBe("The Failing Light"); // from alias
		expect(rowResult.beatPath).toBe(beat.path);
	});

	it("falls back to the emoji-stripped beat title when the beat has no alias", () => {
		const scene = createMockTFile({ basename: "S", path: "S.md" });
		const beat = createMockTFile({ basename: "b", path: "20 Planning/b.md" });
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null => {
			if (f === scene) {
				return createMockCachedMetadata({
					frontmatter: { act: 2 },
					frontmatterLinks: [createMockFrontmatterLink("beat", "b")],
				});
			}
			if (f === beat) return createMockCachedMetadata({ frontmatter: { title: "🎬 The Gathering Dark" } });
			return null;
		});
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => (link === "b" ? beat : null));

		expect(mapSceneRow(app, scene).beatName).toBe("The Gathering Dark");
	});

	// #153: the API takes a linkpath, so a heading or block subpath must be dropped before the lookup.
	it.each(["b#Midpoint", "b#^block-1"])("resolves a beat link with a subpath (%s) to the beat note", (linktext) => {
		const scene = createMockTFile({ basename: "S", path: "S.md" });
		const beat = createMockTFile({ basename: "b", path: "20 Planning/b.md" });
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null => {
			if (f === scene) return createMockCachedMetadata({ frontmatter: { act: 2 }, frontmatterLinks: [createMockFrontmatterLink("beat", linktext)] });
			if (f === beat) return createMockCachedMetadata({ frontmatter: { title: "🎬 The Gathering Dark" } });
			return null;
		});
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => (link === "b" ? beat : null));

		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.beat).toBe(linktext);
		expect(rowResult.beatName).toBe("The Gathering Dark");
		expect(rowResult.beatPath).toBe(beat.path);
	});

	it("uses placeholders for a bare scene (no frontmatter) and title = basename", () => {
		const scene = createMockTFile({ basename: "Untitled Scene", path: "Untitled Scene.md" });
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({}));

		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.title).toBe("Untitled Scene");
		expect(rowResult.act).toBeNull();
		expect(rowResult.order).toBeNull();
		expect(rowResult.storyDay).toBeNull();
		expect(rowResult.when).toBe("");
		expect(rowResult.status).toBe("");
		expect(rowResult.pov).toBeNull();
		expect(rowResult.location).toBeNull();
		expect(rowResult.characters).toEqual([]);
		expect(rowResult.plotline).toBeNull();
		expect(rowResult.plotlines).toEqual([]);
		expect(rowResult.beat).toBe("");
		expect(rowResult.beatName).toBe("");
		expect(rowResult.beatPath).toBe("");
		expect(rowResult.wordcount).toBeNull();
	});

	it("leaves beatName empty when the beat link is unresolved", () => {
		const scene = createMockTFile({ basename: "S", path: "S.md" });
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null =>
			f === scene
				? createMockCachedMetadata({ frontmatterLinks: [createMockFrontmatterLink("beat", "Ghost Beat")] })
				: null,
		);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockReturnValue(null);

		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.beat).toBe("Ghost Beat");
		expect(rowResult.beatName).toBe("");
	});
});

describe("mapSceneRow — spec 018 card fields", () => {
	let app: App;
	const scene = createMockTFile({ basename: "S", path: "S.md" });
	const mara = createMockTFile({ basename: "Mara Stoneway", path: "30 Canon/31 Characters/Mara Stoneway.md" });
	const tobias = createMockTFile({ basename: "Tobias Ferro", path: "30 Canon/31 Characters/Tobias Ferro.md" });
	const lighthouse = createMockTFile({ basename: "Moonharbor Lighthouse", path: "30 Canon/32 Locations/Moonharbor Lighthouse.md" });

	function withScene(frontmatter: Record<string, unknown>, frontmatterLinks: FrontmatterLinkCache[] = []): void {
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null =>
			f === scene ? createMockCachedMetadata({ frontmatter, frontmatterLinks }) : null,
		);
	}

	beforeEach(() => {
		app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((link) => {
			if (link === "Mara Stoneway") return mara;
			if (link === "Tobias Ferro") return tobias;
			if (link === "Moonharbor Lighthouse") return lighthouse;
			return null;
		});
	});

	it("subtitle is read and trimmed", () => {
		withScene({ subtitle: "  The lamp goes dark  " });
		expect(mapSceneRow(app, scene).subtitle).toBe("The lamp goes dark");
	});

	it("subtitle is \"\" when missing or non-string", () => {
		withScene({});
		expect(mapSceneRow(app, scene).subtitle).toBe("");
		withScene({ subtitle: 42 });
		expect(mapSceneRow(app, scene).subtitle).toBe("");
		withScene({ subtitle: ["a", "b"] });
		expect(mapSceneRow(app, scene).subtitle).toBe("");
	});

	it("[[Mara Stoneway|Mara]] gives name \"Mara Stoneway\" and label \"Mara\"", () => {
		withScene({}, [createMockFrontmatterLink("pov", "Mara Stoneway", "Mara")]);
		expect(mapSceneRow(app, scene).pov).toEqual({ name: "Mara Stoneway", path: mara.path, label: "Mara" });
	});

	it("[[Mara Stoneway]] gives no label", () => {
		// Obsidian sets displayText to the link text for an unaliased link; mirror that here.
		withScene({}, [
			createMockFrontmatterLink("pov", "Mara Stoneway", "Mara Stoneway"),
			createMockFrontmatterLink("location", "Moonharbor Lighthouse"),
		]);
		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.pov).toEqual({ name: "Mara Stoneway", path: mara.path });
		expect(rowResult.pov).not.toHaveProperty("label");
		expect(rowResult.location).not.toHaveProperty("label");
	});

	it("label is carried for pov, location and each characters entry", () => {
		withScene({}, [
			createMockFrontmatterLink("pov", "Mara Stoneway", "Mara"),
			createMockFrontmatterLink("location", "Moonharbor Lighthouse", "the Lighthouse"),
			createMockFrontmatterLink("characters.0", "Mara Stoneway", "Mara"),
			createMockFrontmatterLink("characters.1", "Tobias Ferro", "Tobias"),
			createMockFrontmatterLink("characters.2", "Nobody Known", "Nobody"),
		]);
		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.pov?.label).toBe("Mara");
		expect(rowResult.location).toEqual({ name: "Moonharbor Lighthouse", path: lighthouse.path, label: "the Lighthouse" });
		expect(rowResult.characters).toEqual([
			{ name: "Mara Stoneway", path: mara.path, label: "Mara" },
			{ name: "Tobias Ferro", path: tobias.path, label: "Tobias" },
			{ name: "Nobody Known", path: "", label: "Nobody" },
		]);
	});

	it("list POV (pov.0, pov.1) takes the first resolvable entry", () => {
		withScene({}, [
			createMockFrontmatterLink("pov.0", "Ghost Narrator"),
			createMockFrontmatterLink("pov.1", "Mara Stoneway", "Mara"),
			createMockFrontmatterLink("pov.2", "Tobias Ferro"),
		]);
		expect(mapSceneRow(app, scene).pov).toEqual({ name: "Mara Stoneway", path: mara.path, label: "Mara" });
	});

	it("list POV falls back to the first unresolved entry when none resolve", () => {
		withScene({}, [
			createMockFrontmatterLink("pov.0", "Ghost Narrator"),
			createMockFrontmatterLink("pov.1", "Other Ghost"),
		]);
		expect(mapSceneRow(app, scene).pov).toEqual({ name: "Ghost Narrator", path: "" });
	});
});

describe("mapSceneRow — spec 019 chapter and actText (ADR-7)", () => {
	let app: App;
	const scene = createMockTFile({ basename: "S", path: "S.md" });

	function withScene(frontmatter: Record<string, unknown>): void {
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f): CachedMetadata | null =>
			f === scene ? createMockCachedMetadata({ frontmatter }) : null,
		);
	}

	beforeEach(() => {
		app = new App();
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockReturnValue(null);
	});

	it("chapter is read from a string, trimmed", () => {
		withScene({ chapter: "  Chapter 3  " });
		expect(mapSceneRow(app, scene).chapter).toBe("Chapter 3");
	});

	it("chapter is read from a finite number as String(n)", () => {
		withScene({ chapter: 3 });
		expect(mapSceneRow(app, scene).chapter).toBe("3");
		withScene({ chapter: 0 });
		expect(mapSceneRow(app, scene).chapter).toBe("0");
		withScene({ chapter: 2.5 });
		expect(mapSceneRow(app, scene).chapter).toBe("2.5");
	});

	it("chapter is \"\" when absent, non-finite, or not a string/number", () => {
		withScene({});
		expect(mapSceneRow(app, scene).chapter).toBe("");
		withScene({ chapter: Number.NaN });
		expect(mapSceneRow(app, scene).chapter).toBe("");
		withScene({ chapter: Number.POSITIVE_INFINITY });
		expect(mapSceneRow(app, scene).chapter).toBe("");
		withScene({ chapter: ["1", "2"] });
		expect(mapSceneRow(app, scene).chapter).toBe("");
		withScene({ chapter: "   " });
		expect(mapSceneRow(app, scene).chapter).toBe("");
	});

	it("actText carries a non-numeric string act; act stays null", () => {
		withScene({ act: "II" });
		const rowResult = mapSceneRow(app, scene);
		expect(rowResult.actText).toBe("II");
		expect(rowResult.act).toBeNull();
	});

	it("actText is \"\" for a number act; act is unchanged (Timeline)", () => {
		withScene({ act: 2 });
		const two = mapSceneRow(app, scene);
		expect(two.actText).toBe("");
		expect(two.act).toBe(2);
		withScene({ act: 0 });
		const zero = mapSceneRow(app, scene);
		expect(zero.actText).toBe("");
		expect(zero.act).toBe(0);
	});

	it("actText is \"\" when the act is absent or whitespace only", () => {
		withScene({});
		expect(mapSceneRow(app, scene).actText).toBe("");
		withScene({ act: "   " });
		expect(mapSceneRow(app, scene).actText).toBe("");
	});
	// spec 020 ADR-8: status is read as text, so no stage a scene holds is hidden.
	describe("status as text", () => {
		const statusOf = (status: unknown): string => {
			withScene(status === undefined ? {} : { status });
			return mapSceneRow(app, scene).status;
		};

		it.each<[string, unknown, string]>([
			["a string as is", "draft", "draft"],
			["a string trimmed", " draft ", "draft"],
			["case kept (Rule 2: exact match)", "Draft", "Draft"],
			["a finite number as its text", 3, "3"],
			["true as text", true, "true"],
			["false as text", false, "false"],
			["a list: its first entry", ["draft", "done"], "draft"],
			["a list: its first usable entry", [null, 2], "2"],
			["a list: skips blank and non-finite entries", ["  ", Number.NaN, {}, " done "], "done"],
			["a list: a boolean entry", [false], "false"],
		])("%s", (_label, status, expected) => {
			expect(statusOf(status)).toBe(expected);
		});

		it.each<[string, unknown]>([
			["null", null],
			["absent", undefined],
			["empty string", ""],
			["blank string", "  "],
			["empty list", []],
			["object", { stage: "draft" }],
			["NaN", Number.NaN],
			["Infinity", Number.POSITIVE_INFINITY],
			["a list of nothing usable", [null, "", {}]],
		])("%s → \"\" (No status)", (_label, status) => {
			expect(statusOf(status)).toBe("");
		});
	});
});

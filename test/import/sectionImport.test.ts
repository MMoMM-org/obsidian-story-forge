/**
 * Section import tests — spec 016 T4.1 (PRD F6 AC-1..4, SDD ADR-3, mockups C8).
 *
 * A view note with `sf-placement: section` imports as a Codex section record (kind "section",
 * `sectionKinds`, `sectionEmpty`); a DataviewJS or Bases view, a query other than TABLE or LIST, an unknown
 * kind or a missing `sf-kinds` is refused with the C8 wording.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { App, TFile, createMockTFile } from "../__mocks__/obsidian";
import { ViewImporter } from "import/ViewImporter";
import { ImportError } from "import/ViewDefinition";
import { kindsPhrase, refusalFor, successText } from "import/importMessages";
import { ViewStore } from "store/ViewStore";
import type { ViewRecord } from "store/types";
import { SCHEMA_KINDS } from "schema/generatedKinds";
import { DEFAULT_ARTIFACT_FOLDERS, type ArtifactRecords } from "artifacts/artifactTypes";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";

function makeStore(initial: Record<string, ViewRecord> = {}): ViewStore {
	const data = { views: { ...initial } };
	return new ViewStore({
		load: vi.fn(async () => data),
		save: vi.fn(async (d: unknown) => {
			data.views = { ...((d as typeof data).views ?? {}) };
		}),
	});
}

function makeNote(path: string): TFile {
	const name = path.split("/").pop()!;
	return createMockTFile({ path, name, basename: name.replace(/\.md$/, "") });
}

function makeBase(path: string): TFile {
	const name = path.split("/").pop()!;
	return createMockTFile({ path, name, basename: name.replace(/\.base$/, ""), extension: "base" });
}

/** Wire one file: its content (vault.read) and its frontmatter (metadataCache). */
function wire(app: App, file: TFile, content: string, frontmatter: Record<string, unknown> = {}): void {
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) => (p === file.path ? file : null));
	vi.mocked(app.vault.read).mockResolvedValue(content);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) =>
		f.path === file.path ? { frontmatter } : null,
	);
}

function note(lang: string, body: string): string {
	return ["---", "sf-view: true", "---", "", "```" + lang, body, "```", ""].join("\n");
}

const DQL = "TABLE storyDay FROM #scene WHERE contains(location, this.file.link)";
const KNOWN = "Known kinds: book, character, location, lore, object, plotline, scene.";

describe("ViewImporter — section placement (spec 016 F6)", () => {
	let app: App;
	let store: ViewStore;
	let importer: ViewImporter;

	beforeEach(() => {
		app = new App();
		store = makeStore();
		importer = new ViewImporter(app, store);
	});

	/** Parse a DQL note named "Scenes here" with the given extra frontmatter. */
	async function parseSection(extra: Record<string, unknown>, lang = "dataview", body = DQL) {
		const file = makeNote("Views/Scenes here.md");
		wire(app, file, note(lang, body), { "sf-view": true, "sf-version": 1, "sf-placement": "section", ...extra });
		return importer.parse(file);
	}

	/** The refusal a parse ends in (fails the test when the parse succeeds). */
	async function refusal(extra: Record<string, unknown>, lang = "dataview", body = DQL): Promise<ImportError> {
		const err: unknown = await parseSection(extra, lang, body).then(
			() => null,
			(e: unknown) => e,
		);
		expect(err).toBeInstanceOf(ImportError);
		return err as ImportError;
	}

	// --- AC-1, AC-2: kinds -------------------------------------------------

	it("reads sf-kinds given as a single string into a one-kind list", async () => {
		const def = await parseSection({ "sf-kinds": "location" });
		expect(def.placement).toBe("section");
		expect(def.kinds).toEqual(["location"]);
	});

	it("reads sf-kinds given as a list, in order", async () => {
		const def = await parseSection({ "sf-kinds": ["location", "lore"] });
		expect(def.kinds).toEqual(["location", "lore"]);
	});

	it("stores a section record: kind 'section', its kinds and empty mode, no command", async () => {
		const def = await parseSection({ "sf-kinds": ["location", "lore"], "sf-command": true });
		const id = await importer.importToStore(def, { enabled: true, commandName: def.name });
		const rec = (await store.getViews())[id]!;
		expect(rec.kind).toBe("section");
		expect(rec.sectionKinds).toEqual(["location", "lore"]);
		expect(rec.sectionEmpty).toBe("native");
		expect(rec.command).toBe(false);
		expect(rec.engine).toBe("dataview-dql");
		expect(rec.source).toBe("Views/Scenes here.md");
		expect(rec.surfaces).toEqual({ anvil: false, workbench: false });
	});

	// --- sf-empty --------------------------------------------------------------

	it("reads sf-empty: hide as 'hide'", async () => {
		const def = await parseSection({ "sf-kinds": "location", "sf-empty": "hide" });
		expect(importer.toRecord(def).sectionEmpty).toBe("hide");
	});

	it("reads sf-empty: native as 'native'", async () => {
		const def = await parseSection({ "sf-kinds": "location", "sf-empty": "native" });
		expect(importer.toRecord(def).sectionEmpty).toBe("native");
	});

	it("reads any other sf-empty text as the section's empty message", async () => {
		const def = await parseSection({ "sf-kinds": "location", "sf-empty": "No scenes play here yet." });
		expect(importer.toRecord(def).sectionEmpty).toEqual({ text: "No scenes play here yet." });
	});

	it("matches hide and native by exact case: sf-empty: Hide is the section's empty message", async () => {
		// The SDD names "hide" and "native" as keywords; any other string is text. A capitalised one
		// is that text, so a sentence like "Hide" can still be shown.
		const hide = await parseSection({ "sf-kinds": "location", "sf-empty": "Hide" });
		const native = await parseSection({ "sf-kinds": "location", "sf-empty": "Native" });
		expect(importer.toRecord(hide).sectionEmpty).toEqual({ text: "Hide" });
		expect(importer.toRecord(native).sectionEmpty).toEqual({ text: "Native" });
	});

	it("reads a missing or blank sf-empty as 'native'", async () => {
		const missing = await parseSection({ "sf-kinds": "location" });
		const blank = await parseSection({ "sf-kinds": "location", "sf-empty": "   " });
		expect(importer.toRecord(missing).sectionEmpty).toBe("native");
		expect(importer.toRecord(blank).sectionEmpty).toBe("native");
	});

	// --- AC-3: engine refusals (C8) -------------------------------------------

	it("refuses a DataviewJS section with the C8 message, and the modal shows it word for word", async () => {
		const err = await refusal({ "sf-kinds": "location", "sf-name": "Relationship web" }, "dataviewjs", "dv.list([])");
		const text =
			"Relationship web cannot be a section: sections must be Dataview queries (DQL). This note uses DataviewJS. You can still import it as a collection.";
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(text);
		expect(refusalFor(err, "Views/Scenes here.md")).toEqual({ text, tone: "error" });
	});

	it("refuses a note declaring sf-engine: bases as a section before looking for a query block", async () => {
		const file = makeNote("Views/Ships in port.md");
		wire(app, file, "---\nsf-view: true\n---\nNo Dataview block here.\n", {
			"sf-view": true,
			"sf-version": 1,
			"sf-engine": "bases",
			"sf-placement": "section",
			"sf-kinds": "location",
		});
		await expect(importer.parse(file)).rejects.toMatchObject({
			code: "NOT_A_SECTION",
			message:
				"Ships in port cannot be a section: sections must be Dataview queries (DQL). This note uses Bases. You can still import it as a collection.",
		});
	});

	it("refuses a .base file that declares sf-placement: section", async () => {
		const file = makeBase("Views/Ships in port.base");
		wire(app, file, ["sf-placement: section", "sf-kinds: [location]", "views:", "  - type: table", "    name: All", ""].join("\n"));
		await expect(importer.parse(file)).rejects.toMatchObject({
			code: "NOT_A_SECTION",
			message:
				"Ships in port cannot be a section: sections must be Dataview queries (DQL). This file uses Bases. You can still import it as a collection.",
		});
	});

	it("imports a .base without sf-placement as before (a collection)", async () => {
		const file = makeBase("Views/Ships.base");
		wire(app, file, ["views:", "  - type: table", "    name: All", ""].join("\n"));
		const def = await importer.parse(file);
		expect(def.placement).toBeUndefined();
		expect(importer.toRecord(def).kind).toBe("collection");
	});

	// --- TASK / CALENDAR -------------------------------------------------------

	it.each(["TASK", "CALENDAR"])("refuses a %s query as a section", async (keyword) => {
		const body = `// open tasks\n\n${keyword.toLowerCase()} FROM #scene`;
		const err = await refusal({ "sf-kinds": "location" }, "dataview", body);
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(
			`Scenes here cannot be a section: sections must be TABLE or LIST queries. This note uses ${keyword}. You can still import it as a collection.`,
		);
	});

	it("accepts a LIST query after comment lines", async () => {
		const def = await parseSection({ "sf-kinds": "lore" }, "dataview", "// lore\n\nLIST FROM #lore");
		expect(def.kinds).toEqual(["lore"]);
	});

	it.each([
		["TABLE", "TABLE storyDay FROM #scene"],
		["lowercase table", "table storyDay from #scene"],
		["LIST", "LIST FROM #lore"],
		["lowercase list", "list from #lore"],
		["TABLE WITHOUT ID", "TABLE WITHOUT ID file.link FROM #scene"],
		["LIST WITHOUT ID after a comment", "// lore\nLIST WITHOUT ID file.link FROM #lore"],
	])("accepts a %s query as a section", async (_label, body) => {
		const def = await parseSection({ "sf-kinds": "lore" }, "dataview", body);
		expect(def.placement).toBe("section");
	});

	it("refuses a query with an unknown keyword as a section", async () => {
		const err = await refusal({ "sf-kinds": "location" }, "dataview", "GRID FROM #scene");
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(
			"Scenes here cannot be a section: sections must be TABLE or LIST queries. This note uses GRID. You can still import it as a collection.",
		);
	});

	it("refuses an empty query as a section", async () => {
		const err = await refusal({ "sf-kinds": "location" }, "dataview", "// nothing yet\n");
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(
			"Scenes here cannot be a section: sections must be TABLE or LIST queries. This note's query has no TABLE or LIST keyword. You can still import it as a collection.",
		);
	});

	// --- AC-4: kinds ---------------------------------------------------------

	it("refuses an unknown kind, naming it and the known kinds (C8)", async () => {
		const err = await refusal({ "sf-kinds": ["location", "vessel"], "sf-name": "Ships in port" });
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(`Ships in port names the kind vessel, which Story Forge does not know. ${KNOWN}`);
	});

	it("names every unknown kind", async () => {
		const err = await refusal({ "sf-kinds": ["vessel", "location", "fleet"] });
		expect(err.message).toBe(`Scenes here names the kinds vessel, fleet, which Story Forge does not know. ${KNOWN}`);
	});

	it("names a kind that is no text readably, never as [object Object]", async () => {
		const err = await refusal({ "sf-kinds": ["location", { region: "north" }, 3] });
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).not.toContain("[object Object]");
		expect(err.message).toBe(`Scenes here names the kinds {"region":"north"}, 3, which Story Forge does not know. ${KNOWN}`);
	});

	it("takes the known-kinds list from the schema, where character-fantasy is no kind", async () => {
		const err = await refusal({ "sf-kinds": "character-fantasy" });
		expect(err.message).toContain(`Known kinds: ${SCHEMA_KINDS.join(", ")}.`);
		expect(err.message).toContain("names the kind character-fantasy,");
	});

	it.each([
		["missing", {}],
		["an empty list", { "sf-kinds": [] }],
		["blank", { "sf-kinds": "  " }],
	])("refuses a section whose sf-kinds is %s", async (_label, extra) => {
		const err = await refusal(extra);
		expect(err.code).toBe("NOT_A_SECTION");
		expect(err.message).toBe(`Scenes here cannot be a section: it names no kind in sf-kinds. ${KNOWN}`);
	});

	// --- Notes without sf-placement ------------------------------------------

	it("imports a note without sf-placement as a collection, as before", async () => {
		const file = makeNote("Views/Plain.md");
		wire(app, file, note("dataviewjs", "dv.list([])"), { "sf-view": true, "sf-version": 1, "sf-kinds": "vessel" });
		const def = await importer.parse(file);
		expect(def.placement).toBeUndefined();
		expect(def.kinds).toBeUndefined();
		const rec = importer.toRecord(def);
		expect(rec.kind).toBe("collection");
		expect(rec.sectionKinds).toBeUndefined();
		expect(rec.sectionEmpty).toBeUndefined();
	});

	// --- Success line ------------------------------------------------------------

	it("says where an imported section shows", async () => {
		const def = await parseSection({ "sf-kinds": ["location", "lore"] });
		expect(successText(def)).toBe("Imported Scenes here. It is in Library › Sections and shows on location and lore notes.");
	});

	it.each([
		[["location"], "location"],
		[["location", "lore"], "location and lore"],
		[["character", "location", "lore"], "character, location and lore"],
	] as const)("phrases the kinds %j as \"%s\" (shared by the success line and the picker)", (kinds, phrase) => {
		expect(kindsPhrase(kinds)).toBe(phrase);
	});
});

// ---------------------------------------------------------------------------
// Import from vault skips the notes story files installed (user decision 2026-12-14)
// ---------------------------------------------------------------------------

describe("ViewImporter.scanVault — notes installed by story files", () => {
	const SHIPPED = "00 Meta/Sections/scenes-here.md";
	const USER = "Views/Harbour rumours.md";
	const installed: ArtifactRecords = {
		"section/scenes-here": {
			path: SHIPPED, sourceChecksum: "sha256:s", instanceChecksum: "sha256:i", params: DEFAULT_ARTIFACT_FOLDERS, pluginVersion: "0.0.0", tags: DEFAULT_ENTITY_TAGS,
		},
	};

	function vaultWith(app: App): void {
		const files = [makeNote(SHIPPED), makeNote(USER)];
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
		vi.mocked(app.vault.getFiles).mockReturnValue(files);
		// Both carry the section frontmatter; the shipped note keeps sf-view: true.
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue({
			frontmatter: { "sf-view": true, "sf-version": 1, "sf-placement": "section", "sf-kinds": "location" },
		});
	}

	it("does not list a section note a story file installed; a user note with sf-placement: section is listed", async () => {
		const app = new App();
		vaultWith(app);
		const importer = new ViewImporter(app, makeStore(), () => installed);
		expect((await importer.scanVault()).map((f) => f.path)).toEqual([USER]);
	});

	it("reads the install records at scan time, so a later install is skipped too", async () => {
		const app = new App();
		vaultWith(app);
		let records: ArtifactRecords = {};
		const importer = new ViewImporter(app, makeStore(), () => records);
		expect((await importer.scanVault()).map((f) => f.path)).toEqual([SHIPPED, USER]);
		records = installed;
		expect((await importer.scanVault()).map((f) => f.path)).toEqual([USER]);
	});
});

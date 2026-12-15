/**
 * Tests for planSetup (src/artifacts/planSetup.ts) — the pure per-file
 * decision table for setup and update of shipped vault artifacts.
 *
 * @ref SDD/Application Data Models — planSetup decision table
 * @ref PRD/F4 (F4.1, F4.3, F4.4, F4.5, F4.6), PRD/F3.4
 */

import { describe, it, expect } from "vitest";
import { planSetup, targetPathOf } from "../../src/artifacts/planSetup";
import { artifactIndex } from "../../src/artifacts/artifactIndex";
import { resolvePlaceholders, type PlaceholderValues } from "../../src/artifacts/resolvePlaceholders";
import { computeChecksum } from "../../src/consent/checksum";
import type {
	ArtifactEntry,
	ArtifactFileRead,
	ArtifactFolders,
	ArtifactIndex,
	ArtifactRecord,
	ArtifactRecords,
	ArtifactSet,
	PlanAction,
	PlanItem,
} from "../../src/artifacts/artifactTypes";
import { ARTIFACT_SETS } from "../../src/artifacts/artifactTypes";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";

const folders: ArtifactFolders = {
	fileClassesFolder: "Story/Classes",
	templatesFolder: "Story/Templates",
	schemaFolder: "Story/Schema",
	sectionsFolder: "Story/Sections",
};

const values = { folders, tags: DEFAULT_ENTITY_TAGS };

const ALL_SETS: ArtifactSet[] = ["fileclasses", "templates", "schema"];

const SOURCE = "---\nfileClass: x\n---\nsee {{sf:schemaFolder}}\n";
const RESOLVED = "---\nfileClass: x\n---\nsee Story/Schema\n";
const OLD_SOURCE = "---\nfileClass: x\n---\nold {{sf:schemaFolder}}\n";
const OLD_RESOLVED = "---\nfileClass: x\n---\nold Story/Schema\n";
const EDITED = "---\nfileClass: x\n---\nmy own edit\n";

async function entry(over: Partial<ArtifactEntry> = {}): Promise<ArtifactEntry> {
	const source = over.source ?? SOURCE;
	return {
		id: "fileclasses/fc-character.md",
		set: "fileclasses",
		relPath: "fc-character.md",
		source,
		checksum: await computeChecksum(source),
		placeholders: ["schemaFolder"],
		...over,
	};
}

async function record(
	e: ArtifactEntry,
	installedSource: string,
	writtenBytes: string,
	path = "Story/Classes/fc-character.md",
): Promise<ArtifactRecord> {
	return {
		path,
		sourceChecksum: await computeChecksum(installedSource),
		instanceChecksum: await computeChecksum(writtenBytes),
		params: folders,
		pluginVersion: "0.1.0",
		tags: { ...DEFAULT_ENTITY_TAGS },
	};
}

/** In-memory vault: path → read result; unknown paths are absent. */
function fakeVault(files: Record<string, ArtifactFileRead>) {
	const reads: string[] = [];
	const readFile = (path: string): Promise<ArtifactFileRead> => {
		reads.push(path);
		return Promise.resolve(files[path] ?? { kind: "absent" });
	};
	return { readFile, reads };
}

const index = (...entries: ArtifactEntry[]): ArtifactIndex => ({ version: "1", entries });
const content = (text: string): ArtifactFileRead => ({ kind: "content", text });

const TARGET = "Story/Classes/fc-character.md";

interface Row {
	name: string;
	/** Source installed + bytes written for the record; null = no record. */
	recorded: [string, string] | null;
	file: ArtifactFileRead | null;
	action: PlanAction;
}

const rows: Row[] = [
	{ name: "no record, target free → create", recorded: null, file: null, action: "create" },
	{
		name: "no record, target occupied → skip-exists",
		recorded: null,
		file: content(EDITED),
		action: "skip-exists",
	},
	{
		name: "record, file missing → missing",
		recorded: [SOURCE, RESOLVED],
		file: null,
		action: "missing",
	},
	{
		name: "record, shipped equals record source → up-to-date",
		recorded: [SOURCE, RESOLVED],
		file: content(RESOLVED),
		action: "up-to-date",
	},
	{
		name: "record, shipped differs, file unedited → update",
		recorded: [OLD_SOURCE, OLD_RESOLVED],
		file: content(OLD_RESOLVED),
		action: "update",
	},
	{
		name: "record, shipped differs, file edited → skip-edited",
		recorded: [OLD_SOURCE, OLD_RESOLVED],
		file: content(EDITED),
		action: "skip-edited",
	},
	{
		name: "record, read fails → unreadable",
		recorded: [SOURCE, RESOLVED],
		file: { kind: "unreadable", reason: "EACCES" },
		action: "unreadable",
	},
	{
		name: "no record, read fails → unreadable",
		recorded: null,
		file: { kind: "unreadable", reason: "EACCES" },
		action: "unreadable",
	},
];

describe("planSetup decision table", () => {
	it.each(rows)("$name", async ({ recorded, file, action }) => {
		const e = await entry();
		const records: ArtifactRecords = recorded
			? { [e.id]: await record(e, recorded[0], recorded[1]) }
			: {};
		const { readFile } = fakeVault(file ? { [TARGET]: file } : {});

		const plan = await planSetup(index(e), records, readFile, values, ALL_SETS);

		expect(plan).toHaveLength(1);
		expect(plan[0]?.action).toBe(action);
		expect(plan[0]?.path).toBe(TARGET);
		expect(plan[0]?.entry).toBe(e);
	});

	it("reports the read failure reason on an unreadable item", async () => {
		const e = await entry();
		const { readFile } = fakeVault({ [TARGET]: { kind: "unreadable", reason: "EACCES" } });
		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(item?.note).toContain("EACCES");
	});
});

describe("planSetup edge cases", () => {
	it("never claims a file it did not write, even with identical bytes (PRD Rule 2)", async () => {
		const e = await entry();
		const { readFile } = fakeVault({ [TARGET]: content(RESOLVED) });
		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(item?.action).toBe("skip-exists");
	});

	it("marks a skip-exists file whose bytes equal the resolved shipped copy as sameContent (R1)", async () => {
		const e = await entry();
		const { readFile } = fakeVault({ [TARGET]: content(RESOLVED) });
		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(item).toMatchObject({ action: "skip-exists", sameContent: true });
	});

	it("marks a skip-exists file with other bytes as not sameContent (R1)", async () => {
		const e = await entry();
		const { readFile } = fakeVault({ [TARGET]: content(EDITED) });
		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(item).toMatchObject({ action: "skip-exists", sameContent: false });
	});

	it("compares with the resolved copy, not the raw source with its placeholders (R1)", async () => {
		const e = await entry();
		const { readFile } = fakeVault({ [TARGET]: content(SOURCE) });
		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(item).toMatchObject({ action: "skip-exists", sameContent: false });
	});

	it("compares with the shipped copy resolved with the tags it is given (spec 011)", async () => {
		const source = "---\ntagNames: [{{sf:tag.character}}]\n---\n";
		const e = await entry({ source, placeholders: ["tag.character"] });
		const people = { folders, tags: { ...DEFAULT_ENTITY_TAGS, character: "people" } };
		const { readFile } = fakeVault({ [TARGET]: content("---\ntagNames: [people]\n---\n") });
		const [withPeople] = await planSetup(index(e), {}, readFile, people, ALL_SETS);
		const [withDefaults] = await planSetup(index(e), {}, readFile, values, ALL_SETS);
		expect(withPeople).toMatchObject({ action: "skip-exists", sameContent: true });
		expect(withDefaults).toMatchObject({ action: "skip-exists", sameContent: false });
	});

	it("sets sameContent only on skip-exists items", async () => {
		const e = await entry();
		const records = { [e.id]: await record(e, SOURCE, RESOLVED) };
		const { readFile } = fakeVault({ [TARGET]: content(RESOLVED) });
		const [upToDate] = await planSetup(index(e), records, readFile, values, ALL_SETS);
		const [created] = await planSetup(index(e), {}, fakeVault({}).readFile, values, ALL_SETS);
		expect(upToDate).not.toHaveProperty("sameContent");
		expect(created).not.toHaveProperty("sameContent");
	});

	it("targets the record path, not the current setting, and notes the new setting", async () => {
		const e = await entry();
		const oldPath = "Old/Classes/fc-character.md";
		const records = { [e.id]: await record(e, SOURCE, RESOLVED, oldPath) };
		const { readFile, reads } = fakeVault({ [oldPath]: content(RESOLVED) });

		const [item] = await planSetup(index(e), records, readFile, values, ALL_SETS);

		expect(item?.path).toBe(oldPath);
		expect(item?.action).toBe("up-to-date");
		expect(item?.note).toBe("setting now points to Story/Classes");
		expect(reads).toEqual([oldPath]);
	});

	it("reports a moved file as missing at the record path, not created at the new setting", async () => {
		const e = await entry();
		const oldPath = "Old/Classes/fc-character.md";
		const records = { [e.id]: await record(e, SOURCE, RESOLVED, oldPath) };
		const { readFile } = fakeVault({});

		const [item] = await planSetup(index(e), records, readFile, values, ALL_SETS);

		expect(item?.action).toBe("missing");
		expect(item?.path).toBe(oldPath);
	});

	it("carries no note when the record path equals the current target", async () => {
		const e = await entry();
		const records = { [e.id]: await record(e, SOURCE, RESOLVED) };
		const { readFile } = fakeVault({ [TARGET]: content(RESOLVED) });
		const [item] = await planSetup(index(e), records, readFile, values, ALL_SETS);
		expect(item?.note).toBeUndefined();
	});

	it("produces no items for deselected sets and does not read their files", async () => {
		const fc = await entry();
		const tpl = await entry({ id: "templates/character.md", set: "templates", relPath: "character.md" });
		const sch = await entry({ id: "schema/character.md", set: "schema", relPath: "character.md" });
		const { readFile, reads } = fakeVault({});

		const plan = await planSetup(index(fc, tpl, sch), {}, readFile, values, ["templates"]);

		expect(plan.map((i) => i.entry.id)).toEqual(["templates/character.md"]);
		expect(plan[0]?.path).toBe("Story/Templates/character.md");
		expect(reads).toEqual(["Story/Templates/character.md"]);
	});

	it("maps each set to its own folder and normalises the joined path", async () => {
		const sch = await entry({ id: "schema/sub/a.md", set: "schema", relPath: "sub/a.md" });
		const { readFile } = fakeVault({});
		const messy: ArtifactFolders = { ...folders, schemaFolder: " /Story//Schema/ " };
		const [item] = await planSetup(index(sch), {}, readFile, { folders: messy, tags: DEFAULT_ENTITY_TAGS }, ALL_SETS);
		expect(item?.path).toBe("Story/Schema/sub/a.md");
	});

	it("refuses an index entry whose checksum does not match its source, without reading", async () => {
		const e = await entry({ checksum: await computeChecksum("something else") });
		const { readFile, reads } = fakeVault({});

		const [item] = await planSetup(index(e), {}, readFile, values, ALL_SETS);

		expect(item?.action).toBe("refused");
		expect(item?.note).toBe("checksum mismatch");
		expect(reads).toEqual([]);
	});
});

describe("planSetup retag (spec 011, ADR-59)", () => {
	const DEFAULTS = { folders, tags: { ...DEFAULT_ENTITY_TAGS } };
	const CAST = { folders, tags: { ...DEFAULT_ENTITY_TAGS, character: "cast" } };

	function shipped(id: string): ArtifactEntry {
		const found = artifactIndex.entries.find((e) => e.id === id);
		if (found === undefined) throw new Error(`no index entry ${id}`);
		return found;
	}

	/** A record of `e` written at its target with `written` (defaults: the tags it was resolved with). */
	async function recordOf(e: ArtifactEntry, written: string, sourceChecksum = e.checksum): Promise<ArtifactRecords> {
		return {
			[e.id]: {
				path: targetPathOf(e, folders),
				sourceChecksum,
				instanceChecksum: await computeChecksum(written),
				params: folders,
				pluginVersion: "0.1.0",
				tags: { ...DEFAULT_ENTITY_TAGS },
			},
		};
	}

	/** Plan `e` with `values`, its file holding `text` (default: the copy written with default tags). */
	async function planOne(e: ArtifactEntry, values: PlaceholderValues, text?: string, records?: ArtifactRecords): Promise<PlanItem | undefined> {
		const written = resolvePlaceholders(e.source, DEFAULTS);
		const { readFile } = fakeVault({ [targetPathOf(e, folders)]: content(text ?? written) });
		const [item] = await planSetup(index(e), records ?? (await recordOf(e, written)), readFile, values, ALL_SETS);
		return item;
	}

	it("plans a retag for an unedited fc-scene when the character tag changed", async () => {
		const item = await planOne(shipped("fileclass/fc-scene"), CAST);
		expect(item?.action).toBe("retag");
		expect(item?.path).toBe(targetPathOf(shipped("fileclass/fc-scene"), folders));
		expect(item?.note).toBeUndefined();
	});

	it("keeps an edited fc-scene and says it still uses the old tag", async () => {
		const item = await planOne(shipped("fileclass/fc-scene"), CAST, "my own edit\n");
		expect(item).toMatchObject({ action: "skip-edited", note: "still uses #canon/character" });
	});

	it("names every changed tag an edited file still uses", async () => {
		const values = { folders, tags: { ...DEFAULT_ENTITY_TAGS, character: "cast", location: "places" } };
		const item = await planOne(shipped("fileclass/fc-scene"), values, "my own edit\n");
		expect(item?.note).toBe("still uses #canon/character and #canon/location");
	});

	it("names the changed tags of a retag, old and current, in kind order (spec 011, T4.4)", async () => {
		const values = { folders, tags: { ...DEFAULT_ENTITY_TAGS, location: "places", character: "cast" } };
		const item = await planOne(shipped("fileclass/fc-scene"), values);
		expect(item?.tagChanges).toEqual([
			{ kind: "character", from: "canon/character", to: "cast" },
			{ kind: "location", from: "canon/location", to: "places" },
		]);
	});

	it("names the changed tags an edited file keeps (spec 011, T4.4)", async () => {
		const item = await planOne(shipped("fileclass/fc-scene"), CAST, "my own edit\n");
		expect(item?.tagChanges).toEqual([{ kind: "character", from: "canon/character", to: "cast" }]);
	});

	it("leaves template/entity-lore up to date: it uses none of the changed tags", async () => {
		const e = shipped("template/entity-lore");
		expect(e.placeholders).not.toContain("tag.character");
		const item = await planOne(e, CAST);
		expect(item?.action).toBe("up-to-date");
	});

	it("treats a case-only change as a change", async () => {
		const values = { folders, tags: { ...DEFAULT_ENTITY_TAGS, character: "Canon/Character" } };
		const item = await planOne(shipped("fileclass/fc-scene"), values);
		expect(item?.action).toBe("retag");
	});

	it("plans up-to-date when the current tags equal the record's", async () => {
		const item = await planOne(shipped("fileclass/fc-scene"), DEFAULTS);
		expect(item?.action).toBe("up-to-date");
	});

	it("plans an update, not a retag, when the shipped source changed too", async () => {
		const e = shipped("fileclass/fc-scene");
		const written = resolvePlaceholders(e.source, DEFAULTS);
		const records = await recordOf(e, written, `sha256:${"0".repeat(64)}`);
		expect((await planOne(e, CAST, written, records))?.action).toBe("update");
		const edited = await planOne(e, CAST, "my own edit\n", records);
		expect(edited?.action).toBe("skip-edited");
		expect(edited?.note).toBeUndefined();
		expect(edited?.tagChanges).toBeUndefined();
	});
});

describe("planSetup and the shipped section set (spec 016, ADR-2)", () => {
	const DEFAULTS = { folders, tags: { ...DEFAULT_ENTITY_TAGS } };
	const sections = (): ArtifactEntry[] => artifactIndex.entries.filter((e) => e.set === "section");
	const sectionIndex = (): ArtifactIndex => ({ version: "1", entries: sections() });

	/** Records for every section as installed with `DEFAULTS`, the source checksum overridable. */
	async function installed(sourceChecksum?: string): Promise<{ records: ArtifactRecords; files: Record<string, ArtifactFileRead> }> {
		const records: ArtifactRecords = {};
		const files: Record<string, ArtifactFileRead> = {};
		for (const e of sections()) {
			const written = resolvePlaceholders(e.source, DEFAULTS);
			const path = targetPathOf(e, folders);
			records[e.id] = {
				path,
				sourceChecksum: sourceChecksum ?? e.checksum,
				instanceChecksum: await computeChecksum(written),
				params: folders,
				pluginVersion: "0.1.0",
				tags: { ...DEFAULT_ENTITY_TAGS },
			};
			files[path] = content(written);
		}
		return { records, files };
	}

	it("plans seven creates into the sections folder on a fresh vault", async () => {
		const { readFile } = fakeVault({});
		const plan = await planSetup(artifactIndex, {}, readFile, DEFAULTS, ARTIFACT_SETS);
		const planned = plan.filter((i) => i.entry.set === "section");
		expect(planned).toHaveLength(7);
		for (const item of planned) {
			expect(item.action).toBe("create");
			expect(item.path).toBe(`Story/Sections/${item.entry.relPath}`);
		}
	});

	it("keeps an edited installed section note (skip-edited) when its source changed", async () => {
		const { records, files } = await installed(`sha256:${"0".repeat(64)}`);
		const edited = sections()[0];
		if (edited === undefined) throw new Error("no section entry");
		files[targetPathOf(edited, folders)] = content("my own query\n");
		const { readFile } = fakeVault(files);
		const plan = await planSetup(sectionIndex(), records, readFile, DEFAULTS, ARTIFACT_SETS);
		expect(plan.find((i) => i.entry.id === edited.id)?.action).toBe("skip-edited");
		expect(plan.filter((i) => i.entry.id !== edited.id).every((i) => i.action === "update")).toBe(true);
	});

	it("updates an unedited section note whose shipped source changed", async () => {
		const { records, files } = await installed(`sha256:${"0".repeat(64)}`);
		const { readFile } = fakeVault(files);
		const plan = await planSetup(sectionIndex(), records, readFile, DEFAULTS, ARTIFACT_SETS);
		expect(plan).toHaveLength(7);
		expect(plan.every((i) => i.action === "update")).toBe(true);
	});

	it("retags exactly the section notes that use a changed tag", async () => {
		const { records, files } = await installed();
		const { readFile } = fakeVault(files);
		const tags = { ...DEFAULT_ENTITY_TAGS, plotline: "arc" };
		const plan = await planSetup(sectionIndex(), records, readFile, { folders, tags }, ARTIFACT_SETS);
		const users = plan.filter((i) => i.entry.placeholders.includes("tag.plotline"));
		expect(users.length).toBeGreaterThan(0);
		expect(users.length).toBeLessThan(plan.length);
		for (const item of plan) {
			const uses = item.entry.placeholders.includes("tag.plotline");
			expect(item.action).toBe(uses ? "retag" : "up-to-date");
		}
	});
});

/**
 * Parity of the seven shipped Codex section views with the native sections they replace
 * (spec 016 T2.1, SDD Quality Requirements "Parity", PRD F1).
 *
 * Both sides run on the reference vault (`test/StoryForge/`), read from disk once:
 *  - native: the real `ScopingService` resolves each note and the real `renderPanel` draws it; the
 *    rows of the section named like the view (`sf-name`) are read from the DOM;
 *  - view: the shipped note's query, tags resolved as at install, goes through the Dataview mock's
 *    `query`, whose results are recorded by running the query in the test DQL evaluator
 *    (`test/helpers/dqlEvaluator.ts`) against the same vault.
 *
 * Why an evaluator rather than hand-written expected lists: a recorded list says only what someone
 * wrote down. The evaluator reads the query's FROM, WHERE, FLATTEN and SORT and the vault's
 * frontmatter, so a wrong field, a reversed direction or a missing sort changes the rows and this
 * test fails. It throws on any DQL outside the subset the shipped views use.
 *
 * Every note of each kind is checked, not one sample. The comparison is of note SETS, and only the
 * two deviations recorded in the spec decision log are allowed:
 *  1. scene lists are sorted by `storyDay`, then name (native: basename / vault order);
 *  2. object and lore lists may include notes that link to the open note only in their text,
 *     from any note (native: only scenes' text links count).
 */

import { describe, it, expect, beforeAll } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { augmentEl, createMockDataviewApi, type MockDataviewApi } from "../__mocks__/obsidian";
import { renderPanel, type PanelDeps } from "panel/renderPanel";
import { ScopingService } from "scoping/ScopingService";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { DEFAULT_FOLDER_SCOPE } from "scoping/workspaceScope";
import { resolveCatalogPlaceholders } from "artifacts/resolvePlaceholders";
import { extractQueryBlocks } from "import/queryBlocks";
import { DqlLink, runDql, type DqlValue } from "../helpers/dqlEvaluator";
import { loadReferenceVault, type ReferenceVault, type VaultNote } from "../helpers/referenceVault";

const SECTIONS_DIR = resolve(__dirname, "../../catalog/sections");

/** Deviation 2 (spec decision log): these views may list notes that link only in their text. */
const BODY_LINK_DEVIATION = new Set(["object-appears-in.md", "referenced-by.md"]);

interface ShippedSection {
	file: string;
	name: string;
	kind: string;
	query: string;
}

interface NativeSection {
	paths: string[];
	trails: Map<string, string>;
	unresolved: number;
}

interface ViewRow {
	path: string;
	cells: string[];
}

function loadSections(): ShippedSection[] {
	return readdirSync(SECTIONS_DIR)
		.filter((f) => f.endsWith(".md"))
		.sort()
		.map((file) => {
			const raw = readFileSync(join(SECTIONS_DIR, file), "utf8");
			const fm = parseYaml(/^---\n([\s\S]*?)\n---/.exec(raw)![1]!) as Record<string, unknown>;
			const kinds = ([] as unknown[]).concat(fm["sf-kinds"]);
			const installed = resolveCatalogPlaceholders(raw, { folders: DEFAULT_FOLDER_SCOPE, tags: DEFAULT_ENTITY_TAGS });
			return { file, name: String(fm["sf-name"]), kind: String(kinds[0]), query: extractQueryBlocks(installed)[0]!.body };
		});
}

const deps: PanelDeps = { onOpenLink: () => {}, collapsed: {}, toggleCollapse: () => {}, resolveAsset: () => "" };

function nativeSection(scoping: ScopingService, note: VaultNote, label: string): NativeSection {
	const el = augmentEl(document.createElement("div"));
	renderPanel(scoping.resolve(note.file), el, deps);
	const sections = [...el.querySelectorAll(".sf-section")].filter(
		(s) => s.querySelector(".sf-sec-label")?.textContent === label,
	);
	expect(sections, `${note.file.path} draws one native "${label}" section`).toHaveLength(1);
	const body = sections[0]!.querySelector(".sf-sec-body")!;
	const trails = new Map<string, string>();
	const paths = [...body.querySelectorAll(".sf-lrow")].map((row) => {
		const path = row.querySelector("[data-sf-link]")!.getAttribute("data-sf-link")!;
		const trail = row.querySelector(".sf-trail")?.textContent;
		if (trail) trails.set(path, trail);
		return path;
	});
	return { paths, trails, unresolved: body.querySelectorAll(".sf-unres").length };
}

/** Dataview hands back `Link` objects; the recorded result does the same through the mock. */
function asDataviewValue(dv: MockDataviewApi, v: DqlValue): unknown {
	if (v instanceof DqlLink) return dv.link(v.path);
	if (Array.isArray(v)) return v.map((e) => asDataviewValue(dv, e));
	return v;
}

function recordingDataview(vault: ReferenceVault): MockDataviewApi {
	const dv = createMockDataviewApi();
	dv.query.mockImplementation(async (source: string, originFile?: string) => {
		const result = runDql(source, vault.pages, originFile!);
		const value = result.type === "list"
			? { type: "list" as const, values: result.values.map((v) => asDataviewValue(dv, v)) }
			: { type: "table" as const, headers: result.headers, values: result.values.map((r) => r.map((v) => asDataviewValue(dv, v))) };
		return { successful: true as const, value };
	});
	return dv;
}

async function viewRows(dv: MockDataviewApi, section: ShippedSection, note: VaultNote): Promise<ViewRow[]> {
	const result = await dv.query(section.query, note.file.path);
	if (!result.successful) throw new Error(String(result.error));
	const value = result.value;
	const rows = value.type === "list" ? value.values.map((v) => [v]) : value.type === "table" ? value.values : [];
	return rows.map((cells) => {
		const [first, ...rest] = cells;
		expect(dv.value.isLink(first), `${section.file}: the first column is the row's note`).toBe(true);
		return { path: (first as { path: string }).path, cells: rest.map((c) => dv.value.toString(c)) };
	});
}

function linksTo(note: VaultNote, target: string, vault: ReferenceVault): boolean {
	return note.frontmatterLinks.some((l) => vault.resolveLink(l.link)?.path === target);
}

describe("shipped section views — parity with the native sections on the reference vault", () => {
	let vault: ReferenceVault;
	let scoping: ScopingService;
	let sections: ShippedSection[];
	beforeAll(() => {
		vault = loadReferenceVault();
		scoping = new ScopingService(vault.app, () => DEFAULT_ENTITY_TAGS);
		sections = loadSections();
	});

	const notesOfKind = (kind: string): VaultNote[] => vault.notes.filter((n) => scoping.classify(n.file) === kind);
	const byPath = (path: string): VaultNote | undefined => vault.notes.find((n) => n.file.path === path);

	it("ships seven section views", () => {
		expect(sections).toHaveLength(7);
	});

	it("lists the native section's notes for every note of the view's kind, allowing only the recorded deviations", async () => {
		const dv = recordingDataview(vault);
		const checked: string[] = [];
		for (const section of sections) {
			const subjects = notesOfKind(section.kind);
			expect(subjects.length, `${section.file}: the reference vault holds a ${section.kind}`).toBeGreaterThan(0);
			for (const subject of subjects) {
				const native = nativeSection(scoping, subject, section.name);
				const rows = await viewRows(dv, section, subject);
				const view = new Set(rows.map((r) => r.path));
				const where = `${section.file} on ${subject.file.path}`;

				expect(rows.length, `${where}: one row per note`).toBe(view.size);
				for (const path of native.paths) expect(view, `${where}: lists native row ${path}`).toContain(path);

				const unresolved = rows.filter((r) => vault.resolveLink(r.path) === null);
				expect(unresolved.length, `${where}: unresolved links`).toBe(native.unresolved);

				for (const path of [...view].filter((p) => !native.paths.includes(p) && vault.resolveLink(p) !== null)) {
					const extra = byPath(path)!;
					expect(BODY_LINK_DEVIATION.has(section.file), `${where}: ${path} is not in the native section`).toBe(true);
					expect(linksTo(extra, subject.file.path, vault), `${where}: ${path} links in frontmatter yet native omits it`).toBe(false);
					expect(scoping.classify(extra.file), `${where}: native already counts scenes' text links (${path})`).not.toBe("scene");
				}
				checked.push(where);
			}
		}
		expect(checked.length).toBeGreaterThanOrEqual(7);
	});

	it("marks each row like the native section does: pov or not for a character, the kind for lore", async () => {
		const dv = recordingDataview(vault);
		let compared = 0;
		for (const section of sections) {
			for (const subject of notesOfKind(section.kind)) {
				const native = nativeSection(scoping, subject, section.name);
				for (const row of await viewRows(dv, section, subject)) {
					const trail = native.trails.get(row.path);
					if (trail === undefined) continue;
					if (trail === "char") expect(row.cells, `${section.file}: ${row.path} is not pov`).not.toContain("pov");
					else expect(row.cells, `${section.file}: ${row.path} is marked ${trail}`).toContain(trail);
					compared++;
				}
			}
		}
		expect(compared).toBeGreaterThan(0);
	});

	it("sorts scene lists by story day, then name (recorded deviation 1)", async () => {
		const dv = recordingDataview(vault);
		const day = (path: string): number => {
			const v = byPath(path)!.frontmatter["storyDay"];
			return typeof v === "number" ? v : Number.NEGATIVE_INFINITY; // Dataview sorts null first
		};
		let orderDiffersFromName = false;
		for (const section of sections) {
			for (const subject of notesOfKind(section.kind)) {
				const rows = (await viewRows(dv, section, subject)).map((r) => r.path);
				if (rows.length < 2 || !rows.every((p) => byPath(p) && scoping.classify(byPath(p)!.file) === "scene")) continue;
				const name = (p: string): string => byPath(p)!.file.basename;
				const expected = [...rows].sort((a, b) => day(a) - day(b) || name(a).localeCompare(name(b)));
				expect(rows, `${section.file} on ${subject.file.path}`).toEqual(expected);
				if (rows.join() !== [...rows].sort((a, b) => name(a).localeCompare(name(b))).join()) orderDiffersFromName = true;
			}
		}
		// Otherwise the check above could not tell a story-day sort from a name sort.
		expect(orderDiffersFromName).toBe(true);
	});

	it("lists lore notes referenced only in another note's text (PRD F1 AC-3)", async () => {
		const dv = recordingDataview(vault);
		const section = sections.find((s) => BODY_LINK_DEVIATION.has(s.file) && s.kind === "lore")!;
		const textOnly: string[] = [];
		for (const subject of notesOfKind("lore")) {
			const native = nativeSection(scoping, subject, section.name);
			for (const row of await viewRows(dv, section, subject)) {
				if (!native.paths.includes(row.path)) textOnly.push(row.path);
				// Rows the native section does not draw carry no native tag; the kind column must still
				// say what the native classifier says.
				const kind = scoping.classify(byPath(row.path)!.file);
				expect(row.cells, `${row.path} is a ${kind}`).toContain(kind === "unknown" ? "" : kind);
			}
		}
		expect(textOnly.length).toBeGreaterThan(0);
	});
});

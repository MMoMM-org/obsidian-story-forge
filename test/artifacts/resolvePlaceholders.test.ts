/**
 * Tests for resolvePlaceholders (src/artifacts/resolvePlaceholders.ts).
 *
 * @ref SDD/ADR-38 (closed placeholder list, explicit and total)
 * @ref spec 011 SDD/ADR-58 (tag placeholders)
 */

import { describe, it, expect } from "vitest";
import {
	resolvePlaceholders,
	placeholdersIn,
	normalizeFolder,
	resolveCatalogPlaceholders,
} from "../../src/artifacts/resolvePlaceholders";
import { parse as parseYaml } from "yaml";
import type { FolderScope } from "../../src/scoping/folderScope";
import {
	ARTIFACT_PLACEHOLDERS,
	DEFAULT_ARTIFACT_FOLDERS,
	artifactFoldersOf,
	FOLDER_PLACEHOLDERS,
	type ArtifactFolders,
} from "../../src/artifacts/artifactTypes";
import { DEFAULT_FILE_CLASSES_FOLDER, DEFAULT_SECTIONS_FOLDER, DEFAULT_SETTINGS } from "../../src/types";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags } from "../../src/tags/entityTags";

const folders: ArtifactFolders = {
	fileClassesFolder: "Story/Classes",
	templatesFolder: "Story/Templates",
	schemaFolder: "Story/Schema",
	sectionsFolder: "Story/Sections",
};

/** Resolution values with the given folders and the default tags. */
const at = (f: ArtifactFolders, tags: EntityTags = { ...DEFAULT_ENTITY_TAGS }) => ({ folders: f, tags });

describe("resolvePlaceholders", () => {
	it("resolves each of the three placeholders", () => {
		expect(resolvePlaceholders("{{sf:fileClassesFolder}}/fc-armor.md", at(folders))).toBe(
			"Story/Classes/fc-armor.md",
		);
		expect(resolvePlaceholders("{{sf:templatesFolder}}/t.md", at(folders))).toBe(
			"Story/Templates/t.md",
		);
		expect(resolvePlaceholders("{{sf:schemaFolder}}/s.md", at(folders))).toBe(
			"Story/Schema/s.md",
		);
	});

	it("resolves repeated and mixed placeholders", () => {
		expect(
			resolvePlaceholders("{{sf:schemaFolder}} {{sf:schemaFolder}} {{sf:templatesFolder}}", at(folders)),
		).toBe("Story/Schema Story/Schema Story/Templates");
	});

	it("passes {{title}}, {{date}} and non-matching braces through", () => {
		const text = "# {{title}} {{date}} {{ sf:fileClassesFolder }} {sf:schemaFolder}";
		expect(resolvePlaceholders(text, at(folders))).toBe(text);
	});

	it("throws on unknown names, listing every one", () => {
		expect(() => resolvePlaceholders("{{sf:nope}} {{sf:other}} {{sf:nope}}", at(folders))).toThrow(
			/nope.*other/,
		);
	});

	it("treats any {{sf:…}} as ours, including malformed names", () => {
		expect(() => resolvePlaceholders("{{sf:foo-bar}}", at(folders))).toThrow(/foo-bar/);
		expect(() => resolvePlaceholders("{{sf:}}", at(folders))).toThrow(/Unknown/);
	});

	it("normalises folder values without trailing slash", () => {
		const f = { ...folders, schemaFolder: "a/b/" };
		expect(resolvePlaceholders("{{sf:schemaFolder}}", at(f))).toBe("a/b");
		expect(resolvePlaceholders("{{sf:schemaFolder}}", at({ ...f, schemaFolder: "/a//b" }))).toBe("a/b");
	});

	it("is the identity on text without placeholders", () => {
		const text = "---\nname: x\n---\nplain {{title}}\n";
		expect(resolvePlaceholders(text, at(folders))).toBe(text);
	});

	it("defaults resolve to the dev-vault layout", () => {
		expect(
			resolvePlaceholders("{{sf:fileClassesFolder}}/fc-armor.md", at(DEFAULT_ARTIFACT_FOLDERS)),
		).toBe("00 Meta/FileClasses/fc-armor.md");
		expect(DEFAULT_ARTIFACT_FOLDERS.fileClassesFolder).toBe(DEFAULT_FILE_CLASSES_FOLDER);
	});

	it("has a sectionsFolder placeholder, defaulting to the sectionsFolder setting (spec 016, ADR-2)", () => {
		expect(FOLDER_PLACEHOLDERS).toContain("sectionsFolder");
		expect(resolvePlaceholders("{{sf:sectionsFolder}}/a.md", at(DEFAULT_ARTIFACT_FOLDERS))).toBe("00 Meta/Sections/a.md");
		expect(DEFAULT_ARTIFACT_FOLDERS.sectionsFolder).toBe(DEFAULT_SECTIONS_FOLDER);
	});
});

describe("artifactFoldersOf", () => {
	it("picks exactly the folder settings, one per folder placeholder", () => {
		const settings = { ...DEFAULT_SETTINGS, fileClassesFolder: "F", templatesFolder: "T", schemaFolder: "S", sectionsFolder: "X" };
		expect(artifactFoldersOf(settings)).toStrictEqual({ fileClassesFolder: "F", templatesFolder: "T", schemaFolder: "S", sectionsFolder: "X" });
	});
});

describe("placeholdersIn", () => {
	it("returns the distinct used names", () => {
		expect(
			placeholdersIn("{{sf:schemaFolder}} {{sf:fileClassesFolder}} {{sf:schemaFolder}} {{title}}"),
		).toEqual(["schemaFolder", "fileClassesFolder"]);
	});

	it("returns an empty list when none are used", () => {
		expect(placeholdersIn("{{title}}")).toEqual([]);
	});
});

describe("normalizeFolder", () => {
	it("collapses slashes, trims, and replaces non-breaking spaces", () => {
		expect(normalizeFolder("  a//b/  ")).toBe("a/b");
		expect(normalizeFolder("a b/c")).toBe("a b/c");
	});
});

describe("resolvePlaceholders follow-ups", () => {
	it("normalises backslashes to forward slashes", () => {
		expect(normalizeFolder("a\\b")).toBe("a/b");
		expect(resolvePlaceholders("{{sf:schemaFolder}}", at({ ...folders, schemaFolder: "a\\b\\" }))).toBe("a/b");
	});

	it.each(["", "   ", "/", "\\", " "])("throws, naming the placeholder, for empty folder %j", (v) => {
		expect(() =>
			resolvePlaceholders("{{sf:schemaFolder}}/x.md", at({ ...folders, schemaFolder: v })),
		).toThrow(/schemaFolder/);
	});

	it("only checks folders that are used", () => {
		expect(
			resolvePlaceholders("{{sf:templatesFolder}}", at({ ...folders, schemaFolder: "" })),
		).toBe("Story/Templates");
	});
});

describe("tag placeholders (spec 011, ADR-58)", () => {
	const tags: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "cast", lore: "World/Lore" };

	it("closes the list over the four folders and one tag per kind", () => {
		expect([...ARTIFACT_PLACEHOLDERS]).toEqual([
			...FOLDER_PLACEHOLDERS,
			...KIND_ORDER.map((kind) => `tag.${kind}`),
		]);
	});

	it("resolves {{sf:tag.<kind>}} to the given tag next to a folder placeholder", () => {
		expect(
			resolvePlaceholders("{{sf:fileClassesFolder}}/x #{{sf:tag.character}} #{{sf:tag.lore}}", at(folders, tags)),
		).toBe("Story/Classes/x #cast #World/Lore");
	});

	it("writes the tag as stored, without folder normalisation", () => {
		expect(resolvePlaceholders("{{sf:tag.character}}", at(folders, { ...tags, character: "cast//x/" }))).toBe(
			"cast//x/",
		);
	});

	it("resolves every tag placeholder to its default", () => {
		for (const kind of KIND_ORDER) {
			expect(resolvePlaceholders(`{{sf:tag.${kind}}}`, at(folders))).toBe(DEFAULT_ENTITY_TAGS[kind]);
		}
	});

	it.each(["tag.zine", "tag.", "tag.unknown", "tag.Character", "tag.character-fantasy"])(
		"throws on the unknown tag name %s",
		(name) => {
			expect(() => resolvePlaceholders(`{{sf:${name}}}`, at(folders))).toThrow(/Unknown artifact placeholder/);
		},
	);

	it("throws, naming the placeholder, for an empty tag", () => {
		expect(() => resolvePlaceholders("{{sf:tag.scene}}", at(folders, { ...tags, scene: "" }))).toThrow(
			/tag\.scene/,
		);
	});

	it("only checks tags that are used", () => {
		expect(resolvePlaceholders("{{sf:tag.scene}}", at(folders, { ...tags, book: "" }))).toBe(DEFAULT_ENTITY_TAGS.scene);
	});
});

describe("resolveCatalogPlaceholders (spec 011 T5.2, spec 015 T3.1: catalog sources)", () => {
	const tags = { ...DEFAULT_ENTITY_TAGS, character: "people", scene: "story/scene" };
	const noScope: FolderScope = { included: [], excluded: [] };
	const params = (folders: FolderScope = noScope) => ({ tags, folders });
	const BASE = 'filters:\n  and:\n    - file.hasTag("{{sf:tag.character}}")\n    - {{sf:folderScope}}\nviews:\n  - type: table\n    name: Cast\n';
	const andItems = (text: string): unknown => (parseYaml(text) as { filters: { and: unknown } }).filters.and;

	it("replaces every tag placeholder with the given tag and leaves other text alone", () => {
		expect(resolveCatalogPlaceholders('file.hasTag("{{sf:tag.character}}") FROM #{{sf:tag.scene}} {{title}}', params()))
			.toBe('file.hasTag("people") FROM #story/scene {{title}}');
	});

	it("removes the folder scope line when both lists are empty", () => {
		const out = resolveCatalogPlaceholders(BASE, params());
		expect(out).toBe('filters:\n  and:\n    - file.hasTag("people")\nviews:\n  - type: table\n    name: Cast\n');
	});

	it("expands an Excluded list to a not: item at the line's indent", () => {
		const out = resolveCatalogPlaceholders(BASE, params({ included: [], excluded: ["00 Meta"] }));
		expect(out).toContain('    - not:\n        - \'file.inFolder("00 Meta")\'\nviews:');
		expect(andItems(out)).toEqual(['file.hasTag("people")', { not: ['file.inFolder("00 Meta")'] }]);
	});

	it("expands Included and Excluded to an or: item then a not: item", () => {
		const out = resolveCatalogPlaceholders(BASE, params({ included: ["Novels"], excluded: ["00 Meta"] }));
		expect(andItems(out)).toEqual([
			'file.hasTag("people")',
			{ or: ['file.inFolder("Novels")'] },
			{ not: ['file.inFolder("00 Meta")'] },
		]);
	});

	it("keeps folder names with spaces, colons, hashes and quotes valid YAML", () => {
		const names = ["It's: #1", 'Say "hi"', "a b/c: d # e"];
		const out = resolveCatalogPlaceholders(BASE, params({ included: names, excluded: [] }));
		expect(andItems(out)).toEqual([
			'file.hasTag("people")',
			{ or: names.map((n) => `file.inFolder(${JSON.stringify(n)})`) },
		]);
	});

	it("does not resolve a tag placeholder spelt inside a folder name", () => {
		const out = resolveCatalogPlaceholders(BASE, params({ included: ["{{sf:tag.scene}}"], excluded: [] }));
		expect(andItems(out)).toEqual(['file.hasTag("people")', { or: ['file.inFolder("{{sf:tag.scene}}")'] }]);
	});

	it("keeps CRLF line endings on every expanded line", () => {
		const out = resolveCatalogPlaceholders(BASE.replace(/\n/g, "\r\n"), params({ included: ["Novels"], excluded: ["00 Meta"] }));
		expect(out.split("\n").slice(0, -1).every((line) => line.endsWith("\r"))).toBe(true);
		expect(out).toContain("    - or:\r\n        - 'file.inFolder(\"Novels\")'\r\n    - not:\r\n");
	});

	it("removes the CRLF folder scope line whole when both lists are empty", () => {
		const out = resolveCatalogPlaceholders(BASE.replace(/\n/g, "\r\n"), params());
		expect(out).toBe('filters:\n  and:\n    - file.hasTag("people")\nviews:\n  - type: table\n    name: Cast\n'.replace(/\n/g, "\r\n"));
	});

	it("refuses the folder scope placeholder inline", () => {
		expect(() => resolveCatalogPlaceholders("filters: {{sf:folderScope}}\n", params())).toThrow(/folderScope/);
	});

	it("refuses the folder scope placeholder in a Dataview source", () => {
		const note = "```dataview\nLIST WHERE {{sf:folderScope}}\n```\n";
		expect(() => resolveCatalogPlaceholders(note, params())).toThrow(/folderScope/);
	});

	it("refuses a folder placeholder: a catalog source names no artifact folder", () => {
		expect(() => resolveCatalogPlaceholders('"{{sf:fileClassesFolder}}"', params())).toThrow(/fileClassesFolder/);
	});

	it("refuses an unknown placeholder", () => {
		expect(() => resolveCatalogPlaceholders("{{sf:tag.nope}}", params())).toThrow(/tag\.nope/);
	});

	it("refuses a tag that is empty", () => {
		expect(() => resolveCatalogPlaceholders("{{sf:tag.lore}}", { tags: { ...tags, lore: " " }, folders: noScope })).toThrow(/empty tag/);
	});
});

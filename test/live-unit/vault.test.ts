import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildVault, defaultPluginData, filesNaming, isCopied, writeProfile } from "../live/vault";
import { bodyOf, codeBlocks, describeDiff, diffSnapshots, frontmatterOf, isSameSnapshot, restoredProblems, snapshotVault, type Snapshot } from "../live/disk";

let tmp: string;

function write(root: string, rel: string, text: string): void {
	const p = path.join(root, rel);
	fs.mkdirSync(path.dirname(p), { recursive: true });
	fs.writeFileSync(p, text);
}

function makeSource(): { source: string; build: string } {
	const source = path.join(tmp, "src");
	const build = path.join(tmp, "build");
	write(source, "30 Canon/A.md", "a");
	write(source, "00 Meta/FileClasses/fc-character.md", "fc");
	write(source, ".obsidian/app.json", "{}");
	write(source, ".obsidian/workspace.json", "{}");
	write(source, ".obsidian/plugins/story-forge/data.json", '{"settings":{"entityTags":{"character":"x"}}}');
	write(source, ".obsidian/plugins/dataview/main.js", "dv");
	write(source, ".obsidian/plugins/no-build/manifest.json", "{}");
	write(source, ".git/HEAD", "ref");
	for (const f of ["main.js", "manifest.json", "styles.css"]) write(build, f, `built ${f}`);
	return { source, build };
}

beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sf-live-unit-")); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe("isCopied", () => {
	it.each([
		[".git/HEAD", false],
		[".obsidian/plugins/story-forge/main.js", false],
		[".obsidian/workspace.json", false],
		[".obsidian/workspace-mobile.json", false],
		["notes/.DS_Store", false],
		[".obsidian/app.json", true],
		["30 Canon/A.md", true],
	])("%s → %s", (rel, want) => {
		expect(isCopied(rel)).toBe(want);
	});

	it("drops a folder and everything under it, not a sibling with the same prefix", () => {
		expect(isCopied("00 Meta/Schema/x.md", ["00 Meta/Schema"])).toBe(false);
		expect(isCopied("00 Meta/Schema", ["00 Meta/Schema/"])).toBe(false);
		expect(isCopied("00 Meta/Schemata/x.md", ["00 Meta/Schema"])).toBe(true);
	});
});

describe("buildVault", () => {
	it("copies the vault, installs the build with fresh data and enables only Story Forge", () => {
		const { source, build } = makeSource();
		const dest = path.join(tmp, "vault");
		const enabled = buildVault({ source, dest, buildDir: build, spec: {} });
		expect(enabled).toEqual(["story-forge"]);
		expect(fs.readFileSync(path.join(dest, "30 Canon/A.md"), "utf8")).toBe("a");
		expect(fs.existsSync(path.join(dest, ".obsidian/workspace.json"))).toBe(false);
		expect(fs.existsSync(path.join(dest, ".git"))).toBe(false);
		expect(fs.existsSync(path.join(dest, ".obsidian/plugins/dataview"))).toBe(false);
		expect(fs.readFileSync(path.join(dest, ".obsidian/plugins/story-forge/main.js"), "utf8")).toBe("built main.js");
		const data: unknown = JSON.parse(fs.readFileSync(path.join(dest, ".obsidian/plugins/story-forge/data.json"), "utf8"));
		expect(data).toEqual(defaultPluginData());
		expect(JSON.parse(fs.readFileSync(path.join(dest, ".obsidian/community-plugins.json"), "utf8"))).toEqual(["story-forge"]);
	});

	it("leaves the source vault untouched", () => {
		const { source, build } = makeSource();
		const before = snapshotVault(source);
		buildVault({ source, dest: path.join(tmp, "v"), buildDir: build, spec: { files: { "30 Canon/A.md": "changed" } } });
		expect(isSameSnapshot(diffSnapshots(before, snapshotVault(source)))).toBe(true);
	});

	it("enables extra plugins only when their main.js exists", () => {
		const { source, build } = makeSource();
		const dest = path.join(tmp, "vault");
		const enabled = buildVault({ source, dest, buildDir: build, spec: { extraPlugins: ["dataview", "no-build", "missing"] } });
		expect(enabled).toEqual(["story-forge", "dataview"]);
		expect(fs.readFileSync(path.join(dest, ".obsidian/plugins/dataview/main.js"), "utf8")).toBe("dv");
	});

	it("drops paths and writes the scenario's files", () => {
		const { source, build } = makeSource();
		const dest = path.join(tmp, "vault");
		buildVault({ source, dest, buildDir: build, spec: { drop: ["00 Meta/FileClasses"], files: { "Codex/x.base": "filters: {}" } } });
		expect(fs.existsSync(path.join(dest, "00 Meta/FileClasses"))).toBe(false);
		expect(fs.readFileSync(path.join(dest, "Codex/x.base"), "utf8")).toBe("filters: {}");
	});

	it("fails with a build hint when the build is missing", () => {
		const { source } = makeSource();
		expect(() => buildVault({ source, dest: path.join(tmp, "v"), buildDir: path.join(tmp, "none"), spec: {} })).toThrow(/npm run build/);
	});

	it("refuses to build onto its source", () => {
		const { source, build } = makeSource();
		expect(() => buildVault({ source, dest: source, buildDir: build, spec: {} })).toThrow(/onto its source/);
	});
});

describe("writeProfile", () => {
	it("writes obsidian.json with the one vault", () => {
		const dir = path.join(tmp, "profile");
		writeProfile(dir, "/v", 1);
		const json = JSON.parse(fs.readFileSync(path.join(dir, "obsidian.json"), "utf8")) as { vaults: Record<string, { path: string }> };
		expect(Object.values(json.vaults).map((v) => v.path)).toEqual(["/v"]);
	});
});

describe("snapshots", () => {
	it("names changed, added and removed files and ignores .obsidian", () => {
		const root = path.join(tmp, "v");
		write(root, "a.md", "1");
		write(root, "b.md", "1");
		write(root, ".obsidian/x.json", "1");
		const before = snapshotVault(root);
		write(root, "a.md", "2");
		fs.rmSync(path.join(root, "b.md"));
		write(root, "c.md", "1");
		write(root, ".obsidian/x.json", "2");
		const d = diffSnapshots(before, snapshotVault(root));
		expect(d).toEqual({ changed: ["a.md"], added: ["c.md"], removed: ["b.md"] });
		expect(describeDiff(d)).toBe("changed a.md\nadded c.md\nremoved b.md");
		expect(isSameSnapshot(d)).toBe(false);
	});
});

describe("codeBlocks and bodyOf", () => {
	it("returns backtick and tilde fences verbatim", () => {
		const text = "x\n```\n#a\n```\ny\n~~~md\n#b\n~~~\n";
		expect(codeBlocks(text)).toEqual(["```\n#a\n```", "~~~md\n#b\n~~~"]);
	});

	it("does not close a backtick fence with tildes", () => {
		expect(codeBlocks("```\n~~~\n```\n")).toEqual(["```\n~~~\n```"]);
	});

	it("strips the frontmatter block only", () => {
		expect(bodyOf("---\na: 1\n---\nbody\n")).toBe("body\n");
		expect(bodyOf("no frontmatter")).toBe("no frontmatter");
	});
});

describe("filesNaming", () => {
	it("lists Markdown files naming the tag, outside the excepted folders", () => {
		const root = path.join(tmp, "v");
		write(root, "20 Planning/P.md", "tags: [planning/plotline]");
		write(root, "20 Planning/Q.md", "no tag");
		write(root, "00 Meta/fc-plotline.md", "planning/plotline");
		write(root, "20 Planning/x.base", "planning/plotline");
		write(root, ".obsidian/a.md", "planning/plotline");
		expect(filesNaming(root, "planning/plotline", ["00 Meta"])).toEqual(["20 Planning/P.md"]);
	});
});

describe("frontmatterOf", () => {
	it("parses the frontmatter block as YAML", () => {
		expect(frontmatterOf('---\nact: 1\nchapter: "1"\ntags: [manuscript/scene]\n---\nbody\n')).toEqual({ act: 1, chapter: "1", tags: ["manuscript/scene"] });
	});

	it("is null without a frontmatter block", () => {
		expect(frontmatterOf("body only\n")).toBeNull();
	});
});

describe("restoredProblems", () => {
	const snap = (files: Record<string, string>): Snapshot => new Map(Object.entries(files).map(([k, v]) => [k, Buffer.from(v)]));
	const NOTE = '---\nact: 1\ntags: [manuscript/scene]\n---\nText.\n';

	it("accepts identical bytes, and a note whose frontmatter only changed its YAML layout", () => {
		expect(restoredProblems(snap({ "a.md": NOTE, "b.txt": "x" }), snap({ "a.md": NOTE, "b.txt": "x" }))).toEqual([]);
		expect(restoredProblems(snap({ "a.md": NOTE }), snap({ "a.md": "---\nact: 1\ntags:\n  - manuscript/scene\n---\nText.\n" }))).toEqual([]);
	});

	it("names a changed value, a removed key, a changed body, a changed non-note, an added and a removed file", () => {
		const before = snap({ "a.md": NOTE, "b.md": NOTE, "c.md": NOTE, "d.txt": "x", "gone.md": NOTE });
		const after = snap({ "a.md": NOTE.replace("act: 1", "act: 3"), "b.md": NOTE.replace("act: 1\n", ""), "c.md": NOTE.replace("Text.", "Other."), "d.txt": "y", "new.md": NOTE });
		expect(restoredProblems(before, after)).toEqual([
			"a.md: frontmatter differs: {\"act\":1,\"tags\":[\"manuscript/scene\"]} → {\"act\":3,\"tags\":[\"manuscript/scene\"]}",
			"b.md: frontmatter differs: {\"act\":1,\"tags\":[\"manuscript/scene\"]} → {\"tags\":[\"manuscript/scene\"]}",
			"c.md: the body differs",
			"d.txt: changed",
			"added new.md",
			"removed gone.md",
		]);
	});
});

/**
 * frontmatterWriter.renameTags — spec 011 T7.3.
 *
 * Renames an entity tag in the `tags` property (and the legacy `tag` key)
 * through processFrontMatter: exact and child values, the writer's suffix
 * casing kept, case-insensitive dedupe after a merge, non-string entries
 * left alone, never a `#` written. Returns the changes for the caller's
 * explicit journal step and records nothing itself (ADR-64).
 *
 * @ref SDD/ADR-61, ADR-64 — PRD/F3-AC2, F3-AC6
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, TFile } from "../__mocks__/obsidian";
import { installWriteRecorder, renameTags, type WriteRecorder } from "inspector/frontmatterWriter";
import type { Slot } from "../../src/undo/journalTypes";

const PATH = "20 Characters/Mara.md";
const FROM = "canon/character";
const TO = "cast";
const present = (value: unknown): Slot => ({ present: true, value });

function setup(fm: Record<string, unknown>) {
	const app = new App();
	const file = new TFile();
	file.path = PATH;
	app.fileManager._setFrontmatter(PATH, fm);
	const read = () => app.fileManager._getFrontmatter(PATH);
	return { app, file, read };
}

afterEach(() => vi.restoreAllMocks());

describe("renaming values", () => {
	it("renames an exact value in a list", async () => {
		const { app, file, read } = setup({ tags: ["planning/beat", "canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["planning/beat", "cast"]);
	});

	it("renames a child value and keeps the writer's suffix casing", async () => {
		const { app, file, read } = setup({ tags: ["canon/character/Villain"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast/Villain"]);
	});

	it("matches case-insensitively and writes the new tag as given", async () => {
		const { app, file, read } = setup({ tags: ["Canon/Character", "CANON/CHARACTER/hero"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast", "cast/hero"]);
	});

	it("leaves a tag that only shares a prefix", async () => {
		const { app, file, read } = setup({ tags: ["canon/characters", "canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["canon/characters", "cast"]);
	});

	// "İ" is one code unit; its lower case "i̇" is two: the suffix is cut where the prefix ends.
	it("keeps the child suffix when lower-casing changes the old tag's length", async () => {
		const { app, file, read } = setup({ tags: ["İstanbul/Old", "i\u0307stanbul/new"] });
		await renameTags(app, file, "i\u0307stanbul", "city");
		expect(read().tags).toEqual(["city/Old", "city/new"]);
	});

	it("matches a stored leading # but never writes one", async () => {
		const { app, file, read } = setup({ tags: ["#canon/character", "#canon/character/villain"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast", "cast/villain"]);
	});

	it("strips a leading # from the new tag before writing it", async () => {
		const { app, file, read } = setup({ tags: ["canon/character"] });
		await renameTags(app, file, FROM, "#cast");
		expect(read().tags).toEqual(["cast"]);
	});
});

describe("merging into an existing tag", () => {
	it("drops the renamed value when the new tag is already there", async () => {
		const { app, file, read } = setup({ tags: ["cast", "canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast"]);
	});

	it("dedupes case-insensitively, keeping the first occurrence", async () => {
		const { app, file, read } = setup({ tags: ["canon/character", "Cast", "#CAST"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast"]);
	});

	it("does not dedupe duplicates the rename did not touch", async () => {
		const { app, file, read } = setup({ tags: ["beat", "Beat", "canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["beat", "Beat", "cast"]);
	});
});

describe("value shapes", () => {
	it("rewrites a legacy string value as a list", async () => {
		const { app, file, read } = setup({ tags: "canon/character, planning/beat" });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast", "planning/beat"]);
	});

	it("splits a legacy string on whitespace too", async () => {
		const { app, file, read } = setup({ tags: "#canon/character/villain cast" });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual(["cast/villain", "cast"]);
	});

	it("renames the legacy tag key", async () => {
		const { app, file, read } = setup({ tag: ["canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ tag: ["cast"] });
	});

	it("leaves non-string entries in place", async () => {
		const { app, file, read } = setup({ tags: [42, null, "canon/character", { a: 1 }] });
		await renameTags(app, file, FROM, TO);
		expect(read().tags).toEqual([42, null, "cast", { a: 1 }]);
	});

	it("leaves a non-string, non-list value alone", async () => {
		const { app, file, read } = setup({ tags: 7 });
		const change = await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ tags: 7 });
		expect(change).toBeNull();
	});

	it("leaves sibling keys untouched", async () => {
		const { app, file, read } = setup({ status: "draft", aliases: ["canon/character"], tags: ["canon/character"] });
		await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ status: "draft", aliases: ["canon/character"], tags: ["cast"] });
	});
});

describe("tag key casing", () => {
	it("renames under a capitalised Tags key and reports it as spelled", async () => {
		const { app, file, read } = setup({ Tags: ["canon/character", "beat"] });
		const changes = await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ Tags: ["cast", "beat"] });
		expect(changes).toEqual([
			{ key: "Tags", before: present(["canon/character", "beat"]), after: present(["cast", "beat"]) },
		]);
	});

	it("renames under both Tags and tag, one change per key as spelled", async () => {
		const { app, file, read } = setup({ Tags: ["canon/character"], tag: "canon/character/villain" });
		const changes = await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ Tags: ["cast"], tag: ["cast/villain"] });
		expect(changes).toEqual([
			{ key: "Tags", before: present(["canon/character"]), after: present(["cast"]) },
			{ key: "tag", before: present("canon/character/villain"), after: present(["cast/villain"]) },
		]);
	});

	it("leaves a key that only starts like tags", async () => {
		const { app, file, read } = setup({ tagline: ["canon/character"], tags: ["beat"] });
		expect(await renameTags(app, file, FROM, TO)).toBeNull();
		expect(read()).toEqual({ tagline: ["canon/character"], tags: ["beat"] });
	});
});

describe("the metadata-cache pre-check", () => {
	const cacheWith = (app: InstanceType<typeof App>, frontmatter: Record<string, unknown> | undefined) =>
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(frontmatter === undefined ? {} : { frontmatter });

	it("does not call processFrontMatter when the cache shows no match", async () => {
		const { app, file } = setup({ tags: ["planning/beat"] });
		cacheWith(app, { tags: ["planning/beat", "canon/characters"], status: "canon/character" });
		expect(await renameTags(app, file, FROM, TO)).toBeNull();
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("does not call processFrontMatter when the cached note has no frontmatter", async () => {
		const { app, file } = setup({});
		cacheWith(app, undefined);
		expect(await renameTags(app, file, FROM, TO)).toBeNull();
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("writes when the cache shows a child match under any casing of the tag key", async () => {
		const { app, file, read } = setup({ TAG: "#Canon/Character/villain" });
		cacheWith(app, { TAG: "#Canon/Character/villain" });
		const changes = await renameTags(app, file, FROM, TO);
		expect(changes?.map((c) => c.key)).toEqual(["TAG"]);
		expect(read()).toEqual({ TAG: ["cast/villain"] });
	});

	it("keeps the callback as the authority when the cache lags behind the file", async () => {
		const { app, file, read } = setup({ tags: ["planning/beat"] });
		cacheWith(app, { tags: ["canon/character"] });
		expect(await renameTags(app, file, FROM, TO)).toBeNull();
		expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1);
		expect(read()).toEqual({ tags: ["planning/beat"] });
	});

	it("falls through to processFrontMatter when there is no cache", async () => {
		const { app, file, read } = setup({ tags: ["canon/character"] });
		vi.mocked(app.metadataCache.getFileCache).mockReturnValue(null);
		await renameTags(app, file, FROM, TO);
		expect(read()).toEqual({ tags: ["cast"] });
	});
});

describe("the returned change", () => {
	it("returns one change with before and after of the tags key", async () => {
		const { app, file } = setup({ tags: ["canon/character", "beat"] });
		const changes = await renameTags(app, file, FROM, TO);
		expect(changes).toEqual([
			{ key: "tags", before: present(["canon/character", "beat"]), after: present(["cast", "beat"]) },
		]);
	});

	it("returns one change per key when both tags and tag changed", async () => {
		const { app, file } = setup({ tags: ["canon/character"], tag: "canon/character/villain" });
		const changes = await renameTags(app, file, FROM, TO);
		expect(changes).toEqual([
			{ key: "tags", before: present(["canon/character"]), after: present(["cast"]) },
			{ key: "tag", before: present("canon/character/villain"), after: present(["cast/villain"]) },
		]);
	});

	it("returns null and leaves the frontmatter as it was when nothing matched", async () => {
		const fm = { tags: "planning/beat  other", status: "draft" };
		const { app, file, read } = setup(fm);
		const change = await renameTags(app, file, FROM, TO);
		expect(change).toBeNull();
		expect(read()).toEqual(fm);
	});

	it("returns null when the note has no tags key", async () => {
		const { app, file, read } = setup({ status: "draft" });
		expect(await renameTags(app, file, FROM, TO)).toBeNull();
		expect(read()).toEqual({ status: "draft" });
	});

	it("a repeated callback does not duplicate changes", async () => {
		const { app, file } = setup({ tags: ["canon/character"] });
		vi.mocked(app.fileManager.processFrontMatter).mockImplementationOnce(
			async (_f: TFile, fn: (fm: Record<string, unknown>) => void) => {
				fn({ tags: ["canon/character"] });
				fn({ tags: ["canon/character"] });
			},
		);
		expect(await renameTags(app, file, FROM, TO)).toHaveLength(1);
	});

	it("does not record a journal step by itself", async () => {
		const { app, file } = setup({ tags: ["canon/character"] });
		const record = vi.fn<WriteRecorder["record"]>();
		const handle = installWriteRecorder(app, { record });
		try {
			await renameTags(app, file, FROM, TO);
		} finally {
			handle.uninstall();
		}
		expect(record).not.toHaveBeenCalled();
	});
});

describe("failures", () => {
	it("re-throws a YAMLParseError to the caller", async () => {
		const { app, file } = setup({ tags: ["canon/character"] });
		const err = Object.assign(new Error("bad yaml"), { name: "YAMLParseError" });
		vi.mocked(app.fileManager.processFrontMatter).mockRejectedValueOnce(err);
		await expect(renameTags(app, file, FROM, TO)).rejects.toBe(err);
	});

	it("refuses an empty old or new tag without writing", async () => {
		const { app, file } = setup({ tags: ["canon/character"] });
		await expect(renameTags(app, file, " # ", TO)).rejects.toThrow(/tag/);
		await expect(renameTags(app, file, FROM, "")).rejects.toThrow(/tag/);
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});
});

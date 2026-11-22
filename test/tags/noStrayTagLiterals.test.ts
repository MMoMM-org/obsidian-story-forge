/**
 * T3.5 — no stray tag literals (spec 011, AC F1 item 1, ADR-55).
 *
 * `src/tags/entityTags.ts` is the only place a default entity tag may be
 * spelled out. Every other file reads the tag from the registry, so a copy
 * that could diverge (the #43 bug) cannot exist. Comments count too: a
 * doc-comment naming a default tag goes stale the moment a user changes it.
 * Generated files under `src/` are scanned like any other file.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_ENTITY_TAGS } from "../../src/tags/entityTags";

const ROOT = join(__dirname, "..", "..");
const TAG_MODULE = join("src", "tags", "entityTags.ts");

function tsFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) return tsFiles(p);
		return p.endsWith(".ts") ? [p] : [];
	});
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches a default tag as a whole tag, case-insensitively: not preceded by a
 * tag character and not continued by a word character, so a child tag
 * (`.../villain`) still counts but a longer sibling segment does not.
 */
function defaultTagPattern(): RegExp {
	const alternatives = Object.values(DEFAULT_ENTITY_TAGS).map(escapeRegExp).join("|");
	return new RegExp(`(?<![\\w/-])(?:${alternatives})(?![\\w-])`, "i");
}

function strayHits(pattern: RegExp): string[] {
	return tsFiles(join(ROOT, "src"))
		.map((file) => relative(ROOT, file))
		.filter((file) => file !== TAG_MODULE)
		.flatMap((file) =>
			readFileSync(join(ROOT, file), "utf8")
				.split("\n")
				.flatMap((line, i) => (pattern.test(line) ? [`${file.split(sep).join("/")}:${i + 1}: ${line.trim()}`] : [])),
		);
}

describe("no stray tag literals (spec 011, ADR-55)", () => {
	it("the pattern matches a default tag, its child tag and a #-prefixed form, case-insensitively", () => {
		const pattern = defaultTagPattern();
		const tag = DEFAULT_ENTITY_TAGS.character;
		for (const text of [`"${tag}"`, `${tag}/villain`, `#${tag}`, tag.toUpperCase()]) {
			expect(pattern.test(text), text).toBe(true);
		}
		for (const text of [`${tag}s`, `${tag}_x`, `x${tag}`, `other/${tag}`]) {
			expect(pattern.test(text), text).toBe(false);
		}
	});

	it("no file under src/ except the tag module names a default entity tag", () => {
		expect(strayHits(defaultTagPattern())).toEqual([]);
	});
});

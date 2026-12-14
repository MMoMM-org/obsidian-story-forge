/**
 * The reference vault (`test/StoryForge/`) read from disk into the two shapes the section parity
 * test compares (spec 016 T2.1):
 *
 *  - an Obsidian `App` mock whose `metadataCache` (frontmatter, frontmatterLinks, tags,
 *    resolvedLinks, getFirstLinkpathDest) and `vault.getAbstractFileByPath` describe the vault, so
 *    the real `ScopingService` and panel renderers draw the native sections;
 *  - the same notes as Dataview pages for the test DQL evaluator.
 *
 * One parse feeds both, so a difference between them is a difference between a query and its
 * native section, not between two readings of the vault. Links are resolved by path or basename;
 * links inside code are ignored, as Obsidian and Dataview do.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { App, TFile, createMockTFile, type CachedMetadata } from "../__mocks__/obsidian";
import { DqlLink, type DqlPage, type DqlValue } from "./dqlEvaluator";

export const REFERENCE_VAULT = resolve(__dirname, "../StoryForge");

const WIKILINK_RE = /\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const WHOLE_WIKILINK_RE = /^\[\[([^\]|#^]*)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]$/;

interface FrontmatterLink {
	key: string;
	link: string;
	original: string;
}

export interface VaultNote {
	file: TFile;
	frontmatter: Record<string, unknown>;
	frontmatterLinks: FrontmatterLink[];
	/** Body wikilink targets (link text), code removed. */
	bodyLinks: string[];
	/** Inline body tags, without `#`. */
	inlineTags: string[];
}

export interface ReferenceVault {
	notes: VaultNote[];
	app: App;
	pages: DqlPage[];
	/** Resolve link text the way the vault does; `null` when it names no note. */
	resolveLink(linkText: string): TFile | null;
}

function markdownFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		if (name.startsWith(".")) return [];
		const full = join(dir, name);
		if (statSync(full).isDirectory()) return markdownFiles(full);
		return name.endsWith(".md") ? [full] : [];
	});
}

function withoutCode(body: string): string {
	return body.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
}

function frontmatterLinksOf(fm: Record<string, unknown>): FrontmatterLink[] {
	const out: FrontmatterLink[] = [];
	const visit = (key: string, value: unknown): void => {
		if (typeof value === "string") {
			const m = WHOLE_WIKILINK_RE.exec(value.trim());
			if (m) out.push({ key, link: m[1]!.trim(), original: value });
		} else if (Array.isArray(value)) {
			value.forEach((v, i) => visit(`${key}.${i}`, v));
		}
	};
	for (const [key, value] of Object.entries(fm)) visit(key, value);
	return out;
}

/** One note parsed from its vault path and text, as Obsidian's metadata cache reads it. */
export function parseNote(rel: string, text: string): VaultNote {
	const fmMatch = /^---\n([\s\S]*?)\n---/.exec(text);
	let frontmatter: Record<string, unknown> = {};
	if (fmMatch) {
		try {
			const parsed: unknown = parseYaml(fmMatch[1]!);
			if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) frontmatter = parsed as Record<string, unknown>;
		} catch {
			// A template with Templater syntax: Obsidian reads no frontmatter either.
		}
	}
	const body = withoutCode(fmMatch ? text.slice(fmMatch[0].length) : text);
	const basename = rel.slice(rel.lastIndexOf("/") + 1).replace(/\.md$/, "");
	return {
		file: createMockTFile({ path: rel, name: `${basename}.md`, basename }),
		frontmatter,
		frontmatterLinks: frontmatterLinksOf(frontmatter),
		bodyLinks: [...body.matchAll(WIKILINK_RE)].map((m) => m[1]!.trim()).filter((l) => l !== ""),
		inlineTags: [...body.matchAll(/(?:^|\s)#([A-Za-z][\w/-]*)/g)].map((m) => m[1]!),
	};
}

/** Every tag a note carries, with `#` (frontmatter `tags` plus inline tags), as `getAllTags` reports. */
function tagsOf(note: VaultNote): string[] {
	const fmTags = note.frontmatter["tags"];
	const raw = Array.isArray(fmTags) ? fmTags : typeof fmTags === "string" ? fmTags.split(/[,\s]+/) : [];
	return [...raw.filter((t): t is string => typeof t === "string" && t.trim() !== ""), ...note.inlineTags]
		.map((t) => (t.trim().startsWith("#") ? t.trim() : `#${t.trim()}`));
}

/** `file.tags` in Dataview: each tag and its parents. */
function expandTags(tags: string[]): string[] {
	const out = new Set<string>();
	for (const tag of tags) {
		const parts = tag.slice(1).split("/");
		for (let i = 1; i <= parts.length; i++) out.add(`#${parts.slice(0, i).join("/")}`);
	}
	return [...out];
}

/** The links, metadata cache and Dataview pages of a set of notes. */
export interface NoteIndex {
	notes: VaultNote[];
	pages: DqlPage[];
	resolvedLinks: Record<string, Record<string, number>>;
	resolveLink(linkText: string): TFile | null;
	/** What `metadataCache.getFileCache` reports for `path`; `null` when no note is there. */
	cacheOf(path: string): CachedMetadata | null;
}

/** Index `notes` the way Obsidian (links, cache) and Dataview (pages) do. */
export function indexNotes(notes: VaultNote[]): NoteIndex {
	const byPath = new Map(notes.map((n) => [n.file.path, n]));

	const resolveLink = (linkText: string): TFile | null => {
		const exact = byPath.get(linkText) ?? byPath.get(`${linkText}.md`);
		if (exact) return exact.file;
		return notes.find((n) => n.file.basename === linkText)?.file ?? null;
	};

	const resolvedLinks: Record<string, Record<string, number>> = {};
	for (const note of notes) {
		const counts: Record<string, number> = {};
		for (const text of [...note.frontmatterLinks.map((l) => l.link), ...note.bodyLinks]) {
			const dest = resolveLink(text);
			if (dest) counts[dest.path] = (counts[dest.path] ?? 0) + 1;
		}
		resolvedLinks[note.file.path] = counts;
	}
	const cacheOf = (path: string): CachedMetadata | null => {
		const note = byPath.get(path);
		if (!note) return null;
		return {
			frontmatter: note.frontmatter,
			frontmatterLinks: note.frontmatterLinks,
			tags: note.inlineTags.map((t) => ({ tag: `#${t}`, position: { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } } })),
		} as CachedMetadata;
	};

	const toValue = (value: unknown): DqlValue => {
		if (typeof value === "string") {
			const m = WHOLE_WIKILINK_RE.exec(value.trim());
			if (m) return new DqlLink(resolveLink(m[1]!.trim())?.path ?? m[1]!.trim());
			return value;
		}
		if (typeof value === "number" || typeof value === "boolean") return value;
		if (Array.isArray(value)) return value.map(toValue);
		return null;
	};

	const pages: DqlPage[] = notes.map((note) => ({
		path: note.file.path,
		name: note.file.basename,
		tags: expandTags(tagsOf(note)),
		etags: [...new Set(tagsOf(note))],
		fields: Object.fromEntries(Object.entries(note.frontmatter).map(([k, v]) => [k, toValue(v)])),
		outlinks: new Set(Object.keys(resolvedLinks[note.file.path] ?? {})),
	}));

	return { notes, pages, resolvedLinks, resolveLink, cacheOf };
}

export function loadReferenceVault(): ReferenceVault {
	const notes = markdownFiles(REFERENCE_VAULT).sort().map((path) =>
		parseNote(relative(REFERENCE_VAULT, path).split("\\").join("/"), readFileSync(path, "utf8")));
	const { pages, resolvedLinks, resolveLink, cacheOf } = indexNotes(notes);
	const byPath = new Map(notes.map((n) => [n.file.path, n]));
	const app = new App();
	app.metadataCache.resolvedLinks = resolvedLinks;
	app.metadataCache.getFirstLinkpathDest.mockImplementation((linkpath: string) => resolveLink(linkpath));
	app.metadataCache.getFileCache.mockImplementation((file: TFile): CachedMetadata | null => cacheOf(file.path));
	app.vault.getAbstractFileByPath.mockImplementation((p: string) => byPath.get(p)?.file ?? null);
	return { notes, app, pages, resolveLink };
}

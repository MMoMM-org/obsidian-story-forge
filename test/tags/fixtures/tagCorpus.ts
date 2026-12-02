/**
 * Tag corpus — tricky note bodies for the inline rename (spec 011 T7.2, PRD F3-AC2/AC7).
 *
 * Each note is written with its REAL tags wrapped in « », the only tokens Obsidian puts into
 * `cache.tags`. `buildNote` strips the markers and records each token's exact UTF-16 offsets in
 * the stripped text, which is what `TagCache.position.*.offset` holds. Tag-looking text inside
 * code fences, inline code, link targets, URLs and heading markers is left unmarked, because
 * Obsidian does not index it: those parts must come back byte-identical.
 */
import { tagMatches } from "../../../src/tags/entityTags";
import type { InlineTagOccurrence } from "../../../src/tags/findTagOccurrences";

/** The old tag the corpus is written for, and the new tag its expected texts use. */
export const CORPUS_FROM = "canon/character";
export const CORPUS_TO = "cast";

export interface CorpusNote {
	readonly name: string;
	/** The note text, markers stripped. */
	readonly text: string;
	/** The real tags, as `findTagOccurrences` reports them. */
	readonly occurrences: readonly InlineTagOccurrence[];
	/** The text after renaming CORPUS_FROM to CORPUS_TO. */
	readonly expected: string;
}

const OPEN = "«";
const CLOSE = "»";

/** Strip the « » markers and position each marked token, as the metadata cache would. */
export function buildNote(name: string, marked: string, expected: string, from = CORPUS_FROM): CorpusNote {
	let text = "";
	const occurrences: InlineTagOccurrence[] = [];
	const parts = marked.split(OPEN);
	text += parts[0];
	for (const part of parts.slice(1)) {
		const close = part.indexOf(CLOSE);
		if (close < 0) throw new Error(`fixture ${name}: unclosed marker`);
		const tag = part.slice(0, close);
		const match = tagMatches(tag.slice(1), from);
		if (!tag.startsWith("#") || match === null) throw new Error(`fixture ${name}: ${tag} is not a tag of ${from}`);
		occurrences.push({ offset: text.length, end: text.length + tag.length, tag, match });
		text += tag + part.slice(close + 1);
	}
	return { name, text, occurrences, expected };
}

export const TAG_CORPUS: readonly CorpusNote[] = [
	buildNote(
		"code fence",
		"```md\n#canon/character in a fence\n```\nReal «#canon/character» here.\n",
		"```md\n#canon/character in a fence\n```\nReal #cast here.\n",
	),
	buildNote(
		"tilde fence with a child tag inside",
		"~~~\n#canon/character/villain\n~~~\n«#canon/character/villain»\n",
		"~~~\n#canon/character/villain\n~~~\n#cast/villain\n",
	),
	buildNote(
		"inline code",
		"Use `#canon/character` or «#canon/character».\n",
		"Use `#canon/character` or #cast.\n",
	),
	buildNote(
		"link targets",
		"See [[Mara#canon/character]], [x](Mara.md#canon/character) and «#canon/character».\n",
		"See [[Mara#canon/character]], [x](Mara.md#canon/character) and #cast.\n",
	),
	buildNote(
		"URLs",
		"https://example.com/page#canon/character <https://x.org/#canon/character> «#canon/character»\n",
		"https://example.com/page#canon/character <https://x.org/#canon/character> #cast\n",
	),
	buildNote(
		"headings",
		"# Title «#canon/character»\n## «#Canon/Character/villain» arc\n",
		"# Title #cast\n## #cast/villain arc\n",
	),
	buildNote(
		"callouts",
		"> [!note] «#canon/character»\n> body «#canon/character/hero»\n",
		"> [!note] #cast\n> body #cast/hero\n",
	),
	buildNote(
		"tables",
		"| a | b |\n|---|---|\n| «#canon/character» | «#canon/character/villain» |\n",
		"| a | b |\n|---|---|\n| #cast | #cast/villain |\n",
	),
	buildNote(
		"adjacent punctuation",
		"(«#canon/character»), «#canon/character»; «#canon/character/villain»'s «#canon/character»!\n",
		"(#cast), #cast; #cast/villain's #cast!\n",
	),
	buildNote(
		"CRLF line endings",
		"Line one «#canon/character»\r\nLine two «#Canon/character/x»\r\n",
		"Line one #cast\r\nLine two #cast/x\r\n",
	),
	buildNote(
		"unicode and astral characters before and inside tags",
		"Ümlaut 🐉🐉 «#canon/character» café «#canon/character/Bösewicht» 日本\n",
		"Ümlaut 🐉🐉 #cast café #cast/Bösewicht 日本\n",
	),
	buildNote(
		"several tags per line",
		"«#canon/character» «#canon/character/a» «#canon/character/b/c»«#canon/character»\n",
		"#cast #cast/a #cast/b/c#cast\n",
	),
	buildNote(
		"child tags",
		"«#canon/character/villain» and «#canon/character/villain/old»\n",
		"#cast/villain and #cast/villain/old\n",
	),
	buildNote(
		"mixed case",
		"«#CANON/Character» «#canon/CHARACTER/Villain»\n",
		"#cast #cast/Villain\n",
	),
	buildNote(
		"frontmatter is left to processFrontMatter",
		"---\ntags: [canon/character]\n---\nBody «#canon/character»\n",
		"---\ntags: [canon/character]\n---\nBody #cast\n",
	),
];

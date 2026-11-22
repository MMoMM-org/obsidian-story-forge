/**
 * validateEntityTag — checks a typed entity tag before it is saved
 * (spec 011, PRD F1-AC4..AC7). Refusal wording is the signed-off mockup's
 * (mockups.html E1c), not the SDD example's.
 *
 * Grammar follows Obsidian's tag character class (as used by Tag Wrangler):
 * no whitespace, no ASCII punctuation other than `-`, `_` and `/`, nothing
 * from the General or Supplemental Punctuation blocks, no empty level, and
 * at least one non-digit. Cross-kind checks compare case-insensitively
 * (ADR-57) against the other kinds' current tags; the kind's own tag is
 * never compared with itself. An accepted tag keeps the writer's casing.
 */

import {
	DEFAULT_ENTITY_TAGS,
	KIND_ORDER,
	type EntityTags,
	type TaggedEntityKind,
} from "./entityTags";

/** The outcome of validating a tag: the tag to save, or why it was refused. */
export type EntityTagValidation =
	| { readonly ok: true; readonly tag: string }
	| { readonly ok: false; readonly reason: string };

/** Display name of each tag-carrying kind, as refusals name it. */
export const ENTITY_KIND_LABELS: Readonly<Record<TaggedEntityKind, string>> = Object.freeze({
	character: "Character",
	location: "Location",
	object: "Object",
	lore: "Lore",
	scene: "Scene",
	plotline: "Plotline",
	book: "Book",
});

const FORBIDDEN_CHAR = /[!"#$%&'()*+,.:;<=>?@[\\\]^`{|}~\u2000-\u206F\u2E00-\u2E7F]/u;
const OVERLAP_HINT = "Choose a tag that is not a parent or child of another type's tag.";

function refuse(reason: string): EntityTagValidation {
	return { ok: false, reason };
}

/** Joins labels as "A", "A and B", "A, B and C". */
function joinLabels(labels: readonly string[]): string {
	if (labels.length <= 1) return labels.join("");
	return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** The first grammar rule `tag` breaks, as a refusal reason, or null. */
function grammarProblem(tag: string): string | null {
	if (/\s/u.test(tag)) return "A tag cannot contain spaces. Use - or _ instead, or / for nesting.";
	const forbidden = FORBIDDEN_CHAR.exec(tag);
	if (forbidden) return `A tag cannot contain ${forbidden[0]}.`;
	if (tag.startsWith("/") || tag.endsWith("/")) return "A tag cannot start or end with /.";
	if (tag.includes("//")) return "A tag cannot contain an empty level (//).";
	if (/^\d+$/u.test(tag.replace(/\//g, ""))) {
		return "A tag needs at least one letter; a tag of only digits is not allowed.";
	}
	return null;
}

/** Why `tag` clashes with another kind's current tag, or null. */
function overlapProblem(tag: string, kind: TaggedEntityKind, current: Readonly<EntityTags>): string | null {
	const others = KIND_ORDER.filter((other) => other !== kind);
	const lowered = tag.toLowerCase();
	const same = others.find((other) => current[other].toLowerCase() === lowered);
	if (same) return `${ENTITY_KIND_LABELS[same]} already uses ${current[same]}. Each type needs its own tag.`;
	const children = others.filter((other) => current[other].toLowerCase().startsWith(`${lowered}/`));
	if (children.length > 0) {
		const noun = children.length === 1 ? "tag" : "tags";
		return `${tag} is a parent of the ${joinLabels(children.map((k) => ENTITY_KIND_LABELS[k]))} ${noun}. ${OVERLAP_HINT}`;
	}
	const parent = others.find((other) => lowered.startsWith(`${current[other].toLowerCase()}/`));
	return parent ? `${tag} is a child of the ${ENTITY_KIND_LABELS[parent]} tag. ${OVERLAP_HINT}` : null;
}

/**
 * Validates `raw` as the tag for `kind`. Leading `#`s are dropped; an empty
 * value restores the kind's default tag, which must still clear the other
 * kinds' current tags.
 */
export function validateEntityTag(
	raw: string,
	kind: TaggedEntityKind,
	current: Readonly<EntityTags>,
): EntityTagValidation {
	const typed = raw.trim().replace(/^#+/, "");
	const tag = typed === "" ? DEFAULT_ENTITY_TAGS[kind] : typed;
	const problem = grammarProblem(tag) ?? overlapProblem(tag, kind, current);
	return problem === null ? { ok: true, tag } : refuse(problem);
}

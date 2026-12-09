/**
 * tagChangeNotice — the completion notice of a tag change (spec 011 T8.3, SDD Primary Flow step 7),
 * built to the signed-off mockups E5a (after a rename) and E5b (after Only change the setting).
 *
 * Heading "<Kind> tag changed to #<new>", then one line each for: the notes renamed (rename) or how
 * many still carry the old tag (setting only); the notes left unchanged, one line per reason, named
 * (first five, then "and N more"); half-renamed notes; notes whose `tags` Property kept the old tag;
 * story files and collections updated and kept; those that could not be updated. Shown through
 * `showStepNotice`: no timeout (D5) and an Undo button bound to the step (ADR-65).
 *
 * @ref spec 011 SDD/Runtime View — Primary Flow step 7
 * @ref PRD/F3-AC9
 */
import type { Notice } from "obsidian";
import { keepInMainWindow, showLastingNotice, showStepNotice, type NoticeContent, type StepUndoJournal } from "../undo/undoNotice";
import type { SkippedNote, TagChangeOutcome } from "./applyTagChange";
import { baseName, filesPhrase, plural } from "./tagText";

/** How many names a line lists before "and N more" (SDD Quality Requirements). */
export const NAMES_SHOWN = 5;

const notes = (n: number): string => plural(n, "note", "notes");

/** "A, B, C, D, E and 3 more". */
function names(paths: readonly string[]): string {
	const shown = paths.slice(0, NAMES_SHOWN).map(baseName).join(", ");
	const rest = paths.length - NAMES_SHOWN;
	return rest > 0 ? `${shown} and ${rest} more` : shown;
}

/** Why a note was left unchanged, as the notice says it; the reasons in the order they are listed. */
const SKIP_GROUPS: readonly { readonly reasons: readonly SkippedNote["reason"][]; readonly why: (one: boolean) => string }[] = [
	{ reasons: ["changed"], why: (one) => `${one ? "it" : "they"} changed while renaming` },
	{ reasons: ["missing"], why: (one) => `${one ? "it was" : "they were"} moved or deleted` },
	{ reasons: ["write", "unsafe-edit", "frontmatter"], why: (one) => `${one ? "it" : "they"} could not be written` },
];

function skippedLines(skipped: readonly SkippedNote[]): string[] {
	const out: string[] = [];
	for (const group of SKIP_GROUPS) {
		const hit = skipped.filter((s) => group.reasons.includes(s.reason)).map((s) => s.path);
		if (hit.length === 0) continue;
		out.push(`${notes(hit.length)} left unchanged because ${group.why(hit.length === 1)}: ${names(hit)}`);
	}
	return out;
}

function noteLines(o: TagChangeOutcome): string[] {
	if (o.choice === "setting-only") {
		if (o.stillCarry === 0) return [];
		return [`No note was changed; ${notes(o.stillCarry)} still ${o.stillCarry === 1 ? "carries" : "carry"} #${o.from}`];
	}
	const out = [`${notes(o.renamed.length)} renamed`, ...skippedLines(o.skipped)];
	const half = o.halfRenamed.length;
	if (half > 0) out.push(`${notes(half)} may be half-renamed, and undo cannot restore ${half === 1 ? "it" : "them"}: ${names(o.halfRenamed.map((s) => s.path))}`);
	const prop = o.tagsPropertyNotUpdated.length;
	if (prop > 0) {
		const has = prop === 1 ? "has" : "have";
		out.push(`${notes(prop)} still ${has} #${o.from} in ${prop === 1 ? "its" : "their"} tags Property: ${names(o.tagsPropertyNotUpdated)}`);
	}
	return out;
}

/** The catalog's reason for an install left alone because the writer edited it (`CatalogService.reresolve`). */
const CATALOG_EDITED = "edited";

function artifactLines(o: TagChangeOutcome): string[] {
	const editedCollections = o.catalog.skipped.filter((s) => s.reason === CATALOG_EDITED);
	const failedCollections = o.catalog.skipped.filter((s) => s.reason !== CATALOG_EDITED);
	const updated = filesPhrase(o.storyFiles.written.length, o.catalog.updated.length);
	const keptCount = o.storyFiles.skipped.length + editedCollections.length;
	const kept = filesPhrase(o.storyFiles.skipped.length, editedCollections.length);
	const parts: string[] = [];
	if (updated !== "") parts.push(`${updated} updated`);
	if (kept !== "") parts.push(`${kept} kept #${o.from} because you edited ${keptCount === 1 ? "it" : "them"}`);
	const out = parts.length > 0 ? [parts.join("; ")] : [];
	const failed = [...o.storyFiles.failed, ...failedCollections].map((f) => f.path);
	if (failed.length > 0) out.push(`${filesPhrase(o.storyFiles.failed.length, failedCollections.length)} could not be updated: ${names(failed)}`);
	return out;
}

const capitalise = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** The notice's heading and lines for `outcome` (mockups E5a, E5b). */
export function tagChangeNoticeContent(outcome: TagChangeOutcome): NoticeContent {
	return {
		head: `${capitalise(outcome.kind)} tag changed to #${outcome.to}`,
		lines: [...noteLines(outcome), ...artifactLines(outcome)],
	};
}

/** Log why each note was left out or half-renamed; the notice names them, the console says why. */
function logLeftOut(outcome: TagChangeOutcome): void {
	for (const s of [...outcome.skipped, ...outcome.halfRenamed]) console.debug(`[StoryForge] Tag change: ${s.path}: ${s.message}`);
}

/**
 * Show the completion notice, in the main window `main` (`keepInMainWindow`). With no step to undo
 * (`stepId` null: nothing was recorded) the same text shows without an Undo button, still with no
 * timeout (D5).
 */
export function showTagChangeNotice(journal: StepUndoJournal, outcome: TagChangeOutcome, main: Document): Notice {
	logLeftOut(outcome);
	const content = tagChangeNoticeContent(outcome);
	const notice = outcome.stepId === null ? showLastingNotice(content) : showStepNotice(journal, outcome.stepId, content);
	return keepInMainWindow(notice, main);
}

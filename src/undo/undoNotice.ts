/**
 * undoNotice — the notices of the undo journal (spec 009 ADR-49, mockup U9, P1; spec 011 ADR-65,
 * mockups E5/E5c/E6, D5).
 *
 * - A rejection is a bug, not an outcome: it is logged and the user is told once, in the wording of
 *   `stepLabel`. Shared by the palette commands, both sets of controls and the step-bound Undo.
 * - `showUndoNotice` shows an outcome's text: one line as plain text (spec 009), several as a heading
 *   and one line per span (E6).
 * - `showStepNotice` is a notice with an Undo button bound to one step (E5): it calls
 *   `undo({ expectTop })`, so it undoes that step or nothing, and the journal's own notice says which.
 *
 * DOM safety: element helpers only, drawn into the notice's own `messageEl`, never a fragment from
 * another window's document (see `StoryFilesModal.showResult`).
 */
import { Notice } from "obsidian";
import type { UndoDirection, UndoOptions, UndoOutcome } from "undo/journalTypes";
import { HISTORY_CLEARED_NOTICE, unexpectedErrorNotice } from "undo/stepLabel";

/** Log a rejected undo/redo and show the unexpected-error notice. */
export function reportRejectedUndo(direction: UndoDirection, err: unknown): void {
	console.warn(`[StoryForge] Undo journal: ${direction} failed.`, err);
	new Notice(unexpectedErrorNotice(direction));
}

/** Tell the user the stored history is gone (ADR-48). */
export function showHistoryCleared(): void {
	new Notice(HISTORY_CLEARED_NOTICE);
}

/** The heading and lines of a notice, drawn one per span. */
export interface NoticeContent {
	readonly head: string;
	readonly lines?: readonly string[];
}

function drawContent(notice: Notice, content: NoticeContent): HTMLElement {
	const box = notice.messageEl.createDiv({ cls: "sf-undo-notice" });
	box.createSpan({ cls: "sf-undo-notice-head", text: content.head });
	for (const line of content.lines ?? []) box.createSpan({ cls: "sf-undo-notice-line", text: line });
	return box;
}

/** Show an undo/redo outcome's notice text: lines joined by "\n", the first one the heading. */
export function showUndoNotice(message: string): Notice {
	const [head = "", ...lines] = message.split("\n");
	if (lines.length === 0) return new Notice(message);
	const notice = new Notice("");
	drawContent(notice, { head, lines });
	return notice;
}

/** What the step-bound Undo needs of the journal. */
export interface StepUndoJournal {
	undo(options?: UndoOptions): Promise<UndoOutcome>;
}

/** Outcomes after which the step is still on the undo stack, so the notice and its button stay. */
const STEP_STAYS: ReadonlySet<UndoOutcome["kind"]> = new Set(["blocked", "refused", "failed"]);

/**
 * A notice with `content` and an Undo button that undoes step `stepId` only while it is on top
 * (ADR-65). It has no timeout (D5). After an undo that took the step off the stack it closes; a
 * refusal (E5c, unsaved edit) or a failure leaves it open, and the journal's notice says why.
 * A click does not reach the notice, so Obsidian's click-to-close does not close it first.
 */
export function showStepNotice(journal: StepUndoJournal, stepId: string, content: NoticeContent): Notice {
	const notice = new Notice("", 0);
	const acts = drawContent(notice, content).createDiv({ cls: "sf-undo-notice-acts" });
	const button = acts.createEl("button", { text: "Undo", attr: { type: "button" } });
	button.addEventListener("click", (evt) => {
		evt.stopPropagation();
		button.disabled = true;
		void undoStep(journal, stepId).then((outcome) => {
			if (outcome !== null && !STEP_STAYS.has(outcome.kind)) notice.hide();
			else button.disabled = false;
		});
	});
	return notice;
}

/** Undo `stepId` if it is on top. @returns the outcome, or null when the undo rejected (reported). */
async function undoStep(journal: StepUndoJournal, stepId: string): Promise<UndoOutcome | null> {
	try {
		return await journal.undo({ expectTop: stepId });
	} catch (err) {
		reportRejectedUndo("undo", err);
		return null;
	}
}

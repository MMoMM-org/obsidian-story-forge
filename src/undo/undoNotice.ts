/**
 * undoNotice — the notices of the undo journal (spec 009 ADR-49, mockup U9, P1; spec 011 ADR-65,
 * mockups E5/E5c/E6, D5).
 *
 * - A rejection is a bug, not an outcome: it is logged and the user is told once, in the wording of
 *   `stepLabel`. Shared by the palette commands, both sets of controls and the step-bound Undo.
 * - `showUndoNotice` shows an outcome's text: one line as plain text (spec 009), several as a heading
 *   and one line per span (E6).
 * - `showLastingNotice` shows a heading and lines with no timeout and no button: the step-bound
 *   notice's content when there is no step to undo (D5).
 * - `showStepNotice` is a notice with an Undo button bound to one step (E5): it calls
 *   `undo({ expectTop })`, so it undoes that step or nothing, and the journal's own notice says which.
 *   It closes when the step leaves the undo stack, however it leaves.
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

/** A notice with `content` and no timeout (D5): it stays until the writer closes it. No button. */
export function showLastingNotice(content: NoticeContent): Notice {
	const notice = new Notice("", 0);
	drawContent(notice, content);
	return notice;
}

/**
 * Move `notice` into the notice container of `main`, the main window's document
 * (`app.workspace.containerEl.ownerDocument`). Obsidian shows a notice in the active window; a tag
 * change confirmed in Settings (its own window on 1.15) would put its lasting notice there, and
 * closing Settings would take the notice and its Undo with it (D5: it stays until the writer closes it).
 */
export function keepInMainWindow(notice: Notice, main: Document): Notice {
	const el = notice.containerEl;
	if (el.ownerDocument === main) return notice;
	const box = main.body.querySelector(":scope > .notice-container") ?? main.body.createDiv({ cls: "notice-container" });
	box.appendChild(el);
	return notice;
}

/** What the step-bound Undo needs of the journal. */
export interface StepUndoJournal {
	undo(options?: UndoOptions): Promise<UndoOutcome>;
	onUndoStack(stepId: string): boolean;
	subscribe(listener: () => void): () => void;
}

/**
 * A notice with `content` and an Undo button that undoes step `stepId` only while it is on top
 * (ADR-65). It has no timeout (D5). It closes once the step is off the undo stack, by its button or
 * by any other route (Mod+Z, the palette). While the step stays (a refusal, E5c; a failure; a
 * partial failure that keeps the failed remainder as the same step) the notice and button stay, and
 * the journal's notice says why. A click does not reach the notice, so Obsidian's click-to-close
 * does not close it first.
 */
export function showStepNotice(journal: StepUndoJournal, stepId: string, content: NoticeContent): Notice {
	const notice = new Notice("", 0);
	const closeIfGone = closeWhenStepLeaves(journal, stepId, notice);
	const acts = drawContent(notice, content).createDiv({ cls: "sf-undo-notice-acts" });
	const button = acts.createEl("button", { text: "Undo", attr: { type: "button" } });
	button.addEventListener("click", (evt) => {
		evt.stopPropagation();
		button.disabled = true;
		void undoStep(journal, stepId).then(() => {
			if (!closeIfGone()) button.disabled = false;
		});
	});
	return notice;
}

/**
 * Hide `notice` and stop listening once `stepId` is off the undo stack. Not "off the top": a newer
 * step on top leaves it there, and the button then says to undo the later change first (E5c).
 * Obsidian's Notice has no close event, so a notice the user dismisses keeps this listener until
 * the step leaves the stack (or the journal is disposed); that bounds it.
 * @returns a check that closes the notice if the step is gone; true when it is closed
 */
function closeWhenStepLeaves(journal: StepUndoJournal, stepId: string, notice: Notice): () => boolean {
	let closed = false;
	const closeIfGone = (): boolean => {
		if (closed) return true;
		if (journal.onUndoStack(stepId)) return false;
		closed = true;
		stop();
		notice.hide();
		return true;
	};
	const stop = journal.subscribe(() => void closeIfGone());
	return closeIfGone;
}

/** Undo `stepId` if it is on top; a rejection is reported, and the caller reads the stack after. */
async function undoStep(journal: StepUndoJournal, stepId: string): Promise<void> {
	try {
		await journal.undo({ expectTop: stepId });
	} catch (err) {
		reportRejectedUndo("undo", err);
	}
}

/**
 * tagFieldFeedback — how an entity tag field commits and what it shows afterwards, shared by the
 * Entity tags group in Settings › Scope (spec 011 T8.4) and a built-in's Library Tag field (T8.5),
 * so the two fields cannot drift. Built to the signed-off mockups E1c (refusal), E1f (failure) and
 * E2a ("A refusal appears under the Tag field exactly as in E1c").
 *
 * - Enter or blur (the `change` event) commits the typed text; Enter on a suggestion picked with
 *   the arrow keys commits that suggestion instead (`suggestionPicked`). Escape puts the saved tag back and clears the
 *   message, but only when there is something to put back (otherwise Escape closes the settings).
 *   Typing the saved tag back clears the message too (E1c).
 * - A refusal keeps the typed text and shows the reason; any other result shows the tag in force,
 *   with the E1f sentence for a failure. Messages sit in a polite live region, red.
 *
 * DOM safety: element helpers only; no inline styles (classes in styles.css).
 *
 * @ref spec 011 mockups.html E1c, E1f, E2a
 */
import type { TagChangeResult } from "../tags/TagChangeService";

/** A tag field and the message line under it. */
export interface TagFieldView {
	readonly input: HTMLInputElement;
	readonly message: HTMLElement;
}

/** What a field needs to commit: the tag it shows when nothing is pending, and the request. */
export interface TagFieldBehaviour {
	readonly saved: () => string;
	readonly commit: (raw: string) => void;
	/** True while Enter belongs to the tag popover (a suggestion picked with the arrow keys). */
	readonly suggestionPicked?: () => boolean;
}

/** The reason a failure gives when its error had no message (E1f). */
const UNKNOWN_FAILURE = "an unexpected error";

/** A message line under a tag field: a polite live region (E1c), hidden while empty. */
export function tagMessageLine(parent: HTMLElement, cls: string): HTMLElement {
	return parent.createDiv({ cls: `sf-et-msg ${cls}`, attr: { role: "status", "aria-live": "polite" } });
}

export function showTagMessage(view: TagFieldView, text: string): void {
	view.message.setText(text);
	view.input.addClass("is-invalid");
	view.input.setAttribute("aria-invalid", "true");
}

export function clearTagMessage(view: TagFieldView): void {
	view.message.empty();
	view.input.removeClass("is-invalid");
	view.input.removeAttribute("aria-invalid");
}

/**
 * Show `result` on the field. A refusal keeps the typed text and returns null; otherwise the field
 * shows the tag in force, with the E1f sentence for a failure, and that tag is returned.
 */
export function showTagChangeResult(view: TagFieldView, result: TagChangeResult): string | null {
	if (result.status === "refused") {
		showTagMessage(view, result.reason);
		return null;
	}
	view.input.value = result.tag;
	if (result.status === "failed") showTagMessage(view, describeTagChangeFailure(result));
	else clearTagMessage(view);
	return result.tag;
}

/** Commit on `change` and Enter; Escape and typing the saved tag back clear the message (E1c). */
export function wireTagField(view: TagFieldView, b: TagFieldBehaviour): void {
	const { input } = view;
	input.addEventListener("change", () => b.commit(input.value));
	input.addEventListener("input", () => { if (input.value === b.saved()) clearTagMessage(view); });
	input.addEventListener("keydown", (e) => onTagFieldKey(e, view, b));
}

function onTagFieldKey(e: KeyboardEvent, view: TagFieldView, b: TagFieldBehaviour): void {
	if (e.isComposing) return;
	const { input, message } = view;
	if (e.key === "Enter") {
		e.preventDefault();
		// A picked suggestion commits itself through the `change` event the popover fires.
		if (b.suggestionPicked?.() !== true) b.commit(input.value);
	} else if (e.key === "Escape" && (input.value !== b.saved() || message.textContent !== "")) {
		// Only when there is something to put back; otherwise Escape closes the settings.
		e.preventDefault();
		e.stopPropagation();
		input.value = b.saved();
		clearTagMessage(view);
	}
}

/** E1f: what a failed change says, by whether the new tag was saved before the error. */
export function describeTagChangeFailure(result: Extract<TagChangeResult, { status: "failed" }>): string {
	const reason = asClause(result.message);
	if (!result.settingSaved) return `The tag could not be changed: ${reason}. Nothing was changed.`;
	return `The tag is now ${result.tag}, but the change stopped early: ${reason}. Notes not yet renamed still carry the old tag.`;
}

/** An error message as a clause mid-sentence: first letter lower-cased, no trailing full stop. */
function asClause(message: string): string {
	const text = message.trim().replace(/\.$/, "").trim();
	if (text === "") return UNKNOWN_FAILURE;
	return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * arrowPick — the shared Enter rule of the input popovers (spec 011 E1c, spec 017 ADR-4).
 *
 * `AbstractInputSuggest` highlights its first item, so a bare Enter would always take a suggestion.
 * Enter takes one only after the writer moved through the list with ↑/↓ since the last typed
 * character; otherwise the Enter belongs to the field (its typed text). A click or tap always picks.
 * Used by the settings tag popover and the relation link popover.
 *
 * **Where the arrows are heard.** While a popover is open, Obsidian's keymap takes ↑/↓/Enter/Escape
 * for it: one `keydown` listener on the window, capture phase, registered at app start, which calls
 * `stopPropagation()` on every key the popover handles (Obsidian 1.15.0; live run 2026-12-15, spec
 * 017 T5.4). The field's own `keydown` never sees those arrows. A capture listener on the field's
 * window still does: `stopPropagation` stops the event leaving the window, not the window's other
 * listeners. So the arrows are tracked there, for keys aimed at this field. The listener lets go
 * of the window once the field has left the document.
 */

const isArrow = (e: KeyboardEvent): boolean => e.key === "ArrowDown" || e.key === "ArrowUp";

/** Tracks ↑/↓ on `field` since the last keystroke that changed its text. */
export class ArrowPick {
	private picked = false;

	constructor(field: HTMLElement) {
		const win = field.ownerDocument.defaultView;
		if (win !== null) {
			const onKey = (e: KeyboardEvent): void => {
				if (!field.isConnected) win.removeEventListener("keydown", onKey, true);
				else if (e.target === field && isArrow(e)) this.picked = true;
			};
			win.addEventListener("keydown", onKey, true);
		}
		field.addEventListener("input", () => { this.picked = false; });
	}

	/** Whether an Enter now belongs to the popover (a suggestion picked with the arrow keys). */
	get active(): boolean {
		return this.picked;
	}

	/**
	 * Whether a selection made by `evt` takes the suggestion: a mouse or tap selection always does,
	 * a key only after ↑/↓. Taking uses the arrow up. `"key" in evt`, not `instanceof`: events may
	 * come from another window's realm (the Settings window, a popout).
	 */
	takes(evt?: MouseEvent | KeyboardEvent): boolean {
		if (evt !== undefined && "key" in evt && !this.picked) return false;
		this.picked = false;
		return true;
	}
}

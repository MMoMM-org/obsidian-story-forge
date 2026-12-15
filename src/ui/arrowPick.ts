/**
 * arrowPick — the shared Enter rule of the input popovers (spec 011 E1c, spec 017 ADR-4).
 *
 * `AbstractInputSuggest` highlights its first item, so a bare Enter would always take a suggestion.
 * Enter takes one only after the writer moved through the list with ↑/↓ since the last typed
 * character; otherwise the Enter belongs to the field (its typed text). A click or tap always picks.
 * Used by the settings tag popover and the relation link popover.
 */

/** Tracks ↑/↓ on `field` since the last keystroke that changed its text. */
export class ArrowPick {
	private picked = false;

	constructor(field: HTMLElement) {
		field.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") this.picked = true; });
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

/**
 * chipEditor — the shared chip row of a list or link field (spec 017 ADR-2).
 *
 * Chips with a ×, an add affordance that reveals one entry box at a time, an
 * optional cap (`max: 1` for a single link), and the unresolved look (P4). It
 * reports the WHOLE list through `onChange` after every add or remove; it never
 * writes and never decides when to save — the Anvil maps `onChange` to its
 * immediate commit, the Inspector to its draft.
 *
 * **Untouched values survive (F4).** The row holds the raw stored strings and
 * only splices (remove) or pushes (add); an existing item is never
 * re-serialised, so `[[Mara Stoneway|Mara]]` is written back exactly as stored.
 *
 * **One owner per key.** Without an `attachSuggest` seam the entry box handles
 * Enter (add the typed text) and Escape (drop the box) itself — today's chips.
 * With the seam, the suggestion popover owns both keys on the box and reports
 * back through `onTyped` / `onPick` / `onCancel`; the box adds no key handling
 * of its own, so one Enter can never add twice and one Escape can never both
 * close the popover and drop the box.
 *
 * Marker attributes (`CHIP_*_ATTR`, `data-sf-link`) are those of 008's chips:
 * live flows and the Anvil's marker walk depend on them. Listener discipline as
 * in `fieldControls` (CON-4): listeners only on elements created here.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-2
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K5, K6; P4
 */

import { toWikilink, wikilinkLabel, wikilinkTarget } from "links/wikilinkText";

// Obsidian's popout-window-aware document (see `fieldControls.ts`).
declare const activeDocument: Document;

/** A chip's remove affordance (the mockup's `×`). */
export const CHIP_REMOVE_ATTR = "data-sf-ed-chip-remove";
/** The "+ link" / "+ add" affordance. */
export const CHIP_ADD_ATTR = "data-sf-ed-chip-add";
/** The inline entry box the add affordance reveals. */
export const CHIP_INPUT_ATTR = "data-sf-ed-chip-input";

/** The class and tooltip of a link chip whose note does not exist (P4). */
export const UNRESOLVED_CHIP_CLASS = "sf-ed-chip--unresolved";
export const UNRESOLVED_TOOLTIP = "No note with this name yet";

/** The class of a chip the host has not saved yet (mockup K3: outlined). */
export const PENDING_CHIP_CLASS = "sf-ed-chip--pending";

/**
 * What the entry box's completion is handed. With it attached, the completion
 * owns Enter and Escape on the box: Enter reports `onTyped(text)` (trimmed,
 * non-empty) or `onPick(link)`, and an Escape with its popover already closed
 * reports `onCancel()`.
 */
export interface SuggestContext {
	readonly targets?: readonly string[];
	/** The values the row holds right now. */
	readonly held: () => readonly string[];
	/** A suggestion was taken: its `[[link]]`, added verbatim. */
	readonly onPick: (link: string) => void;
	/** Enter added the typed text: a link row stores `toWikilink(text)`, a free row the text. */
	readonly onTyped: (text: string) => void;
	/** Escape with the popover closed: drop the box. */
	readonly onCancel: () => void;
}

export interface LinkEditingSeams {
	/** Attach completion to the entry box; omitted → plain box (tests, hosts without a vault). */
	readonly attachSuggest?: (input: HTMLInputElement, ctx: SuggestContext) => void;
	/** Whether a stored link resolves; omitted → every link chip drawn as resolved (today's behaviour). */
	readonly resolves?: (raw: string) => boolean;
}

export interface ChipEditorOptions extends LinkEditingSeams {
	/** aria-label of the group (field name). */
	readonly label: string;
	/** Wikilink chips vs free chips. */
	readonly link: boolean;
	/** 1 for a single link; unset = unbounded. */
	readonly max?: number;
	readonly targets?: readonly string[];
	/** The full list after every add/remove. */
	readonly onChange: (values: readonly string[]) => void;
	/**
	 * Whether a chip is not saved yet (K3), asked on every draw. `occurrence`
	 * counts the earlier chips holding the same raw value, so a host can tell a
	 * repeated value's extra copy from the one it holds. Omitted → no chip is
	 * pending (the Anvil writes at once).
	 */
	readonly pending?: (raw: string, occurrence: number) => boolean;
	/** The entry box closed without adding (Escape or an empty Enter). */
	readonly onEntryClosed?: () => void;
}

export interface ChipEditorHandle {
	values(): readonly string[];
	/** Ask `pending` again for every chip, without redrawing the row (an open entry box survives). */
	refreshPending(): void;
	/** The text in the open entry box; "" when the box is closed or empty. */
	entryText(): string;
	/**
	 * Show `next` as the chips without touching an open entry box (its text,
	 * caret and focus survive), unless the row is now full (single link).
	 */
	setValues(next: readonly string[]): void;
}

/**
 * Render the chip row into `host`, seeded with `initial`. After a × the focus
 * moves to `host` (the × is gone from the DOM), so `host` should be focusable.
 */
export function renderChipEditor(
	host: HTMLElement,
	initial: readonly string[],
	opts: ChipEditorOptions,
): ChipEditorHandle {
	const values = [...initial];
	const row = el("div", "sf-ed-chips");
	// A bare div's aria-label is ignored; `role="group"` is what makes the name
	// reach assistive tech.
	row.setAttribute("role", "group");
	row.setAttribute("aria-label", opts.label);
	host.appendChild(row);

	const report = (): void => opts.onChange([...values]);
	const add = (entry: string): void => {
		values.push(entry);
		redraw();
		report();
	};

	const redraw = (keepEntry = false): void => {
		const kept = keepEntry ? row.querySelector<HTMLElement>(".sf-ed-chip-addwrap") : null;
		// The kept box stays in the DOM: a focused node that is removed loses its focus.
		Array.from(row.children).forEach((child) => { if (child !== kept) child.remove(); });
		values.forEach((raw, i) => row.insertBefore(chipEl(raw, i, opts, () => {
			values.splice(i, 1);
			redraw();
			// Focus has to be placed deliberately: the × the user just operated is
			// gone from the DOM, so nothing else can put it anywhere — a keyboard
			// user would otherwise be dropped on <body> mid-edit. The host's click
			// router cannot help either, because a walk from a detached node finds
			// no markers at all (`domTargetWalk.ts`).
			host.focus();
			report();
		}), kept));
		markPending();
		// A field that holds one link offers no second one: the control must
		// never show state it cannot write. Removing the chip brings it back.
		if (values.length >= (opts.max ?? Number.POSITIVE_INFINITY)) {
			const hadFocus = kept?.contains(activeDocument.activeElement) ?? false;
			kept?.remove();
			// Same rule as the ×: never drop a keyboard user on <body>.
			if (hadFocus) host.focus();
		} else if (!kept) row.appendChild(addEl(opts, () => [...values], add));
	};
	const markPending = (): void => {
		const seen = new Map<string, number>();
		row.querySelectorAll<HTMLElement>(".sf-ed-chip").forEach((chip, i) => {
			const raw = values[i]!;
			const occurrence = seen.get(raw) ?? 0;
			seen.set(raw, occurrence + 1);
			chip.classList.toggle(PENDING_CHIP_CLASS, opts.pending?.(raw, occurrence) ?? false);
		});
	};
	redraw();
	return {
		values: () => [...values],
		refreshPending: markPending,
		entryText: () => row.querySelector<HTMLInputElement>(`[${CHIP_INPUT_ATTR}]`)?.value ?? "",
		setValues: (next) => {
			values.splice(0, values.length, ...next);
			redraw(true);
		},
	};
}

/**
 * One chip: its label plus the remove affordance. In a link row the NAME is a
 * link (`data-sf-link`, nested inside the host's `editableField` cell so the
 * nearest marker makes the name win); the × and the chip body stay field
 * chrome. A value that is not a wikilink is a plain chip: not marked, not
 * unresolved. A link the `resolves` seam rejects is drawn unresolved (P4):
 * no link marker, muted class, tooltip, and announced as such.
 */
function chipEl(raw: string, index: number, opts: ChipEditorOptions, onRemove: () => void): HTMLElement {
	const chip = el("span", "sf-ed-chip");
	const label = el("span", "sf-ed-chip-label");
	const text = wikilinkLabel(raw);
	label.textContent = text;
	chip.appendChild(label);

	const target = opts.link ? wikilinkTarget(raw) : null;
	if (target) {
		if (opts.resolves && !opts.resolves(raw)) markUnresolved(chip);
		else markChipLink(label, target);
	}

	const remove = el("span", "sf-ed-chip-x");
	remove.setAttribute(CHIP_REMOVE_ATTR, String(index));
	remove.setAttribute("role", "button");
	remove.setAttribute("tabindex", "0");
	remove.setAttribute("aria-label", `Remove ${text}`);
	remove.textContent = "×";
	activate(remove, onRemove);
	chip.appendChild(remove);
	return chip;
}

/**
 * Mark a chip name as a link, as the sidebar's `stampLinkEl` does: a focusable
 * `role="link"`. The × is a sibling, never a descendant.
 */
function markChipLink(label: HTMLElement, target: string): void {
	label.setAttribute("data-sf-link", target);
	label.setAttribute("role", "link");
	label.setAttribute("tabindex", "0");
}

function markUnresolved(chip: HTMLElement): void {
	chip.classList.add(UNRESOLVED_CHIP_CLASS);
	chip.setAttribute("title", UNRESOLVED_TOOLTIP);
	const note = el("span", "sf-sr-only");
	note.textContent = "Unresolved";
	chip.appendChild(note);
}

/**
 * The add affordance: a button that reveals an inline entry box (S102's
 * "+ link" / "+ add"). Deliberately not a file-picker modal — the value must be
 * one a human could have typed (CON-3).
 */
function addEl(opts: ChipEditorOptions, held: () => readonly string[], onAdd: (entry: string) => void): HTMLElement {
	const { link } = opts;
	const wrap = el("span", "sf-ed-chip-addwrap");

	const button = el("span", "sf-ed-chip-add");
	button.setAttribute(CHIP_ADD_ATTR, link ? "link" : "value");
	button.setAttribute("role", "button");
	button.setAttribute("tabindex", "0");
	button.setAttribute("aria-label", link ? "Add link" : "Add value");
	button.textContent = link ? "+ link" : "+ add";
	wrap.appendChild(button);

	activate(button, () => {
		// One box at a time: a second click (or Enter) on the affordance while the
		// box is open must not stack another one over the first.
		if (wrap.querySelector(`[${CHIP_INPUT_ATTR}]`)) return;
		const entry = entryEl(link);
		// Focus AFTER appending — `focus()` does nothing to a detached node.
		wrap.appendChild(entry).focus();
		// Closing the box without adding: the affordance that opened it is still
		// there, so focus goes back to it — removing the focused box would
		// otherwise drop a keyboard user on <body> (same rule as the × path).
		const cancel = (): void => {
			entry.remove();
			button.focus();
			opts.onEntryClosed?.();
		};
		const typed = (text: string): void => {
			const trimmed = text.trim();
			if (trimmed !== "") onAdd(link ? toWikilink(trimmed) : trimmed);
			else opts.onEntryClosed?.();
		};
		if (opts.attachSuggest) {
			// A callback from a box that is already gone (re-render, cancel) is dropped.
			const live = <A extends unknown[]>(fn: (...args: A) => void) =>
				(...args: A): void => { if (entry.isConnected) fn(...args); };
			opts.attachSuggest(entry, {
				...(opts.targets ? { targets: opts.targets } : {}),
				held,
				onPick: live((picked: string) => onAdd(picked)),
				onTyped: live(typed),
				onCancel: live(cancel),
			});
			return;
		}
		listen(entry, "keydown", (event) => {
			const key = (event as KeyboardEvent).key;
			if (key === "Escape") {
				// Spent here: left to bubble, Obsidian's workspace focuses the last note instead.
				event.preventDefault();
				cancel();
			}
			if (key !== "Enter") return;
			const text = entry.value;
			entry.remove();
			typed(text);
		});
	});
	return wrap;
}

function entryEl(link: boolean): HTMLInputElement {
	const entry = activeDocument.createElement("input");
	entry.type = "text";
	entry.className = "sf-ed-chip-input";
	entry.setAttribute(CHIP_INPUT_ATTR, link ? "link" : "value");
	entry.setAttribute("aria-label", link ? "Link to add" : "Value to add");
	return entry;
}

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

function el(tag: "div" | "span", cls: string): HTMLElement {
	const node = activeDocument.createElement(tag);
	node.className = cls;
	return node;
}

function listen(target: HTMLElement, type: "click" | "keydown", handler: (event: Event) => void): void {
	target.addEventListener(type, handler);
}

/**
 * Wire an affordance that is a `<span role="button">` rather than a `<button>`:
 * click AND Enter/Space, or a keyboard user can reach something that announces
 * itself as a button and cannot operate it (WCAG 2.1.1).
 *
 * `preventDefault` stops Space scrolling the pane. Propagation is deliberately
 * left alone: this handler is on the deeper element so it has already acted by
 * the time the Anvil's Enter/Space parity handler sees the key — it cannot
 * swallow anything, and an earlier comment here claiming otherwise overstated
 * the case (measured, both ways).
 */
function activate(target: HTMLElement, handler: () => void): void {
	listen(target, "click", handler);
	listen(target, "keydown", (event) => {
		const key = (event as KeyboardEvent).key;
		if (key !== "Enter" && key !== " ") return;
		event.preventDefault();
		handler();
	});
}

/**
 * linkSuggest — the suggestion popover on a relation field's entry box (spec 017 F2, F3).
 *
 * The box suggests notes of the field's kinds from a `LinkCandidateSource`. Enter takes a
 * suggestion only after ↑/↓ since the last typed character, a click or tap always takes it, and
 * any other Enter adds the typed text as a new link (the shared rule in `ArrowPick`, ADR-4).
 * A picked note becomes the source's `[[link]]` (ADR-5).
 *
 * - P1: each row names its note's kind only when the field accepts more than one kind (K9).
 * - P2: with nothing to suggest for typed text, the list holds one hint row saying Enter adds the
 *   text as a new link (K5). Obsidian closes an input popover whose list is empty, so the hint is a
 *   row of its own, and taking it, by any means, adds the typed text.
 * - Key routing (Obsidian 1.15.0, live run 2026-12-15): while the popover is open, Obsidian's keymap
 *   takes ↑/↓/Enter/Escape for it in a window capture listener and stops them there — the box's own
 *   `keydown` never sees them. An Enter with the popover closed (e.g. after Escape) reaches the box,
 *   which adds the typed text once that keypress is over, unless the popover took the same event.
 * - Escape closes the popover first (the popover's own Escape, which calls the overridden
 *   `close()`); an Escape with the popover already closed reaches the box and reports `onCancel`
 *   (the chip row drops the box). The popover is the single owner of Enter and Escape on the box
 *   (spec 017 T3.1). Every Escape the box sees is `preventDefault`ed: Obsidian's Workspace has a
 *   bubbling window `keydown` listener that, for an Escape not default-prevented, focuses the most
 *   recent note — it took focus from the add affordance, and on a phone closed the drawer holding
 *   the Workbench. "Open" is tracked from what the popover last listed and from `close()`, which
 *   Obsidian's Escape, blur and hidden-input paths all call, so a popover closed another way does
 *   not leave the box needing a second Escape.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-4, ADR-5
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K2, K5, K9; P1, P2
 */

import { AbstractInputSuggest, type App, type TFile } from "obsidian";

import { ArrowPick } from "../ui/arrowPick";
import type { LinkCandidateSource } from "./linkCandidates";

/** The hint row shown instead of suggestions when nothing matches the typed text (P2). */
export interface NoMatchHint {
	readonly noMatch: string;
}

/** One popover row: a note to link, or the no-match hint. */
export type LinkSuggestion = TFile | NoMatchHint;

export interface LinkSuggestOptions {
	readonly source: LinkCandidateSource;
	/** The kinds the field accepts; absent = any note. */
	readonly targets?: readonly string[];
	/** The links the field already holds, read on every keystroke. */
	readonly held: () => readonly string[];
	/** The note being edited: links are written as seen from it. */
	readonly sourcePath: string;
	/** A suggestion was taken: its `[[link]]`. */
	readonly onPick: (link: string) => void;
	/** Enter added the typed text (trimmed, never empty) as a new link (F3). */
	readonly onTyped: (text: string) => void;
	/** Escape with the popover already closed: the writer is leaving the box. */
	readonly onCancel?: () => void;
	/** A note's kind, for the label in multi-kind fields (P1); null when it has none. */
	readonly kindOf?: (file: TFile) => string | null;
}

const isHint = (value: LinkSuggestion): value is NoMatchHint => "noMatch" in value;

/** "characters" for `character`; mass nouns stay as they are. */
const kindPlural = (kind: string): string => (kind === "lore" ? kind : `${kind}s`);

class LinkSuggest extends AbstractInputSuggest<LinkSuggestion> {
	private readonly arrows: ArrowPick;
	/** The last keyboard event the popover took, so the box does not add the same Enter again. */
	private lastTaken: Event | null = null;
	/** Whether the popover is listing anything, as far as this class has seen. */
	private listed = false;

	constructor(app: App, private readonly input: HTMLInputElement, private readonly opts: LinkSuggestOptions) {
		super(app, input);
		this.arrows = new ArrowPick(input);
		input.addEventListener("keydown", (e) => this.onKeyDown(e));
	}

	protected getSuggestions(query: string): LinkSuggestion[] {
		const { source, targets, held, sourcePath } = this.opts;
		const files = source.candidates(query, targets, held(), sourcePath);
		const typed = query.trim();
		const list: LinkSuggestion[] = files.length > 0 || typed === "" ? files : [{ noMatch: typed }];
		this.listed = list.length > 0;
		return list;
	}

	renderSuggestion(value: LinkSuggestion, el: HTMLElement): void {
		if (isHint(value)) {
			el.createSpan({ cls: "sf-link-suggest-hint", text: this.hintText(value.noMatch) });
			return;
		}
		el.createSpan({ text: value.basename });
		const kind = this.isMultiKind() ? this.opts.kindOf?.(value) : null;
		if (kind) el.createSpan({ cls: "sf-link-suggest-kind", text: kind });
	}

	selectSuggestion(value: LinkSuggestion, evt?: MouseEvent | KeyboardEvent): void {
		if (evt !== undefined && "key" in evt) this.lastTaken = evt;
		const takes = this.arrows.takes(evt);
		this.close();
		if (isHint(value) || !takes) {
			this.commitTyped();
			return;
		}
		this.opts.onPick(this.opts.source.linkTo(value, this.opts.sourcePath));
	}

	override close(): void {
		this.listed = false;
		super.close();
	}

	private onKeyDown(e: KeyboardEvent): void {
		if (e.isComposing) return;
		if (e.key === "Escape") {
			// Spent here: left to bubble, Obsidian's workspace would focus the last note (see header).
			e.preventDefault();
			const wasListed = this.listed;
			this.close();
			if (!wasListed) this.opts.onCancel?.();
		} else if (e.key === "Enter") {
			window.setTimeout(() => { if (this.lastTaken !== e) this.commitTyped(); }, 0);
		}
	}

	private commitTyped(): void {
		const text = this.input.value.trim();
		if (text !== "") this.opts.onTyped(text);
	}

	private isMultiKind(): boolean {
		return (this.opts.targets?.length ?? 0) > 1;
	}

	private hintText(typed: string): string {
		const [only, ...rest] = this.opts.targets ?? [];
		const kinds = only !== undefined && rest.length === 0 ? kindPlural(only) : "notes";
		return `No matching ${kinds} — Enter adds “${typed}” as a new link`;
	}
}

/** Attach the link popover to a relation field's entry box. */
export function attachLinkSuggest(app: App, input: HTMLInputElement, opts: LinkSuggestOptions): void {
	new LinkSuggest(app, input, opts);
}

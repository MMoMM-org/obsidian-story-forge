/**
 * InspectorController — edit-mode overlay hosted inside SidebarView.
 *
 * Hosts transient in-memory per-field dirty/saving/saved/error state.
 * Renders M3 read-only detail plus editable scalar/enum controls for the
 * active entity. Delegates writes to frontmatterWriter.commit.
 *
 * Listener discipline (CON-4):
 *   Delegated DOM listeners are attached via container.addEventListener with an
 *   AbortSignal. A new AbortController is created at the start of each render()
 *   call and its previous controller is aborted, so listeners from a prior
 *   container are released immediately (no accumulation across re-renders). The
 *   controller is also aborted in teardown() and via owner.register() on
 *   Component unload — three layers of cleanup.
 *
 * Refresh rules (SDD/ADR-42, closes #30):
 *   SidebarView forwards metadataCache.changed through `notifyFileChanged(file)`.
 *   Each field is judged on its own. `clean` and `saved` fields take the file's
 *   value in place (a `saved` field whose value changed returns to `clean` and
 *   drops its advisory). `dirty` and `error` fields keep their text but compare
 *   against the file's value from then on; `saving` fields keep both. While any
 *   field is protected the full redraw is blocked and owed; it runs through
 *   `onGuardCleared` once the last protected field is `clean` or `saved` again.
 *
 * Chip fields (spec 017 ADR-7):
 *   A field with `chips` is drawn through `chipEditor` as a draft: an add or a
 *   remove sets `draftValue` (a single link: its one string or `null`) and the
 *   status, never writes; Save/Retry go under the chips and the label is marked.
 *   Save, Retry, the undo probe and the refresh rules are the scalar ones. A
 *   value chips cannot show without rewriting it stays read-only.
 *
 * Out-of-vocab advisory (ADR-7 carry-over):
 *   When a select field is committed successfully ({ok:true}) but the value is
 *   not in the declared vocabulary, the controller shows a non-blocking inline
 *   advisory cue ([data-sf-inspector-advisory]). Detection uses editableFields'
 *   selectVocab — no changes to frontmatterWriter's return shape.
 *
 * @ref SDD/ADR-3 — Inspector home = edit-mode overlay inside SidebarView
 * @ref SDD/ADR-7 — block type errors, warn vocab; out-of-vocab advisory visible
 * @ref PRD/AC-F6.1 — read-only detail + editable scalar/enum
 * @ref PRD/AC-F6.2 — dirty state
 * @ref PRD/AC-F6.4 — committed edit fans out via metadataCache
 * @ref CON-1 — transient in-memory state only, NEVER persisted
 * @ref CON-4 — teardown discipline: AbortSignal + owner.register, no registerDomEvent
 */

import type { App, TFile, Component } from "obsidian";
import type { NoteContext } from "scoping/NoteContext";
import type { PendingReason } from "undo/journalTypes";
import { isEditableText } from "undo/undoKeys";
import { deepEqual } from "undo/yamlValue";
import { renderChipEditor, type ChipEditorHandle, type LinkEditingSeams } from "editor/chipEditor";
import { wikilinkLabel, wikilinkTarget } from "links/wikilinkText";
import { commit } from "./frontmatterWriter";
import { isChipEditable, isScalarEditable, selectVocab } from "./editableFields";
import type { FieldSpec } from "./frontmatterWriter";
import type { ChipSpec, InspectorField } from "./inspectorFieldsFromModel";
import { unresolvedEl, stampLinkEl } from "../panel/components";

declare const activeDocument: Document;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Per-field transient state (never persisted — CON-1). */
type FieldStatus =
	| { kind: "clean" }
	| { kind: "dirty" }
	| { kind: "saving" }
	| { kind: "saved" }
	| { kind: "error"; reason: "validation" | "write"; message: string };

interface FieldState {
	spec: InspectorField;
	committedValue: unknown;
	draftValue: unknown;
	status: FieldStatus;
	/** DOM: the commit affordance element for this field, if rendered. */
	commitEl: HTMLElement | null;
	/** DOM: the error/advisory element for this field, if rendered. */
	feedbackEl: HTMLElement | null;
	/** DOM: the retry element for this field, if rendered. */
	retryEl: HTMLElement | null;
	/** DOM: the input/select for this field. */
	inputEl: HTMLElement | null;
	/** DOM: the field's whole row, redrawn in place on an outside change. */
	rowEl: HTMLElement | null;
	/** The chip row of a chip field, to re-mark its unsaved chips after a write. */
	chipEditor: ChipEditorHandle | null;
	/**
	 * True when the last successful commit was an out-of-vocab select value.
	 * Drives the inline advisory cue (ADR-7 carry-over). Never persisted (CON-1).
	 */
	_outOfVocabAdvisory: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Stringify a frontmatter value to a displayable string. */
function displayValue(v: unknown): string {
	if (v === null || v === undefined) return "";
	if (Array.isArray(v)) return (v as unknown[]).map(item => String(item)).join(", ");
	if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
	return "[complex value]";
}

/** Read the scalar input value from an input or select element. */
function readInputValue(el: HTMLElement, _fieldType: FieldSpec["type"]): unknown {
	// Distinguish input vs select by tag name — avoids cross-window .instanceOf()
	// issues in test environments while matching behaviour in the real runtime.
	const tag = el.tagName.toLowerCase();
	if (tag === "input") {
		const inputEl = el as HTMLInputElement;
		if (inputEl.type === "checkbox") return inputEl.checked;
		// Number fields use type="text" with data-sf-field-type="number"
		// to preserve the raw string during editing. The value is parsed only
		// when the user commits (frontmatterWriter validates the type).
		const isNumericField = el.getAttribute("data-sf-field-type") === "number";
		if (isNumericField) {
			if (inputEl.value === "") return null;
			// Try to parse; if it's a valid number return it, else return the raw string
			// (will fail validation in frontmatterWriter, but is preserved in the input)
			const n = parseFloat(inputEl.value);
			return isNaN(n) ? inputEl.value : n;
		}
		return inputEl.value === "" ? null : inputEl.value;
	}
	if (tag === "select") {
		const selEl = el as HTMLSelectElement;
		return selEl.value === "" ? null : selEl.value;
	}
	return null;
}

/**
 * A boolean field whose file holds something else (a string "true"). A checkbox
 * can only say checked or unchecked, so it would show "false" over a file that
 * says "true"; the field is shown as the text it holds, read-only, instead.
 */
function isMisTypedBoolean(spec: FieldSpec, committed: unknown): boolean {
	return spec.type === "boolean" && committed !== null && committed !== undefined && committed !== "" && typeof committed !== "boolean";
}

/** Return true if the given value is out of the declared select vocabulary. */
function isOutOfVocab(spec: FieldSpec, value: unknown): boolean {
	const vocab = selectVocab(spec);
	if (!vocab || vocab.length === 0) return false;
	return typeof value === "string" && !vocab.includes(value);
}

/** Statuses that hold text the file does not: an outside change must not overwrite it (ADR-42). */
const PROTECTED: ReadonlySet<FieldStatus["kind"]> = new Set(["dirty", "saving", "error"]);

/** Safely convert a known-primitive unknown value to string for comparison. */
function toComparableString(v: unknown): string {
	if (v === null || v === undefined) return "";
	if (typeof v === "string") return v;
	if (typeof v === "number" || typeof v === "boolean") return String(v);
	return "";
}

/**
 * A chip field's stored value as the list its chips show: a string is a list
 * of one, empty/absent is none. `null` when the value is not a list of strings
 * (a number, an object, a list holding one): the row cannot show it as chips
 * without rewriting it, so it stays read-only.
 */
function chipList(value: unknown): string[] | null {
	if (value === null || value === undefined || value === "") return [];
	if (typeof value === "string") return [value];
	if (Array.isArray(value) && value.every((item): item is string => typeof item === "string")) return [...value];
	return null;
}

/**
 * A chip field's value in the shape its draft takes (SDD Complex Logic): a
 * single link is its one string or `null`, a list is a list.
 */
function normaliseChipValue(chips: ChipSpec, value: unknown): unknown {
	const list = chipList(value);
	if (list === null) return value;
	if (chips.max === 1) return list.length === 1 ? list[0] : list.length === 0 ? null : list;
	return list;
}

/**
 * Whether a draft chip is not in the file yet (mockup K3, outlined): the
 * `occurrence`-th copy of `raw` is pending when the file holds fewer copies.
 * A value removed and added back is not pending; a value added twice where
 * the file holds it once outlines only the extra copy. Exact raw strings, as
 * the draft compare uses.
 */
function chipPending(committed: unknown, raw: string, occurrence: number): boolean {
	const held = (chipList(committed) ?? []).filter((item) => item === raw).length;
	return occurrence >= held;
}

/** True when a chip draft says what the stored value says (`owner: ""` and no chip match). */
function chipDraftMatches(chips: ChipSpec, committed: unknown, draft: unknown): boolean {
	return deepEqual(normaliseChipValue(chips, committed), normaliseChipValue(chips, draft));
}

/** Whether a chip field's entry box is open with text typed in it. */
function holdsEntryText(state: FieldState): boolean {
	return (state.chipEditor?.entryText().trim() ?? "") !== "";
}

/** The draft comparison for any field: chips compare as lists, the rest as text. */
function fieldDraftMatches(spec: InspectorField, committed: unknown, draft: unknown): boolean {
	return spec.chips ? chipDraftMatches(spec.chips, committed, draft) : draftMatches(committed, draft);
}

/**
 * True when a field's draft says what its stored value says, so it holds no
 * unsaved text. Empty, null and absent compare as one value ("" through
 * toComparableString); a checkbox reads an absent value as unchecked, so
 * checking then unchecking is back where it began.
 */
function draftMatches(committed: unknown, draft: unknown): boolean {
	const committedNullish = committed === null || committed === undefined || committed === "";
	if (committedNullish && draft === false) return true;
	return toComparableString(draft) === toComparableString(committed);
}

// ---------------------------------------------------------------------------
// InspectorController
// ---------------------------------------------------------------------------

export class InspectorController {
	private readonly app: App;
	/** Per-field state keyed by field name. Transient — cleared on teardown. */
	private fieldStates: Map<string, FieldState> = new Map();
	/** Current context snapshot. */
	private ctx: NoteContext | null = null;
	/**
	 * Generation counter. Incremented on every render/teardown. Async commit
	 * callbacks capture the gen at dispatch time and bail if stale.
	 */
	private gen = 0;
	/**
	 * AbortController for the current set of delegated DOM listeners.
	 *
	 * Aborted at the start of each render() and teardown() so old listeners on
	 * a recreated container are released immediately — preventing accumulation
	 * on the owner Component across re-renders. The owner's unload also calls
	 * abort() via owner.register() (registered once in the constructor).
	 */
	private _listenerController: AbortController | null = null;
	/** A full redraw was blocked by a protected field and is still owed (ADR-42). */
	private _redrawOwed = false;
	/** Set by SidebarView: runs the owed redraw once no field is protected. */
	onGuardCleared?: () => void;
	/** Suggestions and the unresolved look for chip rows; absent → plain entry boxes. */
	private _seams: LinkEditingSeams | undefined;

	constructor(app: App, owner: Component) {
		this.app = app;
		// The owning view unloaded (possibly without teardown()): release the
		// listeners, drop every field, and let no late commit or owed redraw run.
		owner.register(() => { this.teardown(); });
	}

	// -------------------------------------------------------------------------
	// Public API
	// -------------------------------------------------------------------------

	/**
	 * Render the Inspector into `container` for the given context and fields.
	 *
	 * Delegated listeners are attached via container.addEventListener with an
	 * AbortSignal (replaced on each render — no per-field-per-render accumulation).
	 *
	 * Re-rendering (new subject) should be preceded by teardown() to clear state.
	 *
	 * @param headings  field name -> a heading to draw above that field's row
	 * @param seams     link suggestions and resolution for chip rows (spec 017)
	 */
	render(
		container: HTMLElement,
		ctx: NoteContext,
		fields: InspectorField[],
		headings: ReadonlyMap<string, string> = new Map(),
		seams?: LinkEditingSeams,
	): void {
		this.ctx = ctx;
		this._seams = seams;

		// Build fresh per-field state for fields not already tracked.
		// Existing dirty/error state for the same field key is PRESERVED across
		// re-renders of the same subject (dirty-guard — see notifyFileChanged).
		for (const spec of fields) {
			if (!this.fieldStates.has(spec.name)) {
				this.fieldStates.set(spec.name, {
					spec,
					committedValue: ctx.frontmatter[spec.name] ?? null,
					draftValue: ctx.frontmatter[spec.name] ?? null,
					status: { kind: "clean" },
					commitEl: null,
					feedbackEl: null,
					retryEl: null,
					inputEl: null,
					rowEl: null,
					chipEditor: null,
					_outOfVocabAdvisory: false,
				});
			} else {
				// Same subject redrawn: clean/saved fields take ctx's value; a
				// draft or a write in flight survives (ADR-42).
				const existing = this.fieldStates.get(spec.name)!;
				existing.spec = spec;
				if (!PROTECTED.has(existing.status.kind)) {
					this._takeOutsideValue(existing, ctx.frontmatter[spec.name] ?? null);
				}
			}
		}

		this._renderFields(container, fields, headings);
		// Abort any previous listener set (prevents accumulation across re-renders).
		this._listenerController?.abort();
		this._listenerController = new AbortController();
		this._registerDelegatedListeners(container, this._listenerController.signal);
	}

	/**
	 * Tear down transient state. Called by SidebarView on onClose or re-subject.
	 * Clears all dirty/error state from memory (never persisted — CON-1).
	 */
	teardown(): void {
		this.fieldStates.clear();
		this.ctx = null;
		this._redrawOwed = false; // a new subject (or none) settles what was owed
		this.gen++;
		this._listenerController?.abort();
		this._listenerController = null;
	}

	/**
	 * The subject's file changed (metadataCache.changed or a FileClass change).
	 *
	 * Fields without unsaved text take the file's value in place, at once; see
	 * the refresh rules in the file header (ADR-42).
	 *
	 * @returns `true` when a protected field blocks the full redraw: the caller
	 *   MUST skip it, and it is owed through `onGuardCleared`. `false` when the
	 *   caller should redraw (or the file is not the subject).
	 */
	notifyFileChanged(file: TFile): boolean {
		if (!this.ctx || file.path !== this.ctx.activeFile.path) return false;
		const cache = this.app.metadataCache.getFileCache(file);
		if (cache) this._refreshInPlace(cache.frontmatter ?? {});
		// Nothing protected: the caller's redraw is the owed one, if any (S1).
		this._redrawOwed = this._hasProtected();
		return this._redrawOwed;
	}

	/**
	 * The undo registry's probe (ADR-39): `draft` while the subject `path` has a
	 * `dirty` or `error` field, `write` while one is `saving`, else `null`.
	 */
	isBusy(path: string): PendingReason | null {
		if (this.ctx?.activeFile.path !== path) return null;
		const kinds = Array.from(this.fieldStates.values(), (state) => state.status.kind);
		if (kinds.includes("dirty") || kinds.includes("error")) return "draft";
		return kinds.includes("saving") ? "write" : null;
	}

	/**
	 * Mod+Z in the Workbench (ADR-37): `text` lets the browser undo typing in a
	 * field that holds unsaved text, or in a text input that is not ours;
	 * `journal` for a clean/saved field and anything that takes no typed text.
	 */
	undoKeyPolicy(target: EventTarget | null): "text" | "journal" {
		if (!isEditableText(target)) return "journal";
		const name = (target as HTMLElement).getAttribute("data-sf-inspector-input");
		const state = name === null ? undefined : this.fieldStates.get(name);
		if (!state || state.inputEl !== target) return "text";
		return PROTECTED.has(state.status.kind) ? "text" : "journal";
	}

	// -------------------------------------------------------------------------
	// Refresh (ADR-42)
	// -------------------------------------------------------------------------

	/** Take the file's frontmatter into every field, redrawing the rows that changed. */
	private _refreshInPlace(frontmatter: Record<string, unknown>): void {
		if (this.ctx) this.ctx = { ...this.ctx, frontmatter };
		for (const state of this.fieldStates.values()) {
			if (this._takeOutsideValue(state, frontmatter[state.spec.name] ?? null)) this._redrawRow(state);
		}
	}

	/**
	 * What the file's `value` does to one field. `saving` keeps everything (its
	 * write settles it); `dirty`/`error` keep the draft but compare against the
	 * file from now on, and become `clean` when the file now holds the draft;
	 * `clean`/`saved` adopt a changed value and become `clean`,
	 * which also drops an out-of-vocab advisory (it is drawn only while `saved`,
	 * and every commit sets it afresh).
	 * @returns true when the field's row must be redrawn
	 */
	private _takeOutsideValue(state: FieldState, value: unknown): boolean {
		const kind = state.status.kind;
		if (kind === "saving") return false;
		if (kind === "dirty" || kind === "error") {
			state.committedValue = value;
			if (!fieldDraftMatches(state.spec, value, state.draftValue)) {
				// The draft stays, but what counts as unsaved moved with the file (K3).
				state.chipEditor?.refreshPending();
				return false;
			}
			state.status = { kind: "clean" }; // the file now holds the draft
			return true;
		}
		if (deepEqual(state.committedValue, value)) return false;
		state.committedValue = value;
		state.draftValue = value;
		state.status = { kind: "clean" };
		return true;
	}

	/**
	 * Replace a field's row with a fresh one; listeners are delegated, so nothing
	 * to re-attach. A caret in the old control moves to the end of the new one.
	 */
	private _redrawRow(state: FieldState): void {
		const old = state.rowEl;
		if (!old?.parentNode) return;
		if (state.chipEditor && holdsEntryText(state) && this._fitsChips(state.spec, state)) {
			// Half-typed text in the entry box survives: only the chips change (#102).
			state.chipEditor.setValues(chipList(state.draftValue) ?? []);
			this._updateFieldAffordances(old, state.spec, state);
			return;
		}
		const hadFocus = state.inputEl !== null && state.inputEl === activeDocument.activeElement;
		old.replaceWith(this._buildRow(state.spec, state));
		// Setting a text input's value already puts its caret at the end (HTML value setter).
		if (hadFocus) state.inputEl?.focus();
	}

	private _hasProtected(): boolean {
		for (const state of this.fieldStates.values()) {
			// Half-typed text in a chip entry box is kept like a draft (#102).
			if (PROTECTED.has(state.status.kind) || holdsEntryText(state)) return true;
		}
		return false;
	}

	/** Run the owed redraw once the last protected field is clean or saved again. */
	private _settleOwed(): void {
		if (!this._redrawOwed || this._hasProtected()) return;
		this._redrawOwed = false;
		this.onGuardCleared?.();
	}

	// -------------------------------------------------------------------------
	// DOM rendering
	// -------------------------------------------------------------------------

	private _renderFields(
		container: HTMLElement,
		fields: InspectorField[],
		headings: ReadonlyMap<string, string>,
	): void {
		for (const spec of fields) {
			const state = this.fieldStates.get(spec.name)!;
			const heading = headings.get(spec.name);
			if (heading !== undefined) {
				const headingEl = activeDocument.createElement("h4");
				headingEl.className = "sf-inspector-section";
				headingEl.textContent = heading;
				container.appendChild(headingEl);
			}
			container.appendChild(this._buildRow(spec, state));
		}
	}

	/** One field's row: label, then its control or read-only value. */
	private _buildRow(spec: InspectorField, state: FieldState): HTMLElement {
		// Only a row drawn as chips holds a chip editor: a rebuild as scalar or read-only must not keep the old one.
		state.chipEditor = null;
		const fieldRow = activeDocument.createElement("div");
		fieldRow.className = "sf-inspector-field";

		const labelEl = activeDocument.createElement("span");
		labelEl.className = "sf-inspector-label";
		labelEl.textContent = spec.name;
		labelEl.setAttribute("data-sf-inspector-field-label", spec.name);
		fieldRow.appendChild(labelEl);

		if (isChipEditable(spec) && this._fitsChips(spec, state)) {
			this._renderChipField(fieldRow, spec, state);
		} else if (isScalarEditable(spec) && !isMisTypedBoolean(spec, state.committedValue)) {
			this._renderEditableField(fieldRow, spec, state);
		} else {
			this._renderReadOnlyField(fieldRow, spec, state);
		}
		state.rowEl = fieldRow;
		return fieldRow;
	}

	/**
	 * Whether a chip field's value can be drawn as chips without rewriting it: a
	 * list of strings (a single link: at most one), else it stays read-only.
	 */
	private _fitsChips(spec: InspectorField, state: FieldState): boolean {
		const list = chipList(state.draftValue);
		return list !== null && (spec.chips?.max !== 1 || list.length <= 1);
	}

	/**
	 * A list or link field as a chip draft (spec 017 ADR-7): every add/remove sets
	 * the draft and its status — no write. Save and Retry go under the chips (P3).
	 */
	private _renderChipField(fieldRow: HTMLElement, spec: InspectorField, state: FieldState): void {
		const chips = spec.chips!;
		fieldRow.classList.add("sf-inspector-field--chips");
		const host = activeDocument.createElement("div");
		host.className = "sf-inspector-chip-host";
		// chipEditor moves the focus here after a ×, so it must be focusable.
		host.tabIndex = -1;
		fieldRow.appendChild(host);
		const actions = activeDocument.createElement("div");
		actions.className = "sf-inspector-actions";
		fieldRow.appendChild(actions);
		state.inputEl = null;

		const seams = this._seams;
		state.chipEditor = renderChipEditor(host, chipList(state.draftValue) ?? [], {
			label: spec.name,
			link: chips.link,
			...(chips.max === undefined ? {} : { max: chips.max }),
			...(chips.targets === undefined ? {} : { targets: chips.targets }),
			// Suggestions only on link rows (recorded decision); a free row is a plain box.
			...(chips.link && seams?.attachSuggest ? { attachSuggest: seams.attachSuggest } : {}),
			...(seams?.resolves ? { resolves: seams.resolves } : {}),
			pending: (raw, occurrence) => chipPending(state.committedValue, raw, occurrence),
			onEntryClosed: () => this._settleOwed(),
			onChange: (values) => {
				state.draftValue = chips.max === 1 ? (values[0] ?? null) : [...values];
				state.status = { kind: chipDraftMatches(chips, state.committedValue, state.draftValue) ? "clean" : "dirty" };
				this._updateFieldAffordances(fieldRow, spec, state);
				this._settleOwed();
			},
		});
		this._updateFieldAffordances(fieldRow, spec, state);
	}

	private _renderEditableField(
		fieldRow: HTMLElement,
		spec: FieldSpec,
		state: FieldState,
	): void {
		const value = state.draftValue;

		if (spec.type === "select") {
			const vocab = selectVocab(spec) ?? [];
			const sel = activeDocument.createElement("select");
			sel.className = "dropdown sf-inspector-input sf-inspector-select";
			sel.setAttribute("data-sf-inspector-input", spec.name);

			// Add an empty option for null/undefined
			const emptyOpt = activeDocument.createElement("option");
			emptyOpt.value = "";
			emptyOpt.textContent = "—";
			sel.appendChild(emptyOpt);

			// Add vocab options
			for (const v of vocab) {
				const opt = activeDocument.createElement("option");
				opt.value = v;
				opt.textContent = v;
				sel.appendChild(opt);
			}

			// Handle pre-existing out-of-vocab value
			const strValue = typeof value === "string" ? value : "";
			if (strValue && !vocab.includes(strValue)) {
				const outOpt = activeDocument.createElement("option");
				outOpt.value = strValue;
				outOpt.textContent = strValue;
				sel.appendChild(outOpt);
			}

			sel.value = strValue;
			fieldRow.appendChild(sel);
			state.inputEl = sel;
		} else if (spec.type === "boolean") {
			// A real checkbox: the writer rejects the string "true" for a boolean field.
			const input = activeDocument.createElement("input");
			input.type = "checkbox";
			input.setAttribute("data-sf-inspector-input", spec.name);
			input.checked = value === true;
			fieldRow.appendChild(input);
			state.inputEl = input;
		} else if (spec.type === "number") {
			const input = activeDocument.createElement("input");
			// Use type="text" to allow intermediate values (e.g. "12.", "-5", "thirty")
			// and preserve the edit on validation error. Numeric validation runs in
			// frontmatterWriter.commit, not in the DOM. This is intentional for UX
			// (user can see their invalid entry when the error appears) and matches
			// the "preserve the edit" requirement (AC-F6.5).
			input.type = "text";
			input.inputMode = "numeric";
			input.className = "sf-inspector-input sf-inspector-number";
			input.setAttribute("data-sf-field-type", "number");
			input.setAttribute("data-sf-inspector-input", spec.name);
			input.value = value !== null && value !== undefined ? toComparableString(value) : "";
			fieldRow.appendChild(input);
			state.inputEl = input;
		} else {
			// text and other scalar types
			const input = activeDocument.createElement("input");
			input.type = "text";
			input.className = "sf-inspector-input sf-inspector-text";
			input.setAttribute("data-sf-inspector-input", spec.name);
			input.value = value !== null && value !== undefined ? toComparableString(value) : "";
			fieldRow.appendChild(input);
			state.inputEl = input;
		}

		// Render affordance elements based on current state
		this._updateFieldAffordances(fieldRow, spec, state);
	}

	private _renderReadOnlyField(
		fieldRow: HTMLElement,
		spec: FieldSpec,
		state: FieldState,
	): void {
		// A `relation` covers one link and many (`SPEC_TYPE.MultiFile`), and only the
		// value says which. The single chip would join a list into one broken link.
		if (spec.type === "relation" && !Array.isArray(state.committedValue)) {
			this._renderRelationChip(fieldRow, spec, state);
		} else if (spec.type === "relation" || spec.type === "list") {
			this._renderListChips(fieldRow, state);
		} else {
			// fixed and any other read-only types: plain text display
			const valueEl = activeDocument.createElement("span");
			valueEl.className = "sf-inspector-readonly-value";
			valueEl.textContent = displayValue(state.committedValue) || "—";
			fieldRow.appendChild(valueEl);
		}
	}

	/** Render a relation field as a resolved link chip or an unresolved muted element. */
	private _renderRelationChip(
		fieldRow: HTMLElement,
		spec: FieldSpec,
		state: FieldState,
	): void {
		const raw = state.committedValue;
		const rawStr = displayValue(raw);
		if (!rawStr) {
			const emptyEl = activeDocument.createElement("span");
			emptyEl.className = "sf-inspector-readonly-value";
			emptyEl.textContent = "—";
			fieldRow.appendChild(emptyEl);
			return;
		}
		// `[[A|b]]` reads `b` and resolves `A`; a bare name resolves as itself.
		const linkText = wikilinkTarget(rawStr) ?? rawStr;
		const label = wikilinkLabel(rawStr);
		const sourcePath = this.ctx?.activeFile.path ?? "";
		const resolvedFile = this.app.metadataCache.getFirstLinkpathDest(linkText, sourcePath);
		if (resolvedFile) {
			// Resolved: read-only link chip using stampLinkEl (activeDocument.createElement,
			// no Obsidian createEl augmentation needed — safe in tests and runtime). The chip
			// carries data-sf-link so the SidebarView delegated handler can route it (AC-F8.1).
			const chipEl = activeDocument.createElement("div");
			chipEl.className = "sf-inspector-ro-chip";
			chipEl.setAttribute("aria-label", spec.name);
			chipEl.appendChild(stampLinkEl(label, resolvedFile.path));
			fieldRow.appendChild(chipEl);
		} else {
			// Unresolved: muted, non-clickable M3 treatment (AC-F8.2). unresolvedEl uses
			// activeDocument.createElement — safe in tests and runtime.
			fieldRow.appendChild(unresolvedEl(label));
		}
	}

	/**
	 * Render a list field as read-only chips.
	 *
	 * Items written as `[[wikilinks]]` (relation lists — characters, plotlines,
	 * prev, next, family, …) resolve to clickable link chips carrying data-sf-link
	 * (routed by SidebarView's delegated handler), mirroring _renderRelationChip.
	 * Plain-string lists (aliases, tags, distinctive_features) stay as text chips.
	 */
	private _renderListChips(
		fieldRow: HTMLElement,
		state: FieldState,
	): void {
		const raw = state.committedValue;
		const items = Array.isArray(raw)
			? (raw as unknown[]).map(displayValue).filter(Boolean)
			: displayValue(raw)
				? [displayValue(raw)]
				: [];
		if (items.length === 0) {
			const emptyEl = activeDocument.createElement("span");
			emptyEl.className = "sf-inspector-readonly-value";
			emptyEl.textContent = "—";
			fieldRow.appendChild(emptyEl);
			return;
		}
		const sourcePath = this.ctx?.activeFile.path ?? "";
		const chipsEl = activeDocument.createElement("div");
		chipsEl.className = "sf-inspector-chips";
		for (const item of items) {
			const linkText = wikilinkTarget(item);
			if (linkText) {
				// Wikilink item → clickable chip (or muted unresolved treatment);
				// `[[A|b]]` reads `b` and resolves `A`.
				const label = wikilinkLabel(item);
				const resolved = this.app.metadataCache.getFirstLinkpathDest(linkText, sourcePath);
				if (resolved) {
					const chip = activeDocument.createElement("span");
					chip.className = "sf-inspector-chip sf-inspector-chip-link";
					chip.appendChild(stampLinkEl(label, resolved.path));
					chipsEl.appendChild(chip);
				} else {
					chipsEl.appendChild(unresolvedEl(label));
				}
			} else {
				// Plain-string list item → non-clickable text chip.
				const chip = activeDocument.createElement("span");
				chip.className = "sf-inspector-chip";
				chip.setAttribute("data-sf-inspector-ro", "true");
				chip.textContent = item;
				chipsEl.appendChild(chip);
			}
		}
		fieldRow.appendChild(chipsEl);
	}

	/** Update (or create) the commit/error/retry/advisory elements for a field. */
	private _updateFieldAffordances(
		rowEl: HTMLElement,
		spec: FieldSpec,
		state: FieldState,
	): void {
		// A row drawn as chips (it holds a chip editor; a chip field whose value does not fit
		// is drawn read-only) puts its affordances on their own line under the chips (P3)
		// and marks its label while it holds unsaved chips.
		const drawnAsChips = state.chipEditor !== null;
		const host = (drawnAsChips ? rowEl.querySelector<HTMLElement>(".sf-inspector-actions") : null) ?? rowEl;
		if (drawnAsChips) {
			const unsaved = state.status.kind === "dirty" || state.status.kind === "error";
			rowEl.querySelector(".sf-inspector-label")?.classList.toggle("sf-inspector-label--unsaved", unsaved);
		}

		// Remove stale affordances
		state.commitEl?.remove();
		state.feedbackEl?.remove();
		state.retryEl?.remove();
		state.commitEl = null;
		state.feedbackEl = null;
		state.retryEl = null;

		if (state.status.kind === "dirty") {
			// Commit affordance
			const btn = activeDocument.createElement("button");
			btn.className = "sf-inspector-commit-btn";
			btn.setAttribute("data-sf-inspector-commit", spec.name);
			btn.textContent = "Save";
			host.appendChild(btn);
			state.commitEl = btn;
		} else if (state.status.kind === "error") {
			const err = state.status;

			// Commit affordance stays visible so user can fix + retry
			const btn = activeDocument.createElement("button");
			btn.className = "sf-inspector-commit-btn";
			btn.setAttribute("data-sf-inspector-commit", spec.name);
			btn.textContent = "Save";
			host.appendChild(btn);
			state.commitEl = btn;

			// Error feedback
			const errEl = activeDocument.createElement("span");
			errEl.className = "sf-inspector-error";
			errEl.setAttribute("data-sf-inspector-error", spec.name);
			errEl.textContent = err.message;
			host.appendChild(errEl);
			state.feedbackEl = errEl;

			// Retry button for write errors
			if (err.reason === "write") {
				const retryBtn = activeDocument.createElement("button");
				retryBtn.className = "sf-inspector-retry-btn";
				retryBtn.setAttribute("data-sf-inspector-retry", spec.name);
				retryBtn.textContent = "Retry";
				host.appendChild(retryBtn);
				state.retryEl = retryBtn;
			}
		} else if (state.status.kind === "saved") {
			// Saved: show advisory if out-of-vocab, otherwise clean (no affordances)
			if (state._outOfVocabAdvisory) {
				const advisoryEl = activeDocument.createElement("span");
				advisoryEl.className = "sf-inspector-advisory";
				advisoryEl.setAttribute("data-sf-inspector-advisory", spec.name);
				advisoryEl.textContent = `"${toComparableString(state.draftValue)}" is not in the declared vocabulary (written anyway).`;
				host.appendChild(advisoryEl);
				state.feedbackEl = advisoryEl;
			}
		}
	}

	// -------------------------------------------------------------------------
	// Delegated event listener (registered once per render, not per field)
	// -------------------------------------------------------------------------

	private _registerDelegatedListeners(container: HTMLElement, signal: AbortSignal): void {
		// Input changes — track dirty state.
		// Use container.addEventListener with { signal } so the old listeners from a
		// prior render are aborted when _listenerController is aborted — no accumulation.
		container.addEventListener("input", (e: Event) => {
			const target = e.target as HTMLElement;
			const fieldName = target.getAttribute("data-sf-inspector-input");
			if (!fieldName) return;
			const state = this.fieldStates.get(fieldName);
			if (!state) return;

			state.draftValue = readInputValue(target, state.spec.type);
			state.status = { kind: draftMatches(state.committedValue, state.draftValue) ? "clean" : "dirty" };

			this._updateFieldAffordances(target.closest(".sf-inspector-field") as HTMLElement ?? container, state.spec, state);
			this._settleOwed();
		}, { signal });

		// Select changes
		container.addEventListener("change", (e: Event) => {
			const target = e.target as HTMLElement;
			if (target.tagName.toLowerCase() !== "select") return;
			const fieldName = target.getAttribute("data-sf-inspector-input");
			if (!fieldName) return;
			const state = this.fieldStates.get(fieldName);
			if (!state) return;

			const selValue = (target as HTMLSelectElement).value;
			state.draftValue = selValue === "" ? null : selValue;
			state.status = { kind: draftMatches(state.committedValue, state.draftValue) ? "clean" : "dirty" };

			this._updateFieldAffordances(target.closest(".sf-inspector-field") as HTMLElement ?? container, state.spec, state);
			this._settleOwed();
		}, { signal });

		// Commit button clicks
		container.addEventListener("click", (e: Event) => {
			const target = e.target as HTMLElement;

			// Commit button
			const commitTarget = target.closest("[data-sf-inspector-commit]");
			if (commitTarget) {
				const fieldName = commitTarget.getAttribute("data-sf-inspector-commit");
				if (fieldName) void this._commitField(fieldName);
				return;
			}

			// Retry button
			const retryTarget = target.closest("[data-sf-inspector-retry]");
			if (retryTarget) {
				const fieldName = retryTarget.getAttribute("data-sf-inspector-retry");
				if (fieldName) void this._commitField(fieldName);
			}
		}, { signal });
	}

	// -------------------------------------------------------------------------
	// Commit logic
	// -------------------------------------------------------------------------

	private async _commitField(fieldName: string): Promise<void> {
		const state = this.fieldStates.get(fieldName);
		const ctx = this.ctx;
		if (!state || !ctx) return;

		// Capture generation — bail if stale after awaits
		const capturedGen = this.gen;

		state.status = { kind: "saving" };
		// The draft may move on while the write is in flight (#101).
		const written = state.draftValue;

		const result = await commit(
			this.app,
			ctx.activeFile,
			fieldName,
			written,
			state.spec,
		);

		// Dirty-guard: bail if this render context is stale
		if (this.gen !== capturedGen) return;

		if (result.ok) {
			// The write succeeded: the file holds what was written.
			state.committedValue = written;
			if (fieldDraftMatches(state.spec, written, state.draftValue)) {
				// Check out-of-vocab advisory (ADR-7)
				state._outOfVocabAdvisory = isOutOfVocab(state.spec, written);
				state.status = { kind: "saved" };
			} else {
				// Edited while the write was in flight: that edit is not written yet.
				state._outOfVocabAdvisory = false;
				state.status = { kind: "dirty" };
			}
		} else {
			// Error: validation or write — preserve draft (keepDirty). The draft is
			// compared against what the file holds now: it may have changed while
			// the write was in flight (W1).
			state.committedValue = this.ctx?.frontmatter[fieldName] ?? null;
			state._outOfVocabAdvisory = false;
			state.status = {
				kind: "error",
				reason: result.reason,
				message: result.reason === "write" ? `${result.message} Your edits are kept.` : result.message,
			};
		}

		// Update affordances in the field's current row (a chip row has no input
		// to find it by; `_buildRow` keeps `rowEl` current across redraws).
		if (state.rowEl) this._updateFieldAffordances(state.rowEl, state.spec, state);
		// The committed value moved: saved chips lose the outline, a failed
		// write's added chips keep it (K4).
		state.chipEditor?.refreshPending();
		this._settleOwed();
	}
}


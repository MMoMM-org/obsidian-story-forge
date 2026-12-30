/**
 * layoutPanel — the layout panel the four view bars open (spec 021, ADR-3).
 *
 * A non-modal popover under the bar button on desktop, a bottom sheet with a scrim under
 * `body.is-mobile`. It draws a `PanelModel` with native checkboxes and buttons and calls
 * `PanelActions`; it reads no settings and no vault, and keeps no state but focus and the
 * open flag. Not a `PopoverSuggest` (Obsidian's keymap swallows ↑/↓/Enter/Esc for it) and
 * not a `Menu`. Its own keys (Esc, Alt+↑/↓) stop at the panel root.
 *
 * Focus: open moves it to the first enabled control; `update` puts it back on the same
 * control of the same item, else of the next row, else the previous row, else the bar
 * button. Esc closes and focuses the bar button (sheet included); an outside click or a
 * scrim tap closes without moving focus. Popout-safe: listeners on the anchor's document.
 * Styles (`.sf-lp*`) come in T4.6.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, User Interface & UX, ADR-3, Implementation Gotchas
 */

import { buttonText, PANEL_TEXT, ROW_TEXT, type PanelItem, type PanelModel } from "./layoutViews";
import { placeFixed } from "./placeFixed";
import type { LayoutView } from "./viewLayout";

export interface PanelActions {
	toggle(key: string, shown: boolean): void;
	move(key: string, delta: -1 | 1): void;
	showAll(): void;
	reset(): void;
}

export interface LayoutPanelHandle {
	readonly id: string;
	/** Redraws in place and restores focus (same item and control, else next row, previous row, bar button). */
	update(model: PanelModel): void;
	close(returnFocus: boolean): void;
}

type Control = "check" | "up" | "down" | "show-all" | "reset";

/** The focused control before a redraw: its row key ("" for the footer) and which control. */
interface FocusRef {
	key: string;
	control: Control;
}

const CONTROL_ATTR = "data-sf-lp-control";
const KEY_ATTR = "data-key";

/** Unique DOM ids per open panel (title, reasons). */
let panelSerial = 0;

/** The bar button: text and accessible name from `buttonText`, `aria-expanded` from `open`. */
export function labelLayoutButton(button: HTMLElement, view: LayoutView, hiddenCount: number, open: boolean): void {
	const { text, label } = buttonText(view, hiddenCount);
	button.setText(text);
	button.setAttribute("aria-label", label);
	button.setAttribute("aria-expanded", String(open));
}

/** One line of text and a native button, e.g. "2 scenes only in hidden groups · Groups…". */
export function renderLayoutNote(host: HTMLElement, text: string, actionLabel: string, onAction: () => void): HTMLElement {
	const el = host.createDiv({ cls: "sf-lp-note" });
	el.createSpan({ cls: "sf-lp-note-text", text });
	const action = el.createEl("button", { cls: "sf-lp-note-action", text: actionLabel });
	action.addEventListener("click", () => { onAction(); });
	return el;
}

export function openLayoutPanel(host: HTMLElement, anchor: HTMLElement, model: PanelModel,
	actions: PanelActions, onClosed: () => void): LayoutPanelHandle {
	return new LayoutPanel(host, anchor, model, actions, onClosed);
}

class LayoutPanel implements LayoutPanelHandle {
	private readonly doc: Document;
	private readonly win: Window & typeof globalThis;
	private readonly uid = `sf-lp-${++panelSerial}`;
	private readonly sheet: boolean;
	private readonly scrimEl: HTMLElement | null;
	private readonly rootEl: HTMLElement;
	private closed = false;

	constructor(host: HTMLElement, private readonly anchor: HTMLElement, private model: PanelModel,
		private readonly actions: PanelActions, private readonly onClosed: () => void) {
		this.doc = anchor.ownerDocument;
		const win = this.doc.defaultView;
		if (win === null) throw new Error("layoutPanel: the bar button is not in a window");
		this.win = win;
		this.sheet = this.doc.body.classList.contains("is-mobile");
		this.scrimEl = this.sheet ? host.createDiv({ cls: "sf-lp-scrim" }) : null;
		this.rootEl = host.createDiv({
			cls: this.sheet ? "sf-lp sf-lp--sheet" : "sf-lp",
			attr: { role: "dialog", "aria-labelledby": `${this.uid}-title` },
		});
		this.draw();
		this.listen();
		anchor.setAttribute("aria-expanded", "true");
		this.rootEl.querySelector<HTMLElement>("input:not(:disabled), button")?.focus();
	}

	get id(): string {
		return this.model.id;
	}

	update(model: PanelModel): void {
		if (this.closed) return;
		const was = this.focused();
		const oldKeys = this.model.items.map((i) => i.key);
		this.model = model;
		this.draw();
		if (was !== null) (this.control(was.key, was.control) ?? this.neighbour(was, oldKeys) ?? this.anchor).focus();
	}

	close(returnFocus: boolean): void {
		if (this.closed) return;
		this.closed = true;
		this.doc.removeEventListener("pointerdown", this.onPointerDown, true);
		this.rootEl.remove();
		this.scrimEl?.remove();
		this.anchor.setAttribute("aria-expanded", "false");
		if (returnFocus) this.anchor.focus();
		this.onClosed();
	}

	// -- listeners -----------------------------------------------------------

	private listen(): void {
		this.rootEl.addEventListener("keydown", this.onKeyDown);
		// Capture: an outside click closes even where a view stops the event's bubbling.
		this.doc.addEventListener("pointerdown", this.onPointerDown, true);
		// On click, not pointerdown: closing at pointerdown would drop the tap's click on the board below.
		this.scrimEl?.addEventListener("click", () => { this.close(false); });
	}

	private readonly onKeyDown = (e: KeyboardEvent): void => {
		if (e.key === "Escape") {
			this.stop(e);
			this.close(true);
		} else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
			this.stop(e);
			this.moveFrom(e.target, e.key === "ArrowUp" ? -1 : 1);
		}
	};

	private readonly onPointerDown = (e: PointerEvent): void => {
		if (!(e.target instanceof this.win.Node)) return;
		const target: Node = e.target;
		const inside = [this.rootEl, this.anchor, this.scrimEl].some((el) => el?.contains(target) === true);
		if (!inside) this.close(false);
	};

	private stop(e: KeyboardEvent): void {
		e.preventDefault();
		e.stopPropagation();
	}

	/** Alt+↑/↓ on any row control, within what the model allows (fixed and Status rows: neither). */
	private moveFrom(target: EventTarget | null, delta: -1 | 1): void {
		if (!(target instanceof this.win.Node) || !target.instanceOf(HTMLElement)) return;
		const key = target.closest(".sf-lp-row")?.getAttribute(KEY_ATTR);
		const item = this.model.items.find((i) => i.key === key);
		if (item === undefined) return;
		if (delta === -1 ? item.canUp : item.canDown) this.actions.move(item.key, delta);
	}

	// -- drawing -------------------------------------------------------------

	private draw(): void {
		const root = this.rootEl;
		root.empty();
		root.createDiv({ cls: "sf-lp-title", text: this.model.title, attr: { id: `${this.uid}-title` } });
		if (this.model.orderNote !== null) root.createDiv({ cls: "sf-lp-order-note", text: this.model.orderNote });
		if (this.model.items.length === 0) root.createDiv({ cls: "sf-lp-empty", text: PANEL_TEXT.nothingToShow });
		else {
			const list = root.createDiv({ cls: "sf-lp-list" });
			this.model.items.forEach((item, index) => { this.drawRow(list, item, index); });
		}
		this.drawFooter(root);
		if (!this.sheet) placeFixed(root, this.anchor, this.win);
	}

	private drawRow(list: HTMLElement, item: PanelItem, index: number): void {
		const cls = ["sf-lp-row", item.shown ? "" : "sf-lp-row--hidden", item.kind === "fixed" ? "sf-lp-row--fixed" : ""];
		const row = list.createDiv({ cls: cls.filter(Boolean).join(" "), attr: { [KEY_ATTR]: item.key } });
		const checkId = `${this.uid}-check-${index}`;
		const check = row.createEl("input", {
			type: "checkbox",
			cls: "sf-lp-check",
			attr: { id: checkId, [CONTROL_ATTR]: "check", "aria-label": ROW_TEXT.name(item.label, item.count, item.shown, item.flag) },
		});
		check.checked = item.shown;
		check.disabled = !item.canToggle;
		check.addEventListener("change", () => { this.actions.toggle(item.key, check.checked); });
		const text = row.createEl("label", { cls: "sf-lp-text", attr: { for: checkId } });
		text.createSpan({ cls: "sf-lp-label", text: item.label });
		if (item.flag !== undefined) text.createSpan({ cls: "sf-lp-flag", text: ROW_TEXT.flag(item.flag) });
		if (!item.canToggle && item.whyNot !== undefined) this.drawReason(text, check, `${this.uid}-why-${index}`, item.whyNot);
		// An empty cell when the item has no count ("+ New"), so the columns stay aligned (C6).
		row.createSpan({ cls: "sf-lp-count", text: item.count === undefined ? "" : String(item.count) });
		if (item.position !== undefined) this.drawMoveButtons(row, item);
	}

	/** The visible reason line, also the checkbox's description (F10-2). */
	private drawReason(parent: HTMLElement, check: HTMLElement, id: string, reason: string): void {
		parent.createSpan({ cls: "sf-lp-reason", text: reason, attr: { id } });
		check.setAttribute("aria-describedby", id);
	}

	private drawMoveButtons(row: HTMLElement, item: PanelItem): void {
		this.moveButton(row, item, -1, item.canUp);
		this.moveButton(row, item, 1, item.canDown);
	}

	/** An end button is aria-disabled, not `disabled`: it keeps focus after the move that made it the end. */
	private moveButton(row: HTMLElement, item: PanelItem, delta: -1 | 1, enabled: boolean): void {
		const up = delta === -1;
		const button = row.createEl("button", {
			cls: up ? "sf-lp-up" : "sf-lp-down",
			text: up ? ROW_TEXT.up : ROW_TEXT.down,
			attr: { [CONTROL_ATTR]: up ? "up" : "down", "aria-label": up ? ROW_TEXT.moveUp(item.label) : ROW_TEXT.moveDown(item.label) },
		});
		if (!enabled) {
			button.setAttribute("aria-disabled", "true");
			button.title = up ? PANEL_TEXT.alreadyFirst : PANEL_TEXT.alreadyLast;
		}
		button.addEventListener("click", () => { if (enabled) this.actions.move(item.key, delta); });
	}

	private drawFooter(root: HTMLElement): void {
		root.createDiv({ cls: "sf-lp-footer", text: PANEL_TEXT.footer });
		const nothingId = `${this.uid}-nothing`;
		if (this.model.isDefault) root.createDiv({ cls: "sf-lp-nothing", text: PANEL_TEXT.nothingToReset, attr: { id: nothingId } });
		const bar = root.createDiv({ cls: "sf-lp-actions" });
		const showAll = bar.createEl("button", { cls: "sf-lp-show-all", text: PANEL_TEXT.showAll, attr: { [CONTROL_ATTR]: "show-all" } });
		showAll.addEventListener("click", () => { this.actions.showAll(); });
		const reset = bar.createEl("button", { cls: "sf-lp-reset", text: PANEL_TEXT.resetLayout, attr: { [CONTROL_ATTR]: "reset" } });
		// aria-disabled like the end buttons, so focus stays on it after the reset it just did (F1-7).
		const resettable = !this.model.isDefault;
		if (!resettable) {
			reset.setAttribute("aria-disabled", "true");
			reset.setAttribute("aria-describedby", nothingId);
		}
		reset.addEventListener("click", () => { if (resettable) this.actions.reset(); });
	}

	// -- focus ---------------------------------------------------------------

	private focused(): FocusRef | null {
		const active = this.doc.activeElement;
		if (active === null) return null;
		const control = active.getAttribute(CONTROL_ATTR) as Control | null;
		if (control === null) return null;
		return { key: active.closest(".sf-lp-row")?.getAttribute(KEY_ATTR) ?? "", control };
	}

	/** The enabled control `control` of the row `key` ("" = the footer), if drawn. */
	private control(key: string, control: Control): HTMLElement | null {
		const scope = key === "" ? this.rootEl.querySelector(".sf-lp-actions")
			: [...this.rootEl.querySelectorAll(".sf-lp-row")].find((r) => r.getAttribute(KEY_ATTR) === key);
		const el = scope?.querySelector<HTMLElement>(`[${CONTROL_ATTR}="${control}"]`) ?? null;
		return el?.matches(":disabled") === true ? null : el;
	}

	/** The same control of the next row that still has it, else of the previous one. */
	private neighbour(was: FocusRef, oldKeys: readonly string[]): HTMLElement | null {
		const at = oldKeys.indexOf(was.key);
		if (at < 0) return null;
		const order = [...oldKeys.slice(at + 1), ...oldKeys.slice(0, at).reverse()];
		for (const key of order) {
			const el = this.control(key, was.control);
			if (el !== null) return el;
		}
		return null;
	}
}

/**
 * hiddenNamesList — the `+N` hover list on a kanban card (spec 018, mockup K4d).
 *
 * A mouse pointer on `+N` opens a small list of the hidden people, drawn as the
 * card draws names (`fieldLink`: links when resolved, muted when not). The list is
 * mounted `position: fixed` in the popover host — the Anvil's contentEl — so the
 * scrolling board and the zoom wrapper neither clip nor misplace it, and its names
 * reach the Anvil's delegated click router with no handlers of their own (ADR-5).
 *
 * It closes after a short grace when the pointer leaves `+N` and the list, on Esc,
 * on a click in it, and at every board render (`closeHiddenNames`). Touch and pen
 * never open it; a click on `+N` itself stays a card-body click (P5). Nothing is written.
 *
 * Popout-safe: listeners, timers and the window size come from the anchor's own
 * document and window.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-5, Runtime View, Error Handling
 */

import { fieldLink, UNRESOLVED_NAME_TITLE } from "./renderShared";
import { linkText, type Link } from "./workspaceModel";

/** Pointer gap the list bridges between `+N` and itself. */
const GRACE_MS = 150;
/** Gap between `+N` and the list. */
const OFFSET_PX = 2;

interface OpenList {
	anchor: HTMLElement;
	listEl: HTMLElement;
	/** Cancel a pending close (the pointer came back). */
	keep: () => void;
	close: () => void;
}

/** The one open list per host. */
const openLists = new WeakMap<HTMLElement, OpenList>();

/** Close any open list in `host` (called at the start of every board render). */
export function closeHiddenNames(host: HTMLElement): void {
	openLists.get(host)?.close();
}

/** Wire the hover list onto a +N element. `host` is the Anvil contentEl. */
export function attachHiddenNames(moreEl: HTMLElement, hidden: Link[], host: HTMLElement): void {
	moreEl.addEventListener("pointerenter", (e: PointerEvent) => {
		if (e.pointerType !== "mouse") return;
		const current = openLists.get(host);
		if (current?.anchor === moreEl) current.keep();
		else openList(moreEl, hidden, host);
	});
}

function openList(moreEl: HTMLElement, hidden: Link[], host: HTMLElement): void {
	const doc = moreEl.ownerDocument;
	const win = doc.defaultView;
	if (!moreEl.isConnected || !host.isConnected || win === null) return;
	closeHiddenNames(host);

	const listEl = host.createDiv({ cls: "sf-kb-more-list" });
	for (const person of hidden) {
		const resolved = person.path !== "";
		const cls = resolved ? "sf-kb-more-item" : "sf-kb-more-item sf-kb-more-item--unresolved";
		fieldLink(listEl, cls, linkText(person), person.path, { tabStop: false, unresolvedTitle: UNRESOLVED_NAME_TITLE });
	}
	place(listEl, moreEl, win);

	let timer: number | null = null;
	const cancelClose = (): void => {
		if (timer !== null) win.clearTimeout(timer);
		timer = null;
	};
	const scheduleClose = (): void => {
		cancelClose();
		timer = win.setTimeout(close, GRACE_MS);
	};
	const onKey = (e: KeyboardEvent): void => {
		if (e.key === "Escape" || !moreEl.isConnected) close();
	};
	// A list whose `+N` left the DOM (the Anvil drew another layout) closes on the next pointer move.
	const onPointerMove = (): void => {
		if (!moreEl.isConnected) close();
	};
	const onClick = (e: MouseEvent): void => {
		if (e.target instanceof win.Node && listEl.contains(e.target)) close();
	};
	const onAnchorLeave = (): void => { scheduleClose(); };
	const onListEnter = (): void => {
		if (moreEl.isConnected) cancelClose();
		else close();
	};

	function close(): void {
		cancelClose();
		doc.removeEventListener("keydown", onKey);
		doc.removeEventListener("pointermove", onPointerMove);
		host.removeEventListener("click", onClick);
		moreEl.removeEventListener("pointerleave", onAnchorLeave);
		listEl.remove();
		if (openLists.get(host)?.listEl === listEl) openLists.delete(host);
	}

	moreEl.addEventListener("pointerleave", onAnchorLeave);
	listEl.addEventListener("pointerenter", onListEnter);
	listEl.addEventListener("pointerleave", scheduleClose);
	doc.addEventListener("keydown", onKey);
	doc.addEventListener("pointermove", onPointerMove);
	// Added after the Anvil's router on the same element, so the click acts before the list goes.
	host.addEventListener("click", onClick);
	openLists.set(host, { anchor: moreEl, listEl, keep: cancelClose, close });
}

/**
 * Under `+N`, or above it when the window has too little room below (below when it fits
 * neither). Left-aligned with `+N`, moved left as far as needed to end inside the window,
 * but never past its left edge. All in viewport coordinates, then shifted by the containing
 * block's origin.
 */
function place(listEl: HTMLElement, moreEl: HTMLElement, win: Window): void {
	const anchor = moreEl.getBoundingClientRect();
	const height = listEl.offsetHeight;
	const below = anchor.bottom + OFFSET_PX;
	const above = anchor.top - OFFSET_PX - height;
	const fitsBelow = below + height <= win.innerHeight;
	const top = fitsBelow || above < 0 ? below : above;
	const left = Math.max(0, Math.min(anchor.left, win.innerWidth - listEl.offsetWidth));
	const origin = fixedOrigin(listEl);
	setPosition(listEl, top - origin.top, left - origin.left);
}

/**
 * Where `top: 0; left: 0` puts the fixed list in the viewport. An ancestor with CSS
 * `contain` or a transform (Obsidian's workspace leaf) becomes the containing block of
 * fixed descendants, so the list's coordinates start at that ancestor, not the viewport.
 */
function fixedOrigin(listEl: HTMLElement): { top: number; left: number } {
	setPosition(listEl, 0, 0);
	const { top, left } = listEl.getBoundingClientRect();
	return { top, left };
}

function setPosition(listEl: HTMLElement, top: number, left: number): void {
	listEl.setCssProps({
		"--sf-kb-more-top": `${top}px`,
		"--sf-kb-more-left": `${left}px`,
	});
}

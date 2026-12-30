/**
 * boardColumnMenu — the Board column header "…" menu (spec 021 F11, ADR-3).
 *
 * Builds an Obsidian `Menu` from `ColumnMenuCaps` and shows it under the anchor. Hide is
 * three-state: enabled; absent (fixed column, P7); or disabled with the reason in its
 * title, since a disabled item has no reason line. Move items only where the grouping can
 * be reordered. No Expand: a collapsed column is a strip without this menu (#151). Uses only members present in obsidian.d.ts and the repo mock:
 * addItem, setTitle, setDisabled, onClick, showAtPosition.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes (boardColumnMenu), ADR-3, Implementation Gotchas (Menu mock)
 */

import { Menu } from "obsidian";
import { MENU_TEXT, disabledItemTitle, type ColumnMenuCaps } from "./layoutViews";

export interface ColumnMenuActions {
	hide(): void;
	toggleCollapsed(): void;
	move(delta: -1 | 1): void;
}

/** One item: enabled with its action, or disabled without one. */
function addEntry(menu: Menu, title: string, enabled: boolean, run?: () => void): void {
	menu.addItem((item) => {
		item.setTitle(title).setDisabled(!enabled);
		if (enabled && run !== undefined) item.onClick(run);
	});
}

function addHide(menu: Menu, caps: ColumnMenuCaps, actions: ColumnMenuActions): void {
	if (caps.canHide) addEntry(menu, MENU_TEXT.hide, true, () => actions.hide());
	else if (caps.whyNotHide !== undefined) addEntry(menu, disabledItemTitle(MENU_TEXT.hide, caps.whyNotHide), false);
}

/** Opens the header menu for one column at `anchor`, in the anchor's window (popouts). */
export function openColumnMenu(anchor: HTMLElement, caps: ColumnMenuCaps, actions: ColumnMenuActions): void {
	const menu = new Menu();
	addHide(menu, caps, actions);
	if (caps.canCollapse) {
		addEntry(menu, MENU_TEXT.collapse, true, () => actions.toggleCollapsed());
	}
	if (caps.showMove) {
		addEntry(menu, MENU_TEXT.moveLeft, caps.canMoveLeft, () => actions.move(-1));
		addEntry(menu, MENU_TEXT.moveRight, caps.canMoveRight, () => actions.move(1));
	}
	const rect = anchor.getBoundingClientRect();
	menu.showAtPosition({ x: rect.left, y: rect.bottom, width: rect.width }, anchor.ownerDocument);
}

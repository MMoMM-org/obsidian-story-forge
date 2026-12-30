/**
 * renderKanban — the Board: columns of scene cards, drag → grouped field + order.
 *
 * Draws the Board's columns (`BoardColumn[]` from `boardModel`, spec 019) for any
 * grouping, with draggable scene cards.
 *
 * Every card is bound to the shared InteractionHandler with `makeBoardDraggable`, which
 * turns a drop (or a ←/→ key move) into the grouped field plus `order`:
 *   - the target column is resolved by its `data-sf-col-key`, never by its label (ADR-2);
 *   - "none" removes the field (`value: undefined`, ADR-3); "New act" writes max+1;
 *     "New chapter" writes nothing and calls `deps.promptNewChapter` (ADR-4);
 *   - `order` comes from `placeInColumn` only, and its sibling renumbers go through
 *     `deps.renumber` inside the gesture's undo group (ADR-8, CON-5). The dragged file
 *     is written once, by the handler's onWrite, through one commitMany.
 * Key moves announce "Moved <title> to <column>, position i of n" (`describeKeyMove`,
 * ADR-10); while a drag is armed the column under the pointer carries `sf-kb-col--over`
 * (ADR-11), and a hovered "New act" hint names the act the drop would create (G9a).
 * A Status column not in the stage list (spec 020) is never a target from another column:
 * ←/→ skip it, a drop there writes nothing and hovering it sets `sf-kb-col--refuse`
 * instead of the outline. A value is checked at drop time against `deps.stages()`, the
 * list in force now, through `GROUPINGS[groupBy].isKnown` (spec 020 ADR-9).
 * Under a layout (spec 021) the strategy still gets every column: ←/→ skip hidden columns and
 * may land on a collapsed one ("…, collapsed"); a hidden column, or an unknown stage other than
 * the card's own, is refused from the model too, independent of the DOM; a drop on a collapsed
 * strip writes as for any column and is announced through `describeDrop` (ADR-6, W2, W3).
 *
 * Card DOM:
 *   .sf-kb-card[data-sf-card-path][data-sf-card-status][data-sf-card-col][data-sf-card-body]
 *     — a click on the body inspects the scene (spec 008 F2 "cardBody", #32);
 *       the click ending a drag does not (InteractionHandler)
 *     .sf-kb-card-title  [data-sf-link] — drill span (NOT drag surface)
 *     .sf-kb-card-subtitle — italic, 2-line clamp (spec 018), absent when empty
 *     .sf-kb-card-pills  — .sf-kb-pill per shown person (POV first), then .sf-kb-card-more "+N"
 *                          (hover → .sf-kb-more-list in deps.popoverHost, hiddenNamesList);
 *                          under pov no POV pill (K7a)
 *     .sf-kb-card-loc    — location, a [data-sf-link] when resolved; absent under location (K7b)
 *     .sf-kb-card-meta   — status badge etc.
 *
 * Column DOM (ADR-2):
 *   .sf-kb-col[data-sf-col-key][data-sf-status — status list columns and "none" only]
 *   .sf-kb-col.sf-kb-col--unknown[data-sf-col-key][data-sf-col-unknown][aria-label] — a status
 *     not in the stage list: label + .sf-kb-col-nil "· not in the list", dashed-ring dot, no hint
 *     .sf-kb-col-head — dot (status only, P4), .sf-kb-col-label (--unresolved; an act's
 *                       shared beat as .sf-kb-col-beat inside it), count
 *     .sf-kb-col-body — card drop zone; an empty "none" column holds .sf-kb-col-hint
 *   .sf-kb-col.sf-kb-col--new[data-sf-col-key="new"] — "+ New act/chapter" label and hint
 *
 * Layout (spec 021; the `hidden`/`collapsed` flags come from `boardLayout`, the tools, chip and
 * note only with `deps.layout`):
 *   a hidden column is not in the DOM; the strategy still gets every column (ADR-1, ADR-6)
 *   button.sf-kb-col.sf-kb-col--collapsed[data-sf-col-key][aria-expanded=false] — the strip:
 *     dot, .sf-kb-col-label, .sf-kb-col-count, no cards; same attributes as the column
 *   .sf-kb-col-head > .sf-kb-col-tools > button.sf-kb-col-tool--collapse, button.sf-kb-col-tool--menu
 *   button.sf-kb-hidden-chip, or the allHidden .sf-lp-note — after the last value column (P4, C7b)
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-2..4, ADR-8..11, User Interface & UX
 * @ref docs/XDD/specs/007-interactive-views/plan/phase-5.md — T5.1
 * @ref docs/XDD/specs/007-interactive-views/solution.md — ADR-14, ADR-15, ADR-17
 */

import type { App, TFile } from "obsidian";
import { CARD_BODY_ATTR } from "../codex/cardWrapper";
import { emptyLine } from "../panel/components";
import type { CommitEntry } from "../inspector/frontmatterWriter";
import { type Link, type SceneRow, cardAnnouncement, cardPeople, linkText } from "./workspaceModel";
import { attachHiddenNames, closeHiddenNames } from "./hiddenNamesList";
import { appendStatusBadge, fieldLink, UNRESOLVED_NAME_TITLE } from "./renderShared";
import {
	GROUPINGS,
	groupField,
	newColumnValue,
	toFrontmatter,
	type BoardColumn,
	type BoardGroupBy,
} from "./boardGrouping";
import { placeInColumn, type Placement } from "./placeInColumn";
import type { Draggable, GestureContext, InteractionHandler } from "./interactionHandler";
import type { JournalGroup } from "../undo/journalTypes";
import { openColumnMenu } from "./boardColumnMenu";
import { renderLayoutNote } from "./layoutPanel";
import {
	ANNOUNCE,
	BOARD_TEXT,
	LAYOUT_NOTE_TEXT,
	PANEL_TEXT,
	boardKey,
	chipText,
	columnFlag,
	type ColumnMenuCaps,
	type LayoutSummary,
} from "./layoutViews";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ORDER_FIELD = {
	name: "order",
	type: "number" as const,
};

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Batch renumber write record. */
export interface RenumberWrite {
	file: TFile;
	order: number;
}

/**
 * The Board's layout seam (spec 021): plain data and callbacks, the renderer reads no settings.
 * Every `key` is the column's layout key from `boardKey` (`unknown:<key>` for an unknown stage).
 */
export interface KanbanLayoutDeps {
	toggleCollapsed(key: string): void;
	hide(key: string): void;
	/** From the header menu: moveItem(..., skipHidden = true). */
	move(key: string, delta: -1 | 1): void;
	/** The chip. */
	openPanel(): void;
	/** The allHidden note's "Show all". */
	showAll(): void;
	caps(key: string): ColumnMenuCaps;
	summary: LayoutSummary;
}

/** Dependencies injected into renderKanban (testable seam). */
export interface KanbanDeps {
	/** Obsidian App — used to call commitMany for the normal single-file path. */
	app: App;
	/**
	 * The single sibling-order write path (ADR-8, CON-5): when `placeInColumn` renumbers,
	 * it receives the OTHER cards of the target column with their new orders, in the
	 * gesture's undo group. The dragged card's field and order go through the handler's
	 * onWrite instead, so that file is written exactly once. Required: a drop that cannot
	 * renumber its siblings could leave tied orders.
	 */
	renumber: (writes: RenumberWrite[], group: JournalGroup | null) => Promise<void>;
	/** Where the +N list is mounted (the Anvil contentEl). Absent → +N has no list (tests, other hosts). */
	popoverHost?: HTMLElement;
	/**
	 * "New chapter": prompt for the name, then write through the view (ADR-4). Called with
	 * the scene, the suggested name and the existing chapters. Absent → a drop or key move
	 * onto "New chapter" does nothing.
	 */
	promptNewChapter?: (scene: SceneRow, suggested: string, existing: readonly string[]) => void;
	/**
	 * The stage list in force NOW (sceneStages on call), read at drop and key time (spec 020
	 * ADR-9): the board may have been drawn from an older list while a drag was armed.
	 */
	stages: () => readonly string[];
	/**
	 * The layout seam (spec 021). Absent → no header tools, chip or note; the board draws as
	 * before. Hidden and collapsed flags on the columns are honoured either way.
	 */
	layout?: KanbanLayoutDeps;
}

/**
 * The one sibling-write call (ADR-8, CON-5): the drag strategy and the Anvil's "New chapter"
 * write both renumber through here. The writes join `group`, which commits only once they settle
 * (ADR-38). A failure is logged and the returned promise resolves: `track` marks a rejection
 * handled, so the warning is attached to the promise the group tracks.
 */
export function renumberTracked(
	renumber: KanbanDeps["renumber"],
	writes: RenumberWrite[],
	group: JournalGroup | null,
): Promise<void> {
	const renumbered = renumber(writes, group).catch(warnRenumberFailed);
	if (group) void group.track(renumbered);
	return renumbered;
}

// ---------------------------------------------------------------------------
// Board Draggable strategy
// ---------------------------------------------------------------------------

/** The class on the column (or "new" target) under the pointer while a drag is armed (P7). */
const OVER_CLASS = "sf-kb-col--over";

/** The class on a column not in the stage list under the pointer: not a target (spec 020 P5). */
const REFUSE_CLASS = "sf-kb-col--refuse";

/** Marks a column not in the stage list in the DOM (spec 020); the drop reads it there. */
const UNKNOWN_ATTR = "data-sf-col-unknown";

/** The "new" target's resting hint; while a card hovers "New act" it names the act instead (G9a). */
const NEW_HINT = "Drop a scene here";

const WHOLE_NUMBER = /^\d+$/;

/**
 * The Draggable for one card of the Board (spec 019): a drop or a ←/→ key move writes the
 * grouped field and `order`, as "what a drop writes" in the SDD describes.
 *
 * Targets resolve by column key against `columns`, the model the board was drawn from.
 * The outline state lives in this strategy: the handler calls `onDragOver`/`onDragEnd` on
 * the strategy of the card being dragged. When the handler is destroyed mid-drag it does
 * not call `onDragEnd`, but destroying it goes with rebuilding (or closing) the board, so
 * the outlined column is a detached element by then and the outline (or a "New act" hint)
 * cannot outlive it.
 */
export function makeBoardDraggable(
	row: SceneRow,
	columns: BoardColumn[],
	groupBy: BoardGroupBy,
	deps: KanbanDeps,
): Draggable {
	const path = row.file.path;
	const ownIdx = columns.findIndex((c) => c.scenes.some((s) => s.file.path === path));
	const own = columns[ownIdx];
	let outlined: Element | null = null;

	function outline(el: Element | null): void {
		if (el === outlined) return;
		if (outlined) {
			outlined.classList.remove(OVER_CLASS, REFUSE_CLASS);
			setNewHint(outlined, NEW_HINT);
		}
		if (el && (refuses(el) || refusedByModel(el))) {
			el.classList.add(REFUSE_CLASS);
		} else if (el) {
			el.classList.add(OVER_CLASS);
			const target = columnOf(el);
			const label = target?.role === "new" ? moveLabel(target) : null;
			if (label !== null) setNewHint(el, label);
		}
		outlined = el;
	}

	/** A column element not in the stage list, other than the card's own: no drop there (P5). Reads the render-time `data-sf-col-unknown` attribute, so a column drawn as unknown stays refused until the next redraw (intended, conservative). */
	function refuses(colEl: Element): boolean {
		return colEl.hasAttribute(UNKNOWN_ATTR) && colEl.getAttribute("data-sf-col-key") !== own?.key;
	}

	/** The model column an element stands for, by its `data-sf-col-key` (ADR-2). */
	function columnOf(colEl: Element): BoardColumn | undefined {
		return columns.find((c) => c.key === colEl.getAttribute("data-sf-col-key"));
	}

	/**
	 * The same refusals from the model, independent of the DOM (spec 021 ADR-6, W2): a hidden
	 * column, or a column not in the stage list other than the card's own. Guards a strip or a
	 * stale element drawn without the attribute.
	 */
	function refusedTarget(target: BoardColumn): boolean {
		return target.hidden === true || (target.role === "unknown" && target !== own);
	}

	function refusedByModel(colEl: Element): boolean {
		const target = columnOf(colEl);
		return target !== undefined && refusedTarget(target);
	}

	/** The column a drop onto `dropTarget` writes to, with its element and the drop target; null → no write. */
	function dropColumn(card: HTMLElement, dropTarget: Element | null): { target: BoardColumn; colEl: Element; at: Element } | null {
		if (!dropTarget) return null;
		// Dropped onto itself: no move (kept ahead of placeInColumn).
		if (dropTarget === card || card.contains(dropTarget)) return null;
		const colEl = dropTarget.closest("[data-sf-col-key]");
		if (!colEl || refuses(colEl)) return null;
		const target = columnOf(colEl);
		if (!target || refusedTarget(target)) return null;
		return { target, colEl, at: dropTarget };
	}

	/**
	 * The model column ←/→ lands on, in model order ("new" and "none" included), skipping
	 * every column not in the stage list (spec 020 M4) and every hidden one (spec 021 W3). A
	 * collapsed column is a target.
	 */
	function neighbour(key: string): BoardColumn | undefined {
		if (own === undefined) return undefined;
		const step = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
		if (step === 0) return undefined;
		let j = ownIdx + step;
		while (columns[j]?.role === "unknown" || columns[j]?.hidden === true) j += step;
		return columns[j];
	}

	/**
	 * The grouped field's entry for a move into `target` from another column; null → no write.
	 * The value is checked against the list in force now (spec 020 ADR-9): only a grouping
	 * that declares `isKnown` (Status) can refuse it, and the field is built from that list.
	 */
	function fieldEntry(target: BoardColumn): CommitEntry | null {
		const live = deps.stages();
		if (target.role === "none") {
			const { key, field } = groupField(groupBy, live);
			return { key, value: undefined, field };
		}
		const value = target.role === "new" ? newColumnValue(columns, groupBy) : target.value;
		if (value === null) return null;
		const liveCtx = { statuses: live, characters: [], locations: [] };
		if (target.role === "value" && GROUPINGS[groupBy].isKnown?.(value, liveCtx) === false) return null;
		const { key, field } = groupField(groupBy, live, value);
		return { key, value: toFrontmatter(value), field };
	}

	function renumberSiblings(target: BoardColumn, placement: Placement, ctx: GestureContext): void {
		if (placement.renumber.length === 0) return;
		const writes = placement.renumber.flatMap(({ path: p, order }) => {
			const scene = target.scenes.find((s) => s.file.path === p);
			return scene ? [{ file: scene.file, order }] : [];
		});
		void renumberTracked(deps.renumber, writes, ctx.group);
	}

	/** Entries for moving the card into `target` before `beforePath` (null → at the end). */
	function moveTo(target: BoardColumn, beforePath: string | null, ctx: GestureContext): CommitEntry[] {
		if (target.role === "new" && groupBy === "chapter") {
			promptChapter();
			return [];
		}
		const same = target === own;
		const entry = same ? null : fieldEntry(target);
		if (!same && entry === null) return [];

		const placement = placeInColumn(target, path, beforePath);
		if (same && placement.order === row.order && placement.renumber.length === 0) return [];

		renumberSiblings(target, placement, ctx);
		const entries: CommitEntry[] = entry ? [entry] : [];
		entries.push({ key: "order", value: placement.order, field: ORDER_FIELD });
		return entries;
	}

	/** ADR-4: suggest max + 1 when every chapter is a whole number, else "". */
	function promptChapter(): void {
		if (!deps.promptNewChapter) return;
		const existing = columns.flatMap((c) => (c.role === "value" && c.value?.kind === "text" ? [c.value.text] : []));
		const numeric = existing.every((c) => WHOLE_NUMBER.test(c));
		const suggested = numeric ? String(Math.max(0, ...existing.map(Number)) + 1) : "";
		deps.promptNewChapter(row, suggested, existing);
	}

	/** The header a key move names: the column label, or for "New act" the new act's label. */
	function moveLabel(target: BoardColumn): string | null {
		if (target.role !== "new") return target.label;
		const value = newColumnValue(columns, groupBy);
		return value === null ? null : GROUPINGS[groupBy].label(value, []);
	}

	return {
		computeDrop(card: HTMLElement, dropTarget: Element | null, ctx: GestureContext): CommitEntry[] {
			const drop = dropColumn(card, dropTarget);
			if (!drop) return [];
			const hovered = drop.at.closest(".sf-kb-card");
			const beforePath = hovered && drop.colEl.contains(hovered) ? hovered.getAttribute("data-sf-card-path") : null;
			return moveTo(drop.target, beforePath, ctx);
		},

		/** A drop into a collapsed column is announced, since the card leaves the drawn board (ADR-6). */
		describeDrop(card: HTMLElement, dropTarget: Element | null): string | null {
			const target = dropColumn(card, dropTarget)?.target;
			if (!target || target === own || target.collapsed !== true) return null;
			return ANNOUNCE.dropped(target.label);
		},

		computeKey(_card: HTMLElement, key: string, ctx: GestureContext): CommitEntry[] {
			const target = neighbour(key);
			return target ? moveTo(target, null, ctx) : [];
		},

		describeKeyMove(_card: HTMLElement, key: string): string | null {
			const target = neighbour(key);
			if (!target) return null;
			// A move into a collapsed column removes the card from sight: say so (spec 021 W3).
			const collapsed = target.collapsed === true ? BOARD_TEXT.collapsedMove : "";
			if (target.role === "none") return `Moved ${row.title} to ${target.label}${collapsed}`;
			const label = moveLabel(target);
			if (label === null) return null;
			// A key move appends, so the card is the last of the target column.
			const n = target.scenes.filter((s) => s.file.path !== path).length + 1;
			return `Moved ${row.title} to ${label}${collapsed}, position ${n} of ${n}`;
		},

		onDragOver(target: Element | null): void {
			outline(target?.closest("[data-sf-col-key]") ?? null);
		},

		onDragEnd(): void {
			outline(null);
		},
	};
}

// ---------------------------------------------------------------------------
// Main render
// ---------------------------------------------------------------------------

/** The field a "none" column's hint names ("Drop here to clear the <field>"). */
const CLEAR_HINT_FIELD: Readonly<Record<BoardGroupBy, string>> = {
	status: "status",
	act: "act",
	chapter: "chapter",
	pov: "POV",
	location: "location",
};

/**
 * Render the Board into `host` (spec 019).
 *
 * @param host    Host element to render into (will be partially populated)
 * @param columns Output of boardModel() for `groupBy`
 * @param groupBy The grouping the columns come from (column attributes, K7 cards)
 * @param deps    App, renumber and promptNewChapter callbacks, popover host
 * @param handler InteractionHandler to bind draggable cards to
 */
export function renderKanban(
	host: HTMLElement,
	columns: BoardColumn[],
	groupBy: BoardGroupBy,
	deps: KanbanDeps,
	handler: InteractionHandler,
): void {
	if (deps.popoverHost) closeHiddenNames(deps.popoverHost);
	// No scene in scope: the empty-state line instead of empty columns (007 "never a blank
	// board"). With one scene, every column draws, the empty ones and "No …" included.
	if (columns.every((c) => c.scenes.length === 0)) {
		emptyLine(host, "No scenes in scope.");
		return;
	}

	const board: BoardDraw = {
		boardEl: host.createDiv({ cls: "sf-kb-board" }),
		columns, groupBy, deps, handler,
		stages: deps.stages(),
	};
	// The chip or the allHidden note sits after the last value column, before the fixed ones (P4).
	const slot = layoutSlot(columns);
	columns.slice(0, slot).forEach((column) => drawColumn(board, column));
	if (deps.layout) renderLayoutSlot(board.boardEl, deps.layout);
	columns.slice(slot).forEach((column) => drawColumn(board, column));
}

/** One render's shared state: the strategy of every card gets the full `columns` (ADR-1). */
interface BoardDraw {
	boardEl: HTMLElement;
	columns: BoardColumn[];
	groupBy: BoardGroupBy;
	deps: KanbanDeps;
	handler: InteractionHandler;
	stages: readonly string[];
}

const isFixed = (column: BoardColumn): boolean => column.role === "none" || column.role === "new";

/** The index after the last non-fixed column, hidden ones included (they hold the place). */
function layoutSlot(columns: readonly BoardColumn[]): number {
	let slot = 0;
	columns.forEach((column, i) => {
		if (!isFixed(column)) slot = i + 1;
	});
	return slot;
}

/** A hidden column is not drawn at all (ADR-6); a collapsed one is a strip without cards. */
function drawColumn(board: BoardDraw, column: BoardColumn): void {
	const { boardEl, columns, groupBy, deps, handler, stages } = board;
	if (column.hidden === true) return;
	if (column.role === "new") {
		renderNewColumn(boardEl, column);
		return;
	}
	if (column.collapsed === true) {
		renderStrip(boardEl, column, groupBy, deps.layout);
		return;
	}
	const bodyEl = renderColumn(boardEl, column, groupBy, deps.layout);
	for (const scene of column.scenes) {
		const cardEl = renderCard(bodyEl, scene, column.key, groupBy, stages, deps.popoverHost);
		handler.bind(cardEl, scene.file, makeBoardDraggable(scene, columns, groupBy, deps));
	}
}

/** Every value column hidden (a stale layout): the note with Show all (C7b); else the chip, if any. */
function renderLayoutSlot(boardEl: HTMLElement, layout: KanbanLayoutDeps): void {
	const { allHidden, hiddenCount, hiddenScenes } = layout.summary;
	if (allHidden) {
		renderLayoutNote(boardEl, LAYOUT_NOTE_TEXT.board.allHidden, PANEL_TEXT.showAll, () => layout.showAll());
		return;
	}
	const text = chipText(hiddenCount, hiddenScenes);
	if (text === null) return;
	const chipEl = boardEl.createEl("button", { cls: "sf-kb-hidden-chip", attr: { type: "button" } });
	chipEl.createSpan({ cls: "sf-kb-hidden-chip-text", text });
	chipEl.createSpan({ cls: "sf-kb-hidden-chip-action", text: PANEL_TEXT.chipAction });
	chipEl.addEventListener("click", () => layout.openPanel());
}

const COLUMN_CLASS: Readonly<Record<BoardColumn["role"], string>> = {
	value: "sf-kb-col",
	unknown: "sf-kb-col sf-kb-col--unknown",
	none: "sf-kb-col sf-kb-col--neutral",
	new: "sf-kb-col sf-kb-col--new",
};

/** A collapsed column's strip (spec 021 F7-1); the dashed look comes from `sf-kb-col--unknown`. */
const COLLAPSED_CLASS = "sf-kb-col--collapsed";

/** The visible marker after the value of a column not in the stage list (mockup M2). */
const NOT_IN_LIST = "· not in the list";

/**
 * The attributes the drop, the styles and the live helpers read, on a column and on its
 * collapsed strip alike (ADR-2, spec 021 ADR-6).
 */
function setColumnAttrs(colEl: HTMLElement, column: BoardColumn, groupBy: BoardGroupBy): void {
	colEl.setAttribute("data-sf-col-key", column.key);
	if (column.role === "unknown") {
		// Not a target: the drop reads this attribute; data-sf-status stays for list columns (spec 020).
		colEl.setAttribute(UNKNOWN_ATTR, "");
	} else if (groupBy === "status") {
		// Status columns keep data-sf-status for CSS and the live helpers (ADR-2).
		colEl.setAttribute("data-sf-status", column.value?.kind === "text" ? column.value.text : "");
	}
}

/** A value, unknown or "none" column with its header; returns the body, the drop zone. */
function renderColumn(
	boardEl: HTMLElement,
	column: BoardColumn,
	groupBy: BoardGroupBy,
	layout: KanbanLayoutDeps | undefined,
): HTMLElement {
	const role = column.role;
	const colEl = boardEl.createDiv({ cls: COLUMN_CLASS[role] });
	setColumnAttrs(colEl, column, groupBy);
	if (role === "unknown") {
		const n = column.scenes.length;
		colEl.setAttribute("aria-label", `${column.label}, not in the stage list, ${n} ${n === 1 ? "scene" : "scenes"}`);
	}
	renderColumnHead(colEl, column, layout);

	const bodyEl = colEl.createDiv({ cls: "sf-kb-col-body" });
	if (role === "none" && column.scenes.length === 0) {
		bodyEl.createDiv({ cls: "sf-kb-col-hint", text: `Drop here to clear the ${CLEAR_HINT_FIELD[groupBy]}` });
	}
	return bodyEl;
}

/** Dot (Status only), label (beat, unresolved, "not in the list" marker), count, then the layout tools. */
function renderColumnHead(colEl: HTMLElement, column: BoardColumn, layout: KanbanLayoutDeps | undefined): void {
	const headEl = colEl.createDiv({ cls: "sf-kb-col-head" });
	if (column.stageClass !== undefined) appendColumnDot(headEl, column.stageClass);
	const labelEl = headEl.createSpan({
		cls: column.unresolved ? "sf-kb-col-label sf-kb-col-label--unresolved" : "sf-kb-col-label",
	});
	if (column.labelParts) {
		// The beat is styled apart from the uppercase head (mockup G3).
		labelEl.appendText(column.labelParts.head);
		labelEl.createSpan({ cls: "sf-kb-col-beat", text: ` · ${column.labelParts.beat}` });
	} else {
		labelEl.setText(column.label);
	}
	if (column.role === "unknown") labelEl.createSpan({ cls: "sf-kb-col-nil", text: ` ${NOT_IN_LIST}` });
	if (column.unresolved) labelEl.setAttribute("title", UNRESOLVED_NAME_TITLE);
	headEl.createSpan({ cls: "sf-kb-col-count", text: String(column.scenes.length) });
	if (layout) renderColumnTools(headEl, column, layout);
}

/**
 * The collapse chevron and the "…" menu button (F11-1, mockup C1). Both are native buttons with
 * the `sf-kb-col-tool` class, which the touch rule keeps visible (F11-2, P6). The caps are read
 * when the menu opens.
 */
function renderColumnTools(headEl: HTMLElement, column: BoardColumn, layout: KanbanLayoutDeps): void {
	const key = boardKey(column);
	const toolsEl = headEl.createDiv({ cls: "sf-kb-col-tools" });
	const chevron = toolButton(toolsEl, "collapse", BOARD_TEXT.collapseGlyph, BOARD_TEXT.collapse(column.label));
	chevron.setAttribute("aria-expanded", "true");
	chevron.addEventListener("click", () => layout.toggleCollapsed(key));
	const more = toolButton(toolsEl, "menu", BOARD_TEXT.menuGlyph, BOARD_TEXT.options(column.label));
	more.addEventListener("click", () => {
		openColumnMenu(more, layout.caps(key), {
			hide: () => layout.hide(key),
			toggleCollapsed: () => layout.toggleCollapsed(key),
			move: (delta) => layout.move(key, delta),
		});
	});
}

function toolButton(parent: HTMLElement, which: "collapse" | "menu", glyph: string, label: string): HTMLButtonElement {
	return parent.createEl("button", {
		cls: `sf-kb-col-tool sf-kb-col-tool--${which}`,
		text: glyph,
		attr: { type: "button", "aria-label": label },
	});
}

/**
 * A collapsed column (F7-1, ADR-6): one native button with the dot, the label and the count,
 * no cards (not in the accessibility tree, no Tab stops). It keeps the column's attributes, so
 * it stays a drop target (an unknown stage stays refused); activating it expands (F7-2). An
 * unknown stage's "· not in the list" has no room in the strip: it is in the name and the
 * title (P5).
 */
function renderStrip(
	boardEl: HTMLElement,
	column: BoardColumn,
	groupBy: BoardGroupBy,
	layout: KanbanLayoutDeps | undefined,
): void {
	const n = column.scenes.length;
	const flag = columnFlag(column);
	const stripEl = boardEl.createEl("button", {
		cls: `${COLUMN_CLASS[column.role]} ${COLLAPSED_CLASS}`,
		attr: { type: "button", "aria-expanded": "false", "aria-label": BOARD_TEXT.strip(column.label, n, flag) },
	});
	setColumnAttrs(stripEl, column, groupBy);
	if (flag !== undefined) stripEl.setAttribute("title", BOARD_TEXT.stripTitle(column.label, flag));
	appendColumnDot(stripEl, column.stageClass ?? "");
	stripEl.createSpan({ cls: "sf-kb-col-label", text: column.label });
	stripEl.createSpan({ cls: "sf-kb-col-count", text: String(n) });
	stripEl.createSpan({ cls: "sf-kb-col-expand", text: BOARD_TEXT.expandGlyph });
	// Without layout deps there is nothing to expand into: the strip stays a drop target only.
	if (layout) stripEl.addEventListener("click", () => layout.toggleCollapsed(boardKey(column)));
}

/**
 * The column dot in the stage colour. It takes only the `sf-st--<x>` modifiers, which set
 * `--sf-st-color` and, through `.sf-kb-col-dot.sf-st--*` rules, the ring and dashed-ring
 * shapes: `sf-st` itself would draw a second dot through its `::before`.
 */
function appendColumnDot(headEl: HTMLElement, stageClass: string): void {
	const modifiers = stageClass.split(" ").filter((c) => c.startsWith("sf-st--"));
	headEl.createSpan({ cls: ["sf-kb-col-dot", ...modifiers].join(" ") });
}

/** The narrow "+ New act" / "+ New chapter" target (mockup G3, G4, P3): no count, no cards. */
function renderNewColumn(boardEl: HTMLElement, column: BoardColumn): void {
	const colEl = boardEl.createDiv({ cls: COLUMN_CLASS.new });
	colEl.setAttribute("data-sf-col-key", column.key);
	colEl.createSpan({ cls: "sf-kb-col-label", text: `+ ${column.label}` });
	colEl.createDiv({ cls: "sf-kb-col-hint", text: NEW_HINT });
}

// ---------------------------------------------------------------------------
// Card rendering
// ---------------------------------------------------------------------------

/**
 * The status a card reports: its own raw value, any non-empty one (spec 020), and how it is
 * announced — a value not in the stage list says so.
 */
function cardStatus(scene: SceneRow, stages: readonly string[]): { value: string; spoken: string } {
	const value = scene.status;
	const known = value === "" || stages.includes(value);
	return { value, spoken: known ? value : `${value}, not in the stage list` };
}

function renderCard(
	parent: HTMLElement,
	scene: SceneRow,
	columnKey: string,
	groupBy: BoardGroupBy,
	stages: readonly string[],
	popoverHost: HTMLElement | undefined,
): HTMLElement {
	const status = cardStatus(scene, stages);
	const cardEl = parent.createDiv({
		cls: "sf-kb-card",
	});
	cardEl.setAttribute("data-sf-card-path", scene.file.path);
	// The card body inspects the scene, as a Codex card does (spec 008 F2, #32).
	cardEl.setAttribute(CARD_BODY_ATTR, scene.file.path);
	// data-sf-card-status is on the CARD (not data-sf-status which is reserved for column elements)
	cardEl.setAttribute("data-sf-card-status", status.value);
	// The key of the column the card sits in (spec 019 ADR-2).
	cardEl.setAttribute("data-sf-card-col", columnKey);
	cardEl.setAttribute("data-sf-order", scene.order !== null ? String(scene.order) : "");
	cardEl.setAttribute("role", "button");
	cardEl.setAttribute("tabindex", "0");
	cardEl.setAttribute("aria-label", cardAnnouncement(scene, status.spoken));

	// Title as [data-sf-link] drill span — NOT the drag surface
	const titleEl = cardEl.createSpan({ cls: "sf-kb-card-title", text: scene.title });
	titleEl.setAttribute("data-sf-link", scene.file.path);
	titleEl.setAttribute("role", "link");
	titleEl.setAttribute("tabindex", "0");

	renderCardFields(cardEl, scene, groupBy, popoverHost);

	// Meta row
	const metaEl = cardEl.createDiv({ cls: "sf-kb-card-meta" });
	appendStatusBadge(metaEl, scene.status, stages);
	if (scene.storyDay !== null) {
		metaEl.createSpan({ cls: "sf-kb-card-day", text: `Day ${scene.storyDay}` });
	}
	if (scene.wordcount !== null) {
		metaEl.createSpan({ cls: "sf-kb-card-words", text: `${scene.wordcount}w` });
	}

	return cardEl;
}


/**
 * Subtitle, character pills and location, between the title and the meta row
 * (spec 018 P1). An empty part draws no element. Names are links but not Tab
 * stops (F4 AC-5); `+N` carries no marker, so its click falls to the card body (P5).
 * Hovering `+N` lists the hidden people when there is a popover host (K4d, ADR-5).
 * The column already names the field it groups by (K7, spec 019 ADR-9): under pov the
 * POV pill goes and frees its place; under location the location line goes.
 */
function renderCardFields(
	cardEl: HTMLElement,
	scene: SceneRow,
	groupBy: BoardGroupBy,
	popoverHost: HTMLElement | undefined,
): void {
	if (scene.subtitle) {
		const subEl = cardEl.createDiv({ cls: "sf-kb-card-subtitle", text: scene.subtitle });
		subEl.setAttribute("title", scene.subtitle);
	}

	const { pov, shown, hidden } = cardPeople(scene, undefined, { omitPov: groupBy === "pov" });
	if (pov || shown.length > 0) {
		const pillsEl = cardEl.createDiv({ cls: "sf-kb-card-pills" });
		if (pov) appendPill(pillsEl, pov, true);
		for (const person of shown) appendPill(pillsEl, person, false);
		if (hidden.length > 0) {
			const moreEl = pillsEl.createSpan({ cls: "sf-kb-card-more", text: `+${hidden.length}` });
			if (popoverHost) attachHiddenNames(moreEl, hidden, popoverHost);
		}
	}

	if (scene.location && groupBy !== "location") {
		const text = linkText(scene.location);
		const locEl = fieldLink(cardEl, "sf-kb-card-loc", text, scene.location.path, {
			tabStop: false,
			unresolvedTitle: UNRESOLVED_NAME_TITLE,
		});
		if (scene.location.path !== "") locEl.setAttribute("title", text);
	}
}

/** One person pill: optional faint `POV: ` key, then the name (a link when resolved). */
function appendPill(parent: HTMLElement, person: Link, isPov: boolean): void {
	const resolved = person.path !== "";
	const text = linkText(person);
	const pillEl = parent.createSpan({ cls: resolved ? "sf-kb-pill" : "sf-kb-pill sf-kb-pill--unresolved" });
	pillEl.setAttribute("title", resolved ? text : UNRESOLVED_NAME_TITLE);
	if (isPov) pillEl.createSpan({ cls: "sf-kb-pill-key", text: "POV: " });
	fieldLink(pillEl, "sf-kb-pill-name", text, person.path, { tabStop: false });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Set the hint of a "new" target; any other column is left alone. */
function setNewHint(colEl: Element, text: string): void {
	if (colEl.getAttribute("data-sf-col-key") !== "new") return;
	const hintEl = colEl.querySelector(".sf-kb-col-hint");
	if (hintEl) hintEl.textContent = text;
}

function warnRenumberFailed(err: unknown): void {
	console.warn("[StoryForge] Kanban: renumbering the column failed.", err);
}

/**
 * renderKanban — F1: Kanban board (drag→status+order write-back).
 *
 * Draws the Board's columns (`BoardColumn[]` from `boardModel`, spec 019) for any
 * grouping, with draggable scene cards. The drag strategy below writes status only,
 * so under other groupings cards are bound inert until spec 019 T2.3.
 *
 * Under Status, each card is bound to the shared InteractionHandler with a
 * Draggable strategy that computes status+order entries on drop (or keyboard move). The renumber path (when insertOrder returns
 * RENUMBER) is handled here via an injected deps.renumber callback so it can
 * write to multiple files (cross-file batch — Design Clarification 1).
 *
 * Write path:
 *   NORMAL DROP: computeDrop returns [status, order] → handler → onWrite →
 *     commitMany(app, file, entries) — single-file, atomic.
 *   RENUMBER: insertOrder(before, after) === null → renderKanban calls
 *     deps.renumber([{file, order},...]) for the OTHER cards in the target column
 *     (excluding dragged card) and returns BOTH status+order entries for the
 *     dragged card via the handler's onWrite so the dragged file is written
 *     atomically once (AC-1, ADR-14).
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
 *   .sf-kb-col[data-sf-col-key][data-sf-status — status grouping only]
 *     .sf-kb-col-head — dot (status only, P4), .sf-kb-col-label (--unresolved; an act's
 *                       shared beat as .sf-kb-col-beat inside it), count
 *     .sf-kb-col-body — card drop zone; an empty "none" column holds .sf-kb-col-hint
 *   .sf-kb-col.sf-kb-col--new[data-sf-col-key="new"] — "+ New act/chapter" label and hint
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-2, ADR-9, User Interface & UX
 * @ref docs/XDD/specs/007-interactive-views/plan/phase-5.md — T5.1
 * @ref docs/XDD/specs/007-interactive-views/solution.md — ADR-14, ADR-15, ADR-17
 */

import type { App, TFile } from "obsidian";
import { CARD_BODY_ATTR } from "../codex/cardWrapper";
import { emptyLine } from "../panel/components";
import type { CommitEntry } from "../inspector/frontmatterWriter";
import {
	type Link,
	type SceneRow,
	cardAnnouncement,
	cardPeople,
	insertOrder,
	linkText,
	RENUMBER,
} from "./workspaceModel";
import { attachHiddenNames, closeHiddenNames } from "./hiddenNamesList";
import { appendDot, appendStatusBadge, fieldLink, UNRESOLVED_NAME_TITLE } from "./renderShared";
import { STATUS_VOCAB, type BoardColumn, type BoardGroupBy } from "./boardGrouping";
import type { Draggable, GestureContext, InteractionHandler } from "./interactionHandler";
import type { JournalGroup } from "../undo/journalTypes";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STATUS_FIELD = {
	name: "status",
	type: "select" as const,
	values: [...STATUS_VOCAB],
};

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

/** Dependencies injected into renderKanban (testable seam). */
export interface KanbanDeps {
	/** Obsidian App — used to call commitMany for the normal single-file path. */
	app: App;
	/**
	 * Renumber callback: called when insertOrder returns RENUMBER.
	 * Receives the full post-drop column in its new visual order with fresh
	 * sparse-integer orders (10, 20, 30, …). The caller is responsible for
	 * writing `order` to each affected file (cross-file batch — Design
	 * Clarification 1). renderKanban writes the dragged card's `status` change
	 * separately via the handler's onWrite.
	 */
	renumber?: (writes: RenumberWrite[], group: JournalGroup | null) => Promise<void>;
	/** Where the +N list is mounted (the Anvil contentEl). Absent → +N has no list (tests, other hosts). */
	popoverHost?: HTMLElement;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Extract the order value from a card element. */
function getCardOrder(card: HTMLElement): number | null {
	const raw = card.getAttribute("data-sf-order");
	if (raw === null || raw === "") return null;
	const n = Number(raw);
	return Number.isFinite(n) ? n : null;
}

/**
 * Compute neighbour orders for a drop target within a column body.
 * `dropTarget` is either a card element or the column body itself.
 *
 * Returns { before: number|null, after: number|null } where before/after are
 * the orders of the card immediately preceding and following the drop slot.
 */
function neighbourOrders(
	colBody: HTMLElement,
	dropTarget: Element,
): { before: number | null; after: number | null } {
	const cards = Array.from(colBody.querySelectorAll<HTMLElement>(".sf-kb-card"));

	// Find the card being hovered
	const hoveredCard = dropTarget.closest<HTMLElement>(".sf-kb-card");

	if (!hoveredCard || !colBody.contains(hoveredCard)) {
		// Drop below all cards (open end)
		const lastCard = cards[cards.length - 1];
		return {
			before: lastCard ? getCardOrder(lastCard) : null,
			after: null,
		};
	}

	// Drop before the hovered card
	const idx = cards.indexOf(hoveredCard);
	const beforeCard = idx > 0 ? cards[idx - 1] ?? null : null;

	return {
		before: beforeCard ? getCardOrder(beforeCard) : null,
		after: getCardOrder(hoveredCard),
	};
}

// ---------------------------------------------------------------------------
// Kanban Draggable strategy factory
// ---------------------------------------------------------------------------

/**
 * Build a Draggable strategy for a single card.
 *
 * @param row                        The SceneRow the card represents
 * @param statuses                   The status columns' values, in order (for keyboard moves)
 * @param onRenumberAndStatusWrite   Called when insertOrder returns RENUMBER; returns
 *                                   entries for BOTH status+order of the dragged card
 *                                   so the handler writes them atomically via commitMany.
 */
function makeKanbanDraggable(
	row: SceneRow,
	statuses: readonly string[],
	onRenumberAndStatusWrite: (
		targetStatus: string,
		colBody: HTMLElement,
		draggedCard: HTMLElement,
		dropTarget: Element,
		ctx: GestureContext,
	) => CommitEntry[],
): Draggable {
	return {
		computeDrop(dragCard: HTMLElement, dropTarget: Element | null, ctx: GestureContext): CommitEntry[] {
			if (!dropTarget) return [];

			// Resolve the target column
			const targetColEl = dropTarget.closest("[data-sf-status]");
			if (!targetColEl) return [];

			const targetStatus = targetColEl.getAttribute("data-sf-status");
			if (targetStatus === null) return [];

			const currentStatus = dragCard.getAttribute("data-sf-card-status") ?? "";

			// If the drop target is the dragged card itself → same-slot no-op
			if (dropTarget === dragCard || dragCard.contains(dropTarget)) {
				return [];
			}

			// Find the column body
			const colBody = targetColEl.querySelector<HTMLElement>(".sf-kb-col-body");
			if (!colBody) return [];

			// Compute neighbours in the target column.
			// When dropping onto the column body itself (not onto a specific card),
			// treat as appending at the end.
			const { before, after } = neighbourOrders(colBody, dropTarget);
			const orderResult = insertOrder(before, after);

			if (orderResult === RENUMBER) {
				// Renumber path: delegate to renderKanban via callback.
				// Pass dropTarget so the callback can determine insertion position.
				return onRenumberAndStatusWrite(targetStatus, colBody, dragCard, dropTarget, ctx);
			}

			// Same-column no-op: status is the same and the computed order equals
			// the card's current order (would not move it).
			if (targetStatus === currentStatus && orderResult === (row.order ?? null)) {
				return [];
			}

			// Status unchanged but moved within column — still write order
			const entries: CommitEntry[] = [];

			if (targetStatus !== currentStatus) {
				entries.push({ key: "status", value: targetStatus, field: STATUS_FIELD });
			}

			entries.push({ key: "order", value: orderResult, field: ORDER_FIELD });

			return entries;
		},

		computeKey(dragCard: HTMLElement, key: string, _ctx: GestureContext): CommitEntry[] {
			const currentStatus = dragCard.getAttribute("data-sf-card-status") ?? "";
			const currentIdx = statuses.indexOf(currentStatus);

			let targetStatus: string | undefined;

			if (key === "ArrowRight" && currentIdx < statuses.length - 1) {
				targetStatus = statuses[currentIdx + 1];
			} else if (key === "ArrowLeft" && currentIdx > 0) {
				targetStatus = statuses[currentIdx - 1];
			}

			if (!targetStatus) return [];

			// Find the target column body by walking sibling column elements.
			// We walk up from the dragged card to the board, then find the matching col.
			const board = dragCard.closest(".sf-kb-board");
			let targetColEl: Element | null = null;
			if (board) {
				const allCols = Array.from(board.querySelectorAll("[data-sf-status]"));
				targetColEl = allCols.find(
					(c) => c.getAttribute("data-sf-status") === targetStatus,
				) ?? null;
			}

			const colBody = targetColEl?.querySelector(".sf-kb-col-body") as HTMLElement | null;
			const cards = colBody
				? Array.from(colBody.querySelectorAll<HTMLElement>(".sf-kb-card"))
				: [];
			const lastCard = cards[cards.length - 1];
			const orderResult = insertOrder(lastCard ? getCardOrder(lastCard) : null, null);

			if (orderResult === RENUMBER) {
				// Fall back to open-end append
				const lastOrder = lastCard ? getCardOrder(lastCard) : null;
				const safeOrder = lastOrder !== null ? lastOrder + 10 : 10;
				return [
					{ key: "status", value: targetStatus, field: STATUS_FIELD },
					{ key: "order", value: safeOrder, field: ORDER_FIELD },
				];
			}

			return [
				{ key: "status", value: targetStatus, field: STATUS_FIELD },
				{ key: "order", value: orderResult, field: ORDER_FIELD },
			];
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

/** Under groupings other than status, cards stay inspectable but do not drag yet (T2.3). */
const INERT_DRAGGABLE: Draggable = {
	computeDrop: () => [],
	computeKey: () => [],
};

/**
 * Render the Board into `host` (spec 019).
 *
 * @param host    Host element to render into (will be partially populated)
 * @param columns Output of boardModel() for `groupBy`
 * @param groupBy The grouping the columns come from (column attributes, K7 cards)
 * @param deps    App + optional renumber callback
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
	if (columns.length === 0) {
		emptyLine(host, "No scenes in scope.");
		return;
	}

	const boardEl = host.createDiv({ cls: "sf-kb-board" });
	const statuses = groupBy === "status" ? columns.flatMap((c) => (c.value?.kind === "text" ? [c.value.text] : [])) : [];

	for (const column of columns) {
		if (column.role === "new") {
			renderNewColumn(boardEl, column);
			continue;
		}
		const colEl = boardEl.createDiv({ cls: column.role === "none" ? "sf-kb-col sf-kb-col--neutral" : "sf-kb-col" });
		colEl.setAttribute("data-sf-col-key", column.key);
		// Status columns keep data-sf-status for CSS, the drag strategy and live helpers (ADR-2).
		if (groupBy === "status") colEl.setAttribute("data-sf-status", column.value?.kind === "text" ? column.value.text : "");

		const headEl = colEl.createDiv({ cls: "sf-kb-col-head" });
		if (column.color !== undefined) appendDot(headEl, "sf-kb-col-dot", column.color);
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
		if (column.unresolved) labelEl.setAttribute("title", UNRESOLVED_NAME_TITLE);
		headEl.createSpan({ cls: "sf-kb-col-count", text: String(column.scenes.length) });

		// Column body — the drop zone
		const bodyEl = colEl.createDiv({ cls: "sf-kb-col-body" });
		if (column.role === "none" && column.scenes.length === 0) {
			bodyEl.createDiv({ cls: "sf-kb-col-hint", text: `Drop here to clear the ${CLEAR_HINT_FIELD[groupBy]}` });
		}

		for (const scene of column.scenes) {
			const cardEl = renderCard(bodyEl, scene, column.key, groupBy, deps.popoverHost);
			if (groupBy === "status") bindCard(cardEl, scene, columns, statuses, deps, handler);
			else handler.bind(cardEl, scene.file, INERT_DRAGGABLE);
		}
	}
}

/** The narrow "+ New act" / "+ New chapter" target (mockup G3, G4, P3): no count, no cards. */
function renderNewColumn(boardEl: HTMLElement, column: BoardColumn): void {
	const colEl = boardEl.createDiv({ cls: "sf-kb-col sf-kb-col--new" });
	colEl.setAttribute("data-sf-col-key", column.key);
	colEl.createSpan({ cls: "sf-kb-col-label", text: `+ ${column.label}` });
	colEl.createDiv({ cls: "sf-kb-col-hint", text: "Drop a scene here" });
}

// ---------------------------------------------------------------------------
// Card rendering
// ---------------------------------------------------------------------------

/** The status a card reports: its own when in the vocabulary, else "" ("no status"). */
function cardStatus(scene: SceneRow): string {
	return STATUS_VOCAB.includes(scene.status) ? scene.status : "";
}

function renderCard(
	parent: HTMLElement,
	scene: SceneRow,
	columnKey: string,
	groupBy: BoardGroupBy,
	popoverHost: HTMLElement | undefined,
): HTMLElement {
	const currentStatus = cardStatus(scene);
	const cardEl = parent.createDiv({
		cls: "sf-kb-card",
	});
	cardEl.setAttribute("data-sf-card-path", scene.file.path);
	// The card body inspects the scene, as a Codex card does (spec 008 F2, #32).
	cardEl.setAttribute(CARD_BODY_ATTR, scene.file.path);
	// data-sf-card-status is on the CARD (not data-sf-status which is reserved for column elements)
	cardEl.setAttribute("data-sf-card-status", currentStatus);
	// The key of the column the card sits in (spec 019 ADR-2).
	cardEl.setAttribute("data-sf-card-col", columnKey);
	cardEl.setAttribute("data-sf-order", scene.order !== null ? String(scene.order) : "");
	cardEl.setAttribute("role", "button");
	cardEl.setAttribute("tabindex", "0");
	cardEl.setAttribute("aria-label", cardAnnouncement(scene, currentStatus));

	// Title as [data-sf-link] drill span — NOT the drag surface
	const titleEl = cardEl.createSpan({ cls: "sf-kb-card-title", text: scene.title });
	titleEl.setAttribute("data-sf-link", scene.file.path);
	titleEl.setAttribute("role", "link");
	titleEl.setAttribute("tabindex", "0");

	renderCardFields(cardEl, scene, groupBy, popoverHost);

	// Meta row
	const metaEl = cardEl.createDiv({ cls: "sf-kb-card-meta" });
	appendStatusBadge(metaEl, scene.status);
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
// Card binding
// ---------------------------------------------------------------------------

function bindCard(
	cardEl: HTMLElement,
	scene: SceneRow,
	columns: BoardColumn[],
	statuses: readonly string[],
	deps: KanbanDeps,
	handler: InteractionHandler,
): void {
	/**
	 * Renumber-and-status-write callback. Called by computeDrop when insertOrder
	 * returns RENUMBER.
	 *
	 * Determines the correct insertion position for the dragged card in the target
	 * column using the same hovered-card logic as neighbourOrders, then assigns
	 * fresh sparse orders (10, 20, 30, …) across the whole post-drop sequence.
	 *
	 * The dragged card's new order and (if changed) status are returned as
	 * CommitEntry[] so the handler writes them atomically via a single commitMany
	 * call (AC-1, ADR-14). deps.renumber receives only the OTHER cards' writes —
	 * the dragged file is excluded so it is written exactly once (no race).
	 */
	function onRenumberAndStatusWrite(
		targetStatus: string,
		colBody: HTMLElement,
		draggedCard: HTMLElement,
		dropTarget: Element,
		ctx: GestureContext,
	): CommitEntry[] {
		// All cards currently in the target column, excluding the dragged card.
		const existingCards = Array.from(
			colBody.querySelectorAll<HTMLElement>(".sf-kb-card"),
		).filter((c) => c !== draggedCard);

		// Determine insertion index: find the hovered card in existingCards.
		// If dropping onto a specific card → insert before it (same slot logic as
		// neighbourOrders). If no hovered card in this column → append at end.
		const hoveredCard = dropTarget.closest<HTMLElement>(".sf-kb-card");
		const insertBeforeIdx =
			hoveredCard && colBody.contains(hoveredCard) && hoveredCard !== draggedCard
				? existingCards.indexOf(hoveredCard)
				: -1; // -1 → append at end

		// Build the post-drop sequence with dragged card spliced at the right position.
		const newColumnOrder: HTMLElement[] = insertBeforeIdx >= 0
			? [
				...existingCards.slice(0, insertBeforeIdx),
				draggedCard,
				...existingCards.slice(insertBeforeIdx),
			]
			: [...existingCards, draggedCard];

		// Assign fresh sparse orders 10, 20, 30, … across the full sequence.
		const draggedNewOrder = (newColumnOrder.indexOf(draggedCard) + 1) * 10;

		if (!deps.renumber) {
			// No renumber fn provided — fall back to sparse-order for dragged card only.
			const entries: CommitEntry[] = [
				{ key: "order", value: draggedNewOrder, field: ORDER_FIELD },
			];
			const currentStatus = draggedCard.getAttribute("data-sf-card-status") ?? "";
			if (targetStatus !== currentStatus) {
				entries.unshift({ key: "status", value: targetStatus, field: STATUS_FIELD });
			}
			return entries;
		}

		// Build renumber writes for the OTHER cards only (exclude dragged file so
		// the dragged file is written exactly once via the handler's onWrite).
		const otherWrites: RenumberWrite[] = newColumnOrder
			.filter((card) => card !== draggedCard)
			.map((card, _idx) => {
				const cardPath = card.getAttribute("data-sf-card-path") ?? "";
				const matchingScene = findSceneByPath(columns, cardPath);
				if (!matchingScene) return null;
				// Position in the full newColumnOrder sequence determines the order.
				const posInFull = newColumnOrder.indexOf(card);
				return { file: matchingScene.file, order: (posInFull + 1) * 10 };
			})
			.filter((w): w is RenumberWrite => w !== null);

		// The sibling writes join the drag's undo group, which commits only once they settle
		// (ADR-38). The failure is logged either way: `track` marks a rejection handled, so the
		// warning is attached to the promise the group tracks.
		const renumbered = deps.renumber(otherWrites, ctx.group).catch(warnRenumberFailed);
		if (ctx.group) void ctx.group.track(renumbered);

		// Return BOTH status + order for the dragged card so the handler writes
		// them atomically in one commitMany call (AC-1, ADR-14).
		const currentStatus = draggedCard.getAttribute("data-sf-card-status") ?? "";
		const entries: CommitEntry[] = [
			{ key: "order", value: draggedNewOrder, field: ORDER_FIELD },
		];
		if (targetStatus !== currentStatus) {
			entries.unshift({ key: "status", value: targetStatus, field: STATUS_FIELD });
		}
		return entries;
	}

	const strategy = makeKanbanDraggable(
		scene,
		statuses,
		onRenumberAndStatusWrite,
	);

	handler.bind(cardEl, scene.file, strategy);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function warnRenumberFailed(err: unknown): void {
	console.warn("[StoryForge] Kanban: renumbering the column failed.", err);
}

function findSceneByPath(columns: BoardColumn[], path: string): SceneRow | undefined {
	for (const g of columns) {
		const found = g.scenes.find((s) => s.file.path === path);
		if (found) return found;
	}
	return undefined;
}

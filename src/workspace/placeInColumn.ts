/**
 * placeInColumn — the Board's single order decision (spec 019, ADR-8).
 *
 * Every `order` value the Board writes comes from here: the drag strategy, the key
 * path and the chapter prompt all call `placeInColumn`, with no local order maths.
 * It uses `insertOrder` / `RENUMBER` (ADR-17); when there is no gap it returns the
 * whole post-drop sequence renumbered 10, 20, …, the moved card's own order in
 * `order` and every sibling's in `renumber` (the moved card is never in `renumber`,
 * so it is written exactly once).
 *
 * The moved card may already be in the column (same-column move): it is left out of
 * the neighbours and of the post-drop sequence, so it is never counted twice. A move
 * that would leave it in its current slot returns its current order and an empty
 * `renumber`, which the caller treats as a no-op.
 *
 * Pure: no DOM, no App.
 *
 * #3 (Longform, ADR-0004) redirects this seam: once it lands, the order written here
 * goes to `longform.scenes` instead of `order` (CON-5).
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-8, CON-5
 */

import type { BoardColumn } from "./boardGrouping";
import { RENUMBER, insertOrder } from "./workspaceModel";

export interface Placement {
	order: number;
	renumber: { path: string; order: number }[];
}

const STEP = 10;

/** Order for `moved` inserted before `beforePath` (or at the end) in `column`; renumber when no gap. */
export function placeInColumn(column: BoardColumn, movedPath: string, beforePath: string | null): Placement {
	const movedIdx = column.scenes.findIndex((s) => s.file.path === movedPath);
	const others = column.scenes.filter((s) => s.file.path !== movedPath);

	const slot = slotIndex(others, movedIdx, movedPath, beforePath);

	const moved = movedIdx >= 0 ? column.scenes[movedIdx] : undefined;
	if (moved && slot === movedIdx && moved.order !== null) {
		return { order: moved.order, renumber: [] };
	}

	const order = gapOrder(others, slot);
	if (order !== RENUMBER) return { order, renumber: [] };

	// Post-drop sequence: others before the slot keep index i, the moved card takes
	// `slot`, others from the slot on shift by one; position k gets (k + 1) * STEP.
	return {
		order: (slot + 1) * STEP,
		renumber: others.map((s, i) => ({
			path: s.file.path,
			order: (i < slot ? i + 1 : i + 2) * STEP,
		})),
	};
}

/**
 * The order `insertOrder` gives the slot, or RENUMBER when it cannot place the card
 * there. Null orders sort last, so a null-order card before the slot cannot be
 * expressed as a neighbour. The order must also be strictly between the neighbours'
 * orders: insertOrder clamps at 0, so dropping before a first card at 0 would tie,
 * and frontmatter `order` may be fractional (1.5), where the floored midpoint of
 * 1 and 2.5 is 1, a tie with `before`. A null-order card after the slot is no
 * neighbour: any number sorts ahead of it, which is why slot 0 of an all-null
 * column gets 10 without sibling writes.
 */
function gapOrder(others: BoardColumn["scenes"], slot: number): number | null {
	const prev = others[slot - 1];
	if (prev !== undefined && prev.order === null) return RENUMBER;
	const before = prev?.order ?? null;
	const after = others[slot]?.order ?? null;
	const order = insertOrder(before, after);
	if (order === RENUMBER) return RENUMBER;
	if (before !== null && order <= before) return RENUMBER;
	if (after !== null && order >= after) return RENUMBER;
	return order;
}

/** Index in `others` (the column without the moved card) the moved card is inserted at. */
function slotIndex(
	others: BoardColumn["scenes"],
	movedIdx: number,
	movedPath: string,
	beforePath: string | null,
): number {
	if (beforePath === movedPath && movedIdx >= 0) return movedIdx;
	if (beforePath === null) return others.length;
	const idx = others.findIndex((s) => s.file.path === beforePath);
	return idx >= 0 ? idx : others.length;
}

/**
 * viewLayout — the pure layout step shared by every workspace view (spec 021, ADR-1).
 *
 * A layout says which items of a view are hidden, in what order the movable ones
 * appear and which are collapsed. `applyLayout` takes a view model's items and a
 * layout and returns the same items in display order with `hidden`/`collapsed`
 * marks. Keys are opaque strings here (ADR-4): stale keys match nothing.
 * `LAYOUT_FIELDS` is the one source of what a (view, grouping) may store (ADR-2).
 * No DOM, no App, no `obsidian` import; grouping ids are literals pinned by a test.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples, Complex Logic, ADR-1, ADR-2, ADR-4
 */

// ---------------------------------------------------------------------------
// Types and constants
// ---------------------------------------------------------------------------

export type LayoutView = "board" | "timeline" | "plotgrid" | "plotlines";

export const LAYOUT_VIEWS: readonly LayoutView[] = ["board", "timeline", "plotgrid", "plotlines"];

/** The in-memory form: arrays always present. The stored form omits empty ones. */
export interface ViewLayout {
	readonly order: readonly string[];
	readonly hidden: readonly string[];
	readonly collapsed: readonly string[];
}

/** The default layout: everything shown, natural order, nothing collapsed. Frozen, shared. */
export const EMPTY_LAYOUT: ViewLayout = Object.freeze({
	order: Object.freeze([]),
	hidden: Object.freeze([]),
	collapsed: Object.freeze([]),
});

export type StoredLayout = { order?: string[]; hidden?: string[]; collapsed?: string[] };

export type ViewLayouts = { [V in LayoutView]?: Record<string, Record<string, StoredLayout>> };

/**
 * movable: hide + reorder. tail: hide only, pinned after the movable ones (neutral lane,
 * "Unassigned"). fixed: neither (Board "No …" and "+ New …").
 */
export type ItemKind = "movable" | "tail" | "fixed";

export interface LayoutSubject<T> {
	/** The model's own order. */
	items: readonly T[];
	/** The layout key (ADR-4). */
	keyOf(item: T): string;
	kindOf(item: T): ItemKind;
	/** false: Status; the stored order is ignored. */
	reorderable: boolean;
	/** Default true. */
	collapsible?(item: T): boolean;
}

export interface LaidItem<T> {
	item: T;
	key: string;
	kind: ItemKind;
	hidden: boolean;
	collapsed: boolean;
}

export interface Laid<T> {
	/** Display order: movable (ordered), tail, fixed; hidden ones included. */
	items: LaidItem<T>[];
	/** Keys of the movable items in the model's order. */
	natural: string[];
	/** movable + tail. */
	hideable: number;
	shownHideable: number;
	/** The one shown hideable item when shownHideable === 1. */
	lastShownKey: string | null;
	/** hideable > 0 && shownHideable === 0 (a stale layout). */
	allHidden: boolean;
	reorderable: boolean;
}

export type LayoutField = "order" | "hidden" | "collapsed";

/** The fields each (view, grouping) may store; the only source `canReorder` reads (ADR-2). */
export const LAYOUT_FIELDS: Readonly<Record<LayoutView, Readonly<Record<string, readonly LayoutField[]>>>> = {
	board: {
		status: ["hidden", "collapsed"],
		act: ["hidden", "order", "collapsed"],
		chapter: ["hidden", "order", "collapsed"],
		pov: ["hidden", "order", "collapsed"],
		location: ["hidden", "order", "collapsed"],
	},
	timeline: {
		pov: ["hidden", "order"],
		location: ["hidden", "order"],
		plotline: ["hidden", "order"],
		character: ["hidden", "order"],
		rail: ["collapsed"],
	},
	plotgrid: { plotlines: ["hidden", "order"] },
	plotlines: { groups: ["hidden", "order", "collapsed"] },
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** True when this (view, grouping) may store an `order`. Own keys only. */
export function canReorder(view: LayoutView, grouping: string): boolean {
	const fields = LAYOUT_FIELDS[view];
	if (!Object.prototype.hasOwnProperty.call(fields, grouping)) return false;
	return fields[grouping]?.includes("order") ?? false;
}

/** True only for three empty arrays. */
export function isDefaultLayout(layout: ViewLayout): boolean {
	return layout.order.length === 0 && layout.hidden.length === 0 && layout.collapsed.length === 0;
}

// ---------------------------------------------------------------------------
// applyLayout
// ---------------------------------------------------------------------------

type Entry<T> = { item: T; key: string; kind: ItemKind };

/** The movable entries the layout's order names, in that order; stale or repeated keys match nothing. */
function orderedEntries<T>(movable: readonly Entry<T>[], order: readonly string[]): Entry<T>[] {
	const pending = new Map(movable.map((e) => [e.key, e]));
	const ordered: Entry<T>[] = [];
	for (const key of order) {
		const e = pending.get(key);
		if (e === undefined) continue;
		ordered.push(e);
		pending.delete(key);
	}
	return ordered;
}

/** Display order: ordered movable + unmentioned movable (model order) + tail + fixed (Complex Logic). */
function displayOrder<T>(entries: readonly Entry<T>[], subject: LayoutSubject<T>, layout: ViewLayout): Entry<T>[] {
	const ofKind = (kind: ItemKind): Entry<T>[] => entries.filter((e) => e.kind === kind);
	const movable = ofKind("movable");
	const ordered = subject.reorderable ? orderedEntries(movable, layout.order) : [];
	const mentioned = new Set(ordered);
	const unmentioned = movable.filter((e) => !mentioned.has(e));
	return [...ordered, ...unmentioned, ...ofKind("tail"), ...ofKind("fixed")];
}

/** Lays a view model's items out by a layout (ADR-1). Pure; never throws on stale keys. */
export function applyLayout<T>(subject: LayoutSubject<T>, layout: ViewLayout): Laid<T> {
	const hiddenKeys = new Set(layout.hidden);
	const collapsedKeys = new Set(layout.collapsed);
	const entries = subject.items.map((item) => ({ item, key: subject.keyOf(item), kind: subject.kindOf(item) }));
	const items = displayOrder(entries, subject, layout).map(
		(e): LaidItem<T> => ({
			...e,
			hidden: e.kind !== "fixed" && hiddenKeys.has(e.key),
			collapsed: (subject.collapsible?.(e.item) ?? true) && collapsedKeys.has(e.key),
		}),
	);
	const hideable = items.filter((i) => i.kind !== "fixed");
	const shown = hideable.filter((i) => !i.hidden);
	return {
		items,
		natural: entries.filter((e) => e.kind === "movable").map((e) => e.key),
		hideable: hideable.length,
		shownHideable: shown.length,
		lastShownKey: shown.length === 1 ? (shown[0]?.key ?? null) : null,
		allHidden: hideable.length > 0 && shown.length === 0,
		reorderable: subject.reorderable,
	};
}

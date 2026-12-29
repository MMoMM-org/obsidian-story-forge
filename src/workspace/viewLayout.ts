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
 * Mutations return a new ViewLayout; a refused change returns the SAME object, so callers
 * test `next !== layout`. `withLayout` is the only place a stored record is built.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples, Complex Logic, Error Handling, ADR-1, ADR-2, ADR-4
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
	/** The subject's collapsible(item); toggleCollapsed refuses when false. */
	collapsible: boolean;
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
	const items = displayOrder(entries, subject, layout).map((e): LaidItem<T> => {
		const collapsible = subject.collapsible?.(e.item) ?? true;
		return {
			...e,
			hidden: e.kind !== "fixed" && hiddenKeys.has(e.key),
			collapsed: collapsible && collapsedKeys.has(e.key),
			collapsible,
		};
	});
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

// ---------------------------------------------------------------------------
// Mutations — a refused change returns the same object
// ---------------------------------------------------------------------------

function findItem<T>(laid: Laid<T>, key: string): LaidItem<T> | undefined {
	return laid.items.find((i) => i.key === key);
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((k, i) => k === b[i]);
}

/** True when hiding `key` would leave no hideable item shown, counted from `layout` (F1-8). */
function hidesLastShown<T>(layout: ViewLayout, laid: Laid<T>, key: string): boolean {
	const hiddenKeys = new Set(layout.hidden);
	return laid.items.every((i) => i.kind === "fixed" || i.key === key || hiddenKeys.has(i.key));
}

/** Hides or shows an item; refuses a fixed or unknown key, a no-op, and the last shown item. */
export function setHidden<T>(layout: ViewLayout, laid: Laid<T>, key: string, hidden: boolean): ViewLayout {
	const item = findItem(laid, key);
	if (item === undefined || item.kind === "fixed") return layout;
	if (layout.hidden.includes(key) === hidden) return layout;
	if (!hidden) return { ...layout, hidden: layout.hidden.filter((k) => k !== key) };
	if (hidesLastShown(layout, laid, key)) return layout;
	return { ...layout, hidden: [...layout.hidden, key] };
}

/** The index `delta` steps from `from`, past hidden keys when `skipHidden`; -1 when none. */
function neighbourIndex(keys: readonly string[], from: number, delta: -1 | 1, hidden: ReadonlySet<string> | null): number {
	for (let to = from + delta; to >= 0 && to < keys.length; to += delta) {
		const key = keys[to];
		if (key !== undefined && (hidden === null || !hidden.has(key))) return to;
	}
	return -1;
}

/**
 * Swaps a movable item with its neighbour in display order (hidden ones included, or the
 * nearest shown one with `skipHidden`). `order` is rewritten from the result, so stale
 * order keys drop out; equal to natural it is stored as []. Refuses when not reorderable.
 */
export function moveItem<T>(layout: ViewLayout, laid: Laid<T>, key: string, delta: -1 | 1, skipHidden = false): ViewLayout {
	if (!laid.reorderable) return layout;
	const movable = laid.items.filter((i) => i.kind === "movable").map((i) => i.key);
	const from = movable.indexOf(key);
	if (from < 0) return layout;
	const to = neighbourIndex(movable, from, delta, skipHidden ? new Set(layout.hidden) : null);
	if (to < 0) return layout;
	[movable[from], movable[to]] = [movable[to] ?? key, key];
	return { ...layout, order: sameKeys(movable, laid.natural) ? [] : movable };
}

/** Collapses or expands an item; refuses an unknown or non-collapsible one. Stale keys stay. */
export function toggleCollapsed<T>(layout: ViewLayout, laid: Laid<T>, key: string): ViewLayout {
	const item = findItem(laid, key);
	if (item === undefined || !item.collapsible) return layout;
	const collapsed = layout.collapsed.includes(key)
		? layout.collapsed.filter((k) => k !== key)
		: [...layout.collapsed, key];
	return { ...layout, collapsed };
}

/** Clears the hidden keys of the items present now; stale hidden keys stay (PRD Rule 1). */
export function showAll<T>(layout: ViewLayout, laid: Laid<T>): ViewLayout {
	const present = new Set(laid.items.map((i) => i.key));
	const hidden = layout.hidden.filter((k) => !present.has(k));
	return hidden.length === layout.hidden.length ? layout : { ...layout, hidden };
}

/** The default layout (F1-6). */
export function resetLayout(): ViewLayout {
	return EMPTY_LAYOUT;
}

// ---------------------------------------------------------------------------
// Record helpers (immutable, own keys only)
// ---------------------------------------------------------------------------

function ownValue<V>(map: Readonly<Record<string, V>> | undefined, key: string): V | undefined {
	if (map === undefined || !Object.prototype.hasOwnProperty.call(map, key)) return undefined;
	return map[key];
}

/** A copy, so a layout read from the record never aliases the persisted arrays. */
function storedArray(value: unknown): readonly string[] {
	return Array.isArray(value) ? [...(value as string[])] : [];
}

/** The layout stored for (view, scope, grouping); EMPTY_LAYOUT when absent anywhere. */
export function layoutOf(record: ViewLayouts, view: LayoutView, scope: string, grouping: string): ViewLayout {
	const stored = ownValue(ownValue(ownValue(record, view), scope), grouping);
	if (stored === undefined) return EMPTY_LAYOUT;
	return { order: storedArray(stored.order), hidden: storedArray(stored.hidden), collapsed: storedArray(stored.collapsed) };
}

/** The stored form: allowed, non-empty fields only, `order` equal to natural omitted; null when default. */
function canonical(view: LayoutView, grouping: string, layout: ViewLayout, natural: readonly string[]): StoredLayout | null {
	const allowed = ownValue(LAYOUT_FIELDS[view], grouping) ?? [];
	const stored: StoredLayout = {};
	for (const field of allowed) {
		const keys = field === "order" && sameKeys(layout.order, natural) ? [] : layout[field];
		if (keys.length > 0) stored[field] = [...keys];
	}
	return Object.keys(stored).length > 0 ? stored : null;
}

/** A copy of `map` with `key` set to `value` in place, or removed when `value` is null; own data properties only. */
function withEntry<V>(map: Readonly<Record<string, V>> | undefined, key: string, value: V | null): Record<string, V> {
	const entries = Object.entries(map ?? {}).filter(([k]) => k !== key || value !== null);
	const at = entries.findIndex(([k]) => k === key);
	if (value !== null && at >= 0) entries[at] = [key, value];
	else if (value !== null) entries.push([key, value]);
	return Object.fromEntries(entries);
}

const nonEmpty = <V>(map: Record<string, V>): Record<string, V> | null => (Object.keys(map).length > 0 ? map : null);

/**
 * A new record with (view, scope, grouping) set to `layout` in canonical form. A default
 * layout deletes the entry and prunes empty grouping, scope and view maps (F4-5).
 */
export function withLayout(
	record: ViewLayouts,
	view: LayoutView,
	scope: string,
	grouping: string,
	layout: ViewLayout,
	naturalOrder: readonly string[],
): ViewLayouts {
	const scopes = ownValue(record, view);
	const groupings = withEntry(ownValue(scopes, scope), grouping, canonical(view, grouping, layout, naturalOrder));
	const nextScopes = nonEmpty(withEntry(scopes, scope, nonEmpty(groupings)));
	return withEntry(record, view, nextScopes);
}

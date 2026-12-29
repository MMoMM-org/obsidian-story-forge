/**
 * layoutViews — the pure adapters between the view models and the layout step (spec 021, ADR-1).
 *
 * Each adapter lays a model's items out with `applyLayout` and reshapes the result for its
 * renderer, the layout panel and the hidden-count indicators. Panel row flags and the Board
 * header-menu caps come from `setHidden` / `moveItem` refusing a change (same object), so no
 * bounds logic is repeated. Every user-visible layout text lives here. No DOM, no App.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Internal API Changes, Implementation Examples (Board adapter), Complex Logic, Implementation Gotchas, ADR-1, ADR-4
 */

import type { BoardColumn, BoardGroupBy } from "./boardGrouping";
import {
	applyLayout,
	canReorder,
	isDefaultLayout,
	moveItem,
	setHidden,
	type ItemKind,
	type Laid,
	type LaidItem,
	type LayoutView,
	type ViewLayout,
} from "./viewLayout";
import type { Group, Link, PlotgridModel, SceneRow, SwimlaneGrid, SwimlaneKey, SwimlaneLane } from "./workspaceModel";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LayoutSummary {
	/** Hidden items that exist now (a stale hidden key is not counted). */
	hiddenCount: number;
	/** Distinct scenes shown nowhere because of the hiding. */
	hiddenScenes: number;
	allHidden: boolean;
}

export interface PanelItem {
	key: string;
	label: string;
	/** Distinct scenes (by path) in the item; absent for the Board's "+ New" column (no scenes, mockup C6). */
	count?: number;
	kind: ItemKind;
	shown: boolean;
	flag?: "unresolved" | "not in the list";
	/** = setHidden(...) !== layout. */
	canToggle: boolean;
	/** Why the checkbox is disabled: the fixed reason or "At least one stays visible". */
	whyNot?: string;
	/** = moveItem(...) !== layout. */
	canUp: boolean;
	canDown: boolean;
	/** 1-based among movable items; absent when the item cannot be reordered (Status, tail, fixed). */
	position?: number;
	of?: number;
}

export interface PanelModel {
	/** `${view}|${scope}|${grouping}`. */
	id: string;
	title: string;
	noun: { one: string; many: string };
	items: PanelItem[];
	/** Status only: "The order follows the scene FileClass." */
	orderNote: string | null;
	isDefault: boolean;
	summary: LayoutSummary;
}

/** Results carry their `laid` for the panel actions (setHidden / moveItem) and collapse state. */
export interface LaidLanes {
	/** `lanes` filtered and in display order; `actRows` and `laneOf` unchanged. */
	grid: SwimlaneGrid;
	laid: Laid<SwimlaneLane>;
	panel: PanelModel;
	summary: LayoutSummary;
}

export interface LaidPlotgrid {
	/** `plotlines` filtered and in display order; scene rows and `has` unchanged. */
	model: PlotgridModel;
	laid: Laid<Link>;
	panel: PanelModel;
	summary: LayoutSummary;
}

export interface LaidGroups {
	/** Shown groups in display order; collapse state is on `laid.items[].collapsed`. */
	groups: Group[];
	laid: Laid<Group>;
	panel: PanelModel;
	summary: LayoutSummary;
}

export interface LaidBoard {
	columns: BoardColumn[];
	/** The layout step's result; pass it to `columnCaps` (one Laid for panel and menu). */
	laid: Laid<BoardColumn>;
	panel: PanelModel;
	summary: LayoutSummary;
}

/**
 * The Board header "…" menu. `canHide` false without `whyNotHide`: Hide is absent (fixed
 * column); with it: Hide is disabled and the reason goes in the title.
 */
export interface ColumnMenuCaps {
	canHide: boolean;
	whyNotHide?: string;
	canCollapse: boolean;
	collapsed: boolean;
	canMoveLeft: boolean;
	canMoveRight: boolean;
	showMove: boolean;
}

// ---------------------------------------------------------------------------
// Texts — the one owner of every layout text
// ---------------------------------------------------------------------------

const VIEW_TEXT: Readonly<Record<LayoutView, { button: string; title: string; one: string; many: string }>> = {
	board: { button: "Columns", title: "Board columns", one: "column", many: "columns" },
	timeline: { button: "Lanes", title: "Timeline lanes", one: "lane", many: "lanes" },
	plotgrid: { button: "Columns", title: "Plotgrid columns", one: "plotline column", many: "plotline columns" },
	plotlines: { button: "Groups", title: "Plotlines groups", one: "group", many: "groups" },
};

const LAST_VISIBLE = "At least one stays visible";
const ORDER_NOTE = "The order follows the scene FileClass.";
const FIXED_REASON = { none: "Keeps clearing a field by drag", new: "Keeps creating a group reachable" } as const;

export const PANEL_TEXT = {
	footer: "Display only. Your notes are not changed.",
	showAll: "Show all",
	resetLayout: "Reset layout",
	nothingToReset: "Nothing to reset",
	chipAction: "Show…",
	nothingToShow: "Nothing to show",
	/** The title of an end Up / Down button (aria-disabled, still focusable). */
	alreadyFirst: "Already first",
	alreadyLast: "Already last",
} as const;

/** The Board header "…" menu items (mockups C5a–c). */
export const MENU_TEXT = {
	hide: "Hide",
	collapse: "Collapse",
	expand: "Expand",
	moveLeft: "Move left",
	moveRight: "Move right",
} as const;

/** A disabled menu item cannot carry a reason line, so it goes in the title: "Hide (at least one stays visible)". */
export function disabledItemTitle(title: string, reason: string): string {
	return `${title} (${reason.charAt(0).toLowerCase()}${reason.slice(1)})`;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "outline · not in the list": a label with its flag, as the panel row draws it. */
const flagged = (label: string, flag: PanelItem["flag"]): string => (flag === undefined ? label : `${label} ${ROW_TEXT.flag(flag)}`);

/** Panel row texts (F10-2): the checkbox name, the flag, the move buttons' glyphs and names. */
export const ROW_TEXT = {
	name: (label: string, count: number | undefined, shown: boolean, flag?: PanelItem["flag"]): string =>
		[label, flag, count === undefined ? undefined : plural(count, "scene", "scenes"), shown ? "shown" : "hidden"]
			.filter((part) => part !== undefined).join(", "),
	flag: (flag: NonNullable<PanelItem["flag"]>): string => `· ${flag}`,
	moveUp: (label: string): string => `Move ${label} up`,
	moveDown: (label: string): string => `Move ${label} down`,
	up: "▲",
	down: "▼",
} as const;

/**
 * Per view: the line drawn when a stale layout hides every hideable item (with `PANEL_TEXT.showAll`,
 * SDD Error Handling, C7b), and the link after the "only in hidden …" note that opens the panel
 * (T1a, P2). The Board's chip carries `PANEL_TEXT.chipAction` instead; the Plotgrid has no note,
 * since its rows are never dropped (F5-4).
 */
export const LAYOUT_NOTE_TEXT: Readonly<Record<LayoutView, { allHidden: string; link: string | null }>> = {
	board: { allHidden: "No columns shown.", link: null },
	timeline: { allHidden: "No lanes shown.", link: "Lanes…" },
	plotgrid: { allHidden: "No plotline columns shown.", link: null },
	plotlines: { allHidden: "No groups shown.", link: "Groups…" },
};

/** The Board's own layout texts: header tools, the collapsed strip and the allHidden note (C1, C4a/b, C7b, P5). */
export const BOARD_TEXT = {
	collapse: (label: string): string => `Collapse ${label}`,
	options: (label: string): string => `Options for ${label}`,
	/** The strip's accessible name: "Draft, collapsed, 3 scenes. Expand"; a flag follows the label (P5). */
	strip: (label: string, scenes: number, flag?: PanelItem["flag"]): string =>
		`${flagged(label, flag)}, collapsed, ${plural(scenes, "scene", "scenes")}. Expand`,
	/** The strip's tooltip when its label carries a flag it has no room for (P5). */
	stripTitle: (label: string, flag: NonNullable<PanelItem["flag"]>): string => flagged(label, flag),
	/** Follows the column in a key move's announcement into a collapsed column (W3, C9). */
	collapsedMove: ", collapsed",
	collapseGlyph: "▾",
	expandGlyph: "▸",
	menuGlyph: "…",
} as const;

/** The bar button: "Columns · 2 hidden", accessible name "Columns, 2 hidden"; no count at 0. */
export function buttonText(view: LayoutView, hiddenCount: number): { text: string; label: string } {
	const base = VIEW_TEXT[view].button;
	if (hiddenCount <= 0) return { text: base, label: base };
	return { text: `${base} · ${hiddenCount} hidden`, label: `${base}, ${hiddenCount} hidden` };
}

/** The Board chip; null when the hidden columns hold no scene (F5-2). */
export function chipText(hiddenCount: number, hiddenScenes: number): string | null {
	if (hiddenScenes <= 0) return null;
	return `${plural(hiddenCount, "hidden column", "hidden columns")}, ${plural(hiddenScenes, "scene", "scenes")}`;
}

/** Between the note text and its link (T1a, P2); drawn by the renderer, not CSS, so the allHidden note gets none. */
export const NOTE_SEPARATOR = " · ";

/** The note above lanes or groups; null when no scene is shown nowhere. */
export function noteText(view: "timeline" | "plotlines", scenes: number): string | null {
	if (scenes <= 0) return null;
	const noun = view === "timeline" ? "lane" : "group";
	return `${plural(scenes, "scene", "scenes")} only in ${scenes === 1 ? `a hidden ${noun}` : `hidden ${noun}s`}`;
}

/** Live-region texts; emitters are AnvilView._announce and the interaction handler. */
export const ANNOUNCE = {
	hidden: (noun: string, label: string, scenes: number): string =>
		scenes > 0
			? `${capitalise(noun)} ${label} hidden, ${plural(scenes, "scene stays", "scenes stay")} in it`
			: `${capitalise(noun)} ${label} hidden`,
	shown: (noun: string, label: string): string => `${capitalise(noun)} ${label} shown`,
	moved: (label: string, position: number, of: number): string => `${label} moved to position ${position} of ${of}`,
	allShown: (nounMany: string): string => `All ${nounMany} shown`,
	reset: (): string => "Layout reset",
	collapsed: (label: string): string => `${label} collapsed`,
	expanded: (label: string): string => `${label} expanded`,
	dropped: (label: string): string => `Dropped in ${label}, collapsed`,
	lastVisible: (): string => LAST_VISIBLE,
} as const;

// ---------------------------------------------------------------------------
// Shared builders
// ---------------------------------------------------------------------------

/** Distinct scenes by path: a scene listed twice (e.g. [[Heist]] and [[Heist|H]]) counts once. */
function distinctScenes(scenes: readonly SceneRow[]): Set<string> {
	return new Set(scenes.map((s) => s.file.path));
}

/** A summary with a view's own count of scenes shown nowhere; stale hidden keys never count. */
function summaryOf<T>(laid: Laid<T>, hiddenScenes: number): LayoutSummary {
	return { hiddenCount: laid.items.filter((i) => i.hidden).length, hiddenScenes, allHidden: laid.allHidden };
}

/** Hidden items that exist now and the distinct scenes in them (the Board: one column per scene). */
export function summarise<T>(laid: Laid<T>, scenesOf: (i: LaidItem<T>) => readonly SceneRow[]): LayoutSummary {
	const hidden = laid.items.filter((i) => i.hidden);
	return summaryOf(laid, distinctScenes(hidden.flatMap((i) => [...scenesOf(i)])).size);
}

/** Distinct scenes (by path) whose every place is hidden; every scene has a place (neutral, unassigned). */
function scenesOnlyHidden(scenes: readonly SceneRow[], placesOf: (s: SceneRow) => readonly string[], hidden: ReadonlySet<string>): number {
	const only = scenes.filter((s) => {
		const places = placesOf(s);
		return places.every((k) => hidden.has(k));
	});
	return distinctScenes(only).size;
}

const hiddenKeysOf = <T>(laid: Laid<T>): Set<string> => new Set(laid.items.filter((i) => i.hidden).map((i) => i.key));
const shownItems = <T>(laid: Laid<T>): T[] => laid.items.filter((i) => !i.hidden).map((i) => i.item);
const unresolvedFlag = (unresolved: boolean): PanelItem["flag"] => (unresolved ? "unresolved" : undefined);
const noFixed = (): undefined => undefined;

interface PanelSpec<T> {
	view: LayoutView;
	scope: string;
	grouping: string;
	labelOf(item: T): string;
	/** Distinct scenes (by path) in the item; undefined = the row shows no count. */
	countOf(item: T): number | undefined;
	flagOf(item: T): PanelItem["flag"];
	fixedReason(item: T): string | undefined;
}

function toggleState<T>(laid: Laid<T>, layout: ViewLayout, i: LaidItem<T>, fixedReason: string | undefined) {
	const canToggle = setHidden(layout, laid, i.key, !i.hidden) !== layout;
	if (canToggle) return { canToggle };
	return { canToggle, whyNot: i.kind === "fixed" ? fixedReason : LAST_VISIBLE };
}

function moveState<T>(laid: Laid<T>, layout: ViewLayout, i: LaidItem<T>, movable: readonly string[]) {
	const canUp = moveItem(layout, laid, i.key, -1) !== layout;
	const canDown = moveItem(layout, laid, i.key, 1) !== layout;
	if (!laid.reorderable || i.kind !== "movable") return { canUp, canDown };
	// Counted over every movable item, hidden ones included, on purpose: the panel lists them
	// all and moveItem swaps through them, so "position 2 of 4" matches the rows the writer sees.
	return { canUp, canDown, position: movable.indexOf(i.key) + 1, of: movable.length };
}

function panelItem<T>(laid: Laid<T>, layout: ViewLayout, i: LaidItem<T>, spec: PanelSpec<T>, movable: readonly string[]): PanelItem {
	const flag = spec.flagOf(i.item);
	const count = spec.countOf(i.item);
	return {
		key: i.key,
		label: spec.labelOf(i.item),
		...(count === undefined ? {} : { count }),
		kind: i.kind,
		shown: !i.hidden,
		...(flag === undefined ? {} : { flag }),
		...toggleState(laid, layout, i, spec.fixedReason(i.item)),
		...moveState(laid, layout, i, movable),
	};
}

function panelModel<T>(laid: Laid<T>, layout: ViewLayout, spec: PanelSpec<T>, summary: LayoutSummary): PanelModel {
	const text = VIEW_TEXT[spec.view];
	const movable = laid.items.filter((i) => i.kind === "movable").map((i) => i.key);
	return {
		id: `${spec.view}|${spec.scope}|${spec.grouping}`,
		title: text.title,
		noun: { one: text.one, many: text.many },
		items: laid.items.map((i) => panelItem(laid, layout, i, spec, movable)),
		orderNote: laid.reorderable ? null : ORDER_NOTE,
		isDefault: isDefaultLayout(layout),
		summary,
	};
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

/** The only way to get a Board column's layout key: role unknown is `unknown:<key>` (ADR-4, W5). */
export function boardKey(column: BoardColumn): string {
	return column.role === "unknown" ? `unknown:${column.key}` : column.key;
}

/** A Board column's flag: "not in the list" (unknown stage) or "unresolved" (a link with no note). */
export function columnFlag(column: BoardColumn): PanelItem["flag"] {
	if (column.role === "unknown") return "not in the list";
	return column.unresolved === true ? "unresolved" : undefined;
}

function boardLaid(columns: readonly BoardColumn[], groupBy: BoardGroupBy, layout: ViewLayout): Laid<BoardColumn> {
	return applyLayout<BoardColumn>(
		{
			items: columns,
			keyOf: boardKey,
			kindOf: (c) => (c.role === "none" || c.role === "new" ? "fixed" : "movable"),
			reorderable: canReorder("board", groupBy),
			collapsible: (c) => c.role !== "new",
		},
		layout,
	);
}

function boardPanelSpec(groupBy: BoardGroupBy, scope: string): PanelSpec<BoardColumn> {
	return {
		view: "board",
		scope,
		grouping: groupBy,
		labelOf: (c) => (c.role === "new" ? `+ ${c.label}` : c.label),
		countOf: (c) => (c.role === "new" ? undefined : distinctScenes(c.scenes).size),
		flagOf: columnFlag,
		fixedReason: (c) => (c.role === "none" ? FIXED_REASON.none : c.role === "new" ? FIXED_REASON.new : undefined),
	};
}

/**
 * Lays the Board's columns out. Every column stays in the array (hidden ones flagged), so
 * "+ New act", the New chapter prompt and the empty-state check see all of them (ADR-1).
 */
export function boardLayout(columns: BoardColumn[], groupBy: BoardGroupBy, layout: ViewLayout, scope: string): LaidBoard {
	const laid = boardLaid(columns, groupBy, layout);
	const summary = summarise(laid, (i) => i.item.scenes);
	return {
		columns: laid.items.map((i) => ({ ...i.item, hidden: i.hidden, collapsed: i.collapsed })),
		laid,
		panel: panelModel(laid, layout, boardPanelSpec(groupBy, scope), summary),
		summary,
	};
}

const NO_CAPS: ColumnMenuCaps = {
	canHide: false, canCollapse: false, collapsed: false, canMoveLeft: false, canMoveRight: false, showMove: false,
};

/**
 * The header "…" menu for one column (key from `boardKey`, laid from `boardLayout`); moves skip
 * hidden neighbours (F11-1). Hide is absent for a fixed or an already hidden column.
 */
export function columnCaps(laid: Laid<BoardColumn>, key: string, layout: ViewLayout): ColumnMenuCaps {
	const item = laid.items.find((i) => i.key === key);
	if (item === undefined) return { ...NO_CAPS };
	const canHide = setHidden(layout, laid, key, true) !== layout;
	const hideAbsent = canHide || item.kind === "fixed" || item.hidden;
	const showMove = laid.reorderable && item.kind === "movable";
	return {
		canHide,
		...(hideAbsent ? {} : { whyNotHide: LAST_VISIBLE }),
		canCollapse: item.collapsible,
		collapsed: item.collapsed,
		canMoveLeft: showMove && moveItem(layout, laid, key, -1, true) !== layout,
		canMoveRight: showMove && moveItem(layout, laid, key, 1, true) !== layout,
		showMove,
	};
}

// ---------------------------------------------------------------------------
// Timeline lanes
// ---------------------------------------------------------------------------

/**
 * Lays the swimlane lanes out under the swimlane key (ADR-4): `neutral` is a tail item;
 * lanes never collapse (LAYOUT_FIELDS stores no `collapsed` for lanes). The note counts
 * distinct scenes whose lanes are all hidden (W7).
 */
export function laneLayout(grid: SwimlaneGrid, key: SwimlaneKey, layout: ViewLayout, scope: string): LaidLanes {
	const laid = applyLayout<SwimlaneLane>(
		{
			items: grid.lanes,
			keyOf: (l) => l.key,
			kindOf: (l) => (l.key === "neutral" ? "tail" : "movable"),
			reorderable: canReorder("timeline", key),
			collapsible: () => false,
		},
		layout,
	);
	const scenes = grid.actRows.flatMap((r) => r.scenes);
	const summary = summaryOf(laid, scenesOnlyHidden(scenes, grid.laneOf, hiddenKeysOf(laid)));
	const spec: PanelSpec<SwimlaneLane> = {
		view: "timeline", scope, grouping: key,
		labelOf: (l) => l.label, countOf: (l) => l.count,
		flagOf: (l) => unresolvedFlag(l.kind === "unresolved"), fixedReason: noFixed,
	};
	return { grid: { ...grid, lanes: shownItems(laid) }, laid, panel: panelModel(laid, layout, spec, summary), summary };
}

// ---------------------------------------------------------------------------
// Plotgrid
// ---------------------------------------------------------------------------

/** The Plotgrid column key: `plotline:<name>`, or `unresolved:<name>` when `path === ""` (ADR-4). */
function plotgridKey(p: Link): string {
	return p.path === "" ? `unresolved:${p.name}` : `plotline:${p.name}`;
}

/** Distinct scenes (by path) in a Plotgrid column. */
function plotgridCount(model: PlotgridModel, p: Link): number {
	return distinctScenes(model.scenes.filter((_, i) => model.has(i, p))).size;
}

/**
 * Lays the Plotgrid's plotline columns out; scene rows are never dropped, so no scene is
 * shown nowhere and `hiddenScenes` is not computed (F5-4). No collapse in the Plotgrid.
 */
export function plotgridLayout(model: PlotgridModel, layout: ViewLayout, scope: string): LaidPlotgrid {
	const laid = applyLayout<Link>(
		{
			items: model.plotlines,
			keyOf: plotgridKey,
			kindOf: () => "movable",
			reorderable: canReorder("plotgrid", "plotlines"),
			collapsible: () => false,
		},
		layout,
	);
	const summary = summaryOf(laid, 0);
	const spec: PanelSpec<Link> = {
		view: "plotgrid", scope, grouping: "plotlines",
		labelOf: (p) => p.name, countOf: (p) => plotgridCount(model, p),
		flagOf: (p) => unresolvedFlag(p.path === ""), fixedReason: noFixed,
	};
	return { model: { ...model, plotlines: shownItems(laid) }, laid, panel: panelModel(laid, layout, spec, summary), summary };
}

// ---------------------------------------------------------------------------
// Plotlines groups
// ---------------------------------------------------------------------------

/** The group keys each scene sits in. */
function groupsByScene(groups: readonly Group[]): (s: SceneRow) => string[] {
	const byPath = new Map<string, string[]>();
	for (const g of groups) {
		for (const s of g.scenes) byPath.set(s.file.path, [...(byPath.get(s.file.path) ?? []), g.key]);
	}
	return (s) => byPath.get(s.file.path) ?? [];
}

/**
 * Lays the Plotlines groups out: `unassigned` is a tail item; a collapsed group stays drawn
 * and is not hidden (F4-11). The note counts distinct scenes whose groups are all hidden.
 */
export function groupLayout(groups: Group[], layout: ViewLayout, scope: string): LaidGroups {
	const laid = applyLayout<Group>(
		{
			items: groups,
			keyOf: (g) => g.key,
			kindOf: (g) => (g.kind === "unassigned" ? "tail" : "movable"),
			reorderable: canReorder("plotlines", "groups"),
		},
		layout,
	);
	const scenes = groups.flatMap((g) => g.scenes);
	const summary = summaryOf(laid, scenesOnlyHidden(scenes, groupsByScene(groups), hiddenKeysOf(laid)));
	const spec: PanelSpec<Group> = {
		view: "plotlines", scope, grouping: "groups",
		labelOf: (g) => g.label, countOf: (g) => distinctScenes(g.scenes).size,
		flagOf: (g) => unresolvedFlag(g.kind === "unresolved"), fixedReason: noFixed,
	};
	return { groups: shownItems(laid), laid, panel: panelModel(laid, layout, spec, summary), summary };
}

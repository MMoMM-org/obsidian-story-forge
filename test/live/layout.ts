/**
 * The view layouts in the live run (spec 021 T6.2, #147): the bar buttons, the layout panel (a
 * popover on desktop, a bottom sheet on the phone), the Board's chip and collapsed strips, the
 * notes above lanes and groups, where focus is, and what a layout action may write (data.json
 * only, F9-1). The probes are DOM snippets evaluated over CDP (page.ts); they are unit-tested in
 * jsdom against the DOM `openLayoutPanel` and `renderKanban` draw (test/live-unit/layout.test.ts).
 *
 * The keys are trusted CDP key events: the panel is not a PopoverSuggest, but a synthetic
 * `dispatchEvent` would still skip the browser's own Tab and Space handling (focus moves, a
 * checkbox toggles on Space up) that F10-1 is about.
 */
import fs from "node:fs";
import path from "node:path";
import type { StoredLayout, LayoutView } from "workspace/viewLayout";
import { PLUGIN_ID } from "./config";
import type { Snapshot, SnapshotDiff } from "./disk";
import { PAUSE } from "./driver";
import { SEL, type Pilot } from "./flows";
import { KB, type Rect } from "./kanban";
import { lit, snippet } from "./page";

/** `v` as the inside of a double-quoted CSS attribute value. */
const attr = (v: string): string => v.replace(/["\\]/g, "\\$&");

/** Each view's bar in the Anvil header (spec 021 F1-1, F1-2). */
const BAR: Readonly<Record<LayoutView, string>> = {
	board: ".sf-ws-kbbar",
	timeline: ".sf-ws-tlbar",
	plotgrid: ".sf-ws-pgbar",
	plotlines: ".sf-ws-plbar",
};

const PANEL = `${SEL.anvil} .sf-lp`;
const row = (key: string): string => `${PANEL} .sf-lp-row[data-key="${attr(key)}"]`;

export const LP = {
	bar: (view: LayoutView): string => `${SEL.anvil} ${BAR[view]}`,
	/** "Columns", "Lanes", "Groups", with " · N hidden" (F5-1). */
	button: (view: LayoutView): string => `${SEL.anvil} ${BAR[view]} button.sf-ws-layout-btn`,
	panel: PANEL,
	sheet: `${PANEL}.sf-lp--sheet`,
	scrim: `${SEL.anvil} .sf-lp-scrim`,
	row,
	check: (key: string): string => `${row(key)} input.sf-lp-check`,
	/** The checkbox's label: on the phone its `::before` is the 44 px tap cell (F10-4). */
	rowText: (key: string): string => `${row(key)} label.sf-lp-text`,
	showAll: `${PANEL} button.sf-lp-show-all`,
	reset: `${PANEL} button.sf-lp-reset`,
	chip: `${KB.board} button.sf-kb-hidden-chip`,
	strip: (key: string): string => `${KB.board} button.sf-kb-col--collapsed[data-sf-col-key="${attr(key)}"]`,
	chevron: (key: string): string => `${KB.column(key)}:not(.sf-kb-col--collapsed) .sf-kb-col-head .sf-kb-col-tool--collapse`,
	menu: (key: string): string => `${KB.column(key)}:not(.sf-kb-col--collapsed) .sf-kb-col-head .sf-kb-col-tool--menu`,
	/** "1 scene only in a hidden lane · Lanes…" and the allHidden notes (T1a, P2, C7b). */
	note: `${SEL.anvil} .sf-lp-note`,
	tab: (layout: "timeline" | "plotlines" | "kanban" | "plotgrid"): string => `${SEL.anvil} .sf-ws-mode[data-ws-layout="${layout}"]`,
	tlMode: (mode: "rail" | "swimlane"): string => `${SEL.anvil} .sf-ws-tlbar [data-ws-tlmode="${mode}"]`,
	tlKeyLabel: `${SEL.anvil} .sf-ws-tlbar .sf-ws-tlkey-label`,
	tlKeySelect: `${SEL.anvil} .sf-ws-tlbar select.sf-ws-tlkey-select`,
	laneHead: `${SEL.anvil} .sf-sw-grid .sf-sw-lanehead`,
} as const;

// --- the bar button and the panel ---------------------------------------------------------

export interface LayoutButtonView {
	readonly text: string;
	/** The accessible name: "Columns, 1 hidden". */
	readonly label: string | null;
	readonly expanded: boolean;
	readonly visible: boolean;
}

/** `view`'s layout button, or null when its bar draws none (the Timeline in Rail mode, T1b). */
export function layoutButtonProbe(view: LayoutView): string {
	return snippet(`
const b = __all(${lit(LP.button(view))})[0];
if (!b) return null;
return { text: __text(b), label: b.getAttribute("aria-label"), expanded: b.getAttribute("aria-expanded") === "true", visible: __visible(b) };`);
}

export interface PanelRowView {
	readonly key: string;
	readonly label: string;
	/** "· unresolved", "· not in the list", or null. */
	readonly flag: string | null;
	/** The count cell's text ("" for "+ New"). */
	readonly count: string;
	readonly checked: boolean;
	readonly disabled: boolean;
	/** Drawn as hidden (`sf-lp-row--hidden`). */
	readonly hidden: boolean;
	/** The checkbox's accessible name: "outline, 3 scenes, hidden" (F10-2). */
	readonly name: string | null;
	/** The row has ▲/▼. */
	readonly moves: boolean;
}

export interface PanelView {
	readonly title: string;
	readonly orderNote: string | null;
	/** The phone's bottom sheet (`sf-lp--sheet`). */
	readonly sheet: boolean;
	readonly scrim: boolean;
	readonly rows: readonly PanelRowView[];
	readonly footer: string;
	/** The focused panel control: its row key ("" for the footer) and which control; null outside. */
	readonly focus: { readonly key: string; readonly control: string } | null;
}

/** The open layout panel, or null. */
export function panelProbe(): string {
	return snippet(`
const p = __all(${lit(LP.panel)}).find(__visible);
if (!p) return null;
const doc = p.ownerDocument;
const active = doc.activeElement;
const control = active && p.contains(active) ? active.getAttribute("data-sf-lp-control") : null;
const note = p.querySelector(".sf-lp-order-note");
return {
	title: __text(p.querySelector(".sf-lp-title")),
	orderNote: note ? __text(note) : null,
	sheet: p.classList.contains("sf-lp--sheet"),
	scrim: __all(${lit(LP.scrim)}).some(__visible),
	rows: Array.from(p.querySelectorAll(".sf-lp-row")).map((r) => {
		const check = r.querySelector("input.sf-lp-check");
		const flag = r.querySelector(".sf-lp-flag");
		return {
			key: r.getAttribute("data-key"),
			label: __text(r.querySelector(".sf-lp-label")),
			flag: flag ? __text(flag) : null,
			count: __text(r.querySelector(".sf-lp-count")),
			checked: !!check && check.checked,
			disabled: !!check && check.disabled,
			hidden: r.classList.contains("sf-lp-row--hidden"),
			name: check ? check.getAttribute("aria-label") : null,
			moves: !!r.querySelector(".sf-lp-up, .sf-lp-down"),
		};
	}),
	footer: __text(p.querySelector(".sf-lp-footer")),
	focus: control === null ? null : { key: active.closest(".sf-lp-row")?.getAttribute("data-key") ?? "", control },
};`);
}

export interface FocusView {
	readonly tag: string;
	readonly cls: string;
	readonly label: string | null;
	readonly text: string;
	/** The panel row key, else the Board column key, of the focused element; null when neither. */
	readonly key: string | null;
	readonly inPanel: boolean;
	/** Whether the focused element matches `sel`. */
	readonly matches: boolean;
}

/**
 * The focused element of the focused document (`document.activeElement`), for the asserts and for
 * the log where the spec sets no rule (the chevron, the strip, the settings Reset row).
 */
export function focusProbe(sel = ""): string {
	return snippet(`
const doc = __docs().find((d) => d.hasFocus()) ?? document;
const el = doc.activeElement;
if (!el || el === doc.body) return null;
const key = el.closest(".sf-lp-row")?.getAttribute("data-key") ?? el.closest("[data-sf-col-key]")?.getAttribute("data-sf-col-key") ?? null;
return {
	tag: el.tagName.toLowerCase(),
	cls: typeof el.className === "string" ? el.className : "",
	label: el.getAttribute("aria-label"),
	text: __text(el).slice(0, 80),
	key,
	inPanel: !!el.closest(".sf-lp"),
	matches: ${lit(sel)} !== "" && el.matches(${lit(sel)}),
};`);
}

/** Where the open popover sits against its bar button, the Anvil leaf and the window. */
export interface PanelPlacement {
	readonly button: Rect;
	readonly panel: Rect;
	readonly leaf: Rect;
	readonly viewport: { readonly width: number; readonly height: number };
}

export function panelPlacementProbe(view: LayoutView): string {
	return snippet(`
const p = __find(${lit(LP.panel)});
const b = __find(${lit(LP.button(view))});
const leaf = __find(${lit(SEL.anvil)});
if (!p || !b || !leaf) return null;
const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
const win = p.ownerDocument.defaultView;
return { button: rect(b), panel: rect(p), leaf: rect(leaf), viewport: { width: win.innerWidth, height: win.innerHeight } };`);
}

/** placeFixed's gap between the button and the panel (src/workspace/placeFixed.ts). */
const PANEL_GAP = 2;

/**
 * Whether the popover sits directly under its button, left-aligned with it or moved left only as
 * far as the window demands, and inside the Anvil leaf (ADR-3). Pure. The leaf is the containing
 * block of fixed descendants in Obsidian: a missed origin shift puts the panel off the button by
 * the leaf's offset.
 */
export function panelPlacementProblems(p: PanelPlacement, tolerance = 4): string[] {
	const { button, panel, leaf } = p;
	const out: string[] = [];
	const under = button.top + button.height + PANEL_GAP;
	if (Math.abs(panel.top - under) > tolerance) out.push(`panel top ${panel.top} px is not under the button (${under} px)`);
	const left = Math.max(0, Math.min(button.left, p.viewport.width - panel.width));
	if (Math.abs(panel.left - left) > tolerance) out.push(`panel left ${panel.left} px, not ${left} px`);
	const inside = panel.left >= leaf.left - tolerance && panel.top >= leaf.top - tolerance
		&& panel.left + panel.width <= leaf.left + leaf.width + tolerance && panel.top + panel.height <= leaf.top + leaf.height + tolerance;
	if (!inside) {
		const box = (r: Rect): string => `(${r.left}, ${r.top}, ${r.width}x${r.height})`;
		out.push(`panel ${box(panel)} is not inside the leaf ${box(leaf)}`);
	}
	return out;
}

/**
 * The open sheet against the Anvil leaf and the window (P9, mockup C10b). The sheet is
 * `position: fixed`, and Obsidian's leaf is the containing block of fixed descendants, so its
 * `left`, `right` and `bottom: 0` are the leaf's edges: on the phone the leaf ends above the navbar.
 */
export interface SheetPlacement {
	readonly panel: Rect;
	readonly leaf: Rect;
	readonly viewport: { readonly width: number; readonly height: number };
}

export function sheetPlacementProbe(): string {
	return snippet(`
const p = __find(${lit(LP.sheet)});
const leaf = __find(${lit(SEL.anvil)});
if (!p || !leaf) return null;
const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
const win = p.ownerDocument.defaultView;
return { panel: rect(p), leaf: rect(leaf), viewport: { width: win.innerWidth, height: win.innerHeight } };`);
}

/**
 * Whether the sheet spans the leaf's width on the leaf's bottom edge, and is at most 70 % of the
 * window high (styles.css: `max-height: 70vh`, a viewport unit). Pure.
 */
export function sheetPlacementProblems(p: SheetPlacement, tolerance = 2): string[] {
	const { panel, leaf, viewport } = p;
	const out: string[] = [];
	if (Math.abs(panel.left - leaf.left) > tolerance || Math.abs(panel.width - leaf.width) > tolerance) {
		out.push(`sheet is ${panel.width} px wide at ${panel.left} px, not the leaf's ${leaf.width} px at ${leaf.left} px`);
	}
	const bottom = panel.top + panel.height;
	const leafBottom = leaf.top + leaf.height;
	if (Math.abs(bottom - leafBottom) > tolerance) out.push(`sheet bottom ${bottom} px is not the leaf bottom ${leafBottom} px`);
	const cap = Math.round(viewport.height * 0.7);
	if (panel.height > cap + tolerance) out.push(`sheet is ${panel.height} px high, over 70 % of the ${viewport.height} px window (${cap} px)`);
	return out;
}

// --- the Board: chip, strips; the notes ---------------------------------------------------

export interface ChipView {
	readonly text: string;
	readonly action: string;
	/** `data-sf-col-key` of the element before and after the chip. */
	readonly prevKey: string | null;
	readonly nextKey: string | null;
}

/** The Board's hidden-columns chip (F5-2) and its neighbours, or null when none is drawn. */
export function chipProbe(): string {
	return snippet(`
const c = __find(${lit(LP.chip)});
if (!c) return null;
return {
	text: __text(c.querySelector(".sf-kb-hidden-chip-text")),
	action: __text(c.querySelector(".sf-kb-hidden-chip-action")),
	prevKey: c.previousElementSibling?.getAttribute("data-sf-col-key") ?? null,
	nextKey: c.nextElementSibling?.getAttribute("data-sf-col-key") ?? null,
};`);
}

export interface StripView {
	readonly label: string;
	readonly count: string;
	/** "done, collapsed, 1 scene. Expand". */
	readonly name: string | null;
	readonly expanded: boolean;
}

/** Column `key` drawn as a collapsed strip (F7-1), or null when it is not one. */
export function stripProbe(key: string): string {
	return snippet(`
const s = __find(${lit(LP.strip(key))});
if (!s) return null;
return {
	label: __text(s.querySelector(".sf-kb-col-label")),
	count: __text(s.querySelector(".sf-kb-col-count")),
	name: s.getAttribute("aria-label"),
	expanded: s.getAttribute("aria-expanded") === "true",
};`);
}

/** The visible layout notes in the Anvil ("1 scene only in a hidden lane · Lanes…"). */
export function layoutNotesProbe(): string {
	return snippet(`return __all(${lit(LP.note)}).filter(__visible).map(__text);`);
}

// --- touch sizes (phone) ------------------------------------------------------------------

export interface SizedTarget {
	readonly what: string;
	readonly width: number;
	readonly height: number;
}

/** Targets smaller than `min` px either way (F10-4: 44 px). Pure. */
export function touchSizeProblems(targets: readonly SizedTarget[], min = 44): string[] {
	return targets
		.filter((t) => t.width < min || t.height < min)
		.map((t) => `${t.what} is ${Number(t.width.toFixed(1))}x${Number(t.height.toFixed(1))} px, under ${min}`);
}

/** The sheet's touch targets as measured, and what a tap lands on inside each row's checkbox cell. */
export interface SheetTouch {
	readonly targets: readonly SizedTarget[];
	/**
	 * Per row: what `elementFromPoint` finds 4 px inside the row's left edge and 40 px in (the ends
	 * of the 44 px cell, outside the 24 px checkbox): "check", "label" (its ::before) or "other".
	 */
	readonly cells: readonly { readonly key: string; readonly near: string; readonly far: string }[];
}

/** Rows (height), ▲/▼, Show all and Reset layout of the open sheet, plus the checkbox cells' hit test. */
export function sheetTouchProbe(): string {
	return snippet(`
const p = __find(${lit(LP.sheet)});
if (!p) return null;
const doc = p.ownerDocument;
const size = (what, el) => { const r = el.getBoundingClientRect(); return { what, width: r.width, height: r.height }; };
const targets = [];
const cells = [];
for (const r of p.querySelectorAll(".sf-lp-row")) {
	const key = r.getAttribute("data-key");
	targets.push(size("row " + key, r));
	for (const b of r.querySelectorAll("button.sf-lp-up, button.sf-lp-down")) targets.push(size((b.getAttribute("aria-label") ?? "move") + "", b));
	const box = r.getBoundingClientRect();
	const what = (x) => {
		const at = doc.elementFromPoint(box.left + x, box.top + box.height / 2);
		if (!at || !r.contains(at)) return "other";
		return at.matches("input.sf-lp-check") ? "check" : at.closest("label.sf-lp-text") ? "label" : "other";
	};
	cells.push({ key, near: what(4), far: what(40) });
}
for (const b of p.querySelectorAll("button.sf-lp-show-all, button.sf-lp-reset")) targets.push(size(__text(b), b));
return { targets, cells };`);
}

export interface ToolTouch {
	readonly what: string;
	readonly width: number;
	readonly height: number;
	readonly opacity: string;
	/** `elementFromPoint` 4 px outside the button's left edge hits the button (the ::before hit area). */
	readonly hitOutside: boolean;
}

/** The chevron and "…" of column `key`'s header, as a finger meets them (F10-5, F11-2). */
export function toolTouchProbe(key: string): string {
	return snippet(`
const out = [];
for (const sel of [${lit(LP.chevron(key))}, ${lit(LP.menu(key))}]) {
	const b = __find(sel);
	if (!b) return null;
	const r = b.getBoundingClientRect();
	const at = b.ownerDocument.elementFromPoint(r.left - 4, r.top + r.height / 2);
	out.push({ what: b.getAttribute("aria-label"), width: r.width, height: r.height, opacity: getComputedStyle(b).opacity, hitOutside: at === b });
}
return out;`);
}

export interface TapPoint {
	/** The element's centre in the main window's viewport, after it was scrolled into view. */
	readonly x: number;
	readonly y: number;
	/** The centre is inside the window: a tap outside it reaches nothing. */
	readonly inView: boolean;
	/** `elementFromPoint` at the centre is the element or inside it (nothing covers it). */
	readonly hits: boolean;
	/** What is at the centre (`tag.class`), for the failure log; null when not in view. */
	readonly hit: string | null;
}

/**
 * Where a finger tap on `sel` lands. `flows.centreOf` measures without scrolling: at 390 px a
 * column header further right sits outside the window, and a synthesised tap there hits nothing.
 */
export function tapPointProbe(sel: string): string {
	return snippet(`
const el = __find(${lit(sel)});
if (!el || el.ownerDocument !== document) return null;
el.scrollIntoView({ block: "nearest", inline: "nearest" });
const r = el.getBoundingClientRect();
const x = r.left + r.width / 2, y = r.top + r.height / 2;
const inView = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
const at = inView ? document.elementFromPoint(x, y) : null;
const hit = at ? at.tagName.toLowerCase() + (at.getAttribute("class") ? "." + at.getAttribute("class").trim().split(" ").filter(Boolean).join(".") : "") : null;
return { x, y, inView, hits: !!at && el.contains(at), hit };`);
}

export interface BarWrap {
	readonly flexWrap: string;
	/** Distinct rows the bar's visible children sit on (by their top, 2 px apart). */
	readonly rows: number;
	/** The bar's content is wider than the bar. */
	readonly overflows: boolean;
	readonly right: number;
	readonly viewportWidth: number;
}

/** How `view`'s bar lays out its controls at the current width (F10-5). Live only: needs layout. */
export function barWrapProbe(view: LayoutView): string {
	return snippet(`
const bar = __find(${lit(LP.bar(view))});
if (!bar) return null;
const tops = Array.from(bar.children).filter(__visible).map((c) => Math.round(c.getBoundingClientRect().top));
const rows = tops.filter((t, i) => tops.findIndex((u) => Math.abs(u - t) <= 2) === i).length;
const r = bar.getBoundingClientRect();
return { flexWrap: getComputedStyle(bar).flexWrap, rows, overflows: bar.scrollWidth > bar.clientWidth + 1, right: r.right, viewportWidth: bar.ownerDocument.defaultView.innerWidth };`);
}

// --- Settings › View layouts (F12, S1) ---------------------------------------------------

/** The settings row the probe marks: Obsidian's settings rows carry no id of their own (the capture needs a selector). */
export const SETTINGS_ROW = '[data-sf-live="reset-row"]';

export interface SettingsRowView {
	readonly desc: string;
	readonly buttons: readonly string[];
	/** The heading of the SettingGroup holding the row. */
	readonly heading: string | null;
}

const settingsRow = (name: string): string =>
	`const row = __all(".setting-item").find((r) => __text(r.querySelector(".setting-item-name")) === ${lit(name)});`;

/** The settings row named `name` (marked as `SETTINGS_ROW`), or null. */
export function settingsRowProbe(name: string): string {
	return snippet(`${settingsRow(name)}
if (!row) return null;
row.setAttribute("data-sf-live", "reset-row");
// SettingGroup's DOM (since 1.11): .setting-group > .setting-item-heading + .setting-items > rows.
const head = row.closest(".setting-group")?.querySelector(":scope > .setting-item-heading .setting-item-name");
return { desc: __text(row.querySelector(".setting-item-description")), buttons: Array.from(row.querySelectorAll("button")).map(__text), heading: head ? __text(head) : null };`);
}

/** The focused element of the marked row's window (Settings is its own window on desktop 1.15), for the log. */
export function settingsRowFocusProbe(): string {
	return snippet(`
const row = __find(${lit(SETTINGS_ROW)});
const el = row ? row.ownerDocument.activeElement : null;
return el ? { tag: el.tagName.toLowerCase(), text: __text(el), inRow: !!row && row.contains(el) } : null;`);
}

/**
 * A stamp on the settings row named `name`, set on first sight: the same element keeps it (also
 * when the row renames itself to its confirm step); a row the tab drew again gets a new one.
 */
export function settingsRowStampProbe(name: string): string {
	return snippet(`${settingsRow(name)}
if (!row) return null;
let stamp = row.getAttribute("data-sf-live-stamp");
if (!stamp) {
	globalThis.__sfLiveStamp = (globalThis.__sfLiveStamp ?? 0) + 1;
	stamp = String(globalThis.__sfLiveStamp);
	row.setAttribute("data-sf-live-stamp", stamp);
}
return stamp;`);
}

export interface StampReading {
	readonly at: number;
	readonly stamp: string | null;
}

/**
 * The stamp that has held for `quietMs` up to the last reading (two readings at least), or null;
 * and how often the stamp changed (each change is a redraw of the row).
 */
export function settledStamp(readings: readonly StampReading[], quietMs: number): { stamp: string | null; redraws: number } {
	const seen = readings.map((r) => r.stamp).filter((st): st is string => st !== null);
	const redraws = seen.filter((st, i) => i > 0 && st !== seen[i - 1]).length;
	const last = readings.at(-1);
	if (last?.stamp == null) return { stamp: null, redraws };
	let from = readings.length - 1;
	while (from > 0 && readings[from - 1]?.stamp === last.stamp) from--;
	const held = from < readings.length - 1 && last.at - (readings[from]?.at ?? last.at) >= quietMs;
	return { stamp: held ? last.stamp : null, redraws };
}

/** Wait until the settings row `name` stops being drawn again (Settings › Story Forge redraws once its summaries load); its stamp. */
export async function untilSettingsRowSettled(p: Pilot, name: string, quietMs = 500, timeoutMs = 10_000): Promise<string> {
	const start = Date.now();
	const readings: StampReading[] = [];
	while (Date.now() - start < timeoutMs) {
		readings.push({ at: Date.now() - start, stamp: await p.driver.eval<string | null>(settingsRowStampProbe(name)) });
		const { stamp, redraws } = settledStamp(readings, quietMs);
		if (stamp !== null) {
			p.driver.log.line(`[live] settings row "${name}" settled after ${readings.at(-1)?.at ?? 0} ms, ${redraws === 0 ? "no redraw" : `redrawn ${redraws}x`} after opening`);
			return stamp;
		}
		await PAUSE(100);
	}
	throw new Error(`the settings row "${name}" did not settle in ${timeoutMs} ms: ${JSON.stringify(readings)}`);
}

/** Fail, and log, when the settings row `name` is no longer the element stamped `stamp` (the tab drew it again). */
export async function expectSameSettingsRow(p: Pilot, name: string, stamp: string, after: string): Promise<void> {
	const now = await p.driver.eval<string | null>(settingsRowStampProbe(name));
	if (now === stamp) return;
	p.driver.log.line(`[live] settings row redrawn after ${after}: stamp ${stamp} -> ${String(now)}`);
	throw new Error(`the settings row "${name}" was drawn again after ${after} (stamp ${stamp} -> ${String(now)}): the step was lost`);
}

/** Click `button` in the settings row named `name` (a synthetic click: the row may be in the Settings window). */
export async function pressSettingsButton(p: Pilot, name: string, button: string): Promise<void> {
	const ok = await p.driver.run<boolean>(`${settingsRow(name)}
const b = row ? Array.from(row.querySelectorAll("button")).find((x) => __text(x) === ${lit(button)}) : null;
if (!b) return false;
b.click();
return true;`);
	if (!ok) throw new Error(`no "${button}" in the settings row "${name}"`);
	p.driver.log.line(`[live] settings: ${button}`);
}

// --- what a layout action may write (F9-1) ------------------------------------------------

const PLUGIN_DIR = (vaultDir: string): string => path.join(vaultDir, ".obsidian", "plugins", PLUGIN_ID);

/** Every file in Story Forge's plugin folder of `vaultDir`, by name (data.json, the undo journal, …). */
export function snapshotPluginDir(vaultDir: string): Snapshot {
	const dir = PLUGIN_DIR(vaultDir);
	const out = new Map<string, Buffer>();
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile()) out.set(e.name, fs.readFileSync(path.join(dir, e.name)));
	return out;
}

/**
 * What keeps a layout action from being display only (F9-1): any note or FileClass written (the
 * vault diff, `.obsidian/` excluded), any plugin file but data.json written, or data.json not
 * written at all (the layout was not saved). Pure.
 */
export function layoutOnlyProblems(vault: SnapshotDiff, plugin: SnapshotDiff): string[] {
	const out = [
		...vault.changed.map((p) => `vault: changed ${p}`),
		...vault.added.map((p) => `vault: added ${p}`),
		...vault.removed.map((p) => `vault: removed ${p}`),
		...plugin.changed.filter((p) => p !== "data.json").map((p) => `plugin dir: changed ${p}`),
		...plugin.added.map((p) => `plugin dir: added ${p}`),
		...plugin.removed.map((p) => `plugin dir: removed ${p}`),
	];
	if (!plugin.changed.includes("data.json")) out.push("data.json did not change");
	return out;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** data.json's stored layout of (view, scope, grouping), or null when none is stored. Pure. */
export function storedLayout(data: unknown, view: LayoutView, scope: string, grouping: string): StoredLayout | null {
	let at: unknown = isRecord(data) ? data["settings"] : undefined;
	for (const k of ["viewLayouts", view, scope, grouping]) at = isRecord(at) ? at[k] : undefined;
	return isRecord(at) ? (at as StoredLayout) : null;
}

/** The temp vault's data.json, parsed. */
export function readPluginData(vaultDir: string): unknown {
	return JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR(vaultDir), "data.json"), "utf8"));
}

// --- input --------------------------------------------------------------------------------

export type LayoutKey = "Tab" | "Space";

/** The `Input.dispatchKeyEvent` params of one Tab or Space press. Space carries its text, as a real key does. */
export function layoutKeyEvents(key: LayoutKey): Record<string, unknown>[] {
	if (key === "Tab") {
		const base = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
		return [{ type: "rawKeyDown", ...base }, { type: "keyUp", ...base }];
	}
	const base = { key: " ", code: "Space", windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };
	return [{ type: "keyDown", ...base, text: " ", unmodifiedText: " " }, { type: "keyUp", ...base }];
}

/** Not `flows.pressKey`: its `Key` is the popover keys (arrows, Enter, Escape); Tab and Space live here so flows.ts stays as the spec 017 tests use it. */
export async function pressLayoutKey(p: Pilot, key: LayoutKey): Promise<void> {
	await p.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
	for (const e of layoutKeyEvents(key)) await p.cdp.send("Input.dispatchKeyEvent", e);
	await PAUSE(200);
	p.driver.log.line(`[live] key ${key}`);
}

/** A finger tap at viewport point (x, y) of the main window (pointerType "touch"). */
export async function touchTapAt(p: Pilot, x: number, y: number, what: string): Promise<void> {
	await p.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
	await p.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
	await p.cdp.send("Input.synthesizeTapGesture", { x, y, gestureSourceType: "touch" });
	await PAUSE(400);
	p.driver.log.line(`[live] touch tap at (${Math.round(x)}, ${Math.round(y)}): ${what}`);
}

/** A finger tap on `sel` once it is scrolled into view and nothing covers its centre (`tapPointProbe`). */
export async function touchTapInView(p: Pilot, sel: string, what: string): Promise<void> {
	const at = await p.driver.until<TapPoint | null>(tapPointProbe(sel), (v) => v !== null && v.inView && v.hits, `${what} in view, uncovered`);
	if (at === null) throw new Error(`nothing to tap: ${sel}`);
	await touchTapAt(p, at.x, at.y, what);
}

/** Choose `value` in a native select (its list is drawn by the OS): the value set, one `change`. */
export async function chooseOption(p: Pilot, sel: string, value: string): Promise<void> {
	const ok = await p.driver.run<boolean>(`
const s = __find(${lit(sel)});
if (!s || !Array.from(s.options).some((o) => o.value === ${lit(value)})) return false;
s.focus();
s.value = ${lit(value)};
s.dispatchEvent(new (s.ownerDocument.defaultView.Event)("change", { bubbles: true }));
return true;`);
	if (!ok) throw new Error(`${sel} offers no "${value}"`);
	p.driver.log.line(`[live] chose ${value} in ${sel}`);
}

/** Give `sel` the keyboard focus (as a Tab would land on it); true when it holds it. */
export async function focusOn(p: Pilot, sel: string): Promise<boolean> {
	return p.driver.run<boolean>(`
const el = __find(${lit(sel)});
if (!el) return false;
el.focus();
return el.ownerDocument.activeElement === el;`);
}

/** Log where focus is, prefixed with `after` (the spec sets no rule there; the log records it). */
export async function logFocus(p: Pilot, after: string): Promise<FocusView | null> {
	const f = await p.driver.eval<FocusView | null>(focusProbe());
	p.driver.log.line(`[live] focus after ${after}: ${JSON.stringify(f)}`);
	return f;
}

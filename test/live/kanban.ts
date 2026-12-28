/**
 * The Anvil Board's scene cards in the live run (spec 018 T3.3, #33): what a card draws, what the
 * scene's frontmatter says it should draw, the `+N` list, the subtitle's box, and the editor pane a
 * click lands in. The probes are DOM snippets evaluated over CDP (page.ts); they are unit-tested in
 * jsdom against the DOM `renderKanban` draws (test/live-unit/kanban.test.ts).
 *
 * The expectation side reads Obsidian's own parse of the scene — `frontmatter` and
 * `frontmatterLinks` from the metadata cache, links resolved by `getFirstLinkpathDest` — not Story
 * Forge's scene mapper, and turns it into a card by the PRD's rules (F1–F3): subtitle when set,
 * POV first, the other characters in stored order without the POV or repeats, at most three pills,
 * the rest as `+N`, the location when set; a name is a link exactly when its note exists. Under
 * a grouping (spec 019 K7) the card leaves out the field its column names: the POV pill under POV,
 * the location line under Location.
 *
 * Spec 019 (Group by, #4) adds the Board bar, the columns by `data-sf-col-key`, and a real
 * pointer drag (trusted CDP mouse events, the path a writer's mouse takes through the
 * InteractionHandler).
 */
import type { BoardGroupBy } from "workspace/boardGrouping";
import type { Driver } from "./driver";
import { PAUSE } from "./driver";
import { replaceOnce } from "./fixtures";
import { SEL, type Pilot } from "./flows";
import { lit, snippet } from "./page";

/** The pills a card shows at most, POV included (PRD F2). */
export const PILL_CAP = 3;
export const UNRESOLVED_NAME_TITLE = "No note with this name yet";

/** `v` as the inside of a double-quoted CSS attribute value. */
const attr = (v: string): string => v.replace(/["\\]/g, "\\$&");

const BOARD = `${SEL.anvil} .sf-kb-board`;
const column = (key: string): string => `${BOARD} .sf-kb-col[data-sf-col-key="${attr(key)}"]`;

export const KB = {
	board: BOARD,
	/** The Board bar (spec 019 G1): "Group by" and its dropdown. */
	bar: `${SEL.anvil} .sf-ws-kbbar`,
	barLabel: `${SEL.anvil} .sf-ws-kbbar .sf-ws-kbbar-label`,
	groupSelect: `${SEL.anvil} .sf-ws-kbbar select.sf-ws-kbkey-select`,
	/** A column by its stable key (`act:1`, `pov:Mara Stoneway`, `new`, `none`; ADR-2). */
	column,
	columnBody: (key: string): string => `${column(key)} .sf-kb-col-body`,
	/** `path`'s card, only when it sits in the column `key`. */
	cardIn: (key: string, path: string): string => `${column(key)} .sf-kb-card[data-sf-card-path="${attr(path)}"]`,
	/** The Anvil's aria-live region: what a key move announces. */
	live: `${SEL.anvil} .sf-ws-live`,
	card: (path: string): string => `${SEL.anvil} .sf-kb-card[data-sf-card-path="${path}"]`,
	more: (path: string): string => `${SEL.anvil} .sf-kb-card[data-sf-card-path="${path}"] .sf-kb-card-more`,
	/** The name of the pill on `path`'s card that links to `target`. */
	pillName: (path: string, target: string): string =>
		`${SEL.anvil} .sf-kb-card[data-sf-card-path="${path}"] .sf-kb-pill-name[data-sf-link="${target}"]`,
	moreList: `${SEL.anvil} .sf-kb-more-list`,
	moreItem: `${SEL.anvil} .sf-kb-more-list .sf-kb-more-item`,
	/** The Anvil's editor pane on `path`: where every drill and card-body click lands. */
	inspected: (path: string): string => `${SEL.anvil} [data-sf-ed-path="${path}"]`,
	anyInspected: `${SEL.anvil} [data-sf-ed-path]`,
	paneClose: `${SEL.anvil} [data-sf-ed-tool="close"]`,
} as const;

// --- what a card draws --------------------------------------------------------------------

export interface PillView {
	/** The faint `POV: ` key, or null. */
	readonly key: string | null;
	readonly name: string;
	/** `data-sf-link` of the name: null when unresolved. */
	readonly link: string | null;
	readonly unresolved: boolean;
	readonly title: string | null;
}

export interface CardView {
	readonly path: string;
	readonly title: string;
	readonly subtitle: string | null;
	/** The subtitle's tooltip (its full text). */
	readonly subtitleTitle: string | null;
	readonly pills: readonly PillView[];
	/** `+N`, or null. */
	readonly more: string | null;
	readonly location: { readonly text: string; readonly link: string | null; readonly title: string | null } | null;
}

/** Every Board card in the Anvil, keyed by its scene path. */
export function boardCardsProbe(): string {
	return snippet(`
const leaf = __find(${lit(SEL.anvil)});
if (!leaf) return null;
const out = {};
for (const card of leaf.querySelectorAll(".sf-kb-card[data-sf-card-path]")) {
	const path = card.getAttribute("data-sf-card-path");
	const sub = card.querySelector(":scope > .sf-kb-card-subtitle");
	const loc = card.querySelector(":scope > .sf-kb-card-loc");
	const more = card.querySelector(":scope > .sf-kb-card-pills > .sf-kb-card-more");
	out[path] = {
		path,
		title: __text(card.querySelector(":scope > .sf-kb-card-title")),
		subtitle: sub ? __text(sub) : null,
		subtitleTitle: sub ? sub.getAttribute("title") : null,
		pills: Array.from(card.querySelectorAll(":scope > .sf-kb-card-pills > .sf-kb-pill")).map((p) => {
			const key = p.querySelector(".sf-kb-pill-key");
			const name = p.querySelector(".sf-kb-pill-name");
			return {
				key: key ? key.textContent : null,
				name: __text(name),
				link: name?.getAttribute("data-sf-link") ?? null,
				unresolved: p.classList.contains("sf-kb-pill--unresolved"),
				title: p.getAttribute("title"),
			};
		}),
		more: more ? __text(more) : null,
		location: loc ? { text: __text(loc), link: loc.getAttribute("data-sf-link"), title: loc.getAttribute("title") } : null,
	};
}
return out;`);
}

export async function boardCards(d: Driver): Promise<Record<string, CardView>> {
	const cards = await d.until<Record<string, CardView> | null>(boardCardsProbe(), (v) => v !== null && Object.keys(v).length > 0, "the Board's cards");
	return cards ?? {};
}

// --- what a card should draw, from Obsidian's parse of the scene ---------------------------

export interface SceneLinkFact {
	/** `frontmatterLinks[].key`: `pov`, `pov.0`, `characters.1`, `location`, … */
	readonly key: string;
	readonly link: string;
	readonly displayText: string | null;
	/** The note Obsidian resolves the link to, or null. */
	readonly dest: string | null;
	readonly destBasename: string | null;
}

export interface SceneFacts {
	readonly path: string;
	readonly basename: string;
	readonly title: unknown;
	readonly subtitle: unknown;
	readonly links: readonly SceneLinkFact[];
}

export function sceneFactsProbe(paths: readonly string[]): string {
	return `(() => {
const out = {};
for (const path of ${lit(paths)}) {
	const f = app.vault.getAbstractFileByPath(path);
	const c = f ? app.metadataCache.getFileCache(f) : null;
	if (!f || !c) { out[path] = null; continue; }
	const fm = c.frontmatter ?? {};
	out[path] = {
		path,
		basename: f.basename,
		title: fm.title ?? null,
		subtitle: fm.subtitle ?? null,
		links: (c.frontmatterLinks ?? []).map((l) => {
			const dest = app.metadataCache.getFirstLinkpathDest(l.link, path);
			return { key: l.key, link: l.link, displayText: l.displayText ?? null, dest: dest ? dest.path : null, destBasename: dest ? dest.basename : null };
		}),
	};
}
return out;
})()`;
}

export async function sceneFacts(d: Driver, paths: readonly string[]): Promise<Record<string, SceneFacts>> {
	const facts = await d.until<Record<string, SceneFacts | null>>(sceneFactsProbe(paths), (v) => paths.every((p) => v[p] !== null && v[p] !== undefined), "the metadata cache of every scene");
	return facts as Record<string, SceneFacts>;
}

/** A name as a card should draw it: its text and the note it links to ("" = no note). */
export interface NameShape {
	readonly text: string;
	readonly path: string;
}

/** The comparable content of a card: the drawn one (`cardShape`) and the expected one (`expectedCard`). */
export interface CardShape {
	readonly title: string;
	readonly subtitle: string | null;
	readonly pov: NameShape | null;
	readonly others: readonly NameShape[];
	readonly more: number;
	readonly location: NameShape | null;
}

const fieldOf = (key: string): string => key.replace(/\.\d+$/, "");

function nameOf(l: SceneLinkFact): NameShape {
	const label = l.displayText !== null && l.displayText !== l.link ? l.displayText : null;
	return { text: label ?? l.destBasename ?? l.link, path: l.dest ?? "" };
}

const sameName = (a: NameShape, b: NameShape): boolean => (a.path !== "" || b.path !== "" ? a.path === b.path : a.text === b.text);

/**
 * What the card of `facts` should show (PRD F1–F3) on a Board grouped by `groupBy`. Pure.
 * Under `pov` the POV pill goes and its place goes to the others (spec 019 K7a); under
 * `location` the location line goes (K7b).
 */
export function expectedCard(facts: SceneFacts, groupBy: BoardGroupBy = "status", cap = PILL_CAP): CardShape {
	const linksOf = (field: string): NameShape[] => facts.links.filter((l) => fieldOf(l.key) === field).map(nameOf);
	const povs = linksOf("pov");
	const scenePov = povs.find((p) => p.path !== "") ?? povs[0] ?? null;
	const others: NameShape[] = [];
	for (const c of linksOf("characters")) {
		if (scenePov !== null && sameName(c, scenePov)) continue;
		if (others.some((o) => sameName(o, c))) continue;
		others.push(c);
	}
	const pov = groupBy === "pov" ? null : scenePov;
	const room = Math.max(0, cap - (pov === null ? 0 : 1));
	const subtitle = typeof facts.subtitle === "string" ? facts.subtitle.trim() : "";
	const title = typeof facts.title === "string" && facts.title !== "" ? facts.title : facts.basename;
	return {
		title,
		subtitle: subtitle === "" ? null : subtitle,
		pov,
		others: others.slice(0, room),
		more: Math.max(0, others.length - room),
		location: groupBy === "location" ? null : linksOf("location")[0] ?? null,
	};
}

/**
 * The comparable content of a drawn card, or a list of what is malformed: a POV key anywhere but on
 * the first pill, a resolved name without a link, an unresolved one without the muted look and tooltip.
 */
export function cardShape(v: CardView): { shape: CardShape; problems: string[] } {
	const problems: string[] = [];
	const asName = (text: string, link: string | null, unresolved: boolean, title: string | null, what: string): NameShape => {
		if (link === null && (!unresolved || title !== UNRESOLVED_NAME_TITLE)) problems.push(`${what} "${text}" has no link but is not drawn as unresolved`);
		if (link !== null && unresolved) problems.push(`${what} "${text}" is a link but drawn as unresolved`);
		return { text, path: link ?? "" };
	};
	const [first, ...rest] = v.pills;
	const povPill = first?.key === "POV: " ? first : null;
	for (const p of povPill === null ? v.pills : rest) if (p.key !== null) problems.push(`pill "${p.name}" carries a key "${p.key}" but is not the first`);
	const more = v.more === null ? 0 : Number(/^\+(\d+)$/.exec(v.more)?.[1] ?? NaN);
	if (Number.isNaN(more)) problems.push(`+N reads "${v.more}"`);
	if (v.subtitle !== null && v.subtitleTitle !== v.subtitle) problems.push(`the subtitle's tooltip is "${v.subtitleTitle}", not its text`);
	const loc = v.location;
	return {
		shape: {
			title: v.title,
			subtitle: v.subtitle,
			pov: povPill === null ? null : asName(povPill.name, povPill.link, povPill.unresolved, povPill.title, "POV"),
			others: (povPill === null ? v.pills : rest).map((p) => asName(p.name, p.link, p.unresolved, p.title, "pill")),
			more,
			location: loc === null ? null : asName(loc.text, loc.link, loc.link === null, loc.title, "location"),
		},
		problems,
	};
}

// --- the Board, the +N list, the editor pane ----------------------------------------------

/** Open the Anvil on its Board tab and wait for its cards. */
export async function openBoard(d: Driver): Promise<void> {
	await d.command("story-forge:open-anvil");
	await d.click(`${SEL.anvil} .sf-ws-mode[data-ws-layout="kanban"]`);
	await d.untilVisible(`${KB.board} .sf-kb-card`, undefined, 20_000);
}

export interface MoreItemView {
	readonly text: string;
	readonly link: string | null;
	readonly unresolved: boolean;
	readonly title: string | null;
}

/** The open `+N` list's names, or null when no list is open. */
export function moreListProbe(): string {
	return snippet(`
const list = __find(${lit(KB.moreList)});
if (!list) return null;
return Array.from(list.querySelectorAll(".sf-kb-more-item")).map((it) => ({
	text: __text(it),
	link: it.getAttribute("data-sf-link"),
	unresolved: it.classList.contains("sf-kb-more-item--unresolved"),
	title: it.getAttribute("title"),
}));`);
}

export async function moreList(d: Driver): Promise<MoreItemView[] | null> {
	return d.eval<MoreItemView[] | null>(moreListProbe());
}

/** A viewport rectangle (CSS px), as `getBoundingClientRect` gives it. */
export interface Rect {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** Where the open `+N` list sits against its `+N` and the window. */
export interface MorePlacement {
	readonly anchor: Rect;
	readonly list: Rect;
	readonly viewportWidth: number;
}

/** The open list's and `path`'s `+N` viewport rects, or null when either is missing. */
export function morePlacementProbe(path: string): string {
	return snippet(`
const list = __find(${lit(KB.moreList)});
const more = __find(${lit(KB.more(path))});
if (!list || !more) return null;
const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
return { anchor: rect(more), list: rect(list), viewportWidth: list.ownerDocument.defaultView.innerWidth };`);
}

/**
 * Whether the list sits directly under `+N` or directly above it, left-aligned with it or
 * moved left only as far as the window demands (ADR-5). Pure. A containing block between
 * the list and the viewport (a `contain` ancestor) would shift it by that block's origin.
 */
export function listPlacementProblems(p: MorePlacement, tolerance = 12): string[] {
	const { anchor, list } = p;
	const out: string[] = [];
	const under = anchor.top + anchor.height;
	const listBottom = list.top + list.height;
	if (Math.abs(list.top - under) > tolerance && Math.abs(anchor.top - listBottom) > tolerance) {
		out.push(`list top ${list.top} px is neither under +N (${under} px) nor above it (${anchor.top} px)`);
	}
	const left = Math.max(0, Math.min(anchor.left, p.viewportWidth - list.width));
	if (Math.abs(list.left - left) > tolerance) out.push(`list left ${list.left} px, not ${left} px`);
	return out;
}

export interface ClampBox {
	readonly height: number;
	readonly scrollHeight: number;
	readonly lineHeight: number;
}

/** The rendered subtitle box of `path`'s card (CSS px). */
export async function subtitleBox(d: Driver, path: string): Promise<ClampBox | null> {
	return d.run<ClampBox | null>(`
const el = __find(${lit(`${KB.card(path)} .sf-kb-card-subtitle`)});
if (!el) return null;
const cs = getComputedStyle(el);
const fontSize = parseFloat(cs.fontSize);
const lineHeight = cs.lineHeight === "normal" ? fontSize * 1.2 : parseFloat(cs.lineHeight);
return { height: el.getBoundingClientRect().height, scrollHeight: el.scrollHeight, lineHeight };`);
}

/** Whether a box shows exactly two lines of its text and hides the rest. Pure. */
export function clampProblems(box: ClampBox, lines = 2, tolerance = 2): string[] {
	const out: string[] = [];
	const want = box.lineHeight * lines;
	if (Math.abs(box.height - want) > tolerance) out.push(`height ${box.height.toFixed(1)} px, not ${lines} × ${box.lineHeight.toFixed(1)} = ${want.toFixed(1)} px`);
	if (box.scrollHeight <= box.height + box.lineHeight / 2) out.push(`nothing is clamped: scrollHeight ${box.scrollHeight} px for a ${box.height.toFixed(1)} px box`);
	return out;
}

/** Wait until the Anvil's editor pane shows `path`. */
export async function untilInspected(d: Driver, path: string): Promise<void> {
	await d.untilVisible(KB.inspected(path), undefined, 10_000);
	d.log.line(`[live] inspecting ${path}`);
}

/** Close the Anvil's editor pane when one is open, so the Board shows in full again. */
export async function closePane(d: Driver): Promise<void> {
	const open = await d.run<boolean>(`return !!__find(${lit(KB.anyInspected)});`);
	if (!open) return;
	await d.click(KB.paneClose);
	await d.untilGone(KB.anyInspected);
	await PAUSE(250);
}

/** The files open in Markdown leaves: a drill opens none, an "open" adds one. */
export async function openMarkdownPaths(d: Driver): Promise<string[]> {
	return d.eval<string[]>(`app.workspace.getLeavesOfType("markdown").map((l) => l.view?.file?.path ?? "").filter((p) => p !== "").sort()`);
}

/** How a name looks and whether a pointer reaches it at its centre (phone: names are text). */
export interface NameHit {
	readonly pointerEvents: string;
	readonly color: string;
	readonly linkColor: string;
	/** What `elementFromPoint` finds at the name's centre: the name itself, or which ancestor. */
	readonly hit: "name" | "card" | "other";
}

export async function nameHit(d: Driver, sel: string): Promise<NameHit | null> {
	return d.run<NameHit | null>(`
const el = __find(${lit(sel)});
if (!el) return null;
const r = el.getBoundingClientRect();
const at = el.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
const card = el.closest(".sf-kb-card");
const probe = el.ownerDocument.createElement("a");
probe.className = "internal-link";
el.ownerDocument.body.appendChild(probe);
const linkColor = getComputedStyle(probe).color;
probe.remove();
return {
	pointerEvents: getComputedStyle(el).pointerEvents,
	color: getComputedStyle(el).color,
	linkColor,
	hit: at === el ? "name" : at && card && card.contains(at) ? "card" : "other",
};`);
}

/** Scroll `sel` into the middle of its scroller (before a screenshot of it). */
export async function scrollIntoView(d: Driver, sel: string): Promise<void> {
	await d.run(`__find(${lit(sel)})?.scrollIntoView({ block: "center", inline: "center" }); return true;`);
	await PAUSE(200);
}

/** Record the `pointerType` of every pointerdown from here on (did a tap arrive as touch?). */
export async function recordPointerTypes(d: Driver): Promise<void> {
	await d.eval(`(() => {
window.__sfPointerTypes = [];
if (!window.__sfPointerRecorder) {
	window.__sfPointerRecorder = (e) => window.__sfPointerTypes.push(e.pointerType);
	document.addEventListener("pointerdown", window.__sfPointerRecorder, true);
}
return true;
})()`);
}

export async function recordedPointerTypes(d: Driver): Promise<string[]> {
	return d.eval<string[]>("window.__sfPointerTypes ?? []");
}

// --- spec 019: the Board bar, the columns, a real drag -----------------------------------

/** One Board column as drawn, in board order. */
export interface ColumnView {
	readonly key: string;
	/** The header text in full: "Act 1 · The Failing Light", "+ New act", "No POV". */
	readonly label: string;
	/** The count in the header; null for "New …", which has none. */
	readonly count: number | null;
	/** "unknown": a status not in the stage list (`data-sf-col-unknown`, spec 020): not a drop target. */
	readonly role: "value" | "unknown" | "new" | "none";
	/** A muted name: a value with no note (an unresolved POV or location). */
	readonly unresolved: boolean;
	/** The drop hint ("Drop a scene here", "Drop here to clear the POV"), or null. */
	readonly hint: string | null;
	/** The cards in the column, each with the column its `data-sf-card-col` names. */
	readonly cards: readonly { readonly path: string; readonly col: string }[];
}

/** The Board's columns in order, or null when the Anvil shows no board. */
export function boardColumnsProbe(): string {
	return snippet(`
const board = __find(${lit(KB.board)});
if (!board) return null;
return Array.from(board.querySelectorAll(":scope > .sf-kb-col[data-sf-col-key]")).map((col) => {
	const label = col.querySelector(".sf-kb-col-label");
	const count = col.querySelector(".sf-kb-col-count");
	const hint = col.querySelector(".sf-kb-col-hint");
	return {
		key: col.getAttribute("data-sf-col-key"),
		label: __text(label),
		count: count ? Number(__text(count)) : null,
		role: col.classList.contains("sf-kb-col--new") ? "new" : col.classList.contains("sf-kb-col--neutral") ? "none" : col.hasAttribute("data-sf-col-unknown") ? "unknown" : "value",
		unresolved: !!label && label.classList.contains("sf-kb-col-label--unresolved"),
		hint: hint ? __text(hint) : null,
		cards: Array.from(col.querySelectorAll(".sf-kb-card[data-sf-card-path]")).map((c) => ({ path: c.getAttribute("data-sf-card-path"), col: c.getAttribute("data-sf-card-col") })),
	};
});`);
}

/** Wait until the Board's columns satisfy `accept`; returns them. */
export async function untilColumns(d: Driver, accept: (cols: readonly ColumnView[]) => boolean, what: string, timeoutMs = 15_000): Promise<ColumnView[]> {
	const cols = await d.until<ColumnView[] | null>(boardColumnsProbe(), (v) => v !== null && accept(v), what, timeoutMs);
	return cols ?? [];
}

/** The Board bar as a writer meets it: shown or not, the dropdown's value and options, its name. */
export interface BarView {
	readonly visible: boolean;
	readonly value: string | null;
	readonly options: readonly { readonly value: string; readonly text: string }[];
	/** The text of the element `aria-labelledby` points to: the dropdown's accessible name. */
	readonly name: string | null;
}

export async function boardBar(d: Driver): Promise<BarView> {
	return d.run<BarView>(`
const bar = __all(${lit(KB.bar)})[0];
const sel = bar?.querySelector("select.sf-ws-kbkey-select");
const by = sel?.getAttribute("aria-labelledby");
const named = by ? sel.ownerDocument.getElementById(by) : null;
return {
	visible: __visible(bar),
	value: sel ? sel.value : null,
	options: sel ? Array.from(sel.options).map((o) => ({ value: o.value, text: o.textContent })) : [],
	name: named ? __text(named) : null,
};`);
}

/**
 * Choose `groupBy` in the Board bar's dropdown and wait for its columns. The dropdown is native:
 * its open list is drawn by the OS, out of CDP's reach, so the choice is made the way the list
 * makes it — the value set, then one `change` event — and the board's redraw is the proof.
 */
export async function chooseGroupBy(d: Driver, groupBy: BoardGroupBy): Promise<ColumnView[]> {
	const ok = await d.run<boolean>(`
const sel = __find(${lit(KB.groupSelect)});
if (!sel) return false;
sel.focus();
sel.value = ${lit(groupBy)};
sel.dispatchEvent(new (sel.ownerDocument.defaultView.Event)("change", { bubbles: true }));
return sel.value === ${lit(groupBy)};`);
	if (!ok) throw new Error(`the Board bar has no "${groupBy}" option`);
	d.log.line(`[live] group by ${groupBy}`);
	return untilColumns(d, (cols) => cols.some((c) => c.key.startsWith(`${groupBy}:`)), `the Board grouped by ${groupBy}`);
}

export interface Point {
	readonly x: number;
	readonly y: number;
}

/** The pointer's path from `from` to `to` in `n` even steps, ending on `to`. Pure. */
export function dragSteps(from: Point, to: Point, n: number): Point[] {
	if (!(n >= 1)) throw new Error("a drag needs at least one step");
	return Array.from({ length: n }, (_, i) => ({ x: from.x + ((to.x - from.x) * (i + 1)) / n, y: from.y + ((to.y - from.y) * (i + 1)) / n }));
}

/**
 * A point on `path`'s card that starts a drag: inside the card and on no name (a press on a
 * `[data-sf-link]` drills instead, AC-F8.3). Tries the meta row, then the card's padding.
 */
function grabPointProbe(path: string): string {
	return snippet(`
const card = __find(${lit(KB.card(path))});
if (!card) return null;
const doc = card.ownerDocument;
const r = card.getBoundingClientRect();
const meta = card.querySelector(".sf-kb-card-meta")?.getBoundingClientRect();
const tries = [];
if (meta) tries.push([meta.left + meta.width * 0.75, meta.top + meta.height / 2], [meta.right - 4, meta.top + meta.height / 2]);
tries.push([r.left + 4, r.top + r.height / 2], [r.right - 4, r.bottom - 4], [r.left + 4, r.top + 4]);
for (const [x, y] of tries) {
	const at = doc.elementFromPoint(x, y);
	if (at && card.contains(at) && !at.closest("[data-sf-link]")) return { x, y };
}
return null;`);
}

/** Where a drop lands in column `key`: low in its body (after its cards), else its centre. */
function dropPointProbe(key: string): string {
	return snippet(`
const col = __find(${lit(KB.column(key))});
if (!col) return null;
const doc = col.ownerDocument;
const r = col.getBoundingClientRect();
const tries = [[r.left + r.width / 2, r.bottom - 10], [r.left + r.width / 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + 12]];
for (const [x, y] of tries) {
	if (x < 0 || y < 0 || x > doc.defaultView.innerWidth || y > doc.defaultView.innerHeight) continue;
	const at = doc.elementFromPoint(x, y);
	if (at && col.contains(at) && !at.closest(".sf-kb-card")) return { x, y };
}
for (const [x, y] of tries) {
	const at = doc.elementFromPoint(x, y);
	if (at && col.contains(at)) return { x, y };
}
return null;`);
}

/** A drag in progress: the pointer is down over the target column. */
export interface Drag {
	release(): Promise<void>;
}

/**
 * Press on `path`'s card and move the mouse, in steps, over the column `toKey` (trusted CDP
 * mouse events: the InteractionHandler sees real pointerdown/pointermove). The drag stays armed
 * until `release()`, so the outlined column (P7) can be checked and captured.
 */
export async function startDrag(p: Pilot, path: string, toKey: string): Promise<Drag> {
	const d = p.driver;
	await d.run(`__find(${lit(KB.column(toKey))})?.scrollIntoView({ block: "nearest", inline: "nearest" }); return true;`);
	await PAUSE(200);
	const from = await d.until<Point | null>(grabPointProbe(path), (v) => v !== null, `a point to grab ${path}'s card by`, 5_000);
	const to = await d.until<Point | null>(dropPointProbe(toKey), (v) => v !== null, `a point in column ${toKey}`, 5_000);
	if (from === null || to === null) throw new Error(`cannot drag ${path} to ${toKey}`);
	await p.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
	const mouse = { button: "left", clickCount: 1 };
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y });
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, buttons: 1, ...mouse });
	for (const at of dragSteps(from, to, 12)) {
		await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y, button: "left", buttons: 1 });
		await PAUSE(30);
	}
	await PAUSE(300);
	d.log.line(`[live] dragging ${path} over ${toKey}`);
	return {
		release: async (): Promise<void> => {
			await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, buttons: 0, ...mouse });
			await PAUSE(400);
			d.log.line(`[live] dropped ${path} on ${toKey}`);
		},
	};
}

export async function dragCard(p: Pilot, path: string, toKey: string): Promise<void> {
	await (await startDrag(p, path, toKey)).release();
}

/** The keys of the columns outlined as the drop target right now (P7). */
export async function outlinedColumns(d: Driver): Promise<string[]> {
	return d.run<string[]>(`return __all(${lit(`${KB.board} .sf-kb-col.sf-kb-col--over`)}).map((c) => c.getAttribute("data-sf-col-key"));`);
}

/** Focus `path`'s card (a Tab stop) as Tab would; true when it holds the focus. */
export async function focusCard(d: Driver, path: string): Promise<boolean> {
	return d.run<boolean>(`
const card = __find(${lit(KB.card(path))});
if (!card) return false;
card.scrollIntoView({ block: "nearest", inline: "nearest" });
card.focus();
return card.ownerDocument.activeElement === card;`);
}

/** What the Anvil's aria-live region says now ("" when nothing). */
export async function announcement(d: Driver): Promise<string> {
	return d.run<string>(`return __text(__all(${lit(KB.live)})[0]);`);
}

/** The keys of the columns marked as refusing the drop right now: a column not in the stage list (spec 020 P5, M3b). */
export async function refusedColumns(d: Driver): Promise<string[]> {
	return d.run<string[]>(`return __all(${lit(`${KB.board} .sf-kb-col.sf-kb-col--refuse`)}).map((c) => c.getAttribute("data-sf-col-key"));`);
}

// --- spec 020: the stage list from the scene FileClass -------------------------------------

/** The scene FileClass the test vault ships (generated from schema/scene.json). */
export const SCENE_FILECLASS = "00 Meta/FileClasses/fc-scene.md";

/** The `status` field's values in the shipped fc-scene.md, verbatim. */
const SHIPPED_STATUS_VALUES =
	'      valuesList:\n        "1": idea\n        "2": outline\n        "3": draft\n        "4": revised\n        "5": done\n        "6": final\n';

/**
 * `text` (the shipped fc-scene.md) with the `status` field's values replaced by `stages`, in
 * order. Pure; throws when the shipped values are not there exactly once. Only ever applied to the
 * temp vault's copy through Obsidian (the generated file in the repo is never a fixture).
 */
export function fileClassWithStages(text: string, stages: readonly string[]): string {
	if (stages.length === 0) throw new Error("a stage list needs at least one stage");
	const values = stages.map((s, i) => `        "${i + 1}": ${s}\n`).join("");
	return replaceOnce(text, [[SHIPPED_STATUS_VALUES, `      valuesList:\n${values}`]], SCENE_FILECLASS);
}

/**
 * Replace `rel`'s text through Obsidian (`vault.modify`), as a writer's edit lands: the metadata
 * cache sees it and Story Forge's FileClass source re-reads it.
 */
export async function writeThroughVault(d: Driver, rel: string, text: string): Promise<void> {
	const ok = await d.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(rel)});
if (!f) return false;
await app.vault.modify(f, ${lit(text)});
return true;
})()`);
	if (!ok) throw new Error(`cannot write ${rel} through the vault`);
	d.log.line(`[live] wrote ${rel} through the vault`);
}

/** Settings › Story Forge › Scene stages as a writer reads it (M7a, M7d). */
export interface SceneStagesView {
	/** The heading of the SettingGroup holding the Stages row, or null. */
	readonly heading: string | null;
	/** The badges of the Stages row, in order, with whether each is marked not in the list. */
	readonly stages: readonly { readonly text: string; readonly unknown: boolean }[];
	/** The source line(s). */
	readonly source: readonly string[];
	readonly buttons: readonly string[];
	/** The dropdown of "Counts as written from": its value and options. */
	readonly writtenFrom: { readonly value: string; readonly options: readonly string[] } | null;
	/** Every fallback note under the dropdown: more than one means they stack across redraws. */
	readonly fallbacks: readonly string[];
}

const WRITTEN_FROM_NAME = "Counts as written from";

export function sceneStagesProbe(): string {
	return snippet(`
const badges = __find(".sf-ss-stages");
const row = badges ? badges.closest(".setting-item") : null;
if (!row) return null;
// SettingGroup's DOM (since 1.11): .setting-group > .setting-item-heading + .setting-items > rows.
const head = row.closest(".setting-group")?.querySelector(":scope > .setting-item-heading .setting-item-name");
const heading = head ? __text(head) : null;
const doc = row.ownerDocument;
const wf = Array.from(doc.querySelectorAll(".setting-item")).find((r) => __text(r.querySelector(".setting-item-name")) === ${lit(WRITTEN_FROM_NAME)});
const sel = wf ? wf.querySelector("select") : null;
return {
	heading,
	stages: Array.from(badges.querySelectorAll(".sf-tl-st")).map((b) => ({ text: (b.firstChild?.textContent ?? "").trim(), unknown: b.classList.contains("sf-st--unknown") })),
	source: Array.from(row.querySelectorAll(".sf-ss-source")).map(__text),
	buttons: Array.from(row.querySelectorAll("button")).map(__text),
	writtenFrom: sel ? { value: sel.value, options: Array.from(sel.options).map((o) => o.value) } : null,
	fallbacks: wf ? Array.from(wf.querySelectorAll(".sf-ss-fallback")).map(__text) : [],
};`);
}

/** Open Settings › Story Forge on its root page, where the Scene stages group is, and read it. */
export async function openSceneStages(d: Driver, accept: (v: SceneStagesView) => boolean = () => true, what = "the Scene stages group"): Promise<SceneStagesView> {
	await d.eval(`(() => { app.setting.open(); app.setting.openTabById("story-forge"); return true; })()`);
	const view = await d.until<SceneStagesView | null>(sceneStagesProbe(), (v) => v !== null && accept(v), what);
	if (view === null) throw new Error("Settings › Story Forge shows no Scene stages group");
	await d.run(`__find(".sf-ss-stages")?.closest(".setting-item")?.scrollIntoView({ block: "start" }); return true;`);
	await PAUSE(200);
	return view;
}

/**
 * Choose `stage` in "Counts as written from". The dropdown is native (its open list is drawn by
 * the OS): the value is set and one `change` dispatched, as `chooseGroupBy` does.
 */
export async function chooseWrittenFrom(d: Driver, stage: string): Promise<void> {
	const ok = await d.run<boolean>(`
const wf = __all(".setting-item").find((r) => __text(r.querySelector(".setting-item-name")) === ${lit(WRITTEN_FROM_NAME)});
const sel = wf ? wf.querySelector("select") : null;
if (!sel || !Array.from(sel.options).some((o) => o.value === ${lit(stage)})) return false;
sel.value = ${lit(stage)};
sel.dispatchEvent(new (sel.ownerDocument.defaultView.Event)("change", { bubbles: true }));
return true;`);
	if (!ok) throw new Error(`"${WRITTEN_FROM_NAME}" offers no "${stage}"`);
	d.log.line(`[live] counts as written from ${stage}`);
}

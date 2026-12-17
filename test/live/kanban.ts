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
 * the rest as `+N`, the location when set; a name is a link exactly when its note exists.
 */
import type { Driver } from "./driver";
import { PAUSE } from "./driver";
import { SEL } from "./flows";
import { lit, snippet } from "./page";

/** The pills a card shows at most, POV included (PRD F2). */
export const PILL_CAP = 3;
export const UNRESOLVED_NAME_TITLE = "No note with this name yet";

export const KB = {
	board: `${SEL.anvil} .sf-kb-board`,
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

/** What the card of `facts` should show (PRD F1–F3). Pure. */
export function expectedCard(facts: SceneFacts, cap = PILL_CAP): CardShape {
	const linksOf = (field: string): NameShape[] => facts.links.filter((l) => fieldOf(l.key) === field).map(nameOf);
	const povs = linksOf("pov");
	const pov = povs.find((p) => p.path !== "") ?? povs[0] ?? null;
	const others: NameShape[] = [];
	for (const c of linksOf("characters")) {
		if (pov !== null && sameName(c, pov)) continue;
		if (others.some((o) => sameName(o, c))) continue;
		others.push(c);
	}
	const room = Math.max(0, cap - (pov === null ? 0 : 1));
	const subtitle = typeof facts.subtitle === "string" ? facts.subtitle.trim() : "";
	const title = typeof facts.title === "string" && facts.title !== "" ? facts.title : facts.basename;
	return {
		title,
		subtitle: subtitle === "" ? null : subtitle,
		pov,
		others: others.slice(0, room),
		more: Math.max(0, others.length - room),
		location: linksOf("location")[0] ?? null,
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

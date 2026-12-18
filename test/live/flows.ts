/**
 * Story Forge UI flows for the live scenarios (spec 011 T9.3). Every flow goes through the
 * plugin's real UI — Settings › Story Forge › Entity tags, the tag change dialog, the story files
 * dialog, the repo browser, the import picker, the Anvil Codex, the Workbench — or through
 * Obsidian's own API where a writer would use Obsidian (opening a note, editing a note).
 * Nothing here calls into Story Forge's internals except the settings tab's own deep link.
 */
import type { CdpClient } from "./cdp";
import type { Driver } from "./driver";
import { PAUSE } from "./driver";
import { lit, snippet, textsOf } from "./page";

export type Kind = "character" | "location" | "object" | "lore" | "scene" | "plotline" | "book";

export const KIND_LABEL: Readonly<Record<Kind, string>> = {
	character: "Character",
	location: "Location",
	object: "Object",
	lore: "Lore",
	scene: "Scene",
	plotline: "Plotline",
	book: "Book",
};

export const SEL = {
	group: ".sf-et-group",
	field: (k: Kind): string => `.sf-et-group input[aria-label="${KIND_LABEL[k]} tag"]`,
	row: (k: Kind): string => `.sf-et-row:has(input[aria-label="${KIND_LABEL[k]} tag"])`,
	refusal: (k: Kind): string => `.sf-et-row:has(input[aria-label="${KIND_LABEL[k]} tag"]) .sf-et-refusal`,
	carry: (k: Kind): string => `.sf-et-row:has(input[aria-label="${KIND_LABEL[k]} tag"]) .sf-et-carry`,
	dialog: ".modal.sf-tag-modal",
	dialogButton: ".modal.sf-tag-modal .sf-tag-foot button",
	applying: ".modal.sf-tag-modal.sf-tag-applying",
	notice: ".notice",
	storyModal: ".modal.sf-story-modal",
	catalogModal: ".modal.sf-catalog-modal",
	anvil: '.workspace-leaf-content[data-type="story-forge-workspace"]',
	workbench: '.workspace-leaf-content[data-type="story-forge-panel"]',
	editorField: (name: string): string => `.workspace-leaf-content[data-type="story-forge-workspace"] [data-sf-ed-field="${name}"]`,
	/** A relation or list field's chip row (spec 017 chipEditor) inside `scope` (the Workbench, the Anvil). */
	chipRow: (scope: string, field: string): string => `${scope} .sf-ed-chips[aria-label="${field}"]`,
	/** The Workbench Inspector row holding `field`'s chips; its label and Save/Retry live in it. */
	inspectorRow: (field: string): string => `.workspace-leaf-content[data-type="story-forge-panel"] .sf-inspector-field:has(.sf-ed-chips[aria-label="${field}"])`,
	inspectorCommit: (field: string): string => `.workspace-leaf-content[data-type="story-forge-panel"] [data-sf-inspector-commit="${field}"]`,
	suggestion: ".suggestion-container .suggestion-item",
} as const;

// --- Settings › Story Forge › Entity tags (spec 013 D8) ------------------------------------

export async function openScope(d: Driver, focus?: Kind): Promise<void> {
	await d.openSettings("entity-tags", focus === undefined ? {} : { focus });
	await d.untilVisible(SEL.field("book"));
}

/** Type `value` into `kind`'s field and commit it with Enter (as a writer does). */
export async function commitTag(d: Driver, kind: Kind, value: string): Promise<void> {
	await openScope(d);
	await d.type(SEL.field(kind), value, "enter");
	d.log.line(`[live] committed ${kind} tag "${value}"`);
}

export async function fieldValue(d: Driver, kind: Kind): Promise<string> {
	return d.run<string>(`return __find(${lit(SEL.field(kind))})?.value ?? "";`);
}

/** The refusal under `kind`'s field, waiting until it is non-empty. */
export async function untilRefusal(d: Driver, kind: Kind): Promise<string> {
	const texts = await d.until<string[]>(textsOf(SEL.refusal(kind)), (t) => (t[0] ?? "") !== "", `a refusal under the ${kind} field`);
	return texts[0] ?? "";
}

/** The still-carry line under `kind`'s field, waiting until it contains `text`. */
export async function untilCarry(d: Driver, kind: Kind, text: string): Promise<string> {
	const texts = await d.until<string[]>(textsOf(SEL.carry(kind)), (t) => (t[0] ?? "").includes(text), `the still-carry line of ${kind} containing "${text}"`, 20_000);
	return texts[0] ?? "";
}

// --- the tag change dialog (E3, E4) -------------------------------------------------------

export interface DialogView {
	readonly title: string;
	readonly from: string;
	readonly to: string;
	readonly lines: readonly string[];
	readonly merge: string;
	readonly keeps: readonly string[];
	readonly buttons: readonly string[];
}

export async function untilDialog(d: Driver): Promise<DialogView> {
	await d.untilVisible(SEL.dialog, undefined, 30_000);
	return d.run<DialogView>(`
const m = __find(${lit(SEL.dialog)});
const t = (sel) => Array.from(m.querySelectorAll(sel)).map(__text);
return {
	title: __text(m.querySelector(".modal-title")),
	from: __text(m.querySelector(".sf-tag-old")),
	to: t(".sf-tag-chg .sf-tag-pill:not(.sf-tag-old)")[0] ?? "",
	lines: t(".sf-tag-line"),
	merge: __text(m.querySelector(".sf-tag-merge")),
	keeps: t(".sf-tag-list li"),
	buttons: t(".sf-tag-foot button"),
};`);
}

/** Click a dialog button by the start of its text ("Rename in", "Only change", "Cancel"). */
export async function choose(d: Driver, label: string): Promise<void> {
	const ok = await d.run<boolean>(`
const b = __all(${lit(SEL.dialogButton)}).find((x) => __visible(x) && __text(x).startsWith(${lit(label)}));
if (!b) return false;
b.click();
return true;`);
	if (!ok) throw new Error(`the tag change dialog has no button starting "${label}"`);
}

/** Expand every collapsed "Show" list in the dialog (mockup "Show expands the list in place"). */
export async function expandLists(d: Driver): Promise<void> {
	await d.run(`for (const b of __all(".sf-tag-tog")) if (b.getAttribute("aria-expanded") === "false") b.click(); return true;`);
}

/** Wait until the dialog has closed and the completion notice for `kind` → `to` is shown. */
export async function untilApplied(d: Driver, kind: Kind, to: string, timeoutMs = 120_000): Promise<string> {
	await d.untilGone(SEL.dialog, timeoutMs);
	return d.untilNotice(`${KIND_LABEL[kind]} tag changed to #${to}`, timeoutMs);
}

/** Commit, wait for the dialog, pick `label`, wait for the completion notice. */
export async function changeTag(d: Driver, kind: Kind, to: string, label: "Rename in" | "Only change the setting" | "Change the tag"): Promise<{ dialog: DialogView; notice: string }> {
	await commitTag(d, kind, to);
	const dialog = await untilDialog(d);
	await choose(d, label);
	const notice = await untilApplied(d, kind, to);
	return { dialog, notice };
}

// --- data.json and the vault, read through Obsidian ---------------------------------------

/** The entity tags Story Forge has saved (`data.json` settings), polled by callers. */
export function savedTagsProbe(): string {
	return `(async () => {
const raw = await app.vault.adapter.read(app.vault.configDir + "/plugins/story-forge/data.json");
return JSON.parse(raw).settings?.entityTags ?? {};
})()`;
}

export const DEFAULT_TAGS: Readonly<Record<Kind, string>> = {
	character: "canon/character",
	location: "canon/location",
	object: "canon/object",
	lore: "canon/lore",
	scene: "manuscript/scene",
	plotline: "planning/plotline",
	book: "planning/book",
};

/** Wait until data.json saves `tag` for `kind`; `undefined` = the default (absent or written out). */
export async function untilSavedTag(d: Driver, kind: Kind, tag: string | undefined): Promise<void> {
	const accept = (t: Record<string, string>): boolean =>
		tag === undefined ? t[kind] === undefined || t[kind] === DEFAULT_TAGS[kind] : t[kind] === tag;
	await d.until<Record<string, string>>(savedTagsProbe(), accept, `data.json entityTags.${kind} to be ${tag ?? "the default"}`);
}

/** Paths of Markdown files whose cached tags (frontmatter or inline) include `tag` exactly, any case. */
export function taggedProbe(tag: string): string {
	return `(() => {
const want = ${lit(tag.toLowerCase())};
const norm = (t) => String(t).replace(/^#/, "").toLowerCase();
return app.vault.getMarkdownFiles().filter((f) => {
	const c = app.metadataCache.getFileCache(f);
	const fm = c?.frontmatter?.tags ?? c?.frontmatter?.tag;
	const fmTags = Array.isArray(fm) ? fm : typeof fm === "string" ? fm.split(/[,\\s]+/) : [];
	return [...fmTags, ...(c?.tags ?? []).map((t) => t.tag)].some((t) => norm(t) === want);
}).map((f) => f.path).sort();
})()`;
}

export async function taggedNotes(d: Driver, tag: string): Promise<string[]> {
	return d.eval<string[]>(taggedProbe(tag));
}

/** Append text to a note the way any editor would (Obsidian's `vault.process`). */
export async function appendToNote(d: Driver, path: string, text: string): Promise<void> {
	const ok = await d.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
if (!f) return false;
await app.vault.process(f, (t) => t + ${lit(text)});
return true;
})()`);
	if (!ok) throw new Error(`cannot edit ${path}: not in the vault`);
	await PAUSE(400);
}

export async function fileExists(d: Driver, path: string): Promise<boolean> {
	return d.eval<boolean>(`app.vault.getAbstractFileByPath(${lit(path)}) !== null`);
}

export async function openNote(d: Driver, path: string): Promise<void> {
	const ok = await d.eval<boolean>(`(async () => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
if (!f) return false;
await app.workspace.getLeaf(false).openFile(f);
return true;
})()`);
	if (!ok) throw new Error(`cannot open ${path}`);
}

// --- story files, the repo, the import picker ---------------------------------------------

/** Run "Set up story files" and set up what it ticks by default (fresh records for every file). */
export async function setUpStoryFiles(d: Driver, fileClass = "00 Meta/FileClasses/fc-character.md"): Promise<void> {
	await d.command("story-forge:set-up-story-files");
	await d.until<string>(snippet(`
const b = __find(".modal.sf-story-modal .mod-cta");
return b && !b.disabled ? __text(b) : "";`), (t) => t.startsWith("Set up"), "the story files dialog's Set up button", 30_000);
	await d.click(".modal.sf-story-modal .mod-cta");
	await d.untilGone(SEL.storyModal, 60_000);
	await d.until<boolean>(`app.vault.getAbstractFileByPath(${lit(fileClass)}) !== null`, (v) => v, `${fileClass} to be set up`, 30_000);
	await d.dismissNotices();
}

/** Install a repo collection by its name (Settings › Library › + Browse repo…). */
export async function installFromRepo(d: Driver, name: string): Promise<void> {
	await d.openSettings("library");
	await d.click(".sf-lb-addbtn", "Browse repo");
	await d.click(".modal.sf-catalog-modal .sf-catalog-name", name, true);
	await d.click(".modal.sf-catalog-modal .sf-catalog-act .mod-cta");
	await d.untilVisible(".modal.sf-catalog-modal .sf-catalog-status.is-installed", undefined, 30_000);
	await d.click(".modal.sf-catalog-modal .sf-picker-foot button", "Close", true);
	await d.untilGone(SEL.catalogModal);
	await d.closeAll();
	await d.dismissNotices();
}

/** Import own collections from the vault by name (Settings › Library › + Import from vault…). */
export async function importFromVault(d: Driver, names: readonly string[]): Promise<string[]> {
	await d.openSettings("library");
	await d.click(".sf-lb-addbtn", "Import from vault");
	const imported: string[] = [];
	for (const name of names) {
		await d.click(".modal.sf-catalog-modal .sf-catalog-name", name, true);
		const can = await d.until<string>(snippet(`
const b = __find(".modal.sf-catalog-modal .sf-catalog-act .mod-cta");
if (b) return "button";
return __find(".modal.sf-catalog-modal .sf-catalog-act .sf-catalog-aside") ? "refused" : "";`), (v) => v !== "", `the import action for ${name}`);
		if (can !== "button") { d.log.line(`[live] import of ${name} refused by the picker`); continue; }
		await d.click(".modal.sf-catalog-modal .sf-catalog-act .mod-cta");
		await d.untilVisible(".modal.sf-catalog-modal .sf-catalog-status.is-installed", "Imported", 15_000);
		imported.push(name);
	}
	await d.closeAll();
	return imported;
}

// --- the Anvil Codex, its editor, the Workbench --------------------------------------------

export async function openCodex(d: Driver, collection: string): Promise<void> {
	await d.command("story-forge:open-anvil");
	await d.click(`${SEL.anvil} .sf-ws-mode[data-ws-layout="codex"]`);
	await d.click(`${SEL.anvil} [data-sf-collection="${collection}"]`);
	await PAUSE(500);
}

/** Card names in the Anvil Codex grid. */
export async function codexCardNames(d: Driver): Promise<string[]> {
	return d.run<string[]>(`
const leaf = __find(${lit(SEL.anvil)});
if (!leaf) return [];
return Array.from(leaf.querySelectorAll("[data-sf-card-body]")).filter(__visible).map((c) => __text(c.querySelector("[data-sf-link]")));`);
}

/**
 * Open the editor pane on a card: click the card body itself (`cardBody` → inspect). A click on the
 * name is the `name` target, which opens the note with the default link-click action.
 */
export async function inspectCard(d: Driver, notePath: string): Promise<void> {
	await d.click(`${SEL.anvil} [data-sf-card-body]:has([data-sf-link="${notePath}"])`);
	await d.untilVisible(`${SEL.anvil} [data-sf-ed-path="${notePath}"]`, undefined, 10_000);
}

export async function editorFieldNames(d: Driver): Promise<string[]> {
	return d.run<string[]>(`return __all(${lit(`${SEL.anvil} [data-sf-ed-field]`)}).filter(__visible).map((e) => e.getAttribute("data-sf-ed-field"));`);
}

/** Change a field in the Anvil editor and commit it (a later change on the undo stack, E5c). */
export async function editField(d: Driver, name: string, value: string): Promise<void> {
	await d.type(`${SEL.editorField(name)} input, ${SEL.editorField(name)} textarea`, value, "change");
	await PAUSE(600);
}

export async function openWorkbench(d: Driver): Promise<void> {
	await d.command("story-forge:open-panel");
	await d.untilVisible(SEL.workbench);
}

/** Section labels and their entries in the Workbench. */
export async function workbenchSections(d: Driver): Promise<Record<string, string[]>> {
	return d.run<Record<string, string[]>>(`
const out = {};
for (const s of __all(${lit(`${SEL.workbench} .sf-section`)})) {
	const head = __text(s.querySelector(".sf-sec-head .sf-sec-label"));
	out[head] = Array.from(s.querySelectorAll("[data-sf-link]")).map(__text);
}
return out;`);
}

/**
 * The text of an open `.base` view: its rows carry the note names. The header renders before the
 * rows, so `accept` waits for the content the caller expects (default: any text).
 */
export async function baseViewText(d: Driver, basePath: string, accept: (text: string) => boolean = (t) => t !== ""): Promise<string> {
	await openNote(d, basePath);
	return d.until<string>(snippet(`
const leaf = app.workspace.getActiveViewOfType ? app.workspace.activeLeaf : null;
return leaf?.view?.getViewType?.() === "bases" ? __text(leaf.view.containerEl) : "";`), accept, `${basePath} to render in Bases`, 20_000);
}

// --- relation chips and the link popover (spec 017) ---------------------------------------
//
// Keys and taps go through CDP's Input domain, not `__key`: only a trusted event walks the real
// path. While a PopoverSuggest is open, Obsidian's keymap (a capture keydown on the window) handles
// ↑/↓/Enter/Escape in the popover's Scope and stops them (preventDefault + stopPropagation) before
// the entry box sees them; that is why `src/ui/arrowPick.ts` listens in capture on the field's
// window. The popover's Enter guard (T2.2) and its Escape order (T3.1) depend on that path, and a
// synthetic `dispatchEvent` on the input would skip the keymap and prove neither.

/** What the input helpers need: the session's driver and its CDP client (a `Session` fits). */
export interface Pilot {
	readonly driver: Driver;
	readonly cdp: CdpClient;
}

export type Key = "ArrowDown" | "ArrowUp" | "ArrowLeft" | "ArrowRight" | "Enter" | "Escape";

const KEY_CODES: Readonly<Record<Key, number>> = { ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Enter: 13, Escape: 27 };

/** The `Input.dispatchKeyEvent` params of one key press: down, then up. Enter carries its text (`\r`). */
export function keyEvents(key: Key): Record<string, unknown>[] {
	const code = KEY_CODES[key];
	const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
	const down = key === "Enter" ? { type: "keyDown", ...base, text: "\r", unmodifiedText: "\r" } : { type: "rawKeyDown", ...base };
	return [down, { type: "keyUp", ...base }];
}

/** Let the page keep focus while the OS window is in the background (the live run shares a desktop). */
async function emulateFocus(cdp: CdpClient): Promise<void> {
	await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
}

export async function pressKey(p: Pilot, key: Key): Promise<void> {
	await emulateFocus(p.cdp);
	for (const e of keyEvents(key)) await p.cdp.send("Input.dispatchKeyEvent", e);
	await PAUSE(150);
	p.driver.log.line(`[live] key ${key}`);
}

/** Type into the focused element as a writer does (one `input` event, trusted). */
export async function typeText(p: Pilot, text: string): Promise<void> {
	await emulateFocus(p.cdp);
	await p.cdp.send("Input.insertText", { text });
	await PAUSE(250);
}

/** The centre of the first visible `sel` (containing `text`) in the main window, waiting for it. */
async function centreOf(p: Pilot, sel: string, text: string | undefined, what: string): Promise<{ x: number; y: number }> {
	const at = await p.driver.until<{ x: number; y: number } | null>(snippet(`
const el = __find(${lit(sel)}, ${lit(text ?? null)}, false);
if (!el || el.ownerDocument !== document) return null;
const r = el.getBoundingClientRect();
return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`), (v) => v !== null, `a ${what} ${sel}${text === undefined ? "" : ` "${text}"`}`);
	if (at === null) throw new Error(`nothing to ${what}: ${sel}`);
	return at;
}

/**
 * Move the mouse onto the centre of `sel` (a trusted move: `pointerenter` with pointerType
 * "mouse"), as a writer's pointer does. The `+N` list opens only on such a hover.
 */
export async function hover(p: Pilot, sel: string, text?: string): Promise<void> {
	const at = await centreOf(p, sel, text, "hoverable");
	await emulateFocus(p.cdp);
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
	await PAUSE(250);
	p.driver.log.line(`[live] hover ${sel}${text === undefined ? "" : ` "${text}"`}`);
}

/** Move the mouse to the window's top-left corner, off every card and list. */
export async function hoverAway(p: Pilot): Promise<void> {
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
	await PAUSE(400);
}

/**
 * A finger tap at the centre of `sel`: a touch tap gesture, so the page sees pointerType "touch"
 * (the `tap` above is a mouse click). Touch emulation is switched on first; Chromium synthesises
 * the tap's pointer events and its click.
 */
export async function touchTap(p: Pilot, sel: string, text?: string): Promise<void> {
	const at = await centreOf(p, sel, text, "touchable");
	await emulateFocus(p.cdp);
	await p.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
	await p.cdp.send("Input.synthesizeTapGesture", { x: at.x, y: at.y, gestureSourceType: "touch" });
	await PAUSE(400);
	p.driver.log.line(`[live] touch tap ${sel}${text === undefined ? "" : ` "${text}"`}`);
}

/** A tap (left button down and up) at the centre of the first visible `sel`, in the main window. */
export async function tap(p: Pilot, sel: string, text?: string): Promise<void> {
	const at = await centreOf(p, sel, text, "tappable");
	await emulateFocus(p.cdp);
	const mouse = { x: at.x, y: at.y, button: "left", clickCount: 1 };
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
	await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
	await PAUSE(250);
	p.driver.log.line(`[live] tap ${sel}${text === undefined ? "" : ` "${text}"`}`);
}

export interface ChipView {
	readonly label: string;
	/** `data-sf-link` of the chip name: null for an unresolved or a plain chip. */
	readonly link: string | null;
	readonly unresolved: boolean;
	readonly pending: boolean;
	readonly title: string | null;
}

export interface ChipRowView {
	readonly chips: readonly ChipView[];
	/** The *+ link* / *+ add* affordance is drawn. */
	readonly add: boolean;
	/** The entry box is open. */
	readonly input: boolean;
	/** What in the row holds focus: the entry box, the add affordance, or neither. */
	readonly focus: "input" | "add" | null;
}

/** The first visible chip row matching `rowSel`, or null. */
export function chipRowProbe(rowSel: string): string {
	return snippet(`
const row = __find(${lit(rowSel)});
if (!row) return null;
const chips = Array.from(row.querySelectorAll(".sf-ed-chip")).map((c) => {
	const name = c.querySelector(".sf-ed-chip-label");
	return {
		label: __text(name),
		link: name?.getAttribute("data-sf-link") ?? null,
		unresolved: c.classList.contains("sf-ed-chip--unresolved"),
		pending: c.classList.contains("sf-ed-chip--pending"),
		title: c.getAttribute("title"),
	};
});
const active = row.ownerDocument.activeElement;
const focus = active && row.contains(active) ? (active.matches(".sf-ed-chip-input") ? "input" : active.matches(".sf-ed-chip-add") ? "add" : null) : null;
return { chips, add: !!row.querySelector(".sf-ed-chip-add"), input: !!row.querySelector(".sf-ed-chip-input"), focus };`);
}

export async function chipRow(d: Driver, rowSel: string): Promise<ChipRowView> {
	return d.until<ChipRowView | null>(chipRowProbe(rowSel), (v) => v !== null, `the chip row ${rowSel}`) as Promise<ChipRowView>;
}

/** The chip labels of a row, in order. */
export async function chipNames(d: Driver, rowSel: string): Promise<string[]> {
	return (await chipRow(d, rowSel)).chips.map((c) => c.label);
}

export interface SuggestionItem {
	readonly name: string;
	/** The kind label (multi-kind fields only, P1). */
	readonly kind: string | null;
	/** The no-match hint row's text (P2), else null. */
	readonly hint: string | null;
}

export interface SuggestionsView {
	readonly open: boolean;
	readonly items: readonly SuggestionItem[];
	/** Index of the highlighted item, -1 when none. */
	readonly selected: number;
}

/** The open link popover: its rows and the highlighted one. */
export function suggestionsProbe(): string {
	return snippet(`
const items = __all(${lit(SEL.suggestion)}).filter(__visible);
return {
	open: items.length > 0,
	items: items.map((it) => {
		const hint = it.querySelector(".sf-link-suggest-hint");
		const kind = it.querySelector(".sf-link-suggest-kind");
		const name = Array.from(it.children).find((c) => !c.matches(".sf-link-suggest-kind, .sf-link-suggest-hint"));
		return { name: hint ? "" : __text(name ?? it), kind: kind ? __text(kind) : null, hint: hint ? __text(hint) : null };
	}),
	selected: items.findIndex((it) => it.classList.contains("is-selected")),
};`);
}

export async function untilSuggestions(d: Driver, accept: (v: SuggestionsView) => boolean, what: string): Promise<SuggestionsView> {
	return d.until<SuggestionsView>(suggestionsProbe(), accept, what);
}

/** Click the row's add affordance and wait until its entry box holds focus. */
export async function openEntryBox(p: Pilot, rowSel: string): Promise<void> {
	await p.driver.click(`${rowSel} .sf-ed-chip-add`);
	await p.driver.until<ChipRowView | null>(chipRowProbe(rowSel), (v) => v?.focus === "input", `the focused entry box in ${rowSel}`);
}

/**
 * Add a chip the way a writer does: *+ link*, type `query`, then take `pick` from the popover —
 * by keys (↓ until it is highlighted, then Enter: Enter alone would add the typed text, ADR-4) or
 * by a tap (a tap always picks). Returns the popover as it first listed `pick`.
 */
export async function addChipViaSuggestion(p: Pilot, rowSel: string, query: string, pick: string, how: "keys" | "tap" = "keys"): Promise<SuggestionsView> {
	await openEntryBox(p, rowSel);
	await typeText(p, query);
	const listed = await untilSuggestions(p.driver, (v) => v.items.some((i) => i.name === pick), `"${pick}" suggested for "${query}"`);
	if (how === "tap") {
		await tap(p, SEL.suggestion, pick);
	} else {
		// At least one ↓ (Enter takes a suggestion only after ↑/↓, ADR-4); the list wraps, so at most
		// one full round reaches `pick` wherever it starts.
		let now = listed;
		for (let i = 0; i < listed.items.length; i++) {
			await pressKey(p, "ArrowDown");
			now = await p.driver.eval<SuggestionsView>(suggestionsProbe());
			if (now.items[now.selected]?.name === pick) break;
		}
		if (now.items[now.selected]?.name !== pick) throw new Error(`↓ never highlighted "${pick}": ${JSON.stringify(now)}`);
		await pressKey(p, "Enter");
	}
	await p.driver.untilGone(SEL.suggestion);
	p.driver.log.line(`[live] picked "${pick}" for "${query}" by ${how}`);
	return listed;
}

/** Click a Workbench chip field's Save and wait until the field is clean again. */
export async function saveField(d: Driver, field: string): Promise<void> {
	await d.click(SEL.inspectorCommit(field), "Save", true);
	await d.untilGone(SEL.inspectorCommit(field), 15_000);
	d.log.line(`[live] saved ${field}`);
}

/** Whether a Workbench chip field's label carries the unsaved marker (P3). */
export async function isMarkedUnsaved(d: Driver, field: string): Promise<boolean> {
	return d.run<boolean>(`return !!__find(${lit(`${SEL.inspectorRow(field)} .sf-inspector-label.sf-inspector-label--unsaved`)});`);
}

/** A note's frontmatter as Obsidian's metadata cache has it (null when it has none). */
export function frontmatterProbe(path: string): string {
	return `(() => {
const f = app.vault.getAbstractFileByPath(${lit(path)});
const fm = f ? app.metadataCache.getFileCache(f)?.frontmatter : undefined;
return fm ? JSON.parse(JSON.stringify(fm)) : null;
})()`;
}

export async function untilFrontmatter(d: Driver, path: string, accept: (fm: Record<string, unknown> | null) => boolean, what: string, timeoutMs = 10_000): Promise<Record<string, unknown> | null> {
	return d.until<Record<string, unknown> | null>(frontmatterProbe(path), accept, what, timeoutMs);
}

/** Show the Workbench: on a phone it sits in the right drawer, which opening a note closes. */
export async function revealWorkbench(d: Driver): Promise<void> {
	await d.eval(`(async () => {
const leaf = app.workspace.getLeavesOfType("story-forge-panel")[0];
if (leaf) await app.workspace.revealLeaf(leaf);
return true;
})()`);
	await d.untilVisible(SEL.workbench);
}

/** Switch the Workbench into edit mode (the header pencil), unless it already is. */
export async function enterEditMode(d: Driver): Promise<void> {
	const btn = `${SEL.workbench} .sf-edit-btn`;
	const pressed = await d.until<string | null>(snippet(`return __find(${lit(btn)})?.getAttribute("aria-pressed") ?? null;`), (v) => v !== null, "the edit-mode pencil");
	if (pressed !== "true") await d.click(`${btn}[aria-disabled="false"]`);
	await d.untilVisible(`${btn}[aria-pressed="true"]`);
}

export interface TapTarget {
	readonly what: string;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The ×s and the add affordance of a chip row, with their boxes (CSS px). */
export async function tapTargets(d: Driver, rowSel: string): Promise<TapTarget[]> {
	return d.run<TapTarget[]>(`
const row = __find(${lit(rowSel)});
if (!row) return [];
return Array.from(row.querySelectorAll(".sf-ed-chip-x, .sf-ed-chip-add")).filter(__visible).map((el) => {
	const r = el.getBoundingClientRect();
	const what = el.matches(".sf-ed-chip-add") ? __text(el) : (el.getAttribute("aria-label") ?? "×");
	return { what, left: r.left, top: r.top, width: r.width, height: r.height };
});`);
}

/** Targets smaller than `min` px either way, and pairs whose boxes overlap (F6: ≥ 32 px, no overlap). */
export function tapTargetProblems(targets: readonly TapTarget[], min = 32): string[] {
	const out: string[] = [];
	for (const t of targets) {
		if (t.width < min || t.height < min) out.push(`${t.what} is ${Number(t.width.toFixed(1))}x${Number(t.height.toFixed(1))} px, under ${min}`);
	}
	targets.forEach((a, i) => {
		for (const b of targets.slice(i + 1)) {
			const x = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
			const y = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
			if (x > 0.5 && y > 0.5) out.push(`${a.what} overlaps ${b.what}`);
		}
	});
	return out;
}

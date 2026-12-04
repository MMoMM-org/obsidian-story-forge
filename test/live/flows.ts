/**
 * Story Forge UI flows for the live scenarios (spec 011 T9.3). Every flow goes through the
 * plugin's real UI — Settings › Story Forge › Entity tags, the tag change dialog, the story files
 * dialog, the repo browser, the import picker, the Anvil Codex, the Workbench — or through
 * Obsidian's own API where a writer would use Obsidian (opening a note, editing a note).
 * Nothing here calls into Story Forge's internals except the settings tab's own deep link.
 */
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

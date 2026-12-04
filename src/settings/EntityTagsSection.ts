/**
 * EntityTagsSection — the Entity tags group, on its own settings page (spec 011 T8.4, spec 013 D8), built to
 * the signed-off mockups `docs/XDD/specs/011-configurable-entity-tags/mockups.html` E1a–E1e,
 * E1f, decisions D1, D2 and D7.
 *
 * - Seven rows in PRD order (E1a). Each field shows the tag in use (D1). An overridden row gets a
 *   **Restore the default tag** icon and "Default: …" in its description; Character always says
 *   fantasy characters use its tag too (PRD F1-AC8). No group description (E1a note).
 * - A field commits on Enter or blur (the `change` event) through `TagChangeService.request`; it
 *   never saves itself (SDD Primary Flow step 1). Afterwards it shows the result's tag: the new
 *   one, or the one in force after a cancel. Clearing it requests the default (PRD F1-AC4); the
 *   service drops a leading `#` (F1-AC5). The fields offer the vault's tags.
 * - Commit keys, the refusal and the failure line are `tagFieldFeedback`'s, shared with a
 *   built-in's Library Tag field (T8.5, E2a) so the two fields cannot drift.
 * - A refusal shows under the field in a polite live region; the field keeps the refused text.
 *   It clears once the field holds its saved value again: Escape, a valid commit, or typing it
 *   back (E1c).
 * - A change that failed (E1f) shows under the field in the refusal's place, live region and red; the
 *   field shows the tag in force. It clears with the next commit or Escape, and survives a redraw.
 *   No notice: the service reports only applied changes.
 * - "N notes still carry #<old> and are no longer tracked as …" with **Rename them…** (E1b, D2),
 *   read when the group is drawn, after each change and when the metadata cache reports a changed
 *   note (a count read right after a rename can run ahead of the cache; live run 7, E5a); absent
 *   at zero.
 * - The rows redraw on every registry change while the tab is open (`suspend` stops that). A row
 *   whose tag did not change keeps its unsaved text and refusal; focus in the group comes back to
 *   the same type's field, focus that left it (a blur commit) is not taken back.
 *   `focus(kind)` focuses a field and selects its text (E1d, PRD F1-AC3).
 *
 * DOM safety: the Setting API and element helpers only; no inline styles (classes in styles.css).
 *
 * @ref spec 011 SDD/User Interface & UX
 * @ref PRD/F1-AC1, F1-AC3..F1-AC7, F3-AC3
 */
import { debounce, SettingGroup, type App, type EventRef, type ExtraButtonComponent, type Setting } from "obsidian";
import type { EntityTagSource } from "../tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags, type TaggedEntityKind } from "../tags/entityTags";
import type { StillCarry } from "../tags/previousEntityTags";
import type { TagChangeResult, TagChangeService } from "../tags/TagChangeService";
import { plural } from "../tags/tagText";
import { ENTITY_KIND_LABELS } from "../tags/validateEntityTag";
import { attachTagSuggest } from "./suggesters";
import { showTagChangeResult, showTagMessage, tagMessageLine, wireTagField, type TagFieldView } from "./tagFieldFeedback";

export interface EntityTagsSectionDeps {
	readonly app: App;
	/** The registry: the tags in force, and a signal on every change. */
	readonly tags: EntityTagSource;
	/** The one way a tag field changes a tag (ADR-66). */
	readonly changes: Pick<TagChangeService, "request" | "renameRemaining">;
	/** How many notes still carry `kind`'s previous tag; null when there is none. */
	readonly stillCarry: (kind: TaggedEntityKind) => Promise<StillCarry | null>;
	/** The vault's tags, for the fields' suggestions. */
	readonly vaultTags: () => readonly string[];
}

/** How a type's notes are called in "no longer tracked as …": [one, many]. */
const TRACKED_AS: Readonly<Record<TaggedEntityKind, readonly [string, string]>> = {
	character: ["a character", "characters"],
	location: ["a location", "locations"],
	object: ["an object", "objects"],
	lore: ["lore", "lore"],
	scene: ["a scene", "scenes"],
	plotline: ["a plotline", "plotlines"],
	book: ["a book", "books"],
};

/** Quiet time after the last metadata cache change before the counts are read again. */
const RECOUNT_DELAY_MS = 300;

const FANTASY_NOTE = "Fantasy characters use this tag too.";
const RESET_LABEL = "Restore the default tag";

/** One drawn row: what the field shows when nothing is pending, and its elements. */
interface Row {
	saved: string;
	readonly input: HTMLInputElement;
	readonly refusal: HTMLElement;
	readonly carry: HTMLElement;
	readonly settingEl: HTMLElement;
}

/** A row's state a redraw would lose: unsaved text, a refusal, and the tag they were against. */
interface Pending {
	readonly saved: string;
	readonly value: string;
	readonly reason: string;
}

export class EntityTagsSection {
	private host: HTMLElement | null = null;
	private heading = true;
	private rows = new Map<TaggedEntityKind, Row>();
	/** Kinds with a request in flight: a second commit of the same row is not sent. */
	private readonly busy = new Set<TaggedEntityKind>();
	/** Count read generation per kind: a stale read's result is dropped. */
	private readonly countGen = new Map<TaggedEntityKind, number>();
	private unsubscribe: (() => void) | null = null;
	private cacheRef: EventRef | null = null;
	/** Read every count again once the metadata cache has been quiet for a moment. */
	private readonly recountAll = debounce(() => { for (const kind of KIND_ORDER) this.recount(kind); }, RECOUNT_DELAY_MS, true);

	constructor(private readonly deps: EntityTagsSectionDeps) {}

	/**
	 * Draw the group into `container` and follow the registry until `suspend`. On its own settings
	 * page (spec 013 D8) the page's title names it, so the group draws no heading.
	 */
	render(container: HTMLElement, opts: { heading?: boolean } = {}): void {
		this.heading = opts.heading ?? true;
		this.host = container.createDiv({ cls: "sf-et-group" });
		this.unsubscribe ??= this.deps.tags.onChange(() => this.refresh());
		this.cacheRef ??= this.deps.app.metadataCache.on("changed", () => { this.recountAll(); });
		this.refresh();
	}

	/**
	 * Redraw every row from the tags in force and read the counts again. A row whose tag did not
	 * change keeps its pending text and refusal (E1c); focus inside the group returns to the same
	 * type's field. Focus already outside the group (a blur commit) stays where it went.
	 */
	refresh(): void {
		const host = this.host;
		if (host === null) return;
		const pending = this.pending();
		const focused = this.focusedKind();
		host.empty();
		this.rows = new Map();
		const tags = this.deps.tags.current();
		const group = new SettingGroup(host);
		if (this.heading) group.setHeading("Entity tags");
		for (const kind of KIND_ORDER) group.addSetting((setting) => this.renderRow(setting, kind, tags));
		this.restore(pending);
		if (focused !== null) this.rows.get(focused)?.input.focus();
		for (const kind of KIND_ORDER) this.recount(kind);
	}

	/** Stop following the registry; counts still in flight are dropped. */
	suspend(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
		if (this.cacheRef !== null) this.deps.app.metadataCache.offref(this.cacheRef);
		this.cacheRef = null;
		this.recountAll.cancel();
		for (const kind of KIND_ORDER) this.countGen.set(kind, (this.countGen.get(kind) ?? 0) + 1);
	}

	/** Focus `kind`'s field and select its text (E1d). */
	focus(kind: TaggedEntityKind): void {
		const input = this.rows.get(kind)?.input;
		input?.focus();
		input?.select();
	}

	// --- what a redraw carries over -----------------------------------------------

	/** Each row's unsaved text and refusal, with the tag it was typed against. */
	private pending(): Map<TaggedEntityKind, Pending> {
		const out = new Map<TaggedEntityKind, Pending>();
		for (const [kind, row] of this.rows) {
			const reason = row.refusal.textContent ?? "";
			if (row.input.value !== row.saved || reason !== "") out.set(kind, { saved: row.saved, value: row.input.value, reason });
		}
		return out;
	}

	/** Put `pending` back on the rows whose tag is still the one it was typed against. */
	private restore(pending: ReadonlyMap<TaggedEntityKind, Pending>): void {
		for (const [kind, p] of pending) {
			const row = this.rows.get(kind);
			if (row === undefined || row.saved !== p.saved) continue;
			row.input.value = p.value;
			if (p.reason !== "") showTagMessage(view(row), p.reason);
		}
	}

	/** The type whose row holds focus (its field, ↺ or Rename them…), or null. */
	private focusedKind(): TaggedEntityKind | null {
		const el = activeDocument.activeElement;
		// instanceOf, not instanceof: in a popout the element is of that window's realm (#50).
		if (!el?.instanceOf(HTMLElement)) return null;
		for (const [kind, row] of this.rows) if (row.settingEl.contains(el)) return kind;
		return null;
	}

	// --- a row -------------------------------------------------------------------

	private renderRow(setting: Setting, kind: TaggedEntityKind, tags: Readonly<EntityTags>): void {
		const tag = tags[kind];
		const overridden = tag !== DEFAULT_ENTITY_TAGS[kind];
		setting.setName(ENTITY_KIND_LABELS[kind]).setDesc(describe(kind, overridden));
		setting.settingEl.addClass("sf-et-row");
		const field: { input?: HTMLInputElement } = {};
		setting.addText((text) => { field.input = text.setValue(tag).inputEl; });
		if (overridden) setting.addExtraButton((b) => this.renderReset(b, kind));
		if (field.input === undefined) return;
		const el = setting.settingEl;
		const row: Row = { saved: tag, input: field.input, refusal: tagMessageLine(el, "sf-et-refusal"), carry: tagMessageLine(el, "sf-et-carry"), settingEl: el };
		this.rows.set(kind, row);
		this.wireField(kind, row);
	}

	/** The ↺ icon (D1): it requests the default through the same change as typing it. */
	private renderReset(b: ExtraButtonComponent, kind: TaggedEntityKind): void {
		b.setIcon("rotate-ccw").setTooltip(RESET_LABEL).onClick(() => { void this.commit(kind, DEFAULT_ENTITY_TAGS[kind]); });
		// The icon is a div: make it a button for the keyboard and assistive technology.
		const el = b.extraSettingsEl;
		el.setAttribute("role", "button");
		el.setAttribute("tabindex", "0");
		el.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" && e.key !== " ") return;
			e.preventDefault();
			el.click();
		});
	}

	private wireField(kind: TaggedEntityKind, row: Row): void {
		const { input } = row;
		input.setAttribute("aria-label", `${ENTITY_KIND_LABELS[kind]} tag`);
		const suggest = attachTagSuggest(this.deps.app, input, this.deps.vaultTags);
		wireTagField(view(row), { saved: () => row.saved, commit: (raw) => { void this.commit(kind, raw); }, suggestionPicked: suggest.picking });
	}

	// --- requests ----------------------------------------------------------------

	private async commit(kind: TaggedEntityKind, raw: string): Promise<void> {
		await this.run(kind, () => this.deps.changes.request(kind, raw, "entity-tags"));
	}

	private async renameRemaining(kind: TaggedEntityKind, from: string): Promise<void> {
		await this.run(kind, () => this.deps.changes.renameRemaining(kind, from, "entity-tags"));
	}

	/** One request per row at a time; then the row shows its result and the count is read again. */
	private async run(kind: TaggedEntityKind, send: () => Promise<TagChangeResult>): Promise<void> {
		if (this.busy.has(kind)) return;
		this.busy.add(kind);
		try {
			this.settle(kind, await send());
		} finally {
			this.busy.delete(kind);
		}
		this.recount(kind);
	}

	/** Show the result on the row as it is drawn now (a registry change may have redrawn it). */
	private settle(kind: TaggedEntityKind, result: TagChangeResult): void {
		if (result.status === "failed") console.debug(`[StoryForge] Entity tags: the ${kind} tag change failed: ${result.message}`);
		const row = this.rows.get(kind);
		if (row === undefined) return;
		const saved = showTagChangeResult(view(row), result);
		if (saved !== null) row.saved = saved;
	}

	// --- the still-carry line (E1b, D2) ------------------------------------------

	private recount(kind: TaggedEntityKind): void {
		const gen = (this.countGen.get(kind) ?? 0) + 1;
		this.countGen.set(kind, gen);
		this.deps.stillCarry(kind).then(
			(found) => { if (this.countGen.get(kind) === gen) this.renderCarry(kind, found); },
			(err: unknown) => { console.debug(`[StoryForge] Entity tags: could not count the notes still on the old ${kind} tag`, err); },
		);
	}

	private renderCarry(kind: TaggedEntityKind, found: StillCarry | null): void {
		const line = this.rows.get(kind)?.carry;
		if (line === undefined) return;
		line.empty();
		if (found === null || found.count === 0) return;
		const one = found.count === 1;
		const [single, many] = TRACKED_AS[kind];
		line.appendText(
			`${plural(found.count, "note", "notes")} still ${one ? "carries" : "carry"} #${found.tag} and ${one ? "is" : "are"} no longer tracked as ${one ? single : many}. `,
		);
		const link = line.createEl("button", { cls: "sf-lb-link", text: "Rename them…", attr: { type: "button" } });
		link.addEventListener("click", () => { void this.renameRemaining(kind, found.tag); });
	}
}

/** The row's description: Character's fantasy note, then "Default: …" once overridden (E1b). */
function describe(kind: TaggedEntityKind, overridden: boolean): string {
	const parts = kind === "character" ? [FANTASY_NOTE] : [];
	if (overridden) parts.push(`Default: ${DEFAULT_ENTITY_TAGS[kind]}`);
	return parts.join(" ");
}

/** A row as the shared tag field helpers see it: its field and the refusal line under it. */
function view(row: Row): TagFieldView {
	return { input: row.input, message: row.refusal };
}

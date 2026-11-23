/**
 * EntityTagsSection — the Entity tags group, first in Settings › Scope (spec 011 T8.4), built to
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
 * - A refusal shows under the field in a polite live region; the field keeps the refused text.
 *   It clears once the field holds its saved value again: Escape, a valid commit, or typing it
 *   back (E1c).
 * - A change that failed (E1f) shows under the field in the refusal's place, live region and red; the
 *   field shows the tag in force. It clears with the next commit or Escape, and survives a redraw.
 *   No notice: the service reports only applied changes.
 * - "N notes still carry #<old> and are no longer tracked as …" with **Rename them…** (E1b, D2),
 *   read when the group is drawn and after each change; absent at zero.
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
import { SettingGroup, type App, type ExtraButtonComponent, type Setting } from "obsidian";
import type { EntityTagSource } from "../tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags, type TaggedEntityKind } from "../tags/entityTags";
import type { StillCarry } from "../tags/previousEntityTags";
import type { TagChangeResult, TagChangeService } from "../tags/TagChangeService";
import { plural } from "../tags/tagText";
import { ENTITY_KIND_LABELS } from "../tags/validateEntityTag";
import { attachTagSuggest } from "./suggesters";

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

const FANTASY_NOTE = "Fantasy characters use this tag too.";
const RESET_LABEL = "Restore the default tag";
/** The reason a failure gives when its error had no message (E1f). */
const UNKNOWN_FAILURE = "an unexpected error";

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
	private rows = new Map<TaggedEntityKind, Row>();
	/** Kinds with a request in flight: a second commit of the same row is not sent. */
	private readonly busy = new Set<TaggedEntityKind>();
	/** Count read generation per kind: a stale read's result is dropped. */
	private readonly countGen = new Map<TaggedEntityKind, number>();
	private unsubscribe: (() => void) | null = null;

	constructor(private readonly deps: EntityTagsSectionDeps) {}

	/** Draw the group into `container` and follow the registry until `suspend`. */
	render(container: HTMLElement): void {
		this.host = container.createDiv({ cls: "sf-et-group" });
		this.unsubscribe ??= this.deps.tags.onChange(() => this.refresh());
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
		const group = new SettingGroup(host).setHeading("Entity tags");
		for (const kind of KIND_ORDER) group.addSetting((setting) => this.renderRow(setting, kind, tags));
		this.restore(pending);
		if (focused !== null) this.rows.get(focused)?.input.focus();
		for (const kind of KIND_ORDER) this.recount(kind);
	}

	/** Stop following the registry; counts still in flight are dropped. */
	suspend(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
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
			if (p.reason !== "") this.showRefusal(row, p.reason);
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
		const row: Row = { saved: tag, input: field.input, refusal: message(setting, "sf-et-refusal"), carry: message(setting, "sf-et-carry"), settingEl: setting.settingEl };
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
		attachTagSuggest(this.deps.app, input, this.deps.vaultTags);
		input.addEventListener("change", () => { void this.commit(kind, input.value); });
		input.addEventListener("input", () => { if (input.value === row.saved) this.clearRefusal(row); });
		input.addEventListener("keydown", (e) => this.onKey(kind, row, e));
	}

	private onKey(kind: TaggedEntityKind, row: Row, e: KeyboardEvent): void {
		if (e.isComposing) return;
		if (e.key === "Enter") {
			e.preventDefault();
			void this.commit(kind, row.input.value);
		} else if (e.key === "Escape" && (row.input.value !== row.saved || row.refusal.textContent !== "")) {
			// Only when there is something to put back; otherwise Escape closes the settings.
			e.preventDefault();
			e.stopPropagation();
			row.input.value = row.saved;
			this.clearRefusal(row);
		}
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
		if (result.status === "refused") return this.showRefusal(row, result.reason);
		row.saved = result.tag;
		row.input.value = result.tag;
		if (result.status === "failed") return this.showRefusal(row, describeFailure(result));
		this.clearRefusal(row);
	}

	private showRefusal(row: Row, reason: string): void {
		row.refusal.setText(reason);
		row.input.addClass("is-invalid");
		row.input.setAttribute("aria-invalid", "true");
	}

	private clearRefusal(row: Row): void {
		row.refusal.empty();
		row.input.removeClass("is-invalid");
		row.input.removeAttribute("aria-invalid");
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

/** E1f: what a failed change says, by whether the new tag was saved before the error. */
function describeFailure(result: Extract<TagChangeResult, { status: "failed" }>): string {
	const reason = asClause(result.message);
	if (!result.settingSaved) return `The tag could not be changed: ${reason}. Nothing was changed.`;
	return `The tag is now ${result.tag}, but the change stopped early: ${reason}. Notes not yet renamed still carry the old tag.`;
}

/** An error message as a clause mid-sentence: first letter lower-cased, no trailing full stop. */
function asClause(message: string): string {
	const text = message.trim().replace(/\.$/, "").trim();
	if (text === "") return UNKNOWN_FAILURE;
	return text.charAt(0).toLowerCase() + text.slice(1);
}

/** A message line under the row, across its width: a polite live region, as the Story files status. */
function message(setting: Setting, cls: string): HTMLElement {
	return setting.settingEl.createDiv({ cls: `sf-et-msg ${cls}`, attr: { role: "status", "aria-live": "polite" } });
}

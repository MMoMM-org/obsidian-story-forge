/**
 * SectionsList — Library › Sections (spec 016 T4.2; mockups C7, P5; SDD ADR-4).
 *
 * One group per kind (`KIND_ORDER` filtered to `SCHEMA_KINDS`, only kinds with sections). Each row:
 * checkbox · name · provenance · engine (imported) · source · ↑/↓ · remove (imported only).
 *
 * - The checkbox is the section's one switch: it writes `codexSections[kind].off` (ADR-4), never
 *   `ViewRecord.enabled`. ↑/↓ write the kind's full `order`. Both save at once.
 * - Source is what `planSections` says is drawn right now, planned with nothing switched off so an
 *   off row still says what it would be: `view` (the note path in `title`), `built-in list`, or,
 *   for a user section without Dataview, `needs Dataview`.
 * - Remove asks inline (the collections' L8a pattern); confirming deletes the record and its ids
 *   in `codexSections`. The vault note is never touched.
 *
 * Like `LibrarySection`, focus survives a repaint by `data-focus` key and a `gen` counter drops a
 * stale read.
 */

import { Notice, TFile, type App } from "obsidian";
import type { ArtifactRecords } from "artifacts/artifactTypes";
import { getDataviewApi } from "engines/EngineRegistry";
import { SCHEMA_KINDS, type SchemaKind } from "schema/generatedKinds";
import { planSections, type PlannedSection } from "sections/sectionPlan";
import type { ViewRecord } from "store/types";
import type { ViewStore } from "store/ViewStore";
import { KIND_ORDER, type TaggedEntityKind } from "tags/entityTags";
import type { CodexSectionsEntry, PluginSettings } from "types";
import { ENGINE_LABEL, focusByKey, focusedKey } from "./libraryShared";

export interface SectionsListDeps {
	/** Reads whether a view note exists and whether Dataview is ready, as the panel does. Never writes. */
	readonly app: App;
	/** The plugin's settings object: the list edits `codexSections` in place, then calls `save`. */
	readonly settings: () => Pick<PluginSettings, "codexSections">;
	readonly save: () => Promise<void>;
	readonly views: Pick<ViewStore, "getViews" | "deleteRecord">;
	readonly artifacts: () => ArtifactRecords;
	/** "+ Import from vault…" (C7). Absent: no add row. */
	readonly importFromVault?: () => void;
}

/** A kind's group heading (C7). */
const KIND_GROUP_LABEL: Readonly<Record<TaggedEntityKind, string>> = {
	character: "Characters",
	location: "Locations",
	object: "Objects",
	lore: "Lore",
	scene: "Scenes",
	plotline: "Plotlines",
	book: "Books",
};

const GROUP_KINDS: readonly SchemaKind[] = KIND_ORDER.filter((k): k is TaggedEntityKind & SchemaKind =>
	(SCHEMA_KINDS as readonly string[]).includes(k),
);

interface Row {
	readonly kind: SchemaKind;
	readonly section: PlannedSection;
	readonly on: boolean;
	/** The user section's record; absent for a built-in. */
	readonly record?: ViewRecord;
}

const SOURCE_LABEL: Record<PlannedSection["source"]["type"], string> = {
	view: "view",
	native: "built-in list",
	"hidden-needs-dataview": "needs Dataview",
};

export class SectionsList {
	private host: HTMLElement | null = null;
	private gen = 0;
	/** `kind:id` of the row whose removal is being asked. */
	private confirming: string | null = null;
	private pendingFocus: string | null = null;

	constructor(private readonly d: SectionsListDeps) {}

	async render(host: HTMLElement): Promise<void> {
		this.host = host;
		await this.refresh();
	}

	/** Drop any read still in flight: the page was hidden, so nothing may paint after this. */
	suspend(): void {
		this.gen++;
	}

	async refresh(): Promise<void> {
		const host = this.host;
		if (!host) return;
		const gen = ++this.gen;
		let model: Map<SchemaKind, Row[]>;
		try {
			const views = await this.d.views.getViews();
			if (gen !== this.gen) return;
			model = this.model(views);
		} catch (err) {
			// The other Library lists stay usable: this one is left as it was.
			console.error("[StoryForge] could not read the Codex sections", err);
			return;
		}
		this.paint(host, model);
	}

	// --- model ---------------------------------------------------------------

	private model(views: Record<string, ViewRecord>): Map<SchemaKind, Row[]> {
		const { app } = this.d;
		const stored = this.d.settings().codexSections;
		const dataviewReady = getDataviewApi(app)?.index?.initialized === true;
		const fileExists = (path: string): boolean => app.vault.getAbstractFileByPath(path) instanceof TFile;
		const byKind = new Map<SchemaKind, Row[]>();
		for (const kind of GROUP_KINDS) {
			const entry = stored[kind];
			// Planned with nothing off: an off row keeps its place and says what it would draw.
			const plan = planSections(kind, {
				settings: { codexSections: { [kind]: { order: entry?.order ?? [], off: [] } } },
				views,
				artifacts: this.d.artifacts(),
				fileExists,
				// The Library lists sources, not empty states.
				viewEmpty: () => "native",
				dataviewReady,
			});
			if (plan.length === 0) continue;
			const off = new Set(entry?.off ?? []);
			byKind.set(kind, plan.map((section) => ({
				kind,
				section,
				on: !off.has(section.id),
				...(section.builtIn ? {} : { record: views[section.id] }),
			})));
		}
		return byKind;
	}

	// --- paint ---------------------------------------------------------------

	private paint(host: HTMLElement, byKind: Map<SchemaKind, Row[]>): void {
		this.pendingFocus ??= focusedKey(host);
		host.empty();
		for (const [kind, rows] of byKind) {
			const label = KIND_GROUP_LABEL[kind];
			const group = host.createDiv({ cls: "sf-cs-group", attr: { role: "group", "aria-label": label, "data-kind": kind } });
			group.createDiv({ cls: "sf-cs-kind", text: label, attr: { "aria-hidden": "true" } });
			rows.forEach((row, i) => this.paintItem(group, row, i === 0, i === rows.length - 1));
		}
		this.paintAdd(host);
		const key = this.pendingFocus;
		this.pendingFocus = null;
		focusByKey(host, key);
	}

	private paintItem(group: HTMLElement, row: Row, first: boolean, last: boolean): void {
		const { kind, section } = row;
		const key = `${kind}:${section.id}`;
		const where = KIND_GROUP_LABEL[kind];
		const item = group.createDiv({
			cls: row.on ? "sf-lb-item sf-cs-item" : "sf-lb-item sf-cs-item is-off",
			attr: { "data-section-id": section.id },
		});
		const line = item.createDiv({ cls: "sf-lb-row" });
		const box = line.createEl("input", {
			cls: "sf-lb-cb",
			attr: { type: "checkbox", "aria-label": `Show ${section.label} in ${where}`, "data-focus": `cs-cb:${key}` },
		});
		box.checked = row.on;
		box.addEventListener("change", () => { void this.onToggle(row, box.checked); });
		line.createSpan({ cls: "sf-lb-name", text: section.label });
		line.createSpan({ cls: section.builtIn ? "sf-lb-prov is-builtin" : "sf-lb-prov", text: section.builtIn ? "built-in" : "imported" });
		if (row.record) line.createSpan({ cls: "sf-lb-eng", text: ENGINE_LABEL[row.record.engine] });
		line.createSpan({ cls: "sf-lb-break" });
		this.paintSource(line, section);
		const ord = line.createSpan({ cls: "sf-cs-ord" });
		this.paintMove(ord, row, "up", first);
		this.paintMove(ord, row, "down", last);
		if (row.record) this.paintRemove(line, row, key);
		if (this.confirming === key && row.record) this.paintConfirm(item, row, key);
	}

	private paintSource(line: HTMLElement, section: PlannedSection): void {
		const src = section.source;
		const el = line.createSpan({ cls: src.type === "view" ? "sf-cs-src is-view" : "sf-cs-src", text: SOURCE_LABEL[src.type] });
		if (src.type === "view") el.title = src.path;
	}

	private paintMove(ord: HTMLElement, row: Row, dir: "up" | "down", disabled: boolean): void {
		const btn = ord.createEl("button", {
			cls: `sf-cs-move sf-cs-${dir}`,
			text: dir === "up" ? "↑" : "↓",
			attr: {
				type: "button",
				"aria-label": `Move ${row.section.label} ${dir} in ${KIND_GROUP_LABEL[row.kind]}`,
				"data-focus": `cs-${dir}:${row.kind}:${row.section.id}`,
			},
		});
		btn.disabled = disabled;
		btn.addEventListener("click", () => { void this.onMove(row, dir); });
	}

	private paintRemove(line: HTMLElement, row: Row, key: string): void {
		const confirming = this.confirming === key;
		const rm = line.createEl("button", {
			cls: "sf-lb-action is-remove",
			text: "Remove",
			attr: {
				type: "button",
				"aria-label": `Remove ${row.section.label} from ${KIND_GROUP_LABEL[row.kind]}`,
				"aria-expanded": String(confirming),
				"data-focus": `cs-remove:${key}`,
			},
		});
		rm.addEventListener("click", () => this.onRemoveClick(key));
	}

	private paintConfirm(item: HTMLElement, row: Row, key: string): void {
		const qId = `sf-cs-q-${row.kind}-${row.section.id}`;
		const box = item.createDiv({ cls: "sf-lb-confirm", attr: { role: "group", "aria-labelledby": qId } });
		const q = box.createDiv({ attr: { id: qId } });
		q.createEl("b", { text: `Remove ${row.section.label} from the Library?` });
		q.appendText(" It leaves the Codex tab. Your note ");
		q.createEl("code", { text: row.record?.source ?? "" });
		q.appendText(" stays in your vault. Nothing is deleted.");
		const bt = box.createDiv({ cls: "sf-lb-bt" });
		const ok = bt.createEl("button", { cls: "sf-lb-btn is-warn", text: "Remove", attr: { type: "button" } });
		const cancel = bt.createEl("button", { cls: "sf-lb-btn", text: "Cancel", attr: { type: "button", "data-focus": `cs-cancel:${key}` } });
		ok.addEventListener("click", () => { void this.onConfirmRemove(row); });
		cancel.addEventListener("click", () => { void this.closeConfirm(key); });
		box.addEventListener("keydown", (e) => { if (e.key === "Escape") void this.closeConfirm(key); });
	}

	private paintAdd(host: HTMLElement): void {
		const importFromVault = this.d.importFromVault;
		if (!importFromVault) return;
		const add = host.createDiv({ cls: "sf-cs-add" });
		const imp = add.createEl("button", { cls: "sf-lb-addbtn", text: "+ Import from vault…", attr: { type: "button", "data-focus": "cs-add" } });
		imp.addEventListener("click", () => importFromVault());
	}

	// --- handlers ------------------------------------------------------------

	private entry(kind: SchemaKind): CodexSectionsEntry {
		const sections = this.d.settings().codexSections;
		const entry = sections[kind] ?? { order: [], off: [] };
		sections[kind] = entry;
		return entry;
	}

	private async onToggle(row: Row, on: boolean): Promise<void> {
		const entry = this.entry(row.kind);
		const off = entry.off.filter((id) => id !== row.section.id);
		entry.off = on ? off : [...off, row.section.id];
		await this.saveAndRepaint(`cs-cb:${row.kind}:${row.section.id}`);
	}

	private async onMove(row: Row, dir: "up" | "down"): Promise<void> {
		const host = this.host;
		if (!host) return;
		const ids = [...host.querySelectorAll<HTMLElement>(`.sf-cs-group[data-kind="${row.kind}"] .sf-cs-item`)]
			.map((el) => el.dataset["sectionId"] ?? "");
		const from = ids.indexOf(row.section.id);
		const to = dir === "up" ? from - 1 : from + 1;
		if (from < 0 || to < 0 || to >= ids.length) return;
		[ids[from], ids[to]] = [ids[to]!, ids[from]!];
		this.entry(row.kind).order = ids;
		// At the end of the list the pressed arrow is disabled: focus goes to the other one.
		const edge = dir === "up" ? to === 0 : to === ids.length - 1;
		const focusDir = edge ? (dir === "up" ? "down" : "up") : dir;
		await this.saveAndRepaint(`cs-${focusDir}:${row.kind}:${row.section.id}`);
	}

	private onRemoveClick(key: string): void {
		const closing = this.confirming === key;
		this.confirming = closing ? null : key;
		this.pendingFocus = closing ? `cs-remove:${key}` : `cs-cancel:${key}`;
		void this.refresh();
	}

	private async closeConfirm(key: string): Promise<void> {
		this.confirming = null;
		this.pendingFocus = `cs-remove:${key}`;
		await this.refresh();
	}

	private async onConfirmRemove(row: Row): Promise<void> {
		const id = row.section.id;
		this.confirming = null;
		try {
			await this.d.views.deleteRecord(id);
		} catch (err) {
			console.error("[StoryForge] could not remove a Codex section", err);
			new Notice(`Could not remove ${row.section.label}.`);
			this.pendingFocus = `cs-remove:${row.kind}:${id}`;
			await this.refresh();
			return;
		}
		// Its ids leave the stored layout, so a later section with the same id starts fresh.
		for (const entry of Object.values(this.d.settings().codexSections)) {
			entry.order = entry.order.filter((x) => x !== id);
			entry.off = entry.off.filter((x) => x !== id);
		}
		new Notice(`Removed ${row.section.label} from the Library. The note is still in your vault.`);
		await this.saveAndRepaint(`cs-cb:${row.kind}:${this.neighbour(row)}`);
	}

	/** The row after `row` in its kind (or before it, when it was last): where focus goes after a removal. */
	private neighbour(row: Row): string {
		const ids = [...(this.host?.querySelectorAll<HTMLElement>(`.sf-cs-group[data-kind="${row.kind}"] .sf-cs-item`) ?? [])]
			.map((el) => el.dataset["sectionId"] ?? "");
		const at = ids.indexOf(row.section.id);
		return ids[at + 1] ?? ids[at - 1] ?? "";
	}

	private async saveAndRepaint(focus: string): Promise<void> {
		try {
			await this.d.save();
		} catch (err) {
			console.error("[StoryForge] could not save the Codex sections", err);
			new Notice("Could not save the sections. Try again.");
		}
		this.pendingFocus = focus;
		await this.refresh();
	}
}

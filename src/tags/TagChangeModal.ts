/**
 * TagChangeModal — the "Change the {kind} tag" dialog and its progress (spec 011 T8.3), built to the
 * signed-off mockups `docs/XDD/specs/011-configurable-entity-tags/mockups.html` E3a–E3e and E4a.
 *
 * - E3: old → new tag; Notes (count, child tags with an example, the merge line, the fine print);
 *   "Also updated" (story files and catalog installs rewritten, as counts with a Show toggle,
 *   collapsed, D4); "Keeps <old tag>" (edited story files and catalog installs, then the writer's
 *   own collections that still select the old tag; open, D4). Each kept item is a button that cancels
 *   the dialog and opens its file (E3d note). The undo line; Cancel, Only change the
 *   setting, Rename in N notes (D6). No note carries the tag: one primary, Change the tag (PRD F3-AC5).
 * - E4: after a choice the dialog stays open and shows the steps as they run and a progress bar.
 *   No buttons and no ✕; Escape does nothing (D3). `finish()` closes it.
 * - Cancel, Escape and ✕ resolve null before a choice (PRD F3-AC4). First focus is on Cancel.
 *
 * DOM safety: element helpers only. No inline styles: the bar's width is a CSS custom property.
 *
 * @ref spec 011 SDD/User Interface & UX, Primary Flow steps 5-7
 * @ref PRD/F3-AC1, F3-AC4, F3-AC5, F3-AC6, F3-AC9, F4-AC4, F5-AC3, F7-AC1, F7-AC2
 */
import { Modal, type App } from "obsidian";
import type { TagChangeChoice, TagChangeProgress } from "./applyTagChange";
import { tagSuffix } from "./entityTags";
import type { OwnCollectionHit, TagChangePlan } from "./planTagChange";
import type { TagChangeConfirmation, TagChangeServiceDeps } from "./TagChangeService";

type Phase = "choosing" | "applying" | "done";

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The file name without folder and extension: how a catalog install is named (E3a "collections by name"). */
function baseName(path: string): string {
	const base = path.slice(path.lastIndexOf("/") + 1);
	const dot = base.lastIndexOf(".");
	return dot > 0 ? base.slice(0, dot) : base;
}

const ENGINE_NOTE: Record<OwnCollectionHit["engine"], string> = { bases: "", "dataview-dql": " (Dataview)", dataviewjs: " (DataviewJS)" };

/** The Property the rename changes, shown as code in the fine print (E3a). */
const TAGS_PROPERTY = "tags";

let listIds = 0;

/** What the plan rewrites and what it keeps, split once. */
interface PlanParts {
	readonly files: readonly string[];
	readonly keptFiles: readonly string[];
	readonly collections: readonly string[];
	/** Paths of the edited catalog installs; shown by name, opened by path. */
	readonly keptCollections: readonly string[];
}

function partsOf(plan: TagChangePlan): PlanParts {
	return {
		files: plan.storyFiles.filter((f) => f.action === "retag").map((f) => f.path),
		keptFiles: plan.storyFiles.filter((f) => f.action === "skip-edited").map((f) => f.path),
		collections: plan.catalog.filter((c) => c.action === "retag").map((c) => baseName(c.path)),
		keptCollections: plan.catalog.filter((c) => c.action === "skip-edited").map((c) => c.path),
	};
}

/** "3 story files and 1 collection" for what is rewritten; empty when nothing is. */
function rewrittenPhrase(parts: PlanParts): string {
	const bits: string[] = [];
	if (parts.files.length > 0) bits.push(plural(parts.files.length, "story file", "story files"));
	if (parts.collections.length > 0) bits.push(plural(parts.collections.length, "collection", "collections"));
	return bits.join(" and ");
}

export class TagChangeModal extends Modal {
	private phase: Phase = "choosing";
	private resolve: ((choice: TagChangeChoice | null) => void) | null = null;
	private readonly parts: PlanParts;
	private steps: HTMLElement[] = [];
	private notesStep: HTMLElement | null = null;
	private bar: { box: HTMLElement; fill: HTMLElement } | null = null;

	constructor(app: App, private readonly plan: TagChangePlan) {
		super(app);
		this.parts = partsOf(plan);
	}

	/** Open the dialog; resolves with the choice (the dialog stays open, applying) or null (closed). */
	choose(): Promise<TagChangeChoice | null> {
		return new Promise((resolve) => {
			this.resolve = resolve;
			this.open();
		});
	}

	onOpen(): void {
		this.modalEl.addClass("sf-tag-modal");
		this.setTitle(`Change the ${this.plan.kind} tag`);
		this.renderChoice();
	}

	/** Escape and ✕ call this: ignored while applying (D3). */
	close(): void {
		if (this.phase === "applying") return;
		super.close();
	}

	onClose(): void {
		this.contentEl.empty();
		this.settleChoice(null);
	}

	/** Show the notes renamed so far (E4a). */
	showProgress(done: number, total: number): void {
		for (const step of this.steps) step.removeClass("is-now");
		for (const step of this.steps) if (step !== this.notesStep) step.addClass("is-done");
		if (this.notesStep !== null) {
			this.notesStep.addClass("is-now");
			this.notesStep.setText(`Renaming notes: ${done} of ${total}`);
		}
		if (this.bar === null) return;
		this.bar.box.setAttribute("aria-valuemax", String(total));
		this.bar.box.setAttribute("aria-valuenow", String(done));
		const pct = total === 0 ? 100 : Math.round((done / total) * 100);
		this.bar.fill.setCssProps({ "--sf-tag-progress": `${pct}%` });
	}

	/** Applying has ended: every step reads done, then the dialog closes. */
	finish(): void {
		this.phase = "done";
		for (const step of this.steps) step.removeClass("is-now");
		for (const step of this.steps) step.addClass("is-done");
		this.modalEl.removeClass("sf-tag-applying");
		this.close();
	}

	private settleChoice(choice: TagChangeChoice | null): void {
		const resolve = this.resolve;
		this.resolve = null;
		resolve?.(choice);
	}

	private pick(choice: TagChangeChoice): void {
		this.phase = "applying";
		this.modalEl.addClass("sf-tag-applying");
		this.renderApplying(choice);
		this.settleChoice(choice);
	}

	// --- E3 -------------------------------------------------------------------

	private body(): HTMLElement {
		this.contentEl.empty();
		const body = this.contentEl.createDiv({ cls: "sf-tag-body" });
		const chg = body.createDiv({ cls: "sf-tag-chg" });
		chg.createSpan({ cls: "sf-tag-pill sf-tag-old", text: this.plan.from });
		chg.appendText("→");
		chg.createSpan({ cls: "sf-tag-pill", text: this.plan.to });
		return body;
	}

	private renderChoice(): void {
		const body = this.body();
		this.renderNotes(body);
		this.renderAlso(body);
		this.renderKeeps(body);
		if (this.plan.noteCount > 0) body.createDiv({ cls: "sf-tag-fine", text: "You can undo all of this in one step." });
		this.renderFoot();
	}

	private section(body: HTMLElement, heading: string): HTMLElement {
		const sec = body.createDiv({ cls: "sf-tag-sec" });
		sec.createEl("h5", { text: heading });
		return sec;
	}

	private renderNotes(body: HTMLElement): void {
		const { from, noteCount } = this.plan;
		const sec = this.section(body, "Notes");
		if (noteCount === 0) {
			sec.createDiv({ cls: "sf-tag-line", text: `No note carries #${from}.` });
			return;
		}
		const line = sec.createDiv({ cls: "sf-tag-line" });
		line.createSpan({ cls: "sf-tag-n", text: plural(noteCount, "note", "notes") });
		line.appendText(` ${noteCount === 1 ? "carries" : "carry"} #${from}.`);
		this.renderChildLine(sec);
		this.renderMerge(sec);
		if (this.plan.childCount > 0) this.renderFinePrint(sec);
	}

	private renderChildLine(sec: HTMLElement): void {
		const { childCount, to } = this.plan;
		if (childCount === 0) return;
		const uses = `${childCount} of them ${childCount === 1 ? "uses" : "use"} a child tag`;
		const example = this.childExample();
		const text = example === null ? `${uses}.` : `${uses}, such as ${example.tag} → #${to}${example.suffix}.`;
		sec.createDiv({ cls: "sf-tag-line sf-tag-sub", text });
	}

	/** The first inline child tag in the plan, for the example; null when children are only in frontmatter. */
	private childExample(): { tag: string; suffix: string } | null {
		for (const note of this.plan.notes) {
			for (const occ of note.inline) {
				if (occ.match !== "child") continue;
				const suffix = tagSuffix(occ.tag.slice(1), this.plan.from);
				if (suffix !== null) return { tag: occ.tag, suffix };
			}
		}
		return null;
	}

	private renderMerge(sec: HTMLElement): void {
		const { mergeCount, from, to } = this.plan;
		if (mergeCount === 0) return;
		const merge = sec.createDiv({ cls: "sf-tag-merge" });
		merge.createEl("b", { text: `${plural(mergeCount, "note", "notes")} already ${mergeCount === 1 ? "carries" : "carry"} #${to}.` });
		merge.appendText(` Renaming merges #${from} into #${to}; afterwards Story Forge cannot tell the two groups apart.`);
	}

	private renderFinePrint(sec: HTMLElement): void {
		const fine = sec.createDiv({ cls: "sf-tag-fine" });
		fine.appendText("Renaming changes the ");
		fine.createEl("code", { text: TAGS_PROPERTY });
		fine.appendText(
			` Property and inline #tags. Tags in code, links and URLs are left alone, and so are tags that only start the same, like #${this.plan.from}s.`,
		);
	}

	private renderAlso(body: HTMLElement): void {
		const { files, collections } = this.parts;
		if (files.length === 0 && collections.length === 0) return;
		const sec = this.section(body, this.plan.noteCount > 0 ? "Also updated, with either choice" : "Also updated");
		if (files.length > 0) this.toggledLine(sec, plural(files.length, "story file", "story files"), "", files, true);
		if (collections.length > 0) this.toggledLine(sec, plural(collections.length, "collection", "collections"), " from the repo", collections, false);
	}

	/** A count with a Show toggle; the list below it starts collapsed (D4). */
	private toggledLine(sec: HTMLElement, count: string, after: string, items: readonly string[], asCode: boolean): void {
		const line = sec.createDiv({ cls: "sf-tag-line" });
		line.createSpan({ cls: "sf-tag-n", text: count });
		line.appendText(`${after} `);
		const id = `sf-tag-list-${++listIds}`;
		const toggle = line.createEl("button", { cls: "sf-tag-tog", text: "Show", attr: { type: "button", "aria-expanded": "false", "aria-controls": id } });
		const list = sec.createEl("ul", { cls: "sf-tag-list", attr: { id } });
		for (const item of items) {
			const li = list.createEl("li");
			if (asCode) li.createEl("code", { text: item });
			else li.setText(item);
		}
		list.hidden = true;
		toggle.addEventListener("click", () => {
			list.hidden = !list.hidden;
			toggle.setAttribute("aria-expanded", String(!list.hidden));
			toggle.setText(list.hidden ? "Show" : "Hide");
		});
	}

	private renderKeeps(body: HTMLElement): void {
		const { keptFiles, keptCollections } = this.parts;
		const own = this.plan.ownCollections;
		if (keptFiles.length === 0 && keptCollections.length === 0 && own.length === 0) return;
		const sec = this.section(body, `Keeps #${this.plan.from}`);
		if (keptFiles.length > 0 || keptCollections.length > 0) {
			sec.createDiv({ cls: "sf-tag-line sf-tag-keep", text: "You edited these, so Story Forge leaves them as they are:" });
			const list = sec.createEl("ul", { cls: "sf-tag-list" });
			for (const path of keptFiles) this.openButton(list.createEl("li"), path).createEl("code", { text: path });
			for (const path of keptCollections) this.openButton(list.createEl("li"), path).setText(`${baseName(path)} (from the repo)`);
		}
		if (own.length === 0) return;
		sec.createDiv({ cls: "sf-tag-line sf-tag-keep", text: "Your own collections that still select the old tag; edit them yourself:" });
		const list = sec.createEl("ul", { cls: "sf-tag-list" });
		for (const hit of own) {
			const open = this.openButton(list.createEl("li"), hit.path);
			open.appendText(hit.name);
			open.createSpan({ cls: "sf-tag-fine", text: ` · ${hit.path}${ENGINE_NOTE[hit.engine]}` });
		}
	}

	/** A button in `li` that cancels the dialog and opens `path`: a file behind a modal cannot be read. */
	private openButton(li: HTMLElement, path: string): HTMLButtonElement {
		const open = li.createEl("button", { cls: "sf-tag-open", attr: { type: "button", "aria-label": `Open ${path}` } });
		open.addEventListener("click", () => {
			this.close();
			void this.app.workspace.openLinkText(path, "", false);
		});
		return open;
	}

	private renderFoot(): void {
		const foot = this.contentEl.createDiv({ cls: "sf-tag-foot" });
		const button = (text: string, cta = false): HTMLButtonElement =>
			foot.createEl("button", { text, ...(cta ? { cls: "mod-cta" } : {}), attr: { type: "button" } });
		const cancel = button("Cancel");
		cancel.addEventListener("click", () => this.close());
		if (this.plan.noteCount === 0) {
			button("Change the tag", true).addEventListener("click", () => this.pick("setting-only"));
		} else {
			// Rename them… (D2): the setting already uses the new tag, so there is no setting to change.
			if (this.plan.remaining !== true) button("Only change the setting").addEventListener("click", () => this.pick("setting-only"));
			button(`Rename in ${plural(this.plan.noteCount, "note", "notes")}`, true).addEventListener("click", () => this.pick("rename"));
		}
		cancel.focus();
	}

	// --- E4 -------------------------------------------------------------------

	private renderApplying(choice: TagChangeChoice): void {
		const body = this.body();
		const list = body.createEl("ul", { cls: "sf-tag-steps" });
		const step = (text: string): HTMLElement => list.createEl("li", { cls: "sf-tag-step", text });
		this.steps = this.plan.remaining === true ? [] : [step("Setting saved")];
		const rewritten = rewrittenPhrase(this.parts);
		if (rewritten !== "") this.steps.push(step(`${rewritten} updated`));
		if (choice === "rename") {
			this.notesStep = step(`Renaming notes: 0 of ${this.plan.notes.length}`);
			this.steps.push(this.notesStep);
			const box = body.createDiv({
				cls: "sf-tag-prog",
				attr: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(this.plan.notes.length), "aria-valuenow": "0" },
			});
			const fill = box.createDiv({ cls: "sf-tag-bar" });
			fill.createEl("i");
			this.bar = { box, fill };
		}
		this.steps[0]?.addClass("is-now");
		body.createDiv({ cls: "sf-tag-fine", text: "Keep Obsidian open until this finishes." });
	}
}

/**
 * The service's `confirm`, as the dialog: a choice comes with the dialog's progress and a `settle`
 * that closes it once applying has ended.
 */
export function tagChangeDialog(app: App): TagChangeServiceDeps["confirm"] {
	return async (plan) => {
		const modal = new TagChangeModal(app, plan);
		const choice = await modal.choose();
		if (choice === null) return null;
		const progress: TagChangeProgress = (done, total) => modal.showProgress(done, total);
		const confirmation: TagChangeConfirmation = { choice, progress, settle: () => modal.finish() };
		return confirmation;
	};
}

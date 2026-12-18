/**
 * ChapterNameModal — the "New chapter" prompt (spec 019 T2.4), built to the signed-off mockups
 * `docs/XDD/specs/019-kanban-group-by/mockups.html` G5a–G5c.
 *
 * - G5a: prefilled with `suggested` and selected; Enter or Create confirms.
 * - G5b: no suggestion → empty with a placeholder; Create is disabled until a non-blank name is typed.
 * - G5c: a name that already exists → "Chapter 3 already exists. The scene joins it." and the button
 *   "Move to chapter 3". No error: the scene joins that chapter.
 * - Cancel, Escape and ✕ close without a callback. It writes nothing itself (ADR-4): `onCreate`
 *   receives the trimmed name and the caller writes, in its own undo group.
 *
 * @ref spec 019 SDD/Runtime View "Secondary flow: New chapter", ADR-4
 * @ref PRD/F4 AC-2
 */
import { Modal, type App } from "obsidian";
import { GROUPINGS } from "./boardGrouping";

/** The chapter's column label: "Chapter 3" for a value starting with a digit, else as written. */
const chapterLabel = (name: string): string => GROUPINGS.chapter.label({ kind: "text", text: name }, []);

export class ChapterNameModal extends Modal {
	constructor(
		app: App,
		private readonly sceneTitle: string,
		private readonly suggested: string,
		private readonly existing: readonly string[],
		private readonly onCreate: (name: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("sf-chapter-modal");
		this.setTitle("New chapter");
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("p", { text: `Move “${this.sceneTitle}” to a new chapter.` });
		const input = contentEl.createEl("input", {
			cls: "sf-chapter-input",
			attr: { type: "text", placeholder: "Chapter name", "aria-label": "Chapter name" },
		});
		input.value = this.suggested;
		const hint = contentEl.createDiv({ cls: "sf-chapter-hint", attr: { "aria-live": "polite" } });
		const foot = contentEl.createDiv({ cls: "modal-button-container" });
		foot.createEl("button", { text: "Cancel", attr: { type: "button" } }).addEventListener("click", () => this.close());
		const create = foot.createEl("button", { cls: "mod-cta", attr: { type: "button" } });

		const name = (): string => input.value.trim();
		const confirm = (): void => {
			const chosen = name();
			if (chosen === "") return;
			this.close();
			this.onCreate(chosen);
		};
		const sync = (): void => {
			const chosen = name();
			create.disabled = chosen === "";
			const exists = chosen !== "" && this.existing.includes(chosen);
			hint.setText(exists ? `${chapterLabel(chosen)} already exists. The scene joins it.` : "");
			hint.hidden = !exists;
			// "Chapter 3" mid-sentence is "chapter 3"; a text chapter keeps its own case.
			const label = chapterLabel(chosen);
			create.setText(exists ? `Move to ${label === chosen ? chosen : `chapter ${chosen}`}` : "Create");
		};

		input.addEventListener("input", sync);
		input.addEventListener("keydown", (evt) => {
			if (evt.key !== "Enter" || evt.isComposing) return;
			evt.preventDefault();
			confirm();
		});
		create.addEventListener("click", confirm);
		sync();
		input.focus();
		input.select();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

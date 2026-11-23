/**
 * LibraryTagFields — a built-in's Tag field in Settings › Library › configure (spec 011 T8.5,
 * signed-off mockup E2a, PRD F1-AC2).
 *
 * The field shows its kind's entity tag and edits that one value (one fact, one place): it commits
 * through `TagChangeService.request(kind, raw, "configure")`, the same flow as the Entity tags group
 * (E1, ADR-66), and never writes a collection setting. What it shows afterwards, and its keys, are
 * the group's (`tagFieldFeedback`): a refusal under the field as in E1c, a failure as in E1f, the
 * typed text kept while the dialog is open (T8.4 decision).
 *
 * The configure panels are repainted from the stores on every change, so this object keeps what a
 * repaint would lose: each kind's field as last drawn (its saved tag, unsaved text and message) and
 * which kinds have a request in flight. A repaint whose tag did not change puts the text and the
 * message back; a result lands on the field as drawn when it arrives.
 *
 * DOM safety: element helpers only; no inline styles (classes in styles.css).
 *
 * @ref spec 011 mockups.html E2a, E1c, E1f
 * @ref PRD/F1-AC2
 */
import type { App } from "obsidian";
import type { TaggedEntityKind } from "../tags/entityTags";
import type { TagChangeResult, TagChangeService } from "../tags/TagChangeService";
import { attachTagSuggest } from "./suggesters";
import { showTagChangeResult, showTagMessage, tagMessageLine, wireTagField, type TagFieldView } from "./tagFieldFeedback";

export interface LibraryTagFieldsDeps {
	readonly app: App;
	/** The one way a tag field changes a tag (ADR-66). */
	readonly changes: Pick<TagChangeService, "request">;
	/** The vault's tags, for the field's suggestions. */
	readonly vaultTags: () => readonly string[];
	/** Open Settings › Scope with `kind`'s Entity tags field focused and selected (E1d). */
	readonly openEntityTags: (kind: TaggedEntityKind) => void;
}

/** A drawn field: what it shows when nothing is pending, its input and its message line. */
interface Field extends TagFieldView {
	saved: string;
}

export class LibraryTagFields {
	private readonly fields = new Map<TaggedEntityKind, Field>();
	/** Kinds with a request in flight: a second commit of the same field is not sent. */
	private readonly busy = new Set<TaggedEntityKind>();

	constructor(private readonly deps: LibraryTagFieldsDeps) {}

	/** Draw `kind`'s field showing `tag` into `cell`; `tag:<kind>` is its focus key (the S98 deep link). */
	attach(cell: HTMLElement, kind: TaggedEntityKind, ariaLabel: string, tag: string): void {
		const input = cell.createEl("input", {
			cls: "sf-lb-input",
			attr: { type: "text", "aria-label": ariaLabel, "data-focus": `tag:${kind}` },
		});
		input.value = tag;
		const field: Field = { input, message: tagMessageLine(cell, "sf-et-refusal"), saved: tag };
		restore(this.fields.get(kind), field);
		this.fields.set(kind, field);
		// The last committed value: the Library holds a repaint while a focused field differs from it.
		input.dataset["committed"] = input.value;
		attachTagSuggest(this.deps.app, input, this.deps.vaultTags);
		wireTagField(field, {
			saved: () => field.saved,
			commit: (raw) => {
				input.dataset["committed"] = raw;
				void this.commit(kind, raw);
			},
		});
	}

	/** The "Scope › Entity tags" link (E2a): Settings › Scope with `kind`'s field focused (E1d). */
	open(kind: TaggedEntityKind): void {
		this.deps.openEntityTags(kind);
	}

	/** The tab was hidden: the next open starts from the tags in force. */
	forget(): void {
		this.fields.clear();
	}

	private async commit(kind: TaggedEntityKind, raw: string): Promise<void> {
		if (this.busy.has(kind)) return;
		this.busy.add(kind);
		try {
			this.settle(kind, await this.deps.changes.request(kind, raw, "configure"));
		} finally {
			this.busy.delete(kind);
		}
	}

	/** Show the result on the field as drawn now (a registry change may have repainted it). */
	private settle(kind: TaggedEntityKind, result: TagChangeResult): void {
		if (result.status === "failed") console.debug(`[StoryForge] Library: the ${kind} tag change failed: ${result.message}`);
		const field = this.fields.get(kind);
		if (field === undefined) return;
		const saved = showTagChangeResult(field, result);
		if (saved !== null) field.saved = saved;
		field.input.dataset["committed"] = field.input.value;
	}
}

/** Put `old`'s unsaved text and message on `next` when both were drawn against the same tag. */
function restore(old: Field | undefined, next: Field): void {
	if (old === undefined || old.saved !== next.saved) return;
	const reason = old.message.textContent ?? "";
	if (old.input.value === old.saved && reason === "") return;
	next.input.value = old.input.value;
	if (reason !== "") showTagMessage(next, reason);
}

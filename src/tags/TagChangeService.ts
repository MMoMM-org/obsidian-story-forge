/**
 * TagChangeService — the one way a tag field changes an entity tag (spec 011 T8.2, SDD Primary Flow
 * steps 1-6, Error Handling; ADR-66; PRD F3, Rule 3).
 *
 * `request(kind, raw, source)` runs one request at a time: a second one waits until the first has
 * finished, its dialog included, and is then validated and planned against the tags the first one
 * left in force. Per request: validate (refused → the reason, nothing else), unchanged → nothing,
 * plan, then the dialog (`confirm`; cancel → nothing written), then `apply` with the choice. A plan
 * with no notes, story files, catalog installs or own collections skips the dialog and applies
 * "setting-only" (SDD Primary Flow step 5), so `confirm` only ever sees a plan worth showing.
 *
 * The field (T8.4) shows the current value until the request resolves, then the result's `tag`, the
 * kind's tag in force afterwards. The dialog (T8.3) and progress are injected. The dialog stays open
 * while the change applies (mockup E4): its answer carries its own progress and a `settle` the
 * service calls once applying has ended, done or failed. `completed` then gets every applied
 * change, the dialog's or an empty plan's, for the completion notice (E5).
 *
 * @ref spec 011 SDD/Interface Specifications — TagChangeService
 * @ref spec 011 SDD/ADR-66
 */
import { applyTagChange, type TagChangeChoice, type TagChangeOutcome, type TagChangeProgress } from "./applyTagChange";
import type { EntityTags, TaggedEntityKind } from "./entityTags";
import type { TagChangePlan } from "./planTagChange";
import { validateEntityTag } from "./validateEntityTag";

export { applyTagChange };
export type { TagChangeChoice, TagChangeOutcome, TagChangeProgress };

/** Where the request came from: the Entity tags group, a collection's Tag field, or Change tag. */
export type TagChangeSource = "entity-tags" | "configure" | "change-tag";

/**
 * What a request did, with `tag`: the kind's tag in force afterwards (what the field shows).
 * `refused`: invalid or taken, shown under the field. `cancelled`: the dialog was closed.
 * `failed`: an unexpected error; `settingSaved` says whether the new tag is in force.
 */
export type TagChangeResult =
	| { readonly status: "refused"; readonly reason: string; readonly tag: string }
	| { readonly status: "unchanged"; readonly tag: string }
	| { readonly status: "cancelled"; readonly tag: string }
	| { readonly status: "done"; readonly outcome: TagChangeOutcome; readonly tag: string }
	| { readonly status: "failed"; readonly message: string; readonly settingSaved: boolean; readonly tag: string };

/** The dialog's answer when it stays open to show the change applying (mockup E4). */
export interface TagChangeConfirmation {
	readonly choice: TagChangeChoice;
	/** Progress while applying; when absent, the service's own `progress`. */
	readonly progress?: TagChangeProgress;
	/** Called once applying has ended, done or failed: the dialog closes. */
	readonly settle?: () => void;
}

export interface TagChangeServiceDeps {
	readonly registry: { current(): EntityTags };
	/** `planTagChange` over the vault as it is now. */
	readonly plan: (kind: TaggedEntityKind, from: string, to: string) => Promise<TagChangePlan>;
	/** The tag change dialog: the choice (alone, or with the dialog's progress), or null for cancel. */
	readonly confirm: (plan: TagChangePlan, source: TagChangeSource) => Promise<TagChangeChoice | TagChangeConfirmation | null>;
	/** `applyTagChange` bound to the plugin's writers. */
	readonly apply: (plan: TagChangePlan, choice: TagChangeChoice, progress?: TagChangeProgress) => Promise<TagChangeOutcome>;
	readonly progress?: TagChangeProgress;
	/** Every applied change, after the dialog has closed: the completion notice (E5). */
	readonly completed?: (outcome: TagChangeOutcome) => void;
}

/** True when the dialog would have nothing to show: no notes, story files, catalog installs or own collections. */
export function isEmptyPlan(plan: TagChangePlan): boolean {
	return plan.noteCount === 0 && plan.storyFiles.length === 0 && plan.catalog.length === 0 && plan.ownCollections.length === 0;
}

function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export class TagChangeService {
	private tail: Promise<unknown> = Promise.resolve();

	constructor(private readonly deps: TagChangeServiceDeps) {}

	/** Change `kind`'s tag to `raw`; resolves after a refusal, cancel or completion. Never rejects. */
	request(kind: TaggedEntityKind, raw: string, source: TagChangeSource): Promise<TagChangeResult> {
		const run = this.tail.then(() => this.run(kind, raw, source));
		this.tail = run.catch(() => undefined);
		return run;
	}

	private tagOf(kind: TaggedEntityKind): string {
		return this.deps.registry.current()[kind];
	}

	/** The tag in force, or `fallback` when the registry cannot say (a failure is being reported). */
	private tagOrElse(kind: TaggedEntityKind, fallback: string): string {
		try {
			return this.tagOf(kind);
		} catch {
			return fallback;
		}
	}

	private async run(kind: TaggedEntityKind, raw: string, source: TagChangeSource): Promise<TagChangeResult> {
		let from = "";
		let to: string | null = null;
		try {
			from = this.tagOf(kind);
			const valid = validateEntityTag(raw, kind, this.deps.registry.current());
			if (!valid.ok) return { status: "refused", reason: valid.reason, tag: from };
			if (valid.tag === from) return { status: "unchanged", tag: from };
			to = valid.tag;
			return await this.change(kind, from, to, source);
		} catch (err) {
			console.debug(`[StoryForge] TagChangeService: the ${kind} tag change from ${source} failed`, err);
			const tag = this.tagOrElse(kind, from);
			return { status: "failed", message: messageOf(err), settingSaved: to !== null && tag === to, tag };
		}
	}

	private async change(kind: TaggedEntityKind, from: string, to: string, source: TagChangeSource): Promise<TagChangeResult> {
		const plan = await this.deps.plan(kind, from, to);
		const answer = isEmptyPlan(plan) ? "setting-only" : await this.deps.confirm(plan, source);
		if (answer === null) return { status: "cancelled", tag: this.tagOf(kind) };
		const { choice, progress = this.deps.progress, settle } = typeof answer === "string" ? { choice: answer } : answer;
		let outcome: TagChangeOutcome;
		try {
			outcome = await this.deps.apply(plan, choice, progress);
		} finally {
			settle?.();
		}
		this.report(outcome);
		return { status: "done", outcome, tag: this.tagOf(kind) };
	}

	/** The notice is UI: one that throws must not turn a completed change into a failure. */
	private report(outcome: TagChangeOutcome): void {
		try {
			this.deps.completed?.(outcome);
		} catch (err) {
			console.debug("[StoryForge] TagChangeService: the completion notice failed", err);
		}
	}
}

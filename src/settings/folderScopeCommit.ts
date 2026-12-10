/**
 * folderScopeCommit — when a folder field's live edits become one undo step (spec 015 T4.1).
 *
 * The Included and Excluded folders fields save on every keystroke. Enter, a DOM `change` (leaving
 * the field) or closing the settings commits: `from` is the scope the curated Bases were last
 * resolved for, `to` the saved scope now. Both fields share this one coordinator:
 * - `focus` snapshots `from`, unless a failed commit still holds the older one (so committing again
 *   retries instead of being a no-op);
 * - Enter commits even when the value is unchanged since focus (a browser fires no `change` then),
 *   and closing the settings commits while a failure is pending, so both retry a failed commit. The
 *   Enter commit runs after the keypress's whole dispatch: a `change` in that dispatch (the Enter's
 *   own, or the folder popover picking a suggestion) carries the final value and commits it instead,
 *   so an Enter is one commit of the full value, never of the typed prefix;
 * - commits run one at a time, each after the keystroke's save has landed;
 * - a commit that threw, or left a file it could not write, keeps `from`; one whose only skips are
 *   Bases the writer edited, moved or deleted advances it; editing back to `from` clears a failure.
 *
 * @ref docs/XDD/specs/015-folder-scope/solution.md (Runtime View — Primary Flow steps 1-3, Gotchas)
 */
import { RETAG_SKIP } from "catalog/CatalogService";
import type { FolderScopeChangeResult } from "scoping/applyFolderScopeChange";
import { sameFolderScope, type FolderScope } from "scoping/folderScope";

/** Records the saved change `from` → `to` as one step; `main.ts` binds `applyFolderScopeChange`. */
export type CommitFolderScope = (from: FolderScope, to: FolderScope) => Promise<FolderScopeChangeResult>;

export class FolderScopeCommit {
	/** The scope the installs were resolved for; null until a field is first focused. */
	private baseline: FolderScope | null = null;
	private failed = false;
	/** An edit saved since the last commit: closing the tab commits it. */
	private dirty = false;
	/** Enter was pressed and its deferred commit has not run; a `change` before then takes it over. */
	private enterPending = false;
	/** Enter committed; a `change` the same keypress fires later is not a second commit. */
	private enterCommitted = false;
	private saving: Promise<unknown> = Promise.resolve();
	private queue: Promise<void> = Promise.resolve();

	constructor(private readonly current: () => FolderScope, private readonly apply: CommitFolderScope | undefined) {}

	/** A folder field gained focus. */
	focus(): void {
		this.enterCommitted = false;
		if (!this.failed) this.baseline = this.current();
	}

	/** A keystroke started `save`; the next commit waits for it. */
	edited(save: Promise<unknown>): void {
		this.dirty = true;
		this.enterCommitted = false;
		this.saving = save;
	}

	/** Enter went down in a folder field; `enter()` follows once the keypress's dispatch is over. */
	enterPressed(): void {
		this.enterPending = true;
	}

	/** Enter's deferred commit: commits even an unchanged value, so a failed commit is retried. */
	enter(): Promise<void> {
		if (!this.enterPending) return this.queue;
		this.enterPending = false;
		// Stays true after an Enter on an unchanged field (no `change` comes to clear it): safe, since
		// the next edit or focus clears it, and the only `change` that can come first is this Enter's.
		this.enterCommitted = true;
		return this.commit();
	}

	/** A DOM `change`: leaving the field, an Enter's own, or the popover picking a suggestion. */
	changed(): Promise<void> {
		this.enterPending = false;
		if (!this.enterCommitted) return this.commit();
		this.enterCommitted = false;
		return this.queue;
	}

	/** Commit after the commits already queued. Never rejects. */
	commit(): Promise<void> {
		this.dirty = false;
		this.queue = this.queue.then(() => this.run());
		return this.queue;
	}

	/** The tab is closing: commit an edit nothing has committed yet, or retry a failed commit. */
	flush(): Promise<void> {
		return this.dirty || this.failed ? this.commit() : this.queue;
	}

	private async run(): Promise<void> {
		await this.saving.catch(() => undefined);
		const from = this.baseline;
		if (from === null || this.apply === undefined) return;
		const to = this.current();
		if (sameFolderScope(from, to)) {
			this.failed = false;
			return;
		}
		const ok = await this.succeeded(this.apply, from, to);
		this.failed = !ok;
		this.baseline = ok ? to : from;
	}

	/**
	 * True when every Base was rewritten, kept because the writer edited it, or is missing (moved or
	 * deleted: notice N9, which offers no retry). The notice already reported a failure.
	 */
	private async succeeded(apply: CommitFolderScope, from: FolderScope, to: FolderScope): Promise<boolean> {
		try {
			const result = await apply(from, to);
			return result.skipped.every((s) => s.reason === RETAG_SKIP.edited || s.reason === RETAG_SKIP.missing);
		} catch (err) {
			console.debug("[StoryForge] Folder change: could not commit", err);
			return false;
		}
	}
}

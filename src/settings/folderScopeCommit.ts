/**
 * folderScopeCommit — when a folder field's live edits become one undo step (spec 015 T4.1).
 *
 * The Included and Excluded folders fields save on every keystroke. A DOM `change` (Enter, or
 * leaving the field) or closing the settings commits: `from` is the scope the curated Bases were
 * last resolved for, `to` the saved scope now. Both fields share this one coordinator:
 * - `focus` snapshots `from`, unless a failed commit still holds the older one (so committing again
 *   retries instead of being a no-op);
 * - commits run one at a time, each after the keystroke's save has landed;
 * - a commit that threw, or left a file it could not write, keeps `from`; one whose only skips are
 *   Bases the writer edited advances it.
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
	private saving: Promise<unknown> = Promise.resolve();
	private queue: Promise<void> = Promise.resolve();

	constructor(private readonly current: () => FolderScope, private readonly apply: CommitFolderScope | undefined) {}

	/** A folder field gained focus. */
	focus(): void {
		if (!this.failed) this.baseline = this.current();
	}

	/** A keystroke started `save`; the next commit waits for it. */
	edited(save: Promise<unknown>): void {
		this.dirty = true;
		this.saving = save;
	}

	/** Commit after the commits already queued. Never rejects. */
	commit(): Promise<void> {
		this.dirty = false;
		this.queue = this.queue.then(() => this.run());
		return this.queue;
	}

	/** Commit an edit no `change` has committed yet (the tab is closing). */
	flush(): Promise<void> {
		return this.dirty ? this.commit() : this.queue;
	}

	private async run(): Promise<void> {
		await this.saving.catch(() => undefined);
		const from = this.baseline;
		if (from === null || this.apply === undefined) return;
		const to = this.current();
		if (sameFolderScope(from, to)) return;
		const ok = await this.succeeded(this.apply, from, to);
		this.failed = !ok;
		this.baseline = ok ? to : from;
	}

	/** True when every Base was rewritten or deliberately kept (edited). The notice already reported a failure. */
	private async succeeded(apply: CommitFolderScope, from: FolderScope, to: FolderScope): Promise<boolean> {
		try {
			const result = await apply(from, to);
			return result.skipped.every((s) => s.reason === RETAG_SKIP.edited);
		} catch (err) {
			console.debug("[StoryForge] Folder change: could not commit", err);
			return false;
		}
	}
}

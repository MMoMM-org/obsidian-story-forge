/**
 * sectionSources — what the Codex section plan reads while the panel renders (spec 016 T3.5).
 *
 * The plan is computed synchronously inside a renderer, but view records live behind the async
 * `ViewStore`. They are kept as a snapshot that follows every store write; only the newest read
 * may land, so a slow older one cannot undo it. Settings and artifact records are already held in
 * memory by the plugin and are read through.
 *
 * Plugin load awaits `ready`, so it is bounded: a first read that hangs never blocks the load. The
 * sections plan from the empty snapshot meanwhile, and the read still lands when it resolves.
 */

import type { ArtifactRecords } from "artifacts/artifactTypes";
import type { ViewRecord } from "store/types";
import type { ViewStore } from "store/ViewStore";
import type { PluginSettings } from "types";

/** Read at render time, so a settings, view or install change reaches the next render. */
export interface SectionSources {
	settings: () => Pick<PluginSettings, "codexSections">;
	views: () => Record<string, ViewRecord>;
	artifacts: () => ArtifactRecords;
}

/**
 * The view records and settings as the sections plan from them, and a signal after each newer read
 * has landed or the settings were saved. A view redraws on the signal, not on the store's own: then
 * it never plans from the previous records.
 */
export interface SectionViewsFeed {
	views: () => Record<string, ViewRecord>;
	settings: () => Pick<PluginSettings, "codexSections">;
	/**
	 * `listener` runs after a read has landed in the snapshot, and after the settings were saved
	 * (Library › Sections writes `codexSections` in place, then saves); returns the unsubscribe.
	 */
	onRefreshed: (listener: () => void) => () => void;
}

export interface SectionSourcesWiring {
	readonly sources: SectionSources;
	readonly feed: SectionViewsFeed;
	/** Resolves once the first read of the view records has landed or failed, or the timeout passed. */
	readonly ready: Promise<void>;
	/** The plugin saved its settings: the feed's listeners run, so a `codexSections` change redraws. */
	settingsSaved(): void;
	dispose(): void;
}

/** How long plugin load waits for the first read before it goes on with the empty snapshot. */
export const SECTION_SOURCES_READY_TIMEOUT_MS = 1000;

export function wireSectionSources(
	store: Pick<ViewStore, "getViews" | "subscribe">,
	settings: () => Pick<PluginSettings, "codexSections">,
	artifacts: () => ArtifactRecords,
	options: { readyTimeoutMs?: number } = {},
): SectionSourcesWiring {
	let views: Record<string, ViewRecord> = {};
	const refreshed = new Set<() => void>();
	const notify = (): void => {
		for (const listener of [...refreshed]) {
			try {
				listener();
			} catch (err) {
				console.warn("[StoryForge] Codex sections: a refresh listener threw.", err);
			}
		}
	};
	let requested = 0;
	let applied = 0;
	const refresh = async (): Promise<void> => {
		const mine = ++requested;
		try {
			const next = await store.getViews();
			if (mine < applied) return;
			applied = mine;
			views = next;
		} catch (err) {
			console.warn("[StoryForge] Codex sections: the view records could not be read.", err);
			return;
		}
		notify();
	};
	const unsubscribe = store.subscribe(() => { void refresh(); });
	let timer: number | undefined;
	const timeout = new Promise<void>((resolve) => {
		timer = window.setTimeout(resolve, options.readyTimeoutMs ?? SECTION_SOURCES_READY_TIMEOUT_MS);
	});
	const ready = Promise.race([refresh(), timeout]).finally(() => { window.clearTimeout(timer); });
	const current = (): Record<string, ViewRecord> => views;
	return {
		sources: { settings, views: current, artifacts },
		feed: {
			views: current,
			settings,
			onRefreshed: (listener) => {
				refreshed.add(listener);
				return () => { refreshed.delete(listener); };
			},
		},
		ready,
		settingsSaved: notify,
		dispose: () => {
			window.clearTimeout(timer);
			unsubscribe();
			refreshed.clear();
		},
	};
}

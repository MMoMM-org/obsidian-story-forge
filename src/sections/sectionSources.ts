/**
 * sectionSources — what the Codex section plan reads while the panel renders (spec 016 T3.5).
 *
 * The plan is computed synchronously inside a renderer, but view records live behind the async
 * `ViewStore`. They are kept as a snapshot that follows every store write; only the newest read
 * may land, so a slow older one cannot undo it. Settings and artifact records are already held in
 * memory by the plugin and are read through.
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

export interface SectionSourcesWiring {
	readonly sources: SectionSources;
	/** Resolves once the first read of the view records has landed (or failed). */
	readonly ready: Promise<void>;
	dispose(): void;
}

export function wireSectionSources(
	store: Pick<ViewStore, "getViews" | "subscribe">,
	settings: () => Pick<PluginSettings, "codexSections">,
	artifacts: () => ArtifactRecords,
): SectionSourcesWiring {
	let views: Record<string, ViewRecord> = {};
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
		}
	};
	const unsubscribe = store.subscribe(() => { void refresh(); });
	return {
		sources: { settings, views: () => views, artifacts },
		ready: refresh(),
		dispose: unsubscribe,
	};
}

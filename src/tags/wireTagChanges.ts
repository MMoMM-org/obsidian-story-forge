/**
 * wireTagChanges — the plugin's `TagChangeService`, bound to the real registry, stores, journal and
 * writers (spec 011 T8.2). `main.ts` calls it once; the tag fields (T8.4, T8.5) call `request`.
 *
 * Everything is read per request: the tags, folders and records in force when a change is planned,
 * and a `CatalogService` built for that request (it follows the curated-folder setting, as the
 * catalog browser's does).
 */
import type { App } from "obsidian";
import { executePlan } from "../artifacts/executePlan";
import type { ArtifactStore } from "../artifacts/ArtifactStore";
import type { ArtifactFolders, ArtifactIndex } from "../artifacts/artifactTypes";
import type { CatalogService } from "../catalog/CatalogService";
import type { FolderScope } from "../scoping/folderScope";
import type { ViewStore } from "../store/ViewStore";
import type { UndoJournal } from "../undo/undoJournal";
import { applyTagChange, type ApplyTagChangeDeps, type TagChangeOutcome, type TagChangeProgress } from "./applyTagChange";
import type { EntityTagRegistry } from "./EntityTagRegistry";
import { planTagChange } from "./planTagChange";
import { TagChangeService, type TagChangeServiceDeps } from "./TagChangeService";

export interface TagChangeWiringDeps {
	readonly app: App;
	readonly registry: EntityTagRegistry;
	readonly journal: Pick<UndoJournal, "beginStep" | "recordEntry" | "commitStep" | "discardStep">;
	readonly artifactStore: ArtifactStore;
	readonly artifactIndex: ArtifactIndex;
	readonly viewStore: ViewStore;
	/** The story-file folders in force. */
	readonly folders: () => ArtifactFolders;
	/** The folder scope in force (spec 015): catalog installs re-resolve with it. */
	readonly folderScope: () => FolderScope;
	readonly pluginVersion: string;
	/** A catalog service for one request. */
	readonly catalog: () => CatalogService;
	/** The tag change dialog (`tagChangeDialog`). */
	readonly confirm: TagChangeServiceDeps["confirm"];
	readonly progress?: TagChangeProgress;
	/** The completion notice (`showTagChangeNotice`). */
	readonly completed?: (outcome: TagChangeOutcome) => void;
}

function applyDeps(d: TagChangeWiringDeps): ApplyTagChangeDeps {
	const { app, artifactStore: store, pluginVersion } = d;
	return {
		app,
		registry: d.registry,
		journal: d.journal,
		storyFiles: (items, tags, sink) => executePlan(items, { folders: d.folders(), tags }, { app, store, pluginVersion }, sink),
		catalog: d.catalog(),
		folderScope: d.folderScope(),
	};
}

export function wireTagChanges(d: TagChangeWiringDeps): TagChangeService {
	return new TagChangeService({
		registry: d.registry,
		plan: (kind, from, to, opts) => planTagChange(d.app, kind, from, to, {
			tags: d.registry.current(),
			folders: d.folders(),
			folderScope: d.folderScope(),
			artifactIndex: d.artifactIndex,
			artifactRecords: d.artifactStore.all(),
			views: () => d.viewStore.getViews(),
			catalog: d.catalog(),
		}, opts),
		confirm: d.confirm,
		apply: (plan, choice, progress) => applyTagChange(plan, choice, applyDeps(d), progress),
		...(d.progress === undefined ? {} : { progress: d.progress }),
		...(d.completed === undefined ? {} : { completed: d.completed }),
	});
}

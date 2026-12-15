/**
 * NativeScopingEngine — always-available fallback engine.
 *
 * Dispatches to per-kind panel renderers via renderPanel (T3.5).
 * Wires PanelDeps (onOpenLink, collapsed, toggleCollapse) from the injected App.
 * NOT a registry entry — held directly on SidebarView as the fallback.
 *
 * @ref SDD/ADR-1 (native fallback held separately; NOT in EngineRegistry)
 * @ref SDD/ADR-2 (PanelDeps injected; engine wires onOpenLink)
 * @ref SDD/ADR-7 (teardown order: teardown → body.empty() → render)
 * @ref PRD/AC-F1.4
 * @ref T3.5
 */

import { TFile, type App } from "obsidian";
import type { NoteContext } from "scoping/NoteContext";
import type { ViewRecord } from "store/types";
import type { EngineRenderOptions, QueryEngine } from "engines/QueryEngine";
import type { FileClassSource } from "fileclass/fileClassVault";
import { createLinkedImageResolver } from "panel/assetResolver";
import { resolveTileField } from "panel/tileField";
import { renderPanel } from "panel/renderPanel";
import { buildPanelCollections } from "panel/collectionSections";
import type { LibraryCollection } from "library/collectionStore";
import type { PanelDeps } from "panel/renderPanel";
import { getDataviewApi } from "engines/EngineRegistry";
import { isSchemaKind, readSfEmpty } from "store/types";
import { planSections } from "sections/sectionPlan";
import { runSectionQuery } from "sections/SectionQuery";
import { fillKindSections } from "sections/SectionSlots";
import type { SectionSources } from "sections/sectionSources";

export class NativeScopingEngine implements QueryEngine {
	/** Discriminant sentinel — "native" is NOT a ViewRecord.engine value. */
	readonly kind = "native" as const;

	/** In-memory collapse state, persists across re-renders on this engine instance. */
	readonly collapsed: Record<string, boolean> = {};

	/** Reference to the last rendered container, for teardown. */
	private lastEl: HTMLElement | null = null;

	/** Render generation: a teardown or a newer render makes a pending section result stale. */
	private renderGen = 0;

	/** Built deps for last render — exposed as _lastDeps for testing. */
	_lastDeps: PanelDeps | null = null;

	/**
	 * @param fileClasses  the plugin's FileClass cache. Omitted, the panel uses the
	 *        native field names only.
	 * @param library  the Library's collections as last read (T7.1d3). Omitted, the panel keeps
	 *        its own link groupings instead of one section per built-in collection.
	 * @param sections  where the Codex kind sections are planned from (spec 016). Omitted, every
	 *        renderer draws its native section inline, as before sections became views.
	 * @param openSections  opens Settings › Library, where the Sections list is: the Dataview hint's
	 *        link (spec 016 T4.2, P6). Omitted, the hint has no link.
	 */
	constructor(
		private readonly app: App,
		private readonly fileClasses?: FileClassSource,
		private readonly library?: () => readonly LibraryCollection[],
		private readonly sections?: SectionSources,
		private readonly openSections?: () => void,
	) {}

	/**
	 * Render entity context from NoteContext into `el` using the per-kind renderer.
	 *
	 * @param view  ViewRecord (may be null when no view is selected) — not used for rendering content.
	 * @param ctx   NoteContext with entities to render.
	 * @param el    Container element to render into.
	 * @param options  `isCurrent`: the caller's render guard (SidebarView's generation); a view
	 *        section's result that returns once it is false is dropped (spec 016, ADR-6).
	 */
	async render(
		_view: ViewRecord | null,
		ctx: NoteContext,
		el: HTMLElement,
		options: EngineRenderOptions = {},
	): Promise<void> {
		this.lastEl = el;
		const gen = ++this.renderGen;
		const callerCurrent = options.isCurrent ?? ((): boolean => true);
		const current = (): boolean => gen === this.renderGen && callerCurrent();

		const deps = this._buildDeps(ctx, el, current);
		this._lastDeps = deps;

		renderPanel(ctx, el, deps);
	}

	/**
	 * Empty the last rendered container.
	 * Safe to call before any render() (no-op when lastEl is null).
	 */
	teardown(): void {
		this.renderGen++;
		if (this.lastEl) {
			this.lastEl.empty();
			this.lastEl = null;
		}
		this._lastDeps = null;
	}

	// ---------------------------------------------------------------------------
	// Private helpers
	// ---------------------------------------------------------------------------

	/** Build the PanelDeps for a render pass. */
	private _buildDeps(ctx: NoteContext, el: HTMLElement, isCurrent: () => boolean): PanelDeps {
		const deps: PanelDeps = {
			onOpenLink: (path: string): void => {
				void this.app.workspace.openLinkText(path, ctx.activeFile.path, false);
			},
			collapsed: this.collapsed,
			toggleCollapse: (sectionId: string): void => {
				this.collapsed[sectionId] = !this.collapsed[sectionId];
				el.empty();
				renderPanel(ctx, el, deps); // same deps: the tile field resolved for this render stands
			},
			// Same "vault path or URL?" answer as the Codex Cards
			// (src/panel/assetResolver.ts), but a link that resolves to nothing gives
			// "" so the tile draws its monogram instead of a broken image.
			resolveAsset: createLinkedImageResolver(this.app, ctx.activeFile.path),
			// FileClass resolution reads metadataCache synchronously: nothing to await.
			tileField: this._tileField(ctx),
			collections: this.library ? buildPanelCollections(this.app, this.library()) : undefined,
		};
		const sources = this.sections;
		if (sources) {
			deps.kindSections = (sectionsEl: HTMLElement, sectionsCtx: NoteContext): void => {
				this._fillKindSections(sectionsEl, sectionsCtx, deps, sources, isCurrent);
			};
		}
		return deps;
	}

	/** Plan the kind's sections (spec 016) and fill them; an unknown kind has none. */
	private _fillKindSections(
		el: HTMLElement,
		ctx: NoteContext,
		deps: PanelDeps,
		sources: SectionSources,
		isCurrent: () => boolean,
	): void {
		const kind = ctx.activeKind;
		if (!isSchemaKind(kind)) return;
		const dvApi = getDataviewApi(this.app);
		const plan = planSections(kind, {
			settings: sources.settings(),
			views: sources.views(),
			artifacts: sources.artifacts(),
			fileExists: (path) => this.app.vault.getAbstractFileByPath(path) instanceof TFile,
			viewEmpty: (path) => {
				const file = this.app.vault.getAbstractFileByPath(path);
				return readSfEmpty(file instanceof TFile ? this.app.metadataCache.getFileCache(file)?.frontmatter?.["sf-empty"] : undefined);
			},
			dataviewReady: dvApi?.index?.initialized === true,
		});
		fillKindSections(el, ctx, deps, plan, isCurrent, {
			query: (viewPath, subjectPath) => runSectionQuery(this.app, viewPath, subjectPath),
			dv: dvApi?.value,
			...(this.openSections ? { openSections: this.openSections } : {}),
		});
	}

	/** The field drawing this note's tile (FileClass Media field, else native). */
	private _tileField(ctx: NoteContext): string | null {
		return resolveTileField(ctx.activeKind, ctx.activeFile, this.fileClasses);
	}
}

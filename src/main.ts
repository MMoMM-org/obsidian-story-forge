import { Plugin, Events, Notice } from "obsidian";
import { SettingsTab } from "settings/SettingsTab";
import { DEFAULT_SETTINGS, normalizeSettings, type PluginSettings } from "types/index";
import { globalFolderScope, type FolderScope } from "scoping/folderScope";
import { applyFolderScopeChange, showFolderScopeNotice, type FolderScopeChangeResult } from "scoping/applyFolderScopeChange";
import { ViewStore } from "store/ViewStore";
import { createDataFile, type DataFile } from "store/dataFileQueue";
import { SidebarView, activateView } from "views/SidebarView";
import { SIDEBAR_VIEW_TYPE, ICON, WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { WorkspaceLeaf } from "obsidian";
import { EngineRegistry } from "engines/QueryEngine";
import { buildEngineRegistry, createEngineFor, getDvSettings } from "engines/EngineRegistry";
import { ConsentGate } from "consent/ConsentGate";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import { createFileClassCache } from "fileclass/fileClassVault";
import { wireSectionSources, type SectionSourcesWiring } from "sections/sectionSources";
import { wireCapabilities } from "library/capabilitiesWiring";
import { ViewImporter } from "import/ViewImporter";
import type { RegisterCommandCallback } from "import/types";
import { registerCodexView, getBasesCapability, isBasesAvailable } from "bases/BasesAdapter";
import { AnvilView, type AnvilLayout } from "anvil/AnvilView";
import { CatalogService } from "catalog/CatalogService";
import { BrowseOfficialModal } from "catalog/BrowseOfficialModal";
import type { CollectionParams } from "library/baseGenerator";
import type { CatalogIndex } from "catalog/catalogTypes";
import { artifactRecordTarget, folderScopeTarget, viewRecordTarget } from "undo/undoTargets";
import { wireUndoJournal } from "undo/wireUndoJournal";
import { wireLibrary, type LibraryWiring } from "library/wireLibrary";
import { openLibrarySettings, openPluginSettings } from "library/openLibrary";
import { buildAnvilCodexOpts } from "anvil/anvilCodexOpts";
import { ArtifactStore } from "artifacts/ArtifactStore";
import { artifactIndex } from "artifacts/artifactIndex";
import { wireStoryFiles } from "artifacts/storyFilesWiring";
import { artifactFoldersOf, type ArtifactIndex } from "artifacts/artifactTypes";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { countStillCarrying, trackPreviousEntityTags } from "tags/previousEntityTags";
import { tagChangeDialog } from "tags/TagChangeModal";
import { showTagChangeNotice } from "tags/tagChangeNotice";
import type { TagChangeService } from "tags/TagChangeService";
import { wireTagChanges } from "tags/wireTagChanges";
import { isSwimlaneKey } from "workspace/workspaceModel";
import catalogIndexRaw from "../dist/catalog-index.json";

// The bundled catalog-index.json is built by `catalog:build` before esbuild
// reads this file. TypeScript infers `engine` as `string` from JSON; the cast
// is safe because build-catalog.mjs validates every entry's engine at build time.
const catalogIndex = catalogIndexRaw as unknown as CatalogIndex;

/** Last path segment of a source path, with a trailing `.md` stripped. */
function basenameNoMd(source: string): string {
	const last = source.split("/").pop() ?? source;
	return last.replace(/\.md$/, "");
}

/** The Notice of a failed layout save (spec 021, SDD/Error Handling). */
const LAYOUT_SAVE_FAILED = "Couldn't save the view layout. It shows now and is lost when Obsidian restarts.";

export default class StoryForgePlugin extends Plugin {
	settings: PluginSettings = DEFAULT_SETTINGS;
	store!: ViewStore;
	/** The one save queue for data.json (T2.2): settings, views and artifacts all write through it. */
	readonly dataFile: DataFile = createDataFile({
		load: () => this.loadData() as Promise<unknown>,
		save: (d: unknown) => this.saveData(d),
	});
	/**
	 * The one entity-tag source (spec 011, ADR-55): every host reads tags through it. It reads
	 * `settings.entityTags` live, so it is usable once `loadSettings` has run, before anything else.
	 */
	readonly entityTags: EntityTagRegistry = new EntityTagRegistry({
		read: () => this.settings.entityTags,
		save: async (entityTags) => {
			this.settings = { ...this.settings, entityTags };
			await this.saveSettings();
		},
	});
	/** Install records for the shipped vault artifacts (spec 010, ADR-40). Reading only: nothing here writes a vault file. */
	readonly artifactStore: ArtifactStore = new ArtifactStore(this.dataFile);
	/** The artifact index bundled into main.js (ADR-38): what can be set up, with no network. */
	readonly artifactIndex: ArtifactIndex = artifactIndex;
	/** The one shared Library: collection store, change signal and a synchronous snapshot (T7.1d1). */
	library!: LibraryWiring;
	/** Spec 011 T8.2 (ADR-66): every tag field changes an entity tag through `request`, one at a time. */
	tagChanges!: TagChangeService;

	/** Spec 016: the Codex section sources; told after every settings save (PRD F7 AC-2/3). */
	private sectionSources: SectionSourcesWiring | null = null;
	/** True from a failed layout save until the next good one: one Notice per run of failures. */
	private _layoutSaveFailed = false;

	/** Tracks which view-ids have a registered command-palette entry. */
	readonly _commandIds: Set<string> = new Set();

	async onload(): Promise<void> {
		// Views share the one data.json save queue with settings (T2.2).
		this.store = new ViewStore(this.dataFile);

		await this.loadSettings();

		// Spec 011 T8.4: remember each kind's tag before a change, for the Entity tags row's
		// "N notes still carry <old tag>" line and its Rename them… (mockup E1b, D2).
		this.register(trackPreviousEntityTags(this.entityTags, {
			read: () => this.settings.previousEntityTags,
			save: async (previousEntityTags) => {
				this.settings = { ...this.settings, previousEntityTags };
				await this.saveSettings();
			},
		}));

		// Spec 010 (CON-4): load the install records only. Nothing is set up unasked.
		await this.artifactStore.load();

		// The Library (T7.1d1): one CollectionStore for the settings tab and both hosts.
		// `migrate()` runs here, once, after the data is loaded and before any view renders.
		this.library = await wireLibrary(this, this.store, this.entityTags);

		// The one FileClass cache (T6.4): every consumer below reads through it, so
		// a scan is shared and a FileClass change reaches all of them at once.
		const fileClasses = createFileClassCache(
			this.app,
			() => this.settings.fileClassesFolder,
			(ref) => { this.registerEvent(ref); },
		);
		// A change still pending must not reach a view that unload has already torn down.
		this.register(() => { fileClasses.dispose(); });

		// Spec 010 T3.3 (ADR-42): the story files dialog, its status and the command. One wiring
		// for the command, the capability screen and the settings tab. Nothing is written unasked.
		const storyFiles = wireStoryFiles({
			app: this.app,
			settings: () => this.settings,
			saveSettings: async (patch) => {
				this.settings = { ...this.settings, ...patch };
				await this.saveSettings();
			},
			setScope: (patch) => this.library.collections.setScope(patch),
			dismissHint: (id) => { this._dismissHint(id); },
			store: this.artifactStore,
			index: this.artifactIndex,
			pluginVersion: this.manifest.version,
			// Spec 011 (ADR-59): story files are written with the tags in force, read at call time.
			tags: () => this.entityTags.current(),
		});
		this.addCommand(storyFiles.command);

		// T7.4 (PRD F8, ADR-36): the capability screen — once on the first Anvil or Workbench
		// open, and from the Library's "What Story Forge can use…".
		const capabilities = wireCapabilities({
			app: this.app,
			getBasesCapability: () => getBasesCapability(this),
			countFileClasses: () => fileClasses.count(),
			getFileClassesFolder: () => this.settings.fileClassesFolder,
			getDismissedHints: () => this.settings.dismissedHints,
			dismissHint: (id) => { this._dismissHint(id); },
			getStoryFilesStatus: storyFiles.getStatus,
			openStoryFiles: () => { storyFiles.open(); },
		});

		// The undo journal (spec 009, ADR-43): created once, loaded before the settings tab
		// exists, released on unload. The Workbench and the Anvil receive it below. Mod+Z acts
		// only while one of them is the active view (ADR-37).
		const journal = await wireUndoJournal(this, () =>
			this.app.workspace.getActiveViewOfType(AnvilView)
			?? this.app.workspace.getActiveViewOfType(SidebarView), {
			entityTags: this.entityTags,
			folderScope: folderScopeTarget(() => this.settings, this.library.collections),
			managed: { artifacts: artifactRecordTarget(this.artifactStore), views: viewRecordTarget(this.store) },
		});

		// Construct the shared engine infrastructure injected into SidebarView
		// and SettingsTab. Registry starts empty; populated in onLayoutReady and
		// the late-join dataview:api-ready handler (SDD Flow A).
		// Spec 016 (ADR-6): the Codex kind sections are planned from these while the panel renders.
		const sections = wireSectionSources(this.store, () => this.settings, () => this.artifactStore.all());
		this.sectionSources = sections;
		this.register(() => {
			this.sectionSources = null;
			sections.dispose();
		});
		// Bounded: a hanging first read never blocks load; the sections plan from an empty snapshot.
		await sections.ready;
		// The settings tab is built last (it needs everything above); the Anvil's "Manage in settings…"
		// and "Change tag", and the Codex Dataview hint, deep-link into it, and only ever run after
		// onload has finished.
		let settingsTab: SettingsTab | null = null;
		const nativeEngine = new NativeScopingEngine(
			this.app,
			fileClasses,
			() => this.library.snapshot(),
			sections.sources,
			// C2/P6: the hint's "Sections in the Library…" opens the Library entry (#75: no anchor).
			() => { openLibrarySettings(this.app, this.manifest.id, settingsTab); },
		);
		const registry = new EngineRegistry([]);

		// DvSettingsReader: wraps getDvSettings (CON-8 any-cast isolated to
		// src/engines/EngineRegistry.ts). Re-read on every call — no cache.
		const dvSettings = {
			isDvJsEnabled: (): boolean => getDvSettings(this.app).enableDataviewJs,
		};

		// The two seams below only serve records installed before T7.3, which still carry a
		// `generated` block (ConsentGate._evaluateGeneratedCollection → classify). T7.3
		// (reduced, 2026-11-13) dropped settings-driven regeneration: no upstream template
		// checksum exists (null = "cannot tell, do not nag") and the params are the empty
		// ones those records were installed with, so classify() never answers `reconsent`
		// or `regenerate` for them. New curated `.base` installs have no `generated` block.
		const getCurrentSourceChecksum = async (): Promise<string | null> => null;
		const legacyGeneratedParams: CollectionParams = { tag: "", excludedFolders: [] };

		const gate = new ConsentGate(
			this.app,
			registry,
			dvSettings,
			this.store,
			getCurrentSourceChecksum,
			() => legacyGeneratedParams,
		);
		// Import from vault never offers a note the story files installed (spec 016, user decision).
		const importer = new ViewImporter(this.app, this.store, () => this.artifactStore.all());

		// registerCommand + removeCommand callbacks passed to SettingsTab/BindModal.
		const registerCommand: RegisterCommandCallback = this._registerViewCommand.bind(this);

		// Register the sidebar panel view type — inject all M2 deps via closure.
		this.registerView(
			SIDEBAR_VIEW_TYPE,
			(leaf: WorkspaceLeaf) => new SidebarView(
				leaf,
				registry,
				gate,
				nativeEngine,
				this.store,
				() => this.settings.linkClickAction,
				() => globalFolderScope(this.settings),
				fileClasses,
				journal,
				this.library,
				capabilities.onViewOpened,
				() => this.entityTags.current(),
				sections.feed,
				() => this.settings.writtenFrom,
			),
		);

		// Register the main-area AnvilView (M5): Timeline rail + Plotlines list.
		this.registerView(
			WORKSPACE_VIEW_TYPE,
			(leaf: WorkspaceLeaf) => {
				// T5.1 discharges the 2026-07-31 "inspect is inert" decision: the
				// seam is fed here, at the construction site, so the Anvil's
				// inspect is visible in the wiring rather than only in a default.
				// It resolves to THIS view's editor pane — no other leaf is
				// opened, revealed or re-targeted (PRD/F2).
				const view: AnvilView = new AnvilView(leaf, {
					drill: (file) => { view.inspect(file); },
					onOpened: capabilities.onViewOpened,
					undo: journal,
					settings: {
						getLinkClickAction: () => this.settings.linkClickAction,
						getCardTitleOpensNote: () => this.settings.cardTitleOpensNote,
						getFolderScope: () => globalFolderScope(this.settings),
						getEntityTags: () => this.entityTags.current(),
					},
					editor: {
						// ADR-33: the dock is a persisted setting, changed only by the
						// pane's own dock tool — never by a resize.
						getDock: () => this.settings.editorDock,
						// T5.3, T6.4: where the pane gets the field declarations it renders.
						fileClasses,
						onDockChange: (dock) => {
							// Operational state (CON-2) — never written to a note's frontmatter.
							this.settings = { ...this.settings, editorDock: dock };
							void this.saveSettings();
						},
					},
					board: {
						// ADR-5: per scope; an absent scope is Status, the default.
						// Own keys only: a scope key like "constructor" must not read a prototype
						// member (Object.hasOwn is outside the ES2020 lib this build targets).
						getGroupBy: (scopeKey) => {
							const map = this.settings.boardGroupBy;
							return Object.prototype.hasOwnProperty.call(map, scopeKey) ? map[scopeKey] ?? "status" : "status";
						},
						onGroupByChange: (scopeKey, groupBy) => {
							// Operational state (CON-2) — never written to a note's frontmatter.
							// Status is the default and is not stored: choosing it deletes the entry.
							const { [scopeKey]: _previous, ...rest } = this.settings.boardGroupBy;
							const boardGroupBy = groupBy === "status" ? rest : { ...rest, [scopeKey]: groupBy };
							this.settings = { ...this.settings, boardGroupBy };
							void this._saveOperational();
						},
					},
					timeline: {
						// ADR-6, a copy of `board`: per scope; an absent or stale entry is plotline.
						getSwimlaneBy: (scopeKey) => {
							const map = this.settings.timelineSwimlaneBy;
							const key: unknown = Object.prototype.hasOwnProperty.call(map, scopeKey) ? map[scopeKey] : undefined;
							return isSwimlaneKey(key) ? key : "plotline";
						},
						onSwimlaneByChange: (scopeKey, key) => {
							// Operational state (CON-2) — never written to a note's frontmatter.
							// Plotline is the default and is not stored: choosing it deletes the entry.
							const { [scopeKey]: _previous, ...rest } = this.settings.timelineSwimlaneBy;
							const timelineSwimlaneBy = key === "plotline" ? rest : { ...rest, [scopeKey]: key };
							this.settings = { ...this.settings, timelineSwimlaneBy };
							void this._saveOperational();
						},
					},
					layouts: {
						// Spec 021 ADR-2: read on every render; operational state (CON-2), never a note.
						get: () => this.settings.viewLayouts,
						set: (next) => {
							this.settings = { ...this.settings, viewLayouts: next };
							void this._saveLayouts();
						},
					},
					codex: buildAnvilCodexOpts({
						library: this.library,
						getRecord: async (id) => (await this.store.getViews())[id],
						gate,
						// The Anvil draws with engines of its own; the shared ones belong to the Workbench.
						createEngine: (kind) => createEngineFor(this.app, kind, isBasesAvailable(this)),
						getCardByCollection: () => this.settings.cardByCollection,
						getDisabledCards: () => this.settings.disabledCards,
						onCardSelect: (collectionId, cardId) => {
							// Operational state (CON-2) — never written to a note's frontmatter.
							this.settings = {
								...this.settings,
								cardByCollection: { ...this.settings.cardByCollection, [collectionId]: cardId },
							};
							void this.saveSettings();
						},
						openLibrary: (opts) => { openLibrarySettings(this.app, this.manifest.id, settingsTab, opts); },
						openEntityTags: (kind) => { openPluginSettings(this.app, this.manifest.id, settingsTab, "entity-tags", { focus: kind }); },
					}),
					bases: {
						// T4.6, ADR-36. Reads the cached registration outcome
						// (registerCodexView, called below) + apiVersion — safe to call before
						// that line runs textually because this is a getter, invoked only when
						// the Codex actually renders, by which point onload has completed.
						getCapability: () => getBasesCapability(this),
						getDismissedHints: () => this.settings.dismissedHints,
						onDismissHint: (hintId) => { this._dismissHint(hintId); },
					},
				});
				return view;
			},
		);

		// Ribbon icon — open the Workbench on click. "Story Forge" and
		// "Workbench" are registered brands (eslint.config.mts).
		this.addRibbonIcon(ICON, "Story Forge: open Workbench", () => {
			void activateView(this.app);
		});

		// Command palette entry. id stays "open-panel" (CON-4 analog — renaming
		// a command id would orphan a user's saved hotkey); only the display
		// name changes (T2.6).
		this.addCommand({
			id: "open-panel",
			name: "Open Workbench",
			callback: () => {
				void activateView(this.app);
			},
		});

		// ADR-8: capture Bases availability ONCE at onload — before populateRegistry.
		// registerCodexView registers the "story-forge-codex" Bases view type and
		// caches the boolean (WeakMap<Plugin, boolean>). Do NOT call per-render or
		// inside populateRegistry (which runs twice — layout-ready + late-join).
		//
		// getLinkClickAction is a LIVE getter, not a snapshot — mirrors the same
		// closure passed to SidebarView/AnvilView below, so a Card rendered inside
		// a user's own `.base` honours a Settings change immediately, exactly like
		// those two hosts (ADR-28 parity — see BasesAdapter.ts's doc comment).
		const basesAvailable = registerCodexView(
			this,
			() => this.settings.linkClickAction,
			fileClasses,
			() => this.entityTags.current(),
		);

		// T2.3 (spec 008, PRD F1): the single entry point into the Anvil, opened with
		// the Codex tab selected. Reveals the existing leaf rather than creating a
		// second one — see _openWorkspace.
		this.addCommand({
			id: "open-anvil",
			name: "Open Anvil",
			callback: () => {
				void this._openWorkspace("codex");
			},
		});

		// M5: main-area Timeline / Plotlines views.
		// T2.3: these ids are kept registered as REDIRECTS into the Anvil so a user's
		// existing hotkey binding survives (SDD Risks — hotkeys). Do not remove them.
		this.addCommand({
			id: "open-timeline",
			name: "Open Timeline",
			callback: () => {
				void this._openWorkspace("timeline");
			},
		});
		this.addCommand({
			id: "open-plotlines",
			name: "Open Plotlines",
			callback: () => {
				void this._openWorkspace("plotlines");
			},
		});

		// M6: interactive Kanban / Plotgrid views (same host).
		this.addCommand({
			id: "open-kanban",
			name: "Open board",
			callback: () => {
				void this._openWorkspace("kanban");
			},
		});
		this.addCommand({
			id: "open-plotgrid",
			name: "Open Plotgrid",
			callback: () => {
				void this._openWorkspace("plotgrid");
			},
		});

		// T4.5: the curated catalog modal, opened by the Library's "+ Browse repo…" (T7.2; the
		// "browse-official" command that also opened it was removed in #77). CatalogService receives the bundled
		// catalog-index.json (static import, no fetch), built by catalog:build before esbuild
		// bundles main.ts. It is built per open so an install follows the current "Folder for
		// collections from the repo" setting (P2). Curated files are installed with their tag
		// placeholders resolved against the current entity tags (spec 011 ADR-60) and folder scope (spec 015).
		const catalogService = (): CatalogService => new CatalogService(catalogIndex, {
			app: this.app,
			gate,
			store: this.store,
			curatedBasesFolder: this._getCuratedBasesFolder(),
			tags: () => this.entityTags.current(),
			folders: () => globalFolderScope(this.settings),
		});
		const browseRepo = (): void => {
			new BrowseOfficialModal(this.app, catalogService(), this.store).open();
		};

		// Spec 011 T8.2, T8.3: tag changes, serialised and applied setting-first as one undo step
		// (ADR-66), through the tag change dialog (it shows the progress) and the completion notice.
		this.tagChanges = wireTagChanges({
			app: this.app,
			registry: this.entityTags,
			journal,
			artifactStore: this.artifactStore,
			artifactIndex: this.artifactIndex,
			viewStore: this.store,
			folders: () => artifactFoldersOf(this.settings),
			folderScope: () => globalFolderScope(this.settings),
			pluginVersion: this.manifest.version,
			catalog: catalogService,
			confirm: tagChangeDialog(this.app),
			completed: (outcome) => { showTagChangeNotice(journal, outcome, this.app.workspace.containerEl.ownerDocument); },
		});

		// Spec 015 T4.1: a committed Included/Excluded folders edit (already saved) becomes one undo
		// step that re-resolves the curated Bases using the folders, with the folder-change notice.
		const commitFolderScope = (from: FolderScope, to: FolderScope): Promise<FolderScopeChangeResult> =>
			applyFolderScopeChange(from, to, {
				journal,
				tags: () => this.entityTags.current(),
				catalog: catalogService(),
				notice: (n) => { showFolderScopeNotice(journal, n, this.app.workspace.containerEl.ownerDocument); },
			});

		// Populate registry from a freshly-built EngineRegistry.
		// buildEngineRegistry returns a new EngineRegistry; we extract the
		// three known engine kinds and pass them into the shared registry.replace().
		const populateRegistry = (): void => {
			const built = buildEngineRegistry(this.app, basesAvailable);
			registry.replace(
				(["dataview-dql", "dataviewjs", "bases"] as const)
					.map((k) => built.get(k))
					.filter((e): e is NonNullable<typeof e> => e !== undefined),
			);
		};

		// Populate registry after layout-ready (Dataview may not be initialised yet).
		this.app.workspace.onLayoutReady(() => {
			populateRegistry();

			// Rebuild command-palette entries the user had turned on — Obsidian
			// drops dynamically-added commands on reload. Fire-and-forget.
			void this._restoreViewCommands();

			// Late-join listener: fires if Dataview loads AFTER onLayoutReady.
			// "dataview:api-ready" is a Dataview-emitted custom event not typed in
			// @types/obsidian; cast to Events (the base class) to reach the generic
			// on(name: string, ...) overload. Registered via registerEvent so it is
			// auto-cleaned on unload (ADR-2, CON-2).
			this.registerEvent(
				(this.app.metadataCache as unknown as Events).on("dataview:api-ready", () => {
					populateRegistry();
				}),
			);

			// T7.4: a view restored at startup opened before the layout was ready; it counts now.
			// Registered here, after registerView, so a late enable (layout already ready, callback
			// run at once) already sees our view types.
			capabilities.onLayoutReady();
		});

		settingsTab = new SettingsTab(
			this.app,
			this,
			this.store,
			gate,
			importer,
			registerCommand,
			this._removeViewCommand.bind(this),
			journal,
			// T7.4: "What Story Forge can use…" opens the capability screen (Close only).
			{
				fileClasses, collections: this.library.collections, entityTags: () => this.entityTags.current(),
				openCapabilities: capabilities.openFromSettings, browseRepo, storyFiles, commitFolderScope,
				// Spec 011 T8.4: the Scope tab's Entity tags group (mockup E1).
				entityTagFields: {
					tags: this.entityTags,
					changes: this.tagChanges,
					stillCarry: (kind) => countStillCarrying(this.app, kind, {
						tags: () => this.entityTags.current(),
						previous: () => this.settings.previousEntityTags,
						artifactRecords: () => this.artifactStore.all(),
						views: () => this.store.getViews(),
					}),
				},
			},
		);
		this.addSettingTab(settingsTab);
	}

	// No onunload override: Obsidian releases registered views and the
	// Component base auto-cleans every listener wired via register*/registerEvent.
	// Detaching leaves here would reset the user's panel layout (obsidianmd
	// guidance), so we deliberately do NOT do it.

	// ---------------------------------------------------------------------------
	// Settings helpers
	// ---------------------------------------------------------------------------

	/**
	 * Record a dismissed hint (the Bases hint, the capability screen). Idempotent: a hint already
	 * dismissed is not appended again. Operational state (CON-2) — never written to a note.
	 */
	private _dismissHint(hintId: string): void {
		if (this.settings.dismissedHints.includes(hintId)) return;
		this.settings = { ...this.settings, dismissedHints: [...this.settings.dismissedHints, hintId] };
		void this.saveSettings();
	}

	/**
	 * Return the configured curated bases folder, falling back to the default
	 * "00 Meta/Bases" when the value is absent or empty.
	 *
	 * A null/empty persisted value — e.g. from an older data.json — also falls
	 * back gracefully. No `as unknown` cast needed: curatedBasesFolder is a
	 * first-class field on PluginSettings (added in T4.4).
	 */
	_getCuratedBasesFolder(): string {
		const v = this.settings.curatedBasesFolder;
		return typeof v === "string" && v.length > 0 ? v : "00 Meta/Bases";
	}

	/**
	 * Open the main-area AnvilView at the given layout, selecting that layout's tab.
	 *
	 * T2.3 (spec 008): there is only ever one Anvil leaf. If one is already open, it
	 * is revealed and switched to the requested tab rather than opening a second leaf
	 * — this is what makes `open-anvil` and the four legacy `open-*` ids (M5/M6) true
	 * redirects into the same view instead of each spawning its own tab.
	 *
	 * When creating a new leaf (getLeaf(true), a new tab — avoids clobbering the
	 * user's active note), the initial layout is passed via view state AND applied
	 * directly to the live view (setLayout), so it renders the requested layout
	 * without relying on state round-tripping.
	 */
	async _openWorkspace(layout: AnvilLayout): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(WORKSPACE_VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			// A leaf of WORKSPACE_VIEW_TYPE can exist with `.view` not yet a live
			// AnvilView (e.g. mid-restore during workspace deserialization). Reveal it
			// but deliberately do not retarget the tab in that case — silent, not an
			// error, and pinned by the "not yet a live AnvilView" test below.
			if (existing.view instanceof AnvilView) existing.view.setLayout(layout);
			return;
		}
		const leaf = this.app.workspace.getLeaf(true);
		await leaf.setViewState({ type: WORKSPACE_VIEW_TYPE, active: true, state: { layout } });
		if (leaf.view instanceof AnvilView) leaf.view.setLayout(layout);
		await this.app.workspace.revealLeaf(leaf);
	}

	// ---------------------------------------------------------------------------
	// View command management
	// ---------------------------------------------------------------------------

	/**
	 * Register a command palette entry for a view.
	 * Public for test access; aliased as the registerCommand callback passed to SettingsTab.
	 *
	 * Bug D1 fix: after activating the panel, locate the live SidebarView and
	 * call selectView(viewId) so the correct tab is selected.
	 */
	_registerViewCommand(viewId: string, name: string): void {
		const cmd = this.addCommand({
			id: `view-${viewId}`,
			name,
			callback: () => {
				void (async () => {
					// Stale-command fail-safe: a command whose view was removed since
					// registration must not silently activate the panel. Re-check the
					// store and inform the user instead.
					const views = await this.store.getViews();
					if (!views[viewId]) {
						// "Story Forge" is a proper noun (matches the ribbon label).
						new Notice("This Story Forge collection no longer exists.");
						return;
					}
					await activateView(this.app);
					const leaves = this.app.workspace.getLeavesOfType(SIDEBAR_VIEW_TYPE);
					const leaf = leaves[0];
					if (leaf?.view instanceof SidebarView) {
						await leaf.view.selectView(viewId);
					}
				})();
			},
		});
		// Track the viewId's presence. removeCommand reconstructs the FULL
		// prefixed id (`${manifest.id}:view-${viewId}`) deterministically, so the
		// stored value is never read — a presence Set suffices. Do NOT trust the
		// object addCommand returns (bug c).
		if (cmd) {
			this._commandIds.add(viewId);
		}
	}

	/**
	 * Remove the command palette entry for a view.
	 * Called when a view with a registered command is deleted from the store.
	 * No-op when no command was registered for this viewId.
	 */
	_removeViewCommand(viewId: string): void {
		if (this._commandIds.has(viewId)) {
			// removeCommand AUTO-PREFIXES the id with the plugin id (exactly like
			// addCommand), so pass the LOCAL id `view-${viewId}`. Passing the
			// already-prefixed `${manifest.id}:view-${viewId}` double-prefixes and
			// silently removes nothing (verified live — bug c / uncheck-doesn't-remove).
			this.removeCommand(`view-${viewId}`);
			this._commandIds.delete(viewId);
		}
	}

	/**
	 * Re-create command-palette entries for every view the user had turned on.
	 * Obsidian drops dynamically-added commands on reload, so this runs at
	 * layout-ready to rebuild them with their STABLE ids (so user hotkeys survive).
	 * Falls back to the source's basename when no commandName was chosen.
	 */
	async _restoreViewCommands(): Promise<void> {
		const views = await this.store.getViews();
		for (const [id, rec] of Object.entries(views)) {
			if (rec.command === true) {
				const name = rec.commandLabel ?? rec.commandName ?? basenameNoMd(rec.source);
				this._registerViewCommand(id, name);
			}
		}
	}

	// ---------------------------------------------------------------------------
	// Settings — read-modify-write to preserve sibling `views` in data.json
	// ---------------------------------------------------------------------------

	async loadSettings(): Promise<void> {
		const raw = await this.dataFile.read();
		// normalizeSettings builds this.settings field-by-field from only the keys
		// PluginSettings declares — a stray persisted key (e.g. a removed field like
		// the pre-Phase-3 exampleSetting, G17) cannot ride along (see types/index.ts).
		this.settings = normalizeSettings(raw.settings ?? null);
	}

	/**
	 * Saves operational state (a view preference) without awaiting it. The in-memory value
	 * already changed, so the views follow it this session even when the write fails;
	 * each failed save logs one warning (spec 020, SDD/Error Handling).
	 */
	private _saveOperational(): Promise<void> {
		return this.saveSettings().catch((err: unknown) => {
			console.warn("[StoryForge] Couldn't save the settings.", err);
		});
	}

	/**
	 * Saves a view layout change (spec 021, SDD/Error Handling) straight through the data.json
	 * queue: `saveSettings` would redraw the settings panels on every toggle. The in-memory record
	 * already changed, so the screen keeps it (F4-10). A failure warns every time and shows one
	 * Notice per run of failures; a good save ends the run.
	 */
	private async _saveLayouts(): Promise<void> {
		try {
			await this.dataFile.update((data) => { data.settings = this.settings; });
			this._layoutSaveFailed = false;
		} catch (err: unknown) {
			console.warn("[StoryForge] Couldn't save the view layout.", err);
			if (!this._layoutSaveFailed) new Notice(LAYOUT_SAVE_FAILED);
			this._layoutSaveFailed = true;
		}
	}

	/**
	 * Settings › View layouts "Reset all" (spec 021 F12, Runtime View W6): empty the saved layouts,
	 * save, and redraw every open Anvil from the emptied record. Group by, the swimlane key and the
	 * written threshold stay; no note is written.
	 */
	async resetViewLayouts(): Promise<void> {
		this.settings = { ...this.settings, viewLayouts: {} };
		await this._saveLayouts();
		for (const leaf of this.app.workspace.getLeavesOfType(WORKSPACE_VIEW_TYPE)) {
			if (leaf.view instanceof AnvilView) leaf.view.refreshLayouts();
		}
	}

	/**
	 * Settings › Scene stages "Counts as written from" (spec 020 ADR-4, ADR-5): store the stage in
	 * data.json (a failed save is logged, the in-memory value stays), then redraw every open
	 * Workbench's Navigator. No note is written.
	 */
	async setWrittenFrom(stage: string): Promise<void> {
		this.settings = { ...this.settings, writtenFrom: stage };
		await this._saveOperational();
		for (const leaf of this.app.workspace.getLeavesOfType(SIDEBAR_VIEW_TYPE)) {
			if (leaf.view instanceof SidebarView) leaf.view.refreshNavigator();
		}
	}

	async saveSettings(): Promise<void> {
		// Read-modify-write through the shared queue: keeps the views/artifacts keys and cannot
		// interleave with a ViewStore or ArtifactStore save (T2.2).
		try {
			await this.dataFile.update((data) => { data.settings = this.settings; });
		} finally {
			// The panels read the in-memory settings: they follow a change even when the write failed.
			this.sectionSources?.settingsSaved();
		}
	}
}

/**
 * SettingsTab — Settings › Story Forge on Obsidian's declarative settings API (spec 013, #60;
 * signed-off mockups `docs/XDD/specs/013-declarative-settings/mockups.html` D1–D8).
 *
 * - The root page (D1): the brand header, the two link settings without a heading, the Library
 *   and Entity tags entries, then the groups Vault folders, Scene stages (spec 020), View layouts
 *   (spec 021, mockup S1), Story files and Undo history.
 * - Library and Entity tags are sub-pages drawn by the sections that drew them before
 *   (`LibrarySection`, `CardsSection`, `EntityTagsSection`), so their rows behave as signed off in
 *   specs 008 and 011. Their entries summarise them (`displayValue`), and Entity tags warns while
 *   notes still carry a tag you changed away from (D2).
 * - Obsidian has no public call to open a sub-page (#75): `reveal` opens the root page with the
 *   entry highlighted (D5). A requested configure panel or tag field is ready once the user opens it.
 *
 * Every setting keeps its name, wording, stored key and value; `getControlValue`/`setControlValue`
 * keep the normalisation the hand-built rows did.
 */
import type StoryForgePlugin from "main";
import { type App, PluginSettingTab, Setting, SettingGroup, SettingPage, type SettingDefinitionItem } from "obsidian";
import {
	normalizeLinkClickAction,
	normalizeCardTitleOpensNote,
	normalizeExcludedFolders,
	normalizeIncludedFolders,
	normalizeFileClassesFolder,
	normalizeSchemaFolder,
	normalizeSectionsFolder,
	normalizeTemplatesFolder,
	type PluginSettings,
} from "types/index";

import { HeaderSection } from "./HeaderSection";
import { LibrarySection } from "./LibrarySection";
import { CardsSection } from "./CardsSection";
import { SectionsList } from "./SectionsList";
import { EntityTagsSection, type EntityTagsSectionDeps } from "./EntityTagsSection";
import { LibraryTagFields } from "./libraryTagField";
import { attachFolderSuggest } from "./suggesters";
import { FolderScopeCommit, type CommitFolderScope } from "./folderScopeCommit";
import type { FileClassSource } from "fileclass/fileClassVault";
import type { ViewStore } from "store/ViewStore";
import type { ConsentGate } from "consent/ConsentGate";
import type { ViewImporter } from "import/ViewImporter";
import { ImportPickerModal } from "import/ImportPickerModal";
import type { RegisterCommandCallback } from "import/types";
import type { OwnedUndoJournal } from "undo/undoJournal";
import { showHistoryCleared } from "undo/undoNotice";
import { CollectionStore, type ScopePatch } from "library/collectionStore";
import { normalizeFolderList, type FolderScope } from "scoping/folderScope";
import { createLibraryPort } from "library/settingsPort";
import { createNoteIndex } from "codex/noteIndex";
import type { IndexedNote } from "codex/collectionResolver";
import { createCardKindOf } from "codex/cards/shared";
import { openPluginSettings } from "library/openLibrary";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags, type TaggedEntityKind } from "tags/entityTags";
import type { EntityTagSource } from "tags/EntityTagRegistry";
import { ENTITY_KIND_LABELS } from "tags/validateEntityTag";
import { plural } from "tags/tagText";
import type { StoryFilesStatus } from "artifacts/storyFilesStatus";
import type { StoryFilesWiring } from "artifacts/storyFilesWiring";
import { ScopingService } from "scoping/ScopingService";
import { sceneStages } from "workspace/sceneStages";
import { renderStagesRow, renderWrittenFromRow, STAGES_ROW, WRITTEN_FROM_ROW, type SceneStagesDeps } from "./sceneStagesRows";
import { renderResetLayoutsRow, RESET_ROW } from "./viewLayoutsRow";

/** Callback injected from main.ts to remove a view's command palette entry on deletion. */
export type RemoveCommandCallback = (viewId: string) => void;

/** The part of the undo journal the settings tab drives (spec 009, ADR-48). */
export type UndoHistoryControl = Pick<OwnedUndoJournal, "setPersistence" | "clear">;

/** The story files status and dialog (spec 010 T3.3), from `storyFilesWiring`. */
export interface StoryFilesTabDeps {
	/** The read-only status (S1b). */
	getStatus: () => Promise<StoryFilesStatus>;
	/** Open the setup dialog; `onClose` runs once it has closed. */
	open: (onClose?: () => void) => void;
	/** The Library hints' dismissals: S7a "Don't show again", R3 "Not now" (with the status's pending retags). */
	isHintDismissed: StoryFilesWiring["isHintDismissed"];
	dismissHint: StoryFilesWiring["dismissHint"];
}

/** What the Library page reads beyond the view store. Each member defaults to the plugin's own. */
export interface LibraryDeps {
	collections?: CollectionStore;
	/** The vault's notes with their tags, for the live count in `configure` (P10). */
	notes?: () => readonly IndexedNote[];
	/** The plugin's FileClass cache, so a Card preview draws its tile as the Anvil does. */
	fileClasses?: FileClassSource;
	/** The entity tags in use (spec 011), so a Card preview classifies as the Anvil does. Defaults to the plugin's registry. */
	entityTags?: () => Readonly<EntityTags>;
	/** The "What Story Forge can use…" link: opens the capability screen (T7.4). */
	openCapabilities?: () => void;
	/** "+ Browse repo…" (T7.2): opens the catalog. Absent, the button stays disabled. */
	browseRepo?: () => void;
	/** The Story files row and the Library hint (spec 010). Absent, the button stays disabled. */
	storyFiles?: StoryFilesTabDeps;
	/** The Entity tags page (spec 011 T8.4); the tab adds the app and the vault's tags. Absent, it is not offered. */
	entityTagFields?: Omit<EntityTagsSectionDeps, "app" | "vaultTags">;
	/** Spec 015: records a committed folder change as one undo step. Absent, the folder fields save but commit nothing. */
	commitFolderScope?: CommitFolderScope;
}

/** The two sub-pages, by the name Obsidian shows on their entry and titlebar (D1, D3, D8). */
export const SETTINGS_PAGES = {
	library: "Library",
	"entity-tags": "Entity tags",
} as const;

export type SettingsPageId = keyof typeof SETTINGS_PAGES;

/** What a deep link asks for once its page is opened (P10, E1d). */
export interface RevealOptions {
	/** Library: expand this collection's configure panel and focus its tag field. */
	configure?: string;
	/** Entity tags: focus this type's field and select its text. */
	focus?: TaggedEntityKind;
}

/** Render rows draw their own name and description: Obsidian hands them a bare row. */
const STORY_FILES_ROW = "Set up story files";
/** A comma-separated folder list row (spec 015 mockups F1-F3). */
interface FolderListCopy {
	readonly name: string;
	readonly desc: string;
	readonly placeholder: string;
}
const INCLUDED_FOLDERS: FolderListCopy = {
	name: "Included folders",
	desc: "Comma-separated folders your story lives in. Leave empty for the whole vault. Subfolders count.",
	placeholder: "Whole vault",
};
const EXCLUDED_FOLDERS: FolderListCopy = {
	name: "Excluded folders",
	desc:
		"Comma-separated vault folders left out of every collection and scope view. Excluded wins over Included folders. " +
		"Default: 00 Meta. A collection can use its own list instead (Library › configure).",
	placeholder: "00 Meta",
};
const CLEAR_UNDO = {
	name: "Clear undo history",
	desc: "Empties undo and redo and deletes the stored history. Your notes are not changed.",
} as const;

/** How long a revealed entry stays highlighted (D5). */
const HIGHLIGHT_MS = 2500;
/** A deep link may arrive before Obsidian has drawn the root page: look again this often, this many times. */
const REVEAL_RETRY_MS = 50;
const REVEAL_TRIES = 10;

/** The text-bearing controls whose stored value is normalised on read and write. */
const FOLDER_KEYS = {
	fileClassesFolder: normalizeFileClassesFolder,
	templatesFolder: normalizeTemplatesFolder,
	schemaFolder: normalizeSchemaFolder,
	sectionsFolder: normalizeSectionsFolder,
} as const;

type FolderKey = keyof typeof FOLDER_KEYS;

const isFolderKey = (key: string): key is FolderKey => key in FOLDER_KEYS;

/** A sub-page drawn by a callback; `hide` releases what the drawing subscribed to. */
class DrawnPage extends SettingPage {
	constructor(private readonly draw: (el: HTMLElement) => void, private readonly release: () => void) {
		super();
	}

	display(): void {
		this.containerEl.empty();
		this.containerEl.addClass("sf-settings");
		this.draw(this.containerEl);
	}

	hide(): void {
		this.release();
		super.hide();
	}
}

export class SettingsTab extends PluginSettingTab {
	plugin: StoryForgePlugin;
	icon = "hammer";
	private readonly header: HeaderSection;
	private readonly store: ViewStore;
	private readonly undo: UndoHistoryControl;
	private readonly library: LibrarySection;
	private readonly cards: CardsSection;
	private readonly sections: SectionsList;
	private readonly entityTagFields: EntityTagsSection | null;
	/** The registry the Entity tags page follows; a change repaints the Library too (T8.5). */
	private readonly tagSource: EntityTagSource | undefined;
	private readonly stillCarry: EntityTagsSectionDeps["stillCarry"] | undefined;
	private readonly openCapabilities: () => void;
	private readonly storyFiles: StoryFilesTabDeps | undefined;
	private readonly importFromVault: () => void;
	/** The Scene stages group's rows (spec 020 T4.1). */
	private readonly stageDeps: SceneStagesDeps;
	/** The Story files status line and the Library hint's slot, from the last draw. */
	private storyStatusEl: HTMLElement | null = null;
	private storyHintSlot: HTMLElement | null = null;
	/** Status read generation: a stale read's result is dropped. */
	private storyGen = 0;
	/** The Library page's store subscription, while it is open. */
	private unsubscribeStore: (() => void) | null = null;
	private readonly collections: CollectionStore;
	/** When the folder fields' live edits are committed as one undo step (spec 015 T4.1). */
	private readonly folderCommit: FolderScopeCommit;
	/** Each drawn folder field's store subscription, by row name; released when the tab closes. */
	private readonly folderFieldOffs = new Map<string, () => void>();
	/** The entries' summaries, read at layout ready and on every root draw; a change calls `update()` (D1, D2, #154). */
	private libraryValue = "";
	private tagsWarning = false;
	private summaryGen = 0;
	/** The field to focus once the Entity tags page is next drawn (E1d through #75). */
	private pendingFocus: TaggedEntityKind | null = null;
	private revealTimer: number | null = null;
	/** The Library page's lists, once painted: awaitable in tests. */
	libraryDrawn: Promise<void> = Promise.resolve();

	constructor(
		app: App,
		plugin: StoryForgePlugin,
		store: ViewStore,
		gate: ConsentGate,
		importer: ViewImporter,
		registerCommand: RegisterCommandCallback,
		removeCommand: RemoveCommandCallback,
		undo: UndoHistoryControl,
		library: LibraryDeps = {},
	) {
		super(app, plugin);
		this.plugin = plugin;
		this.containerEl.addClass("sf-settings");
		this.header = new HeaderSection({ plugin });
		this.store = store;
		this.undo = undo;
		this.openCapabilities = library.openCapabilities ?? (() => {});
		this.storyFiles = library.storyFiles;
		const entityTags = library.entityTags ?? ((): Readonly<EntityTags> => plugin.entityTags.current());
		const collections = library.collections ?? new CollectionStore(createLibraryPort(store, plugin), entityTags);
		this.collections = collections;
		this.folderCommit = new FolderScopeCommit(() => this.folderScopeNow(), library.commitFolderScope);
		const notes = library.notes ?? this.defaultNotes();
		this.stageDeps = this.sceneStagesDeps(library.fileClasses ?? null, entityTags);
		const vaultTags = (): string[] => notes().flatMap((n) => n.tags);
		const tagDeps = library.entityTagFields;
		this.tagSource = tagDeps?.tags;
		this.stillCarry = tagDeps?.stillCarry;
		this.entityTagFields = tagDeps ? new EntityTagsSection({ app, ...tagDeps, vaultTags }) : null;
		const tagFields = tagDeps ? new LibraryTagFields({ app, changes: tagDeps.changes, vaultTags }) : undefined;
		// From inside the Library page: back to the root page with the Entity tags entry highlighted (#75).
		const openEntityTags = (kind: TaggedEntityKind): void => { openPluginSettings(app, plugin.manifest.id, this, "entity-tags", { focus: kind }); };
		this.importFromVault = (): void => { new ImportPickerModal(app, importer, gate).open(); };
		this.cards = new CardsSection({
			app, collections, notes, kindOf: createCardKindOf(entityTags),
			...(library.fileClasses ? { fileClasses: library.fileClasses } : {}),
		});
		// Spec 016 T4.2 (C7, P5): the Codex sections per kind, after Collections and Cards.
		this.sections = new SectionsList({
			app,
			settings: () => this.plugin.settings,
			save: () => this.plugin.saveSettings(),
			views: store,
			artifacts: () => this.plugin.artifactStore.all(),
			importFromVault: this.importFromVault,
		});
		this.library = new LibrarySection({
			app,
			collections,
			views: store,
			gate,
			notes,
			scopeFolders: () => normalizeExcludedFolders(this.plugin.settings.excludedFolders),
			registerCommand,
			removeCommand,
			importFromVault: this.importFromVault,
			// T7.4 S5: a Dataview row's cause links to the same capability screen as the footer.
			openCapabilities: () => this.openCapabilities(),
			...(library.browseRepo ? { browseRepo: library.browseRepo } : {}),
			...(tagFields ? { tagFields, openEntityTags } : {}),
		});
		// #154: read the summaries once the vault is indexed, so the first open draws them. A draw
		// then redraws the tab only if one changed since, not every first open (that redraw threw
		// away an open confirm step, focus and a half-typed field).
		app.workspace.onLayoutReady(() => { void this.refreshSummaries(); });
	}

	// ---------------------------------------------------------------------------
	// The definitions (D1)
	// ---------------------------------------------------------------------------

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Story Forge",
				searchable: false,
				render: (setting) => {
					setting.settingEl.empty();
					setting.settingEl.addClass("sf-settings-header");
					this.header.render(setting.settingEl);
					// Every root draw reads the entries' summaries again (D1, D2).
					void this.refreshSummaries();
				},
			},
			{
				type: "group",
				items: [
					{
						name: "Link click action",
						desc: "What happens when you click a link to another entity. Modifier-click (ctrl/cmd) inverts this choice.",
						control: {
							type: "dropdown",
							key: "linkClickAction",
							options: { drill: "Inspect the linked note (show it in place)", open: "Open in editor" },
						},
					},
					{
						name: "Open note from card title",
						desc:
							"Clicking a card's title opens the note in a new tab. When off, it shows the note in the editor pane. " +
							"Modifier-click (ctrl/cmd) inverts this choice.",
						control: { type: "toggle", key: "cardTitleOpensNote" },
					},
				],
			},
			{
				type: "group",
				items: [
					{
						type: "page",
						name: SETTINGS_PAGES.library,
						desc: "Collections and Cards: what the Codex and the Workbench show, and how.",
						aliases: ["Collections", "Cards", "Sections", "Import from vault", "Browse repo", "Configure", "Included folders", "Excluded folders", "Folder for collections from the repo"],
						displayValue: () => this.libraryValue,
						page: () => this.libraryPage(),
					},
					{
						type: "page",
						name: SETTINGS_PAGES["entity-tags"],
						desc: "The tag that marks each kind of story note.",
						aliases: KIND_ORDER.map((k) => ENTITY_KIND_LABELS[k]),
						visible: this.entityTagFields !== null,
						displayValue: () => this.tagsValue(),
						status: () => (this.tagsWarning ? "warning" : null),
						page: () => this.entityTagsPage(),
					},
				],
			},
			{
				type: "group",
				heading: "Vault folders",
				items: [
					{
						name: "FileClasses folder",
						desc:
							"Vault folder containing your FileClass definitions (fc-*.md). Default: 00 Meta/FileClasses. " +
							"Set up story files… writes Story Forge's FileClasses here.",
						control: { type: "folder", key: "fileClassesFolder", placeholder: "00 Meta/FileClasses" },
					},
					{
						// Text fields drawn here, not `text` controls: they keep the folder suggester that
						// completes the comma-separated segment being typed (L1, F2).
						name: INCLUDED_FOLDERS.name,
						desc: INCLUDED_FOLDERS.desc,
						render: (setting) => this.renderIncludedFolders(setting),
					},
					{
						name: EXCLUDED_FOLDERS.name,
						desc: EXCLUDED_FOLDERS.desc,
						render: (setting) => this.renderExcludedFolders(setting),
					},
				],
			},
			{
				type: "group",
				heading: "Scene stages",
				items: [
					{ name: STAGES_ROW.name, desc: STAGES_ROW.desc, render: (setting) => renderStagesRow(setting, this.stageDeps) },
					{ name: WRITTEN_FROM_ROW.name, desc: WRITTEN_FROM_ROW.desc, render: (setting) => renderWrittenFromRow(setting, this.stageDeps) },
				],
			},
			{
				type: "group",
				heading: "View layouts",
				items: [
					{
						name: RESET_ROW.name,
						desc: RESET_ROW.desc,
						render: (setting) => renderResetLayoutsRow(setting, { resetViewLayouts: () => this.plugin.resetViewLayouts() }),
					},
				],
			},
			{
				type: "group",
				heading: "Story files",
				items: [
					{
						name: "Templates folder",
						desc:
							"Where Set up story files… places the entity and scene templates. Point Obsidian's core Templates " +
							"plugin at the same folder to use them. Default: 00 Meta/Templates",
						control: { type: "folder", key: "templatesFolder", placeholder: "00 Meta/Templates" },
					},
					{
						name: "Schema reference folder",
						desc:
							"Where Set up story files… places the notes that explain each story Property and its values. " +
							"Default: 00 Meta/Schema",
						control: { type: "folder", key: "schemaFolder", placeholder: "00 Meta/Schema" },
					},
					{
						name: "Sections folder",
						desc:
							"Where Set up story files… places the Dataview views for the lists in the Workbench's Codex tab. " +
							"Default: 00 Meta/Sections",
						control: { type: "folder", key: "sectionsFolder", placeholder: "00 Meta/Sections" },
					},
					{
						name: STORY_FILES_ROW,
						render: (setting) => this.renderStoryFilesRow(setting),
					},
				],
			},
			{
				type: "group",
				heading: "Undo history",
				items: [
					{
						name: "Keep undo history across restarts",
						desc:
							"Stores the undo history in the plugin folder so you can still undo after restarting Obsidian. " +
							"It holds copies of field values from your notes, the tags it renamed and hashes of note text, but never the body text of your notes. " +
							"It is meant to stay on this device; Obsidian Sync is not expected to transfer it, but this is not verified. Turning this off deletes the stored history.",
						control: { type: "toggle", key: "keepUndoHistory" },
					},
					{
						name: CLEAR_UNDO.name,
						desc: CLEAR_UNDO.desc,
						render: (setting) => {
							setting.setName(CLEAR_UNDO.name).setDesc(CLEAR_UNDO.desc).addButton((b) =>
								b.setButtonText("Clear").onClick(() => {
									this.undo.clear().then(showHistoryCleared, (err: unknown) => {
										console.warn("[StoryForge] Undo journal: couldn't clear the history.", err);
									});
								}),
							);
						},
					},
				],
			},
		];
	}

	// ---------------------------------------------------------------------------
	// Controls: read and write with the normalisation the hand-built rows had
	// ---------------------------------------------------------------------------

	getControlValue(key: string): unknown {
		const settings = this.plugin.settings;
		if (isFolderKey(key)) return FOLDER_KEYS[key](settings[key]);
		return settings[key as keyof PluginSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const settings = this.plugin.settings;
		if (isFolderKey(key)) {
			// Fall back to the default when the field is cleared or malformed. No file is written.
			settings[key] = FOLDER_KEYS[key](typeof value === "string" ? value.trim() : value);
		} else if (key === "linkClickAction") {
			settings.linkClickAction = normalizeLinkClickAction(value);
		} else if (key === "cardTitleOpensNote") {
			settings.cardTitleOpensNote = normalizeCardTitleOpensNote(value);
		} else if (key === "keepUndoHistory") {
			settings.keepUndoHistory = value === true;
			await this.plugin.saveSettings();
			await this.undo.setPersistence(settings.keepUndoHistory);
			return;
		} else {
			return;
		}
		await this.plugin.saveSettings();
	}

	private renderIncludedFolders(setting: Setting): void {
		const value = normalizeIncludedFolders(this.plugin.settings.includedFolders);
		this.renderFolderList(setting, INCLUDED_FOLDERS, value, (list) => ({ included: normalizeIncludedFolders(list) }), () => this.folderScopeNow().included);
	}

	private renderExcludedFolders(setting: Setting): void {
		// An emptied field is a deliberate "exclude nothing", not a fall back to the default (CON-7).
		const value = normalizeExcludedFolders(this.plugin.settings.excludedFolders);
		this.renderFolderList(setting, EXCLUDED_FOLDERS, value, (list) => ({ excluded: normalizeExcludedFolders(list) }), () => this.folderScopeNow().excluded);
	}

	/**
	 * A comma-separated folder field. Every keystroke saves through the store, so built-ins that
	 * follow Scope, the live counts and the Anvil all hear about it (one change signal); no file is
	 * written. Focus, Enter, `change` (leaving the field) and closing the tab drive the commit.
	 * A change made elsewhere (an Undo) redraws the field, unless the writer is in it.
	 */
	private renderFolderList(setting: Setting, copy: FolderListCopy, value: readonly string[], patch: (list: string[]) => ScopePatch, saved: () => readonly string[]): void {
		setting.setName(copy.name).setDesc(copy.desc).addText((text) => {
			text.setPlaceholder(copy.placeholder).setValue(value.join(", ")).onChange((raw) => {
				this.folderCommit.edited(this.collections.setScope(patch(splitFolderField(raw))));
			});
			const input = text.inputEl;
			this.folderFieldOffs.get(copy.name)?.();
			this.folderFieldOffs.set(copy.name, this.collections.subscribe(() => {
				if (input.ownerDocument.activeElement === input) return;
				const now = saved();
				const shown = normalizeFolderList(splitFolderField(input.value));
				if (shown.length !== now.length || shown.some((f, i) => f !== now[i])) input.value = now.join(", ");
			}));
			text.inputEl.addEventListener("focus", () => this.folderCommit.focus());
			text.inputEl.addEventListener("change", () => { void this.folderCommit.changed(); });
			text.inputEl.addEventListener("keydown", (evt) => {
				if (evt.key !== "Enter" || evt.isComposing || evt.defaultPrevented) return;
				// After the whole dispatch: a popover pick in this keypress commits the full value first.
				this.folderCommit.enterPressed();
				window.setTimeout(() => { void this.folderCommit.enter(); }, 0);
			});
			attachFolderSuggest(this.app, text.inputEl, { list: true });
		});
	}

	/** The saved scope, fail-closed for a settings object missing either list. */
	private folderScopeNow(): FolderScope {
		const s = this.plugin.settings;
		return { included: normalizeIncludedFolders(s.includedFolders), excluded: normalizeExcludedFolders(s.excludedFolders) };
	}

	hide(): void {
		// An edit no Enter or blur committed, or a failed commit, is committed now (spec 015 Gotchas).
		void this.folderCommit.flush();
		for (const off of this.folderFieldOffs.values()) off();
		this.folderFieldOffs.clear();
		window.clearTimeout(this.revealTimer ?? undefined);
		this.revealTimer = null;
		this.summaryGen++;
		this.releaseLibrary();
		this.entityTagFields?.suspend();
		this.storyStatusEl = null;
	}

	// ---------------------------------------------------------------------------
	// Deep links (D5, #75)
	// ---------------------------------------------------------------------------

	/**
	 * Highlight a page's entry on the root page, and remember what the page should show once the
	 * user opens it: one collection's configure panel with its tag field focused (P10), or one
	 * type's Entity tags field focused with its text selected (S98's "Change tag", E2a's link; E1d).
	 * Call after Obsidian has opened this tab; a root page not drawn yet is looked for again.
	 */
	reveal(target: SettingsPageId, opts: RevealOptions = {}): void {
		if (opts.configure) this.library.expand(opts.configure);
		if (opts.focus) this.pendingFocus = opts.focus;
		window.clearTimeout(this.revealTimer ?? undefined);
		this.highlightEntry(SETTINGS_PAGES[target], REVEAL_TRIES);
	}

	private highlightEntry(name: string, tries: number): void {
		this.revealTimer = null;
		const entry = this.findEntry(name);
		if (entry === null) {
			if (tries > 1) this.revealTimer = window.setTimeout(() => this.highlightEntry(name, tries - 1), REVEAL_RETRY_MS);
			return;
		}
		entry.addClass("sf-entry-highlight");
		if (typeof entry.scrollIntoView === "function") entry.scrollIntoView({ block: "center" });
		window.setTimeout(() => entry.removeClass("sf-entry-highlight"), HIGHLIGHT_MS);
	}

	/** The root page's row named `name`, as Obsidian draws it (`.setting-item` › `.setting-item-name`). */
	private findEntry(name: string): HTMLElement | null {
		for (const row of Array.from(this.containerEl.querySelectorAll<HTMLElement>(".setting-item"))) {
			if (row.querySelector(".setting-item-name")?.textContent === name) return row;
		}
		return null;
	}

	// ---------------------------------------------------------------------------
	// The entries' summaries (D1, D2)
	// ---------------------------------------------------------------------------

	/** "All default", or how many types use a tag of their own. */
	private tagsValue(): string {
		const tags = this.tagSource?.current();
		if (!tags) return "";
		const changed = KIND_ORDER.filter((k) => tags[k] !== DEFAULT_ENTITY_TAGS[k]).length;
		return changed === 0 ? "All default" : `${changed} changed`;
	}

	/** Count collections and cards and the notes still on an old tag; redraw the entries on a change. */
	private async refreshSummaries(): Promise<void> {
		const gen = ++this.summaryGen;
		try {
			const [collections, cards, warning] = await Promise.all([
				this.collections.collections(),
				this.collections.cards(),
				this.anyStillCarried(),
			]);
			if (gen !== this.summaryGen) return;
			const value = `${plural(collections.length, "collection", "collections")} · ${plural(cards.length, "card", "cards")}`;
			if (value === this.libraryValue && warning === this.tagsWarning) return;
			this.libraryValue = value;
			this.tagsWarning = warning;
			this.update();
		} catch (err) {
			console.debug("[StoryForge] settings: could not read the Library and Entity tags summaries", err);
		}
	}

	private async anyStillCarried(): Promise<boolean> {
		const count = this.stillCarry;
		if (!count) return false;
		const found = await Promise.all(KIND_ORDER.map((k) => count(k)));
		return found.some((f) => f !== null && f.count > 0);
	}

	// ---------------------------------------------------------------------------
	// Entity tags page (D8)
	// ---------------------------------------------------------------------------

	private entityTagsPage(): SettingPage {
		return new DrawnPage(
			(el) => {
				this.entityTagFields?.render(el, { heading: false });
				const kind = this.pendingFocus;
				this.pendingFocus = null;
				if (kind) this.entityTagFields?.focus(kind);
			},
			() => this.entityTagFields?.suspend(),
		);
	}

	// ---------------------------------------------------------------------------
	// Library page (D3, D4; spec 008 L2, P14)
	// ---------------------------------------------------------------------------

	private libraryPage(): SettingPage {
		return new DrawnPage(
			(el) => { this.libraryDrawn = this.renderLibrary(el); },
			() => this.releaseLibrary(),
		);
	}

	private async renderLibrary(panel: HTMLElement): Promise<void> {
		this.unsubscribeStore ??= this.subscribeToChanges();
		// S7a: filled once the status is known, and only while nothing is set up.
		this.storyHintSlot = panel.createDiv({ cls: "sf-story-nudge-slot" });
		new Setting(panel)
			.setName("Collections")
			.setDesc("What the Codex can show. Each is a query over your vault. Choose where each one appears.")
			.setHeading();
		const list = panel.createDiv({ cls: "sf-lb-list" });
		const slot = panel.createDiv({ cls: "sf-lb-cards-slot", attr: { "data-slot": "cards" } });
		new Setting(slot).setName("Cards").setDesc("How entries are drawn. Chosen per collection and remembered.").setHeading();
		const cardList = slot.createDiv({ cls: "sf-lb-list" });
		const sectionsSlot = panel.createDiv({ cls: "sf-cs-slot", attr: { "data-slot": "sections" } });
		new Setting(sectionsSlot)
			.setName("Sections")
			.setDesc("The lists in the Workbench's Codex tab, per kind of note. A section drawn by a view uses its note in your vault; without Dataview the built-in list is used.")
			.setHeading();
		const sectionList = sectionsSlot.createDiv({ cls: "sf-lb-list" });
		this.renderCuratedFolder(panel);
		const foot = panel.createDiv({ cls: "sf-lb-foot" });
		const link = foot.createEl("button", { cls: "sf-lb-link", text: "What Story Forge can use…", attr: { type: "button" } });
		link.addEventListener("click", () => this.openCapabilities());
		this.refreshStoryFiles();
		await Promise.all([this.library.render(list), this.cards.render(cardList), this.sections.render(sectionList)]);
	}

	private renderCuratedFolder(panel: HTMLElement): void {
		new SettingGroup(panel).setHeading("Collections from the repo").addSetting((setting) => {
			setting
				.setName("Folder for collections from the repo")
				.setDesc("Where Browse repo… places the .base files and Dataview notes it installs. Default: 00 Meta/Bases")
				.addText((text) => {
					text
						.setPlaceholder("00 Meta/Bases")
						.setValue(this.plugin.settings.curatedBasesFolder)
						.onChange(async (value) => {
							// Fall back to the default when the field is cleared.
							this.plugin.settings.curatedBasesFolder = value.trim().length > 0 ? value.trim() : "00 Meta/Bases";
							await this.plugin.saveSettings();
						});
					attachFolderSuggest(this.app, text.inputEl, { list: false });
				});
		});
	}

	/** The Library page closed (or the tab did): stop following the stores; nothing paints after this. */
	private releaseLibrary(): void {
		this.storyGen++;
		this.storyHintSlot = null;
		this.unsubscribeStore?.();
		this.unsubscribeStore = null;
		this.library.suspend();
		this.cards.suspend();
		this.sections.suspend();
	}

	/**
	 * Repaint both lists when the Library changes. The collection store signals after every write
	 * of its own (built-in settings included); the view store signals for records written behind
	 * its back (an import). A store write also moves a record, so that second signal is dropped
	 * while the write runs: the write's own signal follows it, and reads the finished state.
	 */
	private subscribeToChanges(): () => void {
		const repaint = (): void => { void this.library.refresh(); void this.cards.refresh(); void this.sections.refresh(); };
		const offs = [
			this.collections.subscribe(repaint),
			// A built-in's tag is its kind's entity tag: its panel and count follow a change (T8.5).
			...(this.tagSource ? [this.tagSource.onChange(repaint)] : []),
			this.store.subscribe(() => {
				if (this.collections.writing) this.collections.noteDroppedSignal();
				else repaint();
			}),
		];
		return () => { for (const off of offs) off(); };
	}

	/**
	 * The Scene stages rows' reads and actions (spec 020): the stage list from the plugin's FileClass
	 * cache (none: the built-in stages), the plugin's `setWrittenFrom`, and Open FileClass.
	 */
	private sceneStagesDeps(fileClasses: FileClassSource | null, entityTags: () => Readonly<EntityTags>): SceneStagesDeps {
		const scenePaths = this.scenePaths(entityTags);
		return {
			current: () => sceneStages(fileClasses, entityTags().scene, scenePaths),
			getWrittenFrom: () => this.plugin.settings.writtenFrom,
			setWrittenFrom: (stage) => this.plugin.setWrittenFrom(stage),
			openFile: (path) => { void this.app.workspace.openLinkText(path, "", false); },
		};
	}

	/** The vault's scene paths, read only for a folder claim; one ScopingService, built on first use. */
	private scenePaths(entityTags: () => Readonly<EntityTags>): () => string[] {
		let scoping: ScopingService | null = null;
		return () => {
			const service = (scoping ??= new ScopingService(this.app, entityTags));
			return this.app.vault.getMarkdownFiles().filter((f) => service.classify(f) === "scene").map((f) => f.path);
		};
	}

	/** One index for the tab's lifetime, built on first use; its events are released with the plugin. */
	private defaultNotes(): () => readonly IndexedNote[] {
		let index: ReturnType<typeof createNoteIndex> | null = null;
		return () => {
			index ??= createNoteIndex(this.app, (ref) => { this.plugin.registerEvent(ref); });
			return index.notes();
		};
	}

	// ---------------------------------------------------------------------------
	// Story files (spec 010 S1a, S7a) — the setup row and the Library hint.
	// Drawing writes nothing: the status is read-only, a folder change saves a setting only.
	// ---------------------------------------------------------------------------

	private renderStoryFilesRow(setting: Setting): () => void {
		setting.setName(STORY_FILES_ROW);
		// The status line is the row's description, a polite live region (S1a note).
		setting.descEl.empty();
		this.storyStatusEl = setting.descEl.createDiv({
			cls: "sf-story-status",
			attr: { role: "status", "aria-live": "polite" },
		});
		setting.addButton((button) => {
			button.setButtonText("Set up story files…");
			if (this.storyFiles) button.onClick(() => this.openStoryFiles());
			else button.setDisabled(true);
		});
		this.refreshStoryFiles();
		// The row is torn down when a page opens: a read still in flight must not paint into it.
		return () => { this.storyStatusEl = null; };
	}

	/** Open the dialog; once it closes, read the status again and redraw the line and the hint. */
	private openStoryFiles(): void {
		this.storyFiles?.open(() => this.refreshStoryFiles());
	}

	/** One read-only status read, shared by the Story files line and the Library hint. */
	private refreshStoryFiles(): void {
		const statusEl = this.storyStatusEl;
		const slot = this.storyHintSlot;
		const gen = ++this.storyGen;
		if (!this.storyFiles) {
			if (statusEl) statusEl.textContent = "Could not check story files";
			return;
		}
		if (statusEl) {
			statusEl.textContent = "Checking story files…";
			delete statusEl.dataset["kind"];
		}
		// While checking, the hint draws nothing (S7a): no stale hint from the last read.
		slot?.empty();
		const deps = this.storyFiles;
		deps.getStatus().then(
			(s) => {
				if (gen !== this.storyGen) return;
				if (statusEl) {
					statusEl.textContent = s.line;
					statusEl.dataset["kind"] = s.kind;
				}
				if (slot) this.renderStoryHint(slot, s);
			},
			(err: unknown) => {
				console.debug("[StoryForge] story files: could not check", err);
				if (gen !== this.storyGen) return;
				if (statusEl) statusEl.textContent = "Could not check story files";
				slot?.empty();
			},
		);
	}

	/** One hint in the slot: S7a while nothing is set up, else R3 when updates are available. */
	private renderStoryHint(slot: HTMLElement, status: StoryFilesStatus): void {
		slot.empty();
		const deps = this.storyFiles;
		if (!deps) return;
		if (status.kind === "none") {
			if (deps.isHintDismissed("setup")) return;
			this.drawStoryHint(slot, () => deps.dismissHint("setup"), "Story files are not set up.",
				" Without them the editor shows no sections or option lists, and there are no templates for new scenes and entities.",
				"Set up story files…", "Don't show again");
		} else if (status.updates >= 1) {
			if (deps.isHintDismissed("updates", status)) return;
			const n = status.updates;
			const why = status.retags === n
				? " Your entity tags changed, and these files still use the old tags."
				: " This version of Story Forge ships newer FileClasses, templates or schema notes.";
			this.drawStoryHint(slot, () => deps.dismissHint("updates", status), `${n} story file ${n === 1 ? "update" : "updates"} available.`,
				`${why} Files you edited are left as they are.`, "Review updates…", "Not now");
		}
	}

	private drawStoryHint(
		slot: HTMLElement, dismissHint: () => void, lead: string, rest: string, openLabel: string, dismissLabel: string,
	): void {
		const hint = slot.createDiv({ cls: "sf-story-nudge", attr: { role: "status" } });
		const text = hint.createSpan({ cls: "sf-story-nudge-text" });
		text.createEl("b", { text: lead });
		text.appendText(rest);
		const actions = hint.createDiv({ cls: "sf-story-nudge-actions" });
		const open = actions.createEl("button", { text: openLabel, attr: { type: "button" } });
		open.addEventListener("click", () => this.openStoryFiles());
		const dismiss = actions.createEl("button", { cls: "sf-lb-link", text: dismissLabel, attr: { type: "button" } });
		dismiss.addEventListener("click", () => {
			dismissHint();
			slot.empty();
		});
	}
}

/** The comma-separated items of a folder field, trimmed, blanks dropped. */
function splitFolderField(raw: string): string[] {
	return raw.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
}

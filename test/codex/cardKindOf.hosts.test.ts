/**
 * Cards classify by the configured entity tags (spec 011 T3.3, PRD F2-AC2).
 *
 * A Card never sees `App` or settings (ADR-30): each host hands it `kindOf`, closed over
 * the entity tags in use. Driven through every real host that draws Cards — the Anvil's
 * Codex tab, a standalone `.base` and the Library's Card preview — with the character tag
 * changed to `people`: a `people` note must draw its character facts and relations, not
 * degrade to a bare name the way an unclassified note does.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { App as ObsidianApp, TFile } from "obsidian";
import {
	createMockTagCache,
	App,
	BasesEntry,
	BasesQueryResult,
	QueryController,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockTFile,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import { CardBasesView } from "bases/CardBasesView";
import { CODEX_CARD_REGISTRY } from "codex/builtinCards";
import type { LibraryCard, LibraryCollection } from "library/collectionStore";
import { paintPreview } from "settings/cardPreview";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";
import { kindOfWith } from "../helpers/cardKind";

const PEOPLE: Readonly<EntityTags> = { ...DEFAULT_ENTITY_TAGS, character: "people" };
const MARA_PATH = "30 Canon/31 Characters/Mara.md";
const MARA_FM = { tags: ["people"], role: "Protagonist", allies: ["[[Tobias]]"] };

function vaultWithMara(): { app: App; file: TFile } {
	const app = new App();
	const file = createMockTFile({ path: MARA_PATH, basename: "Mara" });
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([file]);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => (p === MARA_PATH ? file : null));
	vi.mocked(app.vault.getFileByPath).mockImplementation((p) => (p === MARA_PATH ? file : null));
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) =>
		f === file ? createMockCachedMetadata({ tags: [createMockTagCache("#people")], frontmatter: MARA_FM }) : null);
	app.workspace.getActiveFile = vi.fn(() => null);
	return { app, file };
}

/** A character Card: the role in the facts line, the ally as a pill. A bare name has neither. */
function expectCharacterCard(el: HTMLElement): void {
	expect(el.querySelector(".sf-cx-hero-facts")?.textContent).toContain("Protagonist");
	const pills = [...el.querySelectorAll(".sf-cx-hero-pills .sf-cx-relpill")].map((p) => p.textContent);
	expect(pills).toContain("Tobias");
}

afterEach(() => { document.body.replaceChildren(); });

describe("the Anvil's Codex tab", () => {
	it("draws a `people` note as a character when the character tag is `people`", async () => {
		const { app } = vaultWithMara();
		const leaf = new WorkspaceLeaf();
		leaf.app = app;
		const people = { id: "character", label: "Characters", tag: "people", enabled: true };
		const view = new AnvilView(leaf, { settings: { getEntityTags: () => PEOPLE }, codex: { getCollections: () => [people] } });
		await view.onOpen();
		view.setLayout("codex");

		const card = view.contentEl.querySelector<HTMLElement>(".sf-cx-card");
		expect(card).not.toBeNull();
		expectCharacterCard(card!);
		await view.onClose();
	});
});

describe("the Anvil's own built-in collections", () => {
	it("take their tag from the entity tags when the host passes no collection list (ADR-56)", async () => {
		const { app } = vaultWithMara();
		const leaf = new WorkspaceLeaf();
		leaf.app = app;
		const view = new AnvilView(leaf, { settings: { getEntityTags: () => PEOPLE } });
		await view.onOpen();
		view.setLayout("codex");

		expect(view.contentEl.querySelector(".sf-cx-card .sf-cx-name")?.textContent).toBe("Mara");
		await view.onClose();
	});
});

describe("a standalone .base", () => {
	function drawBase(getEntityTags: () => Readonly<EntityTags>): HTMLElement {
		const { app, file } = vaultWithMara();
		const container = document.createElement("div");
		document.body.appendChild(container);
		const view = new CardBasesView("story-forge-hero", new QueryController(), container, {
			app: app as unknown as ObsidianApp,
			registry: CODEX_CARD_REGISTRY,
			cardId: "hero",
			onEntryClick: vi.fn(),
			getEntityTags,
		});
		const entry = new BasesEntry();
		entry.file = file;
		entry.getValue.mockImplementation((id: string) => ({ toString: () => String((MARA_FM as Record<string, unknown>)[id] ?? "") }));
		const result = new BasesQueryResult();
		result.data = [entry];
		(view as unknown as { data: BasesQueryResult }).data = result;
		view.onDataUpdated();
		return container;
	}

	it("draws a `people` note as a character when the character tag is `people`", () => {
		expectCharacterCard(drawBase(() => PEOPLE));
	});

	it("draws the same note as a bare name under the shipped tags (the control)", () => {
		const container = drawBase(() => DEFAULT_ENTITY_TAGS);
		expect(container.querySelector(".sf-cx-name")?.textContent).toBe("Mara");
		expect(container.querySelector(".sf-cx-hero-facts")).toBeNull();
	});
});

describe("the Library's Card preview", () => {
	it("draws a `people` note as a character when the character tag is `people`", () => {
		const { app } = vaultWithMara();
		const sample = { id: "character", label: "Characters", tag: "people", includedFolders: [], excludedFolders: [] } as unknown as LibraryCollection;
		const card: LibraryCard = { id: "hero", label: "Hero", provenance: "built-in", enabled: true, canDisable: false };
		const parent = document.createElement("div");

		paintPreview(
			parent,
			{ card, options: [sample], sample, anyEnabled: true },
			{ app: app as unknown as ObsidianApp, registry: CODEX_CARD_REGISTRY, notes: () => [{ path: MARA_PATH, tags: ["people"] }], kindOf: kindOfWith({ character: "people" }) },
			{ onSample: vi.fn(), onClose: vi.fn() },
		);

		expectCharacterCard(parent);
	});
});

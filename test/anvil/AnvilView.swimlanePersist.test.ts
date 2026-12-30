/**
 * AnvilView.swimlanePersist.test.ts — the Timeline's swimlane key per scope (spec 020 T3.3, ADR-6).
 *
 * The `timeline` options are a copy of `board`: the view reads the scope's key from
 * `getSwimlaneBy` whenever it syncs its bar or draws, and reports a choice through
 * `onSwimlaneByChange`. Without the options (test/anvil/AnvilView.m6.test.ts) an in-memory
 * per-scope map stands in. The persistence itself is proven in test/main.swimlaneBy.test.ts.
 *
 * @ref docs/XDD/specs/020-management-view-config/plan/phase-3.md — T3.3
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Secondary flow: swimlane key, ADR-6
 */

import { describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import type { SwimlaneKey } from "workspace/workspaceModel";

const BOOK_PATH = "20 Planning/Wardens of Moonharbor.md";
const PLOTLINE_PATH = "20 Planning/The Dying Light.md";
const BOOK = `book:${BOOK_PATH}`;
const PLOTLINE = `plotline:${PLOTLINE_PATH}`;

/** A book and one of its plotlines, both scopes; two scenes with distinct POVs and locations. */
function makeFixture(): { app: App; book: TFile; plotline: TFile } {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>();
	const byLink = new Map<string, TFile>();
	const resolvedLinks: Record<string, Record<string, number>> = {};
	const reg = (basename: string, path: string, cache: CachedMetadata): TFile => {
		const file = createMockTFile({ basename, path });
		caches.set(file, cache);
		byLink.set(basename, file);
		return file;
	};
	const tagged = (t: string, frontmatter?: Record<string, unknown>): CachedMetadata =>
		createMockCachedMetadata({ tags: [createMockTagCache(t)], frontmatter });
	const book = reg("Wardens of Moonharbor", BOOK_PATH, tagged("#planning/book"));
	const plotline = reg("The Dying Light", PLOTLINE_PATH, tagged("#planning/plotline", { type: "plotline", name: "The Dying Light" }));
	reg("Mara Stoneway", "30 Canon/Mara Stoneway.md", tagged("#canon/character"));
	reg("Jonas Kell", "30 Canon/Jonas Kell.md", tagged("#canon/character"));
	const scene = (n: number, pov: string, location: string): TFile => {
		const path = `10 Manuscript/WoM/Scene ${n}.md`;
		resolvedLinks[path] = { [book.path]: 1, [plotline.path]: 1 };
		return reg(`Scene ${n}`, path, createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter: { type: "scene", title: `Scene ${n}`, act: 1, order: n * 10, status: "draft" },
			frontmatterLinks: [
				createMockFrontmatterLink("book", "Wardens of Moonharbor"),
				createMockFrontmatterLink("pov", pov),
				createMockFrontmatterLink("location", location),
				createMockFrontmatterLink("plotlines.0", "The Dying Light"),
			],
		}));
	};
	scene(1, "Mara Stoneway", "Moonharbor");
	scene(2, "Jonas Kell", "The Salty Gull");
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => [...caches.keys()].find((f) => f.path === p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([...caches.keys()]);
	app.metadataCache.resolvedLinks = resolvedLinks;
	app.workspace.getActiveFile = vi.fn(() => book);
	return { app, book, plotline };
}

interface Timeline {
	readonly onChange: ReturnType<typeof vi.fn<(scopeKey: string, key: SwimlaneKey) => void>>;
	/** Make `file` the active note and re-render (a scope change). */
	scope(file: TFile): void;
	select(): HTMLSelectElement;
	pick(key: SwimlaneKey): void;
	laneHeads(): string[];
}

/** An opened Anvil in Swimlane mode; `stored` stands in for main.ts, `null` omits the timeline options. */
async function openTimeline(stored: Map<string, SwimlaneKey> | null): Promise<Timeline & { fx: ReturnType<typeof makeFixture> }> {
	const fx = makeFixture();
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = fx.app;
	const onChange = vi.fn((scopeKey: string, key: SwimlaneKey): void => {
		if (key === "plotline") stored?.delete(scopeKey);
		else stored?.set(scopeKey, key);
	});
	const timeline = stored
		? { getSwimlaneBy: (k: string): SwimlaneKey => stored.get(k) ?? "plotline", onSwimlaneByChange: onChange }
		: undefined;
	const view = new AnvilView(leaf, { timeline });
	await view.onOpen();
	view.contentEl.querySelector(`[data-ws-tlmode="swimlane"]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	const select = (): HTMLSelectElement => view.contentEl.querySelector<HTMLSelectElement>(".sf-ws-tlkey-select")!;
	return {
		fx,
		onChange,
		scope: (file) => {
			vi.mocked(fx.app.workspace.getActiveFile).mockReturnValue(file);
			view.setLayout("timeline");
		},
		select,
		pick: (key) => {
			select().value = key;
			select().dispatchEvent(new Event("change", { bubbles: true }));
		},
		laneHeads: () => [...view.contentEl.querySelectorAll(".sf-sw-lanehead")].map((e) => e.textContent ?? ""),
	};
}

describe("AnvilView — the Timeline swimlane key per scope (spec 020 T3.3)", () => {
	it("choosing a key reports it for the scope and redraws the grid by that key", async () => {
		const tl = await openTimeline(new Map());

		tl.pick("pov");

		expect(tl.onChange).toHaveBeenCalledTimes(1);
		expect(tl.onChange).toHaveBeenCalledWith(BOOK, "pov");
		expect(tl.laneHeads()).toEqual(expect.arrayContaining(["Mara Stoneway", "Jonas Kell"]));
	});

	it("opens with the stored key of the scope, in the select and in the grid", async () => {
		const tl = await openTimeline(new Map([[BOOK, "pov"]]));

		expect(tl.select().value).toBe("pov");
		expect(tl.laneHeads()).toEqual(expect.arrayContaining(["Mara Stoneway", "Jonas Kell"]));
	});

	it("a scope switch reads the other scope's key, and switching back restores the first", async () => {
		const stored = new Map<string, SwimlaneKey>([[PLOTLINE, "location"]]);
		const tl = await openTimeline(stored);
		tl.pick("pov");

		tl.scope(tl.fx.plotline);
		expect(tl.select().value).toBe("location");
		expect(tl.laneHeads()).not.toContain("Mara Stoneway");

		tl.scope(tl.fx.book);
		expect(tl.select().value).toBe("pov");
		expect(tl.laneHeads()).toContain("Mara Stoneway");
	});

	// Spec 021 T5.2 (F8-1): Character, the fourth key, takes the same per-scope path.
	it("Character is stored per scope like the other keys, and the scope switch restores it", async () => {
		const tl = await openTimeline(new Map());
		tl.pick("character");
		expect(tl.onChange).toHaveBeenCalledWith(BOOK, "character");

		tl.scope(tl.fx.plotline);
		expect(tl.select().value).toBe("plotline");
		tl.scope(tl.fx.book);
		expect(tl.select().value).toBe("character");
		// The fixture's scenes list no characters: one neutral lane.
		expect(tl.laneHeads()).toEqual(["No characters"]);
	});

	it("a scope with no stored key groups by plotline", async () => {
		const tl = await openTimeline(new Map([[BOOK, "pov"]]));

		tl.scope(tl.fx.plotline);

		expect(tl.select().value).toBe("plotline");
	});

	it("without the timeline options it still remembers the key per scope in memory", async () => {
		const tl = await openTimeline(null);
		tl.pick("pov");

		tl.scope(tl.fx.plotline);
		expect(tl.select().value).toBe("plotline");
		tl.scope(tl.fx.book);
		expect(tl.select().value).toBe("pov");
		expect(tl.laneHeads()).toContain("Mara Stoneway");
	});
});

/**
 * sceneStages.integration.test.ts — spec 020 T5.1: the scene stage list across the views.
 *
 * Two harnesses, both with the REAL `createFileClassCache` reading an `fc-scene.md` out of the
 * mock vault (its frontmatter is the shipped, generated file, YAML-parsed off disk), so a
 * FileClass edit travels the real path: `metadataCache` "changed" → the generation drops → one
 * debounced notification → `_reconcile` and `_onFileClassesChanged`.
 *
 * 1. The journal harness (test/undo/journalHarness): a real AnvilView and a real SidebarView on
 *    one vault, the real writer, journal and undo. The primary flow, the drop sweep and the
 *    default parity sweep run here.
 * 2. The plugin itself (main.ts as the composition root): the no-write sweep over opening every
 *    view, redraws, a FileClass change, `setWrittenFrom` and the swimlane key
 *    (`onSwimlaneByChange`, driven through the Timeline's select).
 *
 * @ref docs/XDD/specs/020-management-view-config/plan/phase-5.md — T5.1
 * @ref docs/XDD/specs/020-management-view-config/solution.md — Runtime View (Primary Flow), Quality Requirements, CON-4
 * @ref docs/XDD/specs/020-management-view-config/requirements.md — Success Metrics (Quality)
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	App,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTagCache,
	createMockTFile,
	type TFile,
} from "../__mocks__/obsidian";
import { AnvilView, type AnvilLayout } from "anvil/AnvilView";
import { SidebarView } from "views/SidebarView";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import { createFileClassCache, type OwnedFileClassCache } from "fileclass/fileClassVault";
import { FORGE_STAGES, sceneStages } from "workspace/sceneStages";
import { DEBOUNCE_MS, NAVIGATOR_TAB_ID, SIDEBAR_VIEW_TYPE, WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { BoardGroupBy } from "workspace/boardGrouping";
import type { StoryForgeData } from "store/types";
import { generatedLookup } from "../helpers/generatedFileClasses";
import { setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

// ---------------------------------------------------------------------------
// jsdom shims (as in the Kanban suites)
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}
let dropTarget: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => dropTarget,
	writable: true,
	configurable: true,
});

// ---------------------------------------------------------------------------
// The shipped FileClass and edits of its status values
// ---------------------------------------------------------------------------

const FC_FOLDER = "00 Meta/FileClasses";
const FC_PATH = `${FC_FOLDER}/fc-scene.md`;
const SCENE_TAG = "manuscript/scene";
const THREE = ["todo", "writing", "done"] as const;

/** The shipped `fc-scene.md` frontmatter, as `metadataCache` hands it over. */
function shippedFcScene(): Record<string, unknown> {
	const fm = generatedLookup.getFileClassFrontmatter("fc-scene");
	if (typeof fm !== "object" || fm === null) throw new Error("fc-scene.md has no frontmatter");
	return structuredClone(fm as Record<string, unknown>);
}

interface FcField { name: string; options?: { valuesList?: Record<string, string> } }

/** The shipped `fc-scene` with its `status` Select's values replaced by `values`. */
function fcSceneWith(values: readonly string[]): Record<string, unknown> {
	const fm = shippedFcScene();
	const status = (fm.fields as FcField[]).find((f) => f.name === "status");
	if (!status?.options) throw new Error("fc-scene.md declares no status options");
	status.options.valuesList = Object.fromEntries(values.map((v, i) => [String(i + 1), v]));
	return fm;
}

// ---------------------------------------------------------------------------
// Fixture vault: a book, one plotline, scenes (by path → frontmatter), and fc-scene.md
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const ARC = "20 Planning/Arc.md";
const scenePath = (n: number): string => `30 Scenes/Scene ${n}.md`;
const S1 = scenePath(1);
const S2 = scenePath(2);
const S3 = scenePath(3);
const S4 = scenePath(4);

type Notes = Record<string, Record<string, unknown>>;

const scene = (n: number, status: unknown, order: number): Record<string, unknown> => ({
	type: "scene", title: `Scene ${n}`, act: 1, order, plotlines: ["[[Arc]]"],
	...(status === undefined ? {} : { status }),
});

/** The primary flow's vault: S1 outline, S2 and S3 draft, S4 done. */
const PRIMARY: Notes = {
	[S1]: scene(1, "outline", 10),
	[S2]: scene(2, "draft", 20),
	[S3]: scene(3, "draft", 30),
	[S4]: scene(4, "done", 40),
};

const isScene = (path: string): boolean => path.startsWith("30 Scenes/");

/** Point the metadata cache at the frontmatter store, so a write reads back as in Obsidian. */
function wireMetadata(app: App, paths: readonly string[]): void {
	const files = paths.map((p) => app.vault.getFileByPath(p)!);
	const book = files.find((f) => f.path === BOOK)!;
	const arc = files.find((f) => f.path === ARC)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		if (f.path === BOOK) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/book")], frontmatter });
		if (f.path === ARC) return createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")], frontmatter });
		if (!isScene(f.path)) return createMockCachedMetadata({ frontmatter });
		return createMockCachedMetadata({
			tags: [createMockTagCache(`#${SCENE_TAG}`)],
			frontmatter,
			frontmatterLinks: [createMockFrontmatterLink("book", "Book"), createMockFrontmatterLink("plotlines.0", "Arc")],
		});
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => (l === "Book" ? book : l === "Arc" ? arc : null));
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(files);
	app.metadataCache.resolvedLinks = Object.fromEntries(
		paths.filter(isScene).map((p) => [p, { [BOOK]: 1, [ARC]: 1 }]),
	);
	app.workspace.getActiveFile = vi.fn(() => book);
}

/** The vault's notes: the fixture scenes plus book, plotline and (unless `null`) fc-scene. */
function vaultNotes(scenes: Notes, fcScene: Record<string, unknown> | null): Notes {
	return { [BOOK]: {}, [ARC]: { type: "plotline" }, ...scenes, ...(fcScene === null ? {} : { [FC_PATH]: fcScene }) };
}

// ---------------------------------------------------------------------------
// Harness 1: Anvil + Workbench on the journal harness, with the real FileClass cache
// ---------------------------------------------------------------------------

interface World {
	readonly h: Harness;
	readonly cache: OwnedFileClassCache;
	readonly anvil: AnvilView;
	/** Edit fc-scene's status values as a vault edit does: frontmatter, then "changed". */
	editStages(values: readonly string[]): void;
	/** Open a Workbench on the same vault, on its Navigator tab. */
	openNavigator(writtenFrom?: () => string | null): Promise<SidebarView>;
}

const opened: { close(): Promise<void> }[] = [];

async function openWorld(scenes: Notes, fcScene: Record<string, unknown> | null = shippedFcScene()): Promise<World> {
	const notes = vaultNotes(scenes, fcScene);
	const h = setup(notes);
	wireMetadata(h.app, Object.keys(notes));
	// Each test has its own App, so the cache's vault listeners die with it; `dispose` drops the
	// subscribers and a notification still pending.
	const cache = createFileClassCache(h.app, () => FC_FOLDER, () => {});
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const anvil = new AnvilView(leaf, {
		editor: { getDock: () => "bottom", fileClasses: cache },
		undo: h.journal,
		board: { getGroupBy: (): BoardGroupBy => "status", onGroupByChange: () => {} },
	});
	await anvil.onOpen();
	document.body.appendChild(anvil.contentEl);
	opened.push({
		close: async () => {
			anvil.contentEl.remove();
			await anvil.onClose();
			cache.dispose();
		},
	});
	return {
		h,
		cache,
		anvil,
		editStages: (values) => {
			h.outsideEdit(FC_PATH, { fields: fcSceneWith(values).fields });
			h.app.metadataCache.trigger("changed", h.app.vault.getFileByPath(FC_PATH));
		},
		openNavigator: async (writtenFrom = () => null) => {
			const navLeaf = new WorkspaceLeaf();
			(navLeaf as unknown as { app: App }).app = h.app;
			navLeaf.view.getViewType = vi.fn(() => SIDEBAR_VIEW_TYPE);
			const nav = new SidebarView(
				navLeaf, undefined, undefined, new NativeScopingEngine(h.app, cache), undefined, () => "drill",
				undefined, cache, h.journal, undefined, undefined, undefined, undefined, writtenFrom,
			);
			await nav.onOpen();
			opened.push({ close: () => nav.onClose() });
			nav.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`)!
				.dispatchEvent(new MouseEvent("click", { bubbles: true }));
			return nav;
		},
	};
}

// ---- reading the views ------------------------------------------------------

const all = (root: Element, sel: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(sel)];

function colKeys(anvil: AnvilView): string[] {
	return all(anvil.contentEl, ".sf-kb-col").map((c) => c.getAttribute("data-sf-col-key") ?? "");
}

function col(anvil: AnvilView, key: string): HTMLElement {
	const el = all(anvil.contentEl, ".sf-kb-col").find((c) => c.getAttribute("data-sf-col-key") === key);
	if (!el) throw new Error(`no column ${key}`);
	return el;
}

function card(anvil: AnvilView, path: string): HTMLElement {
	const el = all(anvil.contentEl, ".sf-kb-card").find((c) => c.getAttribute("data-sf-card-path") === path);
	if (!el) throw new Error(`no card ${path}`);
	return el;
}

/** Each Board column's cards, in order, keyed by column. */
function board(anvil: AnvilView): Record<string, string[]> {
	return Object.fromEntries(all(anvil.contentEl, ".sf-kb-col").map((c) => [
		c.getAttribute("data-sf-col-key") ?? "",
		all(c, ".sf-kb-card").map((k) => k.getAttribute("data-sf-card-path") ?? ""),
	]));
}

const anvilBody = (anvil: AnvilView): HTMLElement => anvil.contentEl.querySelector<HTMLElement>(".sf-ws-body")!;

/** The Timeline badge class of each scene. */
function timelineBadges(anvil: AnvilView): Record<string, string> {
	return Object.fromEntries(all(anvilBody(anvil), ".sf-tl-card").map((c) => [
		c.getAttribute("data-sf-link") ?? "",
		c.querySelector(".sf-tl-st")?.className ?? "",
	]));
}

/** The Plotgrid cell status class of each scene. */
function plotgridBadges(anvil: AnvilView): Record<string, string> {
	return Object.fromEntries(all(anvilBody(anvil), ".sf-pg-cell--filled").map((c) => [
		c.getAttribute("data-sf-scene") ?? "",
		c.querySelector(".sf-pg-cell-status")?.className ?? "",
	]));
}

const navBody = (nav: SidebarView): HTMLElement => nav.contentEl.querySelector<HTMLElement>(".sf-body")!;
const navLabel = (nav: SidebarView): string | null | undefined => navBody(nav).querySelector(".sf-nav-prog-label")?.textContent;
const navProgress = (nav: SidebarView): string =>
	navBody(nav).querySelector<HTMLElement>(".sf-nav-prog-bar i")!.style.getPropertyValue("--sf-nav-progress");

// ---- gestures ---------------------------------------------------------------

const pointer = (type: string, x: number): PointerEvent =>
	new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons: 1, pointerId: 1 });

/** Press on `el` and move past the drag threshold. */
function startDrag(el: HTMLElement): void {
	el.dispatchEvent(pointer("pointerdown", 100));
	window.dispatchEvent(pointer("pointermove", 110));
}

/** Release over `onto`. */
function endDrag(onto: Element): void {
	dropTarget = onto;
	window.dispatchEvent(pointer("pointerup", 110));
}

/** A whole drag of `el` onto `onto`. */
function drag(el: HTMLElement, onto: Element): void {
	startDrag(el);
	endDrag(onto);
}

/** Let the cache's debounced notification and the Kanban's debounced write land. */
const settle = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2); };

const fmWrites = (h: Harness): number => vi.mocked(h.app.fileManager.processFrontMatter).mock.calls.length;
const statusKeys = (stages: readonly string[]): string[] => stages.map((s) => `status:${s}`);

describe("spec 020 — the stage list across the views (journal harness, real FileClass cache)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		dropTarget = null;
		Notice._reset();
	});

	afterEach(async () => {
		for (const view of opened.splice(0)) await view.close();
		document.body.querySelectorAll(".modal").forEach((m) => m.remove());
		vi.useRealTimers();
		teardownAndCheckUntouched();
	});

	// -------------------------------------------------------------------------
	// Primary flow (SDD Runtime View)
	// -------------------------------------------------------------------------

	describe("primary flow: the writer switches fc-scene to three stages and moves an old scene", () => {
		it("Board, Timeline, Plotgrid and Navigator follow the edit, with no write", async () => {
			const w = await openWorld(PRIMARY);
			const nav = await w.openNavigator();
			w.anvil.setLayout("kanban");
			expect(colKeys(w.anvil)).toEqual([...statusKeys(FORGE_STAGES), "none"]);
			expect(navLabel(nav)).toBe("outline 1 · draft 2 · done 1");

			w.editStages(THREE);
			await settle();

			// Board: the list, then the values not in it in code-unit order, then No status.
			expect(colKeys(w.anvil)).toEqual([...statusKeys(THREE), "status:draft", "status:outline", "none"]);
			expect(board(w.anvil)).toMatchObject({
				"status:todo": [], "status:writing": [], "status:done": [S4],
				"status:draft": [S2, S3], "status:outline": [S1], none: [],
			});
			expect(col(w.anvil, "status:draft").hasAttribute("data-sf-col-unknown")).toBe(true);
			// Navigator: list order, then the values not in it; written = the last stage, done.
			expect(navLabel(nav)).toBe("done 1 · draft 2 · outline 1");
			expect(navProgress(nav)).toBe("25%");
			// Timeline and Plotgrid badges.
			const unknown = "sf-tl-st sf-st sf-st--neutral sf-st--unknown";
			w.anvil.setLayout("timeline");
			expect(timelineBadges(w.anvil)).toEqual({
				[S1]: unknown, [S2]: unknown, [S3]: unknown, [S4]: "sf-tl-st sf-st sf-st--done",
			});
			w.anvil.setLayout("plotgrid");
			expect(plotgridBadges(w.anvil)).toEqual({
				[S1]: `${unknown} sf-pg-cell-status`, [S2]: `${unknown} sf-pg-cell-status`,
				[S3]: `${unknown} sf-pg-cell-status`, [S4]: "sf-tl-st sf-st sf-st--done sf-pg-cell-status",
			});
			expect(fmWrites(w.h)).toBe(0);
		});

		it("a drag out of draft into writing is one undo step, and one undo restores the scene", async () => {
			const w = await openWorld(PRIMARY);
			const nav = await w.openNavigator(() => "writing");
			w.anvil.setLayout("kanban");
			w.editStages(THREE);
			await settle();
			const before = w.h.fm(S3);

			drag(card(w.anvil, S3), col(w.anvil, "status:writing"));
			await settle();

			expect(w.h.fm(S3).status).toBe("writing");
			expect(board(w.anvil)["status:writing"]).toEqual([S3]);
			expect(board(w.anvil)["status:draft"]).toEqual([S2]);
			// The Navigator redraws on its subject's change, a FileClass change or a setting, not on
			// another note's write (pre-spec-020 behaviour): its next draw shows the move.
			nav.refreshNavigator();
			expect(navLabel(nav)).toBe("writing 1 · done 1 · draft 1 · outline 1");
			// Written from writing: S3 (writing) and S4 (done).
			expect(navProgress(nav)).toBe("50%");
			const step = w.h.journal.peek().undo;
			expect(step).not.toBeNull();

			const outcome = await w.h.journal.undo();
			await settle();

			expect(outcome.kind).toBe("applied");
			expect(w.h.fm(S3)).toEqual(before);
			expect(w.h.journal.peek().undo).toBeNull();
			expect(board(w.anvil)["status:draft"]).toEqual([S2, S3]);
			expect(colKeys(w.anvil)).toEqual([...statusKeys(THREE), "status:draft", "status:outline", "none"]);
		});

		it("deleting fc-scene.md brings the Board and the Navigator back to the _forge stages", async () => {
			const w = await openWorld(PRIMARY, fcSceneWith(THREE));
			const nav = await w.openNavigator();
			w.anvil.setLayout("kanban");
			expect(colKeys(w.anvil)).toEqual([...statusKeys(THREE), "status:draft", "status:outline", "none"]);
			const fcFile = w.h.app.vault.getFileByPath(FC_PATH)!;

			// Obsidian fires the vault's "delete", not metadataCache "changed", for a deleted note.
			w.h.removeNote(FC_PATH);
			vi.mocked(w.h.app.vault.getMarkdownFiles).mockReturnValue(
				w.h.app.vault.getMarkdownFiles().filter((f) => f.path !== FC_PATH));
			w.h.app.vault._trigger("delete", fcFile);
			await settle();

			expect(colKeys(w.anvil)).toEqual([...statusKeys(FORGE_STAGES), "none"]);
			expect(navLabel(nav)).toBe("outline 1 · draft 2 · done 1");
			expect(fmWrites(w.h)).toBe(0);
		});

		it("when the last scene leaves a column not in the list, the column is gone", async () => {
			const w = await openWorld(PRIMARY);
			w.anvil.setLayout("kanban");
			w.editStages(THREE);
			await settle();

			drag(card(w.anvil, S1), col(w.anvil, "status:todo"));
			await settle();

			expect(w.h.fm(S1).status).toBe("todo");
			expect(colKeys(w.anvil)).toEqual([...statusKeys(THREE), "status:draft", "none"]);
		});
	});

	// -------------------------------------------------------------------------
	// Drops across every column pair (Quality Requirements, Correctness)
	// -------------------------------------------------------------------------

	describe("drops across every column pair", () => {
		/** One scene per column: three listed, two not in the list, one without a status. */
		const ONE_PER_COLUMN: Notes = {
			[scenePath(1)]: scene(1, "todo", 10),
			[scenePath(2)]: scene(2, "writing", 20),
			[scenePath(3)]: scene(3, "done", 30),
			[scenePath(4)]: scene(4, "draft", 40),
			[scenePath(5)]: scene(5, "outline", 50),
			[scenePath(6)]: scene(6, undefined, 60),
		};
		const COLUMNS = [...statusKeys(THREE), "status:draft", "status:outline", "none"];
		const sourceOf: Record<string, string> = Object.fromEntries(COLUMNS.map((key, i) => [key, scenePath(i + 1)]));
		const pairs = COLUMNS.flatMap((from) => COLUMNS.map((to) => [from, to] as const));

		/** Every scene status that changed, as `path → after` (`undefined` = removed). */
		function changedStatuses(w: World, before: Notes): Record<string, unknown> {
			const out: Record<string, unknown> = {};
			for (const path of Object.keys(ONE_PER_COLUMN)) {
				const after = w.h.fm(path);
				if (after.status !== before[path]?.status) out[path] = after.status;
			}
			return out;
		}

		function snapshot(w: World): Notes {
			return Object.fromEntries(Object.keys(ONE_PER_COLUMN).map((p) => [p, w.h.fm(p)]));
		}

		/** The status a drop onto `to` may leave on the dragged scene, under the list `stages`. */
		function allowed(to: string, from: string, stages: readonly string[]): unknown[] {
			const original = ONE_PER_COLUMN[sourceOf[from]!]!.status;
			if (to === "none") return [undefined, original];
			const value = to.slice("status:".length);
			return stages.includes(value) ? [value, original] : [original];
		}

		it.each(pairs)("%s → %s never writes a status outside the list", async (from, to) => {
			const w = await openWorld(ONE_PER_COLUMN, fcSceneWith(THREE));
			w.anvil.setLayout("kanban");
			expect(colKeys(w.anvil)).toEqual(COLUMNS);
			const before = snapshot(w);
			const dragged = sourceOf[from]!;

			drag(card(w.anvil, dragged), col(w.anvil, to));
			await settle();

			const changed = changedStatuses(w, before);
			for (const [path, status] of Object.entries(changed)) {
				expect(path).toBe(dragged);
				expect(status === undefined || THREE.includes(status as (typeof THREE)[number])).toBe(true);
			}
			expect(allowed(to, from, THREE)).toContain(w.h.fm(dragged).status);
			// A listed target that is not the card's own column takes its value.
			if (to !== from && to.startsWith("status:") && THREE.includes(to.slice(7) as (typeof THREE)[number])) {
				expect(w.h.fm(dragged).status).toBe(to.slice(7));
			}
		});

		const SHRUNK = ["todo", "done"] as const;

		it.each(pairs)("%s → %s with writing dropped from the list mid-drag never writes a status outside the new list", async (from, to) => {
			const w = await openWorld(ONE_PER_COLUMN, fcSceneWith(THREE));
			w.anvil.setLayout("kanban");
			const before = snapshot(w);
			const dragged = sourceOf[from]!;
			const target = col(w.anvil, to);

			startDrag(card(w.anvil, dragged));
			// The FileClass changes while the card is held: the cache's generation drops at once,
			// its notification (and the Board's redraw) is still in the debounce window.
			w.editStages(SHRUNK);
			endDrag(target);
			await settle();

			const changed = changedStatuses(w, before);
			for (const [path, status] of Object.entries(changed)) {
				expect(path).toBe(dragged);
				expect(status === undefined || SHRUNK.includes(status as (typeof SHRUNK)[number])).toBe(true);
			}
			expect(allowed(to, from, SHRUNK)).toContain(w.h.fm(dragged).status);
			if (to === "status:writing") expect(w.h.fm(dragged)).toEqual(before[dragged]);
		});
	});

	// -------------------------------------------------------------------------
	// Default parity with the shipped fc-scene.md (CON-4)
	// -------------------------------------------------------------------------

	describe("default parity with the shipped fc-scene.md (CON-4)", () => {
		/** Every _forge stage, a value outside it, a stray `written`, trimming, a number, no status. */
		const PARITY: Notes = {
			[scenePath(1)]: scene(1, "idea", 10),
			[scenePath(2)]: scene(2, "outline", 20),
			[scenePath(3)]: scene(3, "draft", 30),
			[scenePath(4)]: scene(4, "revised", 40),
			[scenePath(5)]: scene(5, "done", 50),
			[scenePath(6)]: scene(6, "final", 60),
			[scenePath(7)]: scene(7, "written", 70),
			[scenePath(8)]: scene(8, " draft ", 80),
			[scenePath(9)]: scene(9, 3, 90),
			[scenePath(10)]: scene(10, undefined, 100),
			[scenePath(11)]: scene(11, "draft", 15),
		};

		it("the shipped fc-scene.md lists the six _forge stages, read as a FileClass source", async () => {
			const w = await openWorld(PARITY);
			const result = sceneStages(w.cache, SCENE_TAG, () => []);
			expect(result.stages).toEqual(FORGE_STAGES);
			expect(result.source).toMatchObject({ kind: "fileclass", name: "fc-scene", path: FC_PATH, claimedBy: "tag" });
		});

		it("the Board has the forge columns in order, with its cards as before, plus CON-4's listed changes", async () => {
			const w = await openWorld(PARITY);
			w.anvil.setLayout("kanban");
			expect(board(w.anvil)).toEqual({
				"status:idea": [scenePath(1)],
				"status:outline": [scenePath(2)],
				// CON-4 (ADR-8): " draft " is trimmed into draft, by order.
				"status:draft": [scenePath(11), scenePath(3), scenePath(8)],
				"status:revised": [scenePath(4)],
				"status:done": [scenePath(5)],
				"status:final": [scenePath(6)],
				// CON-4 (ADR-8): a number is shown as text; it and `written` get columns of their own.
				"status:3": [scenePath(9)],
				"status:written": [scenePath(7)],
				none: [scenePath(10)],
			});
			// CON-4 (M2): No status draws no dot.
			expect(col(w.anvil, "none").querySelector(".sf-kb-col-dot")).toBeNull();
		});

		it.each<AnvilLayout>(["kanban", "timeline", "plotgrid"])("the %s draws the same with the shipped FileClass as with none", async (layout) => {
			const shipped = await openWorld(PARITY);
			shipped.anvil.setLayout(layout);
			const withFc = anvilBody(shipped.anvil).innerHTML;
			for (const view of opened.splice(0)) await view.close();
			teardownAndCheckUntouched();

			const none = await openWorld(PARITY, null);
			none.anvil.setLayout(layout);
			expect(withFc).not.toBe("");
			expect(anvilBody(none.anvil).innerHTML).toBe(withFc);
		});

		it("the Navigator draws the same with the shipped FileClass as with none, and no longer counts `written`", async () => {
			const shipped = await openWorld(PARITY);
			const withFc = navBody(await shipped.openNavigator()).innerHTML;
			for (const view of opened.splice(0)) await view.close();
			teardownAndCheckUntouched();

			const none = await openWorld(PARITY, null);
			const nav = await none.openNavigator();
			expect(navBody(nav).innerHTML).toBe(withFc);
			// revised, done, final are written; `written`, `3` and the rest are not (ADR-5).
			expect(navProgress(nav)).toBe(`${Math.round((3 / 11) * 100)}%`);
			expect(navLabel(nav)).toBe("idea 1 · outline 1 · draft 3 · revised 1 · done 1 · final 1 · 3 1 · written 1");
		});
	});
});

// ---------------------------------------------------------------------------
// Harness 2: the plugin as the composition root — the no-write sweep
// ---------------------------------------------------------------------------

type Plugin = InstanceType<typeof import("main").default>;

describe("spec 020 — no frontmatter write over the views, a FileClass change and both settings (main.ts)", () => {
	const live: Plugin[] = [];

	beforeAll(async () => { await import("main"); }, 30_000);

	afterEach(() => {
		for (const p of live.splice(0)) p._runCleanup();
		document.body.innerHTML = "";
		vi.restoreAllMocks();
	});

	/** A mock vault over the fileManager's frontmatter store, as `setup` wires one. */
	function seed(app: App, notes: Notes): void {
		const files = new Map(Object.keys(notes).map((path) => {
			const name = path.slice(path.lastIndexOf("/") + 1);
			return [path, createMockTFile({ path, name, basename: name.replace(/\.md$/, "") })] as const;
		}));
		for (const [path, fm] of Object.entries(notes)) app.fileManager._setFrontmatter(path, structuredClone(fm));
		vi.mocked(app.vault.getFileByPath).mockImplementation((p: string) => files.get(p) ?? null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) => files.get(p) ?? null);
		wireMetadata(app, Object.keys(notes));
	}

	const flush = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

	it("opening the Anvil in every layout and the Navigator, redrawing, editing fc-scene, setWrittenFrom and the swimlane key write nothing", async () => {
		const { default: StoryForgePlugin } = await import("main");
		const app = new App();
		seed(app, vaultNotes(PRIMARY, shippedFcScene()));
		const plugin = new StoryForgePlugin(app) as Plugin;
		const blob = { data: {} as StoryForgeData };
		plugin.loadData.mockImplementation(async () => structuredClone(blob.data));
		plugin.saveData.mockImplementation(async (d: unknown) => { blob.data = structuredClone(d as StoryForgeData); });
		await plugin.onload();
		live.push(plugin);
		const factory = <V>(type: string): ((leaf: WorkspaceLeaf) => V) => {
			const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === type);
			if (!call) throw new Error(`${type} was never registered`);
			return call[1] as (leaf: WorkspaceLeaf) => V;
		};
		const leafOf = (): WorkspaceLeaf => {
			const leaf = new WorkspaceLeaf();
			leaf.app = app;
			return leaf;
		};

		// Open every view.
		const anvil = factory<AnvilView>(WORKSPACE_VIEW_TYPE)(leafOf());
		await anvil.onOpen();
		document.body.appendChild(anvil.contentEl);
		const nav = factory<SidebarView>(SIDEBAR_VIEW_TYPE)(leafOf());
		await nav.onOpen();
		nav.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
		vi.mocked(app.workspace.getLeavesOfType).mockImplementation((type: string) =>
			type === SIDEBAR_VIEW_TYPE ? [{ view: nav } as unknown as WorkspaceLeaf] : []);
		for (const layout of ["kanban", "timeline", "plotgrid", "kanban"] as const) anvil.setLayout(layout);
		expect(colKeys(anvil)).toEqual([...statusKeys(FORGE_STAGES), "none"]);

		// Redraw.
		nav.refreshNavigator();
		anvil.setLayout("kanban");

		// A FileClass change, through the real cache's debounced notification.
		app.fileManager._setFrontmatter(FC_PATH, fcSceneWith(THREE));
		app.metadataCache.trigger("changed", app.vault.getFileByPath(FC_PATH));
		await flush(DEBOUNCE_MS + 50);
		expect(colKeys(anvil)).toEqual([...statusKeys(THREE), "status:draft", "status:outline", "none"]);
		expect(navLabel(nav)).toBe("done 1 · draft 2 · outline 1");

		// Both settings.
		await plugin.setWrittenFrom("writing");
		expect(plugin.settings.writtenFrom).toBe("writing");
		expect(navProgress(nav)).toBe("25%");
		anvil.setLayout("timeline");
		const select = anvil.contentEl.querySelector<HTMLSelectElement>(".sf-ws-tlbar select")!;
		select.value = "location";
		select.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(Object.values(plugin.settings.timelineSwimlaneBy)).toEqual(["location"]);

		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
		for (const fn of [app.vault.create, app.vault.modify, app.vault.process, app.vault.delete, app.vault.trash]) {
			expect(fn).not.toHaveBeenCalled();
		}
		anvil.contentEl.remove();
		await anvil.onClose();
		await nav.onClose();
	});
});

/**
 * SidebarView.navigator.test.ts — M5 Phase 4 (RED).
 *
 * The Navigator as a fixed 3rd tab in SidebarView: renders scoped scenes, drills a
 * scene click into the Context tab, filters by plotline, and persists collapse.
 *
 * @ref docs/XDD/specs/006-declarative-views/plan/phase-4.md
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { SidebarView } from "views/SidebarView";
import { NativeScopingEngine } from "engines/NativeScopingEngine";
import { DEBOUNCE_MS, SIDEBAR_VIEW_TYPE, NAVIGATOR_TAB_ID } from "pluginConstants";
import type { FileClassCache } from "fileclass/fileClassVault";

const CTX_TAB_ID = "__context__";

// ---- mini scene-vault ------------------------------------------------------
const book = createMockTFile({ basename: "Wardens of Moonharbor", path: "20 Planning/Wardens of Moonharbor.md" });
const dying = createMockTFile({ basename: "The Dying Light", path: "20 Planning/The Dying Light.md" });
const oath = createMockTFile({ basename: "The Warden's Oath", path: "20 Planning/The Warden's Oath.md" });
const s1 = createMockTFile({ basename: "Scene 1", path: "10 Manuscript/WoM/Scene 1.md" });
const s2 = createMockTFile({ basename: "Scene 2", path: "10 Manuscript/WoM/Scene 2.md" });
const s3 = createMockTFile({ basename: "Scene 3", path: "10 Manuscript/WoM/Scene 3.md" });

function tag(t: string): CachedMetadata {
	return createMockCachedMetadata({ tags: [createMockTagCache(t)] });
}

function sceneCache(act: number, order: number, status: string, plotline: string): CachedMetadata {
	return createMockCachedMetadata({
		tags: [createMockTagCache("#manuscript/scene")],
		frontmatter: { type: "scene", act, order, status, when: "Night 1" },
		frontmatterLinks: [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("plotlines.0", plotline),
		],
	});
}

function makeLeaf(app: App): WorkspaceLeaf {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = app;
	leaf.view.getViewType = vi.fn(() => SIDEBAR_VIEW_TYPE);
	return leaf;
}

function body(view: SidebarView): HTMLElement {
	return view.contentEl.querySelector(".sf-body") as HTMLElement;
}

function selectNavigator(view: SidebarView): void {
	const tab = view.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`) as HTMLElement;
	tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function click(el: Element | null): void {
	if (!el) throw new Error("no element to click");
	el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

describe("SidebarView Navigator tab", () => {
	let app: App;
	let view: SidebarView;
	let activeFile: TFile | null;

	beforeEach(async () => {
		app = new App();
		activeFile = book;

		const caches = new Map<TFile, CachedMetadata>([
			[book, tag("#planning/book")],
			[dying, tag("#planning/plotline")],
			[oath, tag("#planning/plotline")],
			[s1, sceneCache(1, 1, "draft", "The Dying Light")],
			[s2, sceneCache(1, 2, "draft", "The Dying Light")],
			[s3, sceneCache(2, 3, "outline", "The Warden's Oath")],
		]);
		const byPath = new Map<string, TFile>(
			[book, dying, oath, s1, s2, s3].map((f) => [f.path, f]),
		);
		const byLink = new Map<string, TFile>([
			["Wardens of Moonharbor", book],
			["The Dying Light", dying],
			["The Warden's Oath", oath],
		]);

		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, dying, oath, s1, s2, s3]);
		app.metadataCache.resolvedLinks = {
			"10 Manuscript/WoM/Scene 1.md": { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 },
			"10 Manuscript/WoM/Scene 2.md": { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 },
			"10 Manuscript/WoM/Scene 3.md": { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Warden's Oath.md": 1 },
		};
		app.workspace.getActiveFile = vi.fn(() => activeFile);

		view = new SidebarView(makeLeaf(app), undefined, undefined, new NativeScopingEngine(app), undefined, () => "drill");
		await view.onOpen();
	});

	it("renders a Navigator tab that shows scoped scenes when selected", () => {
		const tab = view.contentEl.querySelector(`[data-view-id="${NAVIGATOR_TAB_ID}"]`);
		expect(tab).not.toBeNull();

		selectNavigator(view);
		expect(body(view).querySelector(".sf-nav-filter")).not.toBeNull();
		// book scope → the three scenes linking the book (templates excluded)
		expect(body(view).querySelectorAll(".sf-nav-sc-row")).toHaveLength(3);
	});

	it("drills a scene click into the Context tab", () => {
		selectNavigator(view);
		click(body(view).querySelector(`[data-sf-link="${s1.path}"]`));

		const pv = view as unknown as { subject: { file: TFile | null; source: string }; selectedViewId: string | null };
		expect(pv.subject.file?.path).toBe(s1.path);
		expect(pv.subject.source).toBe("drilled");
		expect(pv.selectedViewId).toBeNull();
		const ctxTab = view.contentEl.querySelector(`[data-view-id="${CTX_TAB_ID}"]`);
		expect(ctxTab?.getAttribute("aria-selected")).toBe("true");
	});

	it("filters the scene list by plotline and clears via the All row", () => {
		selectNavigator(view);
		click(body(view).querySelector(`[data-sf-plotline="The Warden's Oath"]`));

		let b = body(view);
		expect(b.querySelector(".sf-nav-pl-row--sel")?.getAttribute("data-sf-plotline")).toBe("The Warden's Oath");
		expect(b.querySelectorAll(".sf-nav-sc-row")).toHaveLength(1); // only Scene 3

		click(b.querySelector(`[data-sf-plotline=""]`)); // All
		b = body(view);
		expect((view as unknown as { _navFilter: string | null })._navFilter).toBeNull();
		expect(b.querySelectorAll(".sf-nav-sc-row")).toHaveLength(3);
	});

	// #42 (spec 012): the scene filter's text survives a re-render, and so does the focus in it.
	it("keeps the scene filter's text and focus across a re-render", () => {
		document.body.appendChild(view.contentEl);
		selectNavigator(view);
		const input = (): HTMLInputElement => body(view).querySelector<HTMLInputElement>(".sf-nav-filter input")!;
		const shownRows = (): number => [...body(view).querySelectorAll<HTMLElement>(".sf-nav-sc-row")].filter((r) => !r.hidden).length;
		input().focus();
		input().value = "scene 2";
		input().dispatchEvent(new Event("input", { bubbles: true }));
		expect(shownRows()).toBe(1);

		// A re-render replaces the field (here: the All plotline row; a note switch does the same).
		(view as unknown as { _rerenderBody: () => void })._rerenderBody();

		expect(input().value).toBe("scene 2");
		expect(shownRows()).toBe(1);
		expect(document.activeElement).toBe(input());
		view.contentEl.remove();
	});

	it("starts with an empty scene filter after the view is reopened", async () => {
		selectNavigator(view);
		const input = body(view).querySelector<HTMLInputElement>(".sf-nav-filter input")!;
		input.value = "scene 2";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await view.onClose();
		await view.onOpen();
		selectNavigator(view);
		expect(body(view).querySelector<HTMLInputElement>(".sf-nav-filter input")?.value).toBe("");
	});

	it("persists collapse across a re-render (ADR-6/F8)", () => {
		selectNavigator(view);
		click(body(view).querySelector(`[data-sf-group-key="act:1"]`));

		const pv = view as unknown as {
			_collapse: { isCollapsed: (s: string, sc: string, g: string) => boolean };
			_navScopeKey: string;
		};
		expect(pv._collapse.isCollapsed("navigator", pv._navScopeKey, "act:1")).toBe(true);

		// Force a re-render (toggle a filter) — the act:1 section comes back collapsed.
		click(body(view).querySelector(`[data-sf-plotline=""]`));
		const head = body(view).querySelector(`[data-sf-group-key="act:1"]`)?.closest(".sf-section");
		expect(head?.querySelector(".sf-sec-body")?.classList.contains("sf-sec-body--collapsed")).toBe(true);
	});
});

// Spec 020 T3.2: the Navigator's progress follows the scene stage list and the "Counts as written
// from" threshold (ADR-5), and a FileClass change redraws it with or without a subject note (ADR-4).
describe("SidebarView Navigator — stage list, threshold and refresh (spec 020)", () => {
	const scenes = [s1, s2, s3];
	const SCENE_TAG = "manuscript/scene";
	const FC_PATH = "00 Meta/FileClasses/fc-scene.md";

	/** A FileClassCache double over our own interface: one FileClass claims the scene tag. */
	function fakeFileClasses(values: () => readonly string[]): FileClassCache & { fire: () => void } {
		const listeners = new Set<() => void>();
		return {
			lookup: {
				getFileClassFrontmatter: (name: string): unknown => name !== "fc-scene" ? undefined : {
					fields: [{
						id: "f-status", name: "status", type: "Select", path: "",
						options: { sourceType: "ValuesList", valuesList: Object.fromEntries(values().map((v, i) => [String(i + 1), v])) },
					}],
				},
			},
			nameFor: () => undefined,
			claimants: (tag: string) => ({ byTag: tag === SCENE_TAG ? [{ name: "fc-scene", path: FC_PATH }] : [], byFolder: [] }),
			pathOf: (name: string) => (name === "fc-scene" ? FC_PATH : undefined),
			subscribe: (listener: () => void) => {
				listeners.add(listener);
				return () => { listeners.delete(listener); };
			},
			fire: () => { for (const listener of listeners) listener(); },
		};
	}

	interface Vault { app: App; activeFile: () => TFile | null; caches: Map<TFile, CachedMetadata> }

	function vault(statuses: readonly string[], active: TFile | null): Vault {
		const app = new App();
		const caches = new Map<TFile, CachedMetadata>([
			[book, tag("#planning/book")],
			[dying, tag("#planning/plotline")],
			[oath, tag("#planning/plotline")],
			...scenes.map((f, i): [TFile, CachedMetadata] => [f, sceneCache(1, i + 1, statuses[i] ?? "", "The Dying Light")]),
		]);
		const byPath = new Map<string, TFile>([book, dying, oath, ...scenes].map((f) => [f.path, f]));
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
		vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) =>
			l === "Wardens of Moonharbor" ? book : l === "The Dying Light" ? dying : l === "The Warden's Oath" ? oath : null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([book, dying, oath, ...scenes]);
		app.metadataCache.resolvedLinks = Object.fromEntries(scenes.map((f) => [
			f.path, { "20 Planning/Wardens of Moonharbor.md": 1, "20 Planning/The Dying Light.md": 1 },
		]));
		app.workspace.getActiveFile = vi.fn(() => active);
		return { app, activeFile: () => active, caches };
	}

	async function open(v: Vault, fileClasses?: FileClassCache, writtenFrom: () => string | null = () => null): Promise<SidebarView> {
		const view = new SidebarView(
			makeLeaf(v.app), undefined, undefined, new NativeScopingEngine(v.app), undefined, () => "drill",
			undefined, fileClasses, undefined, undefined, undefined, undefined, undefined, writtenFrom,
		);
		await view.onOpen();
		return view;
	}

	const progress = (view: SidebarView): string =>
		body(view).querySelector<HTMLElement>(".sf-nav-prog-bar i")!.style.getPropertyValue("--sf-nav-progress");
	const label = (view: SidebarView): string | null | undefined => body(view).querySelector(".sf-nav-prog-label")?.textContent;

	it("counts the forge default (revised and later) with no FileClass and nothing chosen", async () => {
		const view = await open(vault(["revised", "draft", "done"], book));
		selectNavigator(view);
		expect(progress(view)).toBe("67%");
		expect(label(view)).toBe("draft 1 · revised 1 · done 1");
	});

	it("follows the stored threshold: written from done counts done only", async () => {
		const view = await open(vault(["revised", "draft", "done"], book), undefined, () => "done");
		selectNavigator(view);
		expect(progress(view)).toBe("33%");
	});

	it("reads the threshold live on every draw", async () => {
		let from: string | null = "final";
		const view = await open(vault(["revised", "draft", "done"], book), undefined, () => from);
		selectNavigator(view);
		expect(progress(view)).toBe("0%");
		from = null;
		view.refreshNavigator();
		expect(progress(view)).toBe("67%");
	});

	it("takes the stage list from the FileClass: last stage counts, values not in the list are listed, not counted", async () => {
		const fc = fakeFileClasses(() => ["todo", "writing", "done"]);
		const view = await open(vault(["done", "draft", "writing"], book), fc);
		selectNavigator(view);
		expect(progress(view)).toBe("33%");
		expect(label(view)).toBe("writing 1 · done 1 · draft 1");
	});

	it("a FileClass change redraws the selected Navigator tab with no subject note (F1 no restart)", async () => {
		let values: readonly string[] = ["todo", "writing", "done"];
		const fc = fakeFileClasses(() => values);
		const v = vault(["done", "writing", "todo"], null);
		const view = await open(v, fc);
		selectNavigator(view);
		expect((view as unknown as { subject: { file: TFile | null } }).subject.file).toBeNull();
		expect(progress(view)).toBe("33%");
		// The FileClass now lists the stages the other way round: the label follows, and the last
		// stage (todo) is now the one that counts.
		values = ["done", "writing", "todo"];
		fc.fire();
		expect(label(view)).toBe("done 1 · writing 1 · todo 1");
		expect(progress(view)).toBe("33%");
		// A fourth stage after todo: nothing is written any more.
		values = ["done", "writing", "todo", "final"];
		fc.fire();
		expect(progress(view)).toBe("0%");
	});

	describe("a scene's own change (#140)", () => {
		beforeEach(() => { vi.useFakeTimers(); });
		afterEach(() => { vi.useRealTimers(); });

		/** `file`'s status becomes `status` in the cache, then Obsidian reports the change. */
		function setStatus(v: Vault, file: TFile, status: string): void {
			v.caches.set(file, sceneCache(1, scenes.indexOf(file) + 1, status, "The Dying Light"));
			v.app.metadataCache._trigger("changed", file);
		}

		it("redraws the selected Navigator tab once the burst ends: a Board move shows in the tally", async () => {
			const v = vault(["draft", "draft", "done"], book);
			const view = await open(v, undefined, () => "done");
			selectNavigator(view);
			expect(progress(view)).toBe("33%");
			setStatus(v, s1, "done");
			setStatus(v, s2, "done");
			expect(progress(view)).toBe("33%");
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
			expect(progress(view)).toBe("100%");
		});

		it("redraws with no subject note", async () => {
			const v = vault(["draft", "draft", "draft"], null);
			const view = await open(v, undefined, () => "done");
			selectNavigator(view);
			setStatus(v, s3, "done");
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
			expect(progress(view)).toBe("33%");
		});

		it("does not redraw for a note that is not a scene", async () => {
			const v = vault(["draft", "draft", "draft"], book);
			const view = await open(v);
			selectNavigator(view);
			const before = body(view).querySelector(".sf-nav-prog");
			v.app.metadataCache._trigger("changed", dying);
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
			expect(body(view).querySelector(".sf-nav-prog")).toBe(before);
		});

		it("schedules no Navigator redraw on another tab", async () => {
			const v = vault(["draft", "draft", "draft"], book);
			const view = await open(v);
			const spy = vi.spyOn(view, "refreshNavigator");
			setStatus(v, s1, "done");
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
			expect(spy).not.toHaveBeenCalled();
			expect(body(view).querySelector(".sf-nav-prog")).toBeNull();
		});

		it("cancels a pending redraw when the view closes", async () => {
			const v = vault(["draft", "draft", "draft"], book);
			const view = await open(v);
			selectNavigator(view);
			const spy = vi.spyOn(view, "refreshNavigator");
			setStatus(v, s1, "done");
			await view.onClose();
			await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
			expect(spy).not.toHaveBeenCalled();
		});
	});

	it("a FileClass change on the Navigator tab redraws only the Navigator, not the subject (#142)", async () => {
		const fc = fakeFileClasses(() => ["todo", "writing", "done"]);
		const view = await open(vault(["done", "writing", "todo"], book), fc);
		selectNavigator(view);
		const seam = view as unknown as { _onSubjectChanged: (file: TFile) => void };
		expect((view as unknown as { subject: { file: TFile | null } }).subject.file).toBe(book);
		const subject = vi.spyOn(seam, "_onSubjectChanged");
		const navigator = vi.spyOn(view, "refreshNavigator");
		fc.fire();
		expect(navigator).toHaveBeenCalledTimes(1);
		expect(subject).not.toHaveBeenCalled();
	});

	it("a FileClass change on another tab redraws the subject, not the Navigator (#142)", async () => {
		const fc = fakeFileClasses(() => ["todo", "writing", "done"]);
		const view = await open(vault(["done", "writing", "todo"], book), fc);
		const seam = view as unknown as { _onSubjectChanged: (file: TFile) => void };
		const subject = vi.spyOn(seam, "_onSubjectChanged");
		const navigator = vi.spyOn(view, "refreshNavigator");
		fc.fire();
		expect(subject).toHaveBeenCalledTimes(1);
		expect(navigator).not.toHaveBeenCalled();
	});

	it("refreshNavigator redraws the selected Navigator tab with no subject note", async () => {
		const v = vault(["draft", "draft", "draft"], null);
		const view = await open(v);
		selectNavigator(view);
		const before = body(view).querySelector(".sf-nav-prog");
		view.refreshNavigator();
		const after = body(view).querySelector(".sf-nav-prog");
		expect(after).not.toBeNull();
		expect(after).not.toBe(before);
	});

	it("refreshNavigator is a no-op on another tab", async () => {
		const view = await open(vault(["draft", "draft", "draft"], book));
		const first = body(view).firstElementChild;
		expect(first).not.toBeNull();
		view.refreshNavigator();
		expect(body(view).firstElementChild).toBe(first);
		expect(body(view).querySelector(".sf-nav-prog")).toBeNull();
	});

	it("refreshNavigator is safe before the view opens and after it closes", async () => {
		const v = vault(["draft"], null);
		const view = new SidebarView(makeLeaf(v.app));
		expect(() => { view.refreshNavigator(); }).not.toThrow();
		await view.onOpen();
		selectNavigator(view);
		await view.onClose();
		expect(() => { view.refreshNavigator(); }).not.toThrow();
		expect(view.contentEl.querySelector(".sf-nav-prog")).toBeNull();
	});
});

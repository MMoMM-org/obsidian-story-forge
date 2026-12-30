/**
 * AnvilView.m6.test.ts — M6 / T6.1.
 *
 * The workspace host gains two interactive layouts (kanban, plotgrid)
 * plus a Timeline Rail|Swimlane toggle + By-key selector + zoom (read-only rail),
 * and OWNS one InteractionHandler + an aria-live region. This suite proves:
 *   - each layout routes to the right renderer,
 *   - the toolbar switches mode / swimlane key / zoom,
 *   - the swimlane key is remembered per scope (ADR-20; in memory without options.timeline),
 *   - the handler is constructed once and destroyed on close (CON-4),
 *   - a write failure marks the card + fires a Notice (ADR-24),
 *   - the aria-live region is created and announced into (F8),
 *   - a metadataCache.changed subscription is registered (ADR-22),
 *   - the M5 rail/list still render (no regression).
 *
 * Locations layout removed from M6 (→ Codex, tracked in GH #6).
 * Timeline-placement drag deferred (→ GH #7; rail is now read-only).
 *
 * @ref docs/XDD/specs/007-interactive-views/plan/phase-6.md — T6.1
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, Notice, WorkspaceLeaf, type TFile } from "obsidian";
import {
	createMockTagCache,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";

interface SceneOpts {
	act: number;
	order: number;
	storyDay: number | null;
	status: string;
	pov: string;
	location: string;
	plotlines: string[];
}

function makeFixture() {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>();
	const byPath = new Map<string, TFile>();
	const byLink = new Map<string, TFile>();
	const resolvedLinks: Record<string, Record<string, number>> = {};
	const all: TFile[] = [];

	const mk = (basename: string, path: string): TFile => createMockTFile({ basename, path });
	const reg = (file: TFile, cache: CachedMetadata, linkName?: string): TFile => {
		caches.set(file, cache);
		byPath.set(file.path, file);
		all.push(file);
		if (linkName !== undefined) byLink.set(linkName, file);
		return file;
	};
	const tag = (t: string): CachedMetadata => createMockCachedMetadata({ tags: [createMockTagCache(t)] });
	const plCache = (name: string): CachedMetadata =>
		createMockCachedMetadata({ tags: [createMockTagCache("#planning/plotline")], frontmatter: { type: "plotline", name } });

	const book = reg(mk("Wardens of Moonharbor", "20 Planning/Wardens of Moonharbor.md"), tag("#planning/book"), "Wardens of Moonharbor");
	reg(mk("The Dying Light", "20 Planning/The Dying Light.md"), plCache("The Dying Light"), "The Dying Light");
	reg(mk("The Warden's Oath", "20 Planning/The Warden's Oath.md"), plCache("The Warden's Oath"), "The Warden's Oath");
	reg(mk("Mara Stoneway", "30 Canon/Mara Stoneway.md"), tag("#canon/character"), "Mara Stoneway");
	reg(mk("Jonas Kell", "30 Canon/Jonas Kell.md"), tag("#canon/character"), "Jonas Kell");

	const scene = (n: number, o: SceneOpts): TFile => {
		const path = `10 Manuscript/WoM/Scene ${n}.md`;
		const file = mk(`Scene ${n}`, path);
		const links = [
			createMockFrontmatterLink("book", "Wardens of Moonharbor"),
			createMockFrontmatterLink("pov", o.pov),
			createMockFrontmatterLink("location", o.location),
			...o.plotlines.map((p, i) => createMockFrontmatterLink(`plotlines.${i}`, p)),
		];
		reg(file, createMockCachedMetadata({
			tags: [createMockTagCache("#manuscript/scene")],
			frontmatter: { type: "scene", title: `Scene ${n}`, act: o.act, order: o.order, storyDay: o.storyDay, status: o.status, when: `Night ${n}` },
			frontmatterLinks: links,
		}));
		const edges: Record<string, number> = { [book.path]: 1 };
		for (const p of o.plotlines) {
			const dest = byLink.get(p);
			if (dest) edges[dest.path] = 1;
		}
		resolvedLinks[path] = edges;
		return file;
	};

	const s1 = scene(1, { act: 1, order: 10, storyDay: 1, status: "draft", pov: "Mara Stoneway", location: "Moonharbor", plotlines: ["The Dying Light"] });
	scene(2, { act: 1, order: 20, storyDay: 2, status: "outline", pov: "Jonas Kell", location: "The Salty Gull", plotlines: ["The Dying Light", "The Warden's Oath"] });
	scene(3, { act: 2, order: 30, storyDay: 3, status: "draft", pov: "Mara Stoneway", location: "Moonharbor", plotlines: ["The Warden's Oath"] });

	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => byLink.get(l) ?? null);
	vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p) => byPath.get(p) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue(all);
	app.metadataCache.resolvedLinks = resolvedLinks;
	app.workspace.getActiveFile = vi.fn(() => book);

	return { app, book, s1 };
}

function makeView(app: App): AnvilView {
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = app;
	return new AnvilView(leaf, { settings: { getLinkClickAction: () => "drill" }, drill: vi.fn() });
}
function body(view: AnvilView): HTMLElement {
	return view.contentEl.querySelector(".sf-ws-body") as HTMLElement;
}
function click(el: Element | null): void {
	if (!el) throw new Error("no element to click");
	el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

describe("AnvilView M6 — layout routing", () => {
	let fx: ReturnType<typeof makeFixture>;
	let view: AnvilView;

	beforeEach(async () => {
		Notice._reset();
		fx = makeFixture();
		view = makeView(fx.app);
		await view.onOpen();
	});

	it("M5 regression: Timeline rail renders act sections + one card per scene", () => {
		expect(body(view).querySelectorAll(".sf-tl-card")).toHaveLength(3);
		expect(body(view).querySelectorAll(".sf-section").length).toBe(2);
	});

	it("M5 regression: Plotlines list still renders plotline sections", () => {
		view.setLayout("plotlines");
		expect(body(view).querySelector(".sf-tl-card")).toBeNull();
		expect(body(view).querySelectorAll(".sf-section").length).toBeGreaterThan(0);
	});

	it("routes the kanban layout to the Kanban board", () => {
		view.setLayout("kanban");
		expect(body(view).querySelector(".sf-kb-board")).not.toBeNull();
		// Six status columns from the vocab.
		expect(body(view).querySelectorAll(".sf-kb-col").length).toBeGreaterThanOrEqual(6);
		expect(body(view).querySelectorAll(".sf-kb-card")).toHaveLength(3);
	});

	it("routes the plotgrid layout to the Plotgrid matrix", () => {
		view.setLayout("plotgrid");
		expect(body(view).querySelector(".sf-pg-table")).not.toBeNull();
		expect(body(view).querySelectorAll(".sf-pg-cell").length).toBeGreaterThan(0);
	});
});

describe("AnvilView M6 — Timeline toolbar", () => {
	let fx: ReturnType<typeof makeFixture>;
	let view: AnvilView;

	function selectKey(k: string): void {
		const sel = view.contentEl.querySelector(".sf-ws-tlkey-select") as HTMLSelectElement;
		sel.value = k;
		sel.dispatchEvent(new Event("change", { bubbles: true }));
	}

	beforeEach(async () => {
		fx = makeFixture();
		view = makeView(fx.app);
		await view.onOpen();
	});

	// Spec 021 T5.2 (F8-1): the picker is built from SWIMLANE_KEYS, so Character is the fourth option.
	it("has a group-by <select> dropdown with POV / Location / Plotline / Character options", () => {
		const sel = view.contentEl.querySelector(".sf-ws-tlkey-select") as HTMLSelectElement;
		expect(sel).not.toBeNull();
		expect(sel.tagName).toBe("SELECT");
		const opts = [...sel.querySelectorAll("option")].map((o) => (o as HTMLOptionElement).value);
		expect(opts).toEqual(["pov", "location", "plotline", "character"]);
	});

	it("mounts the zoom controls in the head (not the tlbar) in rail mode", () => {
		// Controls live in the head row (its right-hand cluster, U3), outside the timeline-specific bar.
		expect(view.contentEl.querySelector(".sf-ws-head > .sf-ws-headtools > .sf-ws-zoomslot .sf-zoom-bar")).not.toBeNull();
		// NOT inside the tlbar.
		expect(view.contentEl.querySelector(".sf-ws-tlbar .sf-zoom-bar")).toBeNull();
		// The scaled timeline body lives in the main body.
		expect(body(view).querySelector(".sf-zoom-scaled .sf-tl-rail")).not.toBeNull();
	});

	it("switches Rail → Swimlane and renders the columns grid inside the zoom wrapper", () => {
		click(view.contentEl.querySelector(`[data-ws-tlmode="swimlane"]`));
		// The swimlane grid is rendered inside the zoom-scaled element (zoom applies to all layouts).
		expect(body(view).querySelector(".sf-zoom-scaled .sf-sw-grid")).not.toBeNull();
	});

	it("disables the group-by dropdown in rail mode, enables it in swimlane", () => {
		const sel = view.contentEl.querySelector(".sf-ws-tlkey-select") as HTMLSelectElement;
		expect(sel.disabled).toBe(true);
		click(view.contentEl.querySelector(`[data-ws-tlmode="swimlane"]`));
		expect(sel.disabled).toBe(false);
	});

	it("changes the swimlane grouping key (By POV → columns named for POV characters)", () => {
		click(view.contentEl.querySelector(`[data-ws-tlmode="swimlane"]`));
		selectKey("pov");
		const heads = [...body(view).querySelectorAll(".sf-sw-lanehead")].map((e) => e.textContent);
		expect(heads).toContain("Mara Stoneway");
		expect(heads).toContain("Jonas Kell");
	});

	it("remembers the swimlane key per scope (selected key wins after a re-render)", () => {
		click(view.contentEl.querySelector(`[data-ws-tlmode="swimlane"]`));
		selectKey("location");
		// A fresh render (re-selecting the layout) keeps the chosen swimlane key.
		view.setLayout("timeline");
		const sel = view.contentEl.querySelector(".sf-ws-tlkey-select") as HTMLSelectElement;
		expect(sel.value).toBe("location");
	});

	it("zoom-in changes the scale custom property", () => {
		const scaled = body(view).querySelector(".sf-zoom-scaled") as HTMLElement;
		expect(scaled.style.getPropertyValue("--sf-zoom") || "1").toBe("1");
		click(view.contentEl.querySelector(`[aria-label="Zoom in"]`));
		expect(scaled.style.getPropertyValue("--sf-zoom")).not.toBe("1");
	});

	it("zoom-in is functional for the kanban layout (hoisted zoom child listeners are live)", () => {
		view.setLayout("kanban");
		const scaled = body(view).querySelector(".sf-zoom-scaled") as HTMLElement;
		expect(scaled).not.toBeNull();
		// Before clicking, scale is at default (unset or "1").
		expect(scaled.style.getPropertyValue("--sf-zoom") || "1").toBe("1");
		click(view.contentEl.querySelector(`[aria-label="Zoom in"]`));
		const zoom = scaled.style.getPropertyValue("--sf-zoom");
		expect(zoom).not.toBe("");
		expect(zoom).not.toBe("1");
	});

	it("zoom controls are present in the head for the kanban layout", () => {
		view.setLayout("kanban");
		expect(view.contentEl.querySelector(".sf-ws-head > .sf-ws-headtools > .sf-ws-zoomslot .sf-zoom-bar")).not.toBeNull();
	});

	it("kanban board renders inside .sf-zoom-scaled", () => {
		view.setLayout("kanban");
		expect(body(view).querySelector(".sf-zoom-scaled .sf-kb-board")).not.toBeNull();
	});

	it("plotgrid renders inside .sf-zoom-scaled", () => {
		view.setLayout("plotgrid");
		expect(body(view).querySelector(".sf-zoom-scaled .sf-pg-table")).not.toBeNull();
	});
});

describe("AnvilView M6 — handler lifecycle + aria-live", () => {
	it("creates an aria-live=polite region", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();
		const live = view.contentEl.querySelector(".sf-ws-live");
		expect(live).not.toBeNull();
		expect(live?.getAttribute("aria-live")).toBe("polite");
	});

	it("constructs exactly one InteractionHandler and destroys it on close", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();
		const pv = view as unknown as { _handler: { destroy: () => void } | null };
		expect(pv._handler).not.toBeNull();
		const destroySpy = vi.spyOn(pv._handler!, "destroy");
		await view.onClose();
		expect(destroySpy).toHaveBeenCalledTimes(1);
		expect(pv._handler).toBeNull();
	});

	it("registers a metadataCache 'changed' subscription (ADR-22)", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();
		expect(vi.mocked(fx.app.metadataCache.on)).toHaveBeenCalledWith("changed", expect.any(Function));
	});

	it("announces a committed keyboard write into the aria-live region", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();
		const pv = view as unknown as { _announce: (m: string) => void };
		pv._announce("Updated Scene 1: storyDay=2");
		expect(view.contentEl.querySelector(".sf-ws-live")?.textContent).toBe("Updated Scene 1: storyDay=2");
	});
});

describe("AnvilView M6 — zoom listener lifecycle (W2)", () => {
	it("zoom listeners are bounded per render: prior child is unloaded on re-render", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();

		// After onOpen() the view is in rail mode and has rendered once.
		// Inspect via the private field.
		const pv = view as unknown as { _zoomChild: { _cleanupFns: Array<() => unknown>; _children: unknown[] } | null; _render: () => void };

		// Capture the first zoom child.
		const firstChild = pv._zoomChild;
		expect(firstChild).not.toBeNull();
		// The first child has exactly 4 cleanup fns (3 buttons + 1 wheel listener).
		expect(firstChild!._cleanupFns.length).toBe(4);

		// Re-render (simulates metadataCache.changed) twice more.
		pv._render();
		const secondChild = pv._zoomChild;
		expect(secondChild).not.toBeNull();
		expect(secondChild).not.toBe(firstChild);
		// The first child has been unloaded: its cleanup fns are cleared.
		expect(firstChild!._cleanupFns.length).toBe(0);
		// The second child now holds exactly 4 fns.
		expect(secondChild!._cleanupFns.length).toBe(4);

		pv._render();
		const thirdChild = pv._zoomChild;
		expect(thirdChild).not.toBe(secondChild);
		// Second child is also unloaded.
		expect(secondChild!._cleanupFns.length).toBe(0);
		// Only the latest child's 4 listeners remain — no unbounded accumulation.
		expect(thirdChild!._cleanupFns.length).toBe(4);
	});

	it("onClose unloads the zoom child releasing its listeners (belt-and-suspenders)", async () => {
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();

		const pv = view as unknown as { _zoomChild: { _cleanupFns: Array<() => unknown> } | null };
		const child = pv._zoomChild;
		expect(child).not.toBeNull();
		expect(child!._cleanupFns.length).toBe(4);

		await view.onClose();

		// After close the child is nulled and its cleanups have run.
		expect(pv._zoomChild).toBeNull();
		expect(child!._cleanupFns.length).toBe(0);
	});
});

describe("AnvilView M6 — write-error surface (ADR-24)", () => {
	it("marks the card with an error class and fires a Notice on write failure", async () => {
		Notice._reset();
		const fx = makeFixture();
		const view = makeView(fx.app);
		await view.onOpen();
		view.setLayout("kanban");

		const pv = view as unknown as {
			_surfaceWriteError: (file: TFile, result: { ok: false; reason: string; message: string; keepDirty: true }) => void;
		};
		pv._surfaceWriteError(fx.s1, { ok: false, reason: "write", message: "Couldn't write frontmatter.", keepDirty: true });

		const card = [...body(view).querySelectorAll(".sf-kb-card")].find(
			(c) => c.getAttribute("data-sf-card-path") === fx.s1.path,
		);
		expect(card?.classList.contains("sf-card--error")).toBe(true);
		expect(Notice._instances.length).toBe(1);
		expect(Notice._instances[0]!.message).toContain("Couldn't write");
	});
});

// #32 (spec 008 F2): a click anywhere on a Kanban card inspects its scene, not only on the title.
describe("AnvilView M6 — a Kanban card body inspects the scene (#32)", () => {
	let fx: ReturnType<typeof makeFixture>;
	let view: AnvilView;
	let drill: ReturnType<typeof vi.fn<(file: TFile) => void>>;

	beforeEach(async () => {
		Notice._reset();
		fx = makeFixture();
		drill = vi.fn<(file: TFile) => void>();
		const leaf = new WorkspaceLeaf();
		(leaf as unknown as { app: App }).app = fx.app;
		view = new AnvilView(leaf, { settings: { getLinkClickAction: () => "drill" }, drill });
		await view.onOpen();
		document.body.appendChild(view.contentEl);
		view.setLayout("kanban");
	});

	const cardOf = (path: string): HTMLElement => {
		const card = body(view).querySelector<HTMLElement>(`.sf-kb-card[data-sf-card-path="${path}"]`);
		if (!card) throw new Error(`no Kanban card for ${path}`);
		return card;
	};
	// jsdom has no PointerEvent; the handler reads only button and the coordinates. Move and up
	// are dispatched on the window, where the handler listens (ADR-15).
	const pointer = (type: string, el: EventTarget, x: number): void => {
		el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }));
	};

	it("a click on the card's meta row inspects the scene", () => {
		click(cardOf(fx.s1.path).querySelector(".sf-kb-card-meta"));
		expect(drill).toHaveBeenCalledTimes(1);
		expect(drill.mock.calls[0]?.[0]).toBe(fx.s1);
	});

	it("Enter on the focused card inspects the scene (keyboard parity)", () => {
		const card = cardOf(fx.s1.path);
		card.focus();
		card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		expect(drill).toHaveBeenCalledTimes(1);
		expect(drill.mock.calls[0]?.[0]).toBe(fx.s1);
	});

	it("the click that ends a drag does not inspect", () => {
		const card = cardOf(fx.s1.path);
		Object.defineProperty(activeDocument, "elementFromPoint", { value: () => card, configurable: true, writable: true });
		pointer("pointerdown", card, 0);
		pointer("pointermove", window, 40);
		pointer("pointerup", window, 40);
		click(card);
		expect(drill).not.toHaveBeenCalled();
		// The next plain click inspects again.
		click(cardOf(fx.s1.path).querySelector(".sf-kb-card-meta"));
		expect(drill).toHaveBeenCalledTimes(1);
	});
});

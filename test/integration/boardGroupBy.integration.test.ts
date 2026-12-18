/**
 * boardGroupBy.integration.test.ts — every Board grouping end to end (spec 019 T4.1).
 *
 * The REAL Anvil, InteractionHandler, writer (`commit` / `commitMany`), write recorder and undo
 * journal run on a mock vault (journalHarness). Groupings are chosen through the real Board bar
 * select, cards are moved with pointer events and arrow keys the way the user does, and every
 * assertion reads the frontmatter the vault holds afterwards. The per-scope memory runs through
 * the plugin's own view factory and its `data.json`.
 *
 * Every SDD system criterion is named in a test title as `[F<n> <criterion>]`.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-4.md — T4.1
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — Acceptance Criteria, Runtime View, Error Handling
 * @ref docs/XDD/specs/019-kanban-group-by/requirements.md — F1–F5
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	App,
	Notice,
	WorkspaceLeaf,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	createMockTagCache,
	type TFile,
} from "../__mocks__/obsidian";
import { AnvilView } from "anvil/AnvilView";
import { ANVIL_TABS } from "anvil/anvilTabs";
import { BOARD_GROUP_BY, BOARD_GROUP_LABEL, STATUS_VOCAB, type BoardGroupBy } from "workspace/boardGrouping";
import { WORKSPACE_VIEW_TYPE } from "pluginConstants";
import type { StoryForgeData } from "store/types";
import { MARA, setup, teardownAndCheckUntouched, type Harness } from "../undo/journalHarness";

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

beforeAll(async () => {
	// The first import of `main` pulls in the whole plugin; pay for it once, not inside a test.
	await import("main");
}, 30_000);

// ---------------------------------------------------------------------------
// Fixture
//
// Column A (S1, S2 where they agree) and column B (S3 at 10, S4 at 11: no gap between them,
// so a drop before S4 renumbers). S5 has none of the grouped fields. S2 differs from S1 where a
// grouping has a text value (act "II", chapter "Prologue") or an unresolved link (Old Mill).
// Ilse has a column though no scene names her (ADR-6).
// ---------------------------------------------------------------------------

const BOOK = "20 Planning/Book.md";
const JONAS = "20 Characters/Jonas Kell.md";
const ILSE = "20 Characters/Ilse Varga.md";
const HARBOR = "20 Locations/Harbor.md";
const LIGHTHOUSE = "20 Locations/Lighthouse.md";
const scenePath = (n: number): string => `30 Scenes/Scene ${n}.md`;
const S1 = scenePath(1);
const S2 = scenePath(2);
const S3 = scenePath(3);
const S4 = scenePath(4);
const S5 = scenePath(5);
const SCENES = [S1, S2, S3, S4, S5];
const SCOPE = `book:${BOOK}`;

const scene = (n: number, extra: Record<string, unknown>): Record<string, unknown> =>
	({ type: "scene", title: `Scene ${n}`, ...extra });

const NOTES: Record<string, Record<string, unknown>> = {
	[BOOK]: {},
	[S1]: scene(1, { status: "draft", act: 1, chapter: "1", pov: "[[Mara Stoneway]]", location: "[[Harbor]]", order: 10 }),
	[S2]: scene(2, { status: "draft", act: "II", chapter: "Prologue", pov: "[[Mara Stoneway]]", location: "[[Old Mill]]", order: 20 }),
	[S3]: scene(3, { status: "revised", act: 2, chapter: "2", pov: "[[Jonas Kell]]", location: "[[Lighthouse]]", order: 10 }),
	[S4]: scene(4, { status: "revised", act: 2, chapter: "2", pov: "[[Jonas Kell]]", location: "[[Lighthouse]]", order: 11 }),
	[S5]: scene(5, { order: 5 }),
	[MARA]: {},
	[JONAS]: {},
	[ILSE]: {},
	[HARBOR]: {},
	[LIGHTHOUSE]: {},
};

const TAG_OF: Record<string, string> = {
	[BOOK]: "#planning/book",
	[MARA]: "#canon/character",
	[JONAS]: "#canon/character",
	[ILSE]: "#canon/character",
	[HARBOR]: "#canon/location",
	[LIGHTHOUSE]: "#canon/location",
};

/** What each grouping's columns A and B stand for, and what a move into B writes. */
interface GroupCase {
	readonly groupBy: Exclude<BoardGroupBy, "status">;
	readonly field: string;
	readonly a: string;
	readonly b: string;
	readonly bValue: unknown;
	/** The arrow key that moves S1 from A to B. */
	readonly key: "ArrowLeft" | "ArrowRight";
	readonly bLabel: string;
}

const STATUS_CASE = { groupBy: "status", field: "status", a: "status:draft", b: "status:revised", bValue: "revised", key: "ArrowRight", bLabel: "revised" } as const;

const CASES: readonly (GroupCase | typeof STATUS_CASE)[] = [
	STATUS_CASE,
	{ groupBy: "act", field: "act", a: "act:1", b: "act:2", bValue: 2, key: "ArrowRight", bLabel: "Act 2" },
	{ groupBy: "chapter", field: "chapter", a: "chapter:1", b: "chapter:2", bValue: "2", key: "ArrowRight", bLabel: "Chapter 2" },
	{ groupBy: "pov", field: "pov", a: "pov:Mara Stoneway", b: "pov:Jonas Kell", bValue: "[[Jonas Kell]]", key: "ArrowLeft", bLabel: "Jonas Kell" },
	{ groupBy: "location", field: "location", a: "location:Harbor", b: "location:Lighthouse", bValue: "[[Lighthouse]]", key: "ArrowRight", bLabel: "Lighthouse" },
];

const LINK_FIELDS = ["pov", "location"] as const;
const WIKILINK = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/;

/**
 * Point the metadata cache at the vault's own frontmatter store, so a write reads back as in
 * Obsidian: tags by kind, and `pov` / `location` / `characters` wikilinks as frontmatter links.
 */
function wireMetadata(app: App, files: readonly TFile[]): { book: TFile } {
	const book = files.find((f) => f.path === BOOK)!;
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f: TFile) => {
		const frontmatter = app.fileManager._getFrontmatter(f.path);
		const tag = TAG_OF[f.path];
		if (tag !== undefined) return createMockCachedMetadata({ tags: [createMockTagCache(tag)], frontmatter });
		if (!f.path.startsWith("30 Scenes/")) return createMockCachedMetadata({ frontmatter });
		const links = [createMockFrontmatterLink("book", "Book")];
		for (const key of LINK_FIELDS) {
			const m = typeof frontmatter[key] === "string" ? WIKILINK.exec(frontmatter[key]) : null;
			if (m) links.push(createMockFrontmatterLink(key, m[1]!));
		}
		const people: unknown = frontmatter["characters"];
		if (Array.isArray(people)) {
			people.forEach((v: unknown, i) => {
				const m = typeof v === "string" ? WIKILINK.exec(v) : null;
				if (m) links.push(createMockFrontmatterLink(`characters.${i}`, m[1]!));
			});
		}
		return createMockCachedMetadata({ tags: [createMockTagCache("#manuscript/scene")], frontmatter, frontmatterLinks: links });
	});
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l: string) => files.find((f) => f.basename === l) ?? null);
	vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([...files]);
	app.metadataCache.resolvedLinks = Object.fromEntries(
		files.filter((f) => f.path.startsWith("30 Scenes/")).map((f) => [f.path, { [BOOK]: 1 }]),
	);
	app.workspace.getActiveFile = vi.fn(() => book);
	return { book };
}

// ---------------------------------------------------------------------------
// The Anvil on the harness vault
// ---------------------------------------------------------------------------

interface Anvil {
	readonly h: Harness;
	readonly view: AnvilView;
	readonly stored: Map<string, BoardGroupBy>;
	pick(groupBy: BoardGroupBy): void;
	select(): HTMLSelectElement;
	colKeys(): string[];
	col(key: string): HTMLElement;
	card(path: string): HTMLElement;
	cardsIn(key: string): string[];
	live(): string;
}

const opened: AnvilView[] = [];

function query<T extends HTMLElement>(root: HTMLElement, sel: string, pred: (el: T) => boolean = () => true): T {
	const el = [...root.querySelectorAll<T>(sel)].find(pred);
	if (!el) throw new Error(`no ${sel}`);
	return el;
}

/** `notes` replaces the fixture for a variant (the default is NOTES). */
async function openAnvil(notes: Record<string, Record<string, unknown>> = NOTES): Promise<Anvil> {
	const h = setup(notes);
	wireMetadata(h.app, Object.keys(notes).map((p) => h.app.vault.getFileByPath(p)!));
	const stored = new Map<string, BoardGroupBy>();
	const leaf = new WorkspaceLeaf();
	(leaf as unknown as { app: App }).app = h.app;
	const view = new AnvilView(leaf, {
		editor: { getDock: () => "bottom" },
		undo: h.journal,
		board: {
			getGroupBy: (k) => stored.get(k) ?? "status",
			onGroupByChange: (k, g) => { if (g === "status") stored.delete(k); else stored.set(k, g); },
		},
	});
	opened.push(view);
	await view.onOpen();
	document.body.appendChild(view.contentEl);
	view.setLayout("kanban");
	const root = view.contentEl;
	return {
		h,
		view,
		stored,
		pick: (groupBy) => {
			const s = query<HTMLSelectElement>(root, ".sf-ws-kbbar select");
			s.value = groupBy;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		},
		select: () => query<HTMLSelectElement>(root, ".sf-ws-kbbar select"),
		colKeys: () => [...root.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? ""),
		col: (key) => query(root, ".sf-kb-col", (c) => c.getAttribute("data-sf-col-key") === key),
		card: (path) => query(root, ".sf-kb-card", (c) => c.getAttribute("data-sf-card-path") === path),
		cardsIn: (key) => [...query(root, ".sf-kb-col", (c) => c.getAttribute("data-sf-col-key") === key).querySelectorAll(".sf-kb-card")]
			.map((c) => c.getAttribute("data-sf-card-path") ?? ""),
		live: () => root.querySelector(".sf-ws-live")?.textContent ?? "",
	};
}

async function openGrouped(groupBy: BoardGroupBy, notes: Record<string, Record<string, unknown>> = NOTES): Promise<Anvil> {
	const a = await openAnvil(notes);
	a.pick(groupBy);
	return a;
}

function drag(card: HTMLElement, onto: Element): void {
	const ev = (type: string, x: number, buttons: number): PointerEvent =>
		new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons, pointerId: 1 });
	card.dispatchEvent(ev("pointerdown", 100, 1));
	window.dispatchEvent(ev("pointermove", 140, 1));
	dropTarget = onto;
	window.dispatchEvent(ev("pointerup", 140, 0));
}

function press(card: HTMLElement, key: string): void {
	card.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

/** Every scene's frontmatter. */
function snapshot(h: Harness): Record<string, Record<string, unknown>> {
	return Object.fromEntries(SCENES.map((p) => [p, h.fm(p)]));
}

/** The keys that differ from `before`, per note: the new value, or "<removed>". */
function changes(h: Harness, before: Record<string, Record<string, unknown>>): Record<string, Record<string, unknown>> {
	const out: Record<string, Record<string, unknown>> = {};
	for (const p of SCENES) {
		const now = h.fm(p);
		const was = before[p]!;
		const diff: Record<string, unknown> = {};
		for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
			if (JSON.stringify(was[k]) === JSON.stringify(now[k])) continue;
			diff[k] = k in now ? now[k] : "<removed>";
		}
		if (Object.keys(diff).length > 0) out[p] = diff;
	}
	return out;
}

const fmWrites = (h: Harness): number => vi.mocked(h.app.fileManager.processFrontMatter).mock.calls.length;

/** The open "New chapter" dialog, driven through its own DOM. */
function dialog(): { input: HTMLInputElement; button(label: string): HTMLButtonElement; type(text: string): void } {
	const el = document.body.querySelector<HTMLElement>(".sf-chapter-modal");
	if (!el) throw new Error("no New chapter dialog");
	const input = el.querySelector<HTMLInputElement>("input")!;
	return {
		input,
		button: (label) => query<HTMLButtonElement>(el, "button", (b) => b.textContent === label),
		type: (text) => {
			input.value = text;
			input.dispatchEvent(new Event("input"));
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	dropTarget = null;
	Notice._reset();
});

afterEach(async () => {
	for (const view of opened.splice(0)) {
		view.contentEl.remove();
		await view.onClose();
	}
	document.body.querySelectorAll(".modal").forEach((m) => m.remove());
	vi.useRealTimers();
	teardownAndCheckUntouched();
});

// ---------------------------------------------------------------------------
// F1 — the control
// ---------------------------------------------------------------------------

describe("F1: the Board bar", () => {
	it("[F1 control] shows Group by with the five options in G1b order on the Board, hidden on every other tab", async () => {
		const a = await openAnvil();
		const select = a.select();
		expect(select.closest(".sf-ws-kbbar")!.querySelector(".sf-ws-kbbar-label")!.textContent).toBe("Group by");
		expect([...select.options].map((o) => o.value)).toEqual([...BOARD_GROUP_BY]);
		expect([...select.options].map((o) => o.textContent)).toEqual(BOARD_GROUP_BY.map((g) => BOARD_GROUP_LABEL[g]));
		for (const tab of ANVIL_TABS) {
			a.view.setLayout(tab);
			expect(select.closest(".sf-ws-kbbar")!.classList.contains("sf-ws-kbbar--hidden")).toBe(tab !== "kanban");
		}
	});

	it("[F1 default] a scope with no stored grouping renders the status board", async () => {
		const a = await openAnvil();
		expect(a.select().value).toBe("status");
		expect(a.colKeys()).toEqual([...STATUS_VOCAB.map((s) => `status:${s}`), "none"]);
	});

	it.each(BOARD_GROUP_BY)("[F1 choose] choosing %s stores it per scope, re-renders and writes no note", async (groupBy) => {
		const a = await openAnvil();
		a.pick(groupBy === "status" ? "act" : groupBy);
		a.pick(groupBy);
		await vi.runAllTimersAsync();
		expect(a.stored.get(SCOPE)).toBe(groupBy === "status" ? undefined : groupBy);
		expect(a.colKeys().every((k) => k === "none" || k === "new" || k.startsWith(`${groupBy}:`))).toBe(true);
		expect(fmWrites(a.h)).toBe(0);
		expect(a.h.journal.peek().undo).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// F2 — columns
// ---------------------------------------------------------------------------

describe("F2: columns", () => {
	it.each(BOARD_GROUP_BY)("[F2 exactly once] grouped by %s, every scene sits in exactly one column", async (groupBy) => {
		const a = await openGrouped(groupBy);
		const placed = a.colKeys().flatMap((k) => (k === "new" ? [] : a.cardsIn(k)));
		expect([...placed].sort()).toEqual([...SCENES].sort());
	});

	it.each(BOARD_GROUP_BY)("[F2 count] grouped by %s, each column's header counts its cards", async (groupBy) => {
		const a = await openGrouped(groupBy);
		for (const key of a.colKeys().filter((k) => k !== "new")) {
			expect(a.col(key).querySelector(".sf-kb-col-count")!.textContent).toBe(String(a.cardsIn(key).length));
		}
	});

	it("[F2 status] the six statuses in order, then No status (holding S5)", async () => {
		const a = await openGrouped("status");
		expect(a.colKeys()).toEqual([...STATUS_VOCAB.map((s) => `status:${s}`), "none"]);
		expect(a.cardsIn("none")).toEqual([S5]);
	});

	it("[F2 status] No status is drawn even when every scene has a valid status: count 0 and its hint", async () => {
		const a = await openGrouped("status", { ...NOTES, [S5]: scene(5, { status: "idea", order: 5 }) });
		expect(a.colKeys()).toEqual([...STATUS_VOCAB.map((s) => `status:${s}`), "none"]);
		const none = a.col("none");
		expect(none.querySelector(".sf-kb-col-label")!.textContent).toBe("No status");
		expect(none.querySelector(".sf-kb-col-count")!.textContent).toBe("0");
		expect(none.querySelector(".sf-kb-col-hint")!.textContent).toBe("Drop here to clear the status");
		expect(a.cardsIn("none")).toEqual([]);
	});

	it("[F2 act] numeric acts ascending with their label, then text acts, then New act, then No act", async () => {
		const a = await openGrouped("act");
		expect(a.colKeys()).toEqual(["act:1", "act:2", "act:t:II", "new", "none"]);
		expect(a.col("act:2").querySelector(".sf-kb-col-label")!.textContent).toBe("Act 2");
		expect(a.col("act:t:II").querySelector(".sf-kb-col-label")!.textContent).toBe("Act II");
	});

	it("[F2 chapter] chapters in natural order with the P5 label, then New chapter, then No chapter", async () => {
		const a = await openGrouped("chapter");
		expect(a.colKeys()).toEqual(["chapter:1", "chapter:2", "chapter:Prologue", "new", "none"]);
		expect(a.col("chapter:2").querySelector(".sf-kb-col-label")!.textContent).toBe("Chapter 2");
		expect(a.col("chapter:Prologue").querySelector(".sf-kb-col-label")!.textContent).toBe("Prologue");
	});

	it("[F2 pov/location] one column per in-scope character by name, empty ones included, then No POV", async () => {
		const a = await openGrouped("pov");
		expect(a.colKeys()).toEqual(["pov:Ilse Varga", "pov:Jonas Kell", "pov:Mara Stoneway", "none"]);
		expect(a.cardsIn("pov:Ilse Varga")).toEqual([]);
	});

	it("[F2 pov/location] locations by name plus an unresolved value, which is marked", async () => {
		const a = await openGrouped("location");
		expect(a.colKeys()).toEqual(["location:Harbor", "location:Lighthouse", "location:Old Mill", "none"]);
		const unresolved = (k: string): boolean =>
			a.col(k).querySelector(".sf-kb-col-label")!.classList.contains("sf-kb-col-label--unresolved");
		expect(unresolved("location:Old Mill")).toBe(true);
		expect(unresolved("location:Harbor")).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// F3 — moving a card, for every grouping
// ---------------------------------------------------------------------------

describe.each(CASES)("F3: moving a card grouped by $groupBy", (c) => {
	it("[F3 drop] a drop before S4 in another column writes the field and order in one step, and renumbers S4", async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		drag(a.card(S1), a.card(S4));
		await vi.runAllTimersAsync();

		// S3 10, S4 11 leave no gap: the post-drop sequence is S3 10, S1 20, S4 30.
		expect(changes(a.h, before)).toEqual({
			[S1]: { [c.field]: c.bValue, order: 20 },
			[S4]: { order: 30 },
		});
		expect(a.cardsIn(c.b)).toEqual([S3, S1, S4]);
		expect(a.h.journal.peek().undo?.label).toBe("3 changes in 2 notes");
	});

	it("[F3 undo] one undo restores the field, the order and the sibling order", async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		drag(a.card(S1), a.card(S4));
		await vi.runAllTimersAsync();

		expect((await a.h.journal.undo()).kind).toBe("applied");
		expect(snapshot(a.h)).toEqual(before);
		expect(a.h.journal.peek().undo).toBeNull();
		a.view.setLayout("kanban");
		expect(a.cardsIn(c.a)).toContain(S1);
	});

	it("[F3 none] a drop into the No column removes the key and appends the card", async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		drag(a.card(S1), a.col("none"));
		await vi.runAllTimersAsync();

		expect(changes(a.h, before)).toEqual({ [S1]: { [c.field]: "<removed>", order: 15 } });
		expect(c.field in a.h.fm(S1)).toBe(false);
		expect(a.cardsIn("none")).toEqual([S5, S1]);

		expect((await a.h.journal.undo()).kind).toBe("applied");
		expect(snapshot(a.h)).toEqual(before);
	});

	it("[F3 same column] a drop in its own column writes only order; a drop where it already is writes nothing", async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		drag(a.card(S4), a.col(c.b));
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(0);
		expect(a.h.journal.peek().undo).toBeNull();

		drag(a.card(S4), a.card(S3));
		await vi.runAllTimersAsync();
		expect(changes(a.h, before)).toEqual({ [S4]: { order: 0 } });
		expect(a.cardsIn(c.b)).toEqual([S4, S3]);
	});

	it("[F3 click] a click on a card or a column header, and a press without a drag, write nothing", async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		a.card(S1).click();
		a.col(c.b).querySelector<HTMLElement>(".sf-kb-col-head")!.click();
		a.col("none").querySelector<HTMLElement>(".sf-kb-col-head")!.click();
		const card = a.card(S3);
		const at = (type: string, buttons: number): PointerEvent =>
			new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: 100, button: 0, buttons, pointerId: 1 });
		card.dispatchEvent(at("pointerdown", 1));
		dropTarget = a.col(c.a);
		window.dispatchEvent(at("pointerup", 0));
		card.click();
		await vi.runAllTimersAsync();

		expect(fmWrites(a.h)).toBe(0);
		expect(snapshot(a.h)).toEqual(before);
		expect(a.h.journal.peek().undo).toBeNull();
	});

	it(`[F3 keys] ${c.key} moves S1 to the neighbouring column, writes as a drop and announces it`, async () => {
		const a = await openGrouped(c.groupBy);
		const before = snapshot(a.h);
		press(a.card(S1), c.key);
		await vi.runAllTimersAsync();

		// A key move appends: after S4's 11.
		expect(changes(a.h, before)).toEqual({ [S1]: { [c.field]: c.bValue, order: 21 } });
		expect(a.live()).toBe(`Moved Scene 1 to ${c.bLabel}, position 3 of 3`);
		expect((await a.h.journal.undo()).kind).toBe("applied");
		expect(snapshot(a.h)).toEqual(before);
	});
});

// ---------------------------------------------------------------------------
// Status board parity with M6 (CON-4: only the count and the No status removal are new)
// ---------------------------------------------------------------------------

describe("status board parity with M6: drop, columns and No status", () => {
	it("[M6 T8.4] a drop at a column's end is ONE processFrontMatter call setting status and order", async () => {
		const a = await openAnvil();
		const before = snapshot(a.h);
		drag(a.card(S1), a.col("status:revised"));
		await vi.runAllTimersAsync();

		const pfm = vi.mocked(a.h.app.fileManager.processFrontMatter);
		expect(pfm).toHaveBeenCalledOnce();
		expect((pfm.mock.calls[0]![0] as TFile).path).toBe(S1);
		expect(changes(a.h, before)).toEqual({ [S1]: { status: "revised", order: 21 } });
		// Sibling facts survive the write.
		expect(a.h.fm(S1)).toMatchObject({ act: 1, chapter: "1", pov: "[[Mara Stoneway]]", location: "[[Harbor]]" });
		expect(a.card(S1).getAttribute("data-sf-card-status")).toBe("revised");
	});

	it("[M6] status columns keep data-sf-status, and a card dropped on a status column joins it", async () => {
		const a = await openAnvil();
		const draft = a.view.contentEl.querySelector<HTMLElement>(".sf-kb-col[data-sf-status='draft']")!;
		expect(draft.getAttribute("data-sf-col-key")).toBe("status:draft");
		drag(a.card(S3), draft);
		await vi.runAllTimersAsync();
		expect(a.h.fm(S3)).toMatchObject({ status: "draft", order: 30 });
	});

	it("[ADR-3] a drop on No status removes the key instead of writing status: \"\"", async () => {
		const a = await openAnvil();
		drag(a.card(S3), a.col("none"));
		await vi.runAllTimersAsync();
		expect("status" in a.h.fm(S3)).toBe(false);
	});
});

describe("M6 parity: the empty state (007 requirements, Kanban)", () => {
	const NO_SCENES = Object.fromEntries(Object.entries(NOTES).filter(([p]) => !SCENES.includes(p)));

	it.each(["status", "pov"] as const)("[M6 empty] grouped by %s, no scenes in scope shows the empty-state message, never a blank board", async (groupBy) => {
		const a = await openGrouped(groupBy, NO_SCENES);
		expect(a.select().value).toBe(groupBy);
		expect(a.view.contentEl.querySelector(".sf-kb-board")).toBeNull();
		expect(a.view.contentEl.textContent).toContain("No scenes in scope.");
	});
});

// ---------------------------------------------------------------------------
// F4 — new values
// ---------------------------------------------------------------------------

describe("F4: New act / New chapter", () => {
	it("[F4 new act] a drop on New act writes act = max numeric act + 1 (text acts ignored), order 10, as one undo step", async () => {
		const a = await openGrouped("act");
		const before = snapshot(a.h);
		drag(a.card(S4), a.col("new"));
		await vi.runAllTimersAsync();

		expect(changes(a.h, before)).toEqual({ [S4]: { act: 3, order: 10 } });
		expect(a.colKeys()).toEqual(["act:1", "act:2", "act:3", "act:t:II", "new", "none"]);
		expect((await a.h.journal.undo()).kind).toBe("applied");
		expect(snapshot(a.h)).toEqual(before);
	});

	it("[F4 new act] with no numeric act (only the text act II), a drop on New act writes act: 1", async () => {
		const noNumeric = Object.fromEntries(Object.entries(NOTES).map(([p, fm]) => {
			if (!SCENES.includes(p) || p === S2) return [p, fm];
			const { act: _act, ...rest } = fm;
			return [p, rest];
		}));
		const a = await openGrouped("act", noNumeric);
		expect(a.colKeys()).toEqual(["act:t:II", "new", "none"]);
		const before = snapshot(a.h);
		drag(a.card(S1), a.col("new"));
		await vi.runAllTimersAsync();

		// S1 was at order 10; the new column is empty, so its order stays 10.
		expect(changes(a.h, before)).toEqual({ [S1]: { act: 1 } });
		expect(a.h.fm(S1).order).toBe(10);
		expect(a.colKeys()).toEqual(["act:1", "act:t:II", "new", "none"]);
	});

	it("[F4 new act] → onto New act announces the new act's label", async () => {
		const a = await openGrouped("act");
		press(a.card(S3), "ArrowRight"); // act 2 → act II (text)
		await vi.runAllTimersAsync();
		press(a.card(S3), "ArrowRight"); // act II → New act
		await vi.runAllTimersAsync();
		expect(a.h.fm(S3).act).toBe(3);
		expect(a.live()).toBe("Moved Scene 3 to Act 3, position 1 of 1");
	});

	it("[F4 new chapter] a drop opens the prompt and writes nothing; Create writes chapter and order as one undo step", async () => {
		const a = await openGrouped("chapter");
		const before = snapshot(a.h);
		drag(a.card(S4), a.col("new"));
		await vi.runAllTimersAsync();
		expect(fmWrites(a.h)).toBe(0);
		// "Prologue" is not a whole number, so nothing is suggested (ADR-4).
		expect(dialog().input.value).toBe("");

		dialog().type("3");
		dialog().button("Create").click();
		await vi.runAllTimersAsync();
		expect(changes(a.h, before)).toEqual({ [S4]: { chapter: "3", order: 10 } });
		expect(a.colKeys()).toEqual(["chapter:1", "chapter:2", "chapter:3", "chapter:Prologue", "new", "none"]);

		expect((await a.h.journal.undo()).kind).toBe("applied");
		expect(snapshot(a.h)).toEqual(before);
		expect(a.h.journal.peek().undo).toBeNull();
	});

	it("[F4 new chapter] Cancel writes nothing and adds no undo step", async () => {
		const a = await openGrouped("chapter");
		const before = snapshot(a.h);
		drag(a.card(S1), a.col("new"));
		dialog().button("Cancel").click();
		await vi.runAllTimersAsync();
		expect(document.body.querySelector(".sf-chapter-modal")).toBeNull();
		expect(fmWrites(a.h)).toBe(0);
		expect(snapshot(a.h)).toEqual(before);
		expect(a.h.journal.peek().undo).toBeNull();
	});

	it.each(["status", "pov", "location"] as const)("[F4 none] grouped by %s, there is no New column", async (groupBy) => {
		const a = await openGrouped(groupBy);
		expect(a.colKeys()).not.toContain("new");
	});
});

// ---------------------------------------------------------------------------
// F5 — the card under each grouping
// ---------------------------------------------------------------------------

describe("F5: the card", () => {
	const povPill = (a: Anvil): boolean => a.card(S1).querySelector(".sf-kb-pill-key") !== null;
	const locLine = (a: Anvil): boolean => a.card(S1).querySelector(".sf-kb-card-loc") !== null;

	it("[F5 pov] grouped by pov, the card has no POV pill", async () => {
		const a = await openGrouped("pov");
		expect(povPill(a)).toBe(false);
		expect(locLine(a)).toBe(true);
	});

	it("[F5 pov] grouped by pov, the POV's slot goes to the other characters, with no POV: key", async () => {
		// Mara is the POV; three others. The card shows three people at most (spec 018).
		const withPeople = {
			...NOTES,
			[S1]: { ...NOTES[S1], characters: ["[[Mara Stoneway]]", "[[Jonas Kell]]", "[[Ilse Varga]]", "[[Tomas Brand]]"] },
		};
		const pills = (a: Anvil): string[] =>
			[...a.card(S1).querySelectorAll(".sf-kb-pill")].map((el) => el.textContent ?? "");
		const more = (a: Anvil): string | null => a.card(S1).querySelector(".sf-kb-card-more")?.textContent ?? null;

		const a = await openGrouped("status", withPeople);
		expect(pills(a)).toEqual(["POV: Mara Stoneway", "Jonas Kell", "Ilse Varga"]);
		expect(more(a)).toBe("+1");

		a.pick("pov");
		expect(pills(a)).toEqual(["Jonas Kell", "Ilse Varga", "Tomas Brand"]);
		expect(more(a)).toBeNull();
		expect(a.card(S1).querySelector(".sf-kb-pill-key")).toBeNull();
		expect(a.card(S1).textContent).not.toContain("POV:");
	});

	it("[F5 location] grouped by location, the card has no location line", async () => {
		const a = await openGrouped("location");
		expect(locLine(a)).toBe(false);
		expect(povPill(a)).toBe(true);
	});

	it.each(["status", "act", "chapter"] as const)("[F5 others] grouped by %s, the spec 018 card has both", async (groupBy) => {
		const a = await openGrouped(groupBy);
		expect(povPill(a)).toBe(true);
		expect(locLine(a)).toBe(true);
	});

	it.each(BOARD_GROUP_BY)("[F5 announce] grouped by %s, the card's name keeps POV and location", async (groupBy) => {
		const a = await openGrouped(groupBy);
		expect(a.card(S1).getAttribute("aria-label")).toBe("Scene 1 — draft. POV Mara Stoneway. At Harbor");
	});
});

// ---------------------------------------------------------------------------
// F1 remembered — through the plugin's own view factory and data.json
// ---------------------------------------------------------------------------

describe("F1 remembered: the per-scope grouping survives a re-created view and a reload", () => {
	type Plugin = InstanceType<typeof import("main").default>;

	/** A plain vault (no journal harness): the plugin installs its own writer recorder. */
	function vaultApp(): App {
		const app = new App();
		const files = Object.keys(NOTES).map((path) => {
			const name = path.slice(path.lastIndexOf("/") + 1);
			app.fileManager._setFrontmatter(path, structuredClone(NOTES[path]!));
			return createMockTFile({ path, name, basename: name.replace(/\.md$/, "") });
		});
		vi.mocked(app.vault.getFileByPath).mockImplementation((p: string) => files.find((f) => f.path === p) ?? null);
		vi.mocked(app.vault.getAbstractFileByPath).mockImplementation((p: string) => files.find((f) => f.path === p) ?? null);
		wireMetadata(app, files);
		return app;
	}

	async function loadPlugin(app: App, blob: { data: StoryForgeData }): Promise<Plugin> {
		const { default: StoryForgePlugin } = await import("main");
		const plugin = new StoryForgePlugin(app) as Plugin;
		plugin.loadData.mockImplementation(async () => structuredClone(blob.data));
		plugin.saveData.mockImplementation(async (d: unknown) => { blob.data = structuredClone(d as StoryForgeData); });
		await plugin.onload();
		return plugin;
	}

	async function openFromFactory(plugin: Plugin): Promise<AnvilView> {
		const call = plugin.registerView.mock.calls.find((c: unknown[]) => c[0] === WORKSPACE_VIEW_TYPE);
		if (!call) throw new Error("WORKSPACE_VIEW_TYPE was never registered");
		const leaf = new WorkspaceLeaf();
		leaf.app = plugin.app;
		const view = (call[1] as (leaf: WorkspaceLeaf) => AnvilView)(leaf);
		await view.onOpen();
		view.setLayout("kanban");
		return view;
	}

	const selectOf = (view: AnvilView): HTMLSelectElement => view.contentEl.querySelector<HTMLSelectElement>(".sf-ws-kbbar select")!;
	const keysOf = (view: AnvilView): string[] =>
		[...view.contentEl.querySelectorAll(".sf-kb-col")].map((c) => c.getAttribute("data-sf-col-key") ?? "");

	it("[F1 remembered] a re-created view and a reloaded plugin restore the book's grouping; another scope stays Status", async () => {
		const app = vaultApp();
		const blob = { data: {} as StoryForgeData };
		const plugin = await loadPlugin(app, blob);
		const first = await openFromFactory(plugin);
		const s = selectOf(first);
		s.value = "chapter";
		s.dispatchEvent(new Event("change", { bubbles: true }));
		await first.onClose();
		await vi.runAllTimersAsync();

		// The same plugin, a new view (the leaf was closed and reopened).
		const second = await openFromFactory(plugin);
		expect(selectOf(second).value).toBe("chapter");
		expect(keysOf(second)).toEqual(["chapter:1", "chapter:2", "chapter:Prologue", "new", "none"]);
		await second.onClose();

		// A reload: a new plugin from the saved data.json.
		plugin._runCleanup();
		const reloaded = await loadPlugin(app, blob);
		const third = await openFromFactory(reloaded);
		expect(selectOf(third).value).toBe("chapter");

		// The vault-wide scope was never grouped.
		app.workspace.getActiveFile = vi.fn(() => null);
		third.setLayout("kanban");
		expect(selectOf(third).value).toBe("status");
		await third.onClose();
		reloaded._runCleanup();

		// Nothing in the vault was written by choosing a grouping.
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("[F1 choose] choosing Status deletes the scope's entry from data.json, and a reload shows Status", async () => {
		const app = vaultApp();
		const blob = { data: {} as StoryForgeData };
		const plugin = await loadPlugin(app, blob);
		const view = await openFromFactory(plugin);
		const pick = (g: BoardGroupBy): void => {
			const s = selectOf(view);
			s.value = g;
			s.dispatchEvent(new Event("change", { bubbles: true }));
		};
		pick("pov");
		await vi.runAllTimersAsync();
		expect(blob.data.settings?.boardGroupBy).toEqual({ [SCOPE]: "pov" });

		pick("status");
		await vi.runAllTimersAsync();
		expect(blob.data.settings?.boardGroupBy).toEqual({});
		expect(keysOf(view)).toEqual([...STATUS_VOCAB.map((st) => `status:${st}`), "none"]);
		await view.onClose();
		plugin._runCleanup();

		const reloaded = await loadPlugin(app, blob);
		const again = await openFromFactory(reloaded);
		expect(selectOf(again).value).toBe("status");
		expect(keysOf(again)).toEqual([...STATUS_VOCAB.map((st) => `status:${st}`), "none"]);
		await again.onClose();
		reloaded._runCleanup();
		expect(app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("[F1 default] an invalid stored grouping falls back to Status", async () => {
		const app = vaultApp();
		const blob = { data: { settings: { boardGroupBy: { [SCOPE]: "bogus" } } } as unknown as StoryForgeData };
		const plugin = await loadPlugin(app, blob);
		const view = await openFromFactory(plugin);
		expect(selectOf(view).value).toBe("status");
		expect(keysOf(view)).toEqual([...STATUS_VOCAB.map((st) => `status:${st}`), "none"]);
		await view.onClose();
		plugin._runCleanup();
	});
});

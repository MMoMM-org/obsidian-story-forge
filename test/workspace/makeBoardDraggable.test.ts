/**
 * makeBoardDraggable — every grouping's drops, key moves, announcements and drag outline
 * (spec 019 T2.3).
 *
 * Drives the real InteractionHandler and the real commitMany against the mock vault, so a
 * drop is asserted both as the entries the strategy returns and as the frontmatter it leaves.
 * Orders come from placeInColumn only (ADR-8); siblings go through deps.renumber in the
 * gesture's group; "none" removes the key (ADR-3); "New chapter" prompts instead of writing
 * (ADR-4); describeKeyMove (ADR-10) and the outline hooks (ADR-11).
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — what a drop writes, Runtime View, ADR-4, ADR-8, ADR-10, ADR-11
 * @ref docs/XDD/specs/019-kanban-group-by/mockups.html — P6, P7
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App, augmentEl, createMockTFile, type TFile } from "../__mocks__/obsidian";
import { renderKanban, type KanbanDeps } from "workspace/renderKanban";
import { InteractionHandler } from "workspace/interactionHandler";
import { boardModel, STATUS_VOCAB, type BoardGroupBy } from "workspace/boardGrouping";
import type { Link, SceneRow } from "workspace/workspaceModel";
import { commitMany, type CommitEntry, type CommitResult } from "inspector/frontmatterWriter";
import type { JournalGroup } from "undo/journalTypes";

// ---------------------------------------------------------------------------
// jsdom shims
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
}

let underPointer: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => underPointer,
	writable: true,
	configurable: true,
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const person = (name: string): Link => ({ name, path: `characters/${name}.md` });
const MARA = person("Mara Stoneway");
const JONAS = person("Jonas Kell");

function scene(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ path: `scenes/${o.title}.md`, basename: `Scene - ${o.title}` }),
		title: o.title,
		act: o.act ?? null,
		actText: o.actText ?? "",
		chapter: o.chapter ?? "",
		order: o.order === undefined ? 10 : o.order,
		storyDay: null,
		when: "",
		status: o.status ?? "draft",
		pov: o.pov ?? null,
		location: null,
		characters: [],
		plotline: null,
		plotlines: [],
		beat: "",
		beatName: o.beatName ?? "",
		beatPath: "",
		wordcount: null,
		subtitle: "",
	};
}

interface TrackingGroup extends JournalGroup {
	readonly tracked: Promise<unknown>[];
}

function trackingGroup(): TrackingGroup {
	const tracked: Promise<unknown>[] = [];
	const g: TrackingGroup = {
		id: "g",
		tracked,
		join: () => g,
		track: <T,>(p: Promise<T>): Promise<T> => {
			tracked.push(p);
			p.catch(() => undefined);
			return p;
		},
		close: () => {},
		settled: Promise.resolve(),
	};
	return g;
}

interface Board {
	app: App;
	host: HTMLElement;
	handler: InteractionHandler;
	writes: { path: string; entries: CommitEntry[] }[];
	renumber: Mock;
	announce: Mock;
	group: TrackingGroup;
	promptNewChapter: Mock;
}

let board: Board | null = null;

/** Render `rows` grouped by `groupBy` with a real handler whose writes go through commitMany. */
function render(
	rows: SceneRow[],
	groupBy: BoardGroupBy,
	opts: {
		characters?: Link[];
		prompt?: boolean;
		renumber?: () => Promise<void>;
		group?: boolean;
		/** The list the board is drawn from (default STATUS_VOCAB). */
		statuses?: readonly string[];
		/** The live list `deps.stages` returns (default: `statuses`). */
		stages?: () => readonly string[];
	} = {},
): Board {
	const app = new App();
	for (const r of rows) {
		const fm: Record<string, unknown> = { status: r.status, order: r.order };
		if (r.act !== null) fm["act"] = r.act;
		if (r.actText !== "") fm["act"] = r.actText;
		if (r.chapter !== "") fm["chapter"] = r.chapter;
		if (r.pov !== null) fm["pov"] = `[[${r.pov.name}]]`;
		app.fileManager._setFrontmatter(r.file.path, fm);
	}
	const host = augmentEl(document.createElement("div"));
	document.body.appendChild(host);
	const writes: Board["writes"] = [];
	const group = trackingGroup();
	const announce = vi.fn();
	const handler = new InteractionHandler(app, host, {
		onWrite: (file: TFile, entries: CommitEntry[]): Promise<CommitResult> => {
			writes.push({ path: file.path, entries });
			return commitMany(app, file, entries);
		},
		onAfter: () => {},
		...(opts.group === false ? {} : { openGroup: () => group }),
		announce,
		debounceMs: 0,
		dragThreshold: 5,
	});
	const renumber = vi.fn(async (): Promise<void> => {});
	const promptNewChapter = vi.fn();
	// A given renumber is passed unwrapped: vi.fn handles the promises it returns, which would
	// hide an unhandled rejection.
	const statuses = opts.statuses ?? STATUS_VOCAB;
	const deps: KanbanDeps = {
		app,
		renumber: opts.renumber ?? renumber,
		stages: opts.stages ?? ((): readonly string[] => statuses),
		...(opts.prompt === false ? {} : { promptNewChapter }),
	};
	const columns = boardModel(rows, groupBy, { statuses, characters: opts.characters ?? [], locations: [] });
	renderKanban(host, columns, groupBy, deps, handler);
	board = { app, host, handler, writes, renumber, announce, group, promptNewChapter };
	return board;
}

const card = (b: Board, title: string): HTMLElement =>
	b.host.querySelector(`.sf-kb-card[data-sf-card-path='scenes/${title}.md']`) as HTMLElement;
const col = (b: Board, key: string): HTMLElement =>
	b.host.querySelector(`.sf-kb-col[data-sf-col-key='${key}']`) as HTMLElement;
const body = (b: Board, key: string): HTMLElement => col(b, key).querySelector(".sf-kb-col-body") as HTMLElement;
const fm = (b: Board, title: string): Record<string, unknown> => b.app.fileManager._getFrontmatter(`scenes/${title}.md`);

function pointer(type: string, target: EventTarget, x: number): void {
	target.dispatchEvent(new PointerEvent(type, {
		bubbles: true, cancelable: true, clientX: x, clientY: 100,
		button: 0, buttons: type === "pointerup" ? 0 : 1,
	}));
}

/** An armed drag of `from` released over `target`. */
async function drop(from: HTMLElement, target: Element): Promise<void> {
	pointer("pointerdown", from, 100);
	underPointer = target;
	pointer("pointermove", window, 120);
	pointer("pointerup", window, 120);
	await vi.runAllTimersAsync();
}

async function press(el: HTMLElement, key: "ArrowLeft" | "ArrowRight"): Promise<void> {
	el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
	await vi.runAllTimersAsync();
}

const shape = (entries: CommitEntry[]): { key: string; value: unknown }[] =>
	entries.map((e) => ({ key: e.key, value: e.value }));

beforeEach(() => {
	vi.useFakeTimers();
	underPointer = null;
});

afterEach(() => {
	board?.handler.destroy();
	board = null;
	document.body.replaceChildren();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Drops
// ---------------------------------------------------------------------------

describe("makeBoardDraggable — drops", () => {
	it("a drop into another value column writes the field as toFrontmatter(value) and the order", async () => {
		const b = render([scene({ title: "Gull", pov: MARA })], "pov", { characters: [JONAS, MARA] });
		await drop(card(b, "Gull"), body(b, "pov:Jonas Kell"));

		expect(b.writes).toHaveLength(1);
		expect(shape(b.writes[0]!.entries)).toEqual([
			{ key: "pov", value: "[[Jonas Kell]]" },
			{ key: "order", value: 10 },
		]);
		expect(fm(b, "Gull")["pov"]).toBe("[[Jonas Kell]]");
	});

	it("a drop into \"none\" removes the key (value undefined), not an empty value", async () => {
		const b = render([scene({ title: "Gull", pov: MARA })], "pov", { characters: [MARA] });
		await drop(card(b, "Gull"), body(b, "none"));

		const [pov, order] = b.writes[0]!.entries;
		expect(pov!.key).toBe("pov");
		expect(pov!.value).toBeUndefined();
		expect(order).toMatchObject({ key: "order", value: 10 });
		expect("pov" in fm(b, "Gull")).toBe(false);
	});

	it("under Status, a drop onto \"No status\" removes status rather than writing \"\"", async () => {
		const b = render([scene({ title: "Gull", status: "draft" })], "status");
		expect(col(b, "none").getAttribute("data-sf-status")).toBe("");
		await drop(card(b, "Gull"), body(b, "none"));

		expect(b.writes[0]!.entries[0]).toMatchObject({ key: "status" });
		expect(b.writes[0]!.entries[0]!.value).toBeUndefined();
		expect("status" in fm(b, "Gull")).toBe(false);
	});

	it("a drop into \"New act\" writes act = max numeric act + 1", async () => {
		const b = render([
			scene({ title: "One", act: 1 }),
			scene({ title: "Two", act: 2 }),
		], "act");
		await drop(card(b, "One"), col(b, "new"));

		expect(shape(b.writes[0]!.entries)).toEqual([
			{ key: "act", value: 3 },
			{ key: "order", value: 10 },
		]);
		expect(fm(b, "One")["act"]).toBe(3);
	});

	it("a drop into a text act column writes the string", async () => {
		const b = render([scene({ title: "One", act: 1 }), scene({ title: "Roman", actText: "II" })], "act");
		await drop(card(b, "One"), body(b, "act:t:II"));

		expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "act", value: "II" });
		expect(fm(b, "One")["act"]).toBe("II");
	});

	it("a drop into \"New chapter\" writes nothing and prompts with the next number and the existing chapters", async () => {
		const rows = [scene({ title: "A", chapter: "1" }), scene({ title: "B", chapter: "6" })];
		const b = render(rows, "chapter");
		await drop(card(b, "A"), col(b, "new"));

		expect(b.writes).toHaveLength(0);
		expect(b.renumber).not.toHaveBeenCalled();
		expect(b.promptNewChapter).toHaveBeenCalledOnce();
		expect(b.promptNewChapter).toHaveBeenCalledWith(rows[0], "7", ["1", "6"]);
	});

	it("\"New chapter\" suggests \"\" when a chapter is not a whole number", async () => {
		const rows = [scene({ title: "A", chapter: "1" }), scene({ title: "B", chapter: "Prologue" })];
		const b = render(rows, "chapter");
		await drop(card(b, "A"), col(b, "new"));

		expect(b.promptNewChapter).toHaveBeenCalledWith(rows[0], "", ["1", "Prologue"]);
	});

	it("without promptNewChapter, a drop into \"New chapter\" does nothing", async () => {
		const b = render([scene({ title: "A", chapter: "1" })], "chapter", { prompt: false });
		await drop(card(b, "A"), col(b, "new"));

		expect(b.writes).toHaveLength(0);
		expect(fm(b, "A")["chapter"]).toBe("1");
	});

	it("resolves the target column by key, not by label (two columns both read \"Chapter 1\")", async () => {
		const b = render([
			scene({ title: "A", chapter: "1" }),
			scene({ title: "B", chapter: "Chapter 1" }),
			scene({ title: "C", chapter: "2" }),
		], "chapter");
		expect(col(b, "chapter:1").querySelector(".sf-kb-col-label")!.textContent).toBe("Chapter 1");
		expect(col(b, "chapter:Chapter 1").querySelector(".sf-kb-col-label")!.textContent).toBe("Chapter 1");
		await drop(card(b, "C"), body(b, "chapter:Chapter 1"));

		expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "chapter", value: "Chapter 1" });
	});

	it("a same-column move writes only order", async () => {
		const b = render([
			scene({ title: "A", pov: MARA, order: 10 }),
			scene({ title: "B", pov: MARA, order: 20 }),
			scene({ title: "C", pov: MARA, order: 30 }),
		], "pov");
		await drop(card(b, "C"), card(b, "A"));

		expect(shape(b.writes[0]!.entries)).toEqual([{ key: "order", value: 0 }]);
	});

	it("a same-column drop that does not move the card writes nothing", async () => {
		const b = render([
			scene({ title: "A", pov: MARA, order: 10 }),
			scene({ title: "B", pov: MARA, order: 20 }),
		], "pov");
		await drop(card(b, "B"), body(b, "pov:Mara Stoneway"));

		expect(b.writes).toHaveLength(0);
		expect(b.renumber).not.toHaveBeenCalled();
	});

	it("a drop onto the card itself writes nothing", async () => {
		const b = render([scene({ title: "A", pov: MARA })], "pov");
		await drop(card(b, "A"), card(b, "A").querySelector(".sf-kb-card-meta")!);

		expect(b.writes).toHaveLength(0);
	});

	it("a card without an order dropped onto itself writes nothing (no order is invented)", async () => {
		const b = render([scene({ title: "A", pov: MARA, order: 10 }), scene({ title: "B", pov: MARA, order: null })], "pov");
		await drop(card(b, "B"), card(b, "B"));

		expect(b.writes).toHaveLength(0);
	});

	it("renumbers the siblings through deps.renumber inside the gesture's group", async () => {
		const b = render([
			scene({ title: "A", act: 2, order: 10 }),
			scene({ title: "B", act: 2, order: 11 }),
			scene({ title: "Moved", act: 1, order: 10 }),
		], "act");
		await drop(card(b, "Moved"), card(b, "B"));

		expect(b.renumber).toHaveBeenCalledOnce();
		const [writes, group] = b.renumber.mock.calls[0] as [{ file: TFile; order: number }[], JournalGroup | null];
		expect(group).toBe(b.group);
		expect(writes.map((w) => [w.file.path, w.order])).toEqual([
			["scenes/A.md", 10],
			["scenes/B.md", 30],
		]);
		expect(b.group.tracked).toHaveLength(1);
		expect(shape(b.writes[0]!.entries)).toEqual([
			{ key: "act", value: 2 },
			{ key: "order", value: 20 },
		]);
	});

	// Without a gesture group nothing else handles the rejection, so only the strategy's catch
	// keeps it from going unhandled.
	it("a rejected renumber is warned about and the dragged card's own write still happens", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const unhandled: unknown[] = [];
		let calls = 0;
		const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
		process.on("unhandledRejection", onUnhandled);
		try {
			const b = render([
				scene({ title: "A", act: 2, order: 10 }),
				scene({ title: "B", act: 2, order: 11 }),
				scene({ title: "Moved", act: 1, order: 10 }),
			], "act", {
				renumber: (): Promise<void> => {
					calls++;
					return Promise.reject(new Error("x"));
				},
				group: false,
			});
			await drop(card(b, "Moved"), card(b, "B"));
			// Let a would-be unhandled rejection surface (it is reported after a macrotask).
			vi.useRealTimers();
			await new Promise((r) => setTimeout(r, 0));

			expect(calls).toBe(1);
			expect(warn).toHaveBeenCalledWith("[StoryForge] Kanban: renumbering the column failed.", expect.any(Error));
			expect(shape(b.writes[0]!.entries)).toEqual([
				{ key: "act", value: 2 },
				{ key: "order", value: 20 },
			]);
			expect(fm(b, "Moved")["order"]).toBe(20);
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", onUnhandled);
		}
	});

	it("a click on a card, or a press and release on a header without arming, writes nothing", async () => {
		const b = render([scene({ title: "A", pov: MARA })], "pov", { characters: [JONAS, MARA] });
		underPointer = body(b, "pov:Jonas Kell");
		pointer("pointerdown", card(b, "A"), 100);
		pointer("pointerup", window, 101);
		card(b, "A").click();
		const head = col(b, "pov:Jonas Kell").querySelector<HTMLElement>(".sf-kb-col-head")!;
		pointer("pointerdown", head, 100);
		pointer("pointerup", window, 100);
		head.click();
		await vi.runAllTimersAsync();

		expect(b.writes).toHaveLength(0);
		expect(b.renumber).not.toHaveBeenCalled();
	});

	it("a drop outside every column writes nothing", async () => {
		const b = render([scene({ title: "A", pov: MARA })], "pov");
		await drop(card(b, "A"), document.body);

		expect(b.writes).toHaveLength(0);
	});

	it("KanbanDeps requires renumber, so no Board drop can skip the sibling renumber (ADR-8)", () => {
		// The check is the type: `npm run typecheck:test` fails if renumber becomes optional again.
		// @ts-expect-error renumber is a required member
		const deps: KanbanDeps = { app: new App(), stages: () => STATUS_VOCAB };
		expect(Object.keys(deps)).toEqual(["app", "stages"]);
	});

	it("KanbanDeps requires stages, the live list a drop is checked against (spec 020 ADR-9)", () => {
		// @ts-expect-error stages is a required member
		const deps: KanbanDeps = { app: new App(), renumber: async (): Promise<void> => {} };
		expect(Object.keys(deps)).toEqual(["app", "renumber"]);
	});
});

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

describe("makeBoardDraggable — keys", () => {
	it("→ walks into \"New act\" and writes act max+1", async () => {
		const b = render([scene({ title: "One", act: 1 }), scene({ title: "Two", act: 2 })], "act");
		await press(card(b, "Two"), "ArrowRight");

		expect(shape(b.writes[0]!.entries)).toEqual([
			{ key: "act", value: 3 },
			{ key: "order", value: 10 },
		]);
	});

	it("← from \"none\" lands on \"New act\"", async () => {
		const b = render([scene({ title: "One", act: 1 }), scene({ title: "Loose" })], "act");
		await press(card(b, "Loose"), "ArrowLeft");

		expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "act", value: 2 });
	});

	it("→ from the last value column walks into \"none\" and removes the field", async () => {
		const b = render([scene({ title: "Gull", pov: MARA })], "pov", { characters: [JONAS, MARA] });
		await press(card(b, "Gull"), "ArrowRight");

		expect(b.writes[0]!.entries[0]!.key).toBe("pov");
		expect(b.writes[0]!.entries[0]!.value).toBeUndefined();
		expect("pov" in fm(b, "Gull")).toBe(false);
	});

	it("← moves to the previous column and appends after its cards", async () => {
		const b = render([
			scene({ title: "J", pov: JONAS, order: 10 }),
			scene({ title: "Gull", pov: MARA, order: 10 }),
		], "pov");
		await press(card(b, "Gull"), "ArrowLeft");

		expect(shape(b.writes[0]!.entries)).toEqual([
			{ key: "pov", value: "[[Jonas Kell]]" },
			{ key: "order", value: 20 },
		]);
	});

	it("← from the first column does nothing", async () => {
		const b = render([scene({ title: "One", act: 1 })], "act");
		await press(card(b, "One"), "ArrowLeft");

		expect(b.writes).toHaveLength(0);
		expect(b.announce).not.toHaveBeenCalled();
	});

	it("→ from the last column (\"none\") does nothing", async () => {
		const b = render([scene({ title: "Loose" })], "act");
		await press(card(b, "Loose"), "ArrowRight");

		expect(b.writes).toHaveLength(0);
	});

	it("→ onto \"New chapter\" opens the prompt and writes nothing", async () => {
		const rows = [scene({ title: "A", chapter: "2" })];
		const b = render(rows, "chapter");
		await press(card(b, "A"), "ArrowRight");

		expect(b.writes).toHaveLength(0);
		expect(b.promptNewChapter).toHaveBeenCalledWith(rows[0], "3", ["2"]);
		expect(b.announce).not.toHaveBeenCalled();
	});
});

// ---------------------------------------------------------------------------
// describeKeyMove (P6)
// ---------------------------------------------------------------------------

describe("makeBoardDraggable — key-move announcement (P6)", () => {
	it("announces Moved <title> to <label>, position i of n", async () => {
		const b = render([
			scene({ title: "Signal", act: 2, order: 10, beatName: "The Gathering Dark" }),
			scene({ title: "Message", act: 2, order: 20, beatName: "The Gathering Dark" }),
			scene({ title: "Watch", act: 2, order: 30, beatName: "The Gathering Dark" }),
			scene({ title: "The Salty Gull", act: 1, order: 10 }),
		], "act");
		await press(card(b, "The Salty Gull"), "ArrowRight");

		expect(b.announce).toHaveBeenCalledWith("Moved The Salty Gull to Act 2 · The Gathering Dark, position 4 of 4");
	});

	it("names the new act's column by its value", async () => {
		const b = render([scene({ title: "Two", act: 2 })], "act");
		await press(card(b, "Two"), "ArrowRight");

		expect(b.announce).toHaveBeenCalledWith("Moved Two to Act 3, position 1 of 1");
	});

	it("a removal announces Moved <title> to No POV", async () => {
		const b = render([scene({ title: "The Salty Gull", pov: MARA })], "pov");
		await press(card(b, "The Salty Gull"), "ArrowRight");

		expect(b.announce).toHaveBeenCalledWith("Moved The Salty Gull to No POV");
	});

	it("announces under Status too, never key=value text", async () => {
		const b = render([scene({ title: "Gull", status: "draft" })], "status");
		await press(card(b, "Gull"), "ArrowRight");

		expect(b.announce).toHaveBeenCalledWith("Moved Gull to revised, position 1 of 1");
		expect(String(b.announce.mock.calls[0]![0])).not.toContain("=");
	});
});

// ---------------------------------------------------------------------------
// Outline (P7)
// ---------------------------------------------------------------------------

describe("makeBoardDraggable — drag outline (P7)", () => {
	const over = (b: Board): string[] =>
		Array.from(b.host.querySelectorAll(".sf-kb-col--over")).map((e) => e.getAttribute("data-sf-col-key") ?? "");

	it("outlines the column under the pointer, moves with it, and clears on drop", async () => {
		const b = render([scene({ title: "One", act: 1 }), scene({ title: "Two", act: 2 })], "act");
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = card(b, "Two");
		pointer("pointermove", window, 120);
		expect(over(b)).toEqual(["act:2"]);

		underPointer = col(b, "new");
		pointer("pointermove", window, 130);
		expect(over(b)).toEqual(["new"]);

		underPointer = document.body;
		pointer("pointermove", window, 140);
		expect(over(b)).toEqual([]);

		underPointer = body(b, "none");
		pointer("pointermove", window, 150);
		expect(over(b)).toEqual(["none"]);

		pointer("pointerup", window, 150);
		await vi.runAllTimersAsync();
		expect(over(b)).toEqual([]);
	});

	it("clears the outline when the drag is cancelled", () => {
		const b = render([scene({ title: "One", act: 1 })], "act");
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		expect(over(b)).toEqual(["new"]);

		pointer("pointercancel", window, 120);
		expect(over(b)).toEqual([]);
	});

	// G9a: while a card hovers "New act", its hint names the act the drop would create.
	const hint = (b: Board): string => col(b, "new").querySelector(".sf-kb-col-hint")?.textContent ?? "";
	const actBoard = (): Board => render([scene({ title: "One", act: 1 }), scene({ title: "Two", act: 2 })], "act");

	it("hovering \"New act\" shows the act the drop would create (G9a)", () => {
		const b = actBoard();
		expect(hint(b)).toBe("Drop a scene here");
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		expect(hint(b)).toBe("Act 3");
	});

	it("moving off \"New act\" restores its hint, to another column or to nothing", () => {
		const b = actBoard();
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		underPointer = body(b, "none");
		pointer("pointermove", window, 130);
		expect(hint(b)).toBe("Drop a scene here");

		underPointer = col(b, "new");
		pointer("pointermove", window, 140);
		expect(hint(b)).toBe("Act 3");
		underPointer = null;
		pointer("pointermove", window, 150);
		expect(hint(b)).toBe("Drop a scene here");
	});

	it("a drop elsewhere restores the \"New act\" hint", async () => {
		const b = actBoard();
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		underPointer = document.body;
		pointer("pointerup", window, 120);
		await vi.runAllTimersAsync();
		expect(hint(b)).toBe("Drop a scene here");
	});

	it("a drop on \"New act\" restores its hint (the drag ends with the pointer still over it)", async () => {
		const b = actBoard();
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		pointer("pointerup", window, 120);
		await vi.runAllTimersAsync();
		expect(b.writes).toHaveLength(1);
		expect(hint(b)).toBe("Drop a scene here");
	});

	it("a cancelled drag restores the \"New act\" hint", () => {
		const b = actBoard();
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		pointer("pointercancel", window, 120);
		expect(hint(b)).toBe("Drop a scene here");
	});

	it("hovering \"New chapter\" leaves its hint unchanged: there is no value yet", () => {
		const b = render([scene({ title: "A", chapter: "1" })], "chapter");
		pointer("pointerdown", card(b, "A"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 120);
		expect(over(b)).toEqual(["new"]);
		expect(hint(b)).toBe("Drop a scene here");
	});

	it("does not outline before the drag is armed", () => {
		const b = render([scene({ title: "One", act: 1 })], "act");
		pointer("pointerdown", card(b, "One"), 100);
		underPointer = col(b, "new");
		pointer("pointermove", window, 101);
		expect(over(b)).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// spec 020 T2.2: columns not in the stage list (ADR-9, mockups M2, M3, M4)
// ---------------------------------------------------------------------------

describe("makeBoardDraggable — columns not in the stage list (spec 020)", () => {
	const LIST: readonly string[] = ["todo", "writing", "done"];

	/** Columns: todo, writing, done, draft (not in the list), outline (not in the list), none. */
	function stageBoard(stages?: () => readonly string[]): Board {
		return render([
			scene({ title: "Msg", status: "todo" }),
			scene({ title: "Fire", status: "writing" }),
			scene({ title: "Black", status: "done" }),
			scene({ title: "Gull", status: "draft", order: 10 }),
			scene({ title: "Watch", status: "draft", order: 20 }),
			scene({ title: "Cliffs", status: "outline" }),
			scene({ title: "Loose", status: "" }),
		], "status", { statuses: LIST, ...(stages ? { stages } : {}) });
	}

	const refused = (b: Board): string[] =>
		Array.from(b.host.querySelectorAll(".sf-kb-col--refuse")).map((e) => e.getAttribute("data-sf-col-key") ?? "");
	const over = (b: Board): string[] =>
		Array.from(b.host.querySelectorAll(".sf-kb-col--over")).map((e) => e.getAttribute("data-sf-col-key") ?? "");

	describe("drops (F2)", () => {
		it("a drop into another column not in the list writes nothing (P5)", async () => {
			const b = stageBoard();
			await drop(card(b, "Gull"), body(b, "status:outline"));
			await drop(card(b, "Fire"), card(b, "Cliffs"));

			expect(b.writes).toHaveLength(0);
			expect(fm(b, "Gull")["status"]).toBe("draft");
			expect(fm(b, "Fire")["status"]).toBe("writing");
		});

		it("a drop inside its own column not in the list writes only order and keeps the status", async () => {
			const b = stageBoard();
			await drop(card(b, "Watch"), card(b, "Gull"));

			expect(b.writes).toHaveLength(1);
			expect(b.writes[0]!.entries.map((e) => e.key)).toEqual(["order"]);
			expect(fm(b, "Watch")["status"]).toBe("draft");
		});

		it("a drop on No status removes the status in one write, one undo group", async () => {
			const b = stageBoard();
			await drop(card(b, "Gull"), body(b, "none"));

			expect(b.writes).toHaveLength(1);
			const [status, order] = b.writes[0]!.entries;
			expect(status).toMatchObject({ key: "status" });
			expect(status!.value).toBeUndefined();
			expect(order).toMatchObject({ key: "order" });
			expect("status" in fm(b, "Gull")).toBe(false);
		});

		it("a drop on a list column writes [status, order], with the select values of the list", async () => {
			const b = stageBoard();
			await drop(card(b, "Gull"), body(b, "status:writing"));

			expect(shape(b.writes[0]!.entries)).toEqual([
				{ key: "status", value: "writing" },
				{ key: "order", value: 20 },
			]);
			expect(b.writes[0]!.entries[0]!.field).toEqual({ name: "status", type: "select", values: [...LIST] });
			expect(fm(b, "Gull")["status"]).toBe("writing");
		});
	});

	describe("the list changes during the drag (F2 mid-drag, ADR-9)", () => {
		it("a drop on a column whose value has left the list writes nothing", async () => {
			let live = LIST;
			const b = stageBoard(() => live);
			pointer("pointerdown", card(b, "Msg"), 100);
			live = ["todo", "done"];
			underPointer = body(b, "status:writing");
			pointer("pointermove", window, 120);
			pointer("pointerup", window, 120);
			await vi.runAllTimersAsync();

			expect(b.writes).toHaveLength(0);
			expect(fm(b, "Msg")["status"]).toBe("todo");
		});

		it("a key move onto such a column writes nothing either", async () => {
			let live = LIST;
			const b = stageBoard(() => live);
			live = ["todo", "done"];
			await press(card(b, "Msg"), "ArrowRight");

			expect(b.writes).toHaveLength(0);
			expect(b.announce).not.toHaveBeenCalled();
		});

		it("the written field takes its select values from the list in force at drop time", async () => {
			let live = LIST;
			const b = stageBoard(() => live);
			live = [...LIST, "final"];
			await drop(card(b, "Msg"), body(b, "status:done"));

			expect(b.writes[0]!.entries[0]!.field).toEqual({ name: "status", type: "select", values: [...live] });
		});

		it.each<[BoardGroupBy, SceneRow[], string, string]>([
			["act", [scene({ title: "A", act: 1 }), scene({ title: "B", act: 2 })], "act:2", "act"],
			["chapter", [scene({ title: "A", chapter: "1" }), scene({ title: "B", chapter: "2" })], "chapter:2", "chapter"],
			["pov", [scene({ title: "A", pov: MARA }), scene({ title: "B", pov: JONAS })], "pov:Jonas Kell", "pov"],
		])("under %s the live check never refuses", async (groupBy, rows, target, key) => {
			const b = render(rows, groupBy, { characters: [JONAS, MARA], stages: () => [] });
			await drop(card(b, "A"), body(b, target));

			expect(b.writes).toHaveLength(1);
			expect(b.writes[0]!.entries[0]!.key).toBe(key);
		});

		it("under location the live check never refuses", async () => {
			const harbor: Link = { name: "Moonharbor", path: "locations/Moonharbor.md" };
			const b = render([{ ...scene({ title: "A" }), location: harbor }], "location", { stages: () => [] });
			await drop(card(b, "A"), body(b, "none"));

			expect(b.writes).toHaveLength(1);
			expect(b.writes[0]!.entries[0]!.key).toBe("location");
		});
	});

	describe("keys skip every column not in the list (F1, M4)", () => {
		it("→ from a list column skips them and lands on No status", async () => {
			const b = stageBoard();
			await press(card(b, "Black"), "ArrowRight");

			expect(b.writes[0]!.entries[0]).toMatchObject({ key: "status" });
			expect(b.writes[0]!.entries[0]!.value).toBeUndefined();
			expect(b.announce).toHaveBeenCalledWith("Moved Black to No status");
		});

		it("← from No status skips them and lands on the last list column", async () => {
			const b = stageBoard();
			await press(card(b, "Loose"), "ArrowLeft");

			expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "status", value: "done" });
		});

		it("→ from a card's own column not in the list never enters another one", async () => {
			const b = stageBoard();
			await press(card(b, "Watch"), "ArrowRight");

			expect(b.writes[0]!.entries[0]!.value).toBeUndefined();
			expect(b.announce).toHaveBeenCalledWith("Moved Watch to No status");
		});

		it("← from a card's own column not in the list leaves for the nearest list column", async () => {
			const b = stageBoard();
			await press(card(b, "Cliffs"), "ArrowLeft");

			expect(shape(b.writes[0]!.entries)[0]).toEqual({ key: "status", value: "done" });
			expect(b.announce).toHaveBeenCalledWith("Moved Cliffs to done, position 2 of 2");
		});
	});

	describe("hover while a drag is armed (P5, M3b)", () => {
		it("a column not in the list gets sf-kb-col--refuse and no outline; both clear on leaving and on drop", async () => {
			const b = stageBoard();
			pointer("pointerdown", card(b, "Fire"), 100);
			underPointer = body(b, "status:outline");
			pointer("pointermove", window, 120);
			expect(refused(b)).toEqual(["status:outline"]);
			expect(over(b)).toEqual([]);

			underPointer = body(b, "status:todo");
			pointer("pointermove", window, 130);
			expect(refused(b)).toEqual([]);
			expect(over(b)).toEqual(["status:todo"]);

			underPointer = card(b, "Gull");
			pointer("pointermove", window, 140);
			expect(refused(b)).toEqual(["status:draft"]);
			pointer("pointerup", window, 140);
			await vi.runAllTimersAsync();
			expect(refused(b)).toEqual([]);
			expect(b.writes).toHaveLength(0);
		});

		it("the card's own column not in the list is outlined, not refused: a reorder there is allowed", () => {
			const b = stageBoard();
			pointer("pointerdown", card(b, "Watch"), 100);
			underPointer = body(b, "status:draft");
			pointer("pointermove", window, 120);

			expect(over(b)).toEqual(["status:draft"]);
			expect(refused(b)).toEqual([]);
		});
	});
});

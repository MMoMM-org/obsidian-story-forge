/**
 * renderKanban draws any grouping's columns and the K7 card (spec 019 T2.2).
 *
 * Status: today's columns plus an always-drawn, empty "No status" column with a hint.
 * Other groupings: `data-sf-col-key`, no dot (P4), "new" and "none" columns, the unresolved
 * header and the P5 chapter label. Cards carry `data-sf-card-col`; under pov the POV pill
 * goes (K7a), under location the 📍 line goes (K7b); the aria-label keeps both (ADR-9).
 *
 * @ref docs/XDD/specs/019-kanban-group-by/mockups.html — G2, G3, G4, G6, G7, P4, P5
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-2, ADR-9, User Interface & UX
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App, augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { renderKanban, type KanbanDeps } from "workspace/renderKanban";
import { InteractionHandler } from "workspace/interactionHandler";
import { boardModel, STATUS_VOCAB, type BoardContext, type BoardGroupBy } from "workspace/boardGrouping";
import { cardAnnouncement, type Link, type SceneRow } from "workspace/workspaceModel";
import type { CommitResult } from "inspector/frontmatterWriter";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const person = (name: string): Link => ({ name, path: `characters/${name}.md` });
const place = (name: string): Link => ({ name, path: `locations/${name}.md` });

function scene(o: Partial<SceneRow> & { title: string }): SceneRow {
	return {
		file: createMockTFile({ path: `scenes/${o.title}.md`, basename: o.title }),
		title: o.title,
		act: o.act ?? null,
		actText: o.actText ?? "",
		chapter: o.chapter ?? "",
		order: o.order ?? 10,
		storyDay: null,
		when: "",
		status: o.status ?? "draft",
		pov: o.pov ?? null,
		location: o.location ?? null,
		characters: o.characters ?? [],
		plotline: null,
		plotlines: [],
		beat: "",
		beatName: o.beatName ?? "",
		beatPath: "",
		wordcount: null,
		subtitle: o.subtitle ?? "",
	};
}

const MARA = person("Mara Stoneway");
const TOBIAS = person("Tobias Ferro");
const SILVAN = person("Silvan Nightweaver");
const JONAS = person("Jonas Kell");
const ELKE = person("Elke Stoneway");
const CLIFFS = place("The Black Cliffs");

/** G6 "The Black Cliffs" plus two more characters, so four others exist. */
const CROWDED = scene({
	title: "The Black Cliffs",
	status: "outline",
	act: 1,
	chapter: "3",
	pov: MARA,
	characters: [MARA, TOBIAS, SILVAN, JONAS, ELKE],
	location: CLIFFS,
	subtitle: "Mara confronts the shadow trader.",
});

const CTX: BoardContext = { statuses: STATUS_VOCAB, characters: [], locations: [] };

describe("renderKanban — groupings (spec 019 T2.2)", () => {
	let app: App;
	let host: HTMLElement;
	let handler: InteractionHandler;
	let onWrite: Mock;

	beforeEach(() => {
		app = new App();
		host = augmentEl(document.createElement("div"));
		document.body.appendChild(host);
		onWrite = vi.fn(async (): Promise<CommitResult> => ({ ok: true }));
		handler = new InteractionHandler(app, host, {
			onWrite,
			onAfter: vi.fn(),
			debounceMs: 0,
			dragThreshold: 5,
		});
	});

	afterEach(() => {
		handler.destroy();
		host.remove();
	});

	function draw(rows: SceneRow[], groupBy: BoardGroupBy, ctx: BoardContext = CTX): void {
		host.replaceChildren();
		const deps: KanbanDeps = { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUS_VOCAB };
		renderKanban(host, boardModel(rows, groupBy, ctx), groupBy, deps, handler);
	}

	const cols = (): HTMLElement[] => Array.from(host.querySelectorAll<HTMLElement>(".sf-kb-board > .sf-kb-col"));
	const col = (key: string): HTMLElement => host.querySelector<HTMLElement>(`[data-sf-col-key="${key}"]`)!;
	const label = (c: HTMLElement): string => c.querySelector(".sf-kb-col-label")?.textContent ?? "";
	const card = (): HTMLElement => host.querySelector<HTMLElement>(".sf-kb-card")!;
	const pillNames = (c: HTMLElement): string[] =>
		Array.from(c.querySelectorAll(".sf-kb-card-pills > .sf-kb-pill")).map((p) => p.textContent ?? "");

	// -------------------------------------------------------------------------
	// Status grouping (G2)
	// -------------------------------------------------------------------------

	describe("status", () => {
		it("draws today's status columns with dots, labels, counts and data-sf-status", () => {
			draw([scene({ title: "A", status: "draft" }), scene({ title: "B", status: "outline" })], "status");

			const statusCols = cols().slice(0, STATUS_VOCAB.length);
			expect(statusCols.map((c) => c.getAttribute("data-sf-status"))).toEqual([...STATUS_VOCAB]);
			expect(statusCols.map((c) => c.className)).toEqual(STATUS_VOCAB.map(() => "sf-kb-col"));
			expect(statusCols.map(label)).toEqual([...STATUS_VOCAB]);
			expect(statusCols.map((c) => c.querySelector(".sf-kb-col-count")?.textContent))
				.toEqual(["0", "1", "1", "0", "0", "0"]);
			for (const c of statusCols) expect(c.querySelector(".sf-kb-col-head > .sf-kb-col-dot")).not.toBeNull();
			expect(col("status:draft")).toBe(statusCols[2]);
		});

		it("adds an empty No status column with the hint, after the status columns", () => {
			draw([scene({ title: "A", status: "draft" })], "status");

			const all = cols();
			expect(all).toHaveLength(STATUS_VOCAB.length + 1);
			const none = all[all.length - 1]!;
			expect(none.className).toBe("sf-kb-col sf-kb-col--neutral");
			expect(none.getAttribute("data-sf-status")).toBe("");
			expect(none.getAttribute("data-sf-col-key")).toBe("none");
			expect(label(none)).toBe("No status");
			expect(none.querySelector(".sf-kb-col-count")?.textContent).toBe("0");
			expect(none.querySelector(".sf-kb-col-body .sf-kb-col-hint")?.textContent).toBe("Drop here to clear the status");
		});

		it("a No status column with cards shows them and no hint", () => {
			draw([scene({ title: "Orphan", status: "" })], "status");

			const none = col("none");
			expect(none.querySelectorAll(".sf-kb-card")).toHaveLength(1);
			expect(none.querySelector(".sf-kb-col-hint")).toBeNull();
		});
	});

	// -------------------------------------------------------------------------
	// Act grouping (G3)
	// -------------------------------------------------------------------------

	describe("act", () => {
		it("draws act columns with a column key and no dot, then New act, then No act (P4)", () => {
			draw([scene({ title: "A", act: 2 }), scene({ title: "B", act: 1 })], "act");

			expect(cols().map((c) => c.getAttribute("data-sf-col-key"))).toEqual(["act:1", "act:2", "new", "none"]);
			expect(label(col("act:1"))).toBe("Act 1");
			for (const c of cols()) {
				expect(c.querySelector(".sf-kb-col-dot")).toBeNull();
				expect(c.hasAttribute("data-sf-status")).toBe(false);
			}
		});

		it("an act header draws its shared beat as its own span inside the label (G3)", () => {
			draw([
				scene({ title: "A", act: 1, beatName: "The Failing Light" }),
				scene({ title: "B", act: 2, beatName: "X" }),
				scene({ title: "C", act: 2, beatName: "Y" }),
			], "act");

			const withBeat = col("act:1").querySelector(".sf-kb-col-label")!;
			expect(withBeat.textContent).toBe("Act 1 · The Failing Light");
			const beat = withBeat.querySelector(":scope > .sf-kb-col-beat");
			expect(beat?.textContent).toBe(" · The Failing Light");
			expect(withBeat.firstChild?.textContent).toBe("Act 1");

			const without = col("act:2").querySelector(".sf-kb-col-label")!;
			expect(without.textContent).toBe("Act 2");
			expect(without.querySelector(".sf-kb-col-beat")).toBeNull();
		});

		it("the new column reads + New act with its hint", () => {
			draw([scene({ title: "A", act: 1 })], "act");

			const added = col("new");
			expect(added.classList.contains("sf-kb-col")).toBe(true);
			expect(added.classList.contains("sf-kb-col--new")).toBe(true);
			expect(label(added)).toBe("+ New act");
			expect(added.querySelector(".sf-kb-col-hint")?.textContent).toBe("Drop a scene here");
			expect(added.querySelector(".sf-kb-col-count")).toBeNull();
		});

		it("the none column reads No act with the act hint", () => {
			draw([scene({ title: "A", act: 1 })], "act");

			const none = col("none");
			expect(none.classList.contains("sf-kb-col--neutral")).toBe(true);
			expect(label(none)).toBe("No act");
			expect(none.querySelector(".sf-kb-col-hint")?.textContent).toBe("Drop here to clear the act");
		});
	});

	// -------------------------------------------------------------------------
	// Chapter grouping (G4, P5)
	// -------------------------------------------------------------------------

	it("chapter headers read Chapter N for a leading digit and the bare value otherwise (P5)", () => {
		draw([scene({ title: "A", chapter: "1a" }), scene({ title: "B", chapter: "Prologue" })], "chapter");

		expect(cols().map(label)).toEqual(["Chapter 1a", "Prologue", "+ New chapter", "No chapter"]);
		expect(col("none").querySelector(".sf-kb-col-hint")?.textContent).toBe("Drop here to clear the chapter");
	});

	// -------------------------------------------------------------------------
	// POV / location: unresolved column, hints (G6, G7)
	// -------------------------------------------------------------------------

	it("an unresolved location column has the muted label and the tooltip", () => {
		const market: Link = { name: "The Salt Market", path: "" };
		draw([scene({ title: "The Deal", location: market })], "location", { ...CTX, locations: [CLIFFS] });

		const unresolvedLabel = col("location:The Salt Market").querySelector(".sf-kb-col-label")!;
		expect(unresolvedLabel.className).toBe("sf-kb-col-label sf-kb-col-label--unresolved");
		expect(unresolvedLabel.getAttribute("title")).toBe("No note with this name yet");
		const resolvedLabel = col("location:The Black Cliffs").querySelector(".sf-kb-col-label")!;
		expect(resolvedLabel.className).toBe("sf-kb-col-label");
		expect(resolvedLabel.hasAttribute("title")).toBe(false);
	});

	it("the POV none column hint names the POV, and empty character columns are drawn", () => {
		draw([scene({ title: "A", pov: MARA })], "pov", { ...CTX, characters: [JONAS, MARA] });

		expect(cols().map(label)).toEqual(["Jonas Kell", "Mara Stoneway", "No POV"]);
		expect(col("pov:Jonas Kell").querySelector(".sf-kb-col-hint")).toBeNull();
		expect(col("none").querySelector(".sf-kb-col-hint")?.textContent).toBe("Drop here to clear the POV");
	});

	it("the location none column hint names the location", () => {
		draw([scene({ title: "A", location: CLIFFS })], "location");

		expect(col("none").querySelector(".sf-kb-col-hint")?.textContent).toBe("Drop here to clear the location");
	});

	// -------------------------------------------------------------------------
	// Empty scope (007 "never a blank board"; decided 2026-12-18)
	// -------------------------------------------------------------------------

	describe("empty scope", () => {
		const everyGrouping: BoardGroupBy[] = ["status", "act", "chapter", "pov", "location"];

		it.each(everyGrouping)("under %s, no scene draws only the empty-state line, no columns", (groupBy) => {
			draw([], groupBy, { ...CTX, characters: [JONAS, MARA], locations: [CLIFFS] });

			expect(host.querySelector(".sf-kb-board")).toBeNull();
			expect(host.querySelectorAll(".sf-emptyline")).toHaveLength(1);
			expect(host.querySelector(".sf-emptyline")?.textContent).toBe("No scenes in scope.");
		});

		it("one scene draws every column, the empty ones and No … included, and no empty-state line", () => {
			draw([scene({ title: "A", pov: MARA })], "pov", { ...CTX, characters: [JONAS, MARA] });

			expect(host.querySelector(".sf-emptyline")).toBeNull();
			expect(cols().map(label)).toEqual(["Jonas Kell", "Mara Stoneway", "No POV"]);
		});
	});

	// -------------------------------------------------------------------------
	// Cards (K7)
	// -------------------------------------------------------------------------

	describe("cards", () => {
		it("carry their column's key", () => {
			draw([CROWDED], "act");
			expect(card().getAttribute("data-sf-card-col")).toBe("act:1");
			draw([CROWDED], "status");
			expect(card().getAttribute("data-sf-card-col")).toBe("status:outline");
			draw([scene({ title: "Orphan", status: "published" })], "status");
			expect(card().getAttribute("data-sf-card-col")).toBe("status:published");
			draw([scene({ title: "Orphan", status: "" })], "status");
			expect(card().getAttribute("data-sf-card-col")).toBe("none");
		});

		it("under pov, leave out the POV pill and show up to three others (K7a)", () => {
			draw([CROWDED], "pov");

			const c = card();
			expect(c.querySelector(".sf-kb-pill-key")).toBeNull();
			expect(pillNames(c)).toEqual(["Tobias Ferro", "Silvan Nightweaver", "Jonas Kell"]);
			expect(c.querySelector(".sf-kb-card-more")?.textContent).toBe("+1");
			expect(c.querySelector(".sf-kb-card-loc")?.textContent).toBe("The Black Cliffs");
		});

		it("under pov, a card whose only character is the POV has no pills", () => {
			draw([scene({ title: "Fire", pov: MARA, characters: [MARA], location: CLIFFS })], "pov");

			expect(card().querySelector(".sf-kb-card-pills")).toBeNull();
		});

		it("under location, leave out the location line and keep the POV pill (K7b)", () => {
			draw([CROWDED], "location");

			const c = card();
			expect(c.querySelector(".sf-kb-card-loc")).toBeNull();
			expect(c.querySelector(".sf-kb-pill-key")?.textContent).toBe("POV: ");
			expect(pillNames(c)).toEqual(["POV: Mara Stoneway", "Tobias Ferro", "Silvan Nightweaver"]);
		});

		it.each<BoardGroupBy>(["status", "act", "chapter"])("under %s, draw the spec 018 card", (groupBy) => {
			draw([CROWDED], groupBy);

			const c = card();
			expect(c.querySelector(".sf-kb-card-subtitle")?.textContent).toBe("Mara confronts the shadow trader.");
			expect(pillNames(c)).toEqual(["POV: Mara Stoneway", "Tobias Ferro", "Silvan Nightweaver"]);
			expect(c.querySelector(".sf-kb-card-more")?.textContent).toBe("+2");
			expect(c.querySelector(".sf-kb-card-loc")?.textContent).toBe("The Black Cliffs");
			expect(c.getAttribute("data-sf-card-status")).toBe("outline");
		});

		it.each<BoardGroupBy>(["status", "act", "chapter", "pov", "location"])(
			"under %s, the aria-label keeps the POV and the location",
			(groupBy) => {
				draw([CROWDED], groupBy);

				const aria = card().getAttribute("aria-label")!;
				expect(aria).toBe(cardAnnouncement(CROWDED, "outline"));
				expect(aria).toContain("POV Mara Stoneway");
				expect(aria).toContain("At The Black Cliffs");
			},
		);

		// Every grouping binds makeBoardDraggable (T2.3): → writes that grouping's field, never
		// status. CROWDED is alone, so → lands on "New act" (act 2), on "New chapter" (no prompt
		// wired here → nothing), or on "none" (removal).
		it.each<[BoardGroupBy, string[]]>([
			["act", ["act", "order"]],
			["chapter", []],
			["pov", ["pov", "order"]],
			["location", ["location", "order"]],
		])("under %s, a key move writes the grouped field, never status", async (groupBy, expected) => {
			vi.useFakeTimers();
			try {
				draw([CROWDED], groupBy);
				card().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
				await vi.runAllTimersAsync();
				const keys = onWrite.mock.calls.flatMap((c) => (c[1] as { key: string }[]).map((e) => e.key));
				expect(keys).toEqual(expected);
			} finally {
				vi.useRealTimers();
			}
		});

		it("under status, a key move still writes the next status", async () => {
			vi.useFakeTimers();
			try {
				draw([CROWDED], "status");
				card().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
				await vi.runAllTimersAsync();
				expect(onWrite).toHaveBeenCalledOnce();
			} finally {
				vi.useRealTimers();
			}
		});
	});
});

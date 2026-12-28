/**
 * The spec 018 live helpers (test/live/kanban.ts): the Board card probe and the `+N` list probe run
 * in jsdom against the DOM the real `renderKanban` draws (as they run in Obsidian over CDP, as one
 * expression string); the expected card, the clamp check and the vault-copy fixtures are pure.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, augmentEl, createMockTFile, SettingGroup } from "../__mocks__/obsidian";
import { InteractionHandler } from "workspace/interactionHandler";
import { renderKanban } from "workspace/renderKanban";
import { boardModel, type BoardColumn, type BoardContext, type BoardGroupBy } from "workspace/boardGrouping";
import { closeHiddenNames } from "workspace/hiddenNamesList";
import type { StageSource } from "workspace/sceneStages";
import { renderStagesRow, renderWrittenFromRow, type SceneStagesDeps } from "settings/sceneStagesRows";
import type { Link, SceneRow } from "workspace/workspaceModel";
import {
	BARE_SCENE, CROWDED_SCENE, kanbanCardFiles, LONG_SUBTITLE, NO_NOTE_CHARACTER, NO_NOTE_LOCATION, replaceOnce, UNRESOLVED_SCENE,
} from "../live/fixtures";
import { bodyOf, frontmatterOf } from "../live/disk";
import {
	boardCardsProbe, boardColumnsProbe, cardShape, clampProblems, dragSteps, expectedCard, KB, listPlacementProblems, moreListProbe,
	morePlacementProbe, fileClassWithStages, SCENE_FILECLASS, sceneStagesProbe,
	type ColumnView, type CardView, type MoreItemView, type MorePlacement, type SceneFacts, type SceneLinkFact, type SceneStagesView,
} from "../live/kanban";

type G = typeof globalThis & { __laidOut?: (el: Element) => boolean };

async function run<T>(expr: string): Promise<T> {
	return (await new Function(`return ${expr};`)()) as T;
}

const SEED = path.resolve(__dirname, "../StoryForge");
const readSeed = (rel: string): string => fs.readFileSync(path.join(SEED, rel), "utf8");

const STATUSES = ["idea", "outline", "draft", "revised", "done", "final"];
const MARA = "30 Canon/31 Characters/Mara Stoneway.md";
const JONAS = "30 Canon/31 Characters/Jonas Kell.md";
const ELKE = "30 Canon/31 Characters/Elke Stoneway.md";
const TOBIAS = "30 Canon/31 Characters/Tobias Ferro.md";
const CLIFFS = "30 Canon/32 Locations/The Black Cliffs.md";

const fact = (key: string, link: string, dest: string | null, displayText: string | null = null): SceneLinkFact =>
	({ key, link, displayText: displayText ?? link, dest, destBasename: dest === null ? null : path.basename(dest, ".md") });

/** The crowded scene as Obsidian's metadata cache reports it after the fixture edit. */
const CROWDED_FACTS: SceneFacts = {
	path: "scenes/The Long Watch.md",
	basename: "Scene 6 - The Long Watch",
	title: "The Long Watch",
	subtitle: LONG_SUBTITLE,
	links: [
		fact("pov", "Elke Stoneway", ELKE),
		fact("characters.0", "Elke Stoneway", ELKE),
		fact("characters.1", "Mara Stoneway", MARA),
		fact("characters.2", "Jonas Kell", JONAS),
		fact("characters.3", "Tobias Ferro", TOBIAS),
		fact("characters.4", NO_NOTE_CHARACTER, null),
		fact("location", "The Black Cliffs", CLIFFS),
	],
};

const UNRESOLVED_FACTS: SceneFacts = {
	path: "scenes/The Black Cliffs.md",
	basename: "Scene 3 - The Black Cliffs",
	title: "The Black Cliffs",
	subtitle: "Mara confronts the shadow trader.",
	links: [
		fact("pov", NO_NOTE_CHARACTER, null),
		fact("characters.0", "Mara Stoneway", MARA),
		fact("location", NO_NOTE_LOCATION, null),
	],
};

const BARE_FACTS: SceneFacts = {
	path: "scenes/Bare.md",
	basename: "Bare",
	title: null,
	subtitle: null,
	links: [fact("pov.0", "Mara Stoneway", MARA, "Mara")],
};

/** The scene row Story Forge maps from `facts` (what the Board renders). */
function rowOf(facts: SceneFacts): SceneRow {
	const toLink = (l: SceneLinkFact): Link => {
		const base: Link = l.dest === null ? { name: l.link, path: "" } : { name: l.destBasename ?? l.link, path: l.dest };
		return l.displayText !== null && l.displayText !== l.link ? { ...base, label: l.displayText } : base;
	};
	const field = (f: string): Link[] => facts.links.filter((l) => l.key.replace(/\.\d+$/, "") === f).map(toLink);
	const file = createMockTFile({ path: facts.path, basename: facts.basename });
	return {
		file, title: typeof facts.title === "string" ? facts.title : facts.basename, act: null, order: 10, storyDay: null, when: "",
		status: "draft", pov: field("pov")[0] ?? null, location: field("location")[0] ?? null, characters: field("characters"),
		plotline: null, plotlines: [], beat: "", beatName: "", beatPath: "", chapter: "", actText: "", wordcount: null,
		subtitle: typeof facts.subtitle === "string" ? facts.subtitle : "",
	};
}


/** The status Board's columns (spec 019): what AnvilView draws by default. */
const statusBoard = (rows: SceneRow[], statuses: readonly string[]): BoardColumn[] =>
	boardModel(rows, "status", { statuses, characters: [], locations: [] });

describe("the Board probes against renderKanban", () => {
	let host: HTMLElement;
	let handler: InteractionHandler;

	beforeEach(() => {
		(globalThis as G).__laidOut = () => true;
		const leaf = document.createElement("div");
		leaf.className = "workspace-leaf-content";
		leaf.setAttribute("data-type", "story-forge-workspace");
		host = augmentEl(document.createElement("div"));
		leaf.appendChild(host);
		document.body.appendChild(leaf);
		const app = new App();
		handler = new InteractionHandler(app, host, { onWrite: vi.fn(), onAfter: vi.fn(), debounceMs: 0, dragThreshold: 5 });
		const rows = [CROWDED_FACTS, UNRESOLVED_FACTS, BARE_FACTS].map(rowOf);
		renderKanban(host, statusBoard(rows, STATUSES), "status", { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUSES, popoverHost: host }, handler);
	});

	afterEach(() => {
		closeHiddenNames(host);
		handler.destroy();
		document.body.innerHTML = "";
		delete (globalThis as G).__laidOut;
	});

	it("reads every card; each drawn card matches the card its facts expect", async () => {
		const cards = await run<Record<string, CardView>>(boardCardsProbe());
		expect(Object.keys(cards).sort()).toEqual([BARE_FACTS.path, UNRESOLVED_FACTS.path, CROWDED_FACTS.path].sort());
		for (const facts of [CROWDED_FACTS, UNRESOLVED_FACTS, BARE_FACTS]) {
			const card = cards[facts.path];
			if (card === undefined) throw new Error(`no card for ${facts.path}`);
			const { shape, problems } = cardShape(card);
			expect(problems).toEqual([]);
			expect(shape).toEqual(expectedCard(facts));
		}
	});

	it("reads the crowded card as POV, two pills, +2 and the location", async () => {
		const card = (await run<Record<string, CardView>>(boardCardsProbe()))[CROWDED_FACTS.path];
		expect(card).toEqual({
			path: CROWDED_FACTS.path,
			title: "The Long Watch",
			subtitle: LONG_SUBTITLE,
			subtitleTitle: LONG_SUBTITLE,
			pills: [
				{ key: "POV: ", name: "Elke Stoneway", link: ELKE, unresolved: false, title: "Elke Stoneway" },
				{ key: null, name: "Mara Stoneway", link: MARA, unresolved: false, title: "Mara Stoneway" },
				{ key: null, name: "Jonas Kell", link: JONAS, unresolved: false, title: "Jonas Kell" },
			],
			more: "+2",
			location: { text: "The Black Cliffs", link: CLIFFS, title: "The Black Cliffs" },
		});
	});

	it("reads unresolved names as muted, with no link and the tooltip", async () => {
		const card = (await run<Record<string, CardView>>(boardCardsProbe()))[UNRESOLVED_FACTS.path];
		expect(card?.pills[0]).toEqual({ key: "POV: ", name: NO_NOTE_CHARACTER, link: null, unresolved: true, title: "No note with this name yet" });
		expect(card?.location).toEqual({ text: NO_NOTE_LOCATION, link: null, title: "No note with this name yet" });
	});

	it("reads the open +N list: the hidden names, links and unresolved ones", async () => {
		expect(await run<MoreItemView[] | null>(moreListProbe())).toBeNull();
		const more = host.querySelector<HTMLElement>(`.sf-kb-card[data-sf-card-path="${CROWDED_FACTS.path}"] .sf-kb-card-more`);
		more?.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
		expect(await run<MoreItemView[] | null>(moreListProbe())).toEqual([
			{ text: "Tobias Ferro", link: TOBIAS, unresolved: false, title: null },
			{ text: NO_NOTE_CHARACTER, link: null, unresolved: true, title: "No note with this name yet" },
		]);
	});

	it("reads where the open +N list sits against its +N and the window", async () => {
		expect(await run<MorePlacement | null>(morePlacementProbe(CROWDED_FACTS.path))).toBeNull();
		const more = host.querySelector<HTMLElement>(`.sf-kb-card[data-sf-card-path="${CROWDED_FACTS.path}"] .sf-kb-card-more`);
		more?.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
		const zero = { left: 0, top: 0, width: 0, height: 0 };
		expect(await run<MorePlacement | null>(morePlacementProbe(CROWDED_FACTS.path))).toEqual({
			anchor: zero, list: zero, viewportWidth: window.innerWidth,
		});
	});
});

describe("the Board's columns and K7 cards against renderKanban (spec 019)", () => {
	let host: HTMLElement;
	let handler: InteractionHandler;
	const app = new App();
	const rows = (): SceneRow[] => {
		const [crowded, unresolved, bare] = [CROWDED_FACTS, UNRESOLVED_FACTS, BARE_FACTS].map(rowOf) as [SceneRow, SceneRow, SceneRow];
		return [
			{ ...crowded, act: 2, chapter: "6", beatName: "The Gathering Dark" },
			{ ...unresolved, act: 1, chapter: "3", beatName: "The Failing Light" },
			{ ...bare, act: null, chapter: "" },
		];
	};
	const CTX: BoardContext = {
		statuses: STATUSES,
		characters: [{ name: "Elke Stoneway", path: ELKE }, { name: "Lyra Tidecall", path: "30 Canon/31 Characters/Lyra Tidecall.md" }, { name: "Mara Stoneway", path: MARA }],
		locations: [{ name: "The Black Cliffs", path: CLIFFS }, { name: "Moonharbor", path: "30 Canon/32 Locations/Moonharbor.md" }],
	};

	function draw(groupBy: BoardGroupBy): void {
		renderKanban(host, boardModel(rows(), groupBy, CTX), groupBy, { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUSES, popoverHost: host }, handler);
	}

	beforeEach(() => {
		(globalThis as G).__laidOut = () => true;
		const leaf = document.createElement("div");
		leaf.className = "workspace-leaf-content";
		leaf.setAttribute("data-type", "story-forge-workspace");
		host = augmentEl(document.createElement("div"));
		leaf.appendChild(host);
		document.body.appendChild(leaf);
		handler = new InteractionHandler(app, host, { onWrite: vi.fn(), onAfter: vi.fn(), debounceMs: 0, dragThreshold: 5 });
	});

	afterEach(() => {
		closeHiddenNames(host);
		handler.destroy();
		document.body.innerHTML = "";
		delete (globalThis as G).__laidOut;
	});

	it("reads the act columns in order: keys, labels with the beat, counts, roles, hints and cards", async () => {
		draw("act");
		const cols = await run<ColumnView[] | null>(boardColumnsProbe());
		expect(cols).toEqual([
			{ key: "act:1", label: "Act 1 · The Failing Light", count: 1, role: "value", unresolved: false, hint: null, cards: [{ path: UNRESOLVED_FACTS.path, col: "act:1" }] },
			{ key: "act:2", label: "Act 2 · The Gathering Dark", count: 1, role: "value", unresolved: false, hint: null, cards: [{ path: CROWDED_FACTS.path, col: "act:2" }] },
			{ key: "new", label: "+ New act", count: null, role: "new", unresolved: false, hint: "Drop a scene here", cards: [] },
			{ key: "none", label: "No act", count: 1, role: "none", unresolved: false, hint: null, cards: [{ path: BARE_FACTS.path, col: "none" }] },
		]);
	});

	it("reads an empty POV column and an empty \"No …\" column with its hint", async () => {
		draw("pov");
		const cols = await run<ColumnView[] | null>(boardColumnsProbe());
		expect(cols?.map((c) => [c.key, c.count, c.cards.length])).toEqual([
			["pov:Captain Vell", 1, 1], ["pov:Elke Stoneway", 1, 1], ["pov:Lyra Tidecall", 0, 0], ["pov:Mara Stoneway", 1, 1], ["none", 0, 0],
		]);
		expect(cols?.find((c) => c.key === "pov:Captain Vell")?.unresolved).toBe(true);
		expect(cols?.at(-1)).toMatchObject({ label: "No POV", role: "none", hint: "Drop here to clear the POV" });
	});

	it("reads a card's own data-sf-card-col, so a card left in the wrong column shows", async () => {
		draw("act");
		host.querySelector(`.sf-kb-card[data-sf-card-path="${CROWDED_FACTS.path}"]`)?.setAttribute("data-sf-card-col", "act:1");
		const cols = await run<ColumnView[] | null>(boardColumnsProbe());
		expect(cols?.find((c) => c.key === "act:2")?.cards).toEqual([{ path: CROWDED_FACTS.path, col: "act:1" }]);
	});

	it("returns null when the Anvil has no board", async () => {
		expect(await run<ColumnView[] | null>(boardColumnsProbe())).toBeNull();
	});

	for (const groupBy of ["status", "act", "chapter", "pov", "location"] as const) {
		it(`grouped by ${groupBy}, every drawn card is the card expectedCard(…, "${groupBy}") expects (K7)`, async () => {
			draw(groupBy);
			const cards = await run<Record<string, CardView>>(boardCardsProbe());
			for (const facts of [CROWDED_FACTS, UNRESOLVED_FACTS, BARE_FACTS]) {
				const card = cards[facts.path];
				if (card === undefined) throw new Error(`no card for ${facts.path}`);
				const { shape, problems } = cardShape(card);
				expect(problems).toEqual([]);
				expect(shape).toEqual(expectedCard(facts, groupBy));
			}
		});
	}

	it("KB finds a column, its body and a card in it by column key", () => {
		draw("pov");
		const one = (sel: string): Element[] => Array.from(document.querySelectorAll(sel));
		expect(one(KB.column("pov:Mara Stoneway"))).toHaveLength(1);
		expect(one(KB.column("pov:Mara Stoneway"))[0]?.getAttribute("data-sf-col-key")).toBe("pov:Mara Stoneway");
		expect(one(KB.columnBody("none"))).toHaveLength(1);
		expect(one(KB.cardIn("pov:Elke Stoneway", CROWDED_FACTS.path))).toHaveLength(1);
		expect(one(KB.cardIn("pov:Mara Stoneway", CROWDED_FACTS.path))).toHaveLength(0);
		expect(one(KB.column("status:draft"))).toHaveLength(0);
	});

	it("KB escapes a quote in a column key", () => {
		expect(KB.column('act:t:"II"')).toContain('[data-sf-col-key="act:t:\\"II\\""]');
	});
});

describe("dragSteps", () => {
	it("moves from the start to the end in even steps, ending exactly on the end", () => {
		expect(dragSteps({ x: 0, y: 0 }, { x: 100, y: 50 }, 4)).toEqual([
			{ x: 25, y: 12.5 }, { x: 50, y: 25 }, { x: 75, y: 37.5 }, { x: 100, y: 50 },
		]);
	});

	it("needs at least one step", () => {
		expect(() => dragSteps({ x: 0, y: 0 }, { x: 1, y: 1 }, 0)).toThrow("at least one step");
	});
});

describe("expectedCard", () => {
	it("puts the POV first, drops it from the others, caps at three pills and counts the rest", () => {
		expect(expectedCard(CROWDED_FACTS)).toEqual({
			title: "The Long Watch",
			subtitle: LONG_SUBTITLE,
			pov: { text: "Elke Stoneway", path: ELKE },
			others: [{ text: "Mara Stoneway", path: MARA }, { text: "Jonas Kell", path: JONAS }],
			more: 2,
			location: { text: "The Black Cliffs", path: CLIFFS },
		});
	});

	it("keeps unresolved names by their text, a display name, and leaves empty fields out", () => {
		expect(expectedCard(UNRESOLVED_FACTS)).toMatchObject({ pov: { text: NO_NOTE_CHARACTER, path: "" }, location: { text: NO_NOTE_LOCATION, path: "" }, more: 0 });
		expect(expectedCard(BARE_FACTS)).toEqual({ title: "Bare", subtitle: null, pov: { text: "Mara", path: MARA }, others: [], more: 0, location: null });
	});

	it("grouped by POV leaves the POV out and gives its place to the others (K7a)", () => {
		expect(expectedCard(CROWDED_FACTS, "pov")).toEqual({
			title: "The Long Watch",
			subtitle: LONG_SUBTITLE,
			pov: null,
			others: [{ text: "Mara Stoneway", path: MARA }, { text: "Jonas Kell", path: JONAS }, { text: "Tobias Ferro", path: TOBIAS }],
			more: 1,
			location: { text: "The Black Cliffs", path: CLIFFS },
		});
		expect(expectedCard(BARE_FACTS, "pov")).toMatchObject({ pov: null, others: [], more: 0 });
	});

	it("grouped by location leaves the location out and keeps the POV (K7b)", () => {
		expect(expectedCard(CROWDED_FACTS, "location")).toEqual({ ...expectedCard(CROWDED_FACTS), location: null });
		expect(expectedCard(UNRESOLVED_FACTS, "location")).toMatchObject({ pov: { text: NO_NOTE_CHARACTER, path: "" }, location: null });
	});

	it("grouped by status, act or chapter draws the whole card", () => {
		for (const g of ["status", "act", "chapter"] as const) expect(expectedCard(CROWDED_FACTS, g)).toEqual(expectedCard(CROWDED_FACTS));
	});
});

describe("cardShape", () => {
	it("flags a name with no link that is not drawn unresolved", () => {
		const view: CardView = {
			path: "p", title: "t", subtitle: null, subtitleTitle: null, more: null, location: null,
			pills: [{ key: "POV: ", name: "Mara", link: null, unresolved: false, title: "Mara" }],
		};
		expect(cardShape(view).problems).toEqual(['POV "Mara" has no link but is not drawn as unresolved']);
	});
});

describe("clampProblems", () => {
	it("accepts a two-line box that hides more text", () => {
		expect(clampProblems({ height: 28.6, scrollHeight: 71.5, lineHeight: 14.3 })).toEqual([]);
	});

	it("rejects a box that is not two lines high, or that clamps nothing", () => {
		expect(clampProblems({ height: 42.9, scrollHeight: 71.5, lineHeight: 14.3 })).toHaveLength(1);
		expect(clampProblems({ height: 28.6, scrollHeight: 28.6, lineHeight: 14.3 })).toEqual(["nothing is clamped: scrollHeight 28.6 px for a 28.6 px box"]);
	});
});

describe("listPlacementProblems", () => {
	// The live defect: +2 at about (1015, 541), the list at about (1350, 595) — shifted by the leaf's origin.
	const ANCHOR = { left: 1015, top: 541, width: 20, height: 16 };
	const LIST = { width: 160, height: 60 };
	const at = (left: number, top: number, anchor = ANCHOR, viewportWidth = 1600): MorePlacement =>
		({ anchor, list: { left, top, ...LIST }, viewportWidth });

	it("accepts a list right under +N at its left edge", () => {
		expect(listPlacementProblems(at(1015, 559))).toEqual([]);
	});

	it("accepts a list right above +N", () => {
		expect(listPlacementProblems(at(1015, 541 - 2 - LIST.height))).toEqual([]);
	});

	it("accepts a list moved left to end at the window's right edge", () => {
		const anchor = { ...ANCHOR, left: 1550 };
		expect(listPlacementProblems(at(1600 - LIST.width, 559, anchor))).toEqual([]);
	});

	it("accepts a list pinned to the window's left edge when the window is narrower than it", () => {
		const anchor = { ...ANCHOR, left: 40 };
		expect(listPlacementProblems(at(0, 559, anchor, 120))).toEqual([]);
	});

	it("rejects the list the containing block shifted away from +N", () => {
		expect(listPlacementProblems(at(1350, 595))).toEqual([
			"list top 595 px is neither under +N (557 px) nor above it (541 px)",
			"list left 1350 px, not 1015 px",
		]);
	});

	it("allows a few pixels either way, not more", () => {
		expect(listPlacementProblems(at(1015 + 12, 559 + 10))).toEqual([]);
		expect(listPlacementProblems(at(1015 + 13, 559))).toHaveLength(1);
		expect(listPlacementProblems(at(1015, 557 + 13))).toHaveLength(1);
	});
});

describe("kanbanCardFiles", () => {
	const files = kanbanCardFiles(readSeed);

	it("gives the crowded scene a long subtitle and POV plus four others, one without a note", () => {
		const text = files[CROWDED_SCENE] ?? "";
		expect(text).toContain(`subtitle: "${LONG_SUBTITLE}"`);
		expect(text).toContain('characters:\n  - "[[Elke Stoneway]]"\n  - "[[Mara Stoneway]]"\n  - "[[Jonas Kell]]"\n  - "[[Tobias Ferro]]"\n  - "[[Captain Vell]]"\nlocation:');
	});

	it("gives the unresolved scene a POV and a location with no note, and drops the bare scene's subtitle", () => {
		expect(files[UNRESOLVED_SCENE]).toMatch(/^pov: "\[\[Captain Vell\]\]"$/m);
		expect(files[UNRESOLVED_SCENE]).toMatch(/^location: "\[\[The Salt Market\]\]"$/m);
		expect(files[BARE_SCENE]).not.toMatch(/^subtitle:/m);
		expect(files[BARE_SCENE]).toMatch(/^title: The Signal Tower$/m);
	});

	it("names notes the seed vault does not have", () => {
		const names = fs.readdirSync(SEED, { recursive: true }).map((p) => path.basename(String(p), ".md"));
		expect(names).not.toContain(NO_NOTE_CHARACTER);
		expect(names).not.toContain(NO_NOTE_LOCATION);
	});

	it("refuses a seed that no longer has the line to change", () => {
		expect(() => replaceOnce("a\nb\n", [["c", "d"]], "x.md")).toThrow('x.md: expected exactly one "c" in the seed vault');
	});
});

describe("spec 020 live helpers: the stage list from the scene FileClass", () => {
	const THREE = ["todo", "writing", "done"];

	describe("fileClassWithStages", () => {
		const shipped = readSeed(SCENE_FILECLASS);

		it("replaces only the status values of the shipped fc-scene, in list order", () => {
			const text = fileClassWithStages(shipped, THREE);
			const fields = (frontmatterOf(text) as { fields: { name: string; options: { valuesList?: Record<string, string> } }[] }).fields;
			expect(fields.find((f) => f.name === "status")?.options.valuesList).toEqual({ "1": "todo", "2": "writing", "3": "done" });
			const shippedFields = (frontmatterOf(shipped) as { fields: unknown[] }).fields;
			expect(fields.filter((f) => f.name !== "status")).toEqual(shippedFields.filter((f) => (f as { name: string }).name !== "status"));
			const { fields: _f, ...rest } = frontmatterOf(text) ?? {};
			const { fields: _g, ...shippedRest } = frontmatterOf(shipped) ?? {};
			expect(rest).toEqual(shippedRest);
			expect(bodyOf(text)).toBe(bodyOf(shipped));
		});

		it("refuses a FileClass that is not the shipped one, and an empty list", () => {
			expect(() => fileClassWithStages(fileClassWithStages(shipped, THREE), THREE)).toThrow(SCENE_FILECLASS);
			expect(() => fileClassWithStages(shipped, [])).toThrow("at least one stage");
		});
	});

	describe("the probes against renderKanban and the Scene stages rows", () => {
		let host: HTMLElement;
		let handler: InteractionHandler;

		beforeEach(() => {
			(globalThis as G).__laidOut = () => true;
			host = augmentEl(document.createElement("div"));
			document.body.appendChild(host);
		});

		afterEach(() => {
			handler?.destroy();
			document.body.innerHTML = "";
			delete (globalThis as G).__laidOut;
		});

		it("reads a status not in the stage list as an unknown column, with its marker and no hint", async () => {
			const leaf = document.createElement("div");
			leaf.className = "workspace-leaf-content";
			leaf.setAttribute("data-type", "story-forge-workspace");
			leaf.appendChild(host);
			document.body.appendChild(leaf);
			const app = new App();
			handler = new InteractionHandler(app, host, { onWrite: vi.fn(), onAfter: vi.fn(), debounceMs: 0, dragThreshold: 5 });
			const rows = [CROWDED_FACTS].map(rowOf);
			renderKanban(host, statusBoard(rows, THREE), "status", { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => THREE, popoverHost: host }, handler);
			const cols = await run<ColumnView[] | null>(boardColumnsProbe());
			expect(cols?.map((c) => [c.key, c.label, c.role, c.hint])).toEqual([
				["status:todo", "todo", "value", null],
				["status:writing", "writing", "value", null],
				["status:done", "done", "value", null],
				["status:draft", "draft · not in the list", "unknown", null],
				["none", "No status", "none", "Drop here to clear the status"],
			]);
		});

		it("reads the Scene stages group: heading, stages, source, button, dropdown and the fallback note", async () => {
			const source: StageSource = { kind: "fileclass", name: "fc-scene", path: SCENE_FILECLASS, claimedBy: "tag", claimant: "fc-scene", alsoClaimedBy: [], sceneTag: "manuscript/scene" };
			const deps: SceneStagesDeps = {
				current: () => ({ stages: THREE, source }),
				getWrittenFrom: () => "revised",
				setWrittenFrom: vi.fn(async (): Promise<void> => {}),
				openFile: vi.fn(),
			};
			const group = new SettingGroup(host).setHeading("Scene stages");
			group.addSetting((s) => { renderStagesRow(s, deps); });
			group.addSetting((s) => { renderWrittenFromRow(s, deps); });
			expect(await run<SceneStagesView | null>(sceneStagesProbe())).toEqual({
				heading: "Scene stages",
				stages: THREE.map((text) => ({ text, unknown: false })),
				source: [`From fc-scene · ${SCENE_FILECLASS}`],
				buttons: ["Open FileClass"],
				writtenFrom: { value: "done", options: THREE },
				fallbacks: ["“revised” is no longer a stage, so the last stage, done, is used."],
			});
		});

		it("returns null when no Scene stages group is drawn", async () => {
			expect(await run<SceneStagesView | null>(sceneStagesProbe())).toBeNull();
		});
	});
});

/**
 * The spec 018 live helpers (test/live/kanban.ts): the Board card probe and the `+N` list probe run
 * in jsdom against the DOM the real `renderKanban` draws (as they run in Obsidian over CDP, as one
 * expression string); the expected card, the clamp check and the vault-copy fixtures are pure.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App, augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { InteractionHandler } from "workspace/interactionHandler";
import { renderKanban } from "workspace/renderKanban";
import { boardModel, type BoardColumn } from "workspace/boardGrouping";
import { closeHiddenNames } from "workspace/hiddenNamesList";
import type { Link, SceneRow } from "workspace/workspaceModel";
import {
	BARE_SCENE, CROWDED_SCENE, kanbanCardFiles, LONG_SUBTITLE, NO_NOTE_CHARACTER, NO_NOTE_LOCATION, replaceOnce, UNRESOLVED_SCENE,
} from "../live/fixtures";
import {
	boardCardsProbe, cardShape, clampProblems, expectedCard, listPlacementProblems, moreListProbe, morePlacementProbe,
	type CardView, type MoreItemView, type MorePlacement, type SceneFacts, type SceneLinkFact,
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
		renderKanban(host, statusBoard(rows, STATUSES), "status", { app, renumber: vi.fn(async (): Promise<void> => {}), popoverHost: host }, handler);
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

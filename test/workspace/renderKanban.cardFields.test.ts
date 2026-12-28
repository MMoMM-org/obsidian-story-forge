/**
 * renderKanban.cardFields.test.ts — spec 018 T2.2 (RED → GREEN)
 *
 * The kanban card draws the scene's subtitle, character pills (POV first, +N
 * for the rest) and location between the title and today's meta row; its
 * accessible name carries the same content. jsdom provides PointerEvent.
 *
 * @ref docs/XDD/specs/018-kanban-card-fields/plan/phase-2.md — T2.2
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — User Interface & UX
 * @ref docs/XDD/specs/018-kanban-card-fields/mockups.html — K1–K5, K8, K11
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App, createMockTFile, augmentEl } from "../__mocks__/obsidian";
import { renderKanban, type KanbanDeps } from "workspace/renderKanban";
import { boardModel, STATUS_VOCAB, type BoardColumn } from "workspace/boardGrouping";
import { closeHiddenNames } from "workspace/hiddenNamesList";
import { InteractionHandler } from "workspace/interactionHandler";
import { cardAnnouncement, type Link, type SceneRow } from "workspace/workspaceModel";
import type { CommitResult } from "inspector/frontmatterWriter";
import { CARD_BODY_ATTR } from "codex/cardWrapper";
import { walkTargetMarkers } from "navigation/domTargetWalk";
import { ANVIL_MARKERS, createMarkerKindOf } from "navigation/markerVocabulary";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const UNRESOLVED_TIP = "No note with this name yet";

const link = (name: string, label?: string): Link => ({ name, path: `characters/${name}.md`, label });
const unresolved = (name: string): Link => ({ name, path: "" });

function makeSceneRow(o: Partial<SceneRow> & { title: string }): SceneRow {
	const file = createMockTFile({ path: `scenes/${o.title}.md`, basename: o.title });
	return {
		file,
		title: o.title,
		act: null,
		order: o.order ?? 10,
		storyDay: o.storyDay ?? null,
		when: "",
		status: o.status ?? "draft",
		pov: o.pov ?? null,
		location: o.location ?? null,
		characters: o.characters ?? [],
		plotline: null,
		plotlines: [],
		beat: "",
		beatName: "",
		beatPath: "",
		chapter: "",
		actText: "",
		wordcount: o.wordcount ?? null,
		subtitle: o.subtitle ?? "",
	};
}

const FULL: Partial<SceneRow> = {
	subtitle: "Mara learns the ledger was altered before the fire.",
	pov: link("Mara Stoneway"),
	characters: [link("Jonas Kell")],
	location: { name: "Moonharbor Docks", path: "locations/Moonharbor Docks.md" },
	storyDay: 3,
	wordcount: 1200,
};

/**
 * Today's card for `Interlude` (idea, Day 5, 860w), as rendered before spec 018 (bfde03a),
 * plus spec 019's `data-sf-card-col` (ADR-2).
 */
const TODAY_CARD =
	'<div class="sf-kb-card" data-sf-card-path="scenes/Interlude.md" data-sf-card-body="scenes/Interlude.md" ' +
	'data-sf-card-status="idea" data-sf-card-col="status:idea" data-sf-order="10" role="button" tabindex="0" aria-label="Interlude — idea">' +
	'<span class="sf-kb-card-title" data-sf-link="scenes/Interlude.md" role="link" tabindex="0">Interlude</span>' +
	'<div class="sf-kb-card-meta"><span class="sf-tl-st sf-st sf-st--idea">idea</span>' +
	'<span class="sf-kb-card-day">Day 5</span><span class="sf-kb-card-words">860w</span></div></div>';


/** The status Board's columns (spec 019): what AnvilView draws by default. */
const statusBoard = (rows: SceneRow[], statuses: readonly string[]): BoardColumn[] =>
	boardModel(rows, "status", { statuses, characters: [], locations: [] });

describe("renderKanban — card fields (spec 018 T2.2)", () => {
	let app: App;
	let host: HTMLElement;
	let onWrite: Mock;
	let handler: InteractionHandler;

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

	function drawCard(scene: SceneRow): HTMLElement {
		host.replaceChildren();
		const deps: KanbanDeps = { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUS_VOCAB };
		renderKanban(host, statusBoard([scene], STATUS_VOCAB), "status", deps, handler);
		return host.querySelector(".sf-kb-card") as HTMLElement;
	}

	function pills(card: HTMLElement): HTMLElement[] {
		return Array.from(card.querySelectorAll<HTMLElement>(".sf-kb-card-pills > .sf-kb-pill"));
	}

	function pillAt(card: HTMLElement, index: number): HTMLElement {
		const pill = pills(card)[index];
		if (pill === undefined) throw new Error(`no pill at ${index}`);
		return pill;
	}

	it("draws title, subtitle, pills, location and meta in that order", () => {
		const card = drawCard(makeSceneRow({ title: "The Harbor Meeting", ...FULL }));
		const lines = Array.from(card.children).map((c) => c.classList[0]);
		expect(lines).toEqual([
			"sf-kb-card-title",
			"sf-kb-card-subtitle",
			"sf-kb-card-pills",
			"sf-kb-card-loc",
			"sf-kb-card-meta",
		]);
	});

	it("subtitle carries its full text as a tooltip and is absent when empty", () => {
		const text = "Lyra finds the keeper's logbook, and its last page names the ship that never came back.";
		const card = drawCard(makeSceneRow({ title: "Lighthouse", subtitle: text }));
		const sub = card.querySelector(".sf-kb-card-subtitle") as HTMLElement;
		expect(sub.textContent).toBe(text);
		expect(sub.getAttribute("title")).toBe(text);

		const bare = drawCard(makeSceneRow({ title: "Interlude" }));
		expect(bare.querySelector(".sf-kb-card-subtitle")).toBeNull();
	});

	it("POV pill comes first with the POV: prefix and the display name", () => {
		const card = drawCard(makeSceneRow({
			title: "Letters Home",
			pov: link("Mara Stoneway", "Mara"),
			characters: [link("Jonas Kell")],
		}));
		const first = pillAt(card, 0);
		const second = pillAt(card, 1);
		expect(first.textContent).toBe("POV: Mara");
		expect(first.querySelector(".sf-kb-pill-key")?.textContent).toBe("POV: ");
		const name = first.querySelector("[data-sf-link]") as HTMLElement;
		expect(name.textContent).toBe("Mara");
		expect(name.getAttribute("data-sf-link")).toBe("characters/Mara Stoneway.md");
		expect(second.textContent).toBe("Jonas Kell");
		expect(second.querySelector(".sf-kb-pill-key")).toBeNull();
	});

	it("draws one pill per shown person and +N for the hidden ones", () => {
		const card = drawCard(makeSceneRow({
			title: "The Gathering",
			pov: link("Mara Stoneway"),
			characters: [link("Jonas Kell"), link("Elke Stoneway"), link("Tomas Reed"), unresolved("Captain Vell")],
		}));
		expect(pills(card).map((p) => p.textContent)).toEqual([
			"POV: Mara Stoneway",
			"Jonas Kell",
			"Elke Stoneway",
		]);
		const more = (card.querySelector(".sf-kb-card-pills") as HTMLElement).lastElementChild as HTMLElement;
		expect(more.classList.contains("sf-kb-card-more")).toBe(true);
		expect(more.textContent).toBe("+2");

		const few = drawCard(makeSceneRow({ title: "Few", pov: link("Mara Stoneway"), characters: [link("Jonas Kell")] }));
		expect(few.querySelector(".sf-kb-card-more")).toBeNull();
	});

	it("+N is not a link", () => {
		const card = drawCard(makeSceneRow({
			title: "The Gathering",
			characters: [link("A"), link("B"), link("C"), link("D")],
		}));
		const more = card.querySelector(".sf-kb-card-more") as HTMLElement;
		expect(more.textContent).toBe("+1");
		expect(more.closest("[data-sf-link]")).toBeNull();
		expect(more.querySelector("[data-sf-link]")).toBeNull();
		expect(more.hasAttribute("role")).toBe(false);
	});

	it("unresolved name is a muted pill with a tooltip and no link marker", () => {
		const card = drawCard(makeSceneRow({
			title: "The Deal",
			pov: unresolved("Captain Vell"),
			characters: [link("Jonas Kell")],
		}));
		const vell = pillAt(card, 0);
		const jonas = pillAt(card, 1);
		expect(vell.textContent).toBe("POV: Captain Vell");
		expect(vell.classList.contains("sf-kb-pill--unresolved")).toBe(true);
		expect(vell.getAttribute("title")).toBe(UNRESOLVED_TIP);
		expect(vell.hasAttribute("data-sf-link")).toBe(false);
		expect(vell.querySelector("[data-sf-link]")).toBeNull();
		expect(jonas.classList.contains("sf-kb-pill--unresolved")).toBe(false);
	});

	it("location follows the pills and is absent when unset", () => {
		const card = drawCard(makeSceneRow({
			title: "The Deal",
			pov: link("Jonas Kell"),
			location: unresolved("The Salt Market"),
		}));
		const loc = card.querySelector(".sf-kb-card-loc") as HTMLElement;
		expect(loc.textContent).toBe("The Salt Market");
		expect(loc.previousElementSibling?.classList.contains("sf-kb-card-pills")).toBe(true);
		expect(loc.hasAttribute("data-sf-link")).toBe(false);
		expect(loc.getAttribute("title")).toBe(UNRESOLVED_TIP);

		const resolved = drawCard(makeSceneRow({ title: "Docks", location: FULL.location }));
		const rloc = resolved.querySelector(".sf-kb-card-loc") as HTMLElement;
		expect(rloc.getAttribute("data-sf-link")).toBe("locations/Moonharbor Docks.md");

		const none = drawCard(makeSceneRow({ title: "Nowhere", pov: link("Jonas Kell") }));
		expect(none.querySelector(".sf-kb-card-loc")).toBeNull();
	});

	it("names are not Tab stops", () => {
		const card = drawCard(makeSceneRow({ title: "The Harbor Meeting", ...FULL }));
		const names = Array.from(card.querySelectorAll<HTMLElement>("[data-sf-link]"))
			.filter((el) => !el.classList.contains("sf-kb-card-title"));
		expect(names.length).toBe(3); // POV, Jonas, location
		for (const el of names) expect(el.hasAttribute("tabindex")).toBe(false);
		// The title stays the only Tab stop inside the card, as today.
		expect(Array.from(card.querySelectorAll("[tabindex]"))).toEqual([card.querySelector(".sf-kb-card-title")]);
	});

	it("long names carry their full text as a tooltip", () => {
		const long = "Silvan Nightweaver of the Old Moonharbor Watch";
		const place = "The Old Moonharbor Lighthouse on the Northern Cliffs";
		const card = drawCard(makeSceneRow({
			title: "Long",
			pov: link(long),
			characters: [link("Jonas Kell", "Jonas")],
			location: { name: place, path: `locations/${place}.md` },
		}));
		const pov = pillAt(card, 0);
		const jonas = pillAt(card, 1);
		expect(pov.getAttribute("title")).toBe(long);
		expect(jonas.getAttribute("title")).toBe("Jonas");
		expect(card.querySelector(".sf-kb-card-loc")?.getAttribute("title")).toBe(place);
	});

	it("aria-label is the card announcement", () => {
		const scene = makeSceneRow({ title: "The Harbor Meeting", ...FULL });
		const card = drawCard(scene);
		expect(card.getAttribute("aria-label")).toBe(cardAnnouncement(scene, "draft"));
		expect(card.getAttribute("aria-label")).toBe(
			"The Harbor Meeting — draft. POV Mara Stoneway, with Jonas Kell. At Moonharbor Docks. " +
				"Mara learns the ledger was altered before the fire.",
		);
	});

	it("a scene with none of the new fields draws today's card", () => {
		const card = drawCard(makeSceneRow({ title: "Interlude", status: "idea", storyDay: 5, wordcount: 860 }));
		expect(card.outerHTML).toBe(TODAY_CARD);
	});

	it("existing card attributes are unchanged", () => {
		const card = drawCard(makeSceneRow({ title: "The Harbor Meeting", ...FULL, order: 20 }));
		expect(card.getAttribute("data-sf-card-path")).toBe("scenes/The Harbor Meeting.md");
		expect(card.getAttribute(CARD_BODY_ATTR)).toBe("scenes/The Harbor Meeting.md");
		expect(card.getAttribute("data-sf-card-status")).toBe("draft");
		expect(card.getAttribute("data-sf-order")).toBe("20");
		expect(card.getAttribute("role")).toBe("button");
		expect(card.getAttribute("tabindex")).toBe("0");

		const title = card.querySelector(".sf-kb-card-title") as HTMLElement;
		expect(title.textContent).toBe("The Harbor Meeting");
		expect(title.getAttribute("data-sf-link")).toBe("scenes/The Harbor Meeting.md");
		expect(title.getAttribute("role")).toBe("link");
		expect(title.getAttribute("tabindex")).toBe("0");

		const meta = card.querySelector(".sf-kb-card-meta") as HTMLElement;
		expect(meta.querySelector(".sf-kb-card-day")?.textContent).toBe("Day 3");
		expect(meta.querySelector(".sf-kb-card-words")?.textContent).toBe("1200w");
	});

	it("pressing on a name does not arm a drag", async () => {
		vi.useFakeTimers();
		try {
			const card = drawCard(makeSceneRow({ title: "The Harbor Meeting", ...FULL }));
			const jonas = pillAt(card, 1).querySelector("[data-sf-link]") as HTMLElement;
			expect(jonas.textContent).toBe("Jonas Kell");
			jonas.dispatchEvent(new PointerEvent("pointerdown", {
				bubbles: true, cancelable: true, clientX: 100, clientY: 100, button: 0, buttons: 1,
			}));
			window.dispatchEvent(new PointerEvent("pointermove", {
				bubbles: true, cancelable: true, clientX: 140, clientY: 100, button: 0, buttons: 1,
			}));
			expect(card.classList.contains("sf-dragging")).toBe(false);
			window.dispatchEvent(new PointerEvent("pointerup", {
				bubbles: true, cancelable: true, clientX: 140, clientY: 100, button: 0, buttons: 0,
			}));
			await vi.runAllTimersAsync();
			expect(onWrite).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("a click on +N resolves to the card body", () => {
		const card = drawCard(makeSceneRow({
			title: "The Gathering",
			pov: link("Mara Stoneway"),
			characters: [link("Jonas Kell"), link("Elke Stoneway"), link("Tomas Reed")],
		}));
		const more = card.querySelector(".sf-kb-card-more") as HTMLElement;
		const walked = walkTargetMarkers(more, host, createMarkerKindOf(ANVIL_MARKERS));
		expect(walked.markers[0]).toBe("cardBody");
		expect(walked.nearest).toBe(card);
	});
	it("+N gets the list when popoverHost is given", () => {
		const popoverHost = document.body.createDiv();
		try {
			const deps: KanbanDeps = { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUS_VOCAB, popoverHost };
			const gathering = makeSceneRow({
				title: "The Gathering",
				pov: link("Mara Stoneway"),
				characters: [link("Jonas Kell"), link("Elke Stoneway"), link("Tomas Reed"), unresolved("Captain Vell")],
			});
			renderKanban(host, statusBoard([gathering], STATUS_VOCAB), "status", deps, handler);
			const more = host.querySelector(".sf-kb-card-more") as HTMLElement;
			more.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
			const list = popoverHost.querySelector(".sf-kb-more-list") as HTMLElement;
			expect(list).not.toBeNull();
			expect(host.querySelector(".sf-kb-more-list")).toBeNull();
			expect(Array.from(list.children).map((c) => c.textContent)).toEqual(["Tomas Reed", "Captain Vell"]);
		} finally {
			closeHiddenNames(popoverHost);
			popoverHost.remove();
		}
	});

	it("renderKanban closes an open list on render", () => {
		const gathering = makeSceneRow({
			title: "The Gathering",
			characters: [link("A"), link("B"), link("C"), link("D")],
		});
		const deps: KanbanDeps = { app, renumber: vi.fn(async (): Promise<void> => {}), stages: () => STATUS_VOCAB, popoverHost: host };
		renderKanban(host, statusBoard([gathering], STATUS_VOCAB), "status", deps, handler);
		const more = host.querySelector(".sf-kb-card-more") as HTMLElement;
		more.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
		expect(host.querySelectorAll(".sf-kb-more-list")).toHaveLength(1);

		// The Anvil empties only its body, not contentEl: the list survives unless the render closes it.
		host.querySelector(".sf-kb-board")?.remove();
		renderKanban(host, statusBoard([gathering], STATUS_VOCAB), "status", deps, handler);
		expect(host.querySelectorAll(".sf-kb-more-list")).toHaveLength(0);
	});
});

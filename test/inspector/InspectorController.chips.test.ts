/**
 * InspectorController chip draft — spec 017 T4.2 (F1 AC-4..AC-9, AC-11; F4 AC-1, AC-2).
 *
 * In the Workbench a list or link field is edited as chips, as a DRAFT: every
 * add or remove only changes the draft (no write), the label is marked and Save
 * appears under the chips; Save writes the whole list in one write (one undo
 * step). The draft obeys the same rules as a scalar draft: Retry on a failed
 * write, protected from outside changes (ADR-42), discarded on leave.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — ADR-7, Complex Logic, Error Handling
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K3, K4, K6
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Component, createMockCachedMetadata, createMockTFile } from "../__mocks__/obsidian";
import type { TFile } from "../__mocks__/obsidian";
import { InspectorController } from "inspector/InspectorController";
import { installWriteRecorder, type WriteRecorder } from "inspector/frontmatterWriter";
import type { InspectorField } from "inspector/inspectorFieldsFromModel";
import type { LinkEditingSeams } from "editor/chipEditor";
import type { NoteContext } from "scoping/NoteContext";

const PATH = "40 Scenes/Scene 5.md";

const OWNER: InspectorField = { name: "owner", type: "relation", chips: { link: true, max: 1 } };
const CHARACTERS: InspectorField = { name: "characters", type: "relation", chips: { link: true } };
const ALIASES: InspectorField = { name: "aliases", type: "list", chips: { link: false } };

const uninstalls: (() => void)[] = [];
afterEach(() => {
	uninstalls.splice(0).forEach((u) => u());
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

function makeCtx(file: TFile, frontmatter: Record<string, unknown>): NoteContext {
	return { activeFile: file, activeKind: "scene", entities: [], backlinks: [], frontmatter, resolvedAt: Date.now() };
}

interface Workbench {
	app: App;
	file: TFile;
	controller: InspectorController;
	container: HTMLElement;
	fields: InspectorField[];
	/** One entry per recorded undo step. */
	steps: unknown[];
	seams: LinkEditingSeams | undefined;
}

function openWorkbench(
	frontmatter: Record<string, unknown>,
	fields: InspectorField[],
	seams?: LinkEditingSeams,
): Workbench {
	const app = new App();
	const file = createMockTFile({ path: PATH, basename: "Scene 5" });
	app.fileManager._setFrontmatter(PATH, frontmatter);
	const steps: unknown[] = [];
	const recorder: WriteRecorder = { record: (_path, changes) => void steps.push(changes) };
	const handle = installWriteRecorder(app, recorder);
	uninstalls.push(() => handle.uninstall());
	const controller = new InspectorController(app, new Component());
	const container = document.createElement("div");
	document.body.appendChild(container);
	controller.render(container, makeCtx(file, frontmatter), fields, new Map(), seams);
	return { app, file, controller, container, fields, steps, seams };
}

function rowOf(wb: Workbench, name: string): HTMLElement {
	const label = wb.container.querySelector(`[data-sf-inspector-field-label="${name}"]`);
	return label!.closest(".sf-inspector-field") as HTMLElement;
}

function chipTexts(wb: Workbench, name: string): string[] {
	return Array.from(rowOf(wb, name).querySelectorAll(".sf-ed-chip-label"), (el) => el.textContent ?? "");
}

function addChip(wb: Workbench, name: string, text: string): void {
	(rowOf(wb, name).querySelector("[data-sf-ed-chip-add]") as HTMLElement).click();
	const entry = rowOf(wb, name).querySelector("[data-sf-ed-chip-input]") as HTMLInputElement;
	entry.value = text;
	entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

/** Open the "+ link" box and type into it, without adding. */
function typeInEntry(wb: Workbench, name: string, text: string): HTMLInputElement {
	(rowOf(wb, name).querySelector("[data-sf-ed-chip-add]") as HTMLElement).click();
	const entry = rowOf(wb, name).querySelector("[data-sf-ed-chip-input]") as HTMLInputElement;
	entry.value = text;
	entry.dispatchEvent(new Event("input", { bubbles: true }));
	return entry;
}

function removeChip(wb: Workbench, name: string, index: number): void {
	(rowOf(wb, name).querySelector(`[data-sf-ed-chip-remove="${index}"]`) as HTMLElement).click();
}

function saveButton(wb: Workbench, name: string): HTMLElement | null {
	return rowOf(wb, name).querySelector(`[data-sf-inspector-commit="${name}"]`);
}

function isMarked(wb: Workbench, name: string): boolean {
	return rowOf(wb, name).querySelector(".sf-inspector-label")!.classList.contains("sf-inspector-label--unsaved");
}

const settled = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

/** The file changes outside the Workbench, as SidebarView forwards it. */
function changeFile(wb: Workbench, frontmatter: Record<string, unknown>): boolean {
	vi.mocked(wb.app.metadataCache.getFileCache).mockReturnValue(createMockCachedMetadata({ frontmatter }));
	const guarded = wb.controller.notifyFileChanged(wb.file);
	if (!guarded) {
		wb.container.replaceChildren();
		wb.controller.render(wb.container, makeCtx(wb.file, frontmatter), wb.fields, new Map(), wb.seams);
	}
	return guarded;
}

// ---------------------------------------------------------------------------
// The draft (AC-4, AC-5)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: the draft", () => {
	it("renders a chip editor for a chip field, not read-only chips", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Jonas Kell]]"] }, [CHARACTERS]);

		const group = rowOf(wb, "characters").querySelector('[role="group"]');
		expect(group?.getAttribute("aria-label")).toBe("characters");
		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(rowOf(wb, "characters").querySelector(".sf-inspector-chip-link, .sf-inspector-ro-chip")).toBeNull();
	});

	it("an add or a remove marks the field and shows Save under the chips, and writes nothing", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Elke Stoneway]]"] }, [CHARACTERS]);

		addChip(wb, "characters", "Tobias Ferro");
		removeChip(wb, "characters", 1);

		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Tobias Ferro"]);
		expect(isMarked(wb, "characters")).toBe(true);
		const save = saveButton(wb, "characters");
		expect(save).not.toBeNull();
		// Under the chips: in the actions line that follows the chip row (P3).
		const actions = save!.closest(".sf-inspector-actions");
		expect(actions).not.toBeNull();
		const chips = rowOf(wb, "characters").querySelector(".sf-ed-chips")!;
		expect(chips.compareDocumentPosition(actions!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(wb.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});

	it("restoring the original list returns the field to clean", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Elke Stoneway]]"] }, [CHARACTERS]);

		removeChip(wb, "characters", 1);
		addChip(wb, "characters", "Elke Stoneway");

		expect(saveButton(wb, "characters")).toBeNull();
		expect(isMarked(wb, "characters")).toBe(false);
	});

	it("traced: an empty single link, add then remove, is clean again", () => {
		const wb = openWorkbench({ owner: "" }, [OWNER]);

		addChip(wb, "owner", "Mara Stoneway");
		expect(saveButton(wb, "owner")).not.toBeNull();
		removeChip(wb, "owner", 0);

		expect(saveButton(wb, "owner")).toBeNull();
		expect(wb.controller.isBusy(PATH)).toBeNull();
	});

	it("a value chips cannot show without rewriting it stays read-only", () => {
		const wb = openWorkbench({ owner: ["[[Mara Stoneway]]", "[[Jonas Kell]]"], aliases: [1, 2] }, [OWNER, ALIASES]);

		expect(rowOf(wb, "owner").querySelector('[role="group"]')).toBeNull();
		expect(rowOf(wb, "aliases").querySelector('[role="group"]')).toBeNull();
		expect(rowOf(wb, "aliases").querySelectorAll(".sf-inspector-chip")).toHaveLength(2);
	});

	it("a free list stored as one string compares as a list of one", () => {
		const wb = openWorkbench({ aliases: "The Salt Letter" }, [ALIASES]);

		addChip(wb, "aliases", "Salt");
		removeChip(wb, "aliases", 1);

		expect(saveButton(wb, "aliases")).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Save (AC-6, AC-7)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: Save", () => {
	it("writes the whole list in one write and one undo step", async () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Elke Stoneway]]"] }, [CHARACTERS]);
		removeChip(wb, "characters", 1);
		addChip(wb, "characters", "Tobias Ferro");

		saveButton(wb, "characters")!.click();
		await settled();

		expect(wb.app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1);
		expect(wb.app.fileManager._getFrontmatter(PATH)["characters"]).toEqual(["[[Mara Stoneway]]", "[[Tobias Ferro]]"]);
		expect(wb.steps).toHaveLength(1);
		expect(saveButton(wb, "characters")).toBeNull();
		expect(isMarked(wb, "characters")).toBe(false);
		expect(wb.controller.isBusy(PATH)).toBeNull();
	});

	it("a chip added while the write is in flight stays unsaved, and the next Save writes it (#101)", async () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		const write = vi.mocked(wb.app.fileManager.processFrontMatter);
		const real = write.getMockImplementation() as (...args: unknown[]) => Promise<void>;
		let release!: () => void;
		const held = new Promise<void>((r) => { release = r; });
		write.mockImplementationOnce(async (...args: unknown[]) => { await held; return real(...args); });
		addChip(wb, "characters", "Tobias Ferro");

		saveButton(wb, "characters")!.click();
		addChip(wb, "characters", "Jonas Kell");
		release();
		await settled();

		expect(wb.app.fileManager._getFrontmatter(PATH)["characters"]).toEqual(["[[Mara Stoneway]]", "[[Tobias Ferro]]"]);
		expect(isMarked(wb, "characters")).toBe(true);
		saveButton(wb, "characters")!.click();
		await settled();
		expect(wb.app.fileManager._getFrontmatter(PATH)["characters"]).toEqual(["[[Mara Stoneway]]", "[[Tobias Ferro]]", "[[Jonas Kell]]"]);
		expect(isMarked(wb, "characters")).toBe(false);
	});

	it("a single link writes a scalar", async () => {
		const wb = openWorkbench({ owner: "" }, [OWNER]);
		addChip(wb, "owner", "Mara Stoneway");

		saveButton(wb, "owner")!.click();
		await settled();

		expect(wb.app.fileManager._getFrontmatter(PATH)["owner"]).toBe("[[Mara Stoneway]]");
	});

	it("a single link with no chip writes null and keeps the key", async () => {
		const wb = openWorkbench({ owner: "[[Mara Stoneway]]" }, [OWNER]);
		removeChip(wb, "owner", 0);

		saveButton(wb, "owner")!.click();
		await settled();

		const fm = wb.app.fileManager._getFrontmatter(PATH);
		expect("owner" in fm).toBe(true);
		expect(fm["owner"]).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Write failure (AC-8, K4)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: a failed write", () => {
	it("keeps the draft chips, says the edits are kept, and Retry writes them", async () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		vi.mocked(wb.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("locked"));
		addChip(wb, "characters", "Tobias Ferro");

		saveButton(wb, "characters")!.click();
		await settled();

		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Tobias Ferro"]);
		const error = rowOf(wb, "characters").querySelector('[data-sf-inspector-error="characters"]');
		expect(error?.textContent).toMatch(/Your edits are kept\.$/);
		expect(error?.closest(".sf-inspector-actions")).not.toBeNull();
		expect(saveButton(wb, "characters")).not.toBeNull();
		const retry = rowOf(wb, "characters").querySelector('[data-sf-inspector-retry="characters"]') as HTMLElement;
		expect(retry.closest(".sf-inspector-actions")).not.toBeNull();
		expect(isMarked(wb, "characters")).toBe(true);

		retry.click();
		await settled();

		expect(wb.app.fileManager._getFrontmatter(PATH)["characters"]).toEqual(["[[Mara Stoneway]]", "[[Tobias Ferro]]"]);
		expect(wb.steps).toHaveLength(1);
		expect(rowOf(wb, "characters").querySelector("[data-sf-inspector-error]")).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// Pending chips: outlined until saved (K3, K4)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: chips not yet saved (K3)", () => {
	function pendingTexts(wb: Workbench, name: string): string[] {
		return Array.from(rowOf(wb, name).querySelectorAll(".sf-ed-chip"))
			.filter((c) => c.classList.contains("sf-ed-chip--pending"))
			.map((c) => c.querySelector(".sf-ed-chip-label")?.textContent ?? "");
	}

	it("an added chip is outlined, the chips the file holds are not", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Elke Stoneway]]"] }, [CHARACTERS]);
		removeChip(wb, "characters", 1);
		addChip(wb, "characters", "Tobias Ferro");

		expect(pendingTexts(wb, "characters")).toEqual(["Tobias Ferro"]);
	});

	it("a value removed and added back is not outlined", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Elke Stoneway]]"] }, [CHARACTERS]);
		removeChip(wb, "characters", 0);
		addChip(wb, "characters", "Mara Stoneway");

		expect(chipTexts(wb, "characters")).toEqual(["Elke Stoneway", "Mara Stoneway"]);
		expect(pendingTexts(wb, "characters")).toEqual([]);
	});

	it("a value added a second time outlines only the extra copy", () => {
		const wb = openWorkbench({ aliases: ["Salt"] }, [ALIASES]);
		addChip(wb, "aliases", "Salt");

		const flags = Array.from(rowOf(wb, "aliases").querySelectorAll(".sf-ed-chip"), (c) => c.classList.contains("sf-ed-chip--pending"));
		expect(flags).toEqual([false, true]);
	});

	it("after Save no chip is outlined", async () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		addChip(wb, "characters", "Tobias Ferro");

		saveButton(wb, "characters")!.click();
		await settled();

		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Tobias Ferro"]);
		expect(pendingTexts(wb, "characters")).toEqual([]);
	});

	it("after a failed write the added chip stays outlined (K4)", async () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		vi.mocked(wb.app.fileManager.processFrontMatter).mockRejectedValueOnce(new Error("locked"));
		addChip(wb, "characters", "Tobias Ferro");

		saveButton(wb, "characters")!.click();
		await settled();

		expect(pendingTexts(wb, "characters")).toEqual(["Tobias Ferro"]);
	});

	it("an outside change that writes one of the added chips removes its outline", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		addChip(wb, "characters", "Tobias Ferro");
		addChip(wb, "characters", "Jonas Kell");

		changeFile(wb, { characters: ["[[Mara Stoneway]]", "[[Tobias Ferro]]"] });

		expect(pendingTexts(wb, "characters")).toEqual(["Jonas Kell"]);
	});
});

// ---------------------------------------------------------------------------
// Undo probe, outside changes, leaving (AC-9, AC-11; ADR-42)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: the draft against the rest of the Workbench", () => {
	it("the undo probe reports a draft while the field is dirty", () => {
		const wb = openWorkbench({ characters: [] }, [CHARACTERS]);
		expect(wb.controller.isBusy(PATH)).toBeNull();

		addChip(wb, "characters", "Mara Stoneway");

		expect(wb.controller.isBusy(PATH)).toBe("draft");
	});

	it("an outside change leaves a dirty draft alone", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		addChip(wb, "characters", "Tobias Ferro");

		const guarded = changeFile(wb, { characters: ["[[Jonas Kell]]"] });

		expect(guarded).toBe(true);
		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Tobias Ferro"]);
		expect(saveButton(wb, "characters")).not.toBeNull();
	});

	it("an outside change that writes the draft itself makes the field clean", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		addChip(wb, "characters", "Tobias Ferro");

		changeFile(wb, { characters: ["[[Mara Stoneway]]", "[[Tobias Ferro]]"] });

		expect(saveButton(wb, "characters")).toBeNull();
	});

	it("an outside change redraws a clean field with the new chips", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);

		const guarded = changeFile(wb, { characters: ["[[Jonas Kell]]"] });

		expect(guarded).toBe(false);
		expect(chipTexts(wb, "characters")).toEqual(["Jonas Kell"]);
	});

	it("an outside change keeps a half-typed entry box open, with its text and focus, and shows the new chips (#102)", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		const entry = typeInEntry(wb, "characters", "Tob");

		const guarded = changeFile(wb, { characters: ["[[Mara Stoneway]]", "[[Jonas Kell]]"] });

		expect(guarded).toBe(true);
		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway", "Jonas Kell"]);
		expect(entry.isConnected).toBe(true);
		expect(entry.value).toBe("Tob");
		expect(document.activeElement).toBe(entry);
		expect(saveButton(wb, "characters")).toBeNull();
	});

	it("closing the half-typed box runs the redraw it held back (#102)", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		const cleared = vi.fn();
		wb.controller.onGuardCleared = cleared;
		const entry = typeInEntry(wb, "characters", "Tob");
		changeFile(wb, { characters: ["[[Jonas Kell]]"] });

		entry.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

		expect(cleared).toHaveBeenCalledTimes(1);
	});

	it("an empty open entry box does not hold back the redraw (#102)", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		typeInEntry(wb, "characters", "");

		expect(changeFile(wb, { characters: ["[[Jonas Kell]]"] })).toBe(false);
	});

	it("an in-place refresh redraws a clean chip row while another field is dirty", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"], aliases: [] }, [CHARACTERS, ALIASES]);
		addChip(wb, "aliases", "Salt");

		changeFile(wb, { characters: ["[[Jonas Kell]]"], aliases: [] });

		expect(chipTexts(wb, "characters")).toEqual(["Jonas Kell"]);
		expect(chipTexts(wb, "aliases")).toEqual(["Salt"]);
	});

	it("leaving the note discards the draft without writing", () => {
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]"] }, [CHARACTERS]);
		addChip(wb, "characters", "Tobias Ferro");

		wb.controller.teardown();
		wb.container.replaceChildren();
		wb.controller.render(wb.container, makeCtx(wb.file, { characters: ["[[Mara Stoneway]]"] }), wb.fields);

		expect(chipTexts(wb, "characters")).toEqual(["Mara Stoneway"]);
		expect(saveButton(wb, "characters")).toBeNull();
		expect(wb.app.fileManager.processFrontMatter).not.toHaveBeenCalled();
	});
});

// ---------------------------------------------------------------------------
// Seams: unresolved look, suggestions only on link rows (P4)
// ---------------------------------------------------------------------------

describe("Workbench chip fields: link seams", () => {
	it("draws a link the resolver rejects with the shared unresolved look", () => {
		const resolves = (raw: string): boolean => raw !== "[[Captain Vell]]";
		const wb = openWorkbench({ characters: ["[[Mara Stoneway]]", "[[Captain Vell]]"] }, [CHARACTERS], { resolves });

		const chips = rowOf(wb, "characters").querySelectorAll(".sf-ed-chip");
		expect(chips[0]!.classList.contains("sf-ed-chip--unresolved")).toBe(false);
		expect(chips[1]!.classList.contains("sf-ed-chip--unresolved")).toBe(true);
	});

	it("attaches suggestions to a link row's entry box, not to a free row's", () => {
		const attachSuggest = vi.fn();
		const wb = openWorkbench({ characters: [], aliases: [] }, [CHARACTERS, ALIASES], { attachSuggest });

		(rowOf(wb, "characters").querySelector("[data-sf-ed-chip-add]") as HTMLElement).click();
		(rowOf(wb, "aliases").querySelector("[data-sf-ed-chip-add]") as HTMLElement).click();

		expect(attachSuggest).toHaveBeenCalledTimes(1);
	});
});

// ---------------------------------------------------------------------------
// Read-only link chips read aliases and headings (F4 AC-1, AC-2; K6)
// ---------------------------------------------------------------------------

describe("Workbench read-only link chips", () => {
	function resolvingApp(wb: Workbench): string[] {
		const asked: string[] = [];
		vi.mocked(wb.app.metadataCache.getFirstLinkpathDest).mockImplementation((link: string) => {
			asked.push(link);
			return createMockTFile({ path: `30 Canon/${link}.md`, basename: link });
		});
		return asked;
	}

	it("a list without chips shows an alias and resolves its target", () => {
		const fields: InspectorField[] = [{ name: "allies", type: "relation" }];
		const wb = openWorkbench({}, fields);
		const asked = resolvingApp(wb);
		wb.container.replaceChildren();
		wb.controller.render(wb.container, makeCtx(wb.file, { allies: ["[[Tobias Ferro|Toby]]", "[[Elke Stoneway#Youth]]"] }), fields);

		const links = Array.from(wb.container.querySelectorAll(".sf-inspector-chip-link [data-sf-link]"));
		expect(links.map((l) => l.textContent)).toEqual(["Toby", "Elke Stoneway"]);
		expect(asked).toEqual(["Tobias Ferro", "Elke Stoneway"]);
	});

	it("a single relation without chips shows an alias and resolves its target", () => {
		const fields: InspectorField[] = [{ name: "pov", type: "relation" }];
		const wb = openWorkbench({}, fields);
		const asked = resolvingApp(wb);
		wb.container.replaceChildren();
		wb.controller.render(wb.container, makeCtx(wb.file, { pov: "[[Mara Stoneway|Mara]]" }), fields);

		expect(wb.container.querySelector(".sf-inspector-ro-chip [data-sf-link]")?.textContent).toBe("Mara");
		expect(asked).toEqual(["Mara Stoneway"]);
	});
});

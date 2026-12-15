/**
 * linkEditingSeams — the one host-side factory both editors use for their link seams
 * (spec 017 T3.2, reused by the Workbench in T4.3).
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — Runtime View, cross-component boundaries
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, App, createMockTFile } from "../__mocks__/obsidian";
import type { TFile } from "obsidian";
import { createLinkEditingSeams, viewLinkEditing } from "links/linkEditingSeams";
import type { LinkSuggestion } from "links/linkSuggest";
import type { EntityKind } from "scoping/NoteContext";
import type { FolderScope } from "scoping/folderScope";

const SOURCE_PATH = "10 Manuscript/Scene 5.md";
const MARA = createMockTFile({ path: "20 Canon/Mara Stoneway.md", basename: "Mara Stoneway" }) as unknown as TFile;
const LETTER = createMockTFile({ path: "20 Canon/Letter.md", basename: "Letter" }) as unknown as TFile;

function fakeSource() {
	return {
		candidates: vi.fn((_q: string, _t: readonly string[] | undefined, _h: readonly string[], _s: string) => [MARA, LETTER]),
		linkTo: vi.fn((f: TFile, _s: string) => `[[${f.basename}]]`),
		resolves: vi.fn((raw: string, _s: string) => raw === "[[Mara Stoneway]]"),
	};
}

const KINDS: Record<string, EntityKind> = { [MARA.path]: "character" };
const scoping = { classify: (f: TFile): EntityKind => KINDS[f.path] ?? "unknown" };

type Suggest = AbstractInputSuggest<LinkSuggestion> & { renderSuggestion(v: LinkSuggestion, el: HTMLElement): void };

afterEach(() => { document.body.innerHTML = ""; AbstractInputSuggest._byInput.clear(); });

describe("createLinkEditingSeams", () => {
	it("resolves a stored link through the source, seen from the note being edited", () => {
		const source = fakeSource();
		const seams = createLinkEditingSeams(new App() as never, source, scoping, SOURCE_PATH);
		expect(seams.resolves?.("[[Mara Stoneway]]")).toBe(true);
		expect(seams.resolves?.("[[Nobody]]")).toBe(false);
		expect(source.resolves).toHaveBeenCalledWith("[[Nobody]]", SOURCE_PATH);
	});

	it("attaches the popover with the field's context, the source and the note's path", async () => {
		const source = fakeSource();
		const seams = createLinkEditingSeams(new App() as never, source, scoping, SOURCE_PATH);
		const input = document.body.createEl("input");
		const onPick = vi.fn();
		seams.attachSuggest?.(input, { targets: ["character", "object"], held: () => ["[[Tobias]]"], onPick, onTyped: vi.fn(), onCancel: vi.fn() });
		const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest;

		input.value = "ma";
		await suggest._suggest();
		expect(source.candidates).toHaveBeenCalledWith("ma", ["character", "object"], ["[[Tobias]]"], SOURCE_PATH);

		suggest.selectSuggestion(MARA, new MouseEvent("click"));
		expect(source.linkTo).toHaveBeenCalledWith(MARA, SOURCE_PATH);
		expect(onPick).toHaveBeenCalledWith("[[Mara Stoneway]]");
	});

	it("labels a multi-kind row with the note's kind, and a note of no kind with none (P1)", () => {
		const seams = createLinkEditingSeams(new App() as never, fakeSource(), scoping, SOURCE_PATH);
		const input = document.body.createEl("input");
		seams.attachSuggest?.(input, { targets: ["character", "object"], held: () => [], onPick: vi.fn(), onTyped: vi.fn(), onCancel: vi.fn() });
		const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest;

		const mara = document.body.createDiv();
		suggest.renderSuggestion(MARA, mara);
		expect(mara.querySelector(".sf-link-suggest-kind")?.textContent).toBe("character");
		const letter = document.body.createDiv();
		suggest.renderSuggestion(LETTER, letter);
		expect(letter.querySelector(".sf-link-suggest-kind")).toBeNull();
	});
});

describe("viewLinkEditing — one view's link editing (T4.3)", () => {
	it("builds seams per note from one candidate source that reads the folder scope live", async () => {
		const app = new App();
		const inScope = createMockTFile({ path: "20 Canon/Mara Stoneway.md", basename: "Mara Stoneway" }) as unknown as TFile;
		const archived = createMockTFile({ path: "99 Archive/Old Mara.md", basename: "Old Mara" }) as unknown as TFile;
		vi.mocked(app.vault.getMarkdownFiles).mockReturnValue([inScope, archived] as never);
		let scope: FolderScope = { included: [], excluded: [] };
		const seamsFor = viewLinkEditing(app as never, { classify: () => "character" }, () => scope);

		const input = document.body.createEl("input");
		seamsFor(SOURCE_PATH).attachSuggest?.(input, { targets: ["character"], held: () => [], onPick: vi.fn(), onTyped: vi.fn(), onCancel: vi.fn() });
		const suggest = AbstractInputSuggest._byInput.get(input) as unknown as Suggest;
		expect(((await suggest._suggest()) as TFile[]).map((f) => f.basename).sort()).toEqual(["Mara Stoneway", "Old Mara"]);

		scope = { included: [], excluded: ["99 Archive"] };
		expect(((await suggest._suggest()) as TFile[]).map((f) => f.basename)).toEqual(["Mara Stoneway"]);
	});
});

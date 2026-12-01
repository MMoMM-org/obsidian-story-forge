/**
 * tagChangeNotice — the completion notice of a tag change (spec 011 T8.3), built to the signed-off
 * mockups E5a (after a rename) and E5b (after Only change the setting), decision D5 (no timeout),
 * with the step-bound Undo of `showStepNotice` (ADR-65; its E5c refusal is tested in undoNotice).
 *
 * @ref PRD/F3-AC9, F6
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Notice } from "obsidian";
import type { SkippedNote, TagChangeOutcome } from "tags/applyTagChange";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import { showTagChangeNotice, tagChangeNoticeContent } from "tags/tagChangeNotice";
import type { StepUndoJournal } from "undo/undoNotice";
import { sentenceCaseViolations } from "../helpers/sentenceCase";

const FROM = DEFAULT_ENTITY_TAGS.character;

afterEach(() => {
	Notice._reset();
	vi.restoreAllMocks();
});

const paths = (n: number, prefix = "N"): string[] => Array.from({ length: n }, (_, i) => `Notes/${prefix}${i + 1}.md`);
const skipped = (path: string, reason: SkippedNote["reason"] = "changed"): SkippedNote => ({ path, reason, message: `why ${path}` });

function outcome(over: Partial<TagChangeOutcome> = {}): TagChangeOutcome {
	return {
		kind: "character", from: FROM, to: "cast", choice: "rename", stepId: "u-1",
		renamed: [], skipped: [], halfRenamed: [], tagsPropertyNotUpdated: [], stillCarry: 0,
		storyFiles: { written: [], skipped: [], failed: [] }, catalog: { updated: [], skipped: [] }, ...over,
	};
}

/** E5a: 28 renamed, 2 changed while renaming, 3 story files and 1 collection updated, 1 edited story file kept. */
const E5A = (): TagChangeOutcome => outcome({
	renamed: paths(28),
	skipped: [skipped("Story/Chapter 3.md"), skipped("Cast/Mira.md")],
	stillCarry: 2,
	storyFiles: { written: ["a.md", "b.md", "c.md"], skipped: [{ path: "00 Meta/FileClasses/fc-scene.md", reason: "Not updated: edited" }], failed: [] },
	catalog: { updated: [{ viewId: "v", path: "Codex/Repo/x.base" }], skipped: [] },
});

describe("tagChangeNoticeContent — E5a after a rename", () => {
	it("heads with the kind and the new tag, then counts, the skipped notes by name, and story files and collections", () => {
		expect(tagChangeNoticeContent(E5A())).toEqual({
			head: "Character tag changed to #cast",
			lines: [
				"28 notes renamed",
				"2 notes left unchanged because they changed while renaming: Chapter 3, Mira",
				`3 story files and 1 collection updated; 1 story file kept #${FROM} because you edited it`,
			],
		});
	});

	it("names the first five skipped notes, then and N more", () => {
		const c = tagChangeNoticeContent(outcome({ renamed: paths(1), skipped: paths(8, "S").map((p) => skipped(p)) }));
		expect(c.lines).toEqual([
			"1 note renamed",
			"8 notes left unchanged because they changed while renaming: S1, S2, S3, S4, S5 and 3 more",
		]);
	});

	it("exactly five: no and more; one: singular", () => {
		expect(tagChangeNoticeContent(outcome({ skipped: paths(5, "S").map((p) => skipped(p)) })).lines?.[1]).toBe(
			"5 notes left unchanged because they changed while renaming: S1, S2, S3, S4, S5",
		);
		expect(tagChangeNoticeContent(outcome({ skipped: [skipped("A.md")] })).lines?.[1]).toBe(
			"1 note left unchanged because it changed while renaming: A",
		);
	});

	it("other skip reasons each get their own line, in a fixed order", () => {
		const c = tagChangeNoticeContent(outcome({
			skipped: [skipped("W.md", "write"), skipped("G.md", "missing"), skipped("C.md"), skipped("F.md", "frontmatter"), skipped("U.md", "unsafe-edit")],
		}));
		expect(c.lines).toEqual([
			"0 notes renamed",
			"1 note left unchanged because it changed while renaming: C",
			"1 note left unchanged because it was moved or deleted: G",
			"3 notes left unchanged because they could not be written: W, F, U",
		]);
	});

	it("names the half-renamed notes and the notes whose tags Property was not updated", () => {
		const c = tagChangeNoticeContent(outcome({
			renamed: paths(3),
			halfRenamed: [skipped("H1.md", "half-renamed"), skipped("H2.md", "half-renamed")],
			tagsPropertyNotUpdated: ["P.md"],
		}));
		expect(c.lines).toEqual([
			"3 notes renamed",
			"2 notes may be half-renamed, and undo cannot restore them: H1, H2",
			`1 note still has #${FROM} in its tags Property: P`,
		]);
	});

	it("plural forms of the half-renamed and tags Property lines", () => {
		const c = tagChangeNoticeContent(outcome({ halfRenamed: [skipped("H.md", "half-renamed")], tagsPropertyNotUpdated: ["P.md", "Q.md"] }));
		expect(c.lines?.slice(1)).toEqual([
			"1 note may be half-renamed, and undo cannot restore it: H",
			`2 notes still have #${FROM} in their tags Property: P, Q`,
		]);
	});
});

describe("tagChangeNoticeContent — story files and collections", () => {
	const files = (written: number, kept: number, failed = 0): TagChangeOutcome["storyFiles"] => ({
		written: paths(written, "w"),
		skipped: paths(kept, "k").map((path) => ({ path, reason: "Not updated: edited" })),
		failed: paths(failed, "f").map((path) => ({ path, reason: "Not updated: boom" })),
	});

	it.each([
		["only story files updated", files(3, 0), { updated: [], skipped: [] }, "3 story files updated"],
		["only a collection updated", files(0, 0), { updated: [{ viewId: "v", path: "x" }], skipped: [] }, "1 collection updated"],
		["only edited ones kept", files(0, 2), { updated: [], skipped: [{ path: "x", reason: "edited" }] }, `2 story files and 1 collection kept #${FROM} because you edited them`],
	])("%s", (_name, storyFiles, catalog, line) => {
		expect(tagChangeNoticeContent(outcome({ storyFiles, catalog })).lines).toEqual(["0 notes renamed", line]);
	});

	it("story files and collections that could not be updated are named on their own line", () => {
		const c = tagChangeNoticeContent(outcome({
			storyFiles: files(1, 0, 1),
			catalog: { updated: [], skipped: [{ path: "Codex/Repo/Gone.base", reason: "missing" }] },
		}));
		expect(c.lines).toEqual(["0 notes renamed", "1 story file updated", "1 story file and 1 collection could not be updated: f1, Gone"]);
	});

	it("nothing touched: no line", () => {
		expect(tagChangeNoticeContent(outcome()).lines).toEqual(["0 notes renamed"]);
	});
});

describe("tagChangeNoticeContent — E5b after Only change the setting", () => {
	it("no note line; how many still carry the old tag; story files updated", () => {
		const c = tagChangeNoticeContent(outcome({
			choice: "setting-only", to: "people", stillCarry: 30, storyFiles: { written: paths(3), skipped: [], failed: [] },
		}));
		expect(c).toEqual({
			head: "Character tag changed to #people",
			lines: [`No note was changed; 30 notes still carry #${FROM}`, "3 story files updated"],
		});
	});

	it("one note still carrying it: singular", () => {
		expect(tagChangeNoticeContent(outcome({ choice: "setting-only", stillCarry: 1 })).lines).toEqual([`No note was changed; 1 note still carries #${FROM}`]);
	});

	it("no note carried it (an empty plan, D8, or Change the tag): the heading alone", () => {
		expect(tagChangeNoticeContent(outcome({ choice: "setting-only", stillCarry: 0 }))).toEqual({ head: "Character tag changed to #cast", lines: [] });
	});

	it("the kind is capitalised in the heading only", () => {
		expect(tagChangeNoticeContent(outcome({ kind: "plotline", to: "arc", choice: "setting-only" })).head).toBe("Plotline tag changed to #arc");
	});
});

describe("tagChangeNoticeContent — sentence case", () => {
	it("every line", () => {
		const c = tagChangeNoticeContent(outcome({
			...E5A(),
			halfRenamed: [skipped("h.md", "half-renamed")], tagsPropertyNotUpdated: ["p.md"],
			skipped: [skipped("a.md", "missing"), skipped("b.md", "write")],
		}));
		for (const s of [c.head, ...(c.lines ?? [])]) expect(sentenceCaseViolations(s, ["#cast", `#${FROM}`]), s).toEqual([]);
	});
});

function fakeJournal(): StepUndoJournal & { undo: ReturnType<typeof vi.fn> } {
	return { undo: vi.fn(async () => ({ kind: "empty" }) as never), onUndoStack: () => true, subscribe: () => () => undefined };
}

describe("showTagChangeNotice — shown in the main window (D5, live run 2026-12-01)", () => {
	it("a notice Obsidian puts in another window (the settings window) moves to the main window's notice container", () => {
		const settingsWindow = document.implementation.createHTMLDocument("settings");
		Notice._activeDocument = settingsWindow;
		const n = showTagChangeNotice(fakeJournal(), E5A(), document);
		expect(n.containerEl.ownerDocument).toBe(document);
		expect(n.containerEl.parentElement?.matches("body > .notice-container")).toBe(true);
		expect(settingsWindow.querySelector(".notice")).toBeNull();
		expect(n.messageEl.querySelector("button")?.textContent).toBe("Undo");
	});

	it("joins the main window's notice container when it has one, and a notice already there stays put", () => {
		const first = new Notice("earlier");
		const n = showTagChangeNotice(fakeJournal(), outcome({ stepId: null }), document);
		expect(n.containerEl.parentElement).toBe(first.containerEl.parentElement);
		expect(document.querySelectorAll("body > .notice-container")).toHaveLength(1);
	});
});

describe("showTagChangeNotice", () => {
	it("shows the content with no timeout (D5) and an Undo button bound to the step (ADR-65)", () => {
		const journal = fakeJournal();
		const n = showTagChangeNotice(journal, E5A(), document);
		expect(n.timeout).toBe(0);
		expect(n.messageEl.querySelector(".sf-undo-notice-head")?.textContent).toBe("Character tag changed to #cast");
		expect(Array.from(n.messageEl.querySelectorAll(".sf-undo-notice-line"), (e) => e.textContent)).toHaveLength(3);
		const undo = n.messageEl.querySelector("button")!;
		expect(undo.textContent).toBe("Undo");
		undo.click();
		expect(journal.undo).toHaveBeenCalledWith({ expectTop: "u-1" });
	});

	it("logs why each note was left out", () => {
		const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
		showTagChangeNotice(fakeJournal(), outcome({ skipped: [skipped("A.md")], halfRenamed: [skipped("H.md", "half-renamed")] }), document);
		expect(debug).toHaveBeenCalledWith("[StoryForge] Tag change: A.md: why A.md");
		expect(debug).toHaveBeenCalledWith("[StoryForge] Tag change: H.md: why H.md");
	});

	it("no step to undo: the same text, no Undo button, still no timeout (D5)", () => {
		const n = showTagChangeNotice(fakeJournal(), { ...E5A(), stepId: null }, document);
		expect(n.timeout).toBe(0);
		expect(n.messageEl.querySelector("button")).toBeNull();
		expect(n.messageEl.querySelector(".sf-undo-notice-head")?.textContent).toBe("Character tag changed to #cast");
		expect(n.messageEl.querySelectorAll(".sf-undo-notice-line")).toHaveLength(3);
	});
});

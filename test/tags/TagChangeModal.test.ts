/**
 * TagChangeModal — the "Change the {kind} tag" dialog and its progress (spec 011 T8.3), built to the
 * signed-off mockups E3a–E3e and E4a (docs/XDD/specs/011-configurable-entity-tags/mockups.html),
 * decisions D3 (no Cancel or ✕ while applying), D4 (lists collapsed; the "Keeps" lists open), D6
 * (title and buttons).
 *
 * @ref PRD/F3-AC1, F3-AC4, F3-AC5, F3-AC6, F3-AC9, F4-AC4, F5-AC3, F7-AC1, F7-AC2
 */
import { afterEach, describe, expect, it } from "vitest";
import { App } from "obsidian";
import type { PlanItem } from "artifacts/artifactTypes";
import type { CatalogRetagItem } from "catalog/CatalogService";
import { DEFAULT_ENTITY_TAGS } from "tags/entityTags";
import type { NoteTagOccurrences } from "tags/findTagOccurrences";
import type { OwnCollectionHit, StoryFileRetag, TagChangePlan } from "tags/planTagChange";
import { TagChangeModal, tagChangeDialog } from "tags/TagChangeModal";
import { sentenceCaseViolations, visibleStrings } from "../helpers/sentenceCase";

const FROM = DEFAULT_ENTITY_TAGS.character;

afterEach(() => {
	document.body.empty();
});

function note(path: string, child = false): NoteTagOccurrences {
	const tag = child ? `#${FROM}/villain` : `#${FROM}`;
	return { path, inline: [{ offset: 0, end: tag.length, tag, match: child ? "child" : "exact" }], inFrontmatter: false, child };
}

const notes = (n: number, children = 0): NoteTagOccurrences[] =>
	Array.from({ length: n }, (_, i) => note(`Notes/n${i}.md`, i >= n - children));

function storyFile(path: string, action: StoryFileRetag["action"] = "retag"): StoryFileRetag {
	return { id: path, path, action, item: {} as PlanItem };
}

const catalogItem = (path: string, action: CatalogRetagItem["action"] = "retag"): CatalogRetagItem => ({ viewId: path, path, action });

function plan(over: Partial<TagChangePlan> = {}): TagChangePlan {
	const ns = over.notes ?? [];
	return {
		kind: "character", from: FROM, to: "cast", notes: ns, noteCount: ns.length,
		childCount: ns.filter((n) => n.child).length, mergeCount: 0, storyFiles: [], catalog: [], ownCollections: [], ...over,
	};
}

/** E3a: 30 notes, 4 with a child tag, 3 story files, 1 collection from the repo. */
const E3A = (): TagChangePlan => plan({
	notes: notes(30, 4),
	storyFiles: [storyFile("00 Meta/FileClasses/fc-character.md"), storyFile("00 Meta/Templates/Character.md"), storyFile("00 Meta/Schema/character.md")],
	catalog: [catalogItem("Codex/Repo/Characters.base")],
});

function open(p: TagChangePlan) {
	const modal = new TagChangeModal(new App(), p);
	const choice = modal.choose();
	const el = modal.modalEl;
	const text = (sel: string): string[] => Array.from(el.querySelectorAll(sel), (e) => (e.textContent ?? "").replace(/\s+/g, " ").trim());
	const buttons = (): HTMLButtonElement[] => Array.from(el.querySelectorAll<HTMLButtonElement>(".sf-tag-foot button"));
	const button = (label: string): HTMLButtonElement => {
		const found = buttons().find((b) => b.textContent === label);
		if (found === undefined) throw new Error(`no button "${label}" in ${buttons().map((b) => b.textContent).join(", ")}`);
		return found;
	};
	/** The text of `sel` inside the `i`-th section (Notes, Also updated, Keeps). */
	const sec = (i: number, sel: string): string[] => {
		const box = el.querySelectorAll(".sf-tag-sec")[i];
		return box === undefined ? [] : Array.from(box.querySelectorAll(sel), (e) => (e.textContent ?? "").replace(/\s+/g, " ").trim());
	};
	return { modal, choice, el, text, sec, buttons, button };
}

describe("TagChangeModal — E3a rename with child tags", () => {
	it("is titled through setTitle with the kind", () => {
		const d = open(E3A());
		expect(d.modal.titleEl.textContent).toBe("Change the character tag");
	});

	it("shows the old tag struck, an arrow, then the new tag", () => {
		const d = open(E3A());
		expect(d.text(".sf-tag-chg")).toEqual([`${FROM}→cast`]);
		expect(d.text(".sf-tag-pill.sf-tag-old")).toEqual([FROM]);
		expect(d.text(".sf-tag-pill:not(.sf-tag-old)")).toEqual(["cast"]);
	});

	it("counts the notes and the child tags, with an example, then the fine print", () => {
		const d = open(E3A());
		const notesSec = d.el.querySelectorAll(".sf-tag-sec")[0]!;
		expect(notesSec.querySelector("h5")?.textContent).toBe("Notes");
		expect(d.sec(0, ".sf-tag-line")).toEqual([
			`30 notes carry #${FROM}.`,
			`4 of them use a child tag, such as #${FROM}/villain → #cast/villain.`,
		]);
		expect(notesSec.querySelector(".sf-tag-line .sf-tag-n")?.textContent).toBe("30 notes");
		expect(notesSec.querySelector(".sf-tag-line.sf-tag-sub")).not.toBeNull();
		expect(notesSec.querySelector(".sf-tag-fine")?.textContent).toBe(
			`Renaming changes the tags Property and inline #tags. Tags in code, links and URLs are left alone, and so are tags that only start the same, like #${FROM}s.`,
		);
		expect(notesSec.querySelector(".sf-tag-fine code")?.textContent).toBe("tags");
	});

	it("lists what else follows with either choice, as counts with a Show toggle, collapsed (D4)", () => {
		const d = open(E3A());
		const also = d.el.querySelectorAll(".sf-tag-sec")[1]!;
		expect(also.querySelector("h5")?.textContent).toBe("Also updated, with either choice");
		const lines = Array.from(also.querySelectorAll(":scope > .sf-tag-line"), (l) => l.textContent);
		expect(lines).toEqual(["3 story files Show", "1 collection from the repo Show"]);
		for (const toggle of Array.from(also.querySelectorAll<HTMLButtonElement>("button.sf-tag-tog"))) {
			expect(toggle.getAttribute("aria-expanded")).toBe("false");
			const list = d.el.querySelector(`#${toggle.getAttribute("aria-controls")}`) as HTMLElement;
			expect(list.hidden).toBe(true);
		}
	});

	it("Show expands the list in place: story files as paths, collections by name; Hide collapses it", () => {
		const d = open(E3A());
		const [files, cols] = Array.from(d.el.querySelectorAll<HTMLButtonElement>("button.sf-tag-tog"));
		files!.click();
		const list = d.el.querySelector(`#${files!.getAttribute("aria-controls")}`) as HTMLElement;
		expect(files!.getAttribute("aria-expanded")).toBe("true");
		expect(files!.textContent).toBe("Hide");
		expect(list.hidden).toBe(false);
		expect(Array.from(list.querySelectorAll("li code"), (c) => c.textContent)).toEqual([
			"00 Meta/FileClasses/fc-character.md", "00 Meta/Templates/Character.md", "00 Meta/Schema/character.md",
		]);
		cols!.click();
		const colList = d.el.querySelector(`#${cols!.getAttribute("aria-controls")}`) as HTMLElement;
		expect(Array.from(colList.querySelectorAll("li"), (c) => c.textContent)).toEqual(["Characters"]);
		files!.click();
		expect(list.hidden).toBe(true);
		expect(files!.getAttribute("aria-expanded")).toBe("false");
		expect(files!.textContent).toBe("Show");
	});

	it("ends with the undo line and the buttons Cancel, Only change the setting, Rename in 30 notes (primary last)", () => {
		const d = open(E3A());
		expect(d.text(".sf-tag-body > .sf-tag-fine")).toEqual(["You can undo all of this in one step."]);
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Only change the setting", "Rename in 30 notes"]);
		expect(d.buttons().map((b) => b.classList.contains("mod-cta"))).toEqual([false, false, true]);
		expect(d.buttons().every((b) => b.type === "button")).toBe(true);
	});

	it("remaining (Rename them…, D2): no Only change the setting, the setting already uses the new tag", () => {
		const d = open(plan({ notes: notes(3), remaining: true }));
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Rename in 3 notes"]);
	});

	it("puts the first focus on Cancel, so an accidental Enter writes nothing", () => {
		const d = open(E3A());
		expect(document.activeElement).toBe(d.button("Cancel"));
	});

	it("one note: singular counts", () => {
		const d = open(plan({ notes: notes(1), storyFiles: [storyFile("a.md")] }));
		expect(d.sec(0, ".sf-tag-line")).toEqual([`1 note carries #${FROM}.`]);
		expect(d.sec(1, ":scope > .sf-tag-line")).toEqual(["1 story file Show"]);
		expect(d.button("Rename in 1 note").classList.contains("mod-cta")).toBe(true);
	});

	it("no child tag: no child line and no fine print (E3b, E3d)", () => {
		const d = open(plan({ notes: notes(3), storyFiles: [storyFile("a.md")] }));
		expect(d.el.querySelector(".sf-tag-sub")).toBeNull();
		expect(d.el.querySelector(".sf-tag-sec .sf-tag-fine")).toBeNull();
	});

	it("a child tag only in frontmatter: the child line without an example", () => {
		const fmChild: NoteTagOccurrences = { path: "a.md", inline: [], inFrontmatter: true, child: true };
		const d = open(plan({ notes: [fmChild] }));
		expect(d.text(".sf-tag-sub")).toEqual(["1 of them uses a child tag."]);
	});

	it("only story files or only catalog installs: just that line", () => {
		const d = open(plan({ notes: notes(2), catalog: [catalogItem("C/x.base"), catalogItem("C/y.md")] }));
		expect(d.sec(1, ":scope > .sf-tag-line")).toEqual(["2 collections from the repo Show"]);
	});

	it("the visible text is sentence case", () => {
		const d = open(E3A());
		const strings = visibleStrings(d.modal.modalEl);
		expect(strings).toContain("Change the character tag");
		for (const s of strings) expect(sentenceCaseViolations(s, [FROM, "cast"]), s).toEqual([]);
	});
});

describe("TagChangeModal — sentence case in every state", () => {
	const own: OwnCollectionHit[] = [{ viewId: "v", name: "mine", path: "Codex/mine.md", engine: "dataviewjs" }];
	const keeps = (): TagChangePlan => plan({
		notes: notes(3), mergeCount: 2, storyFiles: [storyFile("a.md", "skip-edited")], catalog: [catalogItem("C/x.base", "skip-edited")], ownCollections: own,
	});

	it.each([
		["E3b/E3d", keeps],
		["E3c", () => plan({ storyFiles: [storyFile("a.md")] })],
	])("%s", (_name, make) => {
		const d = open(make());
		for (const s of visibleStrings(d.modal.modalEl)) expect(sentenceCaseViolations(s, [FROM, "cast"]), s).toEqual([]);
	});

	it("E4", async () => {
		const d = open(E3A());
		d.button("Rename in 30 notes").click();
		await d.choice;
		d.modal.showProgress(10, 30);
		for (const s of visibleStrings(d.modal.modalEl)) expect(sentenceCaseViolations(s, [FROM, "cast"]), s).toEqual([]);
	});
});

describe("TagChangeModal — E3b merge", () => {
	it("an amber line says the rename merges into the existing tag", () => {
		const d = open(plan({ notes: notes(30), mergeCount: 6, storyFiles: [storyFile("a.md")], to: "people" }));
		const merge = d.el.querySelector(".sf-tag-sec .sf-tag-merge")!;
		expect(merge.textContent).toBe(
			`6 notes already carry #people. Renaming merges #${FROM} into #people; afterwards Story Forge cannot tell the two groups apart.`,
		);
		expect(merge.querySelector("b")?.textContent).toBe("6 notes already carry #people.");
	});

	it("one note already carrying it: singular", () => {
		const d = open(plan({ notes: notes(2), mergeCount: 1 }));
		expect(d.el.querySelector(".sf-tag-merge b")?.textContent).toBe("1 note already carries #cast.");
	});

	it("no merge: no amber line", () => {
		expect(open(E3A()).el.querySelector(".sf-tag-merge")).toBeNull();
	});
});

describe("TagChangeModal — E3c no note carries the old tag", () => {
	const E3C = (): TagChangePlan => plan({ kind: "plotline", from: DEFAULT_ENTITY_TAGS.plotline, to: "arc", storyFiles: [storyFile("a.md"), storyFile("b.md")] });

	it("says so, heads the section Also updated, and has no undo line", () => {
		const d = open(E3C());
		expect(d.modal.titleEl.textContent).toBe("Change the plotline tag");
		expect(d.sec(0, ".sf-tag-line")).toEqual([`No note carries #${DEFAULT_ENTITY_TAGS.plotline}.`]);
		expect(d.text(".sf-tag-sec h5")).toEqual(["Notes", "Also updated"]);
		expect(d.sec(1, ":scope > .sf-tag-line")).toEqual(["2 story files Show"]);
		expect(d.el.querySelector(".sf-tag-body > .sf-tag-fine")).toBeNull();
	});

	it("has one primary, Change the tag, and no rename choice (PRD F3-AC5)", async () => {
		const d = open(E3C());
		expect(d.buttons().map((b) => b.textContent)).toEqual(["Cancel", "Change the tag"]);
		d.button("Change the tag").click();
		await expect(d.choice).resolves.toBe("setting-only");
	});
});

describe("TagChangeModal — E3d things that keep the old tag", () => {
	const OWN: OwnCollectionHit[] = [
		{ viewId: "v1", name: "My villains", path: "Codex/My villains.base", engine: "bases" },
		{ viewId: "v2", name: "Cast list", path: "Codex/Cast list.md", engine: "dataview-dql" },
	];
	const E3D = (over: Partial<TagChangePlan> = {}): TagChangePlan => plan({
		notes: notes(30),
		storyFiles: [storyFile("s1.md"), storyFile("00 Meta/FileClasses/fc-scene.md", "skip-edited"), storyFile("s2.md")],
		catalog: [catalogItem("Codex/Repo/All characters.base"), catalogItem("Codex/Repo/Characters by role.base", "skip-edited")],
		ownCollections: OWN,
		...over,
	});

	it("Also updated counts only what is rewritten", () => {
		const d = open(E3D());
		expect(d.sec(1, ":scope > .sf-tag-line")).toEqual(["2 story files Show", "1 collection from the repo Show"]);
	});

	it("a Keeps section lists the edited files and collections, then your own collections, open by default (D4)", () => {
		const d = open(E3D());
		const keeps = d.el.querySelectorAll(".sf-tag-sec")[2]!;
		expect(keeps.querySelector("h5")?.textContent).toBe(`Keeps #${FROM}`);
		expect(Array.from(keeps.querySelectorAll(".sf-tag-keep"), (e) => e.textContent)).toEqual([
			"You edited these, so Story Forge leaves them as they are:",
			"Your own collections that still select the old tag; edit them yourself:",
		]);
		const [edited, own] = Array.from(keeps.querySelectorAll<HTMLElement>("ul.sf-tag-list"));
		expect(Array.from(edited!.querySelectorAll("li"), (li) => li.textContent)).toEqual([
			"00 Meta/FileClasses/fc-scene.md", "Characters by role (from the repo)",
		]);
		expect(edited!.querySelector("li code")?.textContent).toBe("00 Meta/FileClasses/fc-scene.md");
		expect(Array.from(own!.querySelectorAll("li"), (li) => li.textContent)).toEqual([
			"My villains · Codex/My villains.base", "Cast list · Codex/Cast list.md (Dataview)",
		]);
		expect(own!.querySelector("li .sf-tag-fine")?.textContent).toBe(" · Codex/My villains.base");
		expect(edited!.hidden).toBe(false);
		expect(own!.hidden).toBe(false);
	});

	it.each([
		["an edited story file", "00 Meta/FileClasses/fc-scene.md"],
		["an edited catalog install", "Codex/Repo/Characters by role.base"],
		["an own collection", "Codex/Cast list.md"],
	])("%s is a button that cancels the dialog and opens its file (E3d note)", async (_what, path) => {
		const app = new App();
		const modal = new TagChangeModal(app, E3D());
		const choice = modal.choose();
		const keeps = modal.modalEl.querySelectorAll(".sf-tag-sec")[2]!;
		const opens = Array.from(keeps.querySelectorAll<HTMLButtonElement>("li > button.sf-tag-open"));
		// Named by their visible text (WCAG label in name): no aria-label replaces it.
		expect(opens.map((b) => b.getAttribute("aria-label"))).toEqual([null, null, null, null]);
		const paths = ["00 Meta/FileClasses/fc-scene.md", "Codex/Repo/Characters by role.base", "Codex/My villains.base", "Codex/Cast list.md"];
		opens[paths.indexOf(path)]!.click();
		await expect(choice).resolves.toBeNull();
		expect(modal.modalEl.isConnected).toBe(false);
		expect(app.workspace.openLinkText).toHaveBeenCalledTimes(1);
		expect(app.workspace.openLinkText).toHaveBeenCalledWith(path, "", false);
	});

	it("a DataviewJS collection is labelled as such", () => {
		const d = open(E3D({ ownCollections: [{ viewId: "v", name: "Js", path: "Codex/js.md", engine: "dataviewjs" }] }));
		expect(d.sec(2, "ul.sf-tag-list:last-of-type li")).toEqual(["Js · Codex/js.md (DataviewJS)"]);
	});

	it("with no own collections the second paragraph is absent (PRD F7-AC2)", () => {
		const d = open(E3D({ ownCollections: [] }));
		expect(d.text(".sf-tag-keep")).toEqual(["You edited these, so Story Forge leaves them as they are:"]);
		expect(d.el.querySelectorAll(".sf-tag-sec")[2]!.querySelectorAll("ul").length).toBe(1);
	});

	it("with only own collections the first paragraph is absent", () => {
		const d = open(plan({ notes: notes(2), ownCollections: OWN }));
		expect(d.text(".sf-tag-keep")).toEqual(["Your own collections that still select the old tag; edit them yourself:"]);
	});

	it("with neither, the whole Keeps section is absent", () => {
		const d = open(E3A());
		expect(d.text(".sf-tag-sec h5")).toEqual(["Notes", "Also updated, with either choice"]);
	});

	it("with nothing rewritten, no Also updated section", () => {
		const d = open(plan({ notes: notes(2), ownCollections: OWN }));
		expect(d.text(".sf-tag-sec h5")).toEqual(["Notes", `Keeps #${FROM}`]);
	});
});

describe("TagChangeModal — cancel (PRD F3-AC4)", () => {
	it("Cancel resolves null and closes", async () => {
		const d = open(E3A());
		d.button("Cancel").click();
		await expect(d.choice).resolves.toBeNull();
		expect(d.el.isConnected).toBe(false);
	});

	it("✕ resolves null and closes", async () => {
		const d = open(E3A());
		d.modal._closeButtonEl.click();
		await expect(d.choice).resolves.toBeNull();
		expect(d.el.isConnected).toBe(false);
	});

	it("Escape (Obsidian calls close()) resolves null", async () => {
		const d = open(E3A());
		d.modal.close();
		await expect(d.choice).resolves.toBeNull();
	});

	it.each([
		["Rename in 30 notes", "rename"],
		["Only change the setting", "setting-only"],
	] as const)("%s resolves %s and keeps the dialog open", async (label, choice) => {
		const d = open(E3A());
		d.button(label).click();
		await expect(d.choice).resolves.toBe(choice);
		expect(d.el.isConnected).toBe(true);
	});
});

describe("TagChangeModal — E4 applying", () => {
	async function applying(p: TagChangePlan = E3A(), label = "Rename in 30 notes") {
		const d = open(p);
		d.button(label).click();
		await d.choice;
		return d;
	}

	it("replaces the body with the tag change, the steps in order, the bar and the keep-open line; no buttons", async () => {
		const d = await applying();
		expect(d.modal.titleEl.textContent).toBe("Change the character tag");
		expect(d.text(".sf-tag-chg")).toEqual([`${FROM}→cast`]);
		expect(d.text(".sf-tag-steps li")).toEqual(["Setting saved", "3 story files and 1 collection updated", "Renaming notes: 0 of 30"]);
		expect(d.text(".sf-tag-body > .sf-tag-fine")).toEqual(["Keep Obsidian open until this finishes."]);
		expect(d.el.querySelectorAll("button").length).toBe(0);
		expect(d.el.querySelector(".sf-tag-sec")).toBeNull();
	});

	it("the progress bar and steps follow progress(done, total)", async () => {
		const d = await applying();
		const bar = d.el.querySelector<HTMLElement>(".sf-tag-prog")!;
		expect(bar.getAttribute("role")).toBe("progressbar");
		expect(bar.getAttribute("aria-valuemin")).toBe("0");
		const states = (): string[] => Array.from(d.el.querySelectorAll(".sf-tag-steps li"), (li) => li.className.replace("sf-tag-step", "").trim());
		expect(states()).toEqual(["is-now", "", ""]);
		d.modal.showProgress(12, 30);
		expect(d.text(".sf-tag-steps li")[2]).toBe("Renaming notes: 12 of 30");
		expect(states()).toEqual(["is-done", "is-done", "is-now"]);
		expect(bar.getAttribute("aria-valuemax")).toBe("30");
		expect(bar.getAttribute("aria-valuenow")).toBe("12");
		expect(bar.querySelector<HTMLElement>(".sf-tag-bar")!.style.getPropertyValue("--sf-tag-progress")).toBe("40%");
	});

	it("progress with no notes at all reads as full", async () => {
		const d = await applying();
		d.modal.showProgress(0, 0);
		expect(d.el.querySelector<HTMLElement>(".sf-tag-bar")!.style.getPropertyValue("--sf-tag-progress")).toBe("100%");
	});

	it("setting-only: no renaming step and no bar", async () => {
		const d = await applying(E3A(), "Only change the setting");
		expect(d.text(".sf-tag-steps li")).toEqual(["Setting saved", "3 story files and 1 collection updated"]);
		expect(d.el.querySelector(".sf-tag-prog")).toBeNull();
	});

	it("remaining (Rename them…, D2): no Setting saved step, the setting is already in force", async () => {
		const d = await applying(plan({ notes: notes(2), remaining: true, storyFiles: [storyFile("a.md")] }), "Rename in 2 notes");
		expect(d.text(".sf-tag-steps li")).toEqual(["1 story file updated", "Renaming notes: 0 of 2"]);
		expect(d.el.querySelector(".sf-tag-steps li")?.classList.contains("is-now")).toBe(true);
	});

	it("nothing rewritten: no story files step", async () => {
		const d = await applying(plan({ notes: notes(2), ownCollections: [{ viewId: "v", name: "x", path: "x.md", engine: "bases" }] }), "Rename in 2 notes");
		expect(d.text(".sf-tag-steps li")).toEqual(["Setting saved", "Renaming notes: 0 of 2"]);
	});

	it("only catalog installs rewritten: the step names only them", async () => {
		const d = await applying(plan({ notes: notes(2), catalog: [catalogItem("a.base")] }), "Rename in 2 notes");
		expect(d.text(".sf-tag-steps li")[1]).toBe("1 collection updated");
	});

	it("Escape and ✕ do nothing while applying, and the ✕ is hidden (D3)", async () => {
		const d = await applying();
		d.modal.close();
		d.modal._closeButtonEl.click();
		expect(d.el.isConnected).toBe(true);
		expect(d.el.classList.contains("sf-tag-applying")).toBe(true);
	});

	it("finish() closes the dialog", async () => {
		const d = await applying();
		d.modal.finish();
		expect(d.el.isConnected).toBe(false);
	});

	it("setting-only reports no progress, so finish() marks every step done (E4)", async () => {
		const d = await applying(E3A(), "Only change the setting");
		const steps = Array.from(d.el.querySelectorAll(".sf-tag-steps li"));
		d.modal.finish();
		expect(steps.map((li) => li.className.replace("sf-tag-step", "").trim())).toEqual(["is-done", "is-done"]);
	});
});

describe("tagChangeDialog — the service's confirm seam", () => {
	it("a choice comes with the dialog's progress and a settle that closes it", async () => {
		const confirm = tagChangeDialog(new App());
		const answer = confirm(E3A(), "entity-tags");
		const primary = Array.from(document.body.querySelectorAll<HTMLButtonElement>(".sf-tag-foot button")).at(-1)!;
		primary.click();
		const got = await answer;
		expect(got).toMatchObject({ choice: "rename" });
		if (got === null || typeof got === "string") throw new Error("expected a confirmation");
		got.progress?.(10, 30);
		expect(document.body.querySelector(".sf-tag-steps li:last-child")?.textContent).toBe("Renaming notes: 10 of 30");
		got.settle?.();
		expect(document.body.querySelector(".sf-tag-modal")).toBeNull();
	});

	it("cancel resolves null", async () => {
		const confirm = tagChangeDialog(new App());
		const answer = confirm(E3A(), "entity-tags");
		document.body.querySelector<HTMLButtonElement>(".sf-tag-foot button")!.click();
		await expect(answer).resolves.toBeNull();
	});
});

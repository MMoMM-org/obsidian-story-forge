/**
 * Spec 011 T9.3, end to end in real Obsidian, on a COPY of test/StoryForge:
 * refusals → rename Character to `cast` → Workbench, Anvil Codex, editor and "Characters by role"
 * still show the characters → notes and child tags renamed, code blocks byte-identical → undo
 * restores the vault byte for byte except the note edited in between, which the notice names →
 * redo → a setting-only change shows the "still carry" count.
 *
 * One launch; the steps run in order on the same vault (a journey: each builds on the one before).
 *
 *   npm run build && npm run test:live
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bodyOf, codeBlocks, describeDiff, diffSnapshots, readVaultText, snapshotVault, type Snapshot } from "./disk";
import { NEW_CHARACTER_TAG, OLD_CHARACTER_TAG, PLAIN_CHARACTER_PATH, QUERY_NOTE_PATH, STORY_FILE_FOLDERS, VILLAIN_PATH, villainNote } from "./fixtures";
import {
	appendToNote, baseViewText, changeTag, choose, codexCardNames, commitTag, editorFieldNames, inspectCard,
	openCodex, openNote, openScope, openWorkbench, SEL, untilApplied, untilCarry, untilDialog, untilRefusal, untilSavedTag,
	workbenchSections, type Kind,
} from "./flows";
import { launch, type Session } from "./harness";
import { liveContext } from "./liveContext";
import { lit, pressEscape, snippet } from "./page";
import { CATALOG_PATH, setUpWorld, worldSpec, type World } from "./world";

const { cfg, skip } = liveContext();
const WORLD: World = { storyFiles: true, catalog: true };
const JONAS = "30 Canon/31 Characters/Jonas Kell.md";

let s: Session;
let start: Snapshot;
/** Character notes (exact tag or a child of it), Story Forge's own files left out. */
let characters: string[] = [];

const isManaged = (p: string): boolean => p === CATALOG_PATH || STORY_FILE_FOLDERS.some((f) => p.startsWith(`${f}/`));

/** Notes whose cached tags are `tag` or a child of it, any case, managed files left out. */
async function carrying(tag: string): Promise<string[]> {
	const all = await s.driver.eval<string[]>(`(() => {
const want = ${lit(tag.toLowerCase())};
const norm = (t) => String(t).replace(/^#/, "").toLowerCase();
const hit = (t) => norm(t) === want || norm(t).startsWith(want + "/");
return app.vault.getMarkdownFiles().filter((f) => {
	const c = app.metadataCache.getFileCache(f);
	const fm = c?.frontmatter?.tags ?? c?.frontmatter?.tag;
	const fmTags = Array.isArray(fm) ? fm : typeof fm === "string" ? fm.split(/[,\\\\s]+/) : [];
	return [...fmTags, ...(c?.tags ?? []).map((t) => t.tag)].some(hit);
}).map((f) => f.path).sort();
})()`);
	return all.filter((p) => !isManaged(p));
}

async function untilCarrying(tag: string, accept: (paths: string[]) => boolean, what: string): Promise<string[]> {
	const end = Date.now() + 20_000;
	let last: string[] = [];
	while (Date.now() < end) {
		last = await carrying(tag);
		if (accept(last)) return last;
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new Error(`timed out waiting for ${what}; notes carrying #${tag}: ${JSON.stringify(last)}`);
}

async function untilDiff(accept: (changed: readonly string[]) => boolean, what: string): Promise<string> {
	const end = Date.now() + 30_000;
	let text = "";
	while (Date.now() < end) {
		const d = diffSnapshots(start, snapshotVault(s.vaultDir));
		text = describeDiff(d);
		if (d.added.length === 0 && d.removed.length === 0 && accept(d.changed)) return text;
		await new Promise((r) => setTimeout(r, 300));
	}
	throw new Error(`timed out waiting for ${what}; vault vs. before the rename:\n${text}\n${firstDifferences()}`);
}

/** Each changed note's first differing line, before and now, so a failure shows what changed. */
function firstDifferences(): string {
	const now = snapshotVault(s.vaultDir);
	return diffSnapshots(start, now).changed.map((p) => {
		const a = (start.get(p)?.toString("utf8") ?? "").split("\n");
		const b = (now.get(p)?.toString("utf8") ?? "").split("\n");
		const i = a.findIndex((line, n) => line !== b[n]);
		const at = i === -1 ? a.length : i;
		return `${p} line ${at + 1}:\n  before: ${JSON.stringify(a[at])}\n  now:    ${JSON.stringify(b[at])}`;
	}).join("\n");
}

async function refuse(kind: Kind, value: string): Promise<string> {
	await s.driver.type(SEL.field(kind), value, "enter");
	return untilRefusal(s.driver, kind);
}

describe.skipIf(skip !== null)("spec 011 T9.3: change the Character tag in the test vault", () => {
	beforeAll(async () => {
		s = await launch(cfg, worldSpec(WORLD, cfg.vaultSource), "tag change e2e");
		await setUpWorld(s.driver, WORLD);
		start = snapshotVault(s.vaultDir);
		characters = await carrying(OLD_CHARACTER_TAG);
		s.log.line(`[live] character notes before the rename: ${characters.join(", ")}`);
	}, 300_000);

	afterAll(async () => { await s?.close(); }, 60_000);

	it("refuses an invalid and a taken tag inline, opening no dialog and writing nothing", async () => {
		await openScope(s.driver);
		expect(await refuse("character", "my scenes")).toBe("A tag cannot contain spaces. Use - or _ instead, or / for nesting.");
		expect(await refuse("character", "canon/location")).toBe("Location already uses canon/location. Each type needs its own tag.");
		expect(await s.driver.run<boolean>(`return !!__find(${lit(SEL.dialog)});`)).toBe(false);
		await s.driver.eval(pressEscape());
		await s.driver.until<string>(snippet(`return __find(${lit(SEL.field("character"))})?.value ?? "";`), (v) => v === OLD_CHARACTER_TAG, "Escape to put the saved tag back");
		expect(await s.driver.run<string>(`return __all(${lit(SEL.refusal("character"))}).map(__text).join("");`)).toBe("");
		await untilSavedTag(s.driver, "character", undefined);
		expect(describeDiff(diffSnapshots(start, snapshotVault(s.vaultDir)))).toBe("(no differences)");
	});

	it("Cancel writes nothing and the field shows the tag in force again", async () => {
		await commitTag(s.driver, "character", NEW_CHARACTER_TAG);
		await untilDialog(s.driver);
		await choose(s.driver, "Cancel");
		await s.driver.untilGone(SEL.dialog);
		await s.driver.until<string>(snippet(`return __find(${lit(SEL.field("character"))})?.value ?? "";`), (v) => v === OLD_CHARACTER_TAG, "the field to show the tag in force after Cancel");
		await untilSavedTag(s.driver, "character", undefined);
		expect(describeDiff(diffSnapshots(start, snapshotVault(s.vaultDir)))).toBe("(no differences)");
		await s.driver.closeAll();
	}, 60_000);

	it("opens the dialog with the counts and renames every character note on confirm", async () => {
		expect(characters).toContain(VILLAIN_PATH);
		expect(characters).toContain(PLAIN_CHARACTER_PATH);
		await commitTag(s.driver, "character", NEW_CHARACTER_TAG);
		const dialog = await untilDialog(s.driver);
		expect(dialog.lines).toContain(`${characters.length} notes carry #${OLD_CHARACTER_TAG}.`);
		expect(dialog.lines.some((l) => l.includes("collection from the repo"))).toBe(true);
		await choose(s.driver, "Rename in");
		const notice = await untilApplied(s.driver, "character", NEW_CHARACTER_TAG);
		expect(notice).toContain(`${characters.length} notes renamed`);
		await untilSavedTag(s.driver, "character", NEW_CHARACTER_TAG);
		await untilCarrying(OLD_CHARACTER_TAG, (p) => p.length === 0, "no note to carry the old tag");
		expect(await untilCarrying(NEW_CHARACTER_TAG, (p) => p.length === characters.length, "every character note to carry #cast"))
			.toEqual(characters);
		await s.driver.closeAll();
	}, 180_000);

	it("renames child tags in the tags Property and inline, and leaves code, links and look-alikes byte-identical", () => {
		const villain = readVaultText(s.vaultDir, VILLAIN_PATH);
		const original = start.get(VILLAIN_PATH)?.toString("utf8") ?? "";
		expect(bodyOf(villain)).toBe(bodyOf(villainNote(NEW_CHARACTER_TAG)));
		expect(codeBlocks(villain)).toEqual(codeBlocks(original));
		expect(villain).toMatch(/^tags:\n {2}- cast\n {2}- cast\/villain$/m);
		expect(villain).toContain("#canon/characters");
		expect(villain).toContain("`#canon/character`");
		expect(villain).toContain("https://example.com/#canon/character");
		expect(readVaultText(s.vaultDir, QUERY_NOTE_PATH)).toBe(start.get(QUERY_NOTE_PATH)?.toString("utf8"));
	});

	it("rewrites the unedited story files and the repo collection to the new tag", () => {
		expect(readVaultText(s.vaultDir, "00 Meta/FileClasses/fc-character.md")).toMatch(/^\s+- cast$/m);
		expect(readVaultText(s.vaultDir, CATALOG_PATH)).toContain('file.hasTag("cast")');
	});

	it("the Workbench, the Anvil Codex and the editor still show the characters with their FileClass fields", async () => {
		await openNote(s.driver, PLAIN_CHARACTER_PATH);
		await openWorkbench(s.driver);
		const wb = await workbenchSectionsUntil("Characters");
		expect(wb["Characters"]).toContain("Jonas Kell");
		await openCodex(s.driver, "character");
		const names = await codexNamesUntil((n) => n.includes("Mara Stoneway") && n.includes("Live Villain"));
		expect(names.length).toBe(characters.length);
		await inspectCard(s.driver, PLAIN_CHARACTER_PATH);
		const fields = await editorFieldNames(s.driver);
		expect(fields).toEqual(expect.arrayContaining(["role", "status", "occupation"]));
	}, 120_000);

	it('the "Characters by role" collection lists them', async () => {
		const text = await baseViewText(s.driver, CATALOG_PATH, (t) => t.includes("Mara Stoneway") && t.includes("Live Villain"));
		expect(text).toContain("Mara Stoneway");
		expect(text).toContain("Live Villain");
	}, 60_000);

	it("undo restores the vault byte for byte, except a note edited in between, which it names", async () => {
		await s.driver.closeAll();
		await appendToNote(s.driver, JONAS, "\nEdited after the rename.\n");
		await s.driver.command("story-forge:undo-last-change");
		const notice = await s.driver.untilNotice("Undid: change the character tag to #cast", 60_000);
		expect(notice).toContain("1 note left as it is because it changed since the rename: Jonas Kell");
		await untilSavedTag(s.driver, "character", undefined);
		const diff = await untilDiff((c) => c.length === 1 && c[0] === JONAS, "only Jonas Kell to differ");
		expect(diff).toBe(`changed ${JONAS}`);
	}, 120_000);

	it("redo applies the rename again, without the note that left the step", async () => {
		await s.driver.dismissNotices();
		// Undo left Jonas Kell as it was (edited after the rename, still on #cast): redo must not touch it.
		const jonas = readVaultText(s.vaultDir, JONAS);
		await s.driver.command("story-forge:redo-last-change");
		await s.driver.untilNotice("Redid:", 60_000);
		await untilSavedTag(s.driver, "character", NEW_CHARACTER_TAG);
		const others = characters.filter((p) => p !== JONAS);
		await untilCarrying(NEW_CHARACTER_TAG, (p) => others.every((o) => p.includes(o)), "every other character note to carry #cast again");
		expect(readVaultText(s.vaultDir, JONAS)).toBe(jonas);
		await s.driver.closeAll();
	}, 120_000);

	it('a setting-only change renames no note and shows the "still carry" count', async () => {
		const locations = await carrying("canon/location");
		expect(locations.length).toBeGreaterThan(0);
		const before = snapshotVault(s.vaultDir);
		const { notice } = await changeTag(s.driver, "location", "places", "Only change the setting");
		const n = locations.length;
		expect(notice).toContain(`No note was changed; ${n} ${n === 1 ? "note still carries" : "notes still carry"} #canon/location`);
		await untilSavedTag(s.driver, "location", "places");
		const written = diffSnapshots(before, snapshotVault(s.vaultDir));
		expect(written.changed.filter((p) => !isManaged(p))).toEqual([]);
		await openScope(s.driver);
		const carry = await untilCarry(s.driver, "location", "still carry");
		expect(carry).toBe(`${n} ${n === 1 ? "note still carries" : "notes still carry"} #canon/location and ${n === 1 ? "is" : "are"} no longer tracked as ${n === 1 ? "a location" : "locations"}. Rename them…`);
	}, 120_000);
});

async function workbenchSectionsUntil(label: string): Promise<Record<string, string[]>> {
	const end = Date.now() + 15_000;
	let last: Record<string, string[]> = {};
	while (Date.now() < end) {
		last = await workbenchSections(s.driver);
		if ((last[label]?.length ?? 0) > 0) return last;
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new Error(`the Workbench shows no ${label} section: ${JSON.stringify(last)}`);
}

async function codexNamesUntil(accept: (names: string[]) => boolean): Promise<string[]> {
	const end = Date.now() + 15_000;
	let last: string[] = [];
	while (Date.now() < end) {
		last = await codexCardNames(s.driver);
		if (accept(last)) return last;
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new Error(`the Codex Characters grid shows ${JSON.stringify(last)}`);
}

describe.skipIf(skip === null)("spec 011 T9.3 live", () => {
	it.skip(skip ?? "", () => undefined);
});

/**
 * One screenshot scenario per state of spec 011's signed-off mockups (E1a–E6b), and the states
 * that cannot be reached live, each with a reason (live-testing.md §6, spec 011 T9.3).
 *
 * Each scenario launches on its own temp vault (`world`), is prepared once, then for every
 * variant (device × theme) is entered, checked in the DOM — the data mix included, so a wrong
 * mix fails instead of being captured — captured, and left. States that a capture consumes
 * (a timed notice, a running rename) re-create themselves in `enter`.
 *
 * `test/live-unit/screenScenarios.test.ts` checks that SCENARIOS plus UNREACHABLE cover the
 * mockup exactly.
 */
import type { Driver } from "./driver";
import { PAUSE } from "./driver";
import { NEW_CHARACTER_TAG, VILLAIN_PATH } from "./fixtures";
import {
	appendToNote, changeTag, choose, codexCardNames, commitTag, editField, expandLists, fieldValue, inspectCard,
	openCodex, openScope, SEL, untilCarry, untilDialog, untilRefusal, untilSavedTag, type Kind,
} from "./flows";
import type { Variant } from "./mockups";
import { focusInfo, lit, snippet, textsOf } from "./page";
import type { World } from "./world";

export interface ScreenScenario {
	/** The acceptance criteria / mockup refs the state shows. */
	readonly refs: readonly string[];
	readonly world: World;
	/** What the state is about: the capture window is the one holding it, and it is measured. */
	readonly subject: string;
	readonly variants?: readonly Variant[];
	readonly fit?: "content" | "none";
	prepare?(d: Driver): Promise<void>;
	/** Bring the state on screen and check it; the variant's theme and device are applied. */
	enter(d: Driver): Promise<void>;
	/** Leave the state for the next variant. Default: close everything. */
	leave?(d: Driver): Promise<void>;
	/** Checked right after the capture (a transient state must still be on screen). */
	after?(d: Driver): Promise<void>;
}

function check(ok: boolean, msg: string): void {
	if (!ok) throw new Error(msg);
}

const NARROW_DARK: readonly Variant[] = [{ device: "narrow", theme: "dark" }];
const PEOPLE = "people";
/** A Story Forge notice (completion, undo, blocked): the capture window is the main one. */
const SF_NOTICE = ".notice:has(.sf-undo-notice-head)";

// --- shared steps -------------------------------------------------------------------------

async function closeSettingsOnly(d: Driver): Promise<void> {
	await d.closeSettings();
	await PAUSE(200);
}

async function cancelDialog(d: Driver): Promise<void> {
	await choose(d, "Cancel");
	await d.untilGone(SEL.dialog);
	await d.closeAll();
}

/** E1b's row: the still-carry line, the reset icon and "Default: …" on the overridden row. */
async function enterOverriddenRow(d: Driver): Promise<void> {
	await openScope(d);
	const carry = await untilCarry(d, "character", "still carry #canon/character");
	check(/^\d+ notes? still carr(y|ies) #canon\/character and (is|are) no longer tracked as characters?\. Rename them…$/.test(carry), `E1b still-carry line reads "${carry}"`);
	const row = await d.run<{ reset: boolean; desc: string }>(`
const row = __find(${JSON.stringify(SEL.row("character"))});
return { reset: !!row?.querySelector('[aria-label="Restore the default tag"]'), desc: __text(row?.querySelector(".setting-item-description")) };`);
	check(row.reset, "E1b: the overridden Character row has no Restore the default tag icon");
	check(row.desc.includes("Default: canon/character"), `E1b: Character description reads "${row.desc}"`);
	check((await fieldValue(d, "character")) === PEOPLE, "E1b: the Character field does not show people");
	await checkNarrowFieldsFillRows(d);
}

/**
 * Narrow group (phone, 400 px): each tag field spans its row, only the reset icon beside it
 * (user decision 2026-12-02 after live run 6, amending E1e's 150 px: "manuscript/scen…" was cut).
 */
async function checkNarrowFieldsFillRows(d: Driver): Promise<void> {
	const short = await d.run<string[] | null>(`
const group = __find(${JSON.stringify(SEL.group)});
if (!group || group.clientWidth > 440) return null;
return __all(".sf-et-row").filter(__visible).flatMap((row) => {
	const input = row.querySelector('input[type="text"]'); if (!input) return [];
	const cs = getComputedStyle(row);
	const left = row.getBoundingClientRect().left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
	const right = row.getBoundingClientRect().right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
	const reset = row.querySelector('[aria-label="Restore the default tag"]');
	const room = right - left - (reset && __visible(reset) ? reset.getBoundingClientRect().width + 16 : 0);
	const w = input.getBoundingClientRect().width;
	return w >= room - 4 ? [] : [input.getAttribute("aria-label") + ": " + Math.round(w) + " of " + Math.round(room) + " px"];
});`);
	if (short !== null) check(short.length === 0, `narrow tag fields do not span their rows: ${JSON.stringify(short)}`);
}

/**
 * The dialog's buttons stay in view while its body scrolls (user decision 2026-12-02 after live
 * run 6: on the phone, E3d's "Rename in 7 notes" was below the fold).
 */
async function checkFooterOnScreen(d: Driver, id: string): Promise<void> {
	const off = await d.run<string[]>(`
const modal = __find(${JSON.stringify(SEL.dialog)});
const box = modal?.getBoundingClientRect();
return __all(".sf-tag-foot button").filter(__visible).flatMap((b) => {
	const r = b.getBoundingClientRect();
	const bottom = Math.min(window.innerHeight, box ? box.bottom : window.innerHeight);
	return r.top >= 0 && r.bottom <= bottom + 1 ? [] : [__text(b) + ": " + Math.round(r.top) + "–" + Math.round(r.bottom) + " px, visible to " + Math.round(bottom)];
});`);
	check(off.length === 0, `${id}: dialog buttons below the fold: ${JSON.stringify(off)}`);
}

async function onlySetting(d: Driver, kind: Kind, to: string): Promise<void> {
	await changeTag(d, kind, to, "Only change the setting");
	await untilSavedTag(d, kind, to);
	await d.closeAll();
}

async function rename(d: Driver): Promise<string> {
	const { notice } = await changeTag(d, "character", NEW_CHARACTER_TAG, "Rename in");
	await untilSavedTag(d, "character", NEW_CHARACTER_TAG);
	return notice;
}

async function savedCharacterTag(d: Driver): Promise<string | undefined> {
	return d.eval<string | undefined>(`(async () => JSON.parse(await app.vault.adapter.read(app.vault.configDir + "/plugins/story-forge/data.json")).settings?.entityTags?.character)()`);
}

async function hasNotice(d: Driver, text: string): Promise<boolean> {
	return (await d.notices()).some((n) => n.includes(text));
}

async function undo(d: Driver): Promise<string> {
	await d.command("story-forge:undo-last-change");
	return d.untilNotice("Und", 60_000);
}

/** The completion notice of the last change is on screen, renaming again if a capture lost it. */
async function ensureCompletion(d: Driver, heading: string, redo: () => Promise<void>, savedWhenDone: string): Promise<void> {
	if (await hasNotice(d, heading)) return;
	if ((await savedCharacterTag(d)) === savedWhenDone) {
		await undo(d);
		await untilSavedTag(d, "character", undefined);
		await d.dismissNotices();
	}
	await redo();
}

const REFUSALS: readonly (readonly [Kind, string, RegExp])[] = [
	["character", "canon/location", /^Location already uses canon\/location\. Each type needs its own tag\.$/],
	["object", "canon", /^canon is a parent of the Character, Location and Lore tags\. Choose a tag that is not a parent or child of another type's tag\.$/],
	["scene", "my scenes", /^A tag cannot contain spaces\. Use - or _ instead, or \/ for nesting\.$/],
	["book", "2026", /^A tag needs at least one letter; a tag of only digits is not allowed\.$/],
	// Not in the mockup's E1c (decision log 2026-11-22): shown on rows E1c leaves out, so the
	// writer can confirm their wording from the same screenshot.
	["location", "canon/character/hero", /^canon\/character\/hero is a child of the Character tag\. Choose a tag that is not a parent or child of another type's tag\.$/],
	["lore", "myths//old", /^A tag cannot contain an empty level \(\/\/\)\.$/],
];

// --- the scenarios ------------------------------------------------------------------------

export const SCENARIOS: Readonly<Record<string, ScreenScenario>> = {
	E1a: {
		refs: ["PRD F1-AC1", "D1", "D7"],
		world: {},
		subject: SEL.group,
		async enter(d) {
			await openScope(d);
			const values = await d.run<string[]>(`return __all(".sf-et-group input").filter(__visible).map((i) => i.value);`);
			check(JSON.stringify(values) === JSON.stringify(["canon/character", "canon/location", "canon/object", "canon/lore", "manuscript/scene", "planning/plotline", "planning/book"]), `E1a fields: ${JSON.stringify(values)}`);
			check(!(await d.run<boolean>(`return __all('.sf-et-group [aria-label="Restore the default tag"]').some(__visible);`)), "E1a: a reset icon at the defaults");
		},
		leave: closeSettingsOnly,
	},
	E1b: {
		refs: ["PRD F3-AC3", "D1", "D2"],
		world: { storyFiles: true },
		subject: SEL.group,
		prepare: (d) => onlySetting(d, "character", PEOPLE),
		enter: enterOverriddenRow,
		leave: closeSettingsOnly,
	},
	E1c: {
		refs: ["PRD F1-AC6", "PRD F1-AC7"],
		world: {},
		subject: SEL.group,
		async enter(d) {
			await openScope(d);
			for (const [kind, value, want] of REFUSALS) {
				await d.type(SEL.field(kind), value, "enter");
				const got = await untilRefusal(d, kind);
				check(want.test(got), `E1c ${kind} "${value}": refusal reads "${got}"`);
			}
			check(!(await d.run<boolean>(`return !!__find(${JSON.stringify(SEL.dialog)});`)), "E1c: a refusal opened the dialog");
		},
		leave: closeSettingsOnly,
	},
	E1d: {
		refs: ["PRD F1-AC3"],
		world: { fixtures: false, dropCarrying: ["canon/character"] },
		subject: SEL.group,
		async enter(d) {
			await openCodex(d, "character");
			check((await codexCardNames(d)).length === 0, "E1d: the Characters collection is not empty");
			await d.click(`${SEL.anvil} button`, "Change tag", true);
			const f = await d.until<{ label: string | null; value: string | null; start: number | null; end: number | null } | null>(
				focusInfo(), (v) => v?.label === "Character tag", "focus on the Character tag field");
			check(f?.value === "canon/character" && f.start === 0 && f.end === "canon/character".length, `E1d: focus ${JSON.stringify(f)}`);
		},
		leave: closeSettingsOnly,
	},
	E1e: {
		refs: ["PRD F3-AC3", "PRD F1-AC7"],
		world: { storyFiles: true },
		subject: SEL.group,
		variants: NARROW_DARK,
		prepare: (d) => onlySetting(d, "character", PEOPLE),
		async enter(d) {
			await enterOverriddenRow(d);
			await d.type(SEL.field("lore"), "canon", "enter");
			const got = await untilRefusal(d, "lore");
			check(got.startsWith("canon is a parent of the "), `E1e lore refusal reads "${got}"`);
			await checkNarrowFieldsFillRows(d);
		},
		leave: closeSettingsOnly,
	},
	E2a: {
		refs: ["PRD F1-AC2"],
		world: { storyFiles: true, crowd: 3 },
		subject: 'input[data-focus="tag:character"]',
		prepare: (d) => onlySetting(d, "character", PEOPLE),
		async enter(d) {
			await d.openSettings("library", { configure: "character" });
			await d.until<string>(snippet(`return __find('input[data-focus="tag:character"]')?.value ?? "";`), (v) => v === PEOPLE, "the Characters Tag field to show people");
			await d.untilVisible("*", "This is the character tag Story Forge uses everywhere.");
			await d.untilVisible("*", "3 notes match");
		},
		leave: closeSettingsOnly,
	},
	E3a: {
		refs: ["PRD F3-AC1", "D4", "D6"],
		world: { storyFiles: true, catalog: true },
		subject: SEL.dialog,
		async enter(d) {
			await commitTag(d, "character", NEW_CHARACTER_TAG);
			const v = await untilDialog(d);
			check(v.title === "Change the character tag" && v.from === "canon/character" && v.to === NEW_CHARACTER_TAG, `E3a head ${JSON.stringify(v)}`);
			check(v.lines.some((l) => /^\d+ notes? carr(y|ies) #canon\/character\.$/.test(l)), `E3a note line: ${JSON.stringify(v.lines)}`);
			const subs = await d.run<string[]>(`return __all(".sf-tag-sub").map(__text);`);
			check(subs.some((s) => /uses? a child tag, such as #canon\/character\/villain → #cast\/villain/.test(s)), `E3a: no child-tag line; .sf-tag-sub: ${JSON.stringify(subs)}; lines: ${JSON.stringify(v.lines)}`);
			check(v.lines.some((l) => l.includes("story files")) && v.lines.some((l) => l.includes("collection from the repo")), `E3a consequences: ${JSON.stringify(v.lines)}`);
			check(v.buttons.length === 3 && v.buttons[0] === "Cancel" && v.buttons[1] === "Only change the setting" && (v.buttons[2] ?? "").startsWith("Rename in "), `E3a buttons ${JSON.stringify(v.buttons)}`);
		},
		leave: cancelDialog,
	},
	E3b: {
		refs: ["PRD F3-AC6"],
		world: { storyFiles: true, crowd: 3 },
		subject: SEL.dialog,
		async enter(d) {
			await commitTag(d, "character", PEOPLE);
			const v = await untilDialog(d);
			check(/^3 notes already carry #people\. Renaming merges #canon\/character into #people/.test(v.merge), `E3b merge line "${v.merge}"`);
		},
		leave: cancelDialog,
	},
	E3c: {
		refs: ["PRD F3-AC5"],
		world: { storyFiles: true, dropCarrying: ["planning/plotline"] },
		subject: SEL.dialog,
		async enter(d) {
			await commitTag(d, "plotline", "arc");
			const v = await untilDialog(d);
			check(v.title === "Change the plotline tag", `E3c title "${v.title}"`);
			check(v.lines.includes("No note carries #planning/plotline."), `E3c lines ${JSON.stringify(v.lines)}`);
			check(JSON.stringify(v.buttons) === JSON.stringify(["Cancel", "Change the tag"]), `E3c buttons ${JSON.stringify(v.buttons)}`);
		},
		leave: cancelDialog,
	},
	E3d: {
		refs: ["PRD F4-AC4", "PRD F5-AC3", "PRD F7-AC1", "D4"],
		world: { storyFiles: true, catalog: true, own: true, edited: true },
		subject: SEL.dialog,
		async enter(d) {
			await commitTag(d, "character", NEW_CHARACTER_TAG);
			const v = await untilDialog(d);
			await expandLists(d);
			check(v.keeps.some((k) => k.includes("00 Meta/FileClasses/fc-scene.md")), `E3d: edited story file not kept: ${JSON.stringify(v.keeps)}`);
			check(v.keeps.some((k) => k.includes("(from the repo)")), `E3d: edited repo collection not kept: ${JSON.stringify(v.keeps)}`);
			check(v.keeps.some((k) => k.startsWith("My villains")), `E3d: own collection not listed: ${JSON.stringify(v.keeps)}`);
			// Live run 6: Obsidian's flex buttons dropped the space before the path ("My villains· …").
			const gaps = await d.run<number[]>(`return __all(".sf-tag-open .sf-tag-fine").filter(__visible).map((fine) => {
const name = fine.previousSibling; if (!name) return -1;
const r = document.createRange(); r.selectNodeContents(name);
// The span reads " · path": measure the dot, not the space before it (that touches the name).
const dot = document.createRange(); dot.setStart(fine.firstChild, 1); dot.setEnd(fine.firstChild, 2);
return Math.round(dot.getBoundingClientRect().left - r.getBoundingClientRect().right);
});`);
			check(gaps.length > 0 && gaps.every((g) => g >= 2), `E3d: no space between an own collection's name and its path: gaps ${JSON.stringify(gaps)} px`);
			await checkFooterOnScreen(d, "E3d");
		},
		leave: cancelDialog,
	},
	E3e: {
		refs: ["PRD F3-AC1", "D6"],
		world: { storyFiles: true, catalog: true },
		subject: SEL.dialog,
		variants: NARROW_DARK,
		async enter(d) {
			await commitTag(d, "character", NEW_CHARACTER_TAG);
			const v = await untilDialog(d);
			check((v.buttons[v.buttons.length - 1] ?? "").startsWith("Rename in "), `E3e: the primary is not last: ${JSON.stringify(v.buttons)}`);
			await checkFooterOnScreen(d, "E3e");
		},
		leave: cancelDialog,
	},
	E4a: {
		refs: ["ADR-66", "SDD Quality", "D3"],
		world: { bulk: 2000 },
		subject: SEL.applying,
		fit: "none",
		async enter(d) {
			await commitTag(d, "character", NEW_CHARACTER_TAG);
			await untilDialog(d);
			await choose(d, "Rename in");
			await d.until<string[]>(textsOf(".sf-tag-step.is-now"), (t) => /^Renaming notes: [1-9]\d* of \d+$/.test(t[0] ?? ""), "the rename progress step", 60_000);
			// Live run 6: a ✕ showed in the capture although .modal-close-button was hidden, so any
			// visible x icon in the dialog's container counts, named by its element.
			const closers = await d.run<string[]>(`const m = __find(".modal.sf-tag-modal"); const box = m?.closest(".modal-container") ?? m;
return box ? [...box.querySelectorAll(".modal-close-button, svg.lucide-x, .lucide-x")].filter(__visible).map((el) => el.tagName + "." + [...el.classList].join(".") + " in " + (el.parentElement?.className ?? "")) : [];`);
			check(closers.length === 0, `E4a: a ✕ while applying: ${JSON.stringify(closers)}`);
			check(!(await d.run<boolean>(`return __all(".sf-tag-foot button").some(__visible);`)), "E4a: buttons while applying");
		},
		async after(d) {
			check(await d.run<boolean>(`return !!__find(${JSON.stringify(SEL.applying)});`), "E4a: the rename finished before the capture; raise the bulk count");
		},
		async leave(d) {
			await d.untilNotice("Character tag changed to #cast", 600_000);
			await d.dismissNotices();
			await undo(d);
			await untilSavedTag(d, "character", undefined);
			await d.closeAll();
		},
	},
	E5a: {
		refs: ["PRD F3-AC9", "ADR-65", "D5", "SDD Quality"],
		world: { storyFiles: true, catalog: true, edited: true },
		subject: SF_NOTICE,
		prepare: async (d) => { await rename(d); },
		async enter(d) {
			await ensureCompletion(d, "Character tag changed to #cast", async () => { await rename(d); }, NEW_CHARACTER_TAG);
			const n = (await d.notices()).find((t) => t.startsWith("Character tag changed to #cast")) ?? "";
			check(/\| \d+ notes? renamed/.test(n), `E5a notice "${n}"`);
			check(n.includes("kept #canon/character because you edited"), `E5a: no kept line in "${n}"`);
			check(await d.run<boolean>(`return __all(".notice .sf-undo-notice-acts button").some((b) => __text(b) === "Undo");`), "E5a: no Undo button");
			// Live run 6 (phone): the Character row behind the notice said "2 notes still carry
			// #canon/character" after a rename that left none. A stale count must clear on its own.
			const carry = await d.until<string>(snippet(`return __find(${lit(SEL.carry("character"))})?.textContent ?? "";`), (t) => t === "", "the Character row to show no still-carry line after the rename", 10_000)
				.catch(async (err: unknown) => {
					const left = await d.eval<string[]>(`(() => app.vault.getMarkdownFiles().filter((f) => (app.metadataCache.getFileCache(f)?.tags ?? []).some((t) => /^#canon\/character(\/|$)/i.test(t.tag)) || [].concat(app.metadataCache.getFileCache(f)?.frontmatter?.tags ?? []).some((t) => /^canon\/character(\/|$)/i.test(String(t).replace(/^#/, "")))).map((f) => f.path))()`);
					throw new Error(`${err instanceof Error ? err.message : String(err)}\nnotes the cache still finds with #canon/character: ${JSON.stringify(left)}`);
				});
			check(carry === "", `E5a: still-carry line "${carry}"`);
		},
		leave: async () => undefined,
	},
	E5b: {
		refs: ["PRD F3-AC3", "D5"],
		world: { storyFiles: true },
		subject: SF_NOTICE,
		prepare: (d) => changeTag(d, "character", PEOPLE, "Only change the setting").then(() => undefined),
		async enter(d) {
			await ensureCompletion(d, "Character tag changed to #people", () => changeTag(d, "character", PEOPLE, "Only change the setting").then(() => undefined), PEOPLE);
			await d.closeSettings();
			const n = (await d.notices()).find((t) => t.startsWith("Character tag changed to #people")) ?? "";
			check(/\| No note was changed; \d+ notes? still carr(y|ies) #canon\/character/.test(n), `E5b notice "${n}"`);
		},
		leave: async () => undefined,
	},
	E5c: {
		refs: ["ADR-65"],
		world: { storyFiles: true },
		subject: SF_NOTICE,
		async prepare(d) {
			await rename(d);
			// The click on the notice's Undo is synthetic and moves no focus: with Settings (its own
			// window on desktop) still open, the blocked notice went there, out of the capture.
			await d.closeSettings();
			await openCodex(d, "character");
			await inspectCard(d, VILLAIN_PATH);
			await editField(d, "occupation", "harbour smuggler");
		},
		async enter(d) {
			if (!(await hasNotice(d, "Undo the later change first"))) {
				await d.run(`const b = __all(".notice .sf-undo-notice-acts button").find((x) => __text(x) === "Undo"); b?.click(); return !!b;`);
			}
			const n = await d.untilNotice("Undo the later change first");
			check(n.includes("A newer change is on top of the undo history."), `E5c notice "${n}"`);
			await untilSavedTag(d, "character", NEW_CHARACTER_TAG);
		},
		leave: async () => undefined,
	},
	E6a: {
		refs: ["PRD F6-AC1"],
		world: { storyFiles: true, catalog: true },
		subject: SF_NOTICE,
		prepare: async (d) => { await rename(d); await d.closeAll(); },
		async enter(d) {
			if ((await savedCharacterTag(d)) !== NEW_CHARACTER_TAG) {
				await d.command("story-forge:redo-last-change");
				await untilSavedTag(d, "character", NEW_CHARACTER_TAG);
				// The Redid notice comes after the setting is saved; dismissing earlier left it in the capture.
				await d.untilNotice("Redid:", 60_000);
				await d.dismissNotices();
			}
			const n = await undo(d);
			check(/^Undid: change the character tag to #cast \| \d+ notes?, the setting, .*restored$/.test(n), `E6a notice "${n}"`);
		},
		leave: async () => undefined,
	},
	E6b: {
		refs: ["PRD F6-AC2"],
		world: { storyFiles: true },
		subject: SF_NOTICE,
		prepare: async (d) => { await rename(d); await d.closeAll(); },
		async enter(d) {
			if ((await savedCharacterTag(d)) !== NEW_CHARACTER_TAG) {
				await d.command("story-forge:redo-last-change");
				await untilSavedTag(d, "character", NEW_CHARACTER_TAG);
				// The Redid notice comes after the setting is saved; dismissing earlier left it in the capture.
				await d.untilNotice("Redid:", 60_000);
				await d.dismissNotices();
			}
			const target = nextUntouchedCharacter();
			await appendToNote(d, target, "\nEdited after the rename.\n");
			const n = await undo(d);
			check(/left as (it is|they are) because (it|they) changed since the rename/.test(n) && n.includes(basename(target)), `E6b notice "${n}" does not name ${target}`);
		},
		leave: async () => undefined,
	},
};

// --- E6b helpers --------------------------------------------------------------------------

/** Each E6b variant edits another renamed note in between (a skipped note leaves the step). */
const E6B_TARGETS = ["Live Villain", "Mara Stoneway", "Jonas Kell", "Elke Stoneway", "Tobias Ferro"];
let e6bUsed = 0;

function nextUntouchedCharacter(): string {
	const name = E6B_TARGETS[e6bUsed++ % E6B_TARGETS.length] ?? "Mara Stoneway";
	return `30 Canon/31 Characters/${name}.md`;
}

function basename(path: string): string {
	return (path.split("/").pop() ?? path).replace(/\.md$/, "");
}

// --- unreachable --------------------------------------------------------------------------

/**
 * States, or device-scoped variants (`<state>@<device>`), that cannot be brought on screen
 * live without patching the app or the plugin, each with the reason and where it is covered.
 */
export const UNREACHABLE: Readonly<Record<string, string>> = {
	E1f: "A failed change needs the settings save or a vault write to throw mid-change. Live, that means patching Obsidian's saveData/adapter or the plugin (not allowed: no test hooks in src, no app-wide patches); a read-only data.json or folder is platform-dependent and would also break the undo journal. The wording and both cases are covered by test/settings/EntityTagsSection.test.ts and test/settings/libraryTab.test.ts against the fake.",
};

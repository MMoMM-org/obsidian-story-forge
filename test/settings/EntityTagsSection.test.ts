/**
 * EntityTagsSection — the Entity tags group in Settings › Scope (spec 011 T8.4), built to the
 * signed-off mockups E1a–E1e and decisions D1 (value always shown, reset icon on overridden rows)
 * and D2 (the "still carry" line with Rename them…).
 *
 * The registry and the TagChangeService are the real ones; the service's plan, dialog and apply
 * are its boundaries (they have their own tests), so a refusal, a cancel, a clear-to-default and a
 * change all run the real validation and queue. The still-carry count is injected per test; the
 * count itself is tested in test/tags/previousEntityTags.test.ts.
 *
 * @ref PRD/F1-AC1, F1-AC4, F1-AC5, F1-AC6, F1-AC7, F3-AC3
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, App, Notice, TFile } from "obsidian";
import { EntityTagsSection, type EntityTagsSectionDeps } from "../../src/settings/EntityTagsSection";
import { EntityTagRegistry } from "../../src/tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, KIND_ORDER, type EntityTags, type TaggedEntityKind } from "../../src/tags/entityTags";
import { TagChangeService } from "../../src/tags/TagChangeService";
import type { TagChangeChoice, TagChangeOutcome } from "../../src/tags/applyTagChange";
import type { TagChangePlan } from "../../src/tags/planTagChange";
import type { StillCarry } from "../../src/tags/previousEntityTags";
import { sentenceCaseViolations, visibleStrings } from "../helpers/sentenceCase";
import { closeSettings, openEntityTagsPage, openRoot } from "../helpers/settingsPages";

const OLD = DEFAULT_ENTITY_TAGS.character;
const LABELS = ["Character", "Location", "Object", "Lore", "Scene", "Plotline", "Book"];

afterEach(() => {
	document.body.empty();
	Notice._reset();
	AbstractInputSuggest._byInput.clear();
});

function planFor(kind: TaggedEntityKind, from: string, to: string, remaining: boolean): TagChangePlan {
	return {
		kind, from, to, notes: [], noteCount: 0, childCount: 0, mergeCount: 0, storyFiles: [], catalog: [], ownCollections: [],
		...(remaining ? { remaining: true as const } : {}),
	};
}

function outcomeFor(plan: TagChangePlan, choice: TagChangeChoice): TagChangeOutcome {
	return {
		kind: plan.kind, from: plan.from, to: plan.to, choice, stepId: null, renamed: [], skipped: [], halfRenamed: [],
		tagsPropertyNotUpdated: [], stillCarry: 0, storyFiles: { written: [], skipped: [], failed: [] }, catalog: { updated: [], skipped: [] },
	};
}

interface World {
	readonly app: App;
	section: EntityTagsSection;
	registry: EntityTagRegistry;
	service: TagChangeService;
	root: HTMLElement;
	confirm: ReturnType<typeof vi.fn>;
	stillCarry: ReturnType<typeof vi.fn>;
	carry: Map<TaggedEntityKind, StillCarry | null>;
	completed: ReturnType<typeof vi.fn>;
	/** Drop the `fail` option: later applies succeed. */
	heal: () => void;
}

/** An apply that throws `message`, after saving the tag when `afterSave` (E1f). */
interface Failure {
	readonly message: string;
	readonly afterSave: boolean;
}

/**
 * A drawn section over `overrides`. Plans are empty unless `notes` is set (then the dialog,
 * `confirm`, is asked); apply saves the tag unless the plan is `remaining`.
 */
async function world(overrides: Partial<EntityTags> = {}, opts: { notes?: number; vaultTags?: string[]; fail?: Failure } = {}): Promise<World> {
	let stored: unknown = { ...overrides };
	const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	const notes = opts.notes ?? 0;
	const confirm = vi.fn(async (): Promise<TagChangeChoice | null> => "setting-only");
	const completed = vi.fn();
	let fail = opts.fail;
	const service = new TagChangeService({
		registry,
		plan: async (kind, from, to, o) => ({ ...planFor(kind, from, to, o?.remaining === true), noteCount: notes, notes: [] }),
		confirm,
		apply: async (plan, choice) => {
			const save = plan.remaining !== true && (fail === undefined || fail.afterSave);
			if (save) await registry.set({ ...registry.current(), [plan.kind]: plan.to });
			if (fail !== undefined) throw new Error(fail.message);
			return outcomeFor(plan, choice);
		},
		completed,
	});
	const carry = new Map<TaggedEntityKind, StillCarry | null>();
	const stillCarry = vi.fn(async (kind: TaggedEntityKind) => carry.get(kind) ?? null);
	const app = new App();
	const deps: EntityTagsSectionDeps = {
		app, tags: registry, changes: service, stillCarry, vaultTags: () => opts.vaultTags ?? [],
	};
	const section = new EntityTagsSection(deps);
	const root = document.body.createDiv();
	section.render(root);
	await flush();
	return { app, section, registry, service, root, confirm, stillCarry, carry, completed, heal: () => { fail = undefined; } };
}

const flush = async (): Promise<void> => {
	for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

const row = (w: World, label: string): HTMLElement => {
	const el = w.root.querySelector<HTMLElement>(`[data-setting-name="${label}"]`);
	if (el === null) throw new Error(`no row ${label}`);
	return el;
};
const field = (w: World, label: string): HTMLInputElement => row(w, label).querySelector<HTMLInputElement>("input")!;
const desc = (w: World, label: string): string => row(w, label).querySelector(":scope > div:nth-child(2)")?.textContent ?? "";
const reset = (w: World, label: string): HTMLElement | null => row(w, label).querySelector<HTMLElement>(".extra-setting-button");
const refusal = (w: World, label: string): HTMLElement => row(w, label).querySelector<HTMLElement>(".sf-et-refusal")!;
const carryLine = (w: World, label: string): HTMLElement => row(w, label).querySelector<HTMLElement>(".sf-et-carry")!;

const key = (el: HTMLElement, k: string): KeyboardEvent => {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true });
	el.dispatchEvent(e);
	return e;
};

/** A keydown listener on `el`, an ancestor of the fields: what the settings would see. */
const listen = (el: HTMLElement): ReturnType<typeof vi.fn> => {
	const spy = vi.fn();
	el.addEventListener("keydown", spy);
	return spy;
};

/** Type `value` and press Enter; resolves once the request has settled. */
async function commit(w: World, label: string, value: string): Promise<void> {
	const input = field(w, label);
	input.value = value;
	input.dispatchEvent(new Event("input", { bubbles: true }));
	key(input, "Enter");
	await flush();
}

// --- E1a ---------------------------------------------------------------------

describe("EntityTagsSection — E1a fresh install (PRD F1-AC1)", () => {
	it("one group, Entity tags, with seven rows in PRD order, each showing the tag in use", async () => {
		const w = await world();
		expect(w.root.querySelectorAll(".setting-group")).toHaveLength(1);
		expect(w.root.querySelector(".setting-item-heading")?.textContent).toBe("Entity tags");
		const names = [...w.root.querySelectorAll("[data-setting-name]")].map((e) => e.getAttribute("data-setting-name"));
		expect(names).toEqual(LABELS);
		expect(LABELS.map((l) => field(w, l).value)).toEqual(KIND_ORDER.map((k) => DEFAULT_ENTITY_TAGS[k]));
	});

	it("Character says fantasy characters use its tag too; the other rows have no description", async () => {
		const w = await world();
		expect(desc(w, "Character")).toBe("Fantasy characters use this tag too.");
		for (const label of LABELS.slice(1)) expect(desc(w, label), label).toBe("");
	});

	it("no row has a reset icon at the default (D1)", async () => {
		const w = await world();
		for (const label of LABELS) expect(reset(w, label), label).toBeNull();
	});

	it("each field is named for its type, and offers the vault's tags", async () => {
		const w = await world({}, { vaultTags: ["people", "canon/character", "places"] });
		const input = field(w, "Character");
		expect(input.getAttribute("aria-label")).toBe("Character tag");
		const suggest = AbstractInputSuggest._byInput.get(input)!;
		input.value = "pe";
		expect(await suggest._suggest()).toEqual(["people"]);
	});

	it("the visible text is sentence case", async () => {
		const w = await world({ character: "people" });
		w.carry.set("character", { tag: OLD, count: 12 });
		w.section.refresh();
		await flush();
		for (const s of visibleStrings(w.root)) expect(sentenceCaseViolations(s, [...LABELS, OLD]), s).toEqual([]);
	});
});

// --- E1b ---------------------------------------------------------------------

describe("EntityTagsSection — E1b an overridden row (D1)", () => {
	it("shows the override, a Restore the default tag icon, and Default: … in the description", async () => {
		const w = await world({ character: "people", lore: "world/lore" });
		expect(field(w, "Character").value).toBe("people");
		expect(reset(w, "Character")?.getAttribute("aria-label")).toBe("Restore the default tag");
		expect(desc(w, "Character")).toBe(`Fantasy characters use this tag too. Default: ${OLD}`);
		expect(desc(w, "Lore")).toBe(`Default: ${DEFAULT_ENTITY_TAGS.lore}`);
		expect(reset(w, "Location")).toBeNull();
		expect(desc(w, "Location")).toBe("");
	});

	it("the reset icon is a keyboard-reachable button", async () => {
		const w = await world({ character: "people" });
		const icon = reset(w, "Character")!;
		expect(icon.getAttribute("role")).toBe("button");
		expect(icon.getAttribute("tabindex")).toBe("0");
	});

	it("the reset icon requests the default through the same change, then the row is back at the default", async () => {
		const w = await world({ character: "people" });
		const request = vi.spyOn(w.service, "request");
		reset(w, "Character")!.click();
		await flush();
		expect(request).toHaveBeenCalledWith("character", OLD, "entity-tags");
		expect(w.registry.current().character).toBe(OLD);
		expect(field(w, "Character").value).toBe(OLD);
		expect(reset(w, "Character")).toBeNull();
		expect(desc(w, "Character")).toBe("Fantasy characters use this tag too.");
	});

	it("Enter or Space on the reset icon requests the default too", async () => {
		for (const k of ["Enter", " "]) {
			const w = await world({ character: "people" });
			const request = vi.spyOn(w.service, "request");
			const e = key(reset(w, "Character")!, k);
			await flush();
			expect(request, k).toHaveBeenCalledWith("character", OLD, "entity-tags");
			expect(e.defaultPrevented, k).toBe(true);
			document.body.empty();
		}
	});
});

describe("EntityTagsSection — Enter commits the typed text, not the tag suggester's highlight (E1c)", () => {
	const enter = (): KeyboardEvent => new KeyboardEvent("keydown", { key: "Enter" });
	const suggesterOf = (input: HTMLInputElement) => AbstractInputSuggest._byInput.get(input)!;

	// Obsidian's popover may see the Enter before the field does (live run 2026-12-01: the object
	// field committed canon/character), so both orders are checked.
	it.each([["popover first", true], ["field first", false]])("typing a prefix and Enter commits the prefix; the popover's Enter on its first item takes nothing (%s)", async (_order, popoverFirst) => {
		const w = await world({}, { vaultTags: ["canon/character", "canon/location"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Object");
		input.value = "canon";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		if (popoverFirst) suggesterOf(input).selectSuggestion("canon/character", enter());
		key(input, "Enter");
		if (!popoverFirst) suggesterOf(input).selectSuggestion("canon/character", enter());
		await flush();
		expect(request.mock.calls).toEqual([["object", "canon", "entity-tags"]]);
		expect(refusal(w, "Object").textContent).toMatch(/^canon is a parent of the Character, Location and Lore tags\./);
		expect(suggesterOf(input).close).toHaveBeenCalled();
	});

	// Live run 2026-12-01 (phone): Obsidian's keymap took the Enter for the popover, so the field's
	// own keydown never ran and nothing was committed.
	it("the popover taking the Enter alone still commits the typed text", async () => {
		const w = await world({}, { vaultTags: ["people"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		input.value = "people";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		suggesterOf(input).selectSuggestion("people", enter());
		await flush();
		expect(request.mock.calls).toEqual([["character", "people", "entity-tags"]]);
	});

	// Live run 2026-12-01 (desktop): Settings is its own window on 1.15, so its KeyboardEvent is
	// not the main window's and `instanceof KeyboardEvent` answered false.
	it("an Enter from the Settings window's realm is still the keyboard's", async () => {
		const frame = document.createElement("iframe");
		document.body.appendChild(frame);
		const Other = (frame.contentWindow as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
		const w = await world({}, { vaultTags: ["canon/character"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Object");
		input.value = "canon";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		suggesterOf(input).selectSuggestion("canon/character", new Other("keydown", { key: "Enter" }));
		await flush();
		frame.remove();
		expect(request.mock.calls).toEqual([["object", "canon", "entity-tags"]]);
	});

	// Live run 2026-12-15 (spec 017 T5.4, the shared ArrowPick): with the popover open, Obsidian's
	// keymap takes ↓ and Enter in a window capture listener and stops them, so the field's own keydown
	// never sees the arrow. Focus and type, so the mock's popover opens and routes the keys that way.
	it("↓ then Enter through Obsidian's keymap commits the highlighted suggestion, once", async () => {
		const w = await world({}, { vaultTags: ["cast"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		input.focus();
		input.value = "ca";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		expect(document.querySelector(".suggestion-item.is-selected")?.textContent).toBe("cast");
		key(input, "ArrowDown");
		key(input, "Enter");
		await flush();
		expect(request.mock.calls).toEqual([["character", "cast", "entity-tags"]]);
	});

	it("typing again after an arrow key makes Enter commit the typed text again", async () => {
		const w = await world({}, { vaultTags: ["cast"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		input.focus();
		input.value = "ca";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		key(input, "ArrowDown");
		input.value = "cas";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		key(input, "Enter");
		await flush();
		expect(request.mock.calls).toEqual([["character", "cas", "entity-tags"]]);
	});

	it("a suggestion clicked is committed", async () => {
		const w = await world({}, { vaultTags: ["cast"] });
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		suggesterOf(input).selectSuggestion("cast", new MouseEvent("click"));
		await flush();
		expect(request.mock.calls[0]).toEqual(["character", "cast", "entity-tags"]);
	});
});

describe("EntityTagsSection — committing a field (SDD Primary Flow step 1)", () => {
	it("Enter calls request with the typed text; typing alone does not", async () => {
		const w = await world();
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		input.value = "cast";
		input.dispatchEvent(new Event("input", { bubbles: true }));
		expect(request).not.toHaveBeenCalled();
		const e = key(input, "Enter");
		expect(e.defaultPrevented).toBe(true);
		await flush();
		expect(request).toHaveBeenCalledWith("character", "cast", "entity-tags");
		expect(w.registry.current().character).toBe("cast");
		expect(field(w, "Character").value).toBe("cast");
	});

	it("blur (the change event) commits too", async () => {
		const w = await world();
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Location");
		input.value = "places";
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(request).toHaveBeenCalledWith("location", "places", "entity-tags");
	});

	it("a commit while the row's request is still running is not sent twice", async () => {
		const w = await world({}, { notes: 3 });
		let answer: (c: TagChangeChoice | null) => void = () => undefined;
		w.confirm.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
		const request = vi.spyOn(w.service, "request");
		const input = field(w, "Character");
		input.value = "cast";
		key(input, "Enter");
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(request).toHaveBeenCalledTimes(1);
		answer(null);
		await flush();
	});

	it("cancel in the dialog: the field reverts to the tag in force and nothing is saved (PRD F3-AC4)", async () => {
		const w = await world({}, { notes: 3 });
		w.confirm.mockResolvedValueOnce(null);
		await commit(w, "Character", "cast");
		expect(w.confirm).toHaveBeenCalledTimes(1);
		expect(field(w, "Character").value).toBe(OLD);
		expect(w.registry.current().character).toBe(OLD);
	});

	it("a leading # is dropped silently (PRD F1-AC5)", async () => {
		const w = await world();
		await commit(w, "Character", "#cast");
		expect(field(w, "Character").value).toBe("cast");
		expect(refusal(w, "Character").textContent).toBe("");
	});

	it("clearing the field restores the default (PRD F1-AC4)", async () => {
		const w = await world({ character: "people" });
		await commit(w, "Character", "  ");
		expect(w.registry.current().character).toBe(OLD);
		expect(field(w, "Character").value).toBe(OLD);
	});
});

// --- E1c ---------------------------------------------------------------------

describe("EntityTagsSection — E1c refusals (PRD F1-AC6, F1-AC7)", () => {
	it("a refusal shows under the field in a polite live region; the field keeps the text; nothing is saved", async () => {
		const w = await world();
		await commit(w, "Character", DEFAULT_ENTITY_TAGS.location);
		const msg = refusal(w, "Character");
		expect(msg.textContent).toBe(`Location already uses ${DEFAULT_ENTITY_TAGS.location}. Each type needs its own tag.`);
		expect(msg.getAttribute("role")).toBe("status");
		expect(msg.getAttribute("aria-live")).toBe("polite");
		expect(row(w, "Character").contains(msg)).toBe(true);
		expect(field(w, "Character").value).toBe(DEFAULT_ENTITY_TAGS.location);
		expect(field(w, "Character").getAttribute("aria-invalid")).toBe("true");
		expect(field(w, "Character").classList.contains("is-invalid")).toBe(true);
		expect(w.registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
		expect(w.confirm).not.toHaveBeenCalled();
	});

	it.each([
		["Object", "canon", "canon is a parent of the Character, Location and Lore tags. Choose a tag that is not a parent or child of another type's tag."],
		["Scene", "my scenes", "A tag cannot contain spaces. Use - or _ instead, or / for nesting."],
		["Book", "2026", "A tag needs at least one letter; a tag of only digits is not allowed."],
	])("%s: %s is refused with the E1c reason", async (label, value, reason) => {
		const w = await world();
		await commit(w, label, value);
		expect(refusal(w, label).textContent).toBe(reason);
	});

	it("Escape puts the saved value back and clears the refusal", async () => {
		const w = await world();
		await commit(w, "Character", "my tag");
		const e = key(field(w, "Character"), "Escape");
		expect(e.defaultPrevented).toBe(true);
		expect(field(w, "Character").value).toBe(OLD);
		expect(refusal(w, "Character").textContent).toBe("");
		expect(field(w, "Character").hasAttribute("aria-invalid")).toBe(false);
		expect(field(w, "Character").classList.contains("is-invalid")).toBe(false);
	});

	it("Escape with nothing to put back is left to Obsidian (closes the settings)", async () => {
		const w = await world();
		expect(key(field(w, "Character"), "Escape").defaultPrevented).toBe(false);
	});

	it("Escape that puts a refusal back does not reach the settings: it would close them", async () => {
		const w = await world();
		await commit(w, "Character", "my tag");
		const ancestor = listen(w.root);
		key(field(w, "Character"), "Escape");
		expect(ancestor).not.toHaveBeenCalled();
	});

	it("Escape that puts typed text back does not reach the settings", async () => {
		const w = await world();
		field(w, "Character").value = "cast";
		const ancestor = listen(w.root);
		key(field(w, "Character"), "Escape");
		expect(field(w, "Character").value).toBe(OLD);
		expect(ancestor).not.toHaveBeenCalled();
	});

	it("Escape with nothing to put back reaches the settings, so Obsidian closes them", async () => {
		const w = await world();
		const ancestor = listen(w.root);
		key(field(w, "Character"), "Escape");
		expect(ancestor).toHaveBeenCalledTimes(1);
	});

	it("a valid commit clears the refusal", async () => {
		const w = await world();
		await commit(w, "Character", "my tag");
		await commit(w, "Character", "cast");
		expect(refusal(w, "Character").textContent).toBe("");
		expect(field(w, "Character").hasAttribute("aria-invalid")).toBe(false);
	});

	it("a commit that ends without a change (the dialog cancelled) clears the refusal too: the field is back at its saved value", async () => {
		const w = await world({}, { notes: 3 });
		await commit(w, "Character", "my tag");
		w.confirm.mockResolvedValueOnce(null);
		await commit(w, "Character", "cast");
		expect(field(w, "Character").value).toBe(OLD);
		expect(refusal(w, "Character").textContent).toBe("");
		expect(field(w, "Character").hasAttribute("aria-invalid")).toBe(false);
	});

	it("typing the saved value back clears the refusal", async () => {
		const w = await world();
		await commit(w, "Character", "my tag");
		const input = field(w, "Character");
		input.value = OLD;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		expect(refusal(w, "Character").textContent).toBe("");
	});
});

// --- E1b still carry, D2 -----------------------------------------------------

describe("EntityTagsSection — the still-carry line (PRD F3-AC3, D2)", () => {
	it("says how many notes still carry the old tag, with Rename them…", async () => {
		const w = await world({ character: "people" });
		w.carry.set("character", { tag: OLD, count: 12 });
		w.section.refresh();
		await flush();
		const line = carryLine(w, "Character");
		expect(line.textContent).toBe(`12 notes still carry #${OLD} and are no longer tracked as characters. Rename them…`);
		expect(line.getAttribute("role")).toBe("status");
		expect(line.querySelector("button")?.textContent).toBe("Rename them…");
	});

	it("one note: singular", async () => {
		const w = await world({ object: "things" });
		w.carry.set("object", { tag: DEFAULT_ENTITY_TAGS.object, count: 1 });
		w.section.refresh();
		await flush();
		expect(carryLine(w, "Object").textContent)
			.toBe(`1 note still carries #${DEFAULT_ENTITY_TAGS.object} and is no longer tracked as an object. Rename them…`);
	});

	it("is read when the tab is drawn, for every type", async () => {
		const w = await world();
		expect(w.stillCarry.mock.calls.map((c) => c[0])).toEqual([...KIND_ORDER]);
	});

	it("disappears at zero, and is absent without a previous tag", async () => {
		const w = await world({ character: "people" });
		w.carry.set("character", { tag: OLD, count: 0 });
		w.section.refresh();
		await flush();
		expect(carryLine(w, "Character").textContent).toBe("");
		expect(carryLine(w, "Location").textContent).toBe("");
	});

	it("is read again after each change", async () => {
		const w = await world({}, { notes: 2 });
		w.stillCarry.mockClear();
		w.carry.set("character", { tag: OLD, count: 2 });
		await commit(w, "Character", "people");
		expect(w.stillCarry).toHaveBeenCalledWith("character");
		expect(carryLine(w, "Character").textContent).toContain("2 notes still carry");
	});

	// Live run 7 (E5a): the count read right after a rename ran ahead of the metadata cache and
	// kept saying "1 note still carries" although the rename had left none.
	it("is read again once the metadata cache reports a changed note, and no longer after suspend", async () => {
		const w = await world({ character: "people" });
		w.carry.set("character", { tag: OLD, count: 1 });
		w.section.refresh();
		await flush();
		expect(carryLine(w, "Character").textContent).toContain("1 note still carries");
		const cache = w.app.metadataCache;

		w.carry.set("character", { tag: OLD, count: 0 });
		cache._trigger("changed", new TFile());
		cache._trigger("changed", new TFile());
		await vi.waitFor(() => { expect(carryLine(w, "Character").textContent).toBe(""); }, { timeout: 2000 });

		w.section.suspend();
		w.stillCarry.mockClear();
		cache._trigger("changed", new TFile());
		await new Promise((r) => setTimeout(r, 800));
		expect(w.stillCarry).not.toHaveBeenCalled();
	});

	it("Rename them… requests old → current tag through the same dialog, then the line is read again", async () => {
		const w = await world({ character: "people" }, { notes: 12 });
		w.carry.set("character", { tag: OLD, count: 12 });
		w.section.refresh();
		await flush();
		const renameRemaining = vi.spyOn(w.service, "renameRemaining");
		w.confirm.mockImplementationOnce(async () => { w.carry.set("character", { tag: OLD, count: 0 }); return "rename"; });

		carryLine(w, "Character").querySelector("button")!.click();
		await flush();

		expect(renameRemaining).toHaveBeenCalledWith("character", OLD, "entity-tags");
		expect(w.confirm).toHaveBeenCalledWith(expect.objectContaining({ from: OLD, to: "people", remaining: true }), "entity-tags");
		expect(w.registry.current().character).toBe("people");
		expect(carryLine(w, "Character").textContent).toBe("");
	});

	it("a count that arrives after the section was suspended is not drawn", async () => {
		const w = await world({ character: "people" });
		let resolve: (v: StillCarry) => void = () => undefined;
		w.stillCarry.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
		w.section.refresh();
		w.section.suspend();
		resolve({ tag: OLD, count: 4 });
		await flush();
		expect(carryLine(w, "Character").textContent).toBe("");
	});

	it("two reads for the same type that settle out of order: the line shows the newer one", async () => {
		const w = await world({ character: "people" });
		const reads: Array<(v: StillCarry) => void> = [];
		w.stillCarry.mockImplementation((kind: TaggedEntityKind) =>
			kind === "character" ? new Promise<StillCarry>((r) => { reads.push(r); }) : Promise.resolve(null));
		w.section.refresh();
		w.section.refresh();
		expect(reads).toHaveLength(2);
		const [older, newer] = reads as [(v: StillCarry) => void, (v: StillCarry) => void];
		newer({ tag: OLD, count: 3 });
		await flush();
		older({ tag: OLD, count: 9 });
		await flush();
		expect(carryLine(w, "Character").textContent).toBe(`3 notes still carry #${OLD} and are no longer tracked as characters. Rename them…`);
	});
});

// --- E1f ----------------------------------------------------------------------

describe("EntityTagsSection — E1f a change that failed", () => {
	const UNSAVED = { message: "The settings could not be saved.", afterSave: false };
	const SAVED = { message: "A note could not be written.", afterSave: true };

	it("setting not saved: the reason under the field in the refusal's live region; the field shows the tag in force", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		const msg = refusal(w, "Character");
		expect(msg.textContent).toBe("The tag could not be changed: the settings could not be saved. Nothing was changed.");
		expect(msg.getAttribute("role")).toBe("status");
		expect(msg.getAttribute("aria-live")).toBe("polite");
		expect(field(w, "Character").value).toBe(OLD);
		expect(field(w, "Character").classList.contains("is-invalid")).toBe(true);
		expect(w.registry.current().character).toBe(OLD);
	});

	it("setting saved: names the new tag, says the change stopped early, and the still-carry line follows", async () => {
		const w = await world({}, { notes: 4, fail: SAVED });
		w.confirm.mockImplementationOnce(async () => { w.carry.set("location", { tag: DEFAULT_ENTITY_TAGS.location, count: 4 }); return "rename"; });
		await commit(w, "Location", "places");
		expect(refusal(w, "Location").textContent).toBe(
			"The tag is now places, but the change stopped early: a note could not be written. Notes not yet renamed still carry the old tag.",
		);
		expect(field(w, "Location").value).toBe("places");
		expect(carryLine(w, "Location").textContent).toBe(`4 notes still carry #${DEFAULT_ENTITY_TAGS.location} and are no longer tracked as locations. Rename them…`);
	});

	it("an empty error message reads as an unexpected error", async () => {
		const w = await world({}, { fail: { message: "", afterSave: false } });
		await commit(w, "Character", "cast");
		expect(refusal(w, "Character").textContent).toBe("The tag could not be changed: an unexpected error. Nothing was changed.");
	});

	it("Rename them… that fails shows the reason the same way", async () => {
		const w = await world({ character: "people" }, { notes: 12, fail: { message: "Disk full", afterSave: false } });
		w.carry.set("character", { tag: OLD, count: 12 });
		w.section.refresh();
		await flush();
		carryLine(w, "Character").querySelector("button")!.click();
		await flush();
		expect(refusal(w, "Character").textContent).toBe("The tag could not be changed: disk full. Nothing was changed.");
		expect(field(w, "Character").value).toBe("people");
	});

	it("no completion notice: neither a Notice nor the service's completed", async () => {
		const w = await world({}, { notes: 4, fail: SAVED });
		w.confirm.mockImplementationOnce(async () => "rename");
		await commit(w, "Location", "places");
		expect(w.completed).not.toHaveBeenCalled();
		expect(Notice._instances).toHaveLength(0);
	});

	it("Escape clears it, and is not left to Obsidian", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		const e = key(field(w, "Character"), "Escape");
		expect(e.defaultPrevented).toBe(true);
		expect(refusal(w, "Character").textContent).toBe("");
		expect(field(w, "Character").value).toBe(OLD);
	});

	it("Escape that clears it does not reach the settings", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		const ancestor = listen(w.root);
		key(field(w, "Character"), "Escape");
		expect(ancestor).not.toHaveBeenCalled();
	});

	it("the next commit clears it, even one that changes nothing", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		key(field(w, "Character"), "Enter");
		await flush();
		expect(refusal(w, "Character").textContent).toBe("");
		expect(field(w, "Character").classList.contains("is-invalid")).toBe(false);
	});

	it("the next commit clears it when it succeeds", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		w.heal();
		await commit(w, "Character", "cast");
		expect(w.registry.current().character).toBe("cast");
		expect(refusal(w, "Character").textContent).toBe("");
	});

	it("survives a redraw", async () => {
		const w = await world({}, { fail: UNSAVED });
		await commit(w, "Character", "cast");
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		await flush();
		expect(refusal(w, "Character").textContent).toBe("The tag could not be changed: the settings could not be saved. Nothing was changed.");
		expect(field(w, "Character").value).toBe(OLD);
	});
});

// --- live redraw, E1d --------------------------------------------------------

describe("EntityTagsSection — follows the registry", () => {
	it("a change made elsewhere redraws the rows", async () => {
		const w = await world();
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		await flush();
		expect(field(w, "Scene").value).toBe("story/scene");
		expect(reset(w, "Scene")).not.toBeNull();
	});

	it("suspended, it no longer redraws", async () => {
		const w = await world();
		w.section.suspend();
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		await flush();
		expect(field(w, "Scene").value).toBe(DEFAULT_ENTITY_TAGS.scene);
	});
});

describe("EntityTagsSection — a redraw keeps what the other rows show (E1c)", () => {
	it("a refusal on Object survives a commit on Character: the message and the refused text stay", async () => {
		const w = await world();
		await commit(w, "Object", "canon");
		await commit(w, "Character", "cast");
		expect(w.registry.current().character).toBe("cast");
		expect(refusal(w, "Object").textContent).toContain("canon is a parent of");
		expect(field(w, "Object").value).toBe("canon");
		expect(field(w, "Object").getAttribute("aria-invalid")).toBe("true");
		expect(field(w, "Object").classList.contains("is-invalid")).toBe(true);
	});

	it("text typed but not yet committed in another row survives the redraw", async () => {
		const w = await world();
		const other = field(w, "Lore");
		other.value = "world";
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		await flush();
		expect(field(w, "Lore").value).toBe("world");
	});

	it("a row whose tag changed elsewhere shows the new tag, not the text typed against the old one", async () => {
		const w = await world();
		field(w, "Scene").value = "draft";
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		await flush();
		expect(field(w, "Scene").value).toBe("story/scene");
	});
});

describe("EntityTagsSection — focus across a redraw", () => {
	it("after an Enter commit the same type's field has focus again", async () => {
		const w = await world();
		const before = field(w, "Character");
		before.focus();
		await commit(w, "Character", "cast");
		const after = field(w, "Character");
		expect(after).not.toBe(before);
		expect(document.activeElement).toBe(after);
	});

	it("after the reset icon the type's field has focus", async () => {
		const w = await world({ character: "people" });
		reset(w, "Character")!.focus();
		reset(w, "Character")!.click();
		await flush();
		expect(document.activeElement).toBe(field(w, "Character"));
	});

	it("a commit on blur does not pull focus back", async () => {
		const w = await world();
		const elsewhere = document.body.createEl("button", { text: "elsewhere" });
		const input = field(w, "Location");
		input.focus();
		input.value = "places";
		elsewhere.focus();
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await flush();
		expect(w.registry.current().location).toBe("places");
		expect(document.activeElement).toBe(elsewhere);
	});
});

describe("EntityTagsSection — E1d focus (PRD F1-AC3)", () => {
	it("focus(kind) focuses that type's field and selects its text", async () => {
		const w = await world();
		w.section.focus("plotline");
		const input = field(w, "Plotline");
		expect(document.activeElement).toBe(input);
		expect([input.selectionStart, input.selectionEnd]).toEqual([0, DEFAULT_ENTITY_TAGS.plotline.length]);
	});
});

// --- hosted in Settings › Scope (D7) ---------------------------------------------

describe("SettingsTab — the Entity tags page (spec 013 D1, D2, D8)", () => {
	async function tab(opts: { stillCarry?: number } = {}) {
		const { SettingsTab } = await import("../../src/settings/SettingsTab");
		const { ViewStore } = await import("../../src/store/ViewStore");
		const { DEFAULT_SETTINGS } = await import("../../src/types/index");
		const app = new App();
		let stored: unknown = {};
		const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
		const changes = { request: vi.fn(), renameRemaining: vi.fn() };
		const store = new ViewStore({ load: vi.fn(async () => ({ views: {} })), save: vi.fn(async () => {}) });
		const plugin = {
			app, manifest: { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.13.0" },
			settings: { ...DEFAULT_SETTINGS }, saveSettings: vi.fn(async () => {}), entityTags: registry,
		};
		const none = { setPersistence: async () => {}, clear: async () => {} };
		const carried = opts.stillCarry ?? 0;
		const t = new SettingsTab(app, plugin as never, store, {} as never, {} as never, () => {}, () => {}, none, {
			notes: () => [{ path: "Mara.md", tags: ["people"] }],
			entityTagFields: {
				tags: registry, changes,
				stillCarry: async (kind) => (kind === "character" && carried > 0 ? { tag: OLD, count: carried } : null),
			},
		});
		document.body.appendChild(t.containerEl);
		return { t, root: t.containerEl, registry };
	}
	const entry = (root: HTMLElement): HTMLElement =>
		[...root.querySelectorAll<HTMLElement>(".setting-item")].find((r) => r.querySelector(".setting-item-name")?.textContent === "Entity tags")!;

	it("draws the seven rows on its own page, under the page's title rather than a group heading (D8)", async () => {
		const { t } = await tab();
		const page = await openEntityTagsPage(t);
		expect([...page.querySelectorAll(".setting-item-heading")]).toHaveLength(0);
		expect([...page.querySelectorAll("[data-setting-name]")].map((e) => e.getAttribute("data-setting-name"))).toEqual(
			["Character", "Location", "Object", "Lore", "Scene", "Plotline", "Book"],
		);
		expect(t.containerEl.querySelector(".setting-page-titlebar")?.textContent).toBe("Entity tags");
	});

	it("its entry describes it and says All default, then how many types changed (D1)", async () => {
		const { t, registry } = await tab();
		let root = await openRoot(t);
		expect(entry(root).querySelector(".setting-item-description")?.textContent).toBe("The tag that marks each kind of story note.");
		expect(entry(root).querySelector(".setting-item-value")?.textContent).toBe("All default");
		await registry.set({ ...DEFAULT_ENTITY_TAGS, character: "people", scene: "story/scene" });
		root = await openRoot(t);
		expect(entry(root).querySelector(".setting-item-value")?.textContent).toBe("2 changed");
	});

	it("its entry warns while notes still carry an old tag, and not otherwise (D2)", async () => {
		const carrying = await tab({ stillCarry: 7 });
		const update = vi.spyOn(carrying.t, "update");
		await openRoot(carrying.t);
		// The count is read after the draw; the entries are redrawn once it is in.
		await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2));
		expect(entry(await openRoot(carrying.t)).classList.contains("mod-warning")).toBe(true);
		const clean = await tab();
		const cleanUpdate = vi.spyOn(clean.t, "update");
		await openRoot(clean.t);
		await vi.waitFor(() => expect(cleanUpdate).toHaveBeenCalledTimes(2));
		expect(entry(await openRoot(clean.t)).classList.contains("mod-warning")).toBe(false);
	});

	it("the fields offer the vault's tags from the note index", async () => {
		const { t } = await tab();
		const page = await openEntityTagsPage(t);
		const input = page.querySelector<HTMLInputElement>('[data-setting-name="Character"] input')!;
		input.value = "pe";
		expect(await AbstractInputSuggest._byInput.get(input)!._suggest()).toEqual(["people"]);
	});

	it("reveal('entity-tags', { focus }) highlights the entry; the page then focuses and selects that field (E1d, #75)", async () => {
		const { t } = await tab();
		const root = await openRoot(t);
		t.reveal("entity-tags", { focus: "character" });
		expect(entry(root).classList.contains("sf-entry-highlight")).toBe(true);
		const page = await openEntityTagsPage(t);
		const input = page.querySelector<HTMLInputElement>('[data-setting-name="Character"] input')!;
		expect(document.activeElement).toBe(input);
		expect([input.selectionStart, input.selectionEnd]).toEqual([0, OLD.length]);
		// Once only: opening the page again focuses nothing.
		(document.activeElement as HTMLElement).blur();
		await openEntityTagsPage(t);
		expect(document.activeElement).toBe(document.body);
	});

	it("follows the registry while its page is open, and stops when the page is closed", async () => {
		const { t, registry } = await tab();
		const page = await openEntityTagsPage(t);
		const value = () => page.querySelector<HTMLInputElement>('[data-setting-name="Scene"] input')!.value;
		await registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "story/scene" });
		expect(value()).toBe("story/scene");
		closeSettings(t);
		await registry.set({ ...DEFAULT_ENTITY_TAGS, scene: "tale/scene" });
		expect(value()).toBe("story/scene");
	});
});

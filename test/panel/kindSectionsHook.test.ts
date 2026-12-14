/**
 * kindSectionsHook.test.ts — `PanelDeps.kindSections` (spec 016 T3.1, SDD/ADR-5).
 *
 * With the hook, each kind's renderer calls it exactly once, at the position of the relation
 * section the registry owns, and draws no native section there. Frame sections (profile, Facts,
 * Within, Reading order) and the collection sections stay where they were. Without the hook the
 * panel is unchanged (pinned by panelCharacterization and builtinSections.test.ts).
 */
import { describe, expect, it } from "vitest";
import { augmentEl } from "../__mocks__/obsidian";
import { renderPanel, type PanelDeps } from "panel/renderPanel";
import type { PanelCollections } from "panel/collectionSections";
import type { EntityKind, NoteContext, ResolvedEntity } from "scoping/NoteContext";
import { LIBRARY, back, file, kindDeps, out } from "./kindSectionsFixtures";

const MARKER = "HOOK";

interface Case {
	readonly kind: EntityKind;
	readonly frontmatter: Record<string, unknown>;
	readonly entities: ResolvedEntity[];
	readonly backlinks: ResolvedEntity[];
	/** The native section the hook replaces. */
	readonly replaced: string;
	/** The panel's native section order (without collections), pinned so a moved hook is caught. */
	readonly order: string[];
}

const CASES: Case[] = [
	{ kind: "character", frontmatter: { aliases: ["M"] }, entities: [out("Tom", "character", "allies")], backlinks: [back("Scene 1", "scene", "pov"), back("Lens", "object", "owner"), back("Oath", "lore", "related")], replaced: "Appears in", order: ["Facts", "Relationships", "Appears in", "Owns", "Related"] },
	{ kind: "location", frontmatter: { region: "North" }, entities: [out("World", "location", "world"), out("Tom", "character", "inhabitants")], backlinks: [back("Scene 1", "scene", "location"), back("Cellar", "location", "world")], replaced: "Scenes here", order: ["Facts", "Within", "Inhabitants", "Scenes here", "Locations"] },
	{ kind: "object", frontmatter: { aliases: ["Lens"] }, entities: [out("Tom", "character", "owner")], backlinks: [back("Scene 1", "scene", "objects")], replaced: "Appears in", order: ["Facts", "Owner", "Appears in"] },
	{ kind: "lore", frontmatter: { scope: "world" }, entities: [out("Myth", "lore", "related")], backlinks: [back("Scene 1", "scene", "lore"), back("Unknown", "lore", "related")], replaced: "Referenced by", order: ["Facts", "Related", "Referenced by"] },
	{ kind: "plotline", frontmatter: { status: "open" }, entities: [], backlinks: [back("Scene 1", "scene", "plotlines")], replaced: "Scenes", order: ["Facts", "Scenes"] },
	{ kind: "book", frontmatter: { author: "A" }, entities: [], backlinks: [back("Scene 1", "scene", "book")], replaced: "Scenes", order: ["Facts", "Scenes"] },
	{ kind: "scene", frontmatter: { status: "draft" }, entities: [out("Tom", "character", "pov"), out("Arc", "plotline", "plotlines"), out("Scene 2", "scene", "next")], backlinks: [], replaced: "Plotlines", order: ["Facts", "Point of view", "Characters", "Location", "Plotlines", "Reading order"] },
];

function ctxOf(c: Case): NoteContext {
	return { activeFile: file("Subject"), activeKind: c.kind, entities: c.entities, backlinks: c.backlinks, frontmatter: c.frontmatter, resolvedAt: 0 };
}

function labels(el: HTMLElement): string[] {
	return [...el.querySelectorAll<HTMLElement>(".sf-section")].map((s) => s.querySelector(".sf-sec-label")?.textContent ?? "");
}

function draw(c: Case, collections: PanelCollections | undefined, hook?: PanelDeps["kindSections"]): HTMLElement {
	const deps = kindDeps(collections);
	if (hook) deps.kindSections = hook;
	const el = augmentEl(document.createElement("div"));
	renderPanel(ctxOf(c), el, deps);
	return el;
}

describe.each([
	["without collections", undefined],
	["with collections", LIBRARY],
] as const)("kindSections hook (%s)", (_name, collections) => {
	it.each(CASES.map((c) => [c.kind, c] as const))("%s: calls the hook once with the panel element and context", (_kind, c) => {
		const calls: Array<[HTMLElement, NoteContext]> = [];
		const el = draw(c, collections, (target, ctx) => { calls.push([target, ctx]); });
		expect(calls).toHaveLength(1);
		expect(calls[0]![0]).toBe(el);
		expect(calls[0]![1].activeKind).toBe(c.kind);
	});

	it.each(CASES.map((c) => [c.kind, c] as const))("%s: the hook takes the native section's place, every other section stays", (_kind, c) => {
		const native = labels(draw(c, collections));
		expect(native.filter((l) => l === c.replaced)).toHaveLength(1);
		const hooked = labels(draw(c, collections, (target) => {
			target.createDiv({ cls: "sf-section" }).createSpan({ cls: "sf-sec-label", text: MARKER });
		}));
		expect(hooked).toEqual(native.map((l) => (l === c.replaced ? MARKER : l)));
	});
});

describe("kindSections hook position", () => {
	it.each(CASES.map((c) => [c.kind, c] as const))("%s: the native panel order is pinned", (_kind, c) => {
		expect(labels(draw(c, undefined))).toEqual(c.order);
	});
});

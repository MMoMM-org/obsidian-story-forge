/**
 * chipStyleHooks.test.ts — T5.1 (spec 017-relation-editing, Phase 5).
 *
 * The contract between the renderers and styles.css: each class the chip
 * styling keys off is emitted by its producer AND has a rule in styles.css. A
 * rename on either side breaks the look silently — no other test sees CSS — so
 * both ends are pinned here, per hook:
 *   - an unresolved link chip (K5)            → `.sf-ed-chip--unresolved`
 *   - a multi-kind suggestion's kind (K9)     → `.sf-link-suggest-kind`
 *   - a Workbench chip field (K3): the chip row inside `.sf-inspector-chip-host`,
 *     with `.sf-inspector-actions` (Save/Retry) after it.
 *
 * @ref docs/XDD/specs/017-relation-editing/solution.md — User Interface & UX
 * @ref docs/XDD/specs/017-relation-editing/mockups.html — K3, K5, K9
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, App, Component, createMockTFile } from "../__mocks__/obsidian";
import type { TFile } from "obsidian";
import { renderChipEditor } from "editor/chipEditor";
import { attachLinkSuggest, type LinkSuggestion } from "links/linkSuggest";
import { InspectorController } from "inspector/InspectorController";
import type { InspectorField } from "inspector/inspectorFieldsFromModel";
import type { NoteContext } from "scoping/NoteContext";

const CSS_PATH = join(__dirname, "..", "..", "styles.css");

const ROOT = postcss.parse(readFileSync(CSS_PATH, "utf8"), { from: CSS_PATH });

/**
 * The declarations of the base rules that style `cls` itself: top-level rules
 * (no media query, no `body.is-mobile` touch layer) whose selector's last
 * compound carries the class. A class that only shows up as an ancestor or in
 * a touch override does not count — then nothing draws the base look.
 */
function baseDecls(cls: string): string[] {
	const own = new RegExp(`\\.${cls}(?![\\w-])`);
	const out: string[] = [];
	ROOT.each((node) => {
		if (node.type !== "rule") return;
		const hit = node.selectors.some((sel) => {
			const last = sel.trim().split(/\s+|>|\+|~/).filter(Boolean).pop() ?? "";
			return !sel.trim().startsWith("body.is-mobile") && own.test(last);
		});
		if (hit) node.walkDecls((d) => void out.push(`${d.prop}: ${d.value}`));
	});
	return out;
}

afterEach(() => {
	document.body.replaceChildren();
	AbstractInputSuggest._byInput.clear();
	vi.restoreAllMocks();
});

describe("chip style hooks: unresolved chip (K5)", () => {
	it("an unresolved link chip carries the class styles.css dashes and mutes", () => {
		const host = document.body.createDiv();
		renderChipEditor(host, ["[[Captain Vell]]"], {
			label: "allies",
			link: true,
			resolves: () => false,
			onChange: () => undefined,
		});
		const chip = host.querySelector(".sf-ed-chip");
		expect(chip?.classList.contains("sf-ed-chip--unresolved")).toBe(true);
		expect(baseDecls("sf-ed-chip--unresolved")).toContainEqual(expect.stringMatching(/^border: .*dashed/));
	});
});

describe("chip style hooks: suggestion kind label (K9)", () => {
	it("a multi-kind field's suggestion carries the class styles.css sizes and fades", () => {
		const input = document.body.createEl("input");
		const letter = createMockTFile({ path: "Story/Objects/The Salt Letter.md", basename: "The Salt Letter" }) as unknown as TFile;
		attachLinkSuggest(new App() as never, input, {
			source: { candidates: () => [letter], linkTo: (f) => `[[${f.basename}]]`, resolves: () => true },
			targets: ["character", "object"],
			held: () => [],
			sourcePath: "Story/Lore/Tides.md",
			onPick: () => undefined,
			onTyped: () => undefined,
			onCancel: () => undefined,
			kindOf: () => "object",
		});
		const suggest = AbstractInputSuggest._byInput.get(input) as unknown as {
			renderSuggestion(v: LinkSuggestion, el: HTMLElement): void;
		};
		const el = document.body.createDiv();
		suggest.renderSuggestion(letter, el);
		expect(el.querySelector(".sf-link-suggest-kind")?.textContent).toBe("object");
		expect(baseDecls("sf-link-suggest-kind")).not.toEqual([]);
	});
});

describe("chip style hooks: Workbench chip row and Save placement (K3)", () => {
	it("the chip row sits in the chip host, the actions line follows it, both styled", () => {
		const app = new App();
		const path = "40 Scenes/Scene 5.md";
		const file = createMockTFile({ path, basename: "Scene 5" });
		const frontmatter = { characters: ["[[Mara Stoneway]]"] };
		app.fileManager._setFrontmatter(path, frontmatter);
		const field: InspectorField = { name: "characters", type: "relation", chips: { link: true } };
		const ctx: NoteContext = { activeFile: file, activeKind: "scene", entities: [], backlinks: [], frontmatter, resolvedAt: 0 };
		const container = document.body.createDiv();

		new InspectorController(app, new Component()).render(container, ctx, [field], new Map());

		const host = container.querySelector(".sf-inspector-chip-host");
		expect(host?.querySelector('.sf-ed-chips[role="group"]')).not.toBeNull();
		expect(host?.nextElementSibling?.classList.contains("sf-inspector-actions")).toBe(true);
		for (const cls of ["sf-inspector-field--chips", "sf-inspector-chip-host", "sf-inspector-actions"]) {
			expect(baseDecls(cls), cls).not.toEqual([]);
		}
	});
});

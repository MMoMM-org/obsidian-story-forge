/**
 * SectionSlots.test.ts — filling a kind's Codex sections in plan order (spec 016 T3.5).
 *
 * Contract (SDD/Primary Flow step 4, SDD/ADR-6):
 *  - `native` → the built-in's native drawer, synchronously;
 *  - `view` → a loading slot (header + skeleton) at its plan position, replaced by the result when
 *    the query returns, if `isCurrent()` still holds; a stale result is dropped;
 *  - `hidden-needs-dataview` → counted; one `role="status"` hint after the loop when the count > 0;
 *  - a failing slot shows its error and leaves the others drawn.
 *
 * @ref spec 016 SDD/Primary Flow, ADR-6; PRD F3 AC-1..3,5, F6 AC-5; mockups C2, C5a
 */
import { describe, expect, it, vi } from "vitest";
import { augmentEl, createMockDataviewApi, createMockTFile } from "../__mocks__/obsidian";
import { fillKindSections, type SectionRunner } from "sections/SectionSlots";
import type { PlannedSection } from "sections/sectionPlan";
import type { SectionResult } from "sections/SectionQuery";
import type { BuiltInSection } from "sections/builtinSections";
import type { PanelDeps } from "panel/renderPanel";
import type { NoteContext } from "scoping/NoteContext";

const dv = createMockDataviewApi();
const SUBJECT = "Places/Old Harbour.md";

const ctx: NoteContext = {
	activeFile: createMockTFile({ basename: "Old Harbour", path: SUBJECT }),
	activeKind: "location",
	entities: [],
	backlinks: [],
	frontmatter: {},
	resolvedAt: 0,
};
const deps: PanelDeps = { onOpenLink: () => {}, collapsed: {}, toggleCollapse: () => {}, resolveAsset: (s) => s };

function nativeBuiltIn(label: string): BuiltInSection {
	return {
		id: `location.${label}`,
		kind: "location",
		label,
		artifactId: `section/${label}`,
		nativeEmpty: "None.",
		drawNative: (el) => { el.createDiv({ cls: "native-sec", text: label }); },
	};
}

function nativeSection(label: string): PlannedSection {
	return { id: `location.${label}`, label, source: { type: "native" }, empty: "native", builtIn: nativeBuiltIn(label) };
}
function viewSection(label: string): PlannedSection {
	return { id: label, label, source: { type: "view", path: `00 Meta/Sections/${label}.md` }, empty: "native" };
}
function hiddenSection(label: string): PlannedSection {
	return { id: label, label, source: { type: "hidden-needs-dataview" }, empty: "native" };
}

function list(...names: string[]): SectionResult {
	return { ok: true, type: "list", rows: names.map((n) => dv.link(`Scenes/${n}.md`)) };
}

interface Deferred { resolve: (r: SectionResult) => void; reject: (e: unknown) => void }

/** A runner whose queries resolve only when the test says so, keyed by view path. */
function deferredRunner(): { runner: SectionRunner; pending: Map<string, Deferred> } {
	const pending = new Map<string, Deferred>();
	const runner: SectionRunner = {
		dv: dv.value,
		query: vi.fn((viewPath: string) => new Promise<SectionResult>((resolve, reject) => {
			pending.set(viewPath, { resolve, reject });
		})),
	};
	return { runner, pending };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function container(): HTMLElement {
	return augmentEl(document.createElement("div"));
}

/** Section labels in DOM order: native sections draw `.native-sec`, view sections `.sf-sec-label`. */
function labels(el: HTMLElement): string[] {
	return [...el.querySelectorAll(".native-sec, .sf-sec-label")].map((n) => n.textContent ?? "");
}

describe("fillKindSections — order", () => {
	it("keeps plan order regardless of which query returns first", async () => {
		const el = container();
		const { runner, pending } = deferredRunner();
		const plan = [viewSection("A"), nativeSection("N"), viewSection("B")];

		fillKindSections(el, ctx, deps, plan, () => true, runner);
		pending.get("00 Meta/Sections/B.md")?.resolve(list("Low Tide"));
		await flush();
		pending.get("00 Meta/Sections/A.md")?.resolve(list("Night Watch", "The Salty Gull"));
		await flush();

		expect(labels(el)).toEqual(["A", "N", "B"]);
		expect(el.querySelectorAll("[aria-busy]")).toHaveLength(0);
		expect(el.querySelector(".sf-count")?.textContent).toBe("2");
	});

	it("draws native sections synchronously and view sections as loading slots first", () => {
		const el = container();
		const { runner } = deferredRunner();

		fillKindSections(el, ctx, deps, [viewSection("A"), nativeSection("N")], () => true, runner);

		expect(labels(el)).toEqual(["A", "N"]);
		expect(el.querySelector('.sf-sec-body[aria-busy="true"]')).not.toBeNull();
		expect(runner.query).toHaveBeenCalledWith("00 Meta/Sections/A.md", SUBJECT);
	});

	it("passes the panel deps to the native drawer", () => {
		const el = container();
		const drawNative = vi.fn();
		const s = nativeSection("N");
		s.builtIn = { ...nativeBuiltIn("N"), drawNative };

		fillKindSections(el, ctx, deps, [s], () => true, deferredRunner().runner);

		expect(drawNative).toHaveBeenCalledWith(el, ctx, deps);
	});
});

describe("fillKindSections — stale results", () => {
	it("drops a result that returns after isCurrent() turned false", async () => {
		const el = container();
		const { runner, pending } = deferredRunner();
		let current = true;

		fillKindSections(el, ctx, deps, [viewSection("A")], () => current, runner);
		current = false;
		pending.get("00 Meta/Sections/A.md")?.resolve(list("Night Watch"));
		await flush();

		expect(el.querySelector("[data-sf-link]")).toBeNull();
		expect(el.querySelector('.sf-sec-body[aria-busy="true"]')).not.toBeNull();
	});
});

describe("fillKindSections — Dataview hint (C2, P6)", () => {
	it("shows one role=status hint counting the hidden user sections", () => {
		const el = container();
		fillKindSections(el, ctx, deps, [nativeSection("N"), hiddenSection("X"), hiddenSection("Y")], () => true, deferredRunner().runner);

		const hints = el.querySelectorAll(".sf-dv-hint");
		expect(hints).toHaveLength(1);
		expect(hints[0]?.getAttribute("role")).toBe("status");
		expect(hints[0]?.textContent).toBe("2 sections need Dataview.");
		expect(labels(el)).toEqual(["N"]);
		// The hint comes after the kind's sections.
		expect(el.lastElementChild).toBe(hints[0]);
	});

	it("uses the singular for one hidden section", () => {
		const el = container();
		fillKindSections(el, ctx, deps, [hiddenSection("X")], () => true, deferredRunner().runner);
		expect(el.querySelector(".sf-dv-hint")?.textContent).toBe("1 section needs Dataview.");
	});

	it("links the hint to the Library's Sections list when the runner can open it (T4.2, P6)", () => {
		const el = container();
		const openSections = vi.fn();
		const runner: SectionRunner = { ...deferredRunner().runner, openSections };
		fillKindSections(el, ctx, deps, [hiddenSection("X"), hiddenSection("Y")], () => true, runner);

		const hint = el.querySelector<HTMLElement>(".sf-dv-hint");
		expect(hint?.getAttribute("role")).toBe("status");
		const link = hint?.querySelector<HTMLButtonElement>("button.sf-dv-hint-link");
		expect(link?.textContent).toBe("Sections in the Library…");
		expect(link?.getAttribute("type")).toBe("button");
		expect(hint?.textContent).toBe("2 sections need Dataview. Sections in the Library…");
		expect(openSections).not.toHaveBeenCalled();
		link?.click();
		expect(openSections).toHaveBeenCalledTimes(1);
	});

	it("draws no link when the runner cannot open the Library", () => {
		const el = container();
		fillKindSections(el, ctx, deps, [hiddenSection("X")], () => true, deferredRunner().runner);
		expect(el.querySelector(".sf-dv-hint button")).toBeNull();
	});

	it("shows no hint when no user section is hidden", () => {
		const el = container();
		fillKindSections(el, ctx, deps, [nativeSection("N"), viewSection("A")], () => true, deferredRunner().runner);
		expect(el.querySelector(".sf-dv-hint")).toBeNull();
	});
});

describe("fillKindSections — errors stay in their slot (C5b)", () => {
	it("a rejected query shows an error in that section and leaves the others drawn", async () => {
		const el = container();
		const { runner, pending } = deferredRunner();

		fillKindSections(el, ctx, deps, [viewSection("A"), viewSection("B"), nativeSection("N")], () => true, runner);
		pending.get("00 Meta/Sections/A.md")?.reject(new Error("boom"));
		pending.get("00 Meta/Sections/B.md")?.resolve(list("Low Tide"));
		await flush();

		expect(labels(el)).toEqual(["A", "B", "N"]);
		expect(el.querySelector(".sf-sec-err")?.textContent).toBe("Dataview: boom");
		expect(el.querySelector('[data-sf-link="Scenes/Low Tide.md"]')).not.toBeNull();
		expect(el.querySelectorAll("[aria-busy]")).toHaveLength(0);
	});

	it("a failed result ({ok:false}) is drawn as that section's error", async () => {
		const el = container();
		const { runner, pending } = deferredRunner();

		fillKindSections(el, ctx, deps, [viewSection("A")], () => true, runner);
		pending.get("00 Meta/Sections/A.md")?.resolve({ ok: false, error: "parse error" });
		await flush();

		expect(el.querySelector(".sf-sec-err")?.textContent).toBe("Dataview: parse error");
	});

	it("a section whose empty rule is hide removes its slot when the result is empty", async () => {
		const el = container();
		const { runner, pending } = deferredRunner();
		const hidden = { ...viewSection("A"), empty: "hide" as const };

		fillKindSections(el, ctx, deps, [hidden, nativeSection("N")], () => true, runner);
		pending.get("00 Meta/Sections/A.md")?.resolve(list());
		await flush();

		expect(labels(el)).toEqual(["N"]);
	});
});

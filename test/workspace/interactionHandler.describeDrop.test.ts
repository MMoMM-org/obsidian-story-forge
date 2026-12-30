/**
 * interactionHandler.describeDrop.test.ts — T3.4 (spec 021, Phase 3)
 *
 * The optional `Draggable.describeDrop` hook (ADR-6), symmetric to `describeKeyMove`
 * (spec 019 ADR-10): a pointer drop with entries asks it once, with the drop target, before
 * the write; its text is announced only after the write succeeds. A failed write, a null
 * text, an absent hook or a drop with no entries announce nothing, so existing strategies
 * keep their silent pointer drops.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Implementation Examples (describeDrop), ADR-6
 * @ref docs/XDD/specs/021-visible-columns-lanes/plan/phase-3.md §T3.4
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { App, createMockTFile } from "../__mocks__/obsidian";
import type { TFile } from "../__mocks__/obsidian";
import { InteractionHandler, type Draggable } from "workspace/interactionHandler";
import type { CommitEntry, CommitResult } from "inspector/frontmatterWriter";

// ---------------------------------------------------------------------------
// jsdom shims: no PointerEvent, no layout (elementFromPoint)
// ---------------------------------------------------------------------------

if (typeof globalThis.PointerEvent === "undefined") {
	Object.defineProperty(globalThis, "PointerEvent", {
		value: class PointerEvent extends MouseEvent {},
		writable: true,
		configurable: true,
	});
}

let efpResult: Element | null = null;
Object.defineProperty(document, "elementFromPoint", {
	value: (): Element | null => efpResult,
	writable: true,
	configurable: true,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STATUS_FIELD = { name: "status", type: "select" as const, values: ["draft", "done"] };
const DROPPED = "Dropped in Draft, collapsed";

function entry(value = "draft"): CommitEntry {
	return { key: "status", value, field: STATUS_FIELD };
}

function makeHost(): HTMLElement {
	const host = document.createElement("div");
	document.body.appendChild(host);
	return host;
}

function makeCard(host: HTMLElement): HTMLElement {
	const card = document.createElement("div");
	host.appendChild(card);
	return card;
}

/** A collapsed column strip under the pointer. */
function makeStrip(host: HTMLElement): HTMLElement {
	const strip = document.createElement("div");
	strip.setAttribute("data-sf-col-key", "status:draft");
	host.appendChild(strip);
	return strip;
}

type PointerType = "pointerdown" | "pointermove" | "pointerup";

function pointer(type: PointerType, x: number, y: number, target?: Element): void {
	const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1 });
	(target ?? window).dispatchEvent(ev);
}

/** An armed drag from `card`, dropped where `efpResult` points. */
function drag(card: HTMLElement): void {
	pointer("pointerdown", 100, 100, card);
	pointer("pointermove", 120, 100);
	pointer("pointerup", 120, 100);
}

function keyDown(el: Element, key: string): void {
	el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }));
}

/** A write that stays pending until `resolve` is called. */
function deferredWrite(): { promise: Promise<CommitResult>; resolve: (r: CommitResult) => void } {
	let resolve!: (r: CommitResult) => void;
	const promise = new Promise<CommitResult>((r) => { resolve = r; });
	return { promise, resolve };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("InteractionHandler — Draggable.describeDrop (spec 021 ADR-6)", () => {
	let host: HTMLElement;
	let file: TFile;
	let onWrite: Mock;
	let announce: Mock;
	let handler: InteractionHandler;

	beforeEach(() => {
		vi.useFakeTimers();
		host = makeHost();
		file = createMockTFile({ path: "scenes/s1.md" });
		efpResult = null;
		onWrite = vi.fn(async (): Promise<CommitResult> => ({ ok: true }));
		announce = vi.fn();
		handler = new InteractionHandler(new App(), host, { onWrite, onAfter: vi.fn(), onError: vi.fn(), announce, debounceMs: 0, dragThreshold: 5 });
	});

	afterEach(() => {
		handler.destroy();
		host.remove();
		vi.useRealTimers();
	});

	it("asks describeDrop once with the card and the drop target, and announces its text after the write", async () => {
		const card = makeCard(host);
		const strip = makeStrip(host);
		efpResult = strip;
		const computeDrop = vi.fn(() => [entry()]);
		const describeDrop = vi.fn((): string | null => DROPPED);
		handler.bind(card, file, { computeDrop, computeKey: () => [], describeDrop });

		drag(card);
		await vi.runAllTimersAsync();

		expect(computeDrop).toHaveBeenCalledOnce();
		expect(describeDrop).toHaveBeenCalledExactlyOnceWith(card, strip);
		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).toHaveBeenCalledExactlyOnceWith(DROPPED);
	});

	it("reads the text before the write and speaks it only once the write resolves", async () => {
		const card = makeCard(host);
		efpResult = makeStrip(host);
		const write = deferredWrite();
		onWrite.mockReturnValue(write.promise);
		const describeDrop = vi.fn((): string | null => DROPPED);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop });

		drag(card);
		expect(describeDrop).toHaveBeenCalledOnce();
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();

		write.resolve({ ok: true });
		await vi.runAllTimersAsync();
		expect(announce).toHaveBeenCalledExactlyOnceWith(DROPPED);
	});

	it("announces nothing when the write fails", async () => {
		onWrite.mockResolvedValue({ ok: false, reason: "write", message: "boom", keepDirty: true });
		const card = makeCard(host);
		efpResult = makeStrip(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop: () => DROPPED });

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();
	});

	it("announces nothing, and still writes, when describeDrop returns null", async () => {
		const card = makeCard(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop: () => null });

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledExactlyOnceWith(file, [entry()], null);
		expect(announce).not.toHaveBeenCalled();
	});

	it("treats an empty describeDrop text as no text: nothing is spoken, the drop is written", async () => {
		const card = makeCard(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop: () => "" });

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();
	});

	it("treats an empty describeKeyMove text as no text: the default key-move text is spoken", async () => {
		const card = makeCard(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [entry("done")], describeKeyMove: () => "" });

		keyDown(card, "ArrowRight");
		await vi.runAllTimersAsync();

		expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
	});

	it("keeps a strategy without the hook silent on a pointer drop", async () => {
		const card = makeCard(host);
		const strategy: Draggable = { computeDrop: () => [entry()], computeKey: () => [] };
		handler.bind(card, file, strategy);

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();
	});

	it("keeps the drop, without a text, when describeDrop throws", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const card = makeCard(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop: () => { throw new Error("hook"); } });

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it("does not ask the hook, nor announce, for a drop with no entries", async () => {
		const card = makeCard(host);
		const describeDrop = vi.fn((): string | null => DROPPED);
		handler.bind(card, file, { computeDrop: () => [], computeKey: () => [], describeDrop });

		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).not.toHaveBeenCalled();
		expect(describeDrop).not.toHaveBeenCalled();
		expect(announce).not.toHaveBeenCalled();
	});

	it("the latest gesture decides: a silent drop after an announced one within the debounce speaks nothing", async () => {
		handler.destroy();
		handler = new InteractionHandler(new App(), host, { onWrite, onAfter: vi.fn(), announce, debounceMs: 100, dragThreshold: 5 });
		const card = makeCard(host);
		const describeDrop = vi.fn<() => string | null>().mockReturnValueOnce(DROPPED).mockReturnValueOnce(null);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [], describeDrop });

		drag(card);
		drag(card);
		await vi.runAllTimersAsync();

		expect(onWrite).toHaveBeenCalledOnce();
		expect(announce).not.toHaveBeenCalled();
	});

	it("never asks describeDrop for a key move, which keeps its describeKeyMove text", async () => {
		const card = makeCard(host);
		const describeDrop = vi.fn((): string | null => DROPPED);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [entry("done")], describeKeyMove: () => "Moved to Done, position 1 of 2", describeDrop });

		keyDown(card, "ArrowRight");
		await vi.runAllTimersAsync();

		expect(describeDrop).not.toHaveBeenCalled();
		expect(announce).toHaveBeenCalledExactlyOnceWith("Moved to Done, position 1 of 2");
	});

	it("keeps the default key-move text when only describeDrop is supplied", async () => {
		const card = makeCard(host);
		handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [entry("done")], describeDrop: () => DROPPED });

		keyDown(card, "ArrowRight");
		await vi.runAllTimersAsync();

		expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
	});
});

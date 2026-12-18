/**
 * interactionHandler.hooks.test.ts — spec 019 T2.1
 *
 * The optional Draggable hooks:
 * - describeKeyMove (ADR-10): its text is announced after a successful key flush;
 *   absent → the "Updated …: key=value" text; a failed write and a pointer drop announce nothing.
 * - onDragOver / onDragEnd (ADR-11): onDragOver gets the element under the pointer only
 *   while a drag is armed; onDragEnd runs once on drop and once on cancel.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/plan/phase-2.md — T2.1
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-10, ADR-11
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

function entry(): CommitEntry {
	return { key: "status", value: "done", field: STATUS_FIELD };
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

type PointerType = "pointerdown" | "pointermove" | "pointerup" | "pointercancel";

/** pointerdown goes to the card; move/up/cancel to window, where the handler listens. */
function pointer(type: PointerType, x: number, y: number, target?: Element): void {
	const ev = new PointerEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: x,
		clientY: y,
		button: 0,
		buttons: type === "pointerup" ? 0 : 1,
	});
	(target ?? window).dispatchEvent(ev);
}

function keyDown(el: Element, key: string): void {
	el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("InteractionHandler — optional Draggable hooks", () => {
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
		handler = new InteractionHandler(new App(), host, {
			onWrite,
			onAfter: vi.fn(),
			onError: vi.fn(),
			announce,
			debounceMs: 0,
			dragThreshold: 5,
		});
	});

	afterEach(() => {
		handler.destroy();
		host.remove();
		vi.useRealTimers();
	});

	describe("describeKeyMove", () => {
		it("announces the strategy's text after a successful key flush", async () => {
			const card = makeCard(host);
			const describeKeyMove = vi.fn((): string | null => "Moved to Act 2, position 3 of 4");
			handler.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove,
			});

			keyDown(card, "ArrowRight");
			await vi.runAllTimersAsync();

			expect(describeKeyMove).toHaveBeenCalledWith(card, "ArrowRight");
			expect(announce).toHaveBeenCalledExactlyOnceWith("Moved to Act 2, position 3 of 4");
		});

		it("announces today's 'Updated …: key=value' text when the hook is absent", async () => {
			const card = makeCard(host);
			handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [entry()] });

			keyDown(card, "ArrowRight");
			await vi.runAllTimersAsync();

			expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
		});

		it("falls back to today's text when the hook returns null", async () => {
			const card = makeCard(host);
			handler.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => null,
			});

			keyDown(card, "ArrowRight");
			await vi.runAllTimersAsync();

			expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
		});

		it("announces nothing when the write fails", async () => {
			onWrite.mockResolvedValue({ ok: false, reason: "write", message: "boom", keepDirty: true });
			const card = makeCard(host);
			handler.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => "Moved to Act 2",
			});

			keyDown(card, "ArrowRight");
			await vi.runAllTimersAsync();

			expect(onWrite).toHaveBeenCalledOnce();
			expect(announce).not.toHaveBeenCalled();
		});

		it("never announces a pointer drop", async () => {
			const card = makeCard(host);
			const describeKeyMove = vi.fn((): string | null => "Moved to Act 2");
			handler.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove,
			});

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 120, 100);
			pointer("pointerup", 120, 100);
			await vi.runAllTimersAsync();

			expect(onWrite).toHaveBeenCalledOnce();
			expect(describeKeyMove).not.toHaveBeenCalled();
			expect(announce).not.toHaveBeenCalled();
		});
	});

	describe("onDragOver / onDragEnd", () => {
		function hookedStrategy(): Draggable & { onDragOver: Mock; onDragEnd: Mock } {
			return {
				computeDrop: vi.fn(() => [entry()]),
				computeKey: vi.fn(() => [entry()]),
				onDragOver: vi.fn(),
				onDragEnd: vi.fn(),
			};
		}

		it("calls onDragOver with the element under the pointer only once the drag is armed", () => {
			const card = makeCard(host);
			const over = document.createElement("div");
			host.appendChild(over);
			efpResult = over;
			const strategy = hookedStrategy();
			handler.bind(card, file, strategy);

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 103, 100); // below threshold
			expect(strategy.onDragOver).not.toHaveBeenCalled();

			pointer("pointermove", 110, 100); // arms
			pointer("pointermove", 130, 100);
			expect(strategy.onDragOver).toHaveBeenCalledTimes(2);
			expect(strategy.onDragOver).toHaveBeenLastCalledWith(over);
		});

		it("passes null to onDragOver when nothing is under the pointer", () => {
			const card = makeCard(host);
			const strategy = hookedStrategy();
			handler.bind(card, file, strategy);

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);

			expect(strategy.onDragOver).toHaveBeenCalledExactlyOnceWith(null);
		});

		it("calls onDragEnd once on drop", () => {
			const card = makeCard(host);
			const strategy = hookedStrategy();
			handler.bind(card, file, strategy);

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointerup", 110, 100);

			expect(strategy.onDragEnd).toHaveBeenCalledOnce();
		});

		it("calls onDragEnd once on cancel", () => {
			const card = makeCard(host);
			const strategy = hookedStrategy();
			handler.bind(card, file, strategy);

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointercancel", 110, 100);

			expect(strategy.onDragEnd).toHaveBeenCalledOnce();
		});

		it("does not call onDragEnd when the drag never armed", () => {
			const card = makeCard(host);
			const strategy = hookedStrategy();
			handler.bind(card, file, strategy);

			pointer("pointerdown", 100, 100, card);
			pointer("pointerup", 101, 100);

			expect(strategy.onDragEnd).not.toHaveBeenCalled();
		});
	});

	describe("hook robustness", () => {
		it("still writes the drop, clears the outline hook and swallows the click when onDragEnd throws", async () => {
			const errors: unknown[] = [];
			const onWindowError = (ev: ErrorEvent): void => {
				errors.push(ev.error);
				ev.preventDefault();
			};
			window.addEventListener("error", onWindowError);
			const hostClick = vi.fn();
			host.addEventListener("click", hostClick);
			const card = makeCard(host);
			const onDragEnd = vi.fn(() => {
				throw new Error("outline boom");
			});
			handler.bind(card, file, { computeDrop: () => [entry()], computeKey: () => [entry()], onDragEnd });

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointerup", 110, 100);
			card.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
			await vi.runAllTimersAsync();
			window.removeEventListener("error", onWindowError);

			expect(onDragEnd).toHaveBeenCalledOnce();
			expect(hostClick).not.toHaveBeenCalled();
			expect(onWrite).toHaveBeenCalledOnce();
		});

		it("calls onDragEnd on drop even when computeDrop throws", () => {
			const errors: unknown[] = [];
			const onWindowError = (ev: ErrorEvent): void => {
				errors.push(ev.error);
				ev.preventDefault();
			};
			window.addEventListener("error", onWindowError);
			const card = makeCard(host);
			const onDragEnd = vi.fn();
			handler.bind(card, file, {
				computeDrop: () => {
					throw new Error("drop boom");
				},
				computeKey: () => [entry()],
				onDragEnd,
			});

			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointerup", 110, 100);
			window.removeEventListener("error", onWindowError);

			expect(onDragEnd).toHaveBeenCalledOnce();
		});

		it("keeps a key move and announces the default text when describeKeyMove throws", async () => {
			const card = makeCard(host);
			handler.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => {
					throw new Error("text boom");
				},
			});

			keyDown(card, "ArrowRight");
			await vi.runAllTimersAsync();

			expect(onWrite).toHaveBeenCalledOnce();
			expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
		});
	});

	describe("describeKeyMove text across coalesced moves", () => {
		let slow: InteractionHandler;

		beforeEach(() => {
			slow = new InteractionHandler(new App(), host, {
				onWrite,
				onAfter: vi.fn(),
				announce,
				debounceMs: 100,
				dragThreshold: 5,
			});
		});

		afterEach(() => {
			slow.destroy();
		});

		it("a later key move without text drops the earlier move's text", async () => {
			const card = makeCard(host);
			const texts: (string | null)[] = ["A", null];
			slow.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => texts.shift() ?? null,
			});

			keyDown(card, "ArrowRight");
			keyDown(card, "ArrowLeft"); // before the 100 ms timer fires
			await vi.runAllTimersAsync();

			expect(onWrite).toHaveBeenCalledOnce();
			expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
		});

		it("a pointer drop after a key move with text announces nothing", async () => {
			const card = makeCard(host);
			slow.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => "A",
			});

			keyDown(card, "ArrowRight");
			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointerup", 110, 100);
			await vi.runAllTimersAsync();

			expect(onWrite).toHaveBeenCalledOnce();
			expect(announce).not.toHaveBeenCalled();
		});

		it("a key move without text after a drop that followed a key move with text announces the default", async () => {
			const card = makeCard(host);
			const texts: (string | null)[] = ["A", null];
			slow.bind(card, file, {
				computeDrop: () => [entry()],
				computeKey: () => [entry()],
				describeKeyMove: () => texts.shift() ?? null,
			});

			keyDown(card, "ArrowRight");
			pointer("pointerdown", 100, 100, card);
			pointer("pointermove", 110, 100);
			pointer("pointerup", 110, 100);
			keyDown(card, "ArrowLeft");
			await vi.runAllTimersAsync();

			expect(announce).toHaveBeenCalledExactlyOnceWith(`Updated ${file.basename}: status=done`);
		});
	});
});

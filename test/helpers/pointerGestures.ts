/**
 * pointerGestures — a Board drag in jsdom, as the integration suites drive it (#152).
 *
 * jsdom has no layout, so the drop target comes from a stubbed `document.elementFromPoint`: like
 * the browser, it answers only an element that is in the document. `installPointer()` installs the
 * stub (and a PointerEvent class where jsdom lacks one); the returned pointer moves, presses and
 * releases over whichever element a step names.
 */

export interface Pointer {
	/** Press on `el` and move past the drag threshold: the drag is armed. */
	startDrag(el: HTMLElement): void;
	/** Move over `onto` and release there. */
	endDrag(onto: Element): void;
	/** A whole drag of `el` onto `onto`. */
	drag(el: HTMLElement, onto: Element): void;
	/** Nothing under the pointer (between tests). */
	reset(): void;
}

const event = (type: string, x: number): PointerEvent =>
	new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 1 });

/** Install the PointerEvent shim and the `elementFromPoint` stub; call once at module level. */
export function installPointer(): Pointer {
	if (typeof globalThis.PointerEvent === "undefined") {
		(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class PointerEvent extends MouseEvent {};
	}
	let under: Element | null = null;
	Object.defineProperty(document, "elementFromPoint", {
		value: (): Element | null => (under?.isConnected === true ? under : null),
		writable: true,
		configurable: true,
	});
	const startDrag = (el: HTMLElement): void => {
		el.dispatchEvent(event("pointerdown", 100));
		window.dispatchEvent(event("pointermove", 120));
	};
	const endDrag = (onto: Element): void => {
		under = onto;
		window.dispatchEvent(event("pointermove", 121));
		window.dispatchEvent(event("pointerup", 121));
	};
	return {
		startDrag,
		endDrag,
		drag: (el, onto) => { startDrag(el); endDrag(onto); },
		reset: () => { under = null; },
	};
}

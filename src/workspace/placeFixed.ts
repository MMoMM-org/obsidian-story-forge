/**
 * placeFixed — place a `position: fixed` element next to an anchor (spec 021 T3.1).
 *
 * Extracted from the +N hover list (spec 018) so the layout panel shares it. The element
 * reads its position from the CSS custom properties `--sf-kb-more-top` / `--sf-kb-more-left`.
 * Obsidian's workspace leaf is a containing block for fixed descendants (CSS `contain` or a
 * transform), so coordinates are viewport coordinates shifted by that origin. The window
 * size comes from `win`, the anchor's own window, so popout windows work.
 *
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Directory Map, Technical Debt
 */

/** Gap between the anchor and the placed element. */
const OFFSET_PX = 2;

/**
 * Under `anchor`, or above it when the window has too little room below (below when it fits
 * neither). Left-aligned with `anchor`, moved left as far as needed to end inside the window,
 * but never past its left edge. All in viewport coordinates, then shifted by the containing
 * block's origin.
 */
export function placeFixed(el: HTMLElement, anchor: HTMLElement, win: Window): void {
	const rect = anchor.getBoundingClientRect();
	const height = el.offsetHeight;
	const below = rect.bottom + OFFSET_PX;
	const above = rect.top - OFFSET_PX - height;
	const fitsBelow = below + height <= win.innerHeight;
	const top = fitsBelow || above < 0 ? below : above;
	const left = Math.max(0, Math.min(rect.left, win.innerWidth - el.offsetWidth));
	const origin = fixedOrigin(el);
	setPosition(el, top - origin.top, left - origin.left);
}

/**
 * Where `top: 0; left: 0` puts the fixed element in the viewport. An ancestor with CSS
 * `contain` or a transform (Obsidian's workspace leaf) becomes the containing block of
 * fixed descendants, so the element's coordinates start at that ancestor, not the viewport.
 */
function fixedOrigin(el: HTMLElement): { top: number; left: number } {
	setPosition(el, 0, 0);
	const { top, left } = el.getBoundingClientRect();
	return { top, left };
}

function setPosition(el: HTMLElement, top: number, left: number): void {
	el.setCssProps({
		"--sf-kb-more-top": `${top}px`,
		"--sf-kb-more-left": `${left}px`,
	});
}

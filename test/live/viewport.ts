/**
 * Pure viewport arithmetic for full-content captures (live-testing.md §6).
 *
 * Chromium refuses screenshots above about 16000 device px, so the viewport grows to the measured
 * content up to that cap; beyond it the scroller is captured in tiles. Never truncate silently.
 */
import type { WindowSize } from "./config";
import type { Device } from "./mockups";

export const DEVICE_PX_LIMIT = 16000;

export interface DeviceMetrics {
	readonly width: number;
	readonly height: number;
	readonly dpr: number;
	readonly mobile: boolean;
}

/** The metrics each device is captured at; `desktop` follows the configured window. */
export function metricsFor(device: Device, desktop: WindowSize): DeviceMetrics {
	if (device === "phone") return { width: 390, height: 844, dpr: 2, mobile: true };
	if (device === "narrow") return { width: 400, height: 900, dpr: 2, mobile: false };
	return { width: desktop.width, height: desktop.height, dpr: 1, mobile: false };
}

/** The tallest CSS height a capture may have at `dpr`. */
export function cssCap(dpr: number): number {
	if (!(dpr > 0)) throw new Error(`dpr must be positive, got ${dpr}`);
	return Math.floor(DEVICE_PX_LIMIT / dpr);
}

/** Content cut off by a clipping box: judged without a margin (live-testing.md §6). */
export function isCutOff(content: number, client: number): boolean {
	return content > client + 1;
}

export interface Fit {
	readonly height: number;
	/** True when the content is taller than the cap: tiles follow. */
	readonly capped: boolean;
}

/**
 * The viewport height that shows `overflow` more CSS px than `base` (the device height), never
 * below `base` and never above the cap.
 */
export function fitHeight(base: number, overflow: number, dpr: number): Fit {
	const cap = cssCap(dpr);
	const want = Math.ceil(base + Math.max(0, overflow));
	return want > cap ? { height: cap, capped: true } : { height: Math.max(base, want), capped: false };
}

/** Scroll offsets for tiles of `view` px over `total` px of scrollable content. */
export function tileOffsets(total: number, view: number): number[] {
	if (!(view > 0)) throw new Error(`tile height must be positive, got ${view}`);
	const out: number[] = [];
	for (let top = 0; top < total; top += view) out.push(top);
	return out.length === 0 ? [0] : out;
}

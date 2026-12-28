import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodePng, meanBrightness, themeMismatch, themeSettled, type ThemeSample } from "../live/png";
import { cssCap, fitHeight, isCutOff, metricsFor, tileOffsets } from "../live/viewport";

/** A minimal PNG encoder (no CRC check on decode), applying `filterOf(y)` to each row. */
function encodePng(width: number, height: number, bpp: number, pixel: (x: number, y: number) => number[], filterOf: (y: number) => number): Buffer {
	const stride = width * bpp;
	const raw: number[] = [];
	let prev = new Array<number>(stride).fill(0);
	for (let y = 0; y < height; y++) {
		const row: number[] = [];
		for (let x = 0; x < width; x++) row.push(...pixel(x, y));
		const f = filterOf(y);
		raw.push(f);
		for (let i = 0; i < stride; i++) {
			const a = i >= bpp ? (row[i - bpp] ?? 0) : 0;
			const b = prev[i] ?? 0;
			const c = i >= bpp ? (prev[i - bpp] ?? 0) : 0;
			const p = a + b - c;
			const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
			const pred = [0, a, b, (a + b) >> 1, pr][f] ?? 0;
			raw.push(((row[i] ?? 0) - pred) & 0xff);
		}
		prev = row;
	}
	const chunk = (type: string, body: Buffer): Buffer => {
		const len = Buffer.alloc(4);
		len.writeUInt32BE(body.length);
		return Buffer.concat([len, Buffer.from(type, "ascii"), body, Buffer.alloc(4)]);
	};
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = bpp === 4 ? 6 : 2;
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", ihdr),
		chunk("IDAT", deflateSync(Buffer.from(raw))),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

const gradient = (x: number, y: number): number[] => [(x * 37 + y) & 0xff, (y * 11) & 0xff, (x ^ y) & 0xff, 255];

describe("decodePng", () => {
	it("reverses all five row filters", () => {
		const png = decodePng(encodePng(7, 5, 4, gradient, (y) => y % 5));
		expect(png).toMatchObject({ width: 7, height: 5, bpp: 4 });
		for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) {
			const at = (y * 7 + x) * 4;
			expect([...png.pixels.subarray(at, at + 4)]).toEqual(gradient(x, y));
		}
	});

	it("refuses a file that is not a PNG", () => {
		expect(() => decodePng(Buffer.from("GIF89a"))).toThrow(/not a PNG/);
	});
});

describe("meanBrightness and themeMismatch", () => {
	const flat = (v: number): Buffer => encodePng(20, 20, 3, () => [v, v, v], () => 1);

	it("measures a white and a near-black image", () => {
		expect(meanBrightness(decodePng(flat(255)))).toBeCloseTo(255, 0);
		expect(meanBrightness(decodePng(flat(30)))).toBeCloseTo(30, 0);
	});

	it("samples a grid, so a half-dark image reads as the middle", () => {
		const half = encodePng(40, 40, 3, (x) => (x < 20 ? [0, 0, 0] : [255, 255, 255]), () => 0);
		expect(meanBrightness(decodePng(half))).toBeCloseTo(127.5, 0);
	});

	it("refuses a light image named dark and a dark one named light", () => {
		expect(themeMismatch("dark", 221)).toMatch(/too bright/);
		expect(themeMismatch("light", 40)).toMatch(/too dark/);
		expect(themeMismatch("dark", 47)).toBeNull();
		expect(themeMismatch("light", 221)).toBeNull();
	});
});

describe("viewport", () => {
	it("captures each device at its metrics", () => {
		expect(metricsFor("phone", { width: 1920, height: 1200 })).toEqual({ width: 390, height: 844, dpr: 2, mobile: true });
		expect(metricsFor("narrow", { width: 1920, height: 1200 }).width).toBe(400);
		expect(metricsFor("desktop", { width: 1280, height: 800 })).toEqual({ width: 1280, height: 800, dpr: 1, mobile: false });
	});

	it("caps at 16000 device px", () => {
		expect(cssCap(1)).toBe(16000);
		expect(cssCap(2)).toBe(8000);
		expect(() => cssCap(0)).toThrow();
	});

	it("grows to the overflow, never shrinks below the device, and caps", () => {
		expect(fitHeight(844, 0, 2)).toEqual({ height: 844, capped: false });
		expect(fitHeight(844, 300.2, 2)).toEqual({ height: 1145, capped: false });
		expect(fitHeight(844, -50, 2)).toEqual({ height: 844, capped: false });
		expect(fitHeight(1200, 20000, 1)).toEqual({ height: 16000, capped: true });
	});

	it("judges cut-off without a margin", () => {
		expect(isCutOff(101, 100)).toBe(false);
		expect(isCutOff(101.5, 100)).toBe(true);
	});

	it("tiles the scroller", () => {
		expect(tileOffsets(2500, 1000)).toEqual([0, 1000, 2000]);
		expect(tileOffsets(0, 1000)).toEqual([0]);
		expect(() => tileOffsets(10, 0)).toThrow();
	});
});

describe("themeSettled (#141: every window, not just the main one)", () => {
	const light = (lum = 240): ThemeSample => ({ themed: true, lum });
	const dark = (lum = 32): ThemeSample => ({ themed: true, lum });

	it("settles when every window has the class, a fitting background, and the same sample twice", () => {
		expect(themeSettled("light", [light(), light(245)], [light(), light(245)])).toBe(true);
		expect(themeSettled("dark", [dark()], [dark()])).toBe(true);
	});

	it("waits while the Settings window still draws the old theme", () => {
		const settingsStillDark: ThemeSample = { themed: false, lum: 32 };
		expect(themeSettled("light", [light(), settingsStillDark], [light(), settingsStillDark])).toBe(false);
		// The class decides even when the background already looks light (a CSS snippet, a community theme).
		const unthemed: ThemeSample = { themed: false, lum: 240 };
		expect(themeSettled("light", [light(), unthemed], [light(), unthemed])).toBe(false);
	});

	it("waits while a window has the class but its background has not turned yet", () => {
		expect(themeSettled("light", [light(), { themed: true, lum: 32 }], [light(), { themed: true, lum: 32 }])).toBe(false);
		expect(themeSettled("dark", [{ themed: true, lum: 200 }], [{ themed: true, lum: 200 }])).toBe(false);
	});

	it("waits for a stable sample: no previous one, a changed one, or a window that came or went", () => {
		expect(themeSettled("light", [light()], null)).toBe(false);
		expect(themeSettled("light", [light(240)], [light(230)])).toBe(false);
		expect(themeSettled("light", [light(), light()], [light()])).toBe(false);
		expect(themeSettled("light", [light()], [light(), light()])).toBe(false);
	});

	it("never settles on no window at all", () => {
		expect(themeSettled("light", [], [])).toBe(false);
	});
});

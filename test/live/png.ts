/**
 * PNG decode and brightness, no dependency (live-testing.md §6 Themes).
 *
 * `changeTheme` is asynchronous and DOM checks can pass on a stale frame, so every capture is
 * checked in its pixels: mean brightness over a row × column grid (a flat index step aliases with
 * the width). Measured on the reference run: light 221–255, dark ≤ 47.
 */
import { inflateSync } from "node:zlib";

export interface DecodedPng {
	readonly width: number;
	readonly height: number;
	/** Bytes per pixel (8-bit RGB = 3, RGBA = 4, gray = 1, gray+alpha = 2). */
	readonly bpp: number;
	/** Unfiltered scanlines, `width * bpp` bytes each. */
	readonly pixels: Uint8Array;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 4: 2, 6: 4 };

export const DARK_MAX = 110;
export const LIGHT_MIN = 140;

interface Header { width: number; height: number; bpp: number }

function readHeader(ihdr: Buffer): Header {
	const bitDepth = ihdr[8];
	const colorType = ihdr[9] ?? -1;
	const channels = CHANNELS[colorType];
	if (bitDepth !== 8 || channels === undefined || ihdr[12] !== 0) {
		throw new Error(`unsupported PNG: bit depth ${bitDepth}, colour type ${colorType}, interlace ${ihdr[12]}`);
	}
	return { width: ihdr.readUInt32BE(0), height: ihdr.readUInt32BE(4), bpp: channels };
}

function chunks(buf: Buffer): { header: Header; data: Buffer } {
	if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
	let header: Header | null = null;
	const idat: Buffer[] = [];
	for (let at = 8; at < buf.length;) {
		const len = buf.readUInt32BE(at);
		const type = buf.toString("ascii", at + 4, at + 8);
		const body = buf.subarray(at + 8, at + 8 + len);
		if (type === "IHDR") header = readHeader(body);
		else if (type === "IDAT") idat.push(body);
		else if (type === "IEND") break;
		at += 12 + len;
	}
	if (header === null) throw new Error("PNG has no IHDR");
	return { header, data: inflateSync(Buffer.concat(idat)) };
}

function paeth(a: number, b: number, c: number): number {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	if (pa <= pb && pa <= pc) return a;
	return pb <= pc ? b : c;
}

function unfilterRow(filter: number, row: Uint8Array, prev: Uint8Array, bpp: number): void {
	for (let i = 0; i < row.length; i++) {
		const a = i >= bpp ? (row[i - bpp] ?? 0) : 0;
		const b = prev[i] ?? 0;
		const c = i >= bpp ? (prev[i - bpp] ?? 0) : 0;
		const x = row[i] ?? 0;
		if (filter === 1) row[i] = (x + a) & 0xff;
		else if (filter === 2) row[i] = (x + b) & 0xff;
		else if (filter === 3) row[i] = (x + ((a + b) >> 1)) & 0xff;
		else if (filter === 4) row[i] = (x + paeth(a, b, c)) & 0xff;
		else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
	}
}

export function decodePng(buf: Buffer): DecodedPng {
	const { header, data } = chunks(buf);
	const stride = header.width * header.bpp;
	const pixels = new Uint8Array(stride * header.height);
	let prev = new Uint8Array(stride);
	for (let y = 0; y < header.height; y++) {
		const start = y * (stride + 1);
		const row = Uint8Array.from(data.subarray(start + 1, start + 1 + stride));
		unfilterRow(data[start] ?? 0, row, prev, header.bpp);
		pixels.set(row, y * stride);
		prev = row;
	}
	return { width: header.width, height: header.height, bpp: header.bpp, pixels };
}

/** Mean luma (0–255) over a `grid × grid` sample of pixel centres. */
export function meanBrightness(png: DecodedPng, grid = 48): number {
	let sum = 0;
	let n = 0;
	for (let gy = 0; gy < grid; gy++) {
		const y = Math.min(png.height - 1, Math.floor(((gy + 0.5) * png.height) / grid));
		for (let gx = 0; gx < grid; gx++) {
			const x = Math.min(png.width - 1, Math.floor(((gx + 0.5) * png.width) / grid));
			const at = (y * png.width + x) * png.bpp;
			const r = png.pixels[at] ?? 0;
			const g = png.bpp >= 3 ? (png.pixels[at + 1] ?? 0) : r;
			const b = png.bpp >= 3 ? (png.pixels[at + 2] ?? 0) : r;
			sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
			n++;
		}
	}
	return n === 0 ? 0 : sum / n;
}

/** Null when the brightness fits the theme; otherwise why the image is refused. */
export function themeMismatch(theme: "light" | "dark", brightness: number): string | null {
	if (theme === "dark" && brightness >= DARK_MAX) return `dark capture too bright: ${brightness.toFixed(1)} ≥ ${DARK_MAX}`;
	if (theme === "light" && brightness <= LIGHT_MIN) return `light capture too dark: ${brightness.toFixed(1)} ≤ ${LIGHT_MIN}`;
	return null;
}

/** One window's theme state: whether its body carries the theme class, and its background's luminance. */
export interface ThemeSample {
	readonly themed: boolean;
	readonly lum: number;
}

/**
 * True when every window (main, Settings, popouts) carries `theme`, its background fits it, and the
 * samples equal the previous ones (the switch has stopped). On Obsidian 1.15 Settings is its own
 * window, and the theme reaches it later than the main one (#141).
 */
export function themeSettled(theme: "light" | "dark", now: readonly ThemeSample[], last: readonly ThemeSample[] | null): boolean {
	if (now.length === 0 || last === null || last.length !== now.length) return false;
	return now.every((w, i) =>
		w.themed && themeMismatch(theme, w.lum) === null && w.themed === last[i]?.themed && w.lum === last[i]?.lum);
}

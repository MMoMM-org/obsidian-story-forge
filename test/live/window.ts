/**
 * Size and place the main window (live-testing.md §3): leave fullscreen, un-maximize, wait, then
 * `setBounds` at the display's work area, never larger than it. Fallback: moveTo/resizeTo. The log
 * says which way worked.
 */
import type { WindowSize } from "./config";
import type { Driver } from "./driver";
import { lit } from "./page";

interface Placed {
	readonly via: string;
	readonly inner: readonly [number, number];
	readonly at: readonly [number, number];
}

export async function placeWindow(d: Driver, size: WindowSize): Promise<void> {
	const placed = await d.eval<Placed>(`(async () => {
const want = ${lit(size)};
try {
	const remote = require("@electron/remote");
	const win = remote.getCurrentWindow();
	if (win.isFullScreen()) win.setFullScreen(false);
	if (win.isMaximized()) win.unmaximize();
	await new Promise((r) => setTimeout(r, 300));
	const wa = remote.screen.getDisplayMatching(win.getBounds()).workArea;
	win.setBounds({ x: wa.x, y: wa.y, width: Math.min(want.width, wa.width), height: Math.min(want.height, wa.height) });
	await new Promise((r) => setTimeout(r, 300));
	return { via: "BrowserWindow.setBounds", inner: [innerWidth, innerHeight], at: [wa.x, wa.y] };
} catch (e) {
	window.moveTo(screen.availLeft ?? 0, screen.availTop ?? 0);
	window.resizeTo(Math.min(want.width, screen.availWidth), Math.min(want.height, screen.availHeight));
	await new Promise((r) => setTimeout(r, 300));
	return { via: "moveTo/resizeTo (" + String(e) + ")", inner: [innerWidth, innerHeight], at: [screenX, screenY] };
}
})()`);
	d.log.line(`[live] window ${size.width}x${size.height} via ${placed.via} (inner ${placed.inner.join("x")}) at ${placed.at.join(",")}`);
}

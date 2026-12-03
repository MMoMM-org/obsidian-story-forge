/**
 * Waits and actions on top of page.ts (live-testing.md §5).
 *
 * - `until(probe, accept, what)` polls; a failed wait throws with what it expected, the last value
 *   seen and a window probe (modals, prompts, notices, active leaf, body classes, mobile emulation).
 * - Never read a file once right after an action: poll (`until`).
 * - `closeAll` closes modals (close button → Escape from inside the modal → backdrop click),
 *   the settings, menus and notices, then verifies nothing is left and throws with the names.
 */
import type { CdpClient } from "./cdp";
import { clickEl, exists, lit, noticeTexts, openOverlays, pressEscape, snippet, typeInto } from "./page";
import type { RunLog } from "./runLog";

export const PAUSE = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Settings › Story Forge's sub-pages, by their id in `SettingsTab.reveal` (spec 013). */
export type SettingsPageId = "library" | "entity-tags";
const PAGE_NAME: Readonly<Record<SettingsPageId, string>> = { library: "Library", "entity-tags": "Entity tags" };

export class Driver {
	constructor(private readonly cdp: CdpClient, readonly log: RunLog) {}

	eval<T>(expr: string, timeoutMs?: number): Promise<T> {
		return this.cdp.evaluate<T>(expr, timeoutMs);
	}

	/** Evaluate a snippet body with the prelude. */
	run<T>(body: string, timeoutMs?: number): Promise<T> {
		return this.eval<T>(snippet(body), timeoutMs);
	}

	async until<T>(probe: string, accept: (v: T) => boolean, what: string, timeoutMs = 15_000): Promise<T> {
		const end = Date.now() + timeoutMs;
		let last: T | undefined;
		let lastErr: unknown = null;
		while (Date.now() < end) {
			try {
				last = await this.eval<T>(probe);
				if (accept(last)) return last;
			} catch (err) {
				lastErr = err;
			}
			await PAUSE(150);
		}
		const state = await this.windowProbe().catch((e: unknown) => `(probe failed: ${String(e)})`);
		const msg = `timed out after ${timeoutMs} ms waiting for ${what}\nlast value: ${JSON.stringify(last)}${lastErr === null ? "" : `\nlast error: ${String(lastErr)}`}\nwindow: ${state}`;
		this.log.line(`[live] FAIL ${msg}`);
		throw new Error(msg);
	}

	/** Wait until a visible `sel` (containing `text`) exists. */
	untilVisible(sel: string, text?: string, timeoutMs?: number): Promise<boolean> {
		return this.until<boolean>(exists(sel, text), (v) => v, `${sel}${text === undefined ? "" : ` containing "${text}"`}`, timeoutMs);
	}

	untilGone(sel: string, timeoutMs?: number): Promise<boolean> {
		return this.until<boolean>(exists(sel), (v) => !v, `${sel} to close`, timeoutMs);
	}

	/** Click the first visible `sel` (containing / equal to `text`), waiting for it to appear. */
	click(sel: string, text?: string, exact = false, timeoutMs?: number): Promise<boolean> {
		return this.until<boolean>(clickEl(sel, text, exact), (v) => v, `clickable ${sel}${text === undefined ? "" : ` "${text}"`}`, timeoutMs);
	}

	type(sel: string, value: string, commit: "enter" | "change" | "none"): Promise<boolean> {
		return this.until<boolean>(typeInto(sel, value, commit), (v) => v, `input ${sel}`);
	}

	async command(id: string): Promise<void> {
		const ok = await this.eval<boolean>(`app.commands.executeCommandById(${lit(id)})`);
		if (ok !== true) throw new Error(`command ${id} did not run (unknown or not available here)`);
		this.log.line(`[live] command ${id}`);
	}

	notices(): Promise<string[]> {
		return this.eval<string[]>(noticeTexts());
	}

	/** Wait for a notice containing `text`; returns its text. */
	async untilNotice(text: string, timeoutMs?: number): Promise<string> {
		// Every notice seen while waiting goes into the failure: a short one ("Nothing to undo") is
		// gone by the timeout.
		const seen = new Set<string>();
		const all = await this.until<string[]>(noticeTexts(), (n) => {
			for (const t of n) seen.add(t);
			return n.some((t) => t.includes(text));
		}, `a notice containing "${text}"`, timeoutMs).catch((err: unknown) => {
			throw new Error(`${err instanceof Error ? err.message : String(err)}\nnotices seen while waiting: ${JSON.stringify([...seen])}`);
		});
		return all.find((t) => t.includes(text)) ?? "";
	}

	/**
	 * Open Settings › Story Forge on a sub-page the way a writer gets there from a deep link: the
	 * plugin's own `reveal` highlights the page's entry on the root page (#75), then the entry is
	 * clicked. `opts` is what the page shows once open (a configure panel, a focused tag field).
	 */
	async openSettings(page: SettingsPageId, opts: { focus?: string; configure?: string } = {}): Promise<void> {
		const how = await this.run<string>(`
app.setting.open();
app.setting.openTabById("story-forge");
const t = (app.setting.pluginTabs ?? []).find((x) => x.id === "story-forge") ?? app.setting.activeTab;
if (!t || typeof t.reveal !== "function") return "no story-forge settings tab";
t.reveal(${lit(page)}, ${lit(opts)});
return "ok";`);
		if (how !== "ok") throw new Error(`could not open settings: ${how}`);
		const name = PAGE_NAME[page];
		await this.until<boolean>(snippet(`return __all(".modal .setting-item.sf-entry-highlight .setting-item-name").some((n) => n.textContent === ${lit(name)});`), (v) => v, `the highlighted ${name} entry`);
		const opened = await this.run<boolean>(`
const row = __all(".modal .setting-item").find((r) => r.querySelector(".setting-item-name")?.textContent === ${lit(name)});
if (!row) return false;
row.click();
return true;`);
		if (!opened) throw new Error(`could not open the ${name} page`);
		await PAUSE(250);
	}

	async closeSettings(): Promise<void> {
		await this.eval("(() => { app.setting?.close?.(); return true; })()");
	}

	async dismissNotices(): Promise<void> {
		await this.run(`for (const n of __all(".notice")) n.click(); return true;`);
		await PAUSE(250);
	}

	/** Close everything a scenario may have left open; throw with the names of what stays. */
	async closeAll(): Promise<void> {
		for (let round = 0; round < 3; round++) {
			const o = await this.eval<Overlays>(openOverlays());
			if (isClear(o)) break;
			await this.run(`for (const b of __all(".modal-close-button")) if (__visible(b)) b.click(); return true;`);
			await PAUSE(150);
			await this.eval(pressEscape());
			await PAUSE(150);
			await this.run(`for (const b of __all(".modal-bg")) b.click(); for (const m of __all(".menu")) m.remove(); return true;`);
			await this.closeSettings();
			await this.dismissNotices();
		}
		const left = await this.eval<Overlays>(openOverlays());
		if (!isClear(left)) throw new Error(`closeAll left ${JSON.stringify(left)} open`);
	}

	/** What the window shows: for failure messages. */
	async windowProbe(): Promise<string> {
		const o = await this.eval<Overlays>(openOverlays());
		const rest = await this.run<unknown>(`
const leaf = app.workspace.activeLeaf;
return {
	activeLeaf: leaf?.view?.getViewType?.() ?? null,
	leaves: (() => { const out = []; app.workspace.iterateAllLeaves((l) => out.push(l.view?.getViewType?.())); return out; })(),
	notices: __texts(".notice"),
	body: document.body.className,
	mobile: app.isMobile === true,
	settingsOpen: __all(".vertical-tab-content").some(__visible),
};`);
		return JSON.stringify({ ...o, ...(rest as object) });
	}
}

interface Overlays {
	readonly modals: readonly string[];
	readonly prompts: readonly string[];
	readonly menus: number;
	readonly notices: number;
}

function isClear(o: Overlays): boolean {
	return o.modals.length === 0 && o.prompts.length === 0 && o.menus === 0 && o.notices === 0;
}

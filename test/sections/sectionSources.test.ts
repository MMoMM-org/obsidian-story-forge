/**
 * sectionSources.test.ts — the synchronous inputs the Codex section plan reads while rendering
 * (spec 016 T3.5). View records come from an async store, so they are kept as a snapshot that
 * follows every store write; only the newest read may land.
 */
import { describe, expect, it, vi } from "vitest";
import { wireSectionSources } from "sections/sectionSources";
import type { ViewRecord } from "store/types";
import { DEFAULT_SETTINGS } from "types/index";

const rec = (name: string): ViewRecord => ({ kind: "section", source: `${name}.md` } as unknown as ViewRecord);

function fakeStore(first: Record<string, ViewRecord>) {
	const listeners = new Set<() => void>();
	let next: Promise<Record<string, ViewRecord>> = Promise.resolve(first);
	return {
		getViews: vi.fn(() => next),
		subscribe: vi.fn((cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; }),
		setNext(p: Promise<Record<string, ViewRecord>>): void { next = p; },
		fire(): void { for (const l of listeners) l(); },
		listeners,
	};
}

describe("wireSectionSources", () => {
	it("reads the views once loaded and passes settings and artifact records through", async () => {
		const store = fakeStore({ a: rec("a") });
		const artifacts = { "section/scenes-here": { path: "x.md" } } as never;
		const wired = wireSectionSources(store, () => DEFAULT_SETTINGS, () => artifacts);
		expect(wired.sources.views()).toEqual({});

		await wired.ready;

		expect(Object.keys(wired.sources.views())).toEqual(["a"]);
		expect(wired.sources.settings()).toBe(DEFAULT_SETTINGS);
		expect(wired.sources.artifacts()).toBe(artifacts);
	});

	it("follows store writes, and a slow older read cannot overwrite a newer one", async () => {
		const store = fakeStore({});
		const wired = wireSectionSources(store, () => DEFAULT_SETTINGS, () => ({}));
		await wired.ready;

		let releaseSlow: (v: Record<string, ViewRecord>) => void = () => {};
		store.setNext(new Promise((r) => { releaseSlow = r; }));
		store.fire();
		store.setNext(Promise.resolve({ fresh: rec("fresh") }));
		store.fire();
		await Promise.resolve();
		await Promise.resolve();
		releaseSlow({ stale: rec("stale") });
		await new Promise((r) => setTimeout(r, 0));

		expect(Object.keys(wired.sources.views())).toEqual(["fresh"]);
	});

	it("a hanging first read does not hold `ready`: it settles after the timeout, the snapshot fills when the read lands", async () => {
		vi.useFakeTimers();
		try {
			const store = fakeStore({});
			let release: (v: Record<string, ViewRecord>) => void = () => {};
			store.setNext(new Promise((r) => { release = r; }));
			const wired = wireSectionSources(store, () => DEFAULT_SETTINGS, () => ({}), { readyTimeoutMs: 50 });
			let settled = false;
			void wired.ready.then(() => { settled = true; });

			await vi.advanceTimersByTimeAsync(49);
			expect(settled).toBe(false);
			await vi.advanceTimersByTimeAsync(1);
			expect(settled).toBe(true);
			expect(wired.sources.views()).toEqual({});

			release({ late: rec("late") });
			await vi.advanceTimersByTimeAsync(0);
			expect(Object.keys(wired.sources.views())).toEqual(["late"]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("a late first read cannot overwrite a newer read that landed after the timeout", async () => {
		vi.useFakeTimers();
		try {
			const store = fakeStore({});
			let releaseFirst: (v: Record<string, ViewRecord>) => void = () => {};
			store.setNext(new Promise((r) => { releaseFirst = r; }));
			const wired = wireSectionSources(store, () => DEFAULT_SETTINGS, () => ({}), { readyTimeoutMs: 50 });
			await vi.advanceTimersByTimeAsync(50);
			await wired.ready;

			store.setNext(Promise.resolve({ fresh: rec("fresh") }));
			store.fire();
			await vi.advanceTimersByTimeAsync(0);
			releaseFirst({ stale: rec("stale") });
			await vi.advanceTimersByTimeAsync(0);

			expect(Object.keys(wired.sources.views())).toEqual(["fresh"]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("dispose stops following the store", async () => {
		const store = fakeStore({});
		const wired = wireSectionSources(store, () => DEFAULT_SETTINGS, () => ({}));
		await wired.ready;
		wired.dispose();
		expect(store.listeners.size).toBe(0);
	});

	it("settingsSaved runs the feed's listeners, which read the settings through the feed; unsubscribed ones are not run", async () => {
		const store = fakeStore({});
		const settings = { codexSections: {} };
		const wired = wireSectionSources(store, () => settings, () => ({}));
		await wired.ready;
		const seen: unknown[] = [];
		const off = wired.feed.onRefreshed(() => { seen.push(wired.feed.settings()); });

		wired.settingsSaved();
		expect(seen).toEqual([settings]);
		expect(store.getViews).toHaveBeenCalledTimes(1); // a save is not a store read

		off();
		wired.settingsSaved();
		expect(seen).toHaveLength(1);
	});

	it("a throwing listener does not stop the others, and settingsSaved does not throw", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const wired = wireSectionSources(fakeStore({}), () => DEFAULT_SETTINGS, () => ({}));
		await wired.ready;
		const second = vi.fn();
		wired.feed.onRefreshed(() => { throw new Error("boom"); });
		wired.feed.onRefreshed(second);

		expect(() => wired.settingsSaved()).not.toThrow();
		expect(second).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});
});

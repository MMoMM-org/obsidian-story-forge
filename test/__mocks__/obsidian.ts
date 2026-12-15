/**
 * Obsidian API mock for unit testing.
 *
 * Convergent shape from Kado v0.7.x and miyo-tomo-hashi: realistic enough
 * that SettingsTab UI tests, Modal/View tests, and lifecycle/cleanup tests
 * can run without an actual Obsidian runtime. Extend as needed when adding
 * new Obsidian API usage.
 *
 * Key behaviours:
 * - Obsidian's element helpers (`createEl/createDiv/createSpan/appendText/
 *   empty/addClass/removeClass/toggleClass/hide/show/toggle`) are installed ONCE on
 *   `HTMLElement.prototype`, the way the real app provides them, so every
 *   element has them however it was created. `augmentEl()` is a retained
 *   no-op kept for its many call sites.
 * - Setting + UI components (Text/Toggle/Button/Dropdown) attach real DOM
 *   nodes and fire real events, so tests can dispatch clicks and inputs
 *   against `inputEl` / `toggleEl` / `buttonEl` / `selectEl`.
 * - Plugin: tracks register() callbacks; `_runCleanup()` simulates onunload.
 * - Notice: tracks instances via `Notice._instances` (reset with `Notice._reset()`).
 * - ItemView: abstract base class for sidebar panels.
 * - Workspace: full mock with event registration tracking.
 * - debounce: controllable test debounce via vi.useFakeTimers().
 */

import { vi, type Mock } from "vitest";
import { parse as yamlParse, stringify as yamlStringify } from "yaml";
import type { DataviewApi, DataviewDataArray, DataviewLink } from "../../src/types/dataview";

// --- Obsidian globals not present in jsdom ---

/**
 * activeDocument / activeWindow — Obsidian's popout-window-aware document and
 * window references. In tests (jsdom) there is only one document/window, so we
 * expose them as globals to match Obsidian's runtime API without requiring
 * @types/obsidian changes.
 *
 * The `declare let` statements mirror the real obsidian.d.ts global declarations
 * so that src/ code referencing activeWindow/activeDocument typechecks under
 * tsconfig.test.json (which aliases "obsidian" → this file).
 */
if (typeof (globalThis as Record<string, unknown>).activeDocument === "undefined") {
	(globalThis as Record<string, unknown>).activeDocument = document;
}
if (typeof (globalThis as Record<string, unknown>).activeWindow === "undefined") {
	(globalThis as Record<string, unknown>).activeWindow = window;
}

/**
 * The subset of Obsidian's `DomElementInfo` this mock implements, plus the two
 * members it deliberately REFUSES (see `applyElementInfo`).
 */
interface MockDomElementInfo {
	cls?: string | string[];
	text?: string;
	type?: string;
	placeholder?: string;
	value?: string;
	href?: string;
	attr?: Record<string, string>;
	title?: string;
	/** Not implemented — throws. Would otherwise change DOM ORDER silently. */
	prepend?: boolean;
	/** Not implemented — throws. Would otherwise change the PARENT silently. */
	parent?: Node;
}

/**
 * Apply Obsidian's `DomElementInfo` to a freshly created child.
 *
 * Two deliberate choices, both about failing loudly rather than diverging from
 * a vault:
 *
 *  - **`cls` accepts a string OR an array**, and an array is joined with a
 *    SPACE. Ignoring the array form produced `class="a,b"` here and `"a b"` in
 *    Obsidian — a difference every `querySelector(".a")` in the suite would
 *    have silently disagreed about.
 *  - **`prepend`, `parent` and the trailing `callback` throw.** They are the
 *    dangerous ones precisely because ignoring them fails QUIETLY: the element
 *    still appears, just in the wrong place or the wrong parent, so tests pass
 *    while the vault renders something else. No `src/` module uses them today,
 *    which is exactly why refusing them costs nothing now.
 */
function applyElementInfo(child: HTMLElement, info?: MockDomElementInfo | string): void {
	if (info === undefined) return;
	if (typeof info === "string") {
		// Obsidian's shorthand: `createDiv("my-cls")` === `{ cls: "my-cls" }`.
		child.className = info;
		return;
	}
	if (info.prepend !== undefined) {
		throw new Error("obsidian mock: DomElementInfo.prepend is not implemented (it would fail quietly — implement it here before using it)");
	}
	if (info.parent !== undefined) {
		throw new Error("obsidian mock: DomElementInfo.parent is not implemented (it would fail quietly — implement it here before using it)");
	}
	if (info.cls !== undefined) child.className = Array.isArray(info.cls) ? info.cls.join(" ") : info.cls;
	if (info.text !== undefined) child.textContent = info.text;
	if (info.type !== undefined) (child as HTMLInputElement).type = info.type;
	if (info.placeholder !== undefined) (child as HTMLInputElement).placeholder = info.placeholder;
	if (info.value !== undefined) (child as HTMLInputElement).value = info.value;
	if (info.href !== undefined) (child as HTMLAnchorElement).href = info.href;
	if (info.title !== undefined) child.title = info.title;
	if (info.attr !== undefined) {
		for (const [k, v] of Object.entries(info.attr)) child.setAttribute(k, v);
	}
}

/** The real API takes a trailing callback; the mock refuses it rather than dropping it. */
function rejectCallback(callback: unknown): void {
	if (callback !== undefined) {
		throw new Error("obsidian mock: the createEl/createDiv/createSpan callback is not implemented (it would fail quietly — implement it here before using it)");
	}
}

/**
 * Obsidian's element helpers, installed on `HTMLElement.prototype` — the way
 * the real app provides them (`obsidian.d.ts` declares `createEl`/`createDiv`
 * on `Node`, so in a vault EVERY element has them however it was created).
 *
 * The mock used to attach them per instance instead, from `augmentEl`, which
 * held only while every element in a test descended from an already-augmented
 * parent. It stopped holding once src/ modules mixed DOM styles: `codexTab.ts`
 * builds plain `activeDocument.createElement` nodes (deliberately — it keeps no
 * Obsidian dependency) while `timelineZoom.ts` calls `createEl` on whatever
 * host it is handed. That combination works in a vault and threw here, which
 * pushed a create-then-reparent workaround into `AnvilView` written for the
 * mock's benefit alone — the standing "the mock must match the real API" hazard
 * running backwards, the mock shaping shipped code. Installing on the prototype
 * removed both the false alarm and the workaround.
 *
 * `augmentEl` survives as a no-op for its many call sites; see its own
 * docstring for why keeping the body would have been worse than deleting it.
 */
function installElementHelpers(): void {
	const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
	if (proto["createDiv"] !== undefined) return;

	const create = function (
		this: HTMLElement,
		tag: string,
		info?: MockDomElementInfo | string,
		callback?: unknown,
	): HTMLElement {
		rejectCallback(callback);
		const child = document.createElement(tag);
		applyElementInfo(child, info);
		this.appendChild(child);
		return child;
	};

	proto["createEl"] = function (
		this: HTMLElement,
		tag: string,
		info?: MockDomElementInfo | string,
		callback?: unknown,
	): HTMLElement {
		return create.call(this, tag, info, callback);
	};

	proto["createDiv"] = function (
		this: HTMLElement,
		info?: MockDomElementInfo | string,
		callback?: unknown,
	): HTMLElement {
		return create.call(this, "div", info, callback);
	};

	proto["createSpan"] = function (
		this: HTMLElement,
		info?: MockDomElementInfo | string,
		callback?: unknown,
	): HTMLElement {
		return create.call(this, "span", info, callback);
	};

	proto["appendText"] = function (this: HTMLElement, text: string): void {
		this.appendChild(document.createTextNode(text));
	};

	// setText, as in obsidian.d.ts (Node.setText).
	proto["setText"] = function (this: HTMLElement, val: string | DocumentFragment): void {
		if (typeof val === "string") this.textContent = val;
		else this.replaceChildren(val);
	};

	proto["empty"] = function (this: HTMLElement): void {
		while (this.firstChild) this.removeChild(this.firstChild);
	};

	// setCssProps, as in obsidian.d.ts: each key is a CSS custom property
	// ("--sf-…") set through style.setProperty, so tests read it back with
	// style.getPropertyValue.
	proto["setCssProps"] = function (this: HTMLElement, props: Record<string, string>): void {
		for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
	};

	proto["addClass"] = function (this: HTMLElement, ...classes: string[]): void {
		this.classList.add(...classes);
	};

	proto["removeClass"] = function (this: HTMLElement, ...classes: string[]): void {
		this.classList.remove(...classes);
	};

	proto["toggleClass"] = function (this: HTMLElement, cls: string, force?: boolean): void {
		this.classList.toggle(cls, force);
	};

	// Visibility helpers, as Obsidian implements them: an inline `display`, so a
	// hidden element stays hidden whatever its classes set. `isShown()` is left
	// out on purpose: Obsidian reads layout (`offsetParent`), which jsdom lacks,
	// so tests assert on `style.display` instead.
	proto["hide"] = function (this: HTMLElement): void {
		this.style.display = "none";
	};

	proto["show"] = function (this: HTMLElement): void {
		this.style.display = "";
	};

	proto["toggle"] = function (this: HTMLElement, show: boolean): void {
		if (show) this.style.display = "";
		else this.style.display = "none";
	};
}

installElementHelpers();

/**
 * obsidian.d.ts `Node.instanceOf`: the cross-window `instanceof`. Like the real
 * one it checks against the constructor of the NODE'S OWN window, so an element
 * from another realm (a popout; an iframe in tests) answers true where the main
 * window's `instanceof` answers false. Obsidian installs it in every window, so
 * a test that builds a popout calls this on the iframe's window too.
 */
export function installInstanceOf(win: Window): void {
	const proto = (win as unknown as { Node: { prototype: Record<string, unknown> } }).Node.prototype;
	proto["instanceOf"] = function (this: Node, type: { name: string }): boolean {
		const own = (this.ownerDocument?.defaultView ?? window) as unknown as Record<string, new () => unknown>;
		const ctor = own[type.name];
		return ctor !== undefined && this instanceof ctor;
	};
}

installInstanceOf(window);

// --- Core types ---

/** Matches the real Obsidian PluginManifest interface. */
export type PluginManifest = {
	id: string;
	name: string;
	version: string;
	minAppVersion: string;
	author?: string;
	authorUrl?: string;
	description?: string;
	[k: string]: unknown;
};

/** Matches the real Obsidian IconName type (a string alias). */
export type IconName = string;

/** Matches the real Obsidian Loc interface (0-based line, column and offset). */
export interface Loc {
	line: number;
	col: number;
	offset: number;
}

/** Matches the real Obsidian Pos interface. */
export interface Pos {
	start: Loc;
	end: Loc;
}

/** Matches the real Obsidian TagCache (`tag` includes the `#`; `position` is required, as on CacheItem). */
export interface TagCache {
	tag: string;
	position: Pos;
}

/** Matches the real Obsidian Reference interface. */
export interface Reference {
	link: string;
	original: string;
	displayText?: string;
}

/** Matches the real Obsidian FrontmatterLinkCache interface. */
export interface FrontmatterLinkCache extends Reference {
	/** The frontmatter key, e.g. "pov", "characters.0", "location". */
	key: string;
}

export interface CachedMetadata {
	tags?: TagCache[];
	frontmatter?: Record<string, unknown>;
	frontmatterLinks?: FrontmatterLinkCache[];
}

// --- App & Workspace ---

/** Shape of the EventRef a Workspace/metadataCache `on()` call returns. */
interface MockEventRef {
	e: string;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	fn: (...args: any[]) => any;
	/** The emitter the ref came from — used by cleanup to call its `off`. */
	_emitter?: { off: (ref: MockEventRef) => void };
}

/**
 * `EventRef` — the real module exports this (obsidian.d.ts:2800) as an opaque
 * marker interface that `on()` returns and `registerEvent()` consumes. Any src
 * module that names the type in a signature (e.g. a `registerEvent` seam) fails
 * to compile against the mock without it, so it is exported here as an alias of
 * the concrete shape the mock's emitters actually hand out.
 */
export type EventRef = MockEventRef;

export class Component {
	/**
	 * Cleanup functions accumulated via the register* helpers. Running them
	 * (via _unload / _runCleanup) releases every listener/timer — mirroring the
	 * real Obsidian Component lifecycle, so tests can prove nothing leaks.
	 */
	protected _cleanupFns: Array<() => unknown> = [];

	/**
	 * Registered child components (faithful to real Obsidian Component.addChild).
	 * Exposed as `_children` for test-side inspection of child count / identity.
	 */
	_children: Component[] = [];

	/**
	 * addChild — mirrors real Obsidian Component.addChild<T extends Component>(component: T): T.
	 * Registers `component` as a child: stores it in `_children` and queues a cleanup
	 * so that when THIS component is unloaded, the child is also unloaded (removeChild).
	 * Returns the child (mirrors real API).
	 */
	addChild<T extends Component>(component: T): T {
		this._children.push(component);
		this._cleanupFns.push(() => { this.removeChild(component); });
		return component;
	}

	/**
	 * removeChild — mirrors real Obsidian Component.removeChild<T extends Component>(component: T): T.
	 * Unloads the child component and detaches it from `_children`. Returns the child.
	 */
	removeChild<T extends Component>(component: T): T {
		component._unload();
		const idx = this._children.indexOf(component);
		if (idx !== -1) this._children.splice(idx, 1);
		return component;
	}

	/**
	 * registerDomEvent — tracks registration AND wires the real DOM listener.
	 *
	 * The real Obsidian registerDomEvent attaches the listener AND stores it for
	 * cleanup on unload. The mock does the same: addEventListener is called so
	 * tests can dispatch real DOM events (click, keydown, etc.), and the call is
	 * tracked by vi.fn() so tests can assert it was used. The removeEventListener
	 * is queued as a cleanup so unload genuinely detaches the DOM handler.
	 *
	 * Mirrors the real API's three overloads (Window, Document, HTMLElement) so
	 * modules that register pointer/key listeners on activeWindow compile and run
	 * correctly in tests (CON-4 — pointer move/up need window-level tracking).
	 */
	registerDomEvent: {
		<K extends keyof WindowEventMap>(el: Window, type: K, callback: (this: HTMLElement, ev: WindowEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
		<K extends keyof DocumentEventMap>(el: Document, type: K, callback: (this: HTMLElement, ev: DocumentEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
		<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, callback: (this: HTMLElement, ev: HTMLElementEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
	} = vi.fn(
		(
			el: Window | Document | HTMLElement,
			type: string,
			listener: (ev: Event) => void,
			options?: boolean | AddEventListenerOptions,
		): void => {
			// The options reach the DOM as in the real API, so a capture-phase listener is one.
			(el as EventTarget).addEventListener(type, listener as EventListener, options);
			this._cleanupFns.push(() => {
				(el as EventTarget).removeEventListener(type, listener as EventListener, options);
			});
		},
	);

	registerInterval = vi.fn((id: number): number => {
		this._cleanupFns.push(() => { clearInterval(id); });
		return id;
	});

	/**
	 * registerEvent — tracks that events are registered through the Obsidian API
	 * AND queues the matching `off` so unload releases the workspace/metadataCache
	 * listener. Returns the EventRef it was passed (mirrors real Obsidian).
	 *
	 * This is what makes leak tests genuine: a listener wired via registerEvent is
	 * released on cleanup, but one wired raw (bypassing registerEvent) is not.
	 */
	registerEvent = vi.fn(
		(eventRef: unknown): unknown => {
			const ref = eventRef as MockEventRef | null;
			if (ref?._emitter) {
				this._cleanupFns.push(() => { ref._emitter!.off(ref); });
			}
			return eventRef;
		},
	);

	/**
	 * register — mirrors the real Obsidian Component.register(cb).
	 * Queues `cb` in _cleanupFns so it runs when the component is unloaded.
	 * This is the same behaviour as Plugin.register (which existed here before
	 * Component.register was promoted); Plugin's override is kept for now so
	 * existing test assertions on Plugin.register still pass.
	 */
	register = vi.fn((fn: () => unknown): void => {
		this._cleanupFns.push(fn);
	});

	/**
	 * load() — mirroring the real Obsidian Component.load().
	 * The real Component.load() calls onload() and sets _loaded=true.
	 * In tests, this is a no-op spy so assertions can verify it was called.
	 */
	load = vi.fn((): void => {});

	/**
	 * unload() — mirror of the real Obsidian Component.unload().
	 * Calls _unload() to run cleanup functions (same as the real implementation).
	 */
	unload = vi.fn((): void => {
		this._unload();
	});

	/** Run and clear every queued cleanup — simulates Obsidian unloading the component. */
	_unload(): void {
		const fns = this._cleanupFns;
		this._cleanupFns = [];
		for (const fn of fns) fn();
	}
}

/**
 * Workspace mock — faithful to the real Obsidian Workspace API shape.
 *
 * Tracks registered event listeners via on() so tests can assert
 * "registered via registerEvent" by inspecting _eventRegistrations.
 * onLayoutReady: calls the callback synchronously in the mock (no layout delay).
 */
/** `Workspace.getActiveViewOfType` as obsidian.d.ts types it, and a vitest Mock. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ActiveViewOfType = (<T>(type: abstract new (...args: any[]) => T) => T | null) & Mock;

export class Workspace {
	/** obsidian.d.ts `Workspace.containerEl` (0.9.7): the main window's workspace element. */
	containerEl: HTMLElement = document.createElement("div");
	/** Registered event name → callbacks (for test assertions). */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	_eventRegistrations: Map<string, Array<(...args: any[]) => any>> = new Map();

	on = vi.fn(
		(
			event: string,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			callback: (...args: any[]) => any,
		): MockEventRef => {
			if (!this._eventRegistrations.has(event)) {
				this._eventRegistrations.set(event, []);
			}
			this._eventRegistrations.get(event)!.push(callback);
			// _emitter back-ref lets Component.registerEvent queue this.off(ref).
			return { e: event, fn: callback, _emitter: this };
		},
	);

	/** Remove a previously-registered callback (called on component unload). */
	off = vi.fn((ref: MockEventRef): void => {
		const list = this._eventRegistrations.get(ref.e);
		if (!list) return;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const idx = list.indexOf(ref.fn as (...args: any[]) => any);
		if (idx !== -1) list.splice(idx, 1);
		if (list.length === 0) this._eventRegistrations.delete(ref.e);
	});

	/**
	 * When true, onLayoutReady() STORES callbacks instead of invoking them
	 * synchronously, so a test can assert behaviour before vs. after layout is
	 * ready. Opt-in so existing tests keep the synchronous default. Flush the
	 * stored callbacks with _flushLayoutReady().
	 */
	_deferLayoutReady = false;
	/** obsidian.d.ts `Workspace.layoutReady`: true once the layout has loaded. Tests may set it false. */
	layoutReady = true;
	/** Callbacks captured while _deferLayoutReady is true. */
	_layoutReadyCbs: Array<() => void> = [];

	/**
	 * Simulate layout-ready. Default: calls cb immediately (tests don't have a
	 * real layout cycle). If _deferLayoutReady is set, the cb is stored and only
	 * runs when _flushLayoutReady() is called — used to test layout-ready gating.
	 */
	onLayoutReady = vi.fn((cb: () => void): void => {
		if (this._deferLayoutReady) {
			this._layoutReadyCbs.push(cb);
			return;
		}
		cb();
	});

	/** Run and clear any callbacks captured while deferral was enabled. */
	_flushLayoutReady(): void {
		const cbs = this._layoutReadyCbs;
		this._layoutReadyCbs = [];
		for (const cb of cbs) cb();
	}

	getLeavesOfType = vi.fn((_type: string): WorkspaceLeaf[] => []);

	getRightLeaf = vi.fn(
		(_split: boolean): WorkspaceLeaf => new WorkspaceLeaf(),
	);

	revealLeaf = vi.fn(async (_leaf: WorkspaceLeaf): Promise<void> => {});

	getActiveFile = vi.fn((): TFile | null => null);

	detachLeavesOfType = vi.fn((_type: string): void => {});

	// Callable with obsidian.d.ts's signature, `<T extends View>(type: Constructor<T>) => T | null`
	// with `Constructor<T> = abstract new (...args: any[]) => T`, so a view class whose constructor
	// takes typed arguments (SidebarView) is accepted and the result is typed as that view. `vi.fn`
	// erases generics, hence the explicit type. The `View` bound is left out: the mock has no `View`
	// base class, and `npm run typecheck` checks src/ against the real d.ts.
	getActiveViewOfType: ActiveViewOfType = vi.fn((_type: unknown): unknown => null) as ActiveViewOfType;

	iterateAllLeaves = vi.fn((_cb: (leaf: WorkspaceLeaf) => void): void => {});

	openLinkText = vi.fn(
		async (
			_linktext: string,
			_sourcePath: string,
			_newLeaf?: boolean,
		): Promise<void> => {},
	);

	getLeaf = vi.fn((_newLeaf?: boolean | string): WorkspaceLeaf => new WorkspaceLeaf());

	/**
	 * Events.trigger (obsidian.d.ts: `trigger(name: string, ...data: unknown[]): void`)
	 * — Workspace extends Events. Spy-able, and it really dispatches to the
	 * handlers registered with `on`, which is what lets a test observe a
	 * `file-menu` subscriber being invoked.
	 */
	trigger = vi.fn((name: string, ...data: unknown[]): void => {
		this._trigger(name, ...data);
	});

	/** Trigger a registered event (used in tests to simulate Obsidian events). */
	_trigger(event: string, ...args: unknown[]): void {
		const callbacks = this._eventRegistrations.get(event) ?? [];
		for (const cb of callbacks) cb(...args);
	}
}

/** Minimal interface for the metadataCache methods MockFileManager needs. */
interface MetadataCacheTrigger {
	_trigger: (event: string, ...args: unknown[]) => void;
}

/**
 * MockFileManager — spy-able processFrontMatter backed by a per-path store.
 *
 * ADR-26: Tests can assert the exact fm mutation after a write, and a registered
 * `metadataCache.on("changed")` handler fires after each mutation.
 *
 * processFrontMatter is a vi.fn() so existing tests can use
 * `vi.mocked(app.fileManager.processFrontMatter).mockResolvedValue(undefined)`
 * (which overrides the default impl — the store is not consulted when the spy
 * is overridden, which is intentional and harmless).
 *
 * Helpers (_-prefixed, test-only):
 *   _setFrontmatter(path, obj) — pre-seed a file's frontmatter before a write
 *   _getFrontmatter(path)      — read back the stored frontmatter for assertions
 *
 * Real API shape (obsidian.d.ts:2954):
 *   processFrontMatter(file: TFile, fn: (fm: Record<string,unknown>) => void, options?: unknown): Promise<void>
 */
class MockFileManager {
	/** Per-path frontmatter store. Missing paths initialise to {}. */
	private _store: Map<string, Record<string, unknown>> = new Map();

	/** Back-reference to the owning App's metadataCache (set by App constructor). */
	_metadataCache: MetadataCacheTrigger | null = null;

	processFrontMatter: Mock = vi.fn(
		async (
			file: TFile,
			fn: (fm: Record<string, unknown>) => void,
			_options?: unknown,
		): Promise<void> => {
			// Run the mutator against the stored (or freshly-created) fm object.
			const fm = this._store.get(file.path) ?? {};
			fn(fm);
			this._store.set(file.path, fm);

			// Emit metadataCache "changed" so Phase 3/6 re-render round-trip tests work.
			this._metadataCache?._trigger("changed", file);
		},
	);

	/** obsidian.d.ts FileManager.renameFile / trashFile: spies, so a test can prove no note moved. */
	renameFile: Mock = vi.fn(async (_file: TAbstractFile, _newPath: string): Promise<void> => {});
	trashFile: Mock = vi.fn(async (_file: TAbstractFile): Promise<void> => {});

	/** Pre-seed a file's frontmatter. Copies the object so mutations are isolated. */
	_setFrontmatter(path: string, obj: Record<string, unknown>): void {
		this._store.set(path, { ...obj });
	}

	/** Read back a file's current frontmatter from the store. Returns {} when absent. */
	_getFrontmatter(path: string): Record<string, unknown> {
		return this._store.get(path) ?? {};
	}
}

export class App {
	vault = {
		getRoot: vi.fn(() => new TFolder()),
		getAbstractFileByPath: vi.fn(),
		getFileByPath: vi.fn(),
		read: vi.fn(),
		cachedRead: vi.fn(),
		create: vi.fn(),
		modify: vi.fn(),
		// process: atomic read-modify-write. The transform callback receives the
		// current file content as a string and must return the new content.
		// Tests stub this via vi.mocked(app.vault.process).mockImplementation(...)
		// when they need realistic behaviour; otherwise it returns undefined.
		process: vi.fn(),
		delete: vi.fn(),
		trash: vi.fn(),
		readBinary: vi.fn(),
		createBinary: vi.fn(),
		modifyBinary: vi.fn(),
		// The rest of obsidian.d.ts Vault's mutators, so a test can prove none ran.
		append: vi.fn(),
		appendBinary: vi.fn(),
		createFolder: vi.fn(),
		rename: vi.fn(),
		copy: vi.fn(),
		getMarkdownFiles: vi.fn(() => [] as TFile[]),
		getFiles: vi.fn(() => [] as TFile[]),
		getAllLoadedFiles: vi.fn(() => [] as (TFile | TFolder)[]),
		/** obsidian.d.ts Vault.getAllFolders(includeRoot?): every folder, the root only on request. */
		getAllFolders: vi.fn((_includeRoot?: boolean) => [] as TFolder[]),
		getResourcePath: vi.fn((file: TFile): string => `app://vault/${file.path}`),
		adapter: {
			read: vi.fn(),
			write: vi.fn(),
			exists: vi.fn(),
			mkdir: vi.fn(async (_normalizedPath: string) => {}),
			stat: vi.fn(async () => null),
			rename: vi.fn(),
			remove: vi.fn(),
			// The rest of obsidian.d.ts DataAdapter's mutators, so a test can prove none ran.
			writeBinary: vi.fn(),
			append: vi.fn(),
			appendBinary: vi.fn(),
			process: vi.fn(),
			trashSystem: vi.fn(),
			trashLocal: vi.fn(),
			rmdir: vi.fn(),
			copy: vi.fn(),
		},
		configDir: ".obsidian",
		/** Live registrations (event → callbacks), like `metadataCache`'s. Cleared by off(). */
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		_eventRegistrations: new Map<string, Array<(...args: any[]) => any>>(),
		/**
		 * obsidian.d.ts Vault.on: `rename` hands over `(file: TAbstractFile, oldPath: string)`
		 * — the file ALREADY carries its new path. Returns an EventRef for `registerEvent`.
		 */
		on: vi.fn(function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			event: string,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			callback: (...args: any[]) => any,
		): MockEventRef {
			if (!this._eventRegistrations.has(event)) this._eventRegistrations.set(event, []);
			this._eventRegistrations.get(event)!.push(callback);
			return { e: event, fn: callback, _emitter: this as unknown as { off: (ref: MockEventRef) => void } };
		}),
		off: vi.fn(function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			ref: MockEventRef,
		): void {
			const list = this._eventRegistrations.get(ref.e);
			if (!list) return;
			const idx = list.indexOf(ref.fn);
			if (idx !== -1) list.splice(idx, 1);
		}),
		/** Fire live registrations for `event` (tests simulate vault events with this). */
		_trigger: function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			event: string,
			...args: unknown[]
		): void {
			for (const cb of this._eventRegistrations.get(event) ?? []) cb(...args);
		},
	};
	fileManager: MockFileManager = new MockFileManager();
	workspace: Workspace = new Workspace();
	metadataCache = {
		getFileCache: vi.fn((_file: TFile): CachedMetadata | null => null),
		/**
		 * Real Obsidian returns the shortest unambiguous link text (`mara.png` for
		 * `Media/mara.png`). The mock returns the file name; the name-clash case,
		 * where a folder prefix is needed, is NOT modelled.
		 */
		fileToLinktext: vi.fn(
			(file: TFile, _sourcePath: string, omitMdExtension?: boolean): string =>
				omitMdExtension === false
					? (file.path.split("/").pop() ?? file.path)
					: (file.path.split("/").pop() ?? file.path).replace(/\.md$/, ""),
		),
		getFirstLinkpathDest: vi.fn(
			(_linkpath: string, _sourcePath: string): TFile | null => null,
		),
		/**
		 * resolvedLinks — mirrors the real MetadataCache.resolvedLinks shape
		 * (obsidian.d.ts:4438): `{ srcPath: { destPath: count } }`.
		 *
		 * Tests set this directly:
		 *   app.metadataCache.resolvedLinks = { "src.md": { "dest.md": 1 } };
		 * or mutate per-entry:
		 *   app.metadataCache.resolvedLinks["src.md"] = { "dest.md": 2 };
		 */
		resolvedLinks: {} as Record<string, Record<string, number>>,
		/** Live registrations (event → callbacks). Cleared by off() on unload. */
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		_eventRegistrations: new Map<string, Array<(...args: any[]) => any>>(),
		on: vi.fn(function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>>; off: (ref: MockEventRef) => void },
			event: string,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			callback: (...args: any[]) => any,
		): MockEventRef {
			if (!this._eventRegistrations.has(event)) {
				this._eventRegistrations.set(event, []);
			}
			this._eventRegistrations.get(event)!.push(callback);
			return { e: event, fn: callback, _emitter: this };
		}),
		/** Remove a previously-registered callback (called on component unload). */
		off: vi.fn(function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			ref: MockEventRef,
		): void {
			const list = this._eventRegistrations.get(ref.e);
			if (!list) return;
			const idx = list.indexOf(ref.fn);
			if (idx !== -1) list.splice(idx, 1);
			if (list.length === 0) this._eventRegistrations.delete(ref.e);
		}),
		/** Events.offref (obsidian.d.ts): drop the registration `ref` names. */
		offref: vi.fn(function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			ref: MockEventRef,
		): void {
			const list = this._eventRegistrations.get(ref.e);
			if (!list) return;
			const idx = list.indexOf(ref.fn);
			if (idx !== -1) list.splice(idx, 1);
			if (list.length === 0) this._eventRegistrations.delete(ref.e);
		}),
		/**
		 * Events.trigger (obsidian.d.ts) — MetadataCache extends Events. Plugins
		 * such as Dataview fire their own events here (`dataview:index-ready`).
		 */
		trigger: function(
			this: { _trigger: (event: string, ...args: unknown[]) => void },
			name: string,
			...data: unknown[]
		): void {
			this._trigger(name, ...data);
		},
		/** Trigger metadataCache event — fires only LIVE registrations. */
		_trigger: function(
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			this: { _eventRegistrations: Map<string, Array<(...args: any[]) => any>> },
			event: string,
			...args: unknown[]
		): void {
			const callbacks = this._eventRegistrations.get(event) ?? [];
			for (const cb of callbacks) cb(...args);
		},
	};

	constructor() {
		// Wire the fileManager's _metadataCache back-reference so processFrontMatter
		// can emit "changed" events via the metadataCache._trigger mechanism (ADR-26).
		this.fileManager._metadataCache = this.metadataCache;
	}
}

// --- Plugin ---

/**
 * Structural subset of the real Obsidian Command: `id` and `name` are required,
 * `callback` optional — matching addCommand's accepted/returned shape.
 */
export interface MockCommand {
	id: string;
	name: string;
	callback?: () => void;
}

export class Plugin extends Component {
	app: App;
	manifest: PluginManifest = { id: "story-forge", name: "Story Forge", version: "0.0.0", minAppVersion: "1.5.7" };

	constructor(app?: App) {
		super();
		this.app = app ?? new App();
	}

	/**
	 * Internal command registry keyed by the FULL prefixed id (mirrors how real
	 * Obsidian stores commands). Tests can inspect it to assert the id round-trip.
	 */
	_commands = new Map<string, MockCommand>();

	loadData = vi.fn(async () => ({}));
	saveData = vi.fn(async (_data?: unknown) => {});
	addRibbonIcon = vi.fn(
		(_icon: string, _title: string, _cb: (e: MouseEvent) => unknown): HTMLElement =>
			document.createElement("div"),
	);
	addStatusBarItem = vi.fn(() => ({ setText: vi.fn() }));
	/**
	 * addCommand — mirrors real Obsidian: the passed id is internally prefixed
	 * with `${manifest.id}:`. Returns the stored command object carrying the FULL
	 * prefixed id, so any code that (wrongly) trusts the return value round-trips
	 * the SAME prefixed id — while correct code reconstructs it deterministically.
	 */
	addCommand = vi.fn(
		(spec: MockCommand): MockCommand => {
			const fullId = `${this.manifest.id}:${spec.id}`;
			const cmd = { ...spec, id: fullId };
			this._commands.set(fullId, cmd);
			return cmd;
		},
	);
	/**
	 * removeCommand — mirrors real Obsidian: the passed id is auto-prefixed with
	 * `${manifest.id}:` (exactly like addCommand). So the caller must pass the
	 * LOCAL id; passing an already-prefixed id double-prefixes and deletes nothing
	 * (the real-world bug this models — a plain delete-by-arg mock hid it).
	 */
	removeCommand = vi.fn((commandId: string): void => {
		this._commands.delete(`${this.manifest.id}:${commandId}`);
	});
	addSettingTab = vi.fn();
	registerView = vi.fn((_type: string, _factory: (leaf: WorkspaceLeaf) => unknown): void => {});
	/**
	 * registerBasesView — type-only declaration mirroring obsidian.d.ts:5009.
	 *
	 * Declared (not implemented) so the real method name and return type are
	 * visible to TypeScript without injecting a runtime function on every
	 * Plugin instance.  Tests that need the method wire it via `(plugin as any)
	 * .registerBasesView = vi.fn(...)`.  Tests that assert absence need no
	 * changes — `typeof plugin.registerBasesView` is `undefined` at runtime
	 * because `declare` emits no JavaScript.
	 */
	declare registerBasesView: (viewId: string, registration: BasesViewRegistration) => boolean;
	register = vi.fn((fn: () => unknown) => {
		this._cleanupFns.push(fn);
	});

	/**
	 * Simulate Obsidian calling all registered cleanup functions (for testing
	 * onunload). Runs register() callbacks AND any register*Event cleanups —
	 * mirrors the real Plugin/Component unload releasing every listener.
	 */
	_runCleanup(): void {
		this._unload();
	}
}

// --- UI Components ---

export class Modal {
	app: App;
	/** obsidian.d.ts `Modal.modalEl`: the dialog box; `contentEl` sits inside it, as in a vault. */
	modalEl: HTMLElement;
	/** obsidian.d.ts `Modal.titleEl`: the title slot `setTitle` fills, above `contentEl`. */
	titleEl: HTMLElement;
	contentEl: HTMLElement;
	/**
	 * Test hook: the ✕ Obsidian draws in every modal (`.modal-close-button`). Its click calls
	 * `close()`, as Escape does in a vault; neither goes around a subclass's `close` override.
	 */
	readonly _closeButtonEl: HTMLElement;
	constructor(app: App) {
		this.app = app;
		this.modalEl = document.createElement("div");
		this.modalEl.className = "modal";
		this._closeButtonEl = document.createElement("div");
		this._closeButtonEl.className = "modal-close-button";
		this._closeButtonEl.addEventListener("click", () => this.close());
		this.modalEl.appendChild(this._closeButtonEl);
		this.titleEl = document.createElement("div");
		this.titleEl.className = "modal-title";
		this.modalEl.appendChild(this.titleEl);
		this.contentEl = augmentEl(document.createElement("div"));
		this.contentEl.className = "modal-content";
		this.modalEl.appendChild(this.contentEl);
		// open/close are prototype methods, as in obsidian.d.ts, so a subclass can override them;
		// the instance spies wrap the most-derived method, so tests can still assert on calls.
		const self: Modal = this;
		vi.spyOn(self, "open");
		vi.spyOn(self, "close");
	}
	/** obsidian.d.ts `Modal.setTitle`: writes the title slot's text. */
	setTitle(title: string): this {
		this.titleEl.textContent = title;
		return this;
	}
	open(): void {
		// Mirror real Obsidian: mount the modal into document.body so tests can
		// query the DOM to find buttons / text content.
		document.body.appendChild(this.modalEl);
		void this.onOpen();
	}
	close(): void {
		this.onClose();
		// Detach on close (mirrors real Obsidian teardown). A test may have
		// mounted contentEl on its own; detach that too.
		this.modalEl.remove();
		if (this.contentEl.parentNode !== this.modalEl) this.contentEl.remove();
		this._closeCallback?.();
	}
	onOpen(): Promise<void> | void {}
	onClose(): void {}
	private _closeCallback: (() => unknown) | null = null;
	/** obsidian.d.ts `Modal.setCloseCallback` (since 1.10.0): runs once the modal has closed. */
	setCloseCallback(callback: () => unknown): this {
		this._closeCallback = callback;
		return this;
	}
}

/**
 * Mirrors obsidian.d.ts `FuzzySuggestModal<T>`: the subclass supplies
 * `getItems` / `getItemText` / `onChooseItem`; the modal supplies the chooser.
 * Real Obsidian closes the modal BEFORE it calls `onChooseItem`, and tests rely
 * on that ordering, so `_choose` reproduces it.
 */
export abstract class FuzzySuggestModal<T> extends Modal {
	abstract getItems(): T[];
	abstract getItemText(item: T): string;
	abstract onChooseItem(item: T, evt: MouseEvent | KeyboardEvent): void;
	setPlaceholder = vi.fn((_placeholder: string) => {});
	/** Test hook: every chooser opened since the last `_reset`, in order. */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	static _opened: FuzzySuggestModal<any>[] = [];
	static _reset(): void {
		FuzzySuggestModal._opened.length = 0;
	}
	override open = vi.fn(() => {
		FuzzySuggestModal._opened.push(this);
		document.body.appendChild(this.modalEl);
		this.onOpen();
	});
	/** Test hook: what picking `item` in the chooser does. */
	_choose(item: T): void {
		this.close();
		this.onChooseItem(item, new MouseEvent("click"));
	}
}

export class Notice {
	static _instances: Notice[] = [];
	/**
	 * Test-only: the document a new notice is shown in, as Obsidian shows it in the active window's
	 * (a popout, or the settings window on 1.15). Default: the main document.
	 */
	static _activeDocument: Document | null = null;
	/** obsidian.d.ts `Notice.containerEl` (1.8.7): the `.notice` element, in the window's `.notice-container`. */
	containerEl: HTMLElement;
	/** obsidian.d.ts `Notice.messageEl`: holds the message (the string, or the fragment's nodes). */
	messageEl: HTMLElement;
	/** Test-only: the first constructor argument exactly as passed (a string or a fragment). */
	readonly _message: string | DocumentFragment;
	constructor(
		message: string | DocumentFragment,
		public timeout?: number,
	) {
		const doc = Notice._activeDocument ?? document;
		let box = doc.body.querySelector(":scope > .notice-container");
		if (box === null) {
			box = doc.createElement("div");
			box.className = "notice-container";
			doc.body.appendChild(box);
		}
		this.containerEl = doc.createElement("div");
		this.containerEl.className = "notice";
		this.messageEl = doc.createElement("div");
		this.messageEl.className = "notice-message";
		this.containerEl.appendChild(this.messageEl);
		box.appendChild(this.containerEl);
		this._message = message;
		if (typeof message === "string") this.messageEl.textContent = message;
		else this.messageEl.append(message);
		Notice._instances.push(this);
	}
	/** obsidian.d.ts `Notice.hide()`: a spy, so a test can see the notice was closed. */
	hide = vi.fn((): void => undefined);
	/** The message as text, read from `messageEl` now (it can be filled after construction). */
	get message(): string {
		return this.messageEl.textContent ?? "";
	}
	static _reset(): void {
		for (const n of Notice._instances) n.containerEl.remove();
		Notice._instances.length = 0;
		Notice._activeDocument = null;
	}
}

export class Setting {
	settingEl = document.createElement("div");
	nameEl = document.createElement("div");
	descEl = augmentEl(document.createElement("div"));
	/**
	 * obsidian.d.ts `Setting.controlEl`: the row's control column. Only `addExtraButton` places into
	 * it here; the other `add*` keep appending to `settingEl`, as this mock always has.
	 */
	controlEl = document.createElement("div");
	private _containerEl: HTMLElement;

	constructor(containerEl: HTMLElement) {
		this._containerEl = containerEl;
		// Obsidian's own classes, so code that finds a row by its name sees the real structure.
		this.settingEl.className = "setting-item";
		this.nameEl.className = "setting-item-name";
		this.descEl.className = "setting-item-description";
		this.controlEl.className = "setting-item-control";
		this.settingEl.appendChild(this.nameEl);
		this.settingEl.appendChild(this.descEl);
		this.settingEl.appendChild(this.controlEl);
		this._containerEl.appendChild(this.settingEl);
	}

	setName = vi.fn((name: string) => {
		this.nameEl.textContent = name;
		this.settingEl.setAttribute("data-setting-name", name);
		return this;
	});
	setDesc = vi.fn((desc: string) => {
		this.descEl.textContent = desc;
		return this;
	});
	setHeading = vi.fn(() => {
		this.settingEl.classList.add("setting-heading");
		return this;
	});
	addText = vi.fn((cb: (text: TextComponent) => void) => {
		const text = new TextComponent();
		this.settingEl.appendChild(text.inputEl);
		cb(text);
		return this;
	});
	addToggle = vi.fn((cb: (toggle: ToggleComponent) => void) => {
		const toggle = new ToggleComponent();
		this.settingEl.appendChild(toggle.toggleEl);
		cb(toggle);
		return this;
	});
	addDropdown = vi.fn((cb: (dropdown: DropdownComponent) => void) => {
		const dropdown = new DropdownComponent();
		this.settingEl.appendChild(dropdown.selectEl);
		cb(dropdown);
		return this;
	});
	addButton = vi.fn((cb: (button: ButtonComponent) => void) => {
		const button = new ButtonComponent();
		this.settingEl.appendChild(button.buttonEl);
		cb(button);
		return this;
	});
	/** obsidian.d.ts `Setting.addExtraButton`: an icon button in the control column. */
	addExtraButton = vi.fn((cb: (button: ExtraButtonComponent) => void) => {
		cb(new ExtraButtonComponent(this.controlEl));
		return this;
	});
}

/**
 * ExtraButtonComponent (obsidian.d.ts): an icon button. Real DOM is a `div.clickable-icon
 * .extra-setting-button` in the container; `setTooltip` sets its `aria-label`, as Obsidian's
 * tooltips do. A click runs the `onClick` callback.
 */
export class ExtraButtonComponent {
	extraSettingsEl: HTMLElement;
	disabled = false;
	_icon: string | null = null;
	private _onClick?: () => void;

	constructor(containerEl: HTMLElement) {
		this.extraSettingsEl = containerEl.createDiv({ cls: "clickable-icon extra-setting-button" });
		this.extraSettingsEl.addEventListener("click", () => { if (!this.disabled) this._onClick?.(); });
	}

	setIcon = vi.fn((icon: string) => {
		this._icon = icon;
		return this;
	});
	setTooltip = vi.fn((text: string) => {
		this.extraSettingsEl.setAttribute("aria-label", text);
		return this;
	});
	setDisabled = vi.fn((disabled: boolean) => {
		this.disabled = disabled;
		return this;
	});
	onClick = vi.fn((cb: () => void) => {
		this._onClick = cb;
		return this;
	});
}

/**
 * SettingGroup (obsidian.d.ts, since 1.11): one box for related rows. Real DOM is
 * `.setting-group > (.setting-item-heading) + .setting-items`; `listEl` is the rows' parent.
 * Only the members the plugin uses (`listEl`, `setHeading`, `addSetting`) are modelled.
 */
export class SettingGroup {
	listEl: HTMLElement;
	_groupEl: HTMLElement;
	_headingEl: HTMLElement | null = null;

	constructor(containerEl: HTMLElement) {
		this._groupEl = containerEl.createDiv({ cls: "setting-group" });
		this.listEl = this._groupEl.createDiv({ cls: "setting-items" });
	}

	setHeading(text: string | DocumentFragment): this {
		this._headingEl ??= this._groupEl.createDiv({ cls: "setting-item setting-item-heading" });
		this._groupEl.insertBefore(this._headingEl, this.listEl);
		this._headingEl.empty();
		this._headingEl.createDiv({ cls: "setting-item-name" }).append(text);
		return this;
	}

	addSetting(cb: (setting: Setting) => void): this {
		cb(new Setting(this.listEl));
		return this;
	}

	addClass(...classes: string[]): this {
		this._groupEl.addClass(...classes);
		return this;
	}

	/** obsidian.d.ts `SettingGroup.addExtraButton`: an icon button in the group's heading. */
	addExtraButton(cb: (component: ExtraButtonComponent) => unknown): this {
		this._headingEl ??= this._groupEl.createDiv({ cls: "setting-item setting-item-heading" });
		this._groupEl.insertBefore(this._headingEl, this.listEl);
		cb(new ExtraButtonComponent(this._headingEl));
		return this;
	}
}

/**
 * PopoverSuggest (obsidian.d.ts): the type-ahead popover with its own keymap `scope`.
 *
 * Modelled on Obsidian 1.15.0's app.js, because the plugin's key rules depend on it:
 * - The constructor registers ArrowUp, ArrowDown and Enter (the list's chooser), then Escape, on
 *   `scope`. ↑/↓ move the highlight (wrapping) and return false; Enter, unless composing, hands the
 *   highlighted value to `selectSuggestion(value, evt)` and returns false; Escape calls `close()`
 *   (the overridable method) and returns false.
 * - `open()` pushes `scope` on the keymap, `close()` pops it and empties the list. While it is
 *   pushed, the keymap's window capture listener (see `Keymap`) runs these handlers first, and a
 *   handled key is `preventDefault` + `stopPropagation`: the input's own `keydown` never sees it.
 * - Rows are drawn into `.suggestion-container > .suggestion` on `document.body`, the first one
 *   highlighted (`is-selected`); a click on a row selects it with the MouseEvent.
 * The real class takes `app.keymap`; the mock uses the one `Keymap._global`, so a test's stand-in
 * `app` needs no keymap.
 */
export abstract class PopoverSuggest<T> {
	app: App;
	scope: Scope;
	private _values: T[] = [];
	private _selected = 0;
	private _isOpen = false;
	private readonly _containerEl: HTMLElement;

	constructor(app: App, scope?: Scope) {
		this.app = app;
		this.scope = new Scope(scope);
		this._containerEl = document.createElement("div");
		this._containerEl.className = "suggestion-container";
		this._containerEl.appendChild(document.createElement("div")).className = "suggestion";
		this.scope.register([], "ArrowUp", (e) => this._move(-1, e));
		this.scope.register([], "ArrowDown", (e) => this._move(1, e));
		this.scope.register([], "Enter", (e) => {
			if (e.isComposing) return undefined;
			const value = this._values[this._selected];
			if (value !== undefined) this.selectSuggestion(value, e);
			return false;
		});
		this.scope.register([], "Escape", () => { this.close(); return false; });
	}

	open(): void {
		if (this._isOpen) return;
		this._isOpen = true;
		Keymap._global.pushScope(this.scope);
		document.body.appendChild(this._containerEl);
	}

	close(): void {
		Keymap._global.popScope(this.scope);
		if (!this._isOpen) return;
		this._isOpen = false;
		this._setValues([]);
		this._containerEl.remove();
	}

	abstract renderSuggestion(value: T, el: HTMLElement): void;
	abstract selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void;

	/** The list's chooser: draw the rows, highlight the first. */
	protected _setValues(values: T[]): void {
		this._values = values;
		const list = this._containerEl.firstElementChild as HTMLElement;
		list.replaceChildren();
		values.forEach((value, i) => {
			const row = list.appendChild(document.createElement("div"));
			row.className = "suggestion-item";
			this.renderSuggestion(value, row);
			row.addEventListener("click", (e) => { this.selectSuggestion(this._values[i] as T, e); });
		});
		this._highlight(0);
	}

	private _move(by: number, e: KeyboardEvent): false | undefined {
		if (e.isComposing) return undefined;
		this._highlight(this._selected + by);
		return false;
	}

	private _highlight(index: number): void {
		const n = this._values.length;
		if (n === 0) return;
		this._selected = index < 0 ? n - 1 : index >= n ? 0 : index;
		const rows = this._containerEl.querySelectorAll(".suggestion-item");
		rows.forEach((row, i) => row.classList.toggle("is-selected", i === this._selected));
	}
}

/**
 * AbstractInputSuggest (obsidian.d.ts): a popover of suggestions under an `<input>`.
 *
 * As in Obsidian 1.15.0: an `input` event, or focus, asks `getSuggestions` — only while the input
 * is the active element — and opens the popover with the result (an empty one closes it); blur
 * closes it. Real Obsidian also skips opening when the input is not shown (`offsetParent`), which
 * jsdom cannot compute: here "shown" is connected with no `display: none` up the tree.
 * Tests can still read a list directly with `_suggest()` (opens nothing) and find the suggester of
 * an input through `_byInput`. `open`, `close` and `selectSuggestion` are the real overridable
 * hooks; `open` and `close` are spied per instance.
 */
export abstract class AbstractInputSuggest<T> extends PopoverSuggest<T> {
	/** Test registry: the suggester attached to an input element. */
	static _byInput = new Map<HTMLElement, AbstractInputSuggest<unknown>>();
	limit = 100;
	private readonly _inputEl: HTMLInputElement | HTMLDivElement;
	private _onSelect: ((value: T, evt: MouseEvent | KeyboardEvent) => unknown) | null = null;

	constructor(app: App, textInputEl: HTMLInputElement | HTMLDivElement) {
		super(app);
		this._inputEl = textInputEl;
		AbstractInputSuggest._byInput.set(textInputEl, this as AbstractInputSuggest<unknown>);
		textInputEl.addEventListener("input", () => { this._onInputChange(); });
		textInputEl.addEventListener("focus", () => { this._onInputChange(); });
		textInputEl.addEventListener("blur", () => { this.close(); });
		// Methods, as in obsidian.d.ts, so a subclass can override them; spied per
		// instance so tests can still assert calls (the spy wraps the override).
		const self: AbstractInputSuggest<T> = this;
		vi.spyOn(self, "open");
		vi.spyOn(self, "close");
	}

	setValue(value: string): void {
		if (this._inputEl instanceof HTMLInputElement) this._inputEl.value = value;
	}
	getValue(): string {
		return this._inputEl instanceof HTMLInputElement ? this._inputEl.value : (this._inputEl.textContent ?? "");
	}
	protected abstract getSuggestions(query: string): T[] | Promise<T[]>;
	selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void {
		this._onSelect?.(value, evt);
	}
	onSelect(callback: (value: T, evt: MouseEvent | KeyboardEvent) => unknown): this {
		this._onSelect = callback;
		return this;
	}

	/** Test helper: what the popover would list for the input's current text (opens nothing). */
	async _suggest(): Promise<T[]> {
		return this.getSuggestions(this.getValue());
	}

	/** Synchronous for a list, as in Obsidian; a promised list shows when it settles. */
	private _onInputChange(): void {
		if (this._inputEl.ownerDocument.activeElement !== this._inputEl) return;
		const found = this.getSuggestions(this.getValue());
		if (Array.isArray(found)) this._show(found);
		else void found.then((values) => { this._show(values); });
	}

	private _show(values: T[]): void {
		if (values.length === 0) { this.close(); return; }
		if (!this._isShown()) return;
		this._setValues(this.limit > 0 ? values.slice(0, this.limit) : values);
		this.open();
	}

	private _isShown(): boolean {
		for (let el: HTMLElement | null = this._inputEl; el; el = el.parentElement) {
			if (el.style.display === "none") return false;
		}
		return this._inputEl.isConnected;
	}
}

/**
 * Retained no-op: every element already carries Obsidian's helpers, because
 * they are installed on `HTMLElement.prototype` above (as the real app does).
 *
 * The body used to attach the same eight helpers as OWN properties. Deleting
 * it changes nothing observable — the whole suite is green either way — and
 * keeping it would mean two copies of one contract, differing only in
 * `this`-binding versus closure, applied to disjoint sets of elements
 * depending on where each one came from (`makeObsidianEl`, `Setting.descEl`
 * and `PluginSettingTab.containerEl` used the own-property copy; everything
 * else the prototype copy). Fixing one and not the other — say, adding the
 * array-`cls` support the real API has — would make the mock behave two ways
 * invisibly. That is the failure this file just removed one layer up.
 *
 * The export and signature stay: it has many call sites, and reading
 * `augmentEl(document.createElement("div"))` still says the right thing.
 */
export function augmentEl(el: HTMLElement): HTMLElement {
	return el;
}

function makeObsidianEl(tag = "div"): HTMLElement {
	return augmentEl(document.createElement(tag));
}

// --- Declarative settings (obsidian.d.ts, since 1.13) ---

/** A control as `SettingDefinitionControl.control` declares it; only the members the mock draws. */
export interface MockSettingControl {
	type: "toggle" | "dropdown" | "text" | "textarea" | "number" | "file" | "folder" | "slider" | "color" | "secret";
	key: string;
	defaultValue?: unknown;
	placeholder?: string;
	options?: Record<string, string>;
	validate?: (value: never) => string | void | Promise<string | void>;
	disabled?: boolean | (() => boolean);
}

/**
 * One item of `getSettingDefinitions()`, loosely typed: the real union (`SettingDefinitionItem`) is
 * checked by `npm run typecheck` against node_modules; under the test tsconfig "obsidian" is this
 * file, so the shape here only has to accept what the plugin returns.
 */
export interface SettingDefinitionItem {
	type?: "group" | "list" | "page";
	name?: string;
	desc?: string | DocumentFragment;
	aliases?: string[];
	searchable?: boolean | (() => boolean);
	visible?: boolean | (() => boolean);
	heading?: string;
	cls?: string;
	items?: SettingDefinitionItem[];
	extraButtons?: ((component: ExtraButtonComponent) => unknown)[];
	addItem?: { name: string; action: (el: HTMLElement) => void };
	control?: MockSettingControl;
	render?: (setting: Setting, group: SettingGroup) => void | (() => void);
	action?: (el: HTMLElement, index: number) => void;
	disabled?: boolean | (() => boolean);
	page?: () => SettingPage;
	displayValue?: string | (() => string);
	status?: "warning" | null | (() => "warning" | null);
}

/** SettingPage (obsidian.d.ts, since 1.13): an imperatively drawn sub-page. */
export abstract class SettingPage {
	rootEl: HTMLElement = makeObsidianEl("div");
	titlebarEl: HTMLElement;
	containerEl: HTMLElement;
	title = "";
	constructor() {
		this.rootEl.addClass("setting-page");
		this.titlebarEl = this.rootEl.createDiv({ cls: "setting-page-titlebar" });
		this.containerEl = this.rootEl.createDiv({ cls: "setting-page-content" });
	}
	abstract display(): void;
	hide(): void {}
}

const evalFlag = <T>(v: T | (() => T) | undefined, fallback: T): T =>
	v === undefined ? fallback : typeof v === "function" ? (v as () => T)() : v;

export class PluginSettingTab {
	app: App;
	plugin: Plugin;
	containerEl = makeObsidianEl("div");
	icon = "";
	settingItems: SettingDefinitionItem[] = [];
	/** Test state: the open sub-page (null on the root page) and the render rows' cleanups. */
	_page: SettingPage | null = null;
	_cleanups: Array<() => void> = [];

	/** Test state: every tab built since the last `_closeAll()` (see test/setup/closeSettingTabs.ts). */
	static _instances: PluginSettingTab[] = [];

	constructor(app: App, plugin: Plugin) {
		this.app = app;
		this.plugin = plugin;
		PluginSettingTab._instances.push(this);
	}
	display() {}
	hide() {}
	/** Close every tab a test built, as closing Settings does: work still in flight then draws nothing. */
	static _closeAll(): void {
		for (const tab of PluginSettingTab._instances.splice(0)) tab.hide();
	}
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [];
	}
	update(): void {
		this.settingItems = this.getSettingDefinitions();
	}
	getControlValue(key: string): unknown {
		return (this.plugin as unknown as { settings?: Record<string, unknown> }).settings?.[key];
	}
	async setControlValue(key: string, value: unknown): Promise<void> {
		const host = this.plugin as unknown as { settings?: Record<string, unknown> };
		host.settings = { ...(host.settings ?? {}), [key]: value };
		await this.plugin.saveData(host.settings);
	}
	refreshDomState(): void {}

	// --- test helpers: what Obsidian's settings modal does with the definitions ---

	/** Open the tab on its root page, as the settings modal does (`update()`, then draw). */
	_render(): HTMLElement {
		this._teardown();
		this.update();
		this.containerEl.empty();
		this._drawItems(this.containerEl, this.settingItems);
		return this.containerEl;
	}

	/** Select the root page's entry named `name` (searched through groups); returns the page. */
	_openPage(name: string): SettingPage {
		const def = this._findPage(this.settingItems, name);
		if (!def) throw new Error(`mock settings: no page named "${name}"`);
		this._teardown();
		this.containerEl.empty();
		const page = def.page ? def.page() : new ItemsPage(this, def.items ?? []);
		page.title = def.name ?? "";
		page.titlebarEl.textContent = page.title;
		this.containerEl.appendChild(page.rootEl);
		this._page = page;
		page.display();
		return page;
	}

	/** Close the settings modal (or switch tabs): the open page is hidden, then the tab. */
	_close(): void {
		this._teardown();
		this.hide();
	}

	private _teardown(): void {
		this._page?.hide();
		this._page = null;
		for (const fn of this._cleanups.splice(0)) fn();
	}

	private _findPage(items: readonly SettingDefinitionItem[], name: string): SettingDefinitionItem | undefined {
		for (const item of items) {
			if (item.type === "page" && item.name === name) return item;
			if ((item.type === "group" || item.type === "list") && item.items) {
				const found = this._findPage(item.items, name);
				if (found) return found;
			}
		}
		return undefined;
	}

	/** @internal used by the mock's pages too. */
	_drawItems(host: HTMLElement, items: readonly SettingDefinitionItem[]): void {
		let loose: SettingGroup | null = null;
		for (const item of items) {
			if (!evalFlag(item.visible, true)) continue;
			if (item.type === "group" || item.type === "list") {
				loose = null;
				const group = new SettingGroup(host);
				if (item.heading) group.setHeading(item.heading);
				if (item.cls) group.addClass(item.cls);
				for (const make of item.extraButtons ?? []) group.addExtraButton(make);
				if (item.addItem) {
					const add = item.addItem;
					group.addExtraButton((b) => b.setIcon("plus").setTooltip(add.name).onClick(() => add.action(b.extraSettingsEl)));
				}
				(item.items ?? []).forEach((child, i) => this._drawOne(group, child, i));
				continue;
			}
			loose ??= new SettingGroup(host);
			this._drawOne(loose, item, 0);
		}
	}

	private _drawOne(group: SettingGroup, item: SettingDefinitionItem, index: number): void {
		if (!evalFlag(item.visible, true)) return;
		group.addSetting((setting) => {
			// A render row gets a bare row: its name and description are for search, it draws its own.
			if (item.render) {
				const cleanup = item.render(setting, group);
				if (typeof cleanup === "function") this._cleanups.push(cleanup);
				return;
			}
			if (item.name !== undefined) setting.setName(item.name);
			if (item.desc !== undefined) setting.setDesc(typeof item.desc === "string" ? item.desc : (item.desc.textContent ?? ""));
			if (item.type === "page") {
				setting.settingEl.addClass("mod-page-entry");
				const value = evalFlag(item.displayValue, "");
				if (value) setting.controlEl.createSpan({ cls: "setting-item-value", text: value });
				if (evalFlag(item.status, null) === "warning") setting.settingEl.addClass("mod-warning");
				setting.settingEl.addEventListener("click", () => { this._openPage(item.name ?? ""); });
				return;
			}
			if (item.action) {
				const action = item.action;
				setting.settingEl.addClass("mod-clickable");
				setting.settingEl.addEventListener("click", () => action(setting.settingEl, index));
				return;
			}
			if (item.control) this._drawControl(setting, item.control);
		});
	}

	private _drawControl(setting: Setting, control: MockSettingControl): void {
		const current = this.getControlValue(control.key) ?? control.defaultValue;
		const commit = async (value: unknown): Promise<void> => {
			const reason = control.validate ? await control.validate(value as never) : undefined;
			setting.settingEl.querySelector(".setting-item-error")?.remove();
			if (typeof reason === "string" && reason.length > 0) {
				setting.settingEl.createDiv({ cls: "setting-item-error", text: reason });
				return;
			}
			await this.setControlValue(control.key, value);
		};
		switch (control.type) {
			case "toggle":
				setting.addToggle((t) => t.setValue(Boolean(current)).onChange((v) => { void commit(v); }));
				return;
			case "dropdown":
				setting.addDropdown((d) => {
					for (const [value, label] of Object.entries(control.options ?? {})) d.addOption(value, label);
					d.setValue(String(current ?? "")).onChange((v) => { void commit(v); });
				});
				return;
			default:
				setting.addText((t) => {
					t.inputEl.dataset["control"] = control.type;
					t.setPlaceholder(control.placeholder ?? "").setValue(String(current ?? "")).onChange((v) => { void commit(v); });
				});
		}
	}
}

/** A declarative sub-page (`SettingDefinitionPage.items`), drawn by the mock's tab. */
class ItemsPage extends SettingPage {
	constructor(private readonly tab: PluginSettingTab, private readonly items: readonly SettingDefinitionItem[]) {
		super();
	}
	display(): void {
		this.containerEl.empty();
		this.tab._drawItems(this.containerEl, this.items);
	}
}

// --- UI Primitives ---

/**
 * TextComponent — exposes `inputEl` so tests can set value and fire events
 * directly. Bound via `addText(cb => cb.onChange(...))` in production code.
 */
export class TextComponent {
	inputEl: HTMLInputElement;
	_onChange?: (value: string) => void;

	constructor() {
		this.inputEl = document.createElement("input");
		this.inputEl.type = "text";
	}

	setValue = vi.fn((v: string) => {
		this.inputEl.value = v;
		return this;
	});
	setPlaceholder = vi.fn((p: string) => {
		this.inputEl.placeholder = p;
		return this;
	});
	onChange = vi.fn((cb: (value: string) => void) => {
		this._onChange = cb;
		this.inputEl.addEventListener("input", () => cb(this.inputEl.value));
		return this;
	});
}

/**
 * ToggleComponent — exposes `toggleEl` so tests can click to flip state.
 *
 * Mirrors the real Obsidian `new ToggleComponent(containerEl)`: the constructor
 * appends `toggleEl` into the passed container so code that builds a toggle
 * directly (not via `Setting.addToggle`) renders a switch tests can find. The
 * arg is optional to keep the existing `Setting.addToggle` path (which passes
 * none and appends the toggleEl itself) working unchanged.
 */
export class ToggleComponent {
	toggleEl: HTMLElement;
	_value = false;
	_onChange?: (value: boolean) => void;

	constructor(containerEl?: HTMLElement) {
		this.toggleEl = document.createElement("div");
		this.toggleEl.setAttribute("role", "switch");
		this.toggleEl.addEventListener("click", () => {
			this._value = !this._value;
			this.toggleEl.setAttribute("aria-checked", String(this._value));
			this._onChange?.(this._value);
		});
		if (containerEl) containerEl.appendChild(this.toggleEl);
	}

	setValue = vi.fn((v: boolean) => {
		this._value = v;
		this.toggleEl.setAttribute("aria-checked", String(v));
		return this;
	});
	onChange = vi.fn((cb: (value: boolean) => void) => {
		this._onChange = cb;
		return this;
	});
}

/** ButtonComponent — exposes `buttonEl` so tests can dispatch real clicks. */
export class ButtonComponent {
	buttonEl: HTMLButtonElement;
	_onClick?: () => void;

	constructor() {
		this.buttonEl = document.createElement("button");
		this.buttonEl.addEventListener("click", () => this._onClick?.());
	}

	setButtonText = vi.fn((text: string) => {
		this.buttonEl.textContent = text;
		return this;
	});
	setCta = vi.fn(() => {
		this.buttonEl.classList.add("mod-cta");
		return this;
	});
	setWarning = vi.fn(() => {
		this.buttonEl.classList.add("mod-warning");
		return this;
	});
	setIcon = vi.fn(() => this);
	setTooltip = vi.fn((text: string) => {
		this.buttonEl.setAttribute("aria-label", text);
		return this;
	});
	/** obsidian.d.ts `ButtonComponent.setDisabled` (BaseComponent). */
	setDisabled = vi.fn((disabled: boolean) => {
		this.buttonEl.disabled = disabled;
		return this;
	});
	onClick = vi.fn((cb: () => void) => {
		this._onClick = cb;
		return this;
	});
}

/**
 * DropdownComponent — exposes `selectEl` (an HTMLSelectElement) so tests can
 * set the value and dispatch a change event.
 */
export class DropdownComponent {
	selectEl: HTMLSelectElement;
	_onChange?: (value: string) => void;

	constructor() {
		this.selectEl = document.createElement("select");
		this.selectEl.addEventListener("change", () => {
			this._onChange?.(this.selectEl.value);
		});
	}

	addOption = vi.fn((value: string, display: string) => {
		const opt = document.createElement("option");
		opt.value = value;
		opt.textContent = display;
		this.selectEl.appendChild(opt);
		return this;
	});
	setValue = vi.fn((v: string) => {
		this.selectEl.value = v;
		return this;
	});
	onChange = vi.fn((cb: (value: string) => void) => {
		this._onChange = cb;
		return this;
	});
}

// --- Menu ---

/** Position accepted by Menu.showAtPosition (mirrors real MenuPositionDef). */
export interface MenuPositionDef {
	x: number;
	y: number;
	width?: number;
	overlap?: boolean;
	left?: boolean;
}

/**
 * MenuItem — faithful to the real Obsidian MenuItem API.
 *
 * All setters are chainable (`this`) and record their value so tests can read
 * back the item's title / icon / disabled state and invoke its onClick handler.
 * Recorded state is exposed on `_`-prefixed fields (test scaffolding, mirroring
 * the file's convention for test-only inspection surface).
 */
export class MenuItem {
	/** Recorded title (last setTitle value). */
	_title: string | DocumentFragment | null = null;
	/** Recorded icon (last setIcon value; null clears it). */
	_icon: IconName | null = null;
	/** Recorded disabled flag. */
	_disabled = false;
	/** Recorded onClick handler, invocable by tests. */
	_onClick?: (evt: MouseEvent | KeyboardEvent) => unknown;

	setTitle = vi.fn((title: string | DocumentFragment): this => {
		this._title = title;
		return this;
	});
	setIcon = vi.fn((icon: IconName | null): this => {
		this._icon = icon;
		return this;
	});
	setDisabled = vi.fn((disabled: boolean): this => {
		this._disabled = disabled;
		return this;
	});
	onClick = vi.fn((cb: (evt: MouseEvent | KeyboardEvent) => unknown): this => {
		this._onClick = cb;
		return this;
	});
}

/** A recorded item entry — flattens MenuItem state for order-inspection. */
export interface MenuItemEntry {
	kind: "item";
	item: MenuItem;
	/** The recorded title (string form; DocumentFragment left as-is). */
	title: string | DocumentFragment | null;
	icon: IconName | null;
	disabled: boolean;
	/** The recorded onClick handler (undefined until onClick() is called). */
	onClickFn?: (evt: MouseEvent | KeyboardEvent) => unknown;
}

/** A recorded separator entry. */
export interface MenuSeparatorEntry {
	kind: "separator";
}

/** Ordered menu entry — item or separator, in insertion order. */
export type MenuEntry = MenuItemEntry | MenuSeparatorEntry;

/**
 * Menu — faithful to the real Obsidian Menu API (constructor + addItem /
 * addSeparator / showAtMouseEvent / showAtPosition, all chainable).
 *
 * Records items and separators in insertion order on `_entries` so tests can
 * assert item/separator ordering. `_items` is a convenience view over the item
 * entries only. `_shown` flips true once the menu is shown.
 *
 * Extends Component to mirror the real `class Menu extends Component`.
 */
export class Menu extends Component {
	/** Ordered entries (items + separators) in insertion order. */
	_entries: MenuEntry[] = [];
	/** Whether the menu has been shown (showAtMouseEvent / showAtPosition). */
	_shown = false;

	/** Convenience view: only the item entries, in order. */
	get _items(): MenuItemEntry[] {
		return this._entries.filter(
			(e): e is MenuItemEntry => e.kind === "item",
		);
	}

	addItem = vi.fn((cb: (item: MenuItem) => unknown): this => {
		const item = new MenuItem();
		cb(item);
		// Snapshot the recorded state AFTER the callback ran (the item is fully
		// configured by then) so each entry reflects the item's final values.
		this._entries.push({
			kind: "item",
			item,
			title: item._title,
			icon: item._icon,
			disabled: item._disabled,
			onClickFn: item._onClick,
		});
		return this;
	});

	addSeparator = vi.fn((): this => {
		this._entries.push({ kind: "separator" });
		return this;
	});

	/**
	 * showAtMouseEvent / showAtPosition — real Obsidian prototype methods (not
	 * instance arrows) so tests can `vi.spyOn(Menu.prototype, "showAtMouseEvent")`
	 * and read the captured menu from `showSpy.mock.instances`.
	 */
	showAtMouseEvent(_evt: MouseEvent): this {
		this._shown = true;
		return this;
	}

	showAtPosition(_position: MenuPositionDef, _doc?: Document): this {
		this._shown = true;
		return this;
	}
}

// --- Views ---

/**
 * WorkspaceLeaf mock — faithful to the real Obsidian WorkspaceLeaf shape.
 *
 * Tracks setViewState calls so tests can assert the view type was set.
 * The `view` field shape matches ItemView/MarkdownView.
 *
 * `app` is stored on the leaf so that ItemView (which calls super(leaf)) can
 * access it via this.leaf.app — matching real Obsidian's View.app getter.
 */
export class WorkspaceLeaf {
	/** App context — set by tests so ItemView.app resolves correctly. */
	app: App = new App();

	view: {
		getViewType: Mock;
		file: TFile | null;
	} = {
		getViewType: vi.fn(() => "markdown"),
		file: null,
	};

	/**
	 * setViewState — updates view.getViewType to return the new type.
	 * Returns a resolved Promise to match the real API.
	 */
	setViewState = vi.fn(
		// Mirrors the real ViewState shape: `state` (per-view state) + `pinned` in
		// addition to type/active, so callers passing an initial view state typecheck.
		async (state: {
			type: string;
			active?: boolean;
			pinned?: boolean;
			state?: Record<string, unknown>;
		}): Promise<void> => {
			this.view.getViewType = vi.fn(() => state.type);
		},
	);

	/** detach — removes the leaf (no-op in mock). */
	detach = vi.fn((): void => {});

	/** openFile — opens a TFile in this leaf (no-op in mock). */
	openFile = vi.fn(async (_file: TFile, _openState?: unknown): Promise<void> => {});
}

/**
 * ItemView — abstract base class for sidebar panels.
 *
 * Constructor shape mirrors real Obsidian: new ItemView(leaf) — `app` is
 * accessed via `leaf.app` (set by the real Obsidian View base class).
 *
 * `containerEl` follows the real Obsidian 2-child convention:
 *   containerEl.children[0] = header area
 *   containerEl.children[1] = contentEl (the writable area)
 *
 * Lifecycle:
 *   onOpen()  — called when the view is first opened; override in subclass.
 *   onClose() — called when the view is closed; override in subclass.
 *
 * registerEvent / registerDomEvent / registerInterval delegate to Component
 * so they're tracked for cleanup assertions.
 */
export class ItemView extends Component {
	leaf: WorkspaceLeaf;
	app: App;

	/** The outer container (header + content). */
	containerEl: HTMLElement;
	/** The content area where subclasses render. */
	contentEl: HTMLElement;

	constructor(leaf: WorkspaceLeaf) {
		super();
		this.leaf = leaf;
		// Mirror real Obsidian: app comes from leaf.app (set by the plugin runtime)
		this.app = leaf.app;

		// Build containerEl with two children (header + content)
		this.containerEl = makeObsidianEl("div");
		const headerEl = makeObsidianEl("div");
		this.contentEl = makeObsidianEl("div");
		this.containerEl.appendChild(headerEl);
		this.containerEl.appendChild(this.contentEl);
	}

	// --- Abstract methods — subclasses MUST override ---
	getViewType(): string {
		return "";
	}
	getDisplayText(): string {
		return "";
	}
	getIcon(): string {
		return "";
	}

	// --- Lifecycle ---
	async onOpen(): Promise<void> {}
	async onClose(): Promise<void> {}
}

export class MarkdownView {
	editor = {
		replaceSelection: vi.fn(),
		getValue: vi.fn(() => ""),
		setValue: vi.fn(),
		getSelection: vi.fn(() => ""),
	};
	file: TFile | null = null;
	data = "";
	getViewData = vi.fn((): string => this.data);
	save = vi.fn(async (): Promise<void> => {});
}

export class Editor {
	replaceSelection = vi.fn();
	getValue = vi.fn(() => "");
	setValue = vi.fn();
	getSelection = vi.fn(() => "");
}

// --- File System ---

export abstract class TAbstractFile {
	vault = {};
	path = "";
	name = "";
	parent: TFolder | null = null;
}

export class TFile extends TAbstractFile {
	path = "test.md";
	name = "test.md";
	basename = "test";
	extension = "md";
	stat = { ctime: 1000, mtime: 2000, size: 100 };
}

export class TFolder extends TAbstractFile {
	path = "test-folder";
	name = "test-folder";
	children: TAbstractFile[] = [];
}

// --- Events ---

export class Events {
	on = vi.fn();
	off = vi.fn();
	trigger = vi.fn();
}

// ---------------------------------------------------------------------------
// Bases API stubs (T1.1 — firewall + feature-detect + fence)
//
// Minimal faithful mirror of obsidian.d.ts 1.13.1 (BasesViewRegistration,
// BasesConfigFile, BasesView, BasesViewConfig, BasesViewFactory,
// QueryController, MarkdownRenderer).
//
// RULES:
//  - Shape must match the real obsidian.d.ts exactly — no invented members.
//  - Abstract classes with protected constructors stay as stubs (they can't
//    be instantiated in tests anyway — the Bases runtime owns their lifecycle).
//  - MarkdownRenderer.render is a static vi.fn() spy so tests can assert calls.
//
// These stubs are exported so src/bases/ modules compile under tsconfig.test.json
// (which aliases "obsidian" → this file).
// ---------------------------------------------------------------------------

/** Mirrors BasesConfigFile from obsidian.d.ts (since 1.10.0). */
export interface BasesConfigFile {
	filters?: unknown;
	properties?: Record<string, Record<string, unknown>>;
	formulas?: Record<string, string>;
	summaries?: Record<string, string>;
	views?: BasesConfigFileView[];
}

/** Mirrors BasesConfigFileView from obsidian.d.ts (since 1.10.0). */
export interface BasesConfigFileView {
	type: string;
	name: string;
	filters?: unknown;
	groupBy?: Record<string, unknown>;
}

/**
 * Mirrors BasesPropertyId from obsidian.d.ts (since 1.10.0).
 * A branded property identifier: `${BasesPropertyType}.${string}`.
 * In the mock we use a simpler `string` alias so test code can use plain strings.
 */
export type BasesPropertyId = string;

/**
 * Minimal stub for QueryController (extends Component; opaque — no public members in
 * obsidian.d.ts 1.13.1). Used only in BasesViewFactory / BasesView constructor.
 */
export class QueryController extends Component {}

/** Mirrors BasesViewConfig from obsidian.d.ts (since 1.10.0). */
export class BasesViewConfig {
	name: string = "";
	get(_key: string): unknown { return undefined; }
}

// ---------------------------------------------------------------------------
// BasesEntry + BasesQueryResult stubs (obsidian.d.ts:685, 971 @since 1.10.0)
//
// Declared before BasesView so BasesView.data can be typed as BasesQueryResult.
// ---------------------------------------------------------------------------

/**
 * Minimal stand-in for the real Bases `Value` wrapper (obsidian.d.ts:7246,
 * `export abstract class Value { abstract toString(): string; ... }`).
 *
 * Real `getValue()` NEVER returns a raw scalar — it always returns a `Value`
 * wrapper (or `null`). The mock previously typed `getValue` as returning
 * `unknown`, which let `BasesEntry` satisfy `cardRegistry.ts`'s
 * `BasesEntryLike` under the main tsconfig (where "obsidian" resolves to the
 * REAL typings and `Value` structurally has `toString()`) while silently
 * failing to satisfy it under tsconfig.test/tsconfig.mock (where "obsidian"
 * resolves to THIS file, and `unknown` is not assignable to `{ toString():
 * string } | null`) — a mock/reality divergence caught only by running
 * `typecheck:test`/`typecheck:mock`, not `typecheck`. Typed narrowly to the
 * one accessor every Story Forge caller reads (`toString()`) rather than
 * reproducing the rest of the abstract class (`isTruthy()`, `renderTo()`),
 * which nothing here calls.
 */
export interface MockBasesValue {
	toString(): string;
}

/**
 * Stub for BasesEntry (obsidian.d.ts:685 @since 1.10.0).
 *
 * Shape mirrors obsidian.d.ts: `file: TFile` + `getValue(propertyId): Value | null`.
 * `getValue` is a vi.fn() spy so tests can stub return values per property —
 * stub with a `{ toString(): string }` object (or `null`), never a raw scalar,
 * to match what the real API actually returns.
 */
export class BasesEntry {
	file: TFile = new TFile();
	getValue = vi.fn((_propertyId: string): MockBasesValue | null => null);
}

/**
 * Stub for BasesEntryGroup (obsidian.d.ts:710 @since 1.10.0).
 * Shape mirrors obsidian.d.ts: `key?: Value (unknown in mock); entries: BasesEntry[]; hasKey()`.
 * Value is an abstract class with no testable body — typed as `unknown` here.
 */
export class BasesEntryGroup {
	key?: unknown;
	entries: BasesEntry[] = [];
	hasKey(): boolean { return this.key !== undefined; }
}

/** Minimal stub for BasesQueryResult (obsidian.d.ts:971). */
export class BasesQueryResult {
	/** Flat list of result entries (mirrors BasesQueryResult.data). */
	data: BasesEntry[] = [];

	/** Grouped view of entries (mirrors BasesQueryResult.groupedData getter). */
	get groupedData(): BasesEntryGroup[] { return []; }
}

/**
 * Mirrors BasesViewFactory type from obsidian.d.ts (since 1.10.0).
 * (controller: QueryController, containerEl: HTMLElement) => BasesView
 */
export type BasesViewFactory = (controller: QueryController, containerEl: HTMLElement) => BasesView;

/**
 * Stub for BasesView abstract class (since 1.10.0).
 * Protected constructor — can only be subclassed, not instantiated directly.
 * Shape mirrors obsidian.d.ts:1105–1161.
 */
export abstract class BasesView extends Component {
	abstract type: string;
	app: App = new App();
	config: BasesViewConfig = new BasesViewConfig();
	allProperties: string[] = [];
	/**
	 * Mirrors BasesView.data: BasesQueryResult (obsidian.d.ts:1137).
	 * Typed as BasesQueryResult so subclass code can read data.data (BasesEntry[]).
	 */
	data: BasesQueryResult = new BasesQueryResult();

	// Constructor is protected in the real API; we must accept a QueryController.
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	protected constructor(_controller: QueryController) {
		super();
	}

	abstract onDataUpdated(): void;
}

/** Mirrors BasesViewRegistration interface from obsidian.d.ts (since 1.10.0). */
export interface BasesViewRegistration {
	name: string;
	icon: string;
	factory: BasesViewFactory;
	options?: (config: BasesViewConfig) => unknown[];
}

/**
 * MarkdownRenderer — mirrors the real static class in obsidian.d.ts.
 *
 * render() is a static vi.fn() spy so tests can assert it was called with
 * the correct args (app, markdown, el, sourcePath, component).
 *
 * Mirrors obsidian.d.ts:4147 (non-deprecated static render).
 */
export class MarkdownRenderer {
	static render = vi.fn(
		async (
			_app: App,
			_markdown: string,
			_el: HTMLElement,
			_sourcePath: string,
			_component: Component,
		): Promise<void> => {},
	);
}

/** obsidian.d.ts `SearchMatchPart` / `SearchResult`: matched `[start, end)` ranges and a score (higher is better). */
export type SearchMatchPart = [number, number];
export interface SearchResult {
	score: number;
	matches: SearchMatchPart[];
}

/**
 * obsidian.d.ts `prepareFuzzySearch(query): (text) => SearchResult | null`.
 * A stand-in, not Obsidian's algorithm: a case-insensitive greedy subsequence
 * match, `null` on a miss; the score falls with the start offset and the gaps
 * between matched characters, so an earlier, tighter match ranks higher.
 */
export function prepareFuzzySearch(query: string): (text: string) => SearchResult | null {
	const needle = query.toLowerCase();
	return (text: string): SearchResult | null => {
		const hay = text.toLowerCase();
		const matches: SearchMatchPart[] = [];
		let at = 0;
		for (const ch of needle) {
			const found = hay.indexOf(ch, at);
			if (found < 0) return null;
			const last = matches[matches.length - 1];
			if (last && last[1] === found) last[1] = found + 1;
			else matches.push([found, found + 1]);
			at = found + 1;
		}
		const start = matches[0]?.[0] ?? 0;
		const span = at - start;
		return { score: -(start + (span - needle.length)), matches };
	};
}

// ---------------------------------------------------------------------------
// Dataview API mock (T3.2 — engine registry tests)
//
// A minimal test double faithful to Dataview v0.5.68:
//   - execute / executeJs are vi.fn() spies (return resolved Promise)
//   - version.satisfies returns true (passing the >=0.5.31 gate by default)
//   - settings.enableDataviewJs defaults to false (safe default)
//
// Wired into App.plugins.plugins["dataview"].api so getDataviewApi() is
// testable. Tests can override individual vi.fn() mocks per-test:
//   dvApi.version.satisfies = vi.fn(() => false)  // simulate old version
//   dvApi.settings.enableDataviewJs = false       // simulate DVJS disabled
//   delete (app as any).plugins.plugins["dataview"]  // simulate absent Dataview
// ---------------------------------------------------------------------------

/**
 * Stand-in for Dataview's `Link` class (data-model/value.ts). A class, not a
 * plain object, because the real `Values.isLink` is `val instanceof Link`.
 */
export class MockDataviewLink implements DataviewLink {
	path: string;
	display?: string;
	subpath?: string;
	embed = false;
	type: "file" | "header" | "block" = "file";

	constructor(path: string, display?: string) {
		this.path = path;
		this.display = display;
	}

	/** Link.markdown() for a file link: `[[path|display]]`, display defaulting to the file title. */
	markdown(): string {
		const name = this.path.slice(this.path.lastIndexOf("/") + 1);
		const title = name.endsWith(".md") ? name.slice(0, -3) : name;
		return `${this.embed ? "!" : ""}[[${this.path}|${this.display ?? title}]]`;
	}
}

/** Dataview's default `renderNullAs` setting. */
const DATAVIEW_RENDER_NULL_AS = "\\-";

/** Values.toString (data-model/value.ts) for the literal kinds the mock produces. */
function dataviewValueToString(field: unknown, recursive = false): string {
	if (field === null || field === undefined) return DATAVIEW_RENDER_NULL_AS;
	if (field instanceof MockDataviewLink) return field.markdown();
	if (Array.isArray(field)) {
		const joined = field.map((f) => dataviewValueToString(f, true)).join(", ");
		return recursive ? `[${joined}]` : joined;
	}
	return String(field);
}

/**
 * A Dataview `DataArray` (api/data-array.ts) as a Proxy over a backing object, the way
 * `DataArrayImpl.wrap` builds one: `values`/`length`/`array()` are real members, and an
 * unknown property maps every element to that field (`to(prop)`). Deliberately NOT accepted
 * by the unpatched `Array.isArray` — Dataview's global `Array.isArray` polyfill is not applied.
 */
export function createMockDataArray<T>(items: T[]): DataviewDataArray<T> {
	const impl = { values: items, length: items.length, array: (): T[] => [...items] };
	return new Proxy(impl, {
		get(target, prop): unknown {
			if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop);
			if (!Number.isNaN(Number.parseInt(prop, 10))) return target.values[Number.parseInt(prop, 10)];
			return createMockDataArray(target.values.map((v) => (v as Record<string, unknown> | null)?.[prop]));
		},
	});
}

/** Minimal Dataview API test double (v0.5.68 shape). */
export interface MockDataviewApi {
	execute: Mock;
	executeJs: Mock;
	version: { satisfies: Mock };
	settings: { enableDataviewJs: boolean };
	/** plugin-api.ts `query` — default resolves an empty successful LIST; override with mockResolvedValueOnce. */
	query: Mock<DataviewApi["query"]>;
	value: DataviewApi["value"];
	index: DataviewApi["index"];
	/** Test helper (not on the real api): build a Link the way Dataview hands one back. */
	link(path: string, display?: string): MockDataviewLink;
}

/**
 * Create a fresh Dataview API test double.
 * By default version.satisfies returns true, enableDataviewJs is false and
 * the index is initialized.
 */
export function createMockDataviewApi(overrides?: Partial<{
	satisfies: boolean;
	enableDataviewJs: boolean;
	initialized: boolean;
}>): MockDataviewApi {
	return {
		execute: vi.fn(async () => {}),
		executeJs: vi.fn(async () => {}),
		version: {
			satisfies: vi.fn(() => overrides?.satisfies ?? true),
		},
		settings: {
			enableDataviewJs: overrides?.enableDataviewJs ?? false,
		},
		query: vi.fn<DataviewApi["query"]>(async () => ({
			successful: true,
			value: { type: "list", values: [] },
		})),
		value: {
			isLink: (val: unknown): val is DataviewLink => val instanceof MockDataviewLink,
			toString: (field: unknown): string => dataviewValueToString(field),
		},
		index: {
			initialized: overrides?.initialized ?? true,
		},
		link: (path: string, display?: string) => new MockDataviewLink(path, display),
	};
}

/**
 * Wire a MockDataviewApi onto an App instance at the standard plugin slot.
 * After calling this, getDataviewApi(app) will return the mock api.
 *
 * To simulate Dataview absent: delete (app as any).plugins.
 */
export function wireDataviewApi(app: App, api: MockDataviewApi): void {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const anyApp = app as any;
	if (!anyApp.plugins) {
		anyApp.plugins = { plugins: {} };
	}
	anyApp.plugins.plugins["dataview"] = { api };
}

/**
 * apiVersion — mirrors the real Obsidian global (obsidian.d.ts:400): "This is
 * the API version of the app, which follows the release cycle of the desktop
 * app." A plain value export so `src/` code doing
 * `import { apiVersion } from "obsidian"` compiles and reads a real string at
 * runtime (T4.6 — ADR-36 needs this to tell "Bases absent" apart from "Bases
 * present but disabled"; ungapped now because it was the load-bearing mock gap
 * that made the four availability combinations untestable).
 *
 * Exported as `let` (a live ES-module binding: any module that imports
 * `{ apiVersion }` and reads it inside a function body — not a value captured
 * at import time — observes a later mutation here) with companion setter/reset
 * helpers so per-test stubbing is explicit and typesafe
 * (`_setApiVersion("1.9.0")` / `_resetApiVersion()`), mirroring this file's own
 * `Notice._reset()` convention rather than tests reassigning the imported
 * binding directly (disallowed by ES module syntax for a bare `import`).
 */
export let apiVersion = "1.13.1";

/** Test-only: stub apiVersion for a single test (e.g. simulate an older Obsidian without Bases). */
export function _setApiVersion(v: string): void {
	apiVersion = v;
}

/** Test-only: restore the default apiVersion after a test stubs it. */
export function _resetApiVersion(): void {
	apiVersion = "1.13.1";
}

// --- Platform ---

/**
 * Platform — mirrors the real Obsidian Platform object.
 *
 * isMobile / isDesktop are mutable so tests can override them per-test:
 *   (Platform as { isMobile: boolean }).isMobile = true;
 *
 * The ConsentGate tests use vi.mock("obsidian") to override Platform globally.
 * When NOT using vi.mock, tests can mutate Platform directly.
 */
export const Platform = {
	isMobile: false,
	isDesktop: true,
	isMacOS: false,
};

// --- Keymap ---

/** Mirrors the real `Modifier` union in obsidian.d.ts. */
export type Modifier = "Mod" | "Ctrl" | "Meta" | "Shift" | "Alt";

/** obsidian.d.ts `KeymapContext` / `KeymapInfo`, as Obsidian hands them to a handler. */
export interface KeymapContext {
	modifiers: string | null;
	key: string | null;
	vkey: string;
}

/** obsidian.d.ts `KeymapEventListener`: return `false` to have the keymap prevent the default. */
export type KeymapEventListener = (evt: KeyboardEvent, ctx: KeymapContext) => false | unknown;

/** obsidian.d.ts `KeymapEventHandler`: what `Scope.register` returns. */
export interface KeymapEventHandler {
	scope: Scope;
	modifiers: string | null;
	key: string | null;
}

interface MockKeyHandler extends KeymapEventHandler {
	func: KeymapEventListener;
}

/** "Mod" → Meta on macOS, Ctrl elsewhere; sorted and joined, as Obsidian compiles modifiers. */
function compileModifiers(mods: readonly string[]): string {
	return mods.map((m) => (m === "Mod" ? (Platform.isMacOS ? "Meta" : "Ctrl") : m)).sort().join(",");
}

/**
 * Scope (obsidian.d.ts), with Obsidian 1.15.0's dispatch: handlers are tried in registration
 * order, and the FIRST one matching a specific key (or modifiers) decides — its result is returned
 * even when undefined, so a handler registered later for the same key never runs. A scope with no
 * match asks its parent.
 */
export class Scope {
	private readonly _keys: MockKeyHandler[] = [];

	constructor(private readonly _parent?: Scope) {}

	register(modifiers: Modifier[] | null, key: string | null, func: KeymapEventListener): KeymapEventHandler {
		const handler: MockKeyHandler = { scope: this, modifiers: modifiers ? compileModifiers(modifiers) : null, key, func };
		this._keys.push(handler);
		return handler;
	}

	unregister(handler: KeymapEventHandler): void {
		const at = this._keys.indexOf(handler as MockKeyHandler);
		if (at >= 0) this._keys.splice(at, 1);
	}

	_handleKey(evt: KeyboardEvent, ctx: KeymapContext): unknown {
		for (const h of this._keys) {
			const keyMatches = h.key === null || h.key.toLowerCase() === (ctx.key ?? "").toLowerCase();
			if (!keyMatches || (h.modifiers !== null && h.modifiers !== ctx.modifiers)) continue;
			const result = h.func(evt, ctx);
			if (result !== undefined || h.key !== null || h.modifiers !== null) return result;
		}
		return this._parent?._handleKey(evt, ctx);
	}
}

/**
 * Keymap — the static `isModifier`, plus the scope stack as Obsidian 1.15.0 runs it: ONE
 * `keydown` listener on the window in the capture phase, installed when the app starts (here: when
 * this module loads, before any plugin code registers a listener). It hands the key to the top
 * scope; when that returns `false` the event is `preventDefault` + `stopPropagation` — so it never
 * reaches the focused element's own listeners, while later capture listeners on the window itself
 * still run. `Mod` resolves per `Platform.isMacOS` (meta on macOS, ctrl elsewhere).
 */
export class Keymap {
	/** The app's keymap (`app.keymap` in Obsidian); the mock's popovers use it directly. */
	static _global: Keymap;
	private readonly _root = new Scope();
	private _stack: Scope[] = [];

	pushScope(scope: Scope): void {
		if (this._top() === scope) return;
		this._stack.push(scope);
	}

	popScope(scope: Scope): void {
		const at = this._stack.lastIndexOf(scope);
		if (at >= 0) this._stack.splice(at, 1);
	}

	_onKeyEvent(evt: KeyboardEvent): void {
		if (["Control", "Alt", "Shift", "Meta", "OS"].includes(evt.key)) return;
		const mods = [evt.ctrlKey && "Ctrl", evt.metaKey && "Meta", evt.altKey && "Alt", evt.shiftKey && "Shift"].filter((m): m is string => m !== false);
		const ctx: KeymapContext = { modifiers: compileModifiers(mods), key: evt.key, vkey: evt.code };
		if (this._top()._handleKey(evt, ctx) === false) {
			evt.preventDefault();
			evt.stopPropagation();
		}
	}

	/** Test reset: drop every pushed scope (a popover a test left open must not take the next test's keys). */
	_reset(): void {
		this._stack = [];
	}

	private _top(): Scope {
		return this._stack[this._stack.length - 1] ?? this._root;
	}

	static isModifier(evt: MouseEvent | TouchEvent | KeyboardEvent, modifier: Modifier): boolean {
		const e = evt as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean };
		switch (modifier) {
			case "Mod":
				return Boolean(Platform.isMacOS ? e.metaKey : e.ctrlKey);
			case "Ctrl":
				return Boolean(e.ctrlKey);
			case "Meta":
				return Boolean(e.metaKey);
			case "Shift":
				return Boolean(e.shiftKey);
			case "Alt":
				return Boolean(e.altKey);
		}
	}
}

Keymap._global = new Keymap();
window.addEventListener("keydown", (e) => { Keymap._global._onKeyEvent(e); }, true);

// --- Tasks (payload of the workspace `quit` event) ---

/**
 * Tasks — collects async work a `quit` listener registers. `add` runs the
 * callback and keeps its promise; `promise()` settles when all have settled
 * successfully (rejects with the first failure).
 */
export class Tasks {
	private readonly promises: Promise<unknown>[] = [];

	add(callback: () => Promise<unknown>): void {
		this.promises.push(callback());
	}

	addPromise(promise: Promise<unknown>): void {
		this.promises.push(promise);
	}

	isEmpty(): boolean {
		return this.promises.length === 0;
	}

	promise(): Promise<unknown> {
		return Promise.all(this.promises);
	}
}

// --- YAML ---

/** Delegates to the `yaml` package; may differ from Obsidian's parser in edge cases. */
export function parseYaml(yaml: string): unknown {
	return yamlParse(yaml);
}

/** Delegates to the `yaml` package; may differ from Obsidian's emitter in edge cases. */
export function stringifyYaml(obj: unknown): string {
	return yamlStringify(obj);
}

// --- Utilities ---

export function normalizePath(path: string): string {
	return path.replace(/\\/g, "/").replace(/\/+/g, "/");
}

/**
 * Realistic getAllTags implementation. obsidian.d.ts:3329 documents this as
 * *"Combines all tags from frontmatter and note content into a single array"* —
 * so it reads BOTH `cache.tags` (inline `#tags` in the body) and the
 * frontmatter `tags` key, and returns every tag with a leading `#`.
 *
 * The frontmatter half matters: the whole seed vault tags its notes in
 * frontmatter (`tags: [canon/character]`) and carries no inline tags at all,
 * so a mock that read only `cache.tags` reported every seed note as untagged —
 * a divergence from the real API that would let tag-driven code pass its tests
 * while resolving nothing in a real vault.
 *
 * Frontmatter `tags` accepts what Obsidian accepts: a list, or a single
 * comma/space-separated string. Non-string members are skipped rather than
 * stringified. Returns null when the note has no tags from either source.
 * Tests can override via vi.mocked(getAllTags).mockReturnValue(...).
 */
export const getAllTags = vi.fn(
	(cache: CachedMetadata): string[] | null => {
		const tags: string[] = (cache.tags ?? []).map((t) => t.tag);

		const fmTags: unknown = cache.frontmatter?.["tags"];
		const raw: unknown[] = Array.isArray(fmTags)
			? fmTags
			: typeof fmTags === "string"
				? fmTags.split(/[,\s]+/)
				: [];
		for (const entry of raw) {
			if (typeof entry !== "string") continue;
			const trimmed = entry.trim();
			if (trimmed === "") continue;
			tags.push(trimmed.startsWith("#") ? trimmed : `#${trimmed}`);
		}

		return tags.length === 0 ? null : tags;
	},
);

// --- Factories ---

export function createMockTFile(overrides?: Partial<{
	path: string;
	name: string;
	basename: string;
	extension: string;
	stat: Partial<{ ctime: number; mtime: number; size: number }>;
}>): TFile {
	const file = new TFile();
	if (overrides?.path !== undefined) file.path = overrides.path;
	if (overrides?.name !== undefined) file.name = overrides.name;
	if (overrides?.basename !== undefined) file.basename = overrides.basename;
	if (overrides?.extension !== undefined) file.extension = overrides.extension;
	if (overrides?.stat) {
		file.stat = {
			ctime: overrides.stat.ctime ?? 1000,
			mtime: overrides.stat.mtime ?? 2000,
			size: overrides.stat.size ?? 100,
		};
	}
	return file;
}

/** The files and folders an in-memory vault (`wireMemoryVault`) holds, by normalized path. */
export interface MemoryVault {
	files: Map<string, string>;
	folders: Set<string>;
}

/**
 * Back `app.vault`'s file API with an in-memory vault: `getAbstractFileByPath`, `getFileByPath`,
 * `read`, `cachedRead`, `create`, `process`, `createFolder`, and `app.fileManager.trashFile`. Each behaves as
 * obsidian.d.ts documents it: lookups return a `TFile`/`TFolder` or `null`, `create` and
 * `createFolder` fail on an existing path (and `create` when the parent folder is missing),
 * `read`/`process` fail on a file that is gone. The other vault mutators stay bare spies, so a
 * test can still prove none ran. Wires only methods the real API has (no fictional ones).
 */
export function wireMemoryVault(app: App): MemoryVault {
	const files = new Map<string, string>();
	const folders = new Set<string>();
	const parentOf = (p: string): string => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
	const nameOf = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
	const fileAt = (p: string): TFile => {
		const name = nameOf(p);
		const dot = name.lastIndexOf(".");
		return createMockTFile({
			path: p,
			name,
			basename: dot > 0 ? name.slice(0, dot) : name,
			extension: dot > 0 ? name.slice(dot + 1) : "",
		});
	};
	const folderAt = (p: string): TFolder => {
		const folder = new TFolder();
		folder.path = p;
		folder.name = nameOf(p);
		return folder;
	};
	const existing = (file: TAbstractFile): string => {
		const content = files.get(file.path);
		if (content === undefined) throw new Error(`File not found: ${file.path}`);
		return content;
	};
	const v = app.vault;
	vi.mocked(v.getAbstractFileByPath).mockImplementation((p: string) => {
		if (files.has(p)) return fileAt(p);
		if (folders.has(p)) return folderAt(p);
		return null;
	});
	vi.mocked(v.getFileByPath).mockImplementation((p: string) => (files.has(p) ? fileAt(p) : null));
	vi.mocked(v.read).mockImplementation(async (file: TFile) => existing(file));
	vi.mocked(v.cachedRead).mockImplementation(async (file: TFile) => existing(file));
	vi.mocked(v.create).mockImplementation(async (p: string, data: string) => {
		if (files.has(p) || folders.has(p)) throw new Error("File already exists.");
		const parent = parentOf(p);
		if (parent !== "" && !folders.has(parent)) throw new Error(`ENOENT: no such file or directory, open '${p}'`);
		files.set(p, data);
		return fileAt(p);
	});
	vi.mocked(v.process).mockImplementation(async (file: TFile, fn: (data: string) => string) => {
		const next = fn(existing(file));
		files.set(file.path, next);
		return next;
	});
	vi.mocked(v.createFolder).mockImplementation(async (p: string) => {
		if (files.has(p) || folders.has(p)) throw new Error("Folder already exists.");
		folders.add(p);
		return folderAt(p);
	});
	vi.mocked(app.fileManager.trashFile).mockImplementation(async (file: TAbstractFile) => {
		files.delete(file.path);
		folders.delete(file.path);
	});
	return { files, folders };
}

export function createMockCachedMetadata(overrides?: Partial<{
	tags: TagCache[];
	frontmatter: Record<string, unknown>;
	frontmatterLinks: FrontmatterLinkCache[];
}>): CachedMetadata {
	return {
		tags: overrides?.tags ?? [],
		frontmatter: overrides?.frontmatter ?? {},
		frontmatterLinks: overrides?.frontmatterLinks,
	};
}

/**
 * Build a TagCache entry (`tag` includes the `#`). The real `position` is
 * required, so a fixture places the token at `offset` on line 0.
 */
export function createMockTagCache(tag: string, offset = 0): TagCache {
	const end = offset + tag.length;
	return { tag, position: { start: { line: 0, col: offset, offset }, end: { line: 0, col: end, offset: end } } };
}

/**
 * Build a FrontmatterLinkCache entry.
 * key: frontmatter field path, e.g. "pov", "characters.0", "location".
 * link: the wikilink target (without brackets), e.g. "Mara Stoneway".
 */
export function createMockFrontmatterLink(
	key: string,
	link: string,
	displayText?: string,
): FrontmatterLinkCache {
	return {
		key,
		link,
		original: displayText ? `[[${link}|${displayText}]]` : `[[${link}]]`,
		displayText,
	};
}

// --- Debounce utility ---

/**
 * debounce — mirrors the real Obsidian `debounce(fn, ms, resetTimer?)` util.
 *
 * Returns a debounced function with `.cancel()` and `.run()` helpers so
 * tests can control timing without relying on real timers.
 *
 * Works with both real and fake timers (vi.useFakeTimers()).
 *
 * Parameters:
 *   fn         — the function to debounce
 *   ms         — delay in milliseconds
 *   resetTimer — if true (default), each call resets the timer
 */
/** Mirrors the real `Debouncer<T, V>` in obsidian.d.ts. */
export interface Debouncer<T extends unknown[], V> {
	(...args: [...T]): this;
	cancel(): this;
	run(): V | void;
}

export function debounce<T extends unknown[], R = void>(
	fn: (...args: T) => R,
	ms: number,
	resetTimer = true,
): Debouncer<T, R> {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let pending: { args: T } | null = null;

	const clearTimer = (): void => {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
	};

	const debounced = ((...args: T) => {
		pending = { args };
		if (timer !== null && resetTimer) clearTimer();
		if (timer === null) {
			timer = setTimeout(() => {
				timer = null;
				const p = pending;
				pending = null;
				if (p) fn(...p.args);
			}, ms);
		}
		return debounced;
	}) as Debouncer<T, R>;

	debounced.cancel = () => {
		clearTimer();
		pending = null;
		return debounced;
	};

	debounced.run = (): R | void => {
		clearTimer();
		if (!pending) return;
		const p = pending;
		pending = null;
		return fn(...p.args);
	};

	return debounced;
}


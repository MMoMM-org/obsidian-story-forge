/**
 * Self-contained DOM snippets evaluated in Obsidian's page over CDP (live-testing.md §5).
 *
 * Each snippet is a JS expression string that starts from the shared PRELUDE. The prelude is a
 * `String.raw` literal so regex escapes such as `\s` reach the page intact (a plain template
 * literal would turn `/\s+/` into `/s+/`). The snippets are unit-tested in jsdom
 * (test/live-unit/page.test.ts); there `globalThis.__laidOut` stands in for layout.
 *
 * DOCUMENTS: every live document — the main window, `activeDocument`, the settings window
 * (desktop settings open in their own window on Obsidian 1.15) and popouts — skipping closed ones.
 */

export const PRELUDE = String.raw`
const __docs = () => {
	const out = [document];
	const add = (d) => { if (d && !out.includes(d) && d.defaultView && !d.defaultView.closed) out.push(d); };
	if (typeof activeDocument !== "undefined") add(activeDocument);
	const a = typeof app !== "undefined" ? app : undefined;
	add(a?.setting?.containerEl?.ownerDocument);
	for (const w of a?.workspace?.floatingSplit?.children ?? []) add(w?.doc ?? w?.win?.document);
	return out;
};
const __all = (sel) => __docs().flatMap((d) => Array.from(d.querySelectorAll(sel)));
const __text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const __visible = (el) => {
	if (!el || !el.isConnected) return false;
	if (globalThis.__laidOut !== undefined) return globalThis.__laidOut(el);
	if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
	return el.getClientRects().length > 0;
};
const __find = (sel, text, exact) => __all(sel).find((el) => __visible(el)
	&& (text === undefined || text === null || (exact ? __text(el) === text : __text(el).includes(text))));
const __texts = (sel) => __all(sel).filter(__visible).map(__text);
const __setValue = (el, value) => {
	el.focus();
	el.value = value;
	el.dispatchEvent(new (el.ownerDocument.defaultView.Event)("input", { bubbles: true }));
};
const __key = (el, key) => {
	const KE = el.ownerDocument.defaultView.KeyboardEvent;
	el.dispatchEvent(new KE("keydown", { key, bubbles: true, cancelable: true }));
	el.dispatchEvent(new KE("keyup", { key, bubbles: true, cancelable: true }));
};
`;

const UNSAFE_IN_CODE: Readonly<Record<string, string>> = {
	"<": "\\u003C", ">": "\\u003E", "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t",
	"\0": "\\0", "\u2028": "\\u2028", "\u2029": "\\u2029",
};

/**
 * JSON-encode a value for use inside a snippet (code evaluated over CDP). `<`, `>` and line
 * terminators are escaped, so no value can end a string or a script it is placed in.
 */
export function lit(v: unknown): string {
	const json = JSON.stringify(v) as string | undefined;
	if (json === undefined) return "undefined";
	return json.replace(/[<>\b\f\n\r\t\0\u2028\u2029]/g, (c) => UNSAFE_IN_CODE[c] ?? c);
}

/** Wrap a body (that may `return` / `await`) into an expression with the prelude. */
export function snippet(body: string): string {
	return `(async () => {${PRELUDE}\n${body}\n})()`;
}

/** Visible texts of every element matching `sel`, across documents. */
export function textsOf(sel: string): string {
	return snippet(`return __texts(${lit(sel)});`);
}

/** Whether a visible element matches `sel` (and contains `text`). */
export function exists(sel: string, text?: string): string {
	return snippet(`return __find(${lit(sel)}, ${lit(text ?? null)}, false) !== undefined;`);
}

/** Click the first visible `sel` whose text is (`exact`) or contains `text`; true when clicked. */
export function clickEl(sel: string, text?: string, exact = false): string {
	return snippet(`const el = __find(${lit(sel)}, ${lit(text ?? null)}, ${lit(exact)}); if (!el) return false; el.click(); return true;`);
}

/**
 * Type `value` into the input matching `sel` (by aria-label etc.) and commit it: `enter` sends
 * the Enter keydown the tag fields commit on, `change` fires the change event (blur commit).
 */
export function typeInto(sel: string, value: string, commit: "enter" | "change" | "none"): string {
	return snippet(`
const el = __find(${lit(sel)});
if (!el) return false;
__setValue(el, ${lit(value)});
if (${lit(commit)} === "enter") __key(el, "Enter");
else if (${lit(commit)} === "change") el.dispatchEvent(new (el.ownerDocument.defaultView.Event)("change", { bubbles: true }));
return true;`);
}

/** Send Escape from inside the focused element of whichever document has focus. */
export function pressEscape(): string {
	return snippet(`
const doc = __docs().find((d) => d.hasFocus()) ?? document;
__key(doc.activeElement ?? doc.body, "Escape");
return true;`);
}

/** The focused element's aria-label, value and selection, in the focused document. */
export function focusInfo(): string {
	return snippet(`
for (const d of __docs()) {
	const el = d.activeElement;
	if (!el || el === d.body) continue;
	return { label: el.getAttribute("aria-label"), value: el.value ?? null, start: el.selectionStart ?? null, end: el.selectionEnd ?? null };
}
return null;`);
}

/** Notice texts: one string per notice, its heading and lines joined by " | ". */
export function noticeTexts(): string {
	return snippet(`
return __all(".notice").filter(__visible).map((n) => {
	const parts = Array.from(n.querySelectorAll(".sf-undo-notice-head, .sf-undo-notice-line")).map(__text);
	return parts.length > 0 ? parts.join(" | ") : __text(n);
});`);
}

/** What is open that `closeAll` must close: modal titles, prompts, notices, menus. */
export function openOverlays(): string {
	return snippet(`
const names = (sel) => __all(sel).filter(__visible).map((el) => __text(el.querySelector(".modal-title")) || el.className);
return { modals: names(".modal"), prompts: names(".prompt"), menus: __all(".menu").filter(__visible).length, notices: __all(".notice").filter(__visible).length };`);
}

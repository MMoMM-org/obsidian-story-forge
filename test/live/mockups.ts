/**
 * The signed-off mockup is the registry of screenshot states (live-testing.md §2, spec 011 T9.3).
 *
 * Spec 011's `mockups.html` has no JS registry: each state is a `<figure>` whose
 * `<figcaption><b>E1a · Fresh install.</b> …</figcaption>` names it, with its refs in
 * `<span class="mk-tag sdd">PRD F3-AC3</span>`. The parser reads that structure so the
 * signed-off file stays as signed off. `checkCoverage` makes a new mockup state fail the unit
 * suite until a scenario captures it or it is declared unreachable with a reason.
 */

export interface MockupState {
	/** `E1a`. */
	readonly id: string;
	/** `Fresh install`. */
	readonly title: string;
	/** Refs tagged in the caption: `PRD F3-AC3`, `D1`, `SDD`, `ADR-65`. */
	readonly refs: readonly string[];
}

const CAPTION = /<figcaption>\s*<b>\s*([A-Z]\d+[a-z])\s*·\s*([\s\S]*?)<\/b>([\s\S]*?)<\/figcaption>/g;
const REF = /<span class="mk-tag sdd">([\s\S]*?)<\/span>/g;

/** Plain text of `html`: tags removed until none is left, then any stray angle bracket. */
function stripTags(html: string): string {
	let text = html;
	for (let prev = ""; prev !== text;) {
		prev = text;
		text = text.replace(/<[^>]*>/g, "");
	}
	return text.replace(/[<>]/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** Every state in document order. Throws on a duplicate id. */
export function parseMockupStates(html: string): MockupState[] {
	const out: MockupState[] = [];
	for (const m of html.matchAll(CAPTION)) {
		const id = m[1] ?? "";
		if (out.some((s) => s.id === id)) throw new Error(`mockup state ${id} appears twice`);
		const title = stripTags(m[2] ?? "").replace(/\.$/, "");
		const refs = [...(m[3] ?? "").matchAll(REF)].map((r) => stripTags(r[1] ?? ""));
		out.push({ id, title, refs });
	}
	return out;
}

export interface CoverageReport {
	/** In the mockup, in neither list. */
	readonly missing: readonly string[];
	/** In a list, not in the mockup. */
	readonly unknown: readonly string[];
	/** Both captured and declared unreachable. */
	readonly both: readonly string[];
	/** Declared unreachable without a reason. */
	readonly noReason: readonly string[];
}

/** The state a key names: `E4a@phone` → `E4a`. */
export function stateOfKey(key: string): string {
	const at = key.indexOf("@");
	return at === -1 ? key : key.slice(0, at);
}

export function checkCoverage(
	states: readonly string[],
	scenarios: readonly string[],
	unreachable: Readonly<Record<string, string>>,
): CoverageReport {
	// A device-scoped key (`E4a@phone`) never equals a state id, so it never covers a whole state.
	const whole = Object.keys(unreachable);
	const known = new Set(states);
	const covered = new Set([...scenarios, ...whole]);
	const listed = [...scenarios, ...Object.keys(unreachable).map(stateOfKey)];
	return {
		missing: states.filter((s) => !covered.has(s)),
		unknown: [...new Set(listed.filter((s) => !known.has(s)))],
		both: scenarios.filter((s) => whole.includes(s)),
		noReason: Object.entries(unreachable).filter(([, r]) => r.trim() === "").map(([k]) => k),
	};
}

export function isCovered(r: CoverageReport): boolean {
	return r.missing.length === 0 && r.unknown.length === 0 && r.both.length === 0 && r.noReason.length === 0;
}

// --- screenshot variants and file names ---------------------------------------------------

export type Device = "desktop" | "phone" | "narrow";
export type Theme = "light" | "dark";

export interface Variant {
	readonly device: Device;
	readonly theme: Theme;
}

/** The default matrix: desktop and phone, light and dark (live-testing.md §6). */
export const DEFAULT_VARIANTS: readonly Variant[] = [
	{ device: "desktop", theme: "light" },
	{ device: "desktop", theme: "dark" },
	{ device: "phone", theme: "light" },
	{ device: "phone", theme: "dark" },
];

/**
 * `E3a-desktop-dark.png`, tiles `E3a-desktop-dark-p2.png`. Ids and parts are checked: a capital,
 * digits and at most one small letter (spec 021's mockups name states `C3`, `S1` with none).
 */
export function screenshotName(stateId: string, v: Variant, tile = 1): string {
	if (!/^[A-Z]\d+[a-z]?$/.test(stateId)) throw new Error(`not a mockup state id: ${stateId}`);
	if (!Number.isInteger(tile) || tile < 1) throw new Error(`tile must be 1 or more, got ${tile}`);
	return `${stateId}-${v.device}-${v.theme}${tile === 1 ? "" : `-p${tile}`}.png`;
}

/** The variants a state is captured in, minus device-scoped unreachable keys (`E4a@phone`). */
export function variantsFor(
	stateId: string,
	own: readonly Variant[] | undefined,
	unreachable: Readonly<Record<string, string>>,
): Variant[] {
	const blocked = (v: Variant): boolean =>
		`${stateId}@${v.device}` in unreachable || `${stateId}@${v.device}-${v.theme}` in unreachable;
	return (own ?? DEFAULT_VARIANTS).filter((v) => !blocked(v));
}

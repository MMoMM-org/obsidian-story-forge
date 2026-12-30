/**
 * boardGrouping — the Board's pure column model (spec 019, ADR-1).
 *
 * One generic `boardModel(rows, groupBy, ctx)` driven by the `GROUPINGS` table: each
 * grouping says which value a scene has, how its value columns are ordered and
 * labelled, and whether it has a "New …" column. Every scene lands in exactly one
 * column; a scene without a value goes to the "none" column, which is always drawn.
 * No DOM, no App.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — Internal API Changes, Complex Logic, ADR-1, ADR-2, ADR-7
 */

import type { FieldSpec } from "inspector/frontmatterWriter";
import { stageStyle } from "./renderShared";
import { FORGE_STAGES } from "./sceneStages";
import { actBeatLink, actLabel, type Link, type SceneRow } from "./workspaceModel";

// ---------------------------------------------------------------------------
// Types and constants
// ---------------------------------------------------------------------------

export type BoardGroupBy = "status" | "act" | "chapter" | "pov" | "location";

/** The groupings in Board-bar order (mockup G1b). */
export const BOARD_GROUP_BY: readonly BoardGroupBy[] = ["status", "act", "chapter", "pov", "location"];

export const BOARD_GROUP_LABEL: Readonly<Record<BoardGroupBy, string>> = {
	status: "Status",
	act: "Act",
	chapter: "Chapter",
	pov: "POV",
	location: "Location",
};

/** The `_forge` stage list, kept as an alias for the fallback (spec 020 ADR-2); no other reader. */
export const STATUS_VOCAB: readonly string[] = FORGE_STAGES;

export type ColumnValue =
	| { kind: "text"; text: string }
	| { kind: "number"; n: number }
	| { kind: "link"; link: Link };

export interface BoardColumn {
	/** Stable key: "status:draft", "act:2", "act:t:II", "chapter:1a", "pov:<name>", "none", "new" (ADR-2). */
	key: string;
	/** Header text, in full ("Act 1 · The Failing Light"): what announcements read. */
	label: string;
	/**
	 * The label split for the header when it ends in a shared beat (act only, mockup G3):
	 * `label === \`${head} · ${beat}\``. Absent when there is no beat.
	 */
	labelParts?: { head: string; beat: string };
	/** "unknown": a value outside the fixed list (Status only, spec 020 ADR-2). */
	role: "value" | "unknown" | "none" | "new";
	/** null for "none" and "new". */
	value: ColumnValue | null;
	/** Ordered by order (null last), then title; [] for "new". */
	scenes: SceneRow[];
	/** A link value with path "". */
	unresolved?: boolean;
	/**
	 * Status "value" and "unknown" columns: the stage's classes from stageStyle. Absent on
	 * "none" (no dot, mockup M2) and on every other grouping (no dot, spec 019 P4).
	 */
	stageClass?: string;
	/** Layout step output only (spec 021 `boardLayout`); never set by `boardModel`. */
	hidden?: boolean;
	/** Layout step output only (spec 021 `boardLayout`); never set by `boardModel`. */
	collapsed?: boolean;
}

export interface BoardContext {
	statuses: readonly string[];
	characters: readonly Link[];
	locations: readonly Link[];
}

// ---------------------------------------------------------------------------
// GROUPINGS
// ---------------------------------------------------------------------------

interface GroupingSpec {
	/** The frontmatter key the grouping reads and writes; only Status reads `statuses`. */
	field: (statuses: readonly string[]) => FieldSpec;
	/** The scene's value, or null → "none". */
	valueOf(row: SceneRow, ctx: BoardContext): ColumnValue | null;
	/** Value columns drawn even when empty. */
	fixedValues(ctx: BoardContext): ColumnValue[];
	/** The in-scope entity list `fixedValues` reads; absent → none, so the caller need not resolve one. */
	needs?: "characters" | "locations";
	/** Orders value columns; null keeps `fixedValues` order then first appearance. */
	compare: ((a: ColumnValue, b: ColumnValue) => number) | null;
	label(value: ColumnValue, scenes: SceneRow[]): string;
	/** The header's head and beat when the label ends in a beat; absent or null → none. */
	labelParts?(value: ColumnValue, scenes: SceneRow[]): { head: string; beat: string } | null;
	noneLabel: string;
	/** "New …" column label, or null when the grouping has none. */
	newLabel: string | null;
	/** Column key suffix after "<groupBy>:"; absent → the value's text. */
	keyOf?(value: ColumnValue): string;
	/** A value outside the fixed list → role "unknown". Absent → every value is known. Status only. */
	isKnown?: (value: ColumnValue, ctx: BoardContext) => boolean;
	/** Status only: the stage classes for a "value" or "unknown" column; "none" gets none. */
	stageClass?: (value: ColumnValue, ctx: BoardContext) => string;
	/** The value a drop on the "new" column writes; absent → null. */
	newValue?(columns: BoardColumn[]): ColumnValue;
	/** The field written for a column value; absent (or no value) → `field(statuses)`. */
	fieldFor?(value: ColumnValue): FieldSpec;
}

const naturalCompare = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

const textOf = (v: ColumnValue): string =>
	v.kind === "text" ? v.text : v.kind === "number" ? String(v.n) : v.link.name;

const STARTS_WITH_DIGIT = /^\d/;

/**
 * POV / location: columns key by `Link.name` (ADR-2), so two notes with the same
 * basename share one column.
 */
function linkGrouping(name: "pov" | "location", noneLabel: string,
	pick: (row: SceneRow) => Link | null, needs: "characters" | "locations"): GroupingSpec {
	return {
		field: () => ({ name, type: "relation" }),
		valueOf: (row) => {
			const l = pick(row);
			return l === null ? null : { kind: "link", link: l };
		},
		fixedValues: (ctx) => ctx[needs].map((link) => ({ kind: "link", link })),
		needs,
		compare: (a, b) => textOf(a).localeCompare(textOf(b)),
		label: (v) => textOf(v),
		noneLabel,
		newLabel: null,
	};
}

const WHOLE_NUMBER = /^-?\d+$/;

/**
 * A string act's column value: a whole number (`act: "2"`, quoted in YAML) joins the
 * numeric column, so a drop writes the number; anything else ("II", "2.5") stays text.
 */
function actTextValue(actText: string): ColumnValue | null {
	const text = actText.trim();
	if (text === "") return null;
	return WHOLE_NUMBER.test(text) ? { kind: "number", n: Number(text) } : { kind: "text", text };
}

export const GROUPINGS: Readonly<Record<BoardGroupBy, GroupingSpec>> = {
	status: {
		field: (statuses) => ({ name: "status", type: "select", values: [...statuses] }),
		valueOf: (row) => (row.status !== "" ? { kind: "text", text: row.status } : null),
		fixedValues: (ctx) => ctx.statuses.map((text) => ({ kind: "text", text })),
		compare: null,
		label: (v) => textOf(v),
		noneLabel: "No status",
		newLabel: null,
		isKnown: (v, ctx) => ctx.statuses.includes(textOf(v)),
		stageClass: (v, ctx) => stageStyle(textOf(v), ctx.statuses).cls,
	},
	act: {
		field: () => ({ name: "act", type: "number" }),
		valueOf: (row) => (row.act !== null ? { kind: "number", n: row.act } : actTextValue(row.actText)),
		fixedValues: () => [],
		compare: (a, b) => {
			if (a.kind === "number" && b.kind === "number") return a.n - b.n;
			if (a.kind === "number") return -1;
			if (b.kind === "number") return 1;
			return naturalCompare(textOf(a), textOf(b));
		},
		label: (v, scenes) => (v.kind === "number" ? actLabel(v.n, scenes) : `Act ${textOf(v)}`),
		/** The beat actLabel appends (one shared beat), kept apart for the header. */
		labelParts: (v, scenes) => {
			if (v.kind !== "number") return null;
			const beat = actBeatLink(scenes);
			return beat === null ? null : { head: actLabel(v.n, []), beat: beat.name };
		},
		noneLabel: "No act",
		newLabel: "New act",
		keyOf: (v) => (v.kind === "text" ? `t:${v.text}` : textOf(v)),
		/** Max numeric act + 1, else 1. */
		newValue: (columns) => {
			let max = 0;
			for (const c of columns) {
				if (c.value?.kind === "number" && c.value.n > max) max = c.value.n;
			}
			return { kind: "number", n: max + 1 };
		},
		/** A text act column ("II") writes a string, so it needs a text spec. */
		fieldFor: (v) => (v.kind === "text" ? { name: "act", type: "text" } : { name: "act", type: "number" }),
	},
	chapter: {
		field: () => ({ name: "chapter", type: "text" }),
		valueOf: (row) => (row.chapter !== "" ? { kind: "text", text: row.chapter } : null),
		fixedValues: () => [],
		compare: (a, b) => {
			const da = STARTS_WITH_DIGIT.test(textOf(a));
			const db = STARTS_WITH_DIGIT.test(textOf(b));
			if (da !== db) return da ? -1 : 1;
			return naturalCompare(textOf(a), textOf(b));
		},
		label: (v) => (STARTS_WITH_DIGIT.test(textOf(v)) ? `Chapter ${textOf(v)}` : textOf(v)),
		noneLabel: "No chapter",
		newLabel: "New chapter",
	},
	pov: linkGrouping("pov", "No POV", (row) => row.pov, "characters"),
	location: linkGrouping("location", "No location", (row) => row.location, "locations"),
};

// ---------------------------------------------------------------------------
// boardModel
// ---------------------------------------------------------------------------

function valueKey(groupBy: BoardGroupBy, v: ColumnValue): string {
	return `${groupBy}:${GROUPINGS[groupBy].keyOf?.(v) ?? textOf(v)}`;
}

function compareCards(a: SceneRow, b: SceneRow): number {
	const ao = a.order ?? Number.POSITIVE_INFINITY;
	const bo = b.order ?? Number.POSITIVE_INFINITY;
	if (ao !== bo) return ao - bo;
	return a.title.localeCompare(b.title);
}

type Bucket = { value: ColumnValue; scenes: SceneRow[] };

/** Code-unit order: deterministic across locales ("Draft" before "draft"). */
const codeUnitCompare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Value columns in column order: the known ones by `compare` (null keeps `fixedValues`
 * order, then first appearance), then the values outside the fixed list in code-unit order.
 */
function orderedEntries(spec: GroupingSpec, buckets: Map<string, Bucket>, ctx: BoardContext): [string, Bucket][] {
	const entries = [...buckets.entries()];
	const isKnown = spec.isKnown;
	const known = isKnown === undefined ? entries : entries.filter(([, b]) => isKnown(b.value, ctx));
	const unknown = isKnown === undefined ? [] : entries.filter(([, b]) => !isKnown(b.value, ctx));
	const compare = spec.compare;
	if (compare !== null) known.sort(([, a], [, b]) => compare(a.value, b.value));
	unknown.sort(([, a], [, b]) => codeUnitCompare(textOf(a.value), textOf(b.value)));
	return [...known, ...unknown];
}

/**
 * The Board's columns for `groupBy`: value columns, then values outside the fixed list
 * (Status), then "new" (act, chapter), then "none" (always).
 */
export function boardModel(rows: SceneRow[], groupBy: BoardGroupBy, ctx: BoardContext): BoardColumn[] {
	const spec = GROUPINGS[groupBy];
	const buckets = new Map<string, Bucket>();
	for (const value of spec.fixedValues(ctx)) {
		const key = valueKey(groupBy, value);
		if (!buckets.has(key)) buckets.set(key, { value, scenes: [] });
	}
	const none: SceneRow[] = [];
	for (const row of rows) {
		const value = spec.valueOf(row, ctx);
		if (value === null) { none.push(row); continue; }
		const key = valueKey(groupBy, value);
		const bucket = buckets.get(key) ?? { value, scenes: [] };
		bucket.scenes.push(row);
		buckets.set(key, bucket);
	}

	const columns: BoardColumn[] = orderedEntries(spec, buckets, ctx).map(([key, { value, scenes }]) => {
		const sorted = [...scenes].sort(compareCards);
		const role = spec.isKnown === undefined || spec.isKnown(value, ctx) ? "value" : "unknown";
		const column: BoardColumn = { key, label: spec.label(value, sorted), role, value, scenes: sorted };
		if (value.kind === "link" && value.link.path === "") column.unresolved = true;
		const parts = spec.labelParts?.(value, sorted) ?? null;
		if (parts !== null) column.labelParts = parts;
		const stageClass = spec.stageClass?.(value, ctx);
		if (stageClass !== undefined) column.stageClass = stageClass;
		return column;
	});
	if (spec.newLabel !== null) {
		columns.push({ key: "new", label: spec.newLabel, role: "new", value: null, scenes: [] });
	}
	columns.push({ key: "none", label: spec.noneLabel, role: "none", value: null, scenes: [...none].sort(compareCards) });
	return columns;
}

// ---------------------------------------------------------------------------
// Writing helpers
// ---------------------------------------------------------------------------

/** The value a drop on the "new" column writes for act (max numeric act + 1, else 1); null for others. */
export function newColumnValue(columns: BoardColumn[], groupBy: BoardGroupBy): ColumnValue | null {
	return GROUPINGS[groupBy].newValue?.(columns) ?? null;
}

/**
 * The field a grouping writes. For "act", a text `value` (a column like "II") gets a
 * text spec so the writer accepts the string; a number or no value gets the number
 * spec. Other groupings ignore `value`. Status takes its select values from `stages`; every
 * other grouping ignores `stages`.
 */
export function groupField(
	groupBy: BoardGroupBy,
	stages: readonly string[],
	value?: ColumnValue,
): { key: string; field: FieldSpec } {
	const spec = GROUPINGS[groupBy];
	const field = (value !== undefined ? spec.fieldFor?.(value) : undefined) ?? spec.field(stages);
	return { key: field.name, field };
}

/** ColumnValue → frontmatter value: text → string, number → number, link → "[[name]]" (never the label). */
export function toFrontmatter(v: ColumnValue): string | number {
	switch (v.kind) {
		case "text": return v.text;
		case "number": return v.n;
		case "link": return `[[${v.link.name}]]`;
	}
}

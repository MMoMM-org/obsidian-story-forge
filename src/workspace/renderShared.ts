/**
 * renderShared — small DOM helpers shared by the workspace renderers.
 *
 * @ref docs/XDD/specs/006-declarative-views/plan/phase-3.md
 */

import { plotlineColor, stripLink, type SceneRow } from "./workspaceModel";

/** Neutral dot color (theme token) for scenes with no plotline. */
export const NEUTRAL_DOT_COLOR = "var(--text-faint)";

/** Dot color for a scene: its first plotline's color, else neutral. */
export function rowColor(row: SceneRow): string {
	const first = row.plotlines[0];
	return first !== undefined ? plotlineColor(stripLink(first)) : NEUTRAL_DOT_COLOR;
}

/** CSS-class-safe slug for a status value ("In Progress" → "in-progress"). */
export function statusSlug(status: string): string {
	return status
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

/**
 * Append a colored dot to `parent`. The data-driven color travels as the
 * `--sf-dot-color` custom property that styles.css reads, not as an inline
 * background, so a theme can still restyle the dot (#49).
 */
export function appendDot(parent: HTMLElement, cls: string, color: string): HTMLElement {
	const dot = parent.createSpan({ cls });
	dot.setCssProps({ "--sf-dot-color": color });
	return dot;
}

/** Append a status badge to `parent`; skips an empty status. */
export function appendStatusBadge(parent: HTMLElement, status: string): HTMLElement | null {
	if (status === "") return null;
	return parent.createSpan({ cls: `sf-tl-st sf-tl-st--${statusSlug(status)}`, text: status });
}

/**
 * Deterministic accent color for a Kanban column header, keyed by status name.
 * Falls back to a neutral theme token for unrecognized statuses.
 *
 * Color palette chosen to be theme-agnostic (CSS vars or direct colors):
 *  idea → muted blue-grey, outline → soft teal, draft → amber, revised → blue,
 *  done → green, final → purple. "No status" → text-faint.
 */
const STATUS_COLUMN_COLORS: Record<string, string> = {
	idea:    "var(--color-base-50)",
	outline: "#4bb6ab",
	draft:   "#d9a441",
	revised: "#5b8bd0",
	done:    "#6ac47a",
	final:   "#8a7cf0",
};

export function statusColumnColor(status: string): string {
	return STATUS_COLUMN_COLORS[status] ?? "var(--text-faint)";
}

/** Options for `fieldLink`. */
export interface FieldLinkOptions {
	/** Make the link a Tab stop (Timeline: true; Kanban card: false). Default true. */
	tabStop?: boolean;
	/** Tooltip for an unresolved name. */
	unresolvedTitle?: string;
}

/** Tooltip for a name with no note yet (spec 018 P3, mockup K5). */
export const UNRESOLVED_NAME_TITLE = "No note with this name yet";

/**
 * Append a name span: `data-sf-link` + `role=link` when `path !== ""`; plain text
 * (no link marker) when `""`. One definition of "a name" for Timeline and Kanban (ADR-3).
 */
export function fieldLink(
	parent: HTMLElement,
	cls: string,
	text: string,
	path: string,
	options: FieldLinkOptions = {},
): HTMLElement {
	const el = parent.createSpan({ cls, text });
	if (path !== "") {
		el.setAttribute("data-sf-link", path);
		el.setAttribute("role", "link");
		if (options.tabStop ?? true) el.setAttribute("tabindex", "0");
	} else if (options.unresolvedTitle !== undefined) {
		el.setAttribute("title", options.unresolvedTitle);
	}
	return el;
}

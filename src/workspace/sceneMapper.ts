/**
 * sceneMapper — the impure adapter that maps a scene `TFile` to a pure `SceneRow`.
 *
 * Kept separate from `workspaceModel` (which stays pure/DOM-free) because this reads
 * `metadataCache`: frontmatter for flat fields, frontmatterLinks for relations, and a
 * second lookup to resolve the beat note's display name (alias/title) — the source of
 * the Timeline act label (ADR-11). Never throws; missing data → ""/[]/null.
 *
 * @ref docs/XDD/specs/006-declarative-views/solution.md — ADR-11
 * @ref docs/XDD/specs/018-kanban-card-fields/solution.md — ADR-1 (link labels are presentation only)
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-7 (chapter, actText)
 * @ref docs/XDD/specs/020-management-view-config/solution.md — ADR-8 (status as text)
 * @ref schema/scene.json — act, chapter, order, storyDay, when, status, wordcount, subtitle, pov, location, characters, plotlines, beat
 */

import type { App, FrontmatterLinkCache, TFile } from "obsidian";
import type { Link, SceneRow } from "./workspaceModel";
import { stripLinkSuffix } from "links/wikilinkText";

function fmNumber(v: unknown): number | null {
	return typeof v === "number" ? v : null;
}

function fmString(v: unknown): string {
	return typeof v === "string" ? v : "";
}

/** A free-text field: a string trimmed, a finite number as String(n); "" otherwise. */
function fmText(v: unknown): string {
	if (typeof v === "string") return v.trim();
	return typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

/** One scalar as text: a string trimmed, a finite number or a boolean as String(v); "" otherwise. */
function scalarText(v: unknown): string {
	if (typeof v === "string") return v.trim();
	if (typeof v === "boolean") return String(v);
	return typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

/**
 * A scene status as text (spec 020 ADR-8): a scalar via `scalarText`, a list by its
 * first entry that gives non-empty text; "" ("No status") otherwise. Case is kept.
 */
function statusText(v: unknown): string {
	if (!Array.isArray(v)) return scalarText(v);
	for (const entry of v as unknown[]) {
		const text = scalarText(entry);
		if (text !== "") return text;
	}
	return "";
}

/** Strip a leading emoji / punctuation run from a beat title (e.g. "🎬 Foo" → "Foo"). */
function stripLeadingGlyph(title: string): string {
	return title.replace(/^[^\p{L}\p{N}]+/u, "").trim();
}

/** Map a scene note to a render-ready SceneRow, resolving relation basenames + the beat name. */
export function mapSceneRow(app: App, file: TFile): SceneRow {
	const cache = app.metadataCache.getFileCache(file);
	const fm = cache?.frontmatter ?? {};
	const links = cache?.frontmatterLinks ?? [];

	const linkByKey = (key: string): string | null =>
		links.find((l) => l.key === key)?.link ?? null;
	const linksOf = (field: string): FrontmatterLinkCache[] =>
		links.filter((l) => l.key === field || l.key.startsWith(`${field}.`));
	const linksByField = (field: string): string[] => linksOf(field).map((l) => l.link);

	// Resolve a link text to a {name, path} Link. Null only when there is no link text;
	// an unresolved link keeps its text as the name with an empty path (not clickable).
	// The API takes a linkpath: a `#heading` / `#^block` subpath is dropped first ([[Ada#Intro]] → Ada).
	const resolveLink = (linktext: string | null): Link | null => {
		if (!linktext) return null;
		const linkpath = stripLinkSuffix(linktext) || linktext;
		const dest = app.metadataCache.getFirstLinkpathDest(linkpath, file.path);
		return dest ? { name: dest.basename, path: dest.path } : { name: linkpath, path: "" };
	};

	// A frontmatter link → Link, carrying its display text as `label` only for [[Note|Label]].
	// `name` stays the basename: it is the grouping key (ADR-1).
	const toLink = (fl: FrontmatterLinkCache): Link | null => {
		const base = resolveLink(fl.link);
		if (!base) return null;
		const label = fl.displayText && fl.displayText !== fl.link ? fl.displayText : undefined;
		return label ? { ...base, label } : base;
	};

	// pov: a single link ("pov") or a list ("pov.0", "pov.1", …) → the first entry that
	// resolves, else the first entry (unresolved), else null.
	const firstResolvedOf = (field: string): Link | null => {
		const candidates = linksOf(field).flatMap((fl) => toLink(fl) ?? []);
		return candidates.find((l) => l.path !== "") ?? candidates[0] ?? null;
	};
	const singleLink = (key: string): Link | null => {
		const fl = links.find((l) => l.key === key);
		return fl ? toLink(fl) : null;
	};

	const beat = linkByKey("beat") ?? "";
	// Same linkpath rule as resolveLink: [[Beat#Midpoint]] resolves to Beat (#153). `beat` stays raw.
	const beatDest = beat !== "" ? app.metadataCache.getFirstLinkpathDest(stripLinkSuffix(beat) || beat, file.path) : null;
	const plotlineLinks = linksByField("plotlines");

	return {
		file,
		title: fmString(fm["title"]) || file.basename,
		act: fmNumber(fm["act"]),
		actText: fmString(fm["act"]).trim(),
		chapter: fmText(fm["chapter"]),
		order: fmNumber(fm["order"]),
		storyDay: fmNumber(fm["storyDay"]),
		when: fmString(fm["when"]),
		status: statusText(fm["status"]),
		pov: firstResolvedOf("pov"),
		location: singleLink("location"),
		characters: linksOf("characters").flatMap((fl) => toLink(fl) ?? []),
		plotline: plotlineLinks.length > 0 ? resolveLink(plotlineLinks[0]!) : null,
		plotlines: plotlineLinks, // raw; the model resolves/strips these
		beat,
		beatName: beatDest ? beatDisplayName(app, beatDest) : "",
		beatPath: beatDest?.path ?? "",
		wordcount: fmNumber(fm["wordcount"]),
		subtitle: fmString(fm["subtitle"]).trim(),
	};
}

/** A beat note's display name: alias first, else the emoji-stripped title. */
function beatDisplayName(app: App, dest: TFile): string {
	const fm = app.metadataCache.getFileCache(dest)?.frontmatter ?? {};
	const aliases: unknown = fm["aliases"];
	if (Array.isArray(aliases) && typeof aliases[0] === "string" && aliases[0] !== "") {
		return aliases[0];
	}
	const title = fmString(fm["title"]) || dest.basename;
	return stripLeadingGlyph(title);
}

/**
 * runSectionQuery — run a Codex section's DQL view note and return its data.
 *
 * Sections call `dvApi.query(source, subjectPath)` and draw the result with the
 * panel's own components; they never use `dvApi.execute` or a QueryEngine. Only
 * TABLE and LIST queries are supported. Never throws: every failure is an
 * `{ok:false,error}` result the drawer shows inside that section only.
 *
 * @ref spec 016 SDD/ADR-1
 * @ref spec 016 SDD/Error Handling
 */

import type { App } from "obsidian";
import { getDataviewApi } from "engines/EngineRegistry";
import { rewriteThisLink } from "engines/rewriteThisLink";
import { readNoteContent } from "import/fencedBlock";
import { extractQueryBlocks } from "import/queryBlocks";

export type SectionResult =
	| { ok: true; type: "list"; rows: unknown[] } // Dataview Literal values
	| { ok: true; type: "table"; headers: string[]; rows: unknown[][] }
	| { ok: false; error: string };

export const NO_SINGLE_BLOCK_ERROR = "The view note has no single dataview block.";
export const UNSUPPORTED_QUERY_ERROR = "Sections support TABLE and LIST queries.";
export const DATAVIEW_MISSING_ERROR = "Dataview is not available.";

/** First keyword of a DQL query, skipping blank lines and `//` comment lines. */
function queryKeyword(source: string): string {
	for (const line of source.split("\n")) {
		const trimmed = line.trim();
		if (trimmed === "" || trimmed.startsWith("//")) continue;
		return (/^[A-Za-z]+/.exec(trimmed)?.[0] ?? "").toUpperCase();
	}
	return "";
}

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export async function runSectionQuery(
	app: App,
	viewPath: string,
	subjectPath: string,
): Promise<SectionResult> {
	let content: string | null;
	try {
		content = await readNoteContent(app, viewPath);
	} catch (err) {
		return { ok: false, error: `Could not read the view note ${viewPath}: ${errorMessage(err)}` };
	}
	if (content === null) {
		return { ok: false, error: `The view note ${viewPath} is missing.` };
	}

	const blocks = extractQueryBlocks(content);
	const block = blocks.length === 1 ? blocks[0] : undefined;
	if (!block || block.lang !== "dataview") {
		return { ok: false, error: NO_SINGLE_BLOCK_ERROR };
	}

	const keyword = queryKeyword(block.body);
	if (keyword === "TASK" || keyword === "CALENDAR") {
		return { ok: false, error: UNSUPPORTED_QUERY_ERROR };
	}

	// Re-read on every call: Dataview can be disabled between plan and query.
	const dvApi = getDataviewApi(app);
	if (!dvApi) {
		return { ok: false, error: DATAVIEW_MISSING_ERROR };
	}

	try {
		const result = await dvApi.query(rewriteThisLink(block.body, subjectPath), subjectPath);
		if (!result.successful) {
			return { ok: false, error: String(result.error) };
		}
		const value = result.value;
		if (value.type === "table") {
			return { ok: true, type: "table", headers: value.headers, rows: value.values };
		}
		if (value.type === "list") {
			return { ok: true, type: "list", rows: value.values };
		}
		return { ok: false, error: UNSUPPORTED_QUERY_ERROR };
	} catch (err) {
		return { ok: false, error: errorMessage(err) };
	}
}

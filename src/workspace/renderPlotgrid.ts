/**
 * renderPlotgrid — read-only Scene × Plotline coverage matrix (M6 rework).
 *
 * Renders a grid where ROWS = ALL in-scope scenes, COLUMNS = `model.plotlines`. The model's
 * plotlines come from the full plotline scope (resolvePlotlineScope), so a plotline with zero
 * scene memberships still has a column; the caller filters them by the view layout via
 * `plotgridLayout` (spec 021). A scene with zero plotlines (or only hidden ones) keeps its row.
 *
 * This surface is READ-ONLY. There is NO click/keydown write path, no commit, no
 * processFrontMatter call, no InteractionHandler. Cells are purely informational.
 *
 * Row header (col 1):  scene order index + title as a [data-sf-link] drill span.
 * Column headers:      plotline name, colour-coded via plotlineColor(name).
 *                      Unresolved plotline (path === "") columns are flagged/muted.
 *
 * Filled cell (has(sceneIdx, plotline) === true):
 *   Shows compact indicator: status badge + `when` field ("Draft · Night 1"). The badge is
 *   `appendStatusBadge(…, "sf-pg-cell-status")`: its dot takes the stage colour of the passed
 *   stage list; the plotline colour stays on the cell's left border (spec 020 P3, M5c).
 *
 * Cell DOM (read-only):
 *   [role="cell"].sf-pg-cell
 *   [data-sf-scene=<file.path>][data-sf-plotline=<plotline.name>]
 *   - Filled cells: class sf-pg-cell--filled, aria-label "<status> · <when>", or
 *     "<value>, not in the stage list · <when>" for a status the list does not hold
 *   - Unresolved column cells: [aria-disabled="true"]
 *
 * Table DOM:
 *   [role="table"].sf-pg-table
 *     .sf-pg-thead > .sf-pg-tr
 *       [role="columnheader"].sf-pg-corner          (top-left corner)
 *       [role="columnheader"].sf-pg-col-head        (one per plotline, colour-coded)
 *     .sf-pg-tbody > .sf-pg-tr                      (one per scene)
 *       [role="rowheader"].sf-pg-row-head           (scene order + title)
 *       [role="cell"].sf-pg-cell                    (one per plotline, read-only)
 *
 * Layout (spec 021, ADR-1): the caller passes the filtered model (`plotgridLayout(...).model`), so
 * only shown plotline columns are drawn; scene rows are never dropped (F3-4, F3-5). With every
 * column hidden by a stale layout, "No plotline columns shown." with Show all sits before the
 * table, and the rows are still drawn. No collapse in the Plotgrid (PRD Won't Have).
 *
 * @ref docs/XDD/specs/007-interactive-views/plan/ — M6 rework
 * @ref docs/XDD/specs/007-interactive-views/solution.md — ADR-14
 * @ref docs/XDD/specs/020-management-view-config/solution.md — User Interface & UX (Plotgrid cell)
 * @ref docs/XDD/specs/021-visible-columns-lanes/solution.md — Error Handling, Building Block View (renderPlotgrid)
 */

import { emptyLine } from "../panel/components";
import { renderLayoutNote } from "./layoutPanel";
import { LAYOUT_NOTE_TEXT, PANEL_TEXT, type LayoutSummary } from "./layoutViews";
import {
	type PlotgridModel,
	plotlineColor,
	type SceneRow,
} from "./workspaceModel";
import { appendDot, appendStatusBadge, notInListLabel, stageStyle } from "./renderShared";

/** The layout's part in the Plotgrid: plain data and one callback; the renderer reads no settings. */
export interface PlotgridLayoutDeps {
	summary: LayoutSummary;
	/** The allHidden note's "Show all". */
	showAll(): void;
}

// ---------------------------------------------------------------------------
// Main render (read-only)
// ---------------------------------------------------------------------------

/**
 * Render a read-only Scene × Plotline coverage matrix into `host`.
 *
 * Columns = `model.plotlines`, already filtered and ordered by the caller via `plotgridLayout`.
 * Rows = all in-scope scenes (including 0-plotline scenes).
 *
 * @param host   Host element to render into
 * @param model  Output of plotgridModelFromScope()
 * @param stages The scene stage list the cell badges follow (`sceneStages(…).stages`)
 * @param layout Absent: drawn as before spec 021 (CON-6)
 */
export function renderPlotgrid(
	host: HTMLElement,
	model: PlotgridModel,
	stages: readonly string[],
	layout?: PlotgridLayoutDeps,
): void {
	if (model.scenes.length === 0) {
		emptyLine(host, "No scenes in scope.");
		return;
	}

	if (layout?.summary.allHidden === true) {
		renderLayoutNote(host, LAYOUT_NOTE_TEXT.plotgrid.allHidden, PANEL_TEXT.showAll, () => layout.showAll());
	}

	// Build the grid table
	const tableEl = host.createDiv({ cls: "sf-pg-table" });
	tableEl.setAttribute("role", "table");
	tableEl.setAttribute("aria-label", "Plotgrid: scenes by plotline");

	// Header row: corner + one column header per plotline
	const theadEl = tableEl.createDiv({ cls: "sf-pg-thead" });
	const headRowEl = theadEl.createDiv({ cls: "sf-pg-tr" });

	// Corner cell (top-left)
	const cornerEl = headRowEl.createDiv({ cls: "sf-pg-th sf-pg-corner" });
	cornerEl.setAttribute("role", "columnheader");
	cornerEl.textContent = "Plotgrid";

	// One column header per plotline, colour-coded
	for (const plotline of model.plotlines) {
		const isUnresolved = plotline.path === "";
		const thEl = headRowEl.createDiv({
			cls: isUnresolved
				? "sf-pg-th sf-pg-col-head sf-pg-col-head--unresolved"
				: "sf-pg-th sf-pg-col-head",
		});
		thEl.setAttribute("role", "columnheader");
		thEl.setAttribute("aria-label", plotline.name);
		thEl.setAttribute("title", isUnresolved ? `${plotline.name} (unresolved)` : plotline.name);
		thEl.setAttribute("data-sf-plotline-col", plotline.name);

		// Colour dot + name
		if (!isUnresolved) {
			const color = plotlineColor(plotline.name);
			appendDot(thEl, "sf-pg-col-dot", color);
			thEl.setCssProps({ "--sf-pg-col-color": color });
		}

		const nameSpan = thEl.createSpan({
			cls: "sf-pg-col-name",
			text: plotline.name,
		});
		if (!isUnresolved) {
			nameSpan.setAttribute("data-sf-link", plotline.path);
			nameSpan.setAttribute("role", "link");
			nameSpan.setAttribute("tabindex", "0");
		}
	}

	// Body rows: one row per scene
	const tbodyEl = tableEl.createDiv({ cls: "sf-pg-tbody" });

	for (let sceneIdx = 0; sceneIdx < model.scenes.length; sceneIdx++) {
		const scene = model.scenes[sceneIdx]!;
		renderSceneRow(tbodyEl, scene, sceneIdx, model, stages);
	}
}

// ---------------------------------------------------------------------------
// Row rendering
// ---------------------------------------------------------------------------

function renderSceneRow(
	tbody: HTMLElement,
	scene: SceneRow,
	sceneIdx: number,
	model: PlotgridModel,
	stages: readonly string[],
): void {
	const rowEl = tbody.createDiv({ cls: "sf-pg-tr" });
	rowEl.setAttribute("role", "row");

	// Row header: scene order index + title as drill link
	const rhEl = rowEl.createDiv({ cls: "sf-pg-row-head" });
	rhEl.setAttribute("role", "rowheader");

	const orderLabel = scene.order !== null ? `${scene.order}. ` : "";
	const titleSpan = rhEl.createSpan({
		cls: "sf-pg-scene-title",
		text: `${orderLabel}${scene.title}`,
	});
	titleSpan.setAttribute("data-sf-link", scene.file.path);
	titleSpan.setAttribute("role", "link");
	titleSpan.setAttribute("tabindex", "0");

	// One read-only cell per plotline column
	for (const plotline of model.plotlines) {
		const isUnresolved = plotline.path === "";
		const isFilled = model.has(sceneIdx, plotline);

		const cellEl = rowEl.createDiv({
			cls: isFilled
				? "sf-pg-cell sf-pg-cell--filled"
				: "sf-pg-cell",
		});
		// Read-only: role="cell" (not gridcell — no interactivity)
		cellEl.setAttribute("role", "cell");
		cellEl.setAttribute("data-sf-scene", scene.file.path);
		cellEl.setAttribute("data-sf-plotline", plotline.name);

		if (isUnresolved) {
			cellEl.setAttribute("aria-disabled", "true");
		} else {
			cellEl.setCssProps({ "--sf-pg-col-color": plotlineColor(plotline.name) });
		}

		if (isFilled) {
			renderFilledContent(cellEl, scene, stages);
		}
		// No event listeners — read-only.
	}
}

// ---------------------------------------------------------------------------
// Filled cell content
// ---------------------------------------------------------------------------

/**
 * Render the compact indicator inside a filled cell:
 * status badge + when field (e.g. "Draft · Night 1"), and the cell's aria label.
 */
function renderFilledContent(cell: HTMLElement, scene: SceneRow, stages: readonly string[]): void {
	const innerEl = cell.createSpan({ cls: "sf-pg-cell-inner" });

	// Status badge (appendStatusBadge skips an empty status)
	appendStatusBadge(innerEl, scene.status, stages, "sf-pg-cell-status");

	// When field
	if (scene.when !== "") {
		innerEl.createSpan({
			cls: "sf-pg-cell-when",
			text: scene.when,
		});
	}

	const label = cellLabel(scene, stages);
	if (label !== "") cell.setAttribute("aria-label", label);
}

/** "<status> · <when>", or "<value>, not in the stage list · <when>"; an empty half is left out (M5c). */
function cellLabel(scene: SceneRow, stages: readonly string[]): string {
	const status =
		scene.status === "" || stageStyle(scene.status, stages).known
			? scene.status
			: notInListLabel(scene.status);
	return [status, scene.when].filter((part) => part !== "").join(" · ");
}

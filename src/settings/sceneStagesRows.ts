/**
 * sceneStagesRows — the "Scene stages" group of Settings › Story Forge (spec 020, ADR-7; M7a–M7e).
 *
 * Two drawn rows, read-only over the stage list: "Stages" shows the list the management views
 * follow and where it came from; "Counts as written from" stores the Navigator's threshold in
 * data.json. Nothing here writes a note.
 *
 * The source texts carry a light markup: `**bold**` and `` `code` `` spans, drawn as `<strong>`
 * and `<code>` with createEl (no innerHTML). A marker without its closing pair stays literal.
 *
 * @ref docs/XDD/specs/020-management-view-config/solution.md — User Interface & UX (Settings)
 */
import type { DropdownComponent, Setting } from "obsidian";
import { appendStatusBadge } from "workspace/renderShared";
import { writtenStages, type SceneStages, type StageSource, type WrittenStages } from "workspace/sceneStages";

export interface SceneStagesDeps {
	/** sceneStages(fileClasses, entityTags().scene, scenePaths), read on every draw. */
	current: () => SceneStages;
	getWrittenFrom: () => string | null;
	/** main.ts setWrittenFrom: saves the setting and redraws the open Navigators. */
	setWrittenFrom: (stage: string) => Promise<void>;
	/** Opens a vault file: app.workspace.openLinkText(path, "", false). */
	openFile: (path: string) => void;
}

export const STAGES_ROW = {
	name: "Stages",
	desc: "The stages of a scene's status, used by the Board, Timeline, Plotgrid and Navigator. Change them in the scene FileClass.",
} as const;

export const WRITTEN_FROM_ROW = {
	name: "Counts as written from",
	desc: "Scenes at this stage or a later one count as written in the Navigator's progress.",
} as const;

const BUILTIN = "Built-in `_forge` stages:";
const FOLDER_CLAIM = "the folder of your scenes";

/** The source line texts (M7a, M7c, M7e), with `**bold**` and `` `code` `` markup. */
export function sourceText(source: StageSource): string[] {
	if (source.kind === "builtin") {
		switch (source.reason) {
			case "no-fileclass":
				return [`${BUILTIN} no FileClass claims the tag **${source.sceneTag}** or the folder of a scene.`];
			case "no-status-values":
				return [`${BUILTIN} the \`status\` field of ${source.name} has no values.`];
			case "unreadable-values-source":
				return [`${BUILTIN} the \`status\` field of ${source.name} takes its values from a note or a query, which Story Forge can't read.`];
		}
	}
	const lines = [fileClassLine(source)];
	if (source.alsoClaimedBy.length > 0) {
		lines.push(`Also claimed by ${source.alsoClaimedBy.join(", ")}. The first by path is used.`);
	}
	return lines;
}

function fileClassLine(source: Extract<StageSource, { kind: "fileclass" }>): string {
	const from = `From **${source.name}** · ${source.path}`;
	if (source.name !== source.claimant) {
		const claim = source.claimedBy === "tag" ? `the tag **${source.sceneTag}**` : FOLDER_CLAIM;
		return `${from}, the base of ${source.claimant}, which claims ${claim}`;
	}
	return source.claimedBy === "folder" ? `${from} — it claims ${FOLDER_CLAIM}.` : from;
}

/** The note under the dropdown when the stored stage is no longer in the list (M7d); "" otherwise. */
export function fallbackText(writtenFrom: string, w: WrittenStages): string {
	if (w.rule === "revised") return `“${writtenFrom}” is no longer a stage, so revised is used.`;
	if (w.rule === "last") return `“${writtenFrom}” is no longer a stage, so the last stage, ${w.threshold}, is used.`;
	return "";
}

/** The file a source names, for Open FileClass; null when no FileClass claims the scenes. */
function sourcePath(source: StageSource): string | null {
	return source.kind === "builtin" && source.reason === "no-fileclass" ? null : source.path;
}

/** Row "Stages": description, the stages (badges), the source line(s), the Open FileClass button. */
export function renderStagesRow(setting: Setting, deps: SceneStagesDeps): void {
	const { stages, source } = deps.current();
	setting.setName(STAGES_ROW.name).setDesc(STAGES_ROW.desc);
	const badges = setting.descEl.createDiv({ cls: "sf-ss-stages" });
	for (const stage of stages) appendStatusBadge(badges, stage, stages);
	for (const line of sourceText(source)) appendMarkup(setting.descEl.createDiv({ cls: "sf-ss-source" }), line);
	const path = sourcePath(source);
	if (path === null) return;
	setting.addButton((button) => button.setButtonText("Open FileClass").onClick(() => deps.openFile(path)));
}

/** Row "Counts as written from": dropdown of the stages; the fallback note. Redraws itself after a change. */
export function renderWrittenFromRow(setting: Setting, deps: SceneStagesDeps): void {
	setting.setName(WRITTEN_FROM_ROW.name);
	let dropdown: DropdownComponent | null = null;
	const paint = (): void => {
		const { stages } = deps.current();
		const stored = deps.getWrittenFrom();
		const w = writtenStages(stages, stored);
		setting.setDesc(WRITTEN_FROM_ROW.desc);
		if (w.fellBack && stored !== null) setting.descEl.createDiv({ cls: "sf-ss-fallback", text: fallbackText(stored, w) });
		if (dropdown === null) return;
		dropdown.selectEl.empty();
		for (const stage of stages) dropdown.addOption(stage, stage);
		dropdown.setValue(w.threshold);
	};
	setting.addDropdown((d) => {
		dropdown = d;
		d.onChange((stage) => {
			deps.setWrittenFrom(stage).then(paint, (err: unknown) => {
				console.debug("[StoryForge] settings: could not store the written threshold", err);
				paint();
			});
		});
	});
	paint();
}

const MARKERS = ["**", "`"] as const;

/** One complete markup span in a text: its bounds, its marker and the text between the markers. */
interface MarkupSpan {
	start: number;
	end: number;
	marker: (typeof MARKERS)[number];
	inner: string;
}

/** Append `text` to `parent`, drawing `**x**` as <strong> and `` `x` `` as <code>. */
export function appendMarkup(parent: HTMLElement, text: string): void {
	let rest = text;
	while (rest.length > 0) {
		const next = nextSpan(rest);
		if (next === null) break;
		parent.appendText(rest.slice(0, next.start));
		parent.createEl(next.marker === "**" ? "strong" : "code", { text: next.inner });
		rest = rest.slice(next.end);
	}
	if (rest.length > 0) parent.appendText(rest);
}

/** The first complete `**…**` or `` `…` `` span in `text`, or null. */
function nextSpan(text: string): MarkupSpan | null {
	let best: MarkupSpan | null = null;
	for (const marker of MARKERS) {
		const start = text.indexOf(marker);
		if (start < 0 || (best !== null && start >= best.start)) continue;
		const close = text.indexOf(marker, start + marker.length);
		if (close < 0) continue;
		best = { start, end: close + marker.length, marker, inner: text.slice(start + marker.length, close) };
	}
	return best;
}

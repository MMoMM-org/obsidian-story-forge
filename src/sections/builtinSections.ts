/**
 * builtinSections — the registry of built-in Codex sections (spec 016, SDD/ADR-5).
 *
 * One entry per kind's native relation section: the section a shipped catalog view
 * (`section/<name>`) can replace. `label` and `nativeEmpty` are the native section's header and
 * empty text; `drawNative` is the renderer's own drawer, so the native fallback draws exactly
 * what the panel drew before sections became views.
 */

import type { SchemaKind } from "schema/generatedKinds";
import type { PanelDeps } from "panel/renderPanel";
import type { NoteContext } from "scoping/NoteContext";
import { drawCharacterAppearsIn } from "panel/renderers/character";
import { drawLocationScenesHere } from "panel/renderers/location";
import { drawObjectAppearsIn } from "panel/renderers/object";
import { drawLoreReferencedBy } from "panel/renderers/lore";
import { drawPlotlineScenes } from "panel/renderers/plotline";
import { drawBookScenes } from "panel/renderers/book";
import { drawScenePlotlines } from "panel/renderers/scene";

export interface BuiltInSection {
	/** `"<kind>.<slug>"`, e.g. `"location.scenes-here"`. */
	readonly id: string;
	readonly kind: SchemaKind;
	/** The native section header, e.g. `"Scenes here"`. */
	readonly label: string;
	/** The shipped catalog view, e.g. `"section/scenes-here"`. */
	readonly artifactId: string;
	/** The native section's empty text, e.g. `"No scenes here yet."`. */
	readonly nativeEmpty: string;
	readonly drawNative: (el: HTMLElement, ctx: NoteContext, deps: PanelDeps) => void;
}

export const BUILT_IN_SECTIONS: readonly BuiltInSection[] = Object.freeze([
	{ id: "character.appears-in", kind: "character", label: "Appears in", artifactId: "section/appears-in", nativeEmpty: "No scenes yet.", drawNative: drawCharacterAppearsIn },
	{ id: "location.scenes-here", kind: "location", label: "Scenes here", artifactId: "section/scenes-here", nativeEmpty: "No scenes here yet.", drawNative: drawLocationScenesHere },
	{ id: "object.appears-in", kind: "object", label: "Appears in", artifactId: "section/object-appears-in", nativeEmpty: "No scenes yet.", drawNative: drawObjectAppearsIn },
	{ id: "lore.referenced-by", kind: "lore", label: "Referenced by", artifactId: "section/referenced-by", nativeEmpty: "Not referenced yet.", drawNative: drawLoreReferencedBy },
	{ id: "plotline.scenes", kind: "plotline", label: "Scenes", artifactId: "section/plotline-scenes", nativeEmpty: "No scenes in this plotline yet.", drawNative: drawPlotlineScenes },
	{ id: "book.scenes", kind: "book", label: "Scenes", artifactId: "section/book-scenes", nativeEmpty: "No scenes in this book yet.", drawNative: drawBookScenes },
	{ id: "scene.plotlines", kind: "scene", label: "Plotlines", artifactId: "section/scene-plotlines", nativeEmpty: "No plotlines yet.", drawNative: drawScenePlotlines },
]);

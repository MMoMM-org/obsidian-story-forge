/**
 * kindSectionsBaseline.test.ts — the hook-less panel of every kind, pinned (spec 016 T3.1, ADR-5).
 *
 * The snapshots were written against the renderers as they were BEFORE the native kind sections
 * moved into exported drawers, so they pin "no behaviour change without the hook" for all seven
 * kinds, with and without the Library — panelCharacterization covers three kinds and no Library.
 */
import { describe, expect, it } from "vitest";
import type { EntityKind } from "scoping/NoteContext";
import { KIND_LINKS, LIBRARY, NO_LINKS, kindPanelHtml } from "./kindSectionsFixtures";

const KINDS: EntityKind[] = ["character", "location", "object", "lore", "plotline", "book", "scene"];

describe.each([
	["without the Library", undefined],
	["with the Library", LIBRARY],
] as const)("panel without the kindSections hook (%s)", (_name, collections) => {
	it.each(KINDS)("%s with links", (kind) => {
		expect(kindPanelHtml(kind, KIND_LINKS[kind]!, collections)).toMatchSnapshot();
	});

	it.each(KINDS)("%s without links", (kind) => {
		expect(kindPanelHtml(kind, NO_LINKS, collections)).toMatchSnapshot();
	});
});

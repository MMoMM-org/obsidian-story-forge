/**
 * Shared fixtures for the kind-section tests (spec 016 T3.1): one rich link set per kind — every
 * relation the native kind sections filter on, plus noise they must skip — a stand-in Library, and
 * a panel renderer that can wire the `kindSections` hook.
 */
import type { TFile } from "obsidian";
import { augmentEl, createMockTFile } from "../__mocks__/obsidian";
import { renderPanel, type PanelDeps } from "panel/renderPanel";
import type { PanelCollections } from "panel/collectionSections";
import type { EntityKind, NoteContext, ResolvedEntity } from "scoping/NoteContext";

export interface KindLinks { entities: ResolvedEntity[]; backlinks: ResolvedEntity[] }

export const file = (name: string): TFile => createMockTFile({ basename: name, path: `${name}.md` });
export const out = (name: string, kind: EntityKind, field: string, extra: Partial<ResolvedEntity> = {}): ResolvedEntity => ({ file: file(name), kind, relation: "outgoing", field, ...extra });
export const back = (name: string, kind: EntityKind, field: string, extra: Partial<ResolvedEntity> = {}): ResolvedEntity => ({ file: file(name), kind, relation: "backlink", field, ...extra });

export const KIND_LINKS: Record<string, KindLinks> = {
	character: { entities: [out("Tom", "character", "allies")], backlinks: [back("Scene 2", "scene", "characters"), back("Scene 1", "scene", "pov"), back("Scene 1", "scene", "characters"), back("Lens", "object", "owner"), back("Oath", "lore", "related")] },
	location: { entities: [out("World", "location", "world"), out("Tom", "character", "inhabitants")], backlinks: [back("Scene 1", "scene", "location"), back("Scene 2", "scene", "pov"), back("Cellar", "location", "world")] },
	object: { entities: [out("Tom", "character", "owner")], backlinks: [back("Scene 1", "scene", "objects"), back("Scene 3", "scene", "body", { fuzzy: true }), back("Tom", "character", "owns")] },
	lore: { entities: [out("Myth", "lore", "related")], backlinks: [back("Scene 1", "scene", "lore"), back("Oath", "lore", "related"), back("Stray", "lore", "related", { unresolved: true }), back("Lens", "object", "related", { unresolved: true })] },
	plotline: { entities: [], backlinks: [back("Scene b", "scene", "plotlines"), back("Scene a", "scene", "plotlines"), back("Scene c", "scene", "book")] },
	book: { entities: [], backlinks: [back("Scene b", "scene", "book"), back("Scene a", "scene", "book", { unresolved: true }), back("Scene c", "scene", "plotlines")] },
	scene: { entities: [out("Tom", "character", "pov"), out("Arc", "plotline", "plotlines"), out("Gone", "plotline", "plotlines", { unresolved: true }), out("Scene 2", "scene", "next")], backlinks: [] },
};

export const NO_LINKS: KindLinks = { entities: [], backlinks: [] };

const OWNER_OF: Record<string, string> = { "Tom.md": "character", "World.md": "location", "Cellar.md": "location", "Lens.md": "object", "Oath.md": "lore", "Myth.md": "lore" };
export const LIBRARY: PanelCollections = {
	sections: [{ id: "character", label: "Characters" }, { id: "location", label: "Locations" }, { id: "object", label: "Objects" }, { id: "lore", label: "Lore" }],
	collectionOf: (f) => OWNER_OF[f.path] ?? null,
};

export function kindDeps(collections: PanelCollections | undefined): PanelDeps {
	return { onOpenLink: () => {}, collapsed: {}, toggleCollapse: () => {}, resolveAsset: (s) => s, ...(collections ? { collections } : {}) };
}

export function kindContext(kind: EntityKind, links: KindLinks): NoteContext {
	return { activeFile: file("Subject"), activeKind: kind, ...links, frontmatter: { aliases: ["X"], status: "open" }, resolvedAt: 0 };
}

/** The panel's HTML; `withHook` wires `kindSections` given the deps it is drawn with. */
export function kindPanelHtml(
	kind: EntityKind,
	links: KindLinks,
	collections: PanelCollections | undefined,
	withHook?: (deps: PanelDeps) => NonNullable<PanelDeps["kindSections"]>,
): string {
	const el = augmentEl(document.createElement("div"));
	const deps = kindDeps(collections);
	if (withHook) deps.kindSections = withHook(deps);
	renderPanel(kindContext(kind, links), el, deps);
	return el.innerHTML;
}

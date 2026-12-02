/**
 * ScopingService — entity tags through a live getter (spec 011, T3.2).
 *
 * The service is constructed with a getter, not a map, and must call it on
 * every classify/resolve: a renamed tag takes effect on the next resolve
 * without rebuilding the service (ADR-55, the registry is the single source).
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-3.md — T3.2
 * @ref PRD/F2-AC3; SDD/Internal API Changes (ScopingService)
 */

import { describe, expect, it, vi } from "vitest";
import {
	createMockTagCache,
	App,
	createMockCachedMetadata,
	createMockFrontmatterLink,
	createMockTFile,
	type CachedMetadata,
	type TFile,
} from "../__mocks__/obsidian";
import { ScopingService } from "../../src/scoping/ScopingService";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "../../src/tags/entityTags";

const RENAMED: EntityTags = { ...DEFAULT_ENTITY_TAGS, character: "story/hero" };

const active = createMockTFile({ path: "10 Manuscript/Scene 1.md" });
const hero = createMockTFile({ path: "30 Canon/Mara.md" });

function makeApp(): App {
	const app = new App();
	const caches = new Map<TFile, CachedMetadata>([
		[active, createMockCachedMetadata({
			tags: [createMockTagCache("#Story/Hero")],
			frontmatterLinks: [createMockFrontmatterLink("characters.0", "Mara")],
		})],
		[hero, createMockCachedMetadata({ tags: [createMockTagCache("#story/hero")] })],
	]);
	vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) => caches.get(f) ?? null);
	vi.mocked(app.metadataCache.getFirstLinkpathDest).mockImplementation((l) => (l === "Mara" ? hero : null));
	return app;
}

describe("ScopingService — entity tags getter", () => {
	it("classifies by the tags the getter returns, case-insensitively", () => {
		const service = new ScopingService(makeApp(), () => RENAMED);
		expect(service.classify(hero)).toBe("character");
		expect(service.classify(active)).toBe("character");
	});

	it("reads the getter on every resolve: changing the returned map changes the classification", () => {
		let tags: EntityTags = DEFAULT_ENTITY_TAGS;
		const service = new ScopingService(makeApp(), () => tags);

		const before = service.resolve(active);
		expect(before.activeKind).toBe("unknown");
		expect(before.entities.map((e) => e.kind)).toEqual(["unknown"]);

		tags = RENAMED;
		const after = service.resolve(active);
		expect(after.activeKind).toBe("character");
		expect(after.entities.map((e) => e.kind)).toEqual(["character"]);
	});

	it("drops the old default tag once the kind is renamed", () => {
		const app = makeApp();
		const legacy = createMockTFile({ path: "30 Canon/Old.md" });
		vi.mocked(app.metadataCache.getFileCache).mockImplementation((f) =>
			f === legacy ? createMockCachedMetadata({ tags: [createMockTagCache("#canon/character")] }) : null);
		const service = new ScopingService(app, () => RENAMED);
		expect(service.classify(legacy)).toBe("unknown");
	});
});

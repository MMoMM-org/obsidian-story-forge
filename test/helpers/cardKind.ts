/**
 * Card kind fixtures (spec 011 T3.3): the `kindOf` a host hands a Card, built the way
 * every host builds it — `createCardKindOf` over an entity-tag getter.
 */
import { createCardKindOf } from "codex/cards/shared";
import { DEFAULT_ENTITY_TAGS, type EntityTags } from "tags/entityTags";

/** The shipped tags: what a host with no overrides classifies by. */
export const defaultKindOf = createCardKindOf(() => DEFAULT_ENTITY_TAGS);

/** A host whose writer has changed some entity tags. */
export function kindOfWith(overrides: Partial<EntityTags>): ReturnType<typeof createCardKindOf> {
	return createCardKindOf(() => ({ ...DEFAULT_ENTITY_TAGS, ...overrides }));
}

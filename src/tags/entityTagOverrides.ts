/**
 * entityTagOverrides — the stored form of the entity tags (spec 011, ADR-55).
 *
 * `settings.entityTags` holds only the kinds the user changed; the full map is
 * always derived (`normalizeEntityTags`). Normalising never writes a default
 * into settings, so a later change to a shipped default still reaches users
 * who never touched that kind.
 */

import { DEFAULT_ENTITY_TAGS, KIND_ORDER, normalizeEntityTags, type EntityTags } from "./entityTags";

/** The overridden kinds only; an absent kind means its default tag. */
export type EntityTagOverrides = Partial<EntityTags>;

/**
 * Normalizer: the overrides from a stored value or a full map. Cleans each tag
 * as `normalizeEntityTags` does, then keeps only kinds that differ from the
 * default (case-sensitively: a re-cased default is the writer's choice).
 */
export function toEntityTagOverrides(raw: unknown): EntityTagOverrides {
	const full = normalizeEntityTags(raw);
	const out: EntityTagOverrides = {};
	for (const kind of KIND_ORDER) {
		if (full[kind] !== DEFAULT_ENTITY_TAGS[kind]) out[kind] = full[kind];
	}
	return out;
}

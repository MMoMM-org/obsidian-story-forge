/**
 * tagRenamer throughput — T7.5 phase validation of spec 011: a rename walks notes one after another
 * (Phase 8), so `renameNoteTags` must keep up on the mock vault. The floor is 50 notes/s; the bound
 * below (200 notes in under 4 s) is that floor, with the same margin kept so CI does not flake.
 *
 * @ref docs/XDD/specs/011-configurable-entity-tags/plan/phase-7.md — T7.5
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renameNoteTags } from "tags/tagRenamer";
import { CORPUS_FROM, CORPUS_TO, buildNote } from "./fixtures/tagCorpus";
import { note, rig, stopRigs } from "./fixtures/renameRig";

afterEach(() => {
	stopRigs();
	vi.restoreAllMocks();
});

const NOTES = 200;
const MIN_NOTES_PER_SECOND = 50;
const BUDGET_MS = (NOTES / MIN_NOTES_PER_SECOND) * 1000;

/** One note: `tags` in the frontmatter plus two or three inline tokens, varying with `i`. */
function fixture(i: number): { path: string; text: string; occurrences: ReturnType<typeof buildNote>["occurrences"] } {
	const inline = 2 + (i % 2);
	const marked = Array.from({ length: inline }, (_, k) => `Line ${k}: «#${CORPUS_FROM}${k === 1 ? "/villain" : ""}» appears.\n`).join("");
	const body = buildNote(`n${i}`, marked, "");
	const header = note({ aliases: [`Note ${i}`], tags: [CORPUS_FROM, "other"] }, "");
	const text = header + body.text;
	const shift = header.length;
	const occurrences = body.occurrences.map((o) => ({ ...o, offset: o.offset + shift, end: o.end + shift }));
	return { path: `20 Characters/N${i}.md`, text, occurrences };
}

describe("renameNoteTags — throughput on the mock vault", () => {
	it(`renames ${NOTES} notes in sequence at no less than ${MIN_NOTES_PER_SECOND} notes per second`, async () => {
		const h = rig();
		const notes = Array.from({ length: NOTES }, (_, i) => fixture(i));
		const files = notes.map((n) => h.file(n.path, n.text));

		const start = performance.now();
		const results = [];
		for (const [i, n] of notes.entries()) {
			results.push(await renameNoteTags(h.app, files[i]!, n.occurrences, CORPUS_FROM, CORPUS_TO));
		}
		const elapsed = performance.now() - start;

		console.debug(`renameNoteTags throughput: ${(NOTES / (elapsed / 1000)).toFixed(0)} notes/s (${elapsed.toFixed(0)} ms for ${NOTES} notes)`);
		expect(results.filter((r) => r.status !== "renamed")).toEqual([]);
		expect(elapsed).toBeLessThan(BUDGET_MS);
	}, BUDGET_MS * 3);
});

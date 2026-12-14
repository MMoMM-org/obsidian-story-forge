/**
 * rewriteThisLink — substitute `[[this]]` in a DQL query with the subject note's wikilink.
 *
 * Dataview does NOT treat the literal `[[this]]` token as a self-reference — it
 * resolves it as a link to a note actually named "this", which is always empty.
 * We rewrite the exact token `[[this]]` to the full-path wikilink of the subject
 * note (without `.md`) so Dataview resolves it correctly.
 * Limitation: `[[this|alias]]` and `[[this#heading]]` are NOT substituted; only
 * the exact `[[this]]` token is matched. Use the literal note name for those.
 *
 * Shared by DataviewDqlEngine and the Codex section query (spec 016 T3.3).
 */
export function rewriteThisLink(query: string, subjectPath: string): string {
	const subjectLink = "[[" + subjectPath.replace(/\.md$/, "") + "]]";
	return query.replace(/\[\[this\]\]/g, () => subjectLink);
}

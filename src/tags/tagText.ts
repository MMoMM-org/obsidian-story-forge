/**
 * tagText — the wording shared by the tag change dialog, its completion notice and the Entity tags
 * settings group (spec 011 T8.3, T8.4): counts with their noun, a file's name, and the
 * "3 story files and 1 collection" phrase.
 */

/** "1 note", "3 notes". */
export function plural(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

/** The file name without folder and extension: how a note or a catalog install is named. */
export function baseName(path: string): string {
	const base = path.slice(path.lastIndexOf("/") + 1);
	const dot = base.lastIndexOf(".");
	return dot > 0 ? base.slice(0, dot) : base;
}

/** "3 story files and 1 collection"; empty when both are zero. */
export function filesPhrase(files: number, collections: number): string {
	const bits: string[] = [];
	if (files > 0) bits.push(plural(files, "story file", "story files"));
	if (collections > 0) bits.push(plural(collections, "collection", "collections"));
	return bits.join(" and ");
}

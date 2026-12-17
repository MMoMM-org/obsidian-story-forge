/**
 * frontmatterWriter — removing a key (spec 019 T1.6).
 *
 * `value: undefined` deletes the key (assigning undefined would leave a YAML key
 * behind), and the capture reads the slot after the delete: absent, so undo
 * restores the old value. `null` still writes `null`.
 *
 * @ref docs/XDD/specs/019-kanban-group-by/solution.md — ADR-3, Implementation Gotchas
 * @ref PRD/F3 AC-3, AC-5
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, TFile } from "../__mocks__/obsidian";
import {
	commit,
	commitMany,
	installWriteRecorder,
	type CommitEntry,
	type WriteRecorder,
} from "inspector/frontmatterWriter";
import type { FieldChange, Slot } from "../../src/undo/journalTypes";
import { MARA, UNRELATED, setup as journalSetup, teardownAndCheckUntouched } from "../undo/journalHarness";

const PATH = "30 Scenes/Scene 4.md";
const present = (value: unknown): Slot => ({ present: true, value });
const ABSENT: Slot = { present: false };

const active: { uninstall(): void }[] = [];
afterEach(() => {
	active.splice(0).forEach((h) => h.uninstall());
	vi.restoreAllMocks();
});

function setup(fm: Record<string, unknown>) {
	const app = new App();
	const file = new TFile();
	file.path = PATH;
	app.fileManager._setFrontmatter(PATH, fm);
	const calls: (readonly FieldChange[])[] = [];
	const recorder: WriteRecorder = { record: (_path, changes) => void calls.push(changes) };
	active.push(installWriteRecorder(app, recorder));
	return { app, file, calls, stored: () => app.fileManager._getFrontmatter(PATH) };
}

const pov = (value: unknown): CommitEntry => ({ key: "pov", value, field: { name: "pov", type: "relation" } });
const order = (value: number): CommitEntry => ({ key: "order", value, field: { name: "order", type: "number" } });

describe("commitMany with value undefined", () => {
	it("leaves no key behind", async () => {
		const { app, file, stored } = setup({ pov: "[[Mara]]", status: "draft" });
		const result = await commitMany(app, file, [pov(undefined)]);
		expect(result).toEqual({ ok: true });
		expect(Object.keys(stored())).toEqual(["status"]);
	});

	it("captures before present and after absent", async () => {
		const { app, file, calls } = setup({ pov: "[[Mara]]" });
		await commitMany(app, file, [pov(undefined)]);
		expect(calls).toEqual([[{ key: "pov", before: present("[[Mara]]"), after: ABSENT }]]);
	});

	it("null still writes null", async () => {
		const { app, file, stored, calls } = setup({ pov: "[[Mara]]" });
		await commitMany(app, file, [pov(null)]);
		expect(Object.prototype.hasOwnProperty.call(stored(), "pov")).toBe(true);
		expect(stored().pov).toBeNull();
		expect(calls).toEqual([[{ key: "pov", before: present("[[Mara]]"), after: present(null) }]]);
	});

	it("removes and sets in one processFrontMatter call", async () => {
		const { app, file, stored, calls } = setup({ pov: "[[Mara]]", order: 10 });
		await commitMany(app, file, [pov(undefined), order(20)]);
		expect(app.fileManager.processFrontMatter).toHaveBeenCalledTimes(1);
		expect(stored()).toStrictEqual({ order: 20 });
		expect(calls).toEqual([[
			{ key: "pov", before: present("[[Mara]]"), after: ABSENT },
			{ key: "order", before: present(10), after: present(20) },
		]]);
	});

	it("removes the key when the journal capture fails", async () => {
		// A value the journal cannot normalise sends captureInto into its failure branch.
		const unnormalisable = [{ toJSON: () => { throw new Error("cannot serialise"); } }];
		const { app, file, stored, calls } = setup({ pov: "[[Mara]]" });
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const result = await commitMany(app, file, [
			{ key: "odd", value: unnormalisable, field: { name: "odd", type: "list" } },
			pov(undefined),
		]);
		expect(result).toEqual({ ok: true });
		expect(Object.prototype.hasOwnProperty.call(stored(), "pov")).toBe(false);
		expect(calls).toHaveLength(0);
	});
});

describe("commit with value undefined", () => {
	it("removes the key and captures it like commitMany", async () => {
		const { app, file, stored, calls } = setup({ pov: "[[Mara]]", status: "draft" });
		const result = await commit(app, file, "pov", undefined, { name: "pov", type: "relation" });
		expect(result).toEqual({ ok: true });
		expect(Object.keys(stored())).toEqual(["status"]);
		expect(calls).toEqual([[{ key: "pov", before: present("[[Mara]]"), after: ABSENT }]]);
	});
});

describe("undoing a removal through the journal", () => {
	afterEach(teardownAndCheckUntouched);

	it("restores the old value, and redo removes it again", async () => {
		const h = journalSetup({ [MARA]: { pov: "[[Mara]]" } });
		await h.write(MARA, "pov", undefined);
		expect(h.fm(MARA)).toStrictEqual({ ...UNRELATED });
		await h.journal.undo();
		expect(h.fm(MARA)).toEqual({ ...UNRELATED, pov: "[[Mara]]" });
		await h.journal.redo();
		expect(h.fm(MARA)).toStrictEqual({ ...UNRELATED });
	});
});

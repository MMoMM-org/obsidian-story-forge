/**
 * TagChangeService — one tag change request at a time, from the field to the outcome (spec 011 T8.2,
 * SDD Primary Flow steps 1-6, Error Handling; ADR-66; PRD F3-AC2..AC5, Rule 3, edge cases
 * "two changes in a row" and "a field committed while another dialog is open").
 *
 * The registry is the real one over an in-memory store. Planning, the dialog and applying are the
 * service's three seams; `applyTagChange` and `planTagChange` have their own tests, and the main
 * wiring test runs them for real.
 */
import { describe, expect, it, vi } from "vitest";
import { TagChangeService, type TagChangeServiceDeps } from "tags/TagChangeService";
import type { TagChangeChoice, TagChangeOutcome, TagChangeProgress } from "tags/applyTagChange";
import { EntityTagRegistry } from "tags/EntityTagRegistry";
import { DEFAULT_ENTITY_TAGS, type TaggedEntityKind } from "tags/entityTags";
import type { TagChangePlan } from "tags/planTagChange";

const FROM = DEFAULT_ENTITY_TAGS.character;

function planFor(kind: TaggedEntityKind, from: string, to: string, over: Partial<TagChangePlan> = {}): TagChangePlan {
	return { kind, from, to, notes: [], noteCount: 0, childCount: 0, mergeCount: 0, storyFiles: [], catalog: [], ownCollections: [], ...over };
}

const NOTE = { path: "a.md", inline: [], inFrontmatter: true, child: false };

function outcomeFor(plan: TagChangePlan, choice: TagChangeChoice): TagChangeOutcome {
	return {
		kind: plan.kind, from: plan.from, to: plan.to, choice, stepId: "u-1", renamed: [], skipped: [], halfRenamed: [], tagsPropertyNotUpdated: [],
		stillCarry: choice === "setting-only" ? plan.noteCount : 0,
		storyFiles: { written: [], skipped: [], failed: [] }, catalog: { updated: [], skipped: [] },
	};
}

interface World {
	service: TagChangeService;
	registry: EntityTagRegistry;
	plan: ReturnType<typeof vi.fn>;
	confirm: ReturnType<typeof vi.fn>;
	apply: ReturnType<typeof vi.fn>;
	progress: TagChangeProgress;
}

/** A service whose plan has one note unless `planOver` says otherwise; apply saves the setting. */
function world(over: Partial<TagChangeServiceDeps> = {}, planOver: Partial<TagChangePlan> = { notes: [NOTE], noteCount: 1 }): World {
	let stored: unknown = {};
	const registry = new EntityTagRegistry({ read: () => stored, save: async (o) => { stored = o; } });
	const plan = vi.fn(async (kind: TaggedEntityKind, from: string, to: string) => planFor(kind, from, to, planOver));
	const confirm = vi.fn(async (): Promise<TagChangeChoice | null> => "rename");
	const apply = vi.fn(async (p: TagChangePlan, choice: TagChangeChoice) => {
		await registry.set({ ...registry.current(), [p.kind]: p.to });
		return outcomeFor(p, choice);
	});
	const progress: TagChangeProgress = () => undefined;
	const service = new TagChangeService({ registry, plan, confirm, apply, progress, ...over });
	return { service, registry, plan, confirm, apply, progress };
}

describe("TagChangeService — validation and no-ops", () => {
	it("an invalid tag is refused with its reason: no plan, no dialog, setting unchanged", async () => {
		const w = world();
		const result = await w.service.request("character", "has space", "entity-tags");
		expect(result).toEqual({ status: "refused", reason: expect.stringContaining("spaces"), tag: FROM });
		expect(w.plan).not.toHaveBeenCalled();
		expect(w.confirm).not.toHaveBeenCalled();
		expect(w.registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
	});

	it("a tag taken by another kind is refused", async () => {
		const w = world();
		const result = await w.service.request("character", DEFAULT_ENTITY_TAGS.location, "configure");
		expect(result.status).toBe("refused");
		expect(w.plan).not.toHaveBeenCalled();
	});

	it("the tag in force (after normalising) is unchanged: nothing happens", async () => {
		const w = world();
		expect(await w.service.request("character", ` #${FROM} `, "entity-tags")).toEqual({ status: "unchanged", tag: FROM });
		expect(w.plan).not.toHaveBeenCalled();
	});
});

describe("TagChangeService — the dialog", () => {
	it("plans the change from the tag in force to the normalised tag, and shows the plan", async () => {
		const w = world();
		await w.service.request("character", "#cast", "change-tag");
		expect(w.plan).toHaveBeenCalledWith("character", FROM, "cast");
		expect(w.confirm).toHaveBeenCalledWith(expect.objectContaining({ kind: "character", from: FROM, to: "cast" }), "change-tag");
	});

	it("cancel: nothing is applied, the setting stays, and the field shows the tag in force", async () => {
		const w = world({ confirm: async () => null });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result).toEqual({ status: "cancelled", tag: FROM });
		expect(w.apply).not.toHaveBeenCalled();
		expect(w.registry.current()).toEqual(DEFAULT_ENTITY_TAGS);
	});

	it.each(["rename", "setting-only"] as const)("confirm %s: applies the plan with that choice and the progress callback", async (choice) => {
		const w = world({ confirm: async () => choice });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(w.apply).toHaveBeenCalledWith(expect.objectContaining({ to: "cast" }), choice, w.progress);
		expect(result).toEqual({ status: "done", tag: "cast", outcome: expect.objectContaining({ choice, stepId: "u-1" }) });
	});

	it("setting-only: the outcome says how many notes still carry the old tag", async () => {
		const w = world({ confirm: async () => "setting-only" }, { notes: [NOTE, NOTE, NOTE], noteCount: 3 });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result.status === "done" && result.outcome.stillCarry).toBe(3);
	});

	it("an empty plan skips the dialog and applies setting-only", async () => {
		const w = world({}, {});
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(w.confirm).not.toHaveBeenCalled();
		expect(w.apply).toHaveBeenCalledWith(expect.anything(), "setting-only", w.progress);
		expect(result.status).toBe("done");
	});

	it.each([
		["a story file", { storyFiles: [{ id: "x", path: "x", action: "retag" as const, item: {} as never }] }],
		["a catalog install", { catalog: [{ viewId: "v", path: "p", action: "retag" as const }] }],
		["an own collection", { ownCollections: [{ viewId: "v", name: "n", path: "p", engine: "bases" as const }] }],
	])("a plan with only %s is not empty: the dialog shows", async (_name, planOver) => {
		const w = world({}, planOver);
		await w.service.request("character", "cast", "entity-tags");
		expect(w.confirm).toHaveBeenCalledTimes(1);
	});
});

describe("TagChangeService — failures", () => {
	it("planning that throws fails the request: no dialog, setting unchanged", async () => {
		const w = world({ plan: async () => { throw new Error("cache gone"); } });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result).toEqual({ status: "failed", message: "cache gone", settingSaved: false, tag: FROM });
		expect(w.confirm).not.toHaveBeenCalled();
	});

	it("an apply that throws after the setting was saved says so", async () => {
		const w = world();
		w.apply.mockImplementationOnce(async (p: TagChangePlan) => {
			await w.registry.set({ ...w.registry.current(), [p.kind]: p.to });
			throw new Error("boom");
		});
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result).toEqual({ status: "failed", message: "boom", settingSaved: true, tag: "cast" });
	});

	it("a failed request does not block the next one", async () => {
		const w = world({ confirm: vi.fn().mockRejectedValueOnce(new Error("modal")).mockResolvedValue("rename") });
		expect((await w.service.request("character", "cast", "entity-tags")).status).toBe("failed");
		expect((await w.service.request("character", "cast", "entity-tags")).status).toBe("done");
	});
});

describe("TagChangeService — serialised (ADR-66)", () => {
	it("a second request waits until the first one has finished, dialog included", async () => {
		const gate: { open?: (c: TagChangeChoice) => void } = {};
		const log: string[] = [];
		const w = world({
			confirm: vi.fn((p: TagChangePlan) => {
				log.push(`confirm:${p.kind}`);
				return p.kind === "character" ? new Promise<TagChangeChoice>((res) => { gate.open = res; }) : Promise.resolve("rename" as const);
			}),
		});
		const first = w.service.request("character", "cast", "entity-tags");
		const second = w.service.request("location", "places", "entity-tags");
		await vi.waitFor(() => expect(gate.open).toBeDefined());
		await Promise.resolve();
		expect(log).toEqual(["confirm:character"]);
		expect(w.plan).toHaveBeenCalledTimes(1);

		gate.open!("rename");
		await Promise.all([first, second]);

		expect(log).toEqual(["confirm:character", "confirm:location"]);
		expect(w.registry.current()).toEqual({ ...DEFAULT_ENTITY_TAGS, character: "cast", location: "places" });
	});

	it("the second request is validated against the tags the first one saved", async () => {
		const w = world();
		const first = w.service.request("character", "cast", "entity-tags");
		const second = w.service.request("location", "cast", "entity-tags");
		await first;
		const result = await second;
		expect(result.status).toBe("refused");
		expect(result.status === "refused" && result.reason).toMatch(/Character already uses cast/);
	});

	it("the second request plans from the tag the first one saved", async () => {
		const w = world();
		void w.service.request("character", "cast", "entity-tags");
		await w.service.request("character", "people", "entity-tags");
		expect(w.plan).toHaveBeenLastCalledWith("character", "cast", "people");
	});
});

describe("TagChangeService — a dialog that stays open while applying (T8.3, mockup E4)", () => {
	it("a confirmation's progress goes to apply, and its settle runs once apply has finished", async () => {
		const log: string[] = [];
		const dialogProgress: TagChangeProgress = () => undefined;
		const w = world({
			confirm: async () => ({ choice: "rename" as const, progress: dialogProgress, settle: () => { log.push("settle"); } }),
			completed: () => { log.push("completed"); },
		});
		w.apply.mockImplementationOnce(async (p: TagChangePlan, choice: TagChangeChoice) => {
			log.push("apply");
			return outcomeFor(p, choice);
		});
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(w.apply).toHaveBeenCalledWith(expect.objectContaining({ to: "cast" }), "rename", dialogProgress);
		expect(log).toEqual(["apply", "settle", "completed"]);
		expect(result.status).toBe("done");
	});

	it("a confirmation without its own progress falls back to the service's", async () => {
		const w = world({ confirm: async () => ({ choice: "setting-only" as const }) });
		await w.service.request("character", "cast", "entity-tags");
		expect(w.apply).toHaveBeenCalledWith(expect.anything(), "setting-only", w.progress);
	});

	it("settle runs when apply fails too, and nothing is reported as completed", async () => {
		const settle = vi.fn();
		const completed = vi.fn();
		const w = world({ confirm: async () => ({ choice: "rename" as const, settle }), completed });
		w.apply.mockRejectedValueOnce(new Error("boom"));
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(settle).toHaveBeenCalledTimes(1);
		expect(completed).not.toHaveBeenCalled();
		expect(result).toMatchObject({ status: "failed", message: "boom" });
	});
});

describe("TagChangeService — completed (the completion notice, E5)", () => {
	it("gets the outcome of a change through the dialog", async () => {
		const completed = vi.fn();
		const w = world({ completed });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(completed).toHaveBeenCalledWith(result.status === "done" ? result.outcome : null);
	});

	it("gets the outcome of an empty plan that skipped the dialog (D8)", async () => {
		const completed = vi.fn();
		const w = world({ completed }, {});
		await w.service.request("character", "cast", "entity-tags");
		expect(w.confirm).not.toHaveBeenCalled();
		expect(completed).toHaveBeenCalledWith(expect.objectContaining({ choice: "setting-only" }));
	});

	it("is not called on cancel, refusal or no change", async () => {
		const completed = vi.fn();
		const w = world({ completed, confirm: async () => null });
		await w.service.request("character", "cast", "entity-tags");
		await w.service.request("character", "has space", "entity-tags");
		await w.service.request("character", FROM, "entity-tags");
		expect(completed).not.toHaveBeenCalled();
	});

	it("one that throws does not turn the completed change into a failure", async () => {
		const w = world({ completed: () => { throw new Error("notice"); } });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result.status).toBe("done");
	});
});

describe("TagChangeService — request never rejects (T8.2 review)", () => {
	it("a registry that throws while reading the tag in force fails the request instead", async () => {
		const w = world();
		vi.spyOn(w.registry, "current").mockImplementation(() => { throw new Error("registry gone"); });
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result).toEqual({ status: "failed", message: "registry gone", settingSaved: false, tag: "" });
		expect(w.plan).not.toHaveBeenCalled();
	});

	it("a registry that throws only while validating fails the request with the tag it read", async () => {
		const w = world();
		const real = w.registry.current.bind(w.registry);
		vi.spyOn(w.registry, "current").mockImplementationOnce(real).mockImplementationOnce(() => { throw new Error("later"); }).mockImplementation(real);
		const result = await w.service.request("character", "cast", "entity-tags");
		expect(result).toEqual({ status: "failed", message: "later", settingSaved: false, tag: FROM });
	});
});

describe("TagChangeService — renameRemaining: notes still on a previous tag (T8.4, D2)", () => {
	/** A world whose character tag is already `cast`, as after Only change the setting. */
	async function after(over: Partial<TagChangeServiceDeps> = {}, planOver?: Partial<TagChangePlan>): Promise<World> {
		const w = world(over, planOver);
		await w.registry.set({ ...DEFAULT_ENTITY_TAGS, character: "cast" });
		return w;
	}

	it("plans old → current marked remaining, shows the dialog and applies the choice", async () => {
		const w = await after();
		const result = await w.service.renameRemaining("character", FROM, "entity-tags");
		expect(w.plan).toHaveBeenCalledWith("character", FROM, "cast", { remaining: true });
		expect(w.confirm).toHaveBeenCalledWith(expect.objectContaining({ from: FROM, to: "cast" }), "entity-tags");
		expect(w.apply).toHaveBeenCalledWith(expect.objectContaining({ from: FROM, to: "cast" }), "rename", w.progress);
		expect(result).toMatchObject({ status: "done", tag: "cast" });
	});

	it("the tag in force, in any case, is unchanged: nothing is planned", async () => {
		const w = await after();
		expect(await w.service.renameRemaining("character", "#CAST", "entity-tags")).toEqual({ status: "unchanged", tag: "cast" });
		expect(w.plan).not.toHaveBeenCalled();
	});

	it.each([
		["nested under the tag in force", "cast", "Cast/old"],
		["a parent of the tag in force", "cast/hero", "#CAST"],
	])("a previous tag %s is unchanged: a rename onto itself is never planned", async (_, current, from) => {
		const w = await after();
		await w.registry.set({ ...w.registry.current(), character: current });
		expect(await w.service.renameRemaining("character", from, "entity-tags")).toEqual({ status: "unchanged", tag: current });
		expect(w.plan).not.toHaveBeenCalled();
	});

	it("a previous tag another type now uses is refused: its notes are not taken", async () => {
		const w = await after();
		await w.registry.set({ ...w.registry.current(), location: FROM });
		const result = await w.service.renameRemaining("character", FROM, "entity-tags");
		expect(result).toMatchObject({ status: "refused", reason: expect.stringContaining("Location"), tag: "cast" });
		expect(w.plan).not.toHaveBeenCalled();
	});

	it("an empty plan is unchanged: no dialog, nothing applied", async () => {
		const w = await after({}, {});
		expect(await w.service.renameRemaining("character", FROM, "entity-tags")).toEqual({ status: "unchanged", tag: "cast" });
		expect(w.confirm).not.toHaveBeenCalled();
		expect(w.apply).not.toHaveBeenCalled();
	});

	it("cancel writes nothing", async () => {
		const w = await after({ confirm: async () => null });
		expect(await w.service.renameRemaining("character", FROM, "entity-tags")).toEqual({ status: "cancelled", tag: "cast" });
		expect(w.apply).not.toHaveBeenCalled();
	});

	it("waits for a running request, like request does", async () => {
		const w = await after();
		let release: (c: TagChangeChoice | null) => void = () => undefined;
		w.confirm.mockImplementationOnce(() => new Promise((r) => { release = r; }));
		const first = w.service.request("location", "places", "entity-tags");
		const second = w.service.renameRemaining("character", FROM, "entity-tags");
		await vi.waitFor(() => expect(w.confirm).toHaveBeenCalledTimes(1));
		expect(w.plan).toHaveBeenCalledTimes(1);
		release(null);
		await first;
		await second;
		expect(w.plan).toHaveBeenCalledTimes(2);
	});

	it("never rejects: a plan that throws fails the request", async () => {
		const w = await after({ plan: async () => { throw new Error("cache gone"); } });
		expect(await w.service.renameRemaining("character", FROM, "entity-tags")).toEqual({ status: "failed", message: "cache gone", settingSaved: false, tag: "cast" });
	});
});

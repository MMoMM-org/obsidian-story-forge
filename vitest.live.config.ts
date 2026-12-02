import { defineConfig } from "vitest/config";
import path from "node:path";
import ResultLogReporter from "./test/live/resultLog";

export default defineConfig({
	test: {
		globals: true,
		environment: "node",
		include: ["test/live/**/*.test.ts"],
		globalSetup: ["test/live/globalSetup.ts"],
		// One Obsidian at a time (live-testing.md §3).
		fileParallelism: false,
		testTimeout: 90_000,
		hookTimeout: 30_000,
		// Every run also writes test/live/output/results-<ts>.log (outcomes, diffs, stacks).
		reporters: ["default", new ResultLogReporter(path.join(import.meta.dirname, "test", "live", "output"))],
	},
});

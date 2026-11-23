import { defineConfig } from "vitest/config";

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
	},
});

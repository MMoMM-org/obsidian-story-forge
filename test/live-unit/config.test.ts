import { describe, expect, it } from "vitest";
import { DEFAULT_OBSIDIAN_BIN, parseList, parseWindowSize, readLiveConfig } from "../live/config";
import { buildLaunchArgs, locateObsidian, obsidianVersionFrom, profileConfig, vaultIdFor, versionMismatch } from "../live/launchArgs";
import { parseOpenArgs } from "../live/openArgs";

const ROOT = "/repo";

describe("readLiveConfig", () => {
	it("defaults to the macOS Obsidian, 1920x1200, no screenshots, build/", () => {
		const c = readLiveConfig({}, ROOT);
		expect(c.obsidianBin).toBe(DEFAULT_OBSIDIAN_BIN);
		expect(c.window).toEqual({ width: 1920, height: 1200 });
		expect(c.screenshots).toBe(false);
		expect(c.buildDir).toBe("/repo/build");
		expect(c.vaultSource).toBe("/repo/test/StoryForge");
		expect(c.outputDir).toBe("/repo/test/live/output");
		expect(c.expectVersion).toBeNull();
	});

	it("reads every env override", () => {
		const c = readLiveConfig({
			OBSIDIAN_BIN: " /opt/Obsidian ",
			OBSIDIAN_EXPECT_VERSION: "1.15.0",
			STORY_FORGE_LIVE_SCREENSHOTS: "1",
			STORY_FORGE_LIVE_ONLY: "E3a, E5c,",
			STORY_FORGE_LIVE_WINDOW: "1280x800",
			STORY_FORGE_LIVE_PLUGINS: "dataview",
			STORY_FORGE_LIVE_KEEP: "true",
			STORY_FORGE_LIVE_BUILD: "out",
		}, ROOT);
		expect(c).toMatchObject({
			obsidianBin: "/opt/Obsidian",
			expectVersion: "1.15.0",
			screenshots: true,
			only: ["E3a", "E5c"],
			window: { width: 1280, height: 800 },
			extraPlugins: ["dataview"],
			keepVault: true,
			buildDir: "/repo/out",
		});
	});

	it("treats an empty OBSIDIAN_BIN as unset and any flag other than 1/true as off", () => {
		const c = readLiveConfig({ OBSIDIAN_BIN: "  ", STORY_FORGE_LIVE_SCREENSHOTS: "yes" }, ROOT);
		expect(c.obsidianBin).toBe(DEFAULT_OBSIDIAN_BIN);
		expect(c.screenshots).toBe(false);
	});

	it("refuses a malformed window size, naming the variable", () => {
		expect(() => parseWindowSize("1920*1200")).toThrow(/STORY_FORGE_LIVE_WINDOW/);
		expect(() => parseWindowSize("19x12")).toThrow();
	});

	it("parseList drops empties", () => {
		expect(parseList(undefined)).toEqual([]);
		expect(parseList(" a ,,b ")).toEqual(["a", "b"]);
	});
});

describe("locateObsidian", () => {
	it("finds an existing binary", () => {
		expect(locateObsidian("/bin/o", () => true)).toEqual({ found: true, path: "/bin/o" });
	});

	it("explains a skip with the path and the env var", () => {
		const r = locateObsidian("/nope/Obsidian", () => false);
		expect(r.found).toBe(false);
		if (r.found) return;
		expect(r.message).toBe("skipped: Obsidian not found at /nope/Obsidian (set OBSIDIAN_BIN to the Obsidian executable)");
	});
});

describe("buildLaunchArgs", () => {
	it("isolates the profile and binds CDP to localhost", () => {
		expect(buildLaunchArgs({ profileDir: "/tmp/p", port: 9333 })).toEqual([
			"--user-data-dir=/tmp/p",
			"--remote-debugging-port=9333",
			"--remote-debugging-address=127.0.0.1",
		]);
	});

	it("appends extra flags last", () => {
		expect(buildLaunchArgs({ profileDir: "/p", port: 2000, extra: ["--x"] }).slice(-1)).toEqual(["--x"]);
	});

	it.each([0, 80, 70000, 1.5])("refuses port %s", (port) => {
		expect(() => buildLaunchArgs({ profileDir: "/p", port })).toThrow(/port/);
	});

	it("refuses an empty profile dir", () => {
		expect(() => buildLaunchArgs({ profileDir: " ", port: 2000 })).toThrow(/profileDir/);
	});
});

describe("profileConfig", () => {
	it("lists only the temp vault, open, with updates disabled", () => {
		const cfg = profileConfig("/tmp/v", 42);
		expect(cfg.updateDisabled).toBe(true);
		expect(Object.values(cfg.vaults)).toEqual([{ path: "/tmp/v", ts: 42, open: true }]);
		expect(Object.keys(cfg.vaults)[0]).toBe(vaultIdFor("/tmp/v"));
	});

	it("vault ids are 16 hex and differ per path", () => {
		expect(vaultIdFor("/a")).toMatch(/^[0-9a-f]{16}$/);
		expect(vaultIdFor("/a")).not.toBe(vaultIdFor("/b"));
	});
});

describe("version checks", () => {
	it("reads the version from the user agent", () => {
		expect(obsidianVersionFrom("Mozilla/5.0 … obsidian/1.15.0 Chrome/150 Electron/43.8")).toBe("1.15.0");
		expect(obsidianVersionFrom("Chrome/150")).toBeNull();
	});

	it("only fails when a version is expected and differs or is unknown", () => {
		expect(versionMismatch("1.15.0", null)).toBeNull();
		expect(versionMismatch("1.15.0", "1.15.0")).toBeNull();
		expect(versionMismatch("1.14.2", "1.15.0")).toMatch(/Obsidian 1.14.2 is running/);
		expect(versionMismatch(null, "1.15.0")).toMatch(/could not be read/);
	});
});

describe("parseOpenArgs", () => {
	it("defaults to the fixture vault, not kept", () => {
		expect(parseOpenArgs([])).toEqual({ vault: "fixtures", keep: false });
	});

	it("reads --empty, --plain and --keep", () => {
		expect(parseOpenArgs(["--empty", "--keep"])).toEqual({ vault: "empty", keep: true });
		expect(parseOpenArgs(["--plain"])).toEqual({ vault: "plain", keep: false });
	});

	it("refuses unknown and contradicting arguments with the usage", () => {
		expect(() => parseOpenArgs(["--wat"])).toThrow(/usage: npm run live:open/);
		expect(() => parseOpenArgs(["--empty", "--plain"])).toThrow(/exclude each other/);
	});
});

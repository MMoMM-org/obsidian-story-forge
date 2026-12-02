/**
 * Temp vault and temp profile for one live launch (live-testing.md §3, spec 011 T9.3).
 *
 * The vault is a COPY of `test/StoryForge`; the real one is only ever read. The copy:
 * - leaves out every `.obsidian/plugins/*` folder, per-developer workspace state and `.git`;
 * - gets the built Story Forge (main.js, manifest.json, styles.css from `build/`) and, on request,
 *   third-party plugins of the source vault whose `main.js` is present;
 * - gets a fresh `data.json` for Story Forge (no story data, only operational state such as the
 *   dismissed first-run hints), so every run starts from a known install;
 * - can drop paths (`drop`) and add files (`files`) to build a scenario's data mix.
 */
import fs from "node:fs";
import path from "node:path";
import { PLUGIN_ID } from "./config";
import { profileConfig } from "./launchArgs";

export interface VaultSpec {
	/** Vault-relative path prefixes not copied (a folder or a file). */
	readonly drop?: readonly string[];
	/** Vault-relative path → text, written after the copy (overwrites). */
	readonly files?: Readonly<Record<string, string>>;
	/** Story Forge's `data.json`. Default: `defaultPluginData()`. */
	readonly pluginData?: unknown;
	/** Third-party plugins of the source vault to enable as well. */
	readonly extraPlugins?: readonly string[];
}

export interface BuildVaultOptions {
	readonly source: string;
	readonly dest: string;
	readonly buildDir: string;
	readonly spec: VaultSpec;
}

/** Built-plugin files Obsidian loads; only these ship (main.js, manifest.json, styles.css). */
export const PLUGIN_FILES = ["main.js", "manifest.json", "styles.css"] as const;

/** Hints a first launch would open over every view; dismissing them is operational state. */
export function defaultPluginData(): { settings: { dismissedHints: string[] } } {
	return { settings: { dismissedHints: ["capabilities", "library-migrated"] } };
}

/** Normalise to forward slashes without a leading `./`. */
export function toVaultPath(rel: string): string {
	return rel.split(path.sep).join("/").replace(/^\.\//, "");
}

/** True when `rel` (vault-relative, `/`-separated) is copied from the source vault. */
export function isCopied(rel: string, drop: readonly string[] = []): boolean {
	if (rel === ".git" || rel.startsWith(".git/")) return false;
	if (rel.endsWith(".DS_Store")) return false;
	if (rel === ".obsidian/plugins" || rel.startsWith(".obsidian/plugins/")) return false;
	if (/^\.obsidian\/workspace[^/]*$/.test(rel)) return false;
	return !drop.some((raw) => {
		const d = raw.replace(/\/+$/, "");
		return rel === d || rel.startsWith(`${d}/`);
	});
}

function copyTree(src: string, dest: string, rel: string, drop: readonly string[]): void {
	for (const entry of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
		const childRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
		if (!isCopied(childRel, drop)) continue;
		const to = path.join(dest, childRel);
		if (entry.isDirectory()) {
			fs.mkdirSync(to, { recursive: true });
			copyTree(src, dest, childRel, drop);
		} else if (entry.isFile()) {
			fs.copyFileSync(path.join(src, childRel), to);
		}
	}
}

function installStoryForge(buildDir: string, pluginDir: string, data: unknown): void {
	fs.mkdirSync(pluginDir, { recursive: true });
	for (const name of PLUGIN_FILES) {
		const from = path.join(buildDir, name);
		if (!fs.existsSync(from)) throw new Error(`${from} is missing: run \`npm run build\` first`);
		fs.copyFileSync(from, path.join(pluginDir, name));
	}
	fs.writeFileSync(path.join(pluginDir, "data.json"), `${JSON.stringify(data, null, "\t")}\n`);
}

/** Copy the extra plugins that are present with a main.js; returns the ids copied. */
function installExtras(source: string, dest: string, ids: readonly string[]): string[] {
	const copied: string[] = [];
	for (const id of ids) {
		if (id === PLUGIN_ID) continue;
		const from = path.join(source, ".obsidian", "plugins", id);
		if (!fs.existsSync(path.join(from, "main.js"))) continue;
		fs.cpSync(from, path.join(dest, ".obsidian", "plugins", id), { recursive: true });
		copied.push(id);
	}
	return copied;
}

/** Build the temp vault; returns the enabled community plugin ids. */
export function buildVault(opts: BuildVaultOptions): string[] {
	const { source, dest, buildDir, spec } = opts;
	if (path.resolve(source) === path.resolve(dest)) throw new Error("refusing to build a vault onto its source");
	fs.mkdirSync(dest, { recursive: true });
	copyTree(source, dest, "", spec.drop ?? []);
	installStoryForge(buildDir, path.join(dest, ".obsidian", "plugins", PLUGIN_ID), spec.pluginData ?? defaultPluginData());
	const enabled = [PLUGIN_ID, ...installExtras(source, dest, spec.extraPlugins ?? [])];
	fs.writeFileSync(path.join(dest, ".obsidian", "community-plugins.json"), `${JSON.stringify(enabled, null, 2)}\n`);
	for (const [rel, text] of Object.entries(spec.files ?? {})) {
		const to = path.join(dest, rel);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, text);
	}
	return enabled;
}

/** Write the temp profile's obsidian.json (this vault only, open, no updates). */
export function writeProfile(profileDir: string, vaultPath: string, now: number): void {
	fs.mkdirSync(profileDir, { recursive: true });
	fs.writeFileSync(path.join(profileDir, "obsidian.json"), JSON.stringify(profileConfig(vaultPath, now)));
}

/**
 * Vault-relative paths of Markdown files under `root` whose text names `#tag` or lists `tag` in
 * frontmatter (a plain substring check), outside the `except` prefixes. For data mixes such as
 * "no note carries the tag" (mockup E3c): the scenario drops these from its copy.
 */
export function filesNaming(root: string, tag: string, except: readonly string[] = []): string[] {
	const out: string[] = [];
	const walk = (rel: string): void => {
		for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
			const child = rel === "" ? e.name : `${rel}/${e.name}`;
			if (!isCopied(child, except) || child.startsWith(".obsidian")) continue;
			if (e.isDirectory()) walk(child);
			else if (child.endsWith(".md") && fs.readFileSync(path.join(root, child), "utf8").includes(tag)) out.push(child);
		}
	};
	walk("");
	return out.sort();
}

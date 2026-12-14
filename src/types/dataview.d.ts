/**
 * Minimal type declarations for the Dataview plugin API surface used by M2.
 *
 * NOT an npm dependency — these types are verified against the installed
 * Dataview main.js v0.5.68. NOT imported at runtime.
 *
 * @ref SDD/Interface Specifications — Dataview API shim
 * @ref SDD/ADR-2 (single sanctioned any-cast; version gate >=0.5.31)
 */

import type { Component } from "obsidian";

/**
 * Minimal Dataview API surface used by M2.
 * The installed Dataview v0.5.68 satisfies this interface.
 */
export interface DataviewApi {
	/** Execute a DQL query block, rendering into `el` scoped to `filePath`. */
	execute(
		source: string,
		el: HTMLElement,
		component: Component,
		filePath: string,
	): Promise<void>;

	/** Execute a DataviewJS block, rendering into `el` scoped to `filePath`. */
	executeJs(
		source: string,
		el: HTMLElement,
		component: Component,
		filePath: string,
	): Promise<void>;

	/** Semver version helper. */
	version: {
		satisfies(range: string): boolean;
	};

	/** Dataview settings (used to check if DataviewJS is enabled). */
	settings?: {
		enableDataviewJs?: boolean;
	};

	/**
	 * Run a DQL query and return its data without rendering
	 * (plugin-api.ts `query(source, originFile?, settings?)`). Resolves a
	 * Result: check `successful` before reading `value`.
	 */
	query(source: string, originFile?: string): Promise<DataviewResult<DataviewQueryResult, string>>;

	/** The `Values` namespace (data-model/value.ts) — the subset Story Forge uses. */
	value: {
		/** `val instanceof Link` in Dataview. */
		isLink(val: unknown): val is DataviewLink;
		/** Markdown-friendly rendering; a link renders as `[[path|display]]`. */
		toString(field: unknown): string;
	};

	/** The full index; `initialized` flips true before `dataview:index-ready` fires on metadataCache. */
	index: {
		initialized: boolean;
	};
}

/** result.ts `Result<T, E>` = `Success<T, E> | Failure<T, E>`. */
export type DataviewResult<T, E> =
	| { successful: true; value: T }
	| { successful: false; error: E };

/**
 * plugin-api.ts `QueryResult`. A TABLE without `WITHOUT ID` puts the row's id
 * Link in column 0. Task and calendar results are not read by Story Forge, so
 * their payloads stay `unknown`.
 */
export type DataviewQueryResult =
	| { type: "list"; values: unknown[] }
	| { type: "table"; headers: string[]; values: unknown[][] }
	| { type: "task"; values: unknown[] }
	| { type: "calendar"; values: unknown[] };

/** data-model/value.ts `Link` — the fields Story Forge reads. `path` is a vault path. */
export interface DataviewLink {
	path: string;
	display?: string;
	subpath?: string;
	embed: boolean;
	type: "file" | "header" | "block";
}

/**
 * api/data-array.ts `DataArray` — the members Story Forge reads. At runtime it is a Proxy over
 * `DataArrayImpl` (`values` is the plain backing array, `array()` copies it). Dataview's own
 * discriminator is `instanceof DataArrayImpl` (not exported); it also patches `Array.isArray`
 * to accept data arrays, but a reader must not depend on that global patch.
 */
export interface DataviewDataArray<T = unknown> {
	length: number;
	values: T[];
	array(): T[];
}

/**
 * Shape of the undocumented plugin registry EngineRegistry reads (ADR-2).
 * Usage: app.plugins.plugins["dataview"]?.api, read via Reflect.get + narrowing
 *
 * Never used as a real runtime type — only for documentation purposes.
 */
export interface DataviewApp {
	plugins: {
		plugins: Record<string, { api?: DataviewApi } | undefined>;
	};
}

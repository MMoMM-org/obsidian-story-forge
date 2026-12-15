/**
 * A deliberately small Dataview Query Language evaluator for tests (spec 016 T2.1).
 *
 * There is no Dataview engine in the test runtime, so the shipped section views are run through
 * this evaluator against a parsed vault and its result handed back through the Dataview mock's
 * `query`. It supports exactly the DQL the shipped section views use and THROWS on anything else,
 * so a query that drifts outside the subset fails loudly instead of evaluating to something
 * plausible:
 *
 *   TABLE [WITHOUT ID] expr [AS name], …  |  LIST [WITHOUT ID] [expr]
 *   FROM  #tag | [[]] | (…) | … AND … | … OR …
 *   WHERE expr          FLATTEN expr AS name          SORT expr [ASC|DESC], …
 *   expr: or/and, `=`, string/number literals, `contains(a, b)`, `econtains(a, b)`, `choice(c, x, y)`,
 *         paths (`field`, `file.link|path|name|tags|etags`, `this.file.link`, `this.field`, a FLATTEN name)
 *
 * Semantics follow Dataview 0.5.x: `#tag` also matches child tags; `[[]]` is every page linking
 * to the origin (frontmatter or body); frontmatter wikilinks are resolved links; `null` sorts
 * before every value. `contains` and `econtains` follow blacksmithgu/obsidian-dataview
 * `src/expression/functions.ts`: `contains` on a list recurses into its elements with `contains`
 * again, so a string element is substring-tested (`contains(["#a/bc"], "#a/b")` is true);
 * `econtains` compares each list element with `=` (exact). Both are a substring test on two
 * strings and `=` otherwise; links compare by path.
 *
 * The parse tree is exported so the catalog check can read which fields a query names.
 */

// ---------------------------------------------------------------------------
// Values and pages
// ---------------------------------------------------------------------------

/** A resolved link value: `path` is the vault path, or the link text when it resolves nowhere. */
export class DqlLink {
	constructor(readonly path: string) {}
}

export type DqlValue = string | number | boolean | null | DqlLink | DqlValue[];

/** One vault page as Dataview indexes it. */
export interface DqlPage {
	path: string;
	/** `file.name` — the basename. */
	name: string;
	/** `file.tags` — every tag with `#`, parents expanded (`#a/b` gives `#a` and `#a/b`). */
	tags: string[];
	/** `file.etags` — every explicit tag with `#`, parents NOT expanded. */
	etags: string[];
	/** Frontmatter, wikilink strings already turned into {@link DqlLink}s. */
	fields: Record<string, DqlValue>;
	/** Paths of every page this page links to (frontmatter or body). */
	outlinks: ReadonlySet<string>;
}

// ---------------------------------------------------------------------------
// AST
// ---------------------------------------------------------------------------

export type Expr =
	| { type: "literal"; value: string | number }
	| { type: "path"; segments: string[] }
	| { type: "call"; name: "contains" | "econtains" | "choice"; args: Expr[] }
	| { type: "binary"; op: "and" | "or" | "="; left: Expr; right: Expr };

export type Source =
	| { type: "tag"; tag: string }
	| { type: "incoming" }
	| { type: "binary"; op: "and" | "or"; left: Source; right: Source };

export type Clause =
	| { type: "where"; expr: Expr }
	| { type: "flatten"; expr: Expr; name: string }
	| { type: "sort"; keys: Array<{ expr: Expr; desc: boolean }> };

export interface Query {
	kind: "table" | "list";
	withoutId: boolean;
	columns: Array<{ expr: Expr; name: string }>;
	from: Source | null;
	clauses: Clause[];
}

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

type Token =
	| { t: "word"; v: string }
	| { t: "string"; v: string }
	| { t: "number"; v: number }
	| { t: "tag"; v: string }
	| { t: "incoming" }
	| { t: "punct"; v: "(" | ")" | "," | "." | "=" };

function tokenize(src: string): Token[] {
	const out: Token[] = [];
	let i = 0;
	while (i < src.length) {
		const rest = src.slice(i);
		const ws = /^\s+/.exec(rest);
		if (ws) { i += ws[0].length; continue; }
		if (rest.startsWith("[[]]")) { out.push({ t: "incoming" }); i += 4; continue; }
		const tag = /^#([\w/-]+)/.exec(rest);
		if (tag) { out.push({ t: "tag", v: tag[1]! }); i += tag[0].length; continue; }
		const str = /^"((?:[^"\\]|\\.)*)"/.exec(rest);
		if (str) { out.push({ t: "string", v: str[1]!.replace(/\\(.)/g, "$1") }); i += str[0].length; continue; }
		const num = /^\d+(?:\.\d+)?/.exec(rest);
		if (num) { out.push({ t: "number", v: Number(num[0]) }); i += num[0].length; continue; }
		const word = /^[A-Za-z_][\w]*/.exec(rest);
		if (word) { out.push({ t: "word", v: word[0] }); i += word[0].length; continue; }
		const ch = rest[0]!;
		if (ch === "(" || ch === ")" || ch === "," || ch === "." || ch === "=") {
			out.push({ t: "punct", v: ch });
			i += 1;
			continue;
		}
		throw new Error(`dqlEvaluator: unsupported character ${JSON.stringify(ch)} in ${JSON.stringify(src)}`);
	}
	return out;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

const KEYWORDS = new Set(["TABLE", "LIST", "WITHOUT", "ID", "FROM", "WHERE", "FLATTEN", "SORT", "AS", "AND", "OR", "ASC", "DESC"]);

class Parser {
	private pos = 0;
	constructor(private readonly tokens: Token[]) {}

	private peek(): Token | undefined { return this.tokens[this.pos]; }

	private isWord(word: string): boolean {
		const tok = this.peek();
		return tok?.t === "word" && tok.v.toUpperCase() === word;
	}

	private acceptWord(word: string): boolean {
		if (!this.isWord(word)) return false;
		this.pos += 1;
		return true;
	}

	private expectWord(word: string): void {
		if (!this.acceptWord(word)) throw new Error(`dqlEvaluator: expected ${word} at token ${this.pos}`);
	}

	private isPunct(p: string): boolean {
		const tok = this.peek();
		return tok?.t === "punct" && tok.v === p;
	}

	private expectPunct(p: string): void {
		if (!this.isPunct(p)) throw new Error(`dqlEvaluator: expected "${p}" at token ${this.pos}`);
		this.pos += 1;
	}

	private name(): string {
		const tok = this.peek();
		if (tok?.t === "string") { this.pos += 1; return tok.v; }
		if (tok?.t === "word" && !KEYWORDS.has(tok.v.toUpperCase())) { this.pos += 1; return tok.v; }
		throw new Error(`dqlEvaluator: expected a name at token ${this.pos}`);
	}

	parseQuery(): Query {
		let kind: Query["kind"];
		if (this.acceptWord("TABLE")) kind = "table";
		else if (this.acceptWord("LIST")) kind = "list";
		else throw new Error("dqlEvaluator: only TABLE and LIST queries are supported");
		const withoutId = this.acceptWord("WITHOUT");
		if (withoutId) this.expectWord("ID");

		const columns: Query["columns"] = [];
		if (kind === "table" || !this.atClause()) {
			do {
				const expr = this.expr();
				const name = this.acceptWord("AS") ? this.name() : renderExpr(expr);
				columns.push({ expr, name });
			} while (kind === "table" && this.acceptPunct(","));
		}

		const from = this.acceptWord("FROM") ? this.source() : null;
		const clauses: Clause[] = [];
		while (this.peek() !== undefined) {
			if (this.acceptWord("WHERE")) clauses.push({ type: "where", expr: this.expr() });
			else if (this.acceptWord("FLATTEN")) {
				const expr = this.expr();
				this.expectWord("AS");
				clauses.push({ type: "flatten", expr, name: this.name() });
			} else if (this.acceptWord("SORT")) {
				const keys: Array<{ expr: Expr; desc: boolean }> = [];
				do {
					const expr = this.expr();
					const desc = this.acceptWord("DESC");
					if (!desc) this.acceptWord("ASC");
					keys.push({ expr, desc });
				} while (this.acceptPunct(","));
				clauses.push({ type: "sort", keys });
			} else {
				throw new Error(`dqlEvaluator: unsupported clause at token ${this.pos}: ${JSON.stringify(this.peek())}`);
			}
		}
		return { kind, withoutId, columns, from, clauses };
	}

	private atClause(): boolean {
		return this.peek() === undefined || ["FROM", "WHERE", "FLATTEN", "SORT"].some((w) => this.isWord(w));
	}

	private acceptPunct(p: string): boolean {
		if (!this.isPunct(p)) return false;
		this.pos += 1;
		return true;
	}

	private source(): Source {
		let left = this.sourceAnd();
		while (this.acceptWord("OR")) left = { type: "binary", op: "or", left, right: this.sourceAnd() };
		return left;
	}

	private sourceAnd(): Source {
		let left = this.sourceAtom();
		while (this.acceptWord("AND")) left = { type: "binary", op: "and", left, right: this.sourceAtom() };
		return left;
	}

	private sourceAtom(): Source {
		const tok = this.peek();
		if (tok?.t === "tag") { this.pos += 1; return { type: "tag", tag: tok.v }; }
		if (tok?.t === "incoming") { this.pos += 1; return { type: "incoming" }; }
		if (this.acceptPunct("(")) {
			const inner = this.source();
			this.expectPunct(")");
			return inner;
		}
		throw new Error(`dqlEvaluator: unsupported FROM source at token ${this.pos}: ${JSON.stringify(tok)}`);
	}

	private expr(): Expr {
		let left = this.andExpr();
		while (this.acceptWord("OR")) left = { type: "binary", op: "or", left, right: this.andExpr() };
		return left;
	}

	private andExpr(): Expr {
		let left = this.cmpExpr();
		while (this.acceptWord("AND")) left = { type: "binary", op: "and", left, right: this.cmpExpr() };
		return left;
	}

	private cmpExpr(): Expr {
		const left = this.primary();
		if (this.acceptPunct("=")) return { type: "binary", op: "=", left, right: this.primary() };
		return left;
	}

	private primary(): Expr {
		const tok = this.peek();
		if (tok?.t === "string" || tok?.t === "number") { this.pos += 1; return { type: "literal", value: tok.v }; }
		if (this.acceptPunct("(")) {
			const inner = this.expr();
			this.expectPunct(")");
			return inner;
		}
		if (tok?.t === "word" && !KEYWORDS.has(tok.v.toUpperCase())) {
			this.pos += 1;
			if (this.acceptPunct("(")) {
				const fn = tok.v.toLowerCase();
				if (fn !== "contains" && fn !== "econtains" && fn !== "choice") throw new Error(`dqlEvaluator: unsupported function ${tok.v}`);
				const args: Expr[] = [];
				if (!this.isPunct(")")) do args.push(this.expr()); while (this.acceptPunct(","));
				this.expectPunct(")");
				const arity = fn === "choice" ? 3 : 2;
				if (args.length !== arity) throw new Error(`dqlEvaluator: ${fn} takes ${arity} arguments`);
				return { type: "call", name: fn, args };
			}
			const segments = [tok.v];
			while (this.acceptPunct(".")) segments.push(this.name());
			return { type: "path", segments };
		}
		throw new Error(`dqlEvaluator: unexpected token ${this.pos}: ${JSON.stringify(tok)}`);
	}
}

function renderExpr(expr: Expr): string {
	switch (expr.type) {
		case "literal": return JSON.stringify(expr.value);
		case "path": return expr.segments.join(".");
		case "call": return `${expr.name}(${expr.args.map(renderExpr).join(", ")})`;
		case "binary": return `${renderExpr(expr.left)} ${expr.op} ${renderExpr(expr.right)}`;
	}
}

/** Parse a DQL query; throws on anything outside the supported subset. */
export function parseDql(src: string): Query {
	return new Parser(tokenize(src)).parseQuery();
}

// ---------------------------------------------------------------------------
// Field references (for the catalog check)
// ---------------------------------------------------------------------------

/** The frontmatter fields a query reads: on the row's page, and on the open note (`this.<field>`). */
export function fieldReferences(query: Query): { page: string[]; self: string[]; tags: string[] } {
	const page: string[] = [];
	const self: string[] = [];
	const bound = new Set(query.clauses.flatMap((c) => (c.type === "flatten" ? [c.name] : [])));
	const walk = (e: Expr): void => {
		if (e.type === "path") {
			const [head, next] = e.segments;
			if (head === "file") return;
			if (head === "this") { if (next !== undefined && next !== "file") self.push(next); return; }
			if (head !== undefined && !bound.has(head)) page.push(head);
		} else if (e.type === "call") e.args.forEach(walk);
		else if (e.type === "binary") { walk(e.left); walk(e.right); }
	};
	query.columns.forEach((c) => walk(c.expr));
	for (const c of query.clauses) {
		if (c.type === "sort") c.keys.forEach((k) => walk(k.expr));
		else walk(c.expr);
	}
	const tags: string[] = [];
	const walkSource = (s: Source | null): void => {
		if (s?.type === "tag") tags.push(s.tag);
		else if (s?.type === "binary") { walkSource(s.left); walkSource(s.right); }
	};
	walkSource(query.from);
	return { page, self, tags };
}

/** Every string literal in the query. */
export function stringLiterals(query: Query): string[] {
	const out: string[] = [];
	const walk = (e: Expr): void => {
		if (e.type === "literal" && typeof e.value === "string") out.push(e.value);
		else if (e.type === "call") e.args.forEach(walk);
		else if (e.type === "binary") { walk(e.left); walk(e.right); }
	};
	query.columns.forEach((c) => walk(c.expr));
	for (const c of query.clauses) {
		if (c.type === "sort") c.keys.forEach((k) => walk(k.expr));
		else walk(c.expr);
	}
	return out;
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

interface Row {
	page: DqlPage;
	bindings: Record<string, DqlValue>;
}

export type DqlResult =
	| { type: "list"; values: DqlValue[] }
	| { type: "table"; headers: string[]; values: DqlValue[][] };

/** `Object.hasOwn` (ES2022, outside this project's ES2020 lib): a prototype member is no field. */
function hasOwn(record: Record<string, DqlValue>, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(record, key);
}

function fileValue(page: DqlPage, key: string | undefined): DqlValue {
	switch (key) {
		case "link": return new DqlLink(page.path);
		case "path": return page.path;
		case "name": return page.name;
		case "tags": return page.tags;
		case "etags": return page.etags;
		default: throw new Error(`dqlEvaluator: unsupported file field file.${String(key)}`);
	}
}

function pageField(page: DqlPage, rest: string[]): DqlValue {
	const [head, ...tail] = rest;
	if (head === "file") {
		if (tail.length !== 1) throw new Error(`dqlEvaluator: unsupported path file.${tail.join(".")}`);
		return fileValue(page, tail[0]);
	}
	if (head === undefined) throw new Error("dqlEvaluator: empty field path");
	if (tail.length > 0) throw new Error(`dqlEvaluator: unsupported nested path ${rest.join(".")}`);
	return hasOwn(page.fields, head) ? page.fields[head]! : null;
}

function equals(a: DqlValue, b: DqlValue): boolean {
	if (a instanceof DqlLink && b instanceof DqlLink) return a.path === b.path;
	return a === b;
}

/** Dataview `contains`: recurses into list elements, so string elements are substring-tested. */
function contains(haystack: DqlValue, needle: DqlValue): boolean {
	if (haystack === null) return false;
	if (Array.isArray(haystack)) return haystack.some((e) => contains(e, needle));
	if (typeof haystack === "string" && typeof needle === "string") return haystack.includes(needle);
	return equals(haystack, needle);
}

/** Dataview `econtains`: a list holds the needle only as an element equal to it (no recursion). */
function econtains(haystack: DqlValue, needle: DqlValue): boolean {
	if (haystack === null) return false;
	if (Array.isArray(haystack)) return haystack.some((e) => equals(e, needle));
	if (typeof haystack === "string" && typeof needle === "string") return haystack.includes(needle);
	return equals(haystack, needle);
}

function truthy(v: DqlValue): boolean {
	if (Array.isArray(v)) return v.length > 0;
	return v !== null && v !== false && v !== 0 && v !== "";
}

function compare(a: DqlValue, b: DqlValue): number {
	if (a === null && b === null) return 0;
	if (a === null) return -1;
	if (b === null) return 1;
	if (typeof a === "number" && typeof b === "number") return a - b;
	const sa = a instanceof DqlLink ? a.path : String(a);
	const sb = b instanceof DqlLink ? b.path : String(b);
	return sa.localeCompare(sb);
}

function evaluate(e: Expr, row: Row, origin: DqlPage): DqlValue {
	switch (e.type) {
		case "literal": return e.value;
		case "path": {
			const [head, ...rest] = e.segments;
			if (head === "this") return pageField(origin, rest);
			if (head !== undefined && hasOwn(row.bindings, head)) {
				if (rest.length > 0) throw new Error(`dqlEvaluator: unsupported path on ${head}`);
				return row.bindings[head]!;
			}
			return pageField(row.page, e.segments);
		}
		case "call": {
			const args = e.args.map((a) => evaluate(a, row, origin));
			if (e.name === "contains") return contains(args[0]!, args[1]!);
			if (e.name === "econtains") return econtains(args[0]!, args[1]!);
			return truthy(args[0]!) ? args[1]! : args[2]!;
		}
		case "binary": {
			if (e.op === "and") return truthy(evaluate(e.left, row, origin)) && truthy(evaluate(e.right, row, origin));
			if (e.op === "or") return truthy(evaluate(e.left, row, origin)) || truthy(evaluate(e.right, row, origin));
			return equals(evaluate(e.left, row, origin), evaluate(e.right, row, origin));
		}
	}
}

function sourcePages(s: Source, pages: DqlPage[], origin: DqlPage): Set<DqlPage> {
	if (s.type === "tag") {
		const tag = `#${s.tag}`.toLowerCase();
		return new Set(pages.filter((p) => p.tags.some((t) => t.toLowerCase() === tag)));
	}
	if (s.type === "incoming") return new Set(pages.filter((p) => p.outlinks.has(origin.path)));
	const left = sourcePages(s.left, pages, origin);
	const right = sourcePages(s.right, pages, origin);
	return s.op === "and" ? new Set([...left].filter((p) => right.has(p))) : new Set([...left, ...right]);
}

/** Run `src` with `originPath` as the open note (`this`). */
export function runDql(src: string, pages: DqlPage[], originPath: string): DqlResult {
	const query = parseDql(src);
	const origin = pages.find((p) => p.path === originPath);
	if (!origin) throw new Error(`dqlEvaluator: no page ${originPath}`);
	const selected = query.from ? sourcePages(query.from, pages, origin) : new Set(pages);
	let rows: Row[] = pages.filter((p) => selected.has(p)).map((page) => ({ page, bindings: {} }));

	for (const clause of query.clauses) {
		if (clause.type === "where") rows = rows.filter((r) => truthy(evaluate(clause.expr, r, origin)));
		else if (clause.type === "flatten") {
			rows = rows.flatMap((r) => {
				const v = evaluate(clause.expr, r, origin);
				const items = Array.isArray(v) ? v : [v];
				return items.map((item) => ({ page: r.page, bindings: { ...r.bindings, [clause.name]: item } }));
			});
		} else {
			rows = [...rows].sort((a, b) => {
				for (const key of clause.keys) {
					const c = compare(evaluate(key.expr, a, origin), evaluate(key.expr, b, origin));
					if (c !== 0) return key.desc ? -c : c;
				}
				return 0;
			});
		}
	}

	const idColumn = query.withoutId ? [] : [{ expr: { type: "path", segments: ["file", "link"] } as Expr, name: "File" }];
	if (query.kind === "list") {
		if (!query.withoutId && query.columns.length > 0) throw new Error("dqlEvaluator: LIST <expr> needs WITHOUT ID");
		const expr = query.columns[0]?.expr ?? { type: "path", segments: ["file", "link"] };
		return { type: "list", values: rows.map((r) => evaluate(expr, r, origin)) };
	}
	const columns = [...idColumn, ...query.columns];
	return {
		type: "table",
		headers: columns.map((c) => c.name),
		values: rows.map((r) => columns.map((c) => evaluate(c.expr, r, origin))),
	};
}

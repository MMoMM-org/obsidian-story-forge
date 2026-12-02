/**
 * A minimal Chrome DevTools Protocol client over Node's built-in WebSocket (live-testing.md §3).
 * No dependency. Chromium answers 403 to a WebSocket with an Origin header; Node's client sends
 * none. `evaluate` runs with `awaitPromise` and `returnByValue`, and throws the page's exception.
 */

export interface CdpTarget {
	readonly id: string;
	readonly type: string;
	readonly title: string;
	readonly url: string;
	readonly webSocketDebuggerUrl?: string;
}

interface Pending {
	resolve: (v: unknown) => void;
	reject: (e: Error) => void;
	method: string;
}

interface CdpMessage {
	id?: number;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: { message: string };
}

interface EvaluateResult {
	result?: { value?: unknown };
	exceptionDetails?: { text?: string; exception?: { description?: string } };
}

export async function fetchJson<T>(port: number, pathname: string): Promise<T> {
	const res = await fetch(`http://127.0.0.1:${port}${pathname}`);
	if (!res.ok) throw new Error(`CDP ${pathname}: HTTP ${res.status}`);
	return (await res.json()) as T;
}

export function listTargets(port: number): Promise<CdpTarget[]> {
	return fetchJson<CdpTarget[]>(port, "/json/list");
}

export class CdpClient {
	private nextId = 1;
	private readonly pending = new Map<number, Pending>();
	private readonly listeners = new Map<string, Set<(params: unknown) => void>>();

	private constructor(private readonly ws: WebSocket) {
		ws.addEventListener("message", (e) => { this.onMessage(String(e.data)); });
		ws.addEventListener("close", () => { this.failAll(new Error("CDP connection closed")); });
	}

	static connect(url: string, timeoutMs = 10_000): Promise<CdpClient> {
		return new Promise((resolve, reject) => {
			const ws = new WebSocket(url);
			const timer = setTimeout(() => { ws.close(); reject(new Error(`CDP connect timed out: ${url}`)); }, timeoutMs);
			ws.addEventListener("open", () => { clearTimeout(timer); resolve(new CdpClient(ws)); });
			ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error(`CDP connect failed: ${url}`)); });
		});
	}

	send<T = unknown>(method: string, params: Record<string, unknown> = {}, timeoutMs = 60_000): Promise<T> {
		const id = this.nextId++;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`CDP ${method} timed out after ${timeoutMs} ms`));
			}, timeoutMs);
			this.pending.set(id, {
				method,
				resolve: (v) => { clearTimeout(timer); resolve(v as T); },
				reject: (e) => { clearTimeout(timer); reject(e); },
			});
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}

	/** Evaluate `expression` in the page; resolves its (awaited, JSON) value. */
	async evaluate<T>(expression: string, timeoutMs?: number): Promise<T> {
		const r = await this.send<EvaluateResult>("Runtime.evaluate", {
			expression,
			awaitPromise: true,
			returnByValue: true,
			userGesture: true,
		}, timeoutMs);
		if (r.exceptionDetails !== undefined) {
			const d = r.exceptionDetails;
			throw new Error(`page threw: ${d.exception?.description ?? d.text ?? "unknown error"}`);
		}
		return r.result?.value as T;
	}

	on(method: string, fn: (params: unknown) => void): () => void {
		const set = this.listeners.get(method) ?? new Set();
		set.add(fn);
		this.listeners.set(method, set);
		return () => { set.delete(fn); };
	}

	close(): void {
		this.ws.close();
	}

	private onMessage(raw: string): void {
		const msg = JSON.parse(raw) as CdpMessage;
		if (msg.id !== undefined) {
			const p = this.pending.get(msg.id);
			if (p === undefined) return;
			this.pending.delete(msg.id);
			if (msg.error !== undefined) p.reject(new Error(`CDP ${p.method}: ${msg.error.message}`));
			else p.resolve(msg.result);
			return;
		}
		if (msg.method !== undefined) for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
	}

	private failAll(err: Error): void {
		for (const p of this.pending.values()) p.reject(err);
		this.pending.clear();
	}
}

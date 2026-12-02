/**
 * Web search providers, modelled on oh-my-pi (`packages/coding-agent/src/web/search/`).
 *
 * Why a registry instead of one endpoint: a prototype must survive whichever provider is
 * reachable today. In this environment DuckDuckGo's HTML frontend does not answer at all
 * and Mojeek returns 403, while Keenable's public endpoint, Hacker News (Algolia) and
 * Wikipedia all answer in well under a second. A single hard-coded endpoint would have
 * made the reconciliation stage look useless for the wrong reason.
 *
 * Selection lives in the environment, never in code:
 *   WEB_SEARCH_PROVIDERS=keenable,wikipedia   (order = fallback order)
 *   WEB_SEARCH_PROVIDERS=off                  (never touch the network)
 *   <PROVIDER>_API_KEY=...                    (enables a keyed provider)
 *
 * Result-shape rules every provider must keep:
 *  - `search` never throws: an outage returns an empty list plus a reason, because the
 *    caller must be able to tell "no outside evidence" from "model said so".
 *  - a provider that answers with no usable source is a failure, not an empty success
 *    (the same rule oh-my-pi encodes as a 204 on a source-less answer).
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { readPdf } from "@/ingest/pdf.ts";
import { ingestLimits } from "@/lib/ingest-limits.ts";
import { type Tracer, traceReply } from "@/lib/trace.ts";
import { documentBinding } from "@/providers/registry.ts";

export type SearchHit = {
	title: string;
	snippet: string;
	url?: string;
	/** What kind of document the URL points at, so the loop knows a PDF is readable but slower. */
	kind?: "html" | "pdf";
};

export type SearchOutcome = {
	hits: SearchHit[];
	/** Provider id that produced the hits, or null when the chain produced nothing. */
	provider: string | null;
	failures: { provider: string; reason: string }[];
};

export type SearchParams = { query: string; limit: number; signal?: AbortSignal; tracer?: Tracer };

export type Provider = {
	id: string;
	label: string;
	/** Reaches a third party with no credential of ours. */
	keyless: boolean;
	available: (env: NodeJS.ProcessEnv) => boolean;
	search: (params: SearchParams, env: NodeJS.ProcessEnv) => Promise<SearchHit[]>;
};

const TIMEOUT_MS = 10_000;
const UA = "bingung-id/0.1 (+https://github.com/FlaBBB/bingung-id)";

function timeoutSignal(params: SearchParams): AbortSignal {
	const perCall = AbortSignal.timeout(TIMEOUT_MS);
	return params.signal ? AbortSignal.any([perCall, params.signal]) : perCall;
}

async function postJson(
	url: string,
	body: unknown,
	headers: Record<string, string>,
	params: SearchParams,
): Promise<unknown> {
	const res = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
		signal: timeoutSignal(params),
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.json();
}

async function getJson(url: string, params: SearchParams, headers: Record<string, string> = {}): Promise<unknown> {
	const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA, ...headers }, signal: timeoutSignal(params) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.json();
}

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Keenable: keyless public endpoint, or the keyed one when a key is set. */
const keenable: Provider = {
	id: "keenable",
	label: "Keenable",
	keyless: true,
	available: () => true,
	async search(params, env) {
		const key = env.KEENABLE_API_KEY?.trim();
		const url = key ? "https://api.keenable.ai/v1/search" : "https://api.keenable.ai/v1/search/public";
		const body = await postJson(
			url,
			{ query: params.query, max_results: params.limit },
			key ? { "X-API-Key": key } : { "X-Keenable-Title": "bingung-id" },
			params,
		);
		const results = (body as { results?: unknown }).results;
		if (!Array.isArray(results)) return [];
		return results
			.map((raw) => raw as { title?: unknown; url?: unknown; snippet?: unknown; summary?: unknown })
			.map((hit) => ({ title: str(hit.title), snippet: str(hit.snippet) || str(hit.summary), ...(str(hit.url) ? { url: str(hit.url) } : {}) }))
			.filter((hit) => hit.snippet !== "");
	},
};

/** Hacker News via Algolia: no key, useful only for programming topics. */
const hackernews: Provider = {
	id: "hackernews",
	label: "Hacker News",
	keyless: true,
	available: () => true,
	async search(params) {
		const body = (await getJson(
			`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(params.query)}&hitsPerPage=${params.limit}`,
			params,
		)) as { hits?: unknown };
		if (!Array.isArray(body.hits)) return [];
		return body.hits
			.map((raw) => raw as { title?: unknown; url?: unknown; story_text?: unknown; objectID?: unknown })
			.map((hit) => ({
				title: str(hit.title),
				snippet: str(hit.story_text).slice(0, 400) || str(hit.title),
				...(str(hit.url) ? { url: str(hit.url) } : { url: `https://news.ycombinator.com/item?id=${str(hit.objectID)}` }),
			}))
			.filter((hit) => hit.title !== "");
	},
};

/** Wikipedia: the canonical spelling of a technical term. Keyless and stable. */
const wikipedia: Provider = {
	id: "wikipedia",
	label: "Wikipedia",
	keyless: true,
	available: () => true,
	async search(params, env) {
		const lang = env.WIKIPEDIA_LANG?.trim() || "en";
		const url =
			`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${params.limit}` +
			`&srsearch=${encodeURIComponent(params.query)}`;
		const body = (await getJson(url, params)) as {
			query?: { search?: { title?: unknown; snippet?: unknown }[] };
		};
		return (body.query?.search ?? []).map((hit) => ({
			title: str(hit.title),
			// The snippet carries <span class="searchmatch"> markup; keep the words only.
			snippet: str(hit.snippet).replace(/<[^>]+>/g, ""),
			url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(str(hit.title).replace(/ /g, "_"))}`,
		}));
	},
};

/** SearXNG needs a self-hosted instance: SEARXNG_ENDPOINT. */
const searxng: Provider = {
	id: "searxng",
	label: "SearXNG",
	keyless: true,
	available: (env) => (env.SEARXNG_ENDPOINT?.trim() ?? "") !== "",
	async search(params, env) {
		const base = (env.SEARXNG_ENDPOINT ?? "").trim().replace(/\/$/, "");
		const token = env.SEARXNG_TOKEN?.trim();
		const body = (await getJson(
			`${base}/search?q=${encodeURIComponent(params.query)}&format=json`,
			params,
			token ? { Authorization: `Bearer ${token}` } : {},
		)) as { results?: unknown };
		if (!Array.isArray(body.results)) return [];
		return body.results
			.map((raw) => raw as { title?: unknown; url?: unknown; content?: unknown })
			.map((hit) => ({ title: str(hit.title), snippet: str(hit.content), ...(str(hit.url) ? { url: str(hit.url) } : {}) }))
			.filter((hit) => hit.snippet !== "");
	},
};

/** DuckDuckGo HTML frontend. Unreachable in this environment; kept for other deployments. */
const duckduckgo: Provider = {
	id: "duckduckgo",
	label: "DuckDuckGo",
	keyless: true,
	available: () => true,
	async search(params) {
		const res = await fetch("https://html.duckduckgo.com/html/", {
			method: "POST",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36",
			},
			body: `q=${encodeURIComponent(params.query)}`,
			signal: timeoutSignal(params),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const html = await res.text();
		const hits: SearchHit[] = [];
		const re = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
		for (const match of html.matchAll(re)) {
			const url = decodeURIComponent((match[1] ?? "").replace(/^.*uddg=/, "").replace(/&.*$/, ""));
			hits.push({ title: (match[2] ?? "").replace(/<[^>]+>/g, "").trim(), snippet: "", ...(url ? { url } : {}) });
			if (hits.length >= params.limit) break;
		}
		return hits.map((hit) => ({ ...hit, snippet: hit.title }));
	},
};

/** Keyed providers share one JSON-over-POST shape in practice; each keeps its own mapping. */
function keyed(
	id: string,
	label: string,
	keyEnv: string,
	run: (params: SearchParams, key: string, env: NodeJS.ProcessEnv) => Promise<SearchHit[]>,
): Provider {
	return {
		id,
		label,
		keyless: false,
		available: (env) => (env[keyEnv]?.trim() ?? "") !== "",
		search: (params, env) => run(params, env[keyEnv]!.trim(), env),
	};
}

const mapResults = (results: unknown): SearchHit[] =>
	Array.isArray(results)
		? results
				.map((raw) => raw as { title?: unknown; url?: unknown; content?: unknown; snippet?: unknown; description?: unknown })
				.map((hit) => ({
					title: str(hit.title),
					snippet: str(hit.content) || str(hit.snippet) || str(hit.description),
					...(str(hit.url) ? { url: str(hit.url) } : {}),
				}))
				.filter((hit) => hit.snippet !== "")
		: [];

const brave = keyed("brave", "Brave", "BRAVE_API_KEY", async (params, key) => {
	const body = (await getJson(
		`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(params.query)}&count=${params.limit}`,
		params,
		{ "X-Subscription-Token": key },
	)) as { web?: { results?: unknown } };
	return mapResults(body.web?.results);
});

const tavily = keyed("tavily", "Tavily", "TAVILY_API_KEY", async (params, key) => {
	const body = (await postJson("https://api.tavily.com/search", { query: params.query, max_results: params.limit }, { Authorization: `Bearer ${key}` }, params)) as {
		results?: unknown;
	};
	return mapResults(body.results);
});

const exa = keyed("exa", "Exa", "EXA_API_KEY", async (params, key) => {
	const body = (await postJson("https://api.exa.ai/search", { query: params.query, numResults: params.limit, contents: { text: { maxCharacters: 400 } } }, { "x-api-key": key }, params)) as {
		results?: unknown;
	};
	return mapResults(body.results);
});

/** DeepSeek's own search API; needs a DeepSeek key, not a Mistral one. */
const deepseek = keyed("deepseek", "DeepSeek Search", "DEEPSEEK_API_KEY", async (params, key) => {
	const body = (await postJson("https://api.deepseek.com/v1/tools/search", { query: params.query.slice(0, 128), count: params.limit }, { Authorization: `Bearer ${key}` }, params)) as {
		results?: unknown;
	};
	return mapResults(body.results);
});

const jina = keyed("jina", "Jina Reader", "JINA_API_KEY", async (params, key) => {
	const body = (await getJson(`https://s.jina.ai/?q=${encodeURIComponent(params.query)}`, params, { Authorization: `Bearer ${key}` })) as { data?: unknown };
	return mapResults(body.data);
});

const firecrawl = keyed("firecrawl", "Firecrawl", "FIRECRAWL_API_KEY", async (params, key) => {
	const body = (await postJson("https://api.firecrawl.dev/v1/search", { query: params.query, limit: params.limit }, { Authorization: `Bearer ${key}` }, params)) as {
		data?: unknown;
	};
	return mapResults(body.data);
});

const perplexity = keyed("perplexity", "Perplexity", "PERPLEXITY_API_KEY", async (params, key) => {
	const body = (await postJson(
		"https://api.perplexity.ai/chat/completions",
		{ model: "sonar", messages: [{ role: "user", content: params.query }] },
		{ Authorization: `Bearer ${key}` },
		params,
	)) as { choices?: { message?: { content?: unknown } }[] };
	const answer = str(body.choices?.[0]?.message?.content);
	return answer ? [{ title: params.query, snippet: answer.slice(0, 800) }] : [];
});

export const PROVIDERS: Provider[] = [
	keenable,
	wikipedia,
	hackernews,
	searxng,
	brave,
	tavily,
	exa,
	deepseek,
	jina,
	firecrawl,
	perplexity,
	duckduckgo,
];

export const providerById = (id: string) => PROVIDERS.find((provider) => provider.id === id);

/** Default chain: the providers measured to answer in this environment. */
export const DEFAULT_CHAIN = ["keenable", "wikipedia"];

export function chainFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
	const raw = env.WEB_SEARCH_PROVIDERS?.trim();
	if (raw === undefined || raw === "") return DEFAULT_CHAIN;
	if (["off", "none", "0", "false"].includes(raw.toLowerCase())) return [];
	return raw
		.split(",")
		.map((id) => id.trim())
		.filter((id) => id !== "" && providerById(id) !== undefined);
}

/** Which providers this process could use right now, for /api/health. */
export function providerStatus(env: NodeJS.ProcessEnv = process.env) {
	return PROVIDERS.map((provider) => ({
		id: provider.id,
		label: provider.label,
		keyless: provider.keyless,
		available: provider.available(env),
		inChain: chainFromEnv(env).includes(provider.id),
	}));
}

/**
 * Runs the chain in order and returns the first provider with usable hits.
 * Every failure is recorded, so "the map had no outside evidence" is explainable later.
 */
export async function searchChain(params: SearchParams, env: NodeJS.ProcessEnv = process.env): Promise<SearchOutcome> {
	const failures: { provider: string; reason: string }[] = [];
	for (const id of chainFromEnv(env)) {
		const provider = providerById(id);
		if (!provider) continue;
		if (!provider.available(env)) {
			failures.push({ provider: id, reason: "not configured" });
			continue;
		}
		const started = Date.now();
		try {
			params.tracer?.event({ kind: "tool.call", tool: `search:${id}`, args: { query: params.query, limit: params.limit } });
			const hits = (await provider.search(params, env))
				.slice(0, params.limit)
				.map((hit) => ({ ...hit, kind: searchHitKind(hit.url) }));
			const ok = hits.length > 0;
			params.tracer?.event({
				kind: "tool.result",
				tool: `search:${id}`,
				ms: Date.now() - started,
				ok,
				summary: ok ? `${hits.length} hits: ${hits[0]!.title}` : "no usable source",
				...(ok ? { detail: traceReply(describeHits(hits)) } : {}),
			});
			if (ok) return { hits, provider: id, failures };
			failures.push({ provider: id, reason: "returned no usable source" });
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			params.tracer?.event({ kind: "tool.result", tool: `search:${id}`, ms: Date.now() - started, ok: false, summary: reason });
			failures.push({ provider: id, reason });
		}
	}
	return { hits: [], provider: null, failures };
}

/** Renders hits as prompt material, capped so one talkative page cannot fill the context. */
export function formatHits(hits: SearchHit[], maxChars = 1200): string {
	const text = hits.map((hit, index) => `${index + 1}. ${hit.title}\n   ${hit.snippet}`).join("\n");
	return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

/** What a search actually returned, for the trace: title, URL and snippet, one block per hit. */
export function describeHits(hits: SearchHit[]): string {
	return hits
		.map((hit, index) => `${index + 1}. ${hit.title}${hit.kind ? ` · ${hit.kind}` : ""}${hit.url ? `\n   ${hit.url}` : ""}\n   ${hit.snippet}`)
		.join("\n\n");
}

/* ------------------------------------------------------------------------ *
 * Reading a result
 *
 * A search hit is a title and a one-line snippet, and a snippet is not evidence: "linear" can be a
 * heading on a page that later says the opposite. The reconcile stage decides what a term means, so
 * it needs the page, not the teaser. This block fetches the top hits and turns their HTML into text.
 *
 * It is a server fetching URLs that came off the network, so it refuses anything that is not a
 * public http(s) address, follows redirects by hand, and never throws into the build: a page it
 * could not read is a reason in the trace, and the snippets still stand in for it.
 * ------------------------------------------------------------------------ */

/** Characters of one page the reconcile prompt gets. A term is settled by a paragraph, not an article. */
const PAGE_CHARS = 6_000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;
/** Two hits: enough to cross-check a term, cheap enough for a stage that runs on every attempt. */
const PAGES_PER_QUERY = 2;

/** Caps for a PDF found on the web: a slide deck, not a scanned book. */
const PDF_BYTES = 10 * 1024 * 1024;
const PDF_PAGES = 20;
const PDF_VISION_PAGES = 4;
const PDF_TIMEOUT_MS = 20_000;

const envNumber = (value: string | undefined, fallback: number) => {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

/** The caps this process enforces, overridable by env for one deployment. */
function pdfCaps(env: NodeJS.ProcessEnv) {
	return {
		bytes: envNumber(env.WEB_PDF_MAX_BYTES, PDF_BYTES),
		pages: envNumber(env.WEB_PDF_MAX_PAGES, PDF_PAGES),
		visionPages: envNumber(env.WEB_PDF_VISION_PAGES, PDF_VISION_PAGES),
		timeoutMs: envNumber(env.WEB_PDF_MS, PDF_TIMEOUT_MS),
	};
}

const looksLikePdf = (url: URL, contentType: string) =>
	contentType.includes("application/pdf") || (contentType === "" && /\.pdf(?:[?#]|$)/i.test(url.pathname + url.search));

/** Reads a response body while refusing to buffer more than `max` bytes. */
async function readCapped(res: Response, max: number): Promise<Uint8Array> {
	if (!res.body) throw new Error("the response had no body");
	const reader = res.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > max) {
			await reader.cancel().catch(() => {});
			throw new Error(`the PDF is larger than ${Math.round(max / 1024 / 1024)} MB`);
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let at = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, at);
		at += chunk.byteLength;
	}
	return bytes;
}

/**
 * Reads a PDF as evidence: text layer first, vision only for pages that have none.
 *
 * This is the same rule the upload path follows, with two differences that belong to the web: the
 * page budget is smaller (a slide deck, not a book), and the vision budget is per call so one
 * document cannot spend a build. A PDF with no text layer and no vision budget is a reported
 * failure, not an empty success — the loop can pick another result instead of quoting nothing.
 */
async function readPdfResponse(target: URL, res: Response, opts: FetchOptions): Promise<FetchedPage> {
	const env = opts.env ?? process.env;
	const limits = pdfCaps(env);
	const declared = Number(res.headers.get("content-length") ?? "0");
	if (Number.isFinite(declared) && declared > limits.bytes) {
		await res.body?.cancel().catch(() => {});
		throw new Error(`the PDF is larger than ${Math.round(limits.bytes / 1024 / 1024)} MB`);
	}
	const budget = Math.min(limits.visionPages, opts.maxVisionPages ?? limits.visionPages);

	const binding = documentBinding(env);
	const reader =
		binding instanceof Error
			? undefined
			: {
					readPage: binding.document.readPage,
					config: binding.config,
					provider: binding.provider,
				};
	const signal = opts.signal
		? AbortSignal.any([AbortSignal.timeout(limits.timeoutMs), opts.signal])
		: AbortSignal.timeout(limits.timeoutMs);
	const bytes = await readCapped(res, limits.bytes);
	const outcome = await readPdf(bytes, {
		...(reader ? { reader } : {}),
		limits: { ...ingestLimits(env), maxPdfBytes: limits.bytes, maxPdfPages: Math.min(limits.pages, opts.maxPages ?? limits.pages) },
		maxVisionPages: budget,
		truncate: true,
		...(opts.pages ? { pages: opts.pages } : {}),
		signal,
	});
	const text = outcome.pages
		.map((page) => page.markdown.trim())
		.filter((markdown) => markdown !== "")
		.join("\n\n");
	if (text.length < 80) {
		throw new Error(
			outcome.skippedVision > 0
				? `the PDF needs vision for ${outcome.skippedVision} page(s) and the budget is spent`
				: "the PDF has no text layer",
		);
	}
	const max = opts.maxChars ?? PAGE_CHARS;
	const title = outcome.title ?? (decodeURIComponent(target.pathname.split("/").pop() ?? "") || target.host);
	return {
		url: target.toString(),
		title,
		text: text.slice(0, max),
		chars: Math.min(text.length, max),
		truncated: text.length > max,
		pages: outcome.pagesRead,
		pageCount: outcome.pageCount,
		toPage: outcome.to,
		visionPages: outcome.scannedPages,
	};
}

/** Search results carry their kind, because a PDF is readable but slower than a page. */
export function searchHitKind(url: string | undefined): "html" | "pdf" {
	return url !== undefined && /\.pdf(?:[?#]|$)/i.test(url) ? "pdf" : "html";
}

export type FetchedPage = {
	url: string;
	title: string;
	text: string;
	chars: number;
	truncated: boolean;
	/** Pages read in this call; absent for an HTML page. */
	pages?: number;
	/** Pages in the whole PDF, so a caller can ask for the rest. */
	pageCount?: number;
	/** Last page of the window that was read (1-based). */
	toPage?: number;
	/** Pages a vision model had to read because they carried no text layer. */
	visionPages?: number;
};

export type Evidence = {
	hits: SearchHit[];
	pages: FetchedPage[];
	failures: { url: string; reason: string }[];
};

/** Loopback, link-local, private, CGNAT and multicast ranges. Only meaningful for an IP address. */
export function isPrivateAddress(address: string): boolean {
	const version = isIP(address);
	if (version === 4) {
		const [a = 0, b = 0] = address.split(".").map((part) => Number(part));
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			(a === 100 && b >= 64 && b <= 127) ||
			a >= 224
		);
	}
	if (version === 6) {
		const lower = address.toLowerCase();
		if (lower === "::" || lower === "::1") return true;
		if (lower.startsWith("fe80") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
		// ::ffff:127.0.0.1 — an IPv4 address wearing an IPv6 hat.
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
		return mapped ? isPrivateAddress(mapped[1]!) : false;
	}
	return false;
}

function hostOf(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return "url";
	}
}

/** Rejects anything that is not a public http(s) URL, including a name that resolves to a private IP. */
async function assertPublicUrl(text: string, base?: string): Promise<URL> {
	let url: URL;
	try {
		url = new URL(text, base);
	} catch {
		throw new Error("not a URL");
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`refused a ${url.protocol} URL`);
	const host = url.hostname.replace(/^\[|\]$/g, "");
	if (isIP(host) !== 0) {
		if (isPrivateAddress(host)) throw new Error(`refused a private address (${host})`);
		return url;
	}
	const addresses = await lookup(host, { all: true }).catch(() => []);
	if (addresses.length === 0) throw new Error(`could not resolve ${host}`);
	if (addresses.some((entry) => isPrivateAddress(entry.address))) {
		throw new Error(`refused: ${host} resolves to a private address`);
	}
	return url;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decodes the entities an article actually contains; anything unknown is left as written. */
export function decodeEntities(text: string): string {
	return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
		if (code.startsWith("#")) {
			const hex = code[1]?.toLowerCase() === "x";
			const value = Number.parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
			return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : whole;
		}
		return ENTITIES[code.toLowerCase()] ?? whole;
	});
}

/** The part of the page that carries the article: its own marker when it has one, else the body. */
function scopedHtml(html: string): string {
	const stripped = html
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
		.replace(/<(nav|aside|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
	return (
		stripped.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
		stripped.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
		stripped.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ??
		stripped
	);
}

/** Tags out, paragraphs in: the one text cleanup both the page and a single paragraph go through. */
function clean(html: string): string {
	return decodeEntities(
		html
			.replace(/<br\s*\/?>/gi, "\n")
			.replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote|pre|dd|dt)>/gi, "\n")
			.replace(/<[^>]+>/g, " "),
	)
		.replace(/\u00a0/g, " ")
		.replace(/[ \t]+/g, " ")
		// Tags leave a space where they stood: "domain ." and "mathematicians [ 1 ]" are markup, not prose.
		.replace(/\s+([,.;:!?])/g, "$1")
		.replace(/\[\s*\d+\s*\]/g, "")
		.replace(/\n[ \t]+/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/**
 * HTML to readable text: drop everything that is not prose, keep paragraph breaks, and prefer the
 * article body when the page marks one. Deliberately not a browser: the goal is evidence a model can
 * read, not a faithful rendering.
 */
export function htmlToText(html: string): string {
	return clean(scopedHtml(html));
}

/**
 * The prose of a page, in reading order.
 *
 * `<main>` on Wikipedia starts with the table of contents and the list of forty languages, so the
 * first 6 000 characters of the "article" were navigation. Body text is nearly always in `<p>`, and
 * navigation almost never is, so a page with enough paragraphs is read as its paragraphs; anything
 * else falls back to the whole body.
 */
export function articleText(html: string): string {
	const scoped = scopedHtml(html);
	const paragraphs = [...scoped.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
		.map((match) => clean(match[1] ?? ""))
		.filter((text) => text.length >= 40);
	return paragraphs.length >= 3 ? paragraphs.join("\n\n") : clean(scoped);
}

/** The page's own title, falling back to its first heading. */
export function titleOf(html: string): string {
	const raw =
		html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "";
	return decodeEntities(raw.replace(/<[^>]+>/g, " "))
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 160);
}

export type FetchOptions = {
	signal?: AbortSignal;
	tracer?: Tracer;
	maxChars?: number;
	/** How many vision pages this call may still spend; the build keeps the total. */
	maxVisionPages?: number;
	/** Read only this window of a PDF (1-based, inclusive); absent takes the first pages. */
	pages?: { from: number; to: number };
	/** How many pages this call may read at most; the build keeps the total. */
	maxPages?: number;
	env?: NodeJS.ProcessEnv;
};

/** Reads one URL as text. Throws a reason the caller records; never retries. */
export async function fetchPage(url: string, opts: FetchOptions = {}): Promise<FetchedPage> {
	const started = Date.now();
	const tool = `fetch:${hostOf(url)}`;
	opts.tracer?.event({ kind: "tool.call", tool, args: { url } });
	try {
		const page = await readPage(url, opts);
		opts.tracer?.event({
			kind: "tool.result",
			tool,
			ms: Date.now() - started,
			ok: true,
			summary: `${page.pages ? `${page.pages < (page.pageCount ?? 0) ? `${page.pages} of ${page.pageCount} pages` : `${page.pages} pages`}${page.visionPages ? `, ${page.visionPages} by vision` : ""} · ` : ""}${page.chars} chars from ${page.title || page.url}`,
			detail: page.text.slice(0, 1_500),
		});
		return page;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		opts.tracer?.event({ kind: "tool.result", tool, ms: Date.now() - started, ok: false, summary: reason });
		throw error;
	}
}

async function readPage(url: string, opts: FetchOptions): Promise<FetchedPage> {
	const signal = opts.signal
		? AbortSignal.any([AbortSignal.timeout(FETCH_TIMEOUT_MS), opts.signal])
		: AbortSignal.timeout(FETCH_TIMEOUT_MS);
	let target = await assertPublicUrl(url);
	for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
		const res = await fetch(target, {
			redirect: "manual",
			headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain;q=0.9" },
			signal,
		});
		if (res.status >= 300 && res.status < 400) {
			const location = res.headers.get("location");
			await res.body?.cancel();
			if (!location) throw new Error(`redirect without a location (HTTP ${res.status})`);
			target = await assertPublicUrl(location, target.toString());
			continue;
		}
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const type = res.headers.get("content-type") ?? "";
		if (looksLikePdf(target, type)) return readPdfResponse(target, res, opts);
		if (!/(text\/html|application\/xhtml\+xml|text\/plain)/i.test(type)) {
			throw new Error(`not a readable page (${type || "no content type"})`);
		}
		const body = await res.text();
		const text = articleText(body);
		if (text.length < 80) throw new Error("no readable text");
		const max = opts.maxChars ?? PAGE_CHARS;
		return {
			url: target.toString(),
			title: titleOf(body),
			text: text.slice(0, max),
			chars: Math.min(text.length, max),
			truncated: text.length > max,
		};
	}
	throw new Error(`too many redirects (max ${MAX_REDIRECTS})`);
}

/**
 * Reads the top hits of one search. Never throws: the caller keeps whatever page it got, and the
 * snippets still describe the ones that could not be read.
 */
export async function fetchEvidence(
	hits: SearchHit[],
	opts: FetchOptions & { pages?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<Evidence> {
	const env = opts.env ?? process.env;
	const mode = (env.WEB_FETCH ?? "on").trim().toLowerCase();
	if (["off", "none", "0", "false"].includes(mode)) return { hits, pages: [], failures: [] };

	const pages: FetchedPage[] = [];
	const failures: { url: string; reason: string }[] = [];
	for (const hit of hits.filter((entry) => entry.url !== undefined).slice(0, opts.pages ?? PAGES_PER_QUERY)) {
		try {
			pages.push(await fetchPage(hit.url!, opts));
		} catch (error) {
			failures.push({ url: hit.url!, reason: error instanceof Error ? error.message : String(error) });
		}
	}
	return { hits, pages, failures };
}

/**
 * What the reconcile prompt reads: the page text when a page was read, the snippets when none was.
 * Capped, because one long article must not crowd out the lecture it is supposed to clarify.
 */
export function formatEvidence(evidence: Evidence, maxChars = 4_000): string {
	if (evidence.pages.length === 0) return formatHits(evidence.hits, maxChars);
	const share = Math.max(600, Math.floor(maxChars / evidence.pages.length));
	const blocks = evidence.pages.map((page, index) => {
		const snippet = evidence.hits.find((hit) => hit.url === page.url)?.snippet;
		return `${index + 1}. ${page.title || hostOf(page.url)}\n   ${page.url}${snippet ? `\n   excerpt: ${snippet}` : ""}\n   page: ${page.text.slice(0, share)}`;
	});
	return blocks.join("\n\n").slice(0, maxChars);
}

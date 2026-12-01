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

import { type Tracer } from "@/lib/trace.ts";

export type SearchHit = { title: string; snippet: string; url?: string };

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
			const hits = (await provider.search(params, env)).slice(0, params.limit);
			const ok = hits.length > 0;
			params.tracer?.event({
				kind: "tool.result",
				tool: `search:${id}`,
				ms: Date.now() - started,
				ok,
				summary: ok ? `${hits.length} hits: ${hits[0]!.title}` : "no usable source",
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

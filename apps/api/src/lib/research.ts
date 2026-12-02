/**
 * The evidence loop: the model spends a small budget of searches and page reads on deciding what the
 * lecturer's terms actually mean, then stops.
 *
 * Why a loop and not one call: a fixed "search once, then answer" cannot know which term needs a
 * second source and which is already settled, and the model that decides has not read anything yet
 * when the harness picks the query. Why a budget: a build is something a learner waits for, so the
 * freedom is over *what to look up*, never over how much it costs. The harness keeps the parts that
 * must be predictable — which tools exist, how many turns, how long, what a rewrite looks like — and
 * the model keeps the part that needs judgement.
 *
 * Everything here is transport-agnostic: `chat`, `search` and `read` are injected, so the protocol is
 * tested without a network and the transport (retries, deadlines, tracing) stays in `llm.ts`/`web.ts`.
 */

import { coerceJson } from "@/lib/json.ts";
import { buildEvidenceFinishPrompt, buildEvidenceLoopPrompt, type EvidenceStep } from "@/lib/prompt.ts";
import type { Tracer } from "@/lib/trace.ts";
import type { FetchedPage, SearchHit } from "@/lib/web.ts";

/** The caps one build shares across every attempt: a loop per attempt would multiply all of them. */
export type ResearchBudget = { turns: number; tools: number; deadline: number };

const positive = (value: string | undefined, fallback: number) => {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

export function researchBudget(env: NodeJS.ProcessEnv = process.env): ResearchBudget {
	return {
		turns: positive(env.RECONCILE_TURNS, 10),
		tools: positive(env.RECONCILE_TOOLS, 8),
		deadline: Date.now() + positive(env.RECONCILE_MS, 90_000),
	};
}

export const researchEnabled = (env: NodeJS.ProcessEnv = process.env) => {
	const mode = (env.RECONCILE_LOOP ?? "on").trim().toLowerCase();
	return !["off", "none", "0", "false"].includes(mode);
};

export type ResearchDeps = {
	/** One chat call. `stage` names the turn so the trace reads as a sequence. */
	chat: (prompt: string, maxTokens: number, stage: string) => Promise<string>;
	search: (query: string) => Promise<SearchHit[]>;
	/** What the build has left to spend, and which window to read. */
	read: (url: string, options: { maxVisionPages: number; maxPages: number; pages?: PageWindow }) => Promise<FetchedPage>;
};

/** One entry of a finish reply, still untrusted until `parseRewrites` has read it. */
export type ResearchTerm = { key?: unknown; canonical?: unknown; confidence?: unknown; reason?: unknown; basis?: unknown };

export type ResearchOutcome = {
	stop: "finish" | "budget" | "error";
	terms: ResearchTerm[];
	unresolved: string[];
	steps: EvidenceStep[];
	turns: number;
	tools: number;
};

export type PageWindow = { from: number; to: number };

export type LoopAction =
	| { action: "search"; query: string; thought?: string }
	| { action: "read"; url: string; pages?: PageWindow; thought?: string }
	| { action: "finish"; terms: ResearchTerm[]; unresolved: string[]; thought?: string };

/**
 * "1-20", "21-36", "5" — the pages a long document should be read from.
 *
 * The tool takes one window per call, so a deck longer than the per-call limit is read in pieces
 * the model chooses instead of being refused. Malformed input is not guessed at: the action is
 * rejected and the model is told.
 */
export function parsePageRange(text: string): PageWindow | null {
	const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(text);
	if (!match) return null;
	const from = Number(match[1]);
	const to = match[2] === undefined ? from : Number(match[2]);
	if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return null;
	return { from, to };
}

/** Reads one action. Anything else is a bad turn, and the loop says so instead of guessing. */
export function parseAction(value: unknown): LoopAction {
	const v = value as {
		action?: unknown;
		query?: unknown;
		url?: unknown;
		pages?: unknown;
		terms?: unknown;
		unresolved?: unknown;
		thought?: unknown;
	};
	const thought = typeof v.thought === "string" && v.thought.trim() !== "" ? v.thought.trim() : undefined;
	const withThought = thought ? { thought } : {};

	if (v.action === "search") {
		const query = typeof v.query === "string" ? v.query.trim() : "";
		if (query === "") throw new Error("search action without a query");
		return { action: "search", query, ...withThought };
	}
	if (v.action === "read") {
		const url = typeof v.url === "string" ? v.url.trim() : "";
		if (url === "") throw new Error("read action without a url");
		const pagesText = typeof v.pages === "string" ? v.pages : undefined;
		if (pagesText !== undefined && pagesText.trim() !== "") {
			const pages = parsePageRange(pagesText);
			if (!pages) throw new Error(`read action has an unusable page range: ${pagesText}`);
			return { action: "read", url, pages, ...withThought };
		}
		return { action: "read", url, ...withThought };
	}
	if (v.action === "finish") {
		const terms = Array.isArray(v.terms) ? (v.terms as ResearchTerm[]) : [];
		const unresolved = Array.isArray(v.unresolved)
			? v.unresolved.filter((key): key is string => typeof key === "string" && key.trim() !== "")
			: [];
		return { action: "finish", terms, unresolved, ...withThought };
	}
	throw new Error(`unknown action ${String(v.action)}`);
}

/** What a page read adds to the next prompt: enough to quote, not the whole article. */
const STEP_CHARS = 1_200;
const MATERIAL_CHARS = 6_000;
/** Two malformed replies in a row means the model is not going to produce one; stop paying for it. */
const MAX_INVALID = 2;
/** A PDF is worth reading, but it is the slowest source: two per build is enough for terminology. */
const MAX_PDF_READS = 2;
/** Pages without a text layer may cost a vision call; the whole build shares this many. */
const VISION_PAGES_PER_BUILD = 6;
/** PDF pages one build may read in total, across documents and windows. */
const PDF_PAGES_PER_BUILD = 40;

const clip = (text: string, max = STEP_CHARS) => (text.length <= max ? text : `${text.slice(0, max)}…`);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Runs the loop until the model finishes, the budget runs out, or the replies stop being actions.
 *
 * A URL must have appeared in a result this build: the model may choose what to read, not invent an
 * address, and the refusal is fed back to it rather than thrown. Every exit is a value — the caller
 * falls back to the single call rather than failing a build over research.
 */
export async function researchTerms(
	args: {
		terms: { key: string; label: string }[];
		material: string;
		budget: ResearchBudget;
		tracer?: Tracer;
		signal?: AbortSignal;
	},
	deps: ResearchDeps,
): Promise<ResearchOutcome> {
	const steps: EvidenceStep[] = [];
	/** Every URL a search returned, with what it is: a PDF is readable but slower. */
	const seenUrls = new Map<string, "html" | "pdf">();
	/** Pages already read in this build: a second read costs a turn, not a request. */
	const pages = new Map<string, FetchedPage>();
	let turns = 0;
	let tools = 0;
	let invalid = 0;
	const pdfDocs = new Set<string>();
	let visionLeft = VISION_PAGES_PER_BUILD;
	let pagesLeft = PDF_PAGES_PER_BUILD;

	const outcome = (stop: ResearchOutcome["stop"], terms: ResearchTerm[], unresolved: string[]): ResearchOutcome => ({
		stop,
		terms,
		unresolved,
		steps,
		turns,
		tools,
	});

	while (turns < args.budget.turns && tools < args.budget.tools && Date.now() < args.budget.deadline) {
		if (args.signal?.aborted) return outcome("error", [], []);
		turns += 1;
		const stage = turns === 1 ? "reconcile" : `reconcile ${turns}`;
		const prompt = buildEvidenceLoopPrompt({
			terms: args.terms,
			material: clip(args.material, MATERIAL_CHARS),
			steps,
			turn: turns,
			turnsLeft: args.budget.turns - turns + 1,
			toolsLeft: args.budget.tools - tools,
		});

		let action: LoopAction;
		try {
			action = parseAction(coerceJson(await deps.chat(prompt, 900, stage)));
			invalid = 0;
		} catch (error) {
			invalid += 1;
			steps.push({ action: "invalid", input: "", summary: `reply was not an action: ${message(error)}` });
			if (invalid >= MAX_INVALID) return outcome("error", [], []);
			continue;
		}

		if (action.action === "finish") {
			steps.push({
				action: "finish",
				input: "",
				summary: `${action.terms.length} term(s), ${action.unresolved.length} unresolved`,
			});
			return outcome("finish", action.terms, action.unresolved);
		}

		if (action.action === "search") {
			tools += 1;
			try {
				const hits = await deps.search(action.query);
				for (const hit of hits) if (hit.url) seenUrls.set(hit.url, hit.kind ?? "html");
				steps.push({
					action: "search",
					input: action.query,
					summary: hits.length > 0 ? clip(describe(hits)) : "no results",
				});
			} catch (error) {
				steps.push({ action: "search", input: action.query, summary: `search failed: ${message(error)}` });
			}
			continue;
		}

		// read
		if (!seenUrls.has(action.url)) {
			invalid += 1;
			steps.push({
				action: "invalid",
				input: action.url,
				summary: "that URL is not in a result you found; search for it first",
			});
			if (invalid >= MAX_INVALID) return outcome("error", [], []);
			continue;
		}
		const cacheKey = `${action.url}#${action.pages ? `${action.pages.from}-${action.pages.to}` : "first"}`;
		const already = pages.get(cacheKey);
		if (already) {
			steps.push({ action: "read", input: action.url, summary: `already read in this build · ${already.chars} chars` });
			continue;
		}
		const kind = seenUrls.get(action.url) ?? "html";
		if (kind === "pdf" && pagesLeft <= 0) {
			invalid += 1;
			steps.push({
				action: "invalid",
				input: action.url,
				summary: `this build has read its ${PDF_PAGES_PER_BUILD} PDF pages; work from what you have or finish`,
			});
			if (invalid >= MAX_INVALID) return outcome("error", [], []);
			continue;
		}
		if (kind === "pdf" && !pdfDocs.has(action.url) && pdfDocs.size >= MAX_PDF_READS) {
			invalid += 1;
			steps.push({
				action: "invalid",
				input: action.url,
				summary: `this build already read ${MAX_PDF_READS} PDFs; choose a page or finish`,
			});
			if (invalid >= MAX_INVALID) return outcome("error", [], []);
			continue;
		}
		tools += 1;
		if (kind === "pdf") pdfDocs.add(action.url);
		try {
			const page = await deps.read(action.url, {
				maxVisionPages: visionLeft,
				maxPages: pagesLeft,
				...(action.pages ? { pages: action.pages } : {}),
			});
			pages.set(cacheKey, page);
			visionLeft = Math.max(0, visionLeft - (page.visionPages ?? 0));
			pagesLeft = Math.max(0, pagesLeft - (page.pages ?? 0));
			const more =
				page.pageCount !== undefined && page.pages !== undefined && page.pages < page.pageCount && page.toPage !== undefined
					? ` (pages ${page.toPage - page.pages + 1}-${page.toPage} of ${page.pageCount}; ask for "${page.toPage + 1}-${page.pageCount}" for the rest)`
					: "";
			steps.push({
				action: "read",
				input: page.url,
				summary: `${page.chars} chars: ${page.title}${page.visionPages ? ` · ${page.visionPages} page(s) by vision` : ""}${more}\n${clip(page.text)}`,
			});
		} catch (error) {
			steps.push({ action: "read", input: action.url, summary: `could not read: ${message(error)}` });
		}
	}

	if (args.signal?.aborted) return outcome("error", [], []);
	// Nothing was explored: a forced finish would re-decide every term from the same prompt the
	// single call already answered. The caller keeps the labels it has.
	if (turns === 0) return outcome("error", [], []);

	// Out of budget after real work. One call that cannot use a tool: a map should not lose the
	// terms the loop already knows.
	args.tracer?.event({
		kind: "guard",
		name: "research.budget",
		dropped: [`turns ${turns}/${args.budget.turns}`, `tools ${tools}/${args.budget.tools}`],
	});
	try {
		const reply = await deps.chat(
			buildEvidenceFinishPrompt({ terms: args.terms, material: clip(args.material, MATERIAL_CHARS), steps }),
			900,
			"reconcile finish",
		);
		const parsed = coerceJson(reply) as { terms?: unknown; unresolved?: unknown };
		const terms = Array.isArray(parsed.terms) ? (parsed.terms as ResearchTerm[]) : [];
		const unresolved = Array.isArray(parsed.unresolved)
			? parsed.unresolved.filter((key): key is string => typeof key === "string")
			: [];
		if (terms.length === 0 && unresolved.length === 0) return outcome("error", [], []);
		return outcome("budget", terms, unresolved);
	} catch {
		return outcome("error", [], []);
	}
}

/** Search hits as the model's next context: title, URL and snippet, one block each. */
function describe(hits: SearchHit[]): string {
	return hits
		.map((hit, index) => `${index + 1}. ${hit.title}${hit.kind ? ` · ${hit.kind}` : ""}${hit.url ? `\n   ${hit.url}` : ""}\n   ${hit.snippet}`)
		.join("\n");
}

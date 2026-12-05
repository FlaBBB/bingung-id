import { DraftReplyError, type Drafter } from "@/lib/draft.ts";
import { coerceJson } from "@/lib/json.ts";
import { buildItemPrompt, ITEM_BATCH, ITEM_COUNT, ITEMS_PROMPT_VERSION, parseItems } from "@/lib/items.ts";
import {
	type BuildFocus,
	buildConceptPrompt,
	buildReconcilePromptFor,
	buildRelationPrompt,
	sizeTargets,
} from "@/lib/prompt.ts";
import { applyRewrites, parseRewrites } from "@/lib/reconcile.ts";
import { type ResearchBudget, researchEnabled, researchTerms } from "@/lib/research.ts";
import { type Tracer, tracePrompt, traceReply } from "@/lib/trace.ts";
import { fetchEvidence, fetchPage, formatEvidence, searchChain } from "@/lib/web.ts";
import type { DraftConcept, DraftItems, DraftProposition, TestItem } from "@/lib/types.ts";
import { retryableStatus } from "@/providers/contract.ts";

/**
 * OpenAI-compatible Chat Completions client for the drafting pipeline.
 *
 * It speaks only the generic wire format: credentials, the model, the reasoning-effort knobs and
 * any vendor-required body fields are resolved by `providers/registry.ts` and handed in as
 * `LlmConfig`. Nothing here knows which vendor is on the other end.
 *
 * Mistral normalisation handled here:
 *  - `message.content` may be a string, a parts array, or null
 *  - reasoning models return [thinking..., text...] parts; only text is kept
 *  - errors come in two envelopes: {"object":"error",...} and {"detail":...}
 */

export type LlmConfig = {
	baseUrl: string;
	apiKey: string;
	model: string;
	reasoningEffort?: "none" | "low" | "medium" | "high" | "xhigh" | "max";
	/** Effort for JSON drafting calls; max effort can spend the whole budget thinking. */
	jsonEffort?: "none" | "low" | "medium" | "high" | "xhigh" | "max";
	/**
	 * Vendor-required top-level body fields, resolved by the registry.
	 *
	 * This client speaks plain OpenAI-compatible Chat Completions and stays vendor-neutral; the
	 * composition root decides what a specific endpoint needs (for example, Mistral's billing
	 * metadata). Absent for a gateway that needs nothing extra.
	 */
	bodyExtras?: Record<string, unknown>;
};

/**
 * Deadlines for one extraction, not for one HTTP call.
 *
 * A drafting request is a loop of calls: up to three repair attempts, each with a
 * concept stage and a relation stage. One shared deadline for all of them made a
 * two-attempt build (49 s + 66 s measured) die at 150 s while attempt three was still
 * running, so the learner saw "LLM timed out" on a transcript that was fine. Each call
 * therefore gets `callTimeoutMs`, and `deadline` caps the whole request.
 */
export type LlmBudget = {
	/** Per HTTP call: one concept stage or one relation stage. */
	callTimeoutMs: number;
	/** Whole request, across every attempt and every stage. */
	deadline?: AbortSignal;
	/** Where the build's process trace goes, when a caller wants to show it. */
	tracer?: Tracer;
	/** Caps for the evidence loop, shared by every attempt in one build. Absent = loop off. */
	research?: ResearchBudget;
};

/** The signal for one call: the per-call timeout, bounded by the request deadline. */
function callSignal(budget: LlmBudget): AbortSignal {
	const perCall = AbortSignal.timeout(budget.callTimeoutMs);
	return budget.deadline ? AbortSignal.any([perCall, budget.deadline]) : perCall;
}

/**
 * Runs one model stage and records what was asked and what came back.
 *
 * The trace is what makes a build explainable after the fact: a reply that parsed into two
 * propositions instead of ten is invisible unless the reply itself sits next to the stage that
 * asked for it. Every exit is recorded, including a failure, because "attempt 2 never asked" and
 * "attempt 2 asked and timed out" are different bugs.
 */
async function traced(
	budget: LlmBudget,
	cfg: LlmConfig,
	stage: string,
	prompt: string,
	maxTokens: number,
): Promise<string> {
	const tracer: Tracer | undefined = budget.tracer;
	const started = Date.now();
	tracer?.event({ kind: "stage.start", stage, prompt: tracePrompt(prompt), promptChars: prompt.length });
	try {
		const reply = await chatJson(cfg, prompt, {
			maxTokens,
			temperature: 0,
			timeoutMs: budget.callTimeoutMs,
			deadline: budget.deadline,
			effort: cfg.jsonEffort,
			onMeta: (meta) => {
				if (meta.finishReason !== "length") return;
				// The parser will report a JSON error; without this event that error reads like the
				// model wrote nonsense instead of running out of room mid-array. A rung that spent the whole
				// budget thinking is recorded too: the next rung's reply is what the stage shows, and the
				// minute the empty one cost was otherwise only visible as an unexplained stage duration.
				tracer?.event({
					kind: "guard",
					name: meta.empty ? "reasoning.exhausted" : "reply.truncated",
					dropped: [
						meta.empty
							? `${stage} at effort ${meta.effort ?? "default"} spent all ${meta.budget} tokens before any text`
							: `${stage} reply cut at ${meta.budget} tokens`,
					],
				});
			},
		});
		tracer?.event({
			kind: "stage.reply",
			stage,
			ms: Date.now() - started,
			reply: traceReply(reply),
			replyChars: reply.length,
			empty: reply.trim() === "",
		});
		return reply;
	} catch (error) {
		tracer?.event({
			kind: "stage.error",
			stage,
			ms: Date.now() - started,
			error: error instanceof Error ? error.message : String(error),
		});
		throw error;
	}
}

export function contentToText(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) {
		return content
			.map((part) => {
				if (!part || typeof part !== "object") return "";
				const p = part as { type?: string; text?: string };
				return p.type === "text" && typeof p.text === "string" ? p.text : "";
			})
			.join("");
	}
	return "";
}

function errorMessage(body: unknown, status: number): string {
	if (body && typeof body === "object") {
		if ("detail" in body && typeof body.detail === "string") return `${status}: ${body.detail}`;
		if ("error" in body) {
			const error = body.error;
			if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
				return `${status}: ${error.message}`;
			}
		}
		if ("message" in body && typeof body.message === "string") return `${status}: ${body.message}`;
	}
	return `${status}: request failed`;
}

/** Narrow the chat-completions envelope without asserting a shape on parsed JSON. */
function completionText(value: unknown): string {
	if (!value || typeof value !== "object" || !("choices" in value) || !Array.isArray(value.choices)) {
		return "";
	}
	const first: unknown = value.choices[0];
	if (!first || typeof first !== "object" || !("message" in first)) return "";
	const message = first.message;
	if (!message || typeof message !== "object" || !("content" in message)) return "";
	return contentToText(message.content);
}

export { coerceJson } from "@/lib/json.ts";

export function parseConcepts(value: unknown): DraftConcept[] {
	const v = value as { concepts?: unknown };
	if (!Array.isArray(v.concepts)) throw new Error("JSON is missing concepts[]");

	return v.concepts.map((concept, index) => {
		const o = concept as { key?: unknown; label?: unknown };
		const label = typeof o.label === "string" ? o.label.trim() : "";
		if (!label) throw new Error(`concept ${index + 1} has no label`);
		const key = typeof o.key === "string" && o.key.trim() !== "" ? o.key.trim() : `c${index + 1}`;
		return { key, label };
	});
}

/** Output of the concept stage: the concepts plus, since extract-4, a focus question and a root. */
export type ConceptStage = { concepts: DraftConcept[]; root?: string; focusQuestion?: string };

/** Parses the concept stage; a root that is not one of the concept keys is dropped. */
export function parseConceptStage(value: unknown): ConceptStage {
	const concepts = parseConcepts(value);
	const v = value as { root?: unknown; focusQuestion?: unknown };
	const rootKey = typeof v.root === "string" ? v.root.trim() : "";
	const root = concepts.some((c) => c.key === rootKey) ? rootKey : undefined;
	const focusQuestion =
		typeof v.focusQuestion === "string" && v.focusQuestion.trim() ? v.focusQuestion.trim() : undefined;
	return { concepts, root, focusQuestion };
}

export function parsePropositions(value: unknown, concepts: DraftConcept[]): DraftProposition[] {
	const v = value as { propositions?: unknown };
	if (!Array.isArray(v.propositions)) throw new Error("JSON is missing propositions[]");

	// The model sometimes writes the label ("binary search") where the key ("c4") belongs, and
	// often both at once ("c4: binary search"), which the concept prompt's own JSON example shows.
	// Rejecting that shape threw away an otherwise correct relation stage on every attempt.
	const keys = new Set(concepts.map((concept) => concept.key));
	const keyOfLabel = new Map(concepts.map((concept) => [concept.label.toLowerCase(), concept.key]));
	const resolve = (ref: string) => {
		const trimmed = ref.trim();
		if (keys.has(trimmed)) return trimmed;
		// "c4: binary search" / "c4 - binary search" / "c4 (binary search)".
		const keyed = /^([A-Za-z]\w*)\s*[:\-–(]\s*(.+?)\)?$/.exec(trimmed);
		if (keyed && keys.has(keyed[1]!)) return keyed[1];
		const byLabel = keyOfLabel.get(trimmed.toLowerCase());
		if (byLabel) return byLabel;
		// Last resort: the part after the separator is exactly one of the labels.
		if (keyed) return keyOfLabel.get(keyed[2]!.trim().toLowerCase());
		return undefined;
	};
	return v.propositions.map((proposition, index) => {
		const o = proposition as { concept?: unknown; link?: unknown; to?: unknown; evidence?: unknown };
		const concept = resolve(typeof o.concept === "string" ? o.concept.trim() : "");
		const to = resolve(typeof o.to === "string" ? o.to.trim() : "");
		const link = typeof o.link === "string" ? o.link.trim() : "";
		if (!concept || !to) {
			throw new Error(
				`proposition ${index + 1} references a concept outside the extracted set (${String(o.concept)} → ${String(o.to)}); use only the listed keys`,
			);
		}
		if (link === "") throw new Error(`proposition ${index + 1} has no link`);
		return {
			concept,
			link,
			to,
			evidence: typeof o.evidence === "string" ? o.evidence.trim() : undefined,
		};
	});
}

/** Narrow the finish_reason out of a chat-completions reply. */
function finishReason(value: unknown): string | null {
	if (!value || typeof value !== "object" || !("choices" in value) || !Array.isArray(value.choices)) {
		return null;
	}
	const first: unknown = value.choices[0];
	if (!first || typeof first !== "object" || !("finish_reason" in first)) return null;
	return typeof first.finish_reason === "string" ? first.finish_reason : null;
}

/** Waits before each retry when every upstream is busy or the edge is failing (429/5xx). */
const CAPACITY_BACKOFF_MS = [3_000, 8_000, 15_000];

/** Sleeps `ms`, rejecting early with the signal's reason if it aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
	const { promise, resolve, reject } = Promise.withResolvers<void>();
	const timer = setTimeout(resolve, ms);
	signal?.addEventListener(
		"abort",
		() => {
			clearTimeout(timer);
			reject(signal.reason);
		},
		{ once: true },
	);
	return promise;
}

/**
 * POST one chat completion, retrying only retryable statuses (429 and 5xx) a bounded number of
 * times and honouring Retry-After. Auth and request errors come back as-is, and the caller's
 * signal still caps the total time.
 */
async function postWithCapacityRetry(
	cfg: LlmConfig,
	body: Record<string, unknown>,
	signal?: AbortSignal,
): Promise<Response> {
	for (let attempt = 0; ; attempt += 1) {
		const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
			method: "POST",
			headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
			body: JSON.stringify(body),
			signal,
		});
		const busy = retryableStatus(res.status);
		if (!busy || attempt >= CAPACITY_BACKOFF_MS.length) return res;
		await res.body?.cancel();
		const retryAfter = Number(res.headers.get("retry-after")) * 1000;
		await pause(Math.max(CAPACITY_BACKOFF_MS[attempt]!, Number.isFinite(retryAfter) ? retryAfter : 0), signal);
	}
}

/** Set once a high-effort call exhausts its budget on reasoning. */
let reasoningDowngraded = false;
/** Set once even `low` exhausted its budget: the model reasons its way through these JSON prompts. */
let reasoningOff = false;

/**
 * How much room reasoning gets inside one drafting call.
 *
 * The allowance was a flat 14 000, sized for high-effort chat. A 4 820-word relation prompt at
 * `low` spent all of it plus the 5 200 content tokens on reasoning and returned nothing, which the
 * repair loop paid for as a failed attempt. Reasoning is capped per effort instead: the content
 * budget is the part a JSON reply actually needs.
 */
export function reasoningAllowance(effort: LlmConfig["reasoningEffort"] | undefined): number {
	if (effort === undefined || effort === "none") return 0;
	return effort === "low" ? 4_000 : 14_000;
}

/**
 * The rungs to try, in order: the configured effort, less of it, then none at all.
 *
 * The last rung is the one that matters: a model that reasons its way through the whole budget
 * cannot be talked out of it by lowering the effort, so the only answer left is to stop offering
 * reasoning. Without it the attempt produced no text at all and the retry started from the same
 * configured effort.
 *
 * "None" is sent as `reasoning_effort: "none"`, never by leaving the field out. Leaving it out asks
 * for the model's default, and DeepSeek V4.1 Flash defaults to reasoning: measured on the SQL
 * deck's relation prompt, the field-less rung spent all 5 200 tokens thinking and returned nothing,
 * three attempts in a row, while `"none"` answered the same prompt in 6 s with 0 reasoning tokens.
 * The Mistral chat models accept `none` as well ("supported values: [high, none]").
 */
export function effortLadder(configured: LlmConfig["reasoningEffort"] | undefined): (LlmConfig["reasoningEffort"] | undefined)[] {
	if (configured === undefined || configured === "none") return [configured];
	const lower: LlmConfig["reasoningEffort"][] = configured === "low" ? [] : ["low"];
	return [configured, ...lower, "none"];
}

/**
 * One OpenAI-compatible chat call, returning the assistant text.
 *
 * Reasoning effort is attempted as configured, then degraded to `low` when the
 * model spends the entire budget thinking and returns no text. Once that
 * happens the downgrade sticks for the process, so later calls do not pay the
 * wasted attempt again.
 */
/** One attempt's signal: its own timeout, combined with the whole build's deadline. */
function attemptSignal(opts: { timeoutMs?: number; deadline?: AbortSignal }): AbortSignal | undefined {
	const parts: AbortSignal[] = [];
	if (opts.timeoutMs !== undefined) parts.push(AbortSignal.timeout(opts.timeoutMs));
	if (opts.deadline !== undefined) parts.push(opts.deadline);
	if (parts.length === 0) return undefined;
	return parts.length === 1 ? parts[0] : AbortSignal.any(parts);
}

async function chatJson(
	cfg: LlmConfig,
	prompt: string,
	opts: {
		maxTokens?: number;
		temperature?: number;
		/** One HTTP attempt: rebuilt per rung, so a slow first rung does not starve the fallback. */
		timeoutMs?: number;
		/** The whole build. Bounds every rung together. */
		deadline?: AbortSignal;
		effort?: LlmConfig["reasoningEffort"];
		/**
		 * Called once per attempt that produced text, and once per rung that came back empty: a reply
		 * cut at the limit and a rung that spent its budget thinking must both be explainable.
		 */
		onMeta?: (meta: { finishReason: string | null; budget: number; effort: LlmConfig["reasoningEffort"] | undefined; empty: boolean }) => void;
	} = {},
): Promise<string> {
	// Reasoning tokens come out of the completion budget. At max effort the model
	// can spend the whole budget thinking and return no text at all (observed on a
	// 12-proposition relation prompt), so the ladder tries the configured effort
	// once and then degrades to low instead of failing the build.
	// JSON drafting calls override the effort (LLM_JSON_EFFORT) precisely because
	// max effort never reaches the JSON.
	const configured = reasoningOff ? "none" : reasoningDowngraded ? "low" : (opts.effort ?? cfg.reasoningEffort);
	const efforts = effortLadder(configured);

	let lastError = "model returned empty content";

	for (const effort of efforts) {
		// Reaching the no-reasoning rung means every effort above it failed: stop paying for them.
		if (effort === "none" && configured !== "none") reasoningOff = true;
		const reasoningBudget = reasoningAllowance(effort);
		const budget = (opts.maxTokens ?? 2000) + reasoningBudget;

		const body: Record<string, unknown> = {
			model: cfg.model,
			messages: [{ role: "user", content: prompt }],
			max_tokens: budget,
			temperature: opts.temperature ?? 0.2,
			// Wire fields the registry resolved for this deployment (e.g. billing metadata).
			...cfg.bodyExtras,
		};
		if (effort) body.reasoning_effort = effort;

		// A rung gets its own 90 s, still inside the build's deadline. One shared signal made the
		// no-reasoning fallback useless: the rung above had already spent the time it needed.
		const signal = attemptSignal(opts);
		const res = await postWithCapacityRetry(cfg, body, signal);
		const json: unknown = await res.json().catch(() => null);
		if (!res.ok) {
			// Which endpoint refused the credential, never the credential itself: an operator with two
			// vendor keys on one machine needs to know which base URL a request actually used.
			const host = (() => {
				try {
					return new URL(cfg.baseUrl).host;
				} catch {
					return "an unparseable base URL";
				}
			})();
			console.error(`[llm] ${res.status} from ${host} (key length ${cfg.apiKey.length})`);
			throw new Error(errorMessage(json, res.status));
		}

		const raw = completionText(json);
		if (raw) {
			opts.onMeta?.({ finishReason: finishReason(json), budget, effort, empty: false });
			return raw;
		}

		const truncated = finishReason(json) === "length";
		opts.onMeta?.({ finishReason: finishReason(json), budget, effort, empty: true });
		if (truncated && effort !== undefined && effort !== "low" && effort !== "none") reasoningDowngraded = true;
		if (truncated && effort === "low") reasoningOff = true;

		lastError = truncated && reasoningBudget > 0
			? `model spent the whole ${opts.maxTokens ?? 2000}+${reasoningBudget} token budget on reasoning (effort ${effort})`
			: truncated
				? `model returned no text within ${opts.maxTokens ?? 2000} tokens, ${effort === "none" ? "with reasoning off" : "at the model's default effort"}`
				: `model returned empty content (effort ${effort ?? "model default"})`;
	}

	throw new EmptyReplyError(lastError);
}

/**
 * How much room a relation reply needs.
 *
 * A 4820-word lecture asks for 12-20 propositions, each with a verbatim evidence span: at 3000
 * tokens the reply was cut mid-array on attempt 2 of the Big O build, which the loop reported as a
 * JSON parse error and paid for with a whole retry. The budget scales with the target the prompt
 * asked for; the trace now records a cut reply as `reply.truncated`.
 */
function relationTokenBudget(sizing: string): number {
	const target = sizeTargets(sizing).propositions[1];
	return Math.min(5_200, 1_200 + target * 220);
}

/**
 * One drafting pass: concepts (with focus question and root) first, then relations
 * restricted to those concepts. `feedback` is the repair note from the previous failed
 * attempt. When only the relations were rejected, the previous concept stage is reused
 * so the repair changes what was wrong instead of redrawing the whole map.
 */
export function llmDrafter(transcript: string, cfg: LlmConfig, budget: LlmBudget, focus?: BuildFocus): Drafter {
	let stage: ConceptStage | null = null;
	/**
	 * Terminology is decided once per build.
	 *
	 * The repair loop re-drafts concepts on a second attempt, and running the evidence stage again
	 * there re-litigated labels that were already settled: with the loop's budget spent, attempt 3
	 * got a "finish now" call that translated every Indonesian term into English. The decision is
	 * made once and re-applied by label; a label the new draft does not contain is left alone.
	 */
	let decided = false;
	let remembered: { from: string; to: string }[] = [];
	return async (feedback) => {
		if (!stage || feedback.concepts.length > 0) {
			const conceptPrompt = buildConceptPrompt(transcript, feedback.concepts, transcript, focus);
			const conceptRaw = await askStage("concepts", () =>
				traced(budget, cfg, "concepts", conceptPrompt, 1200),
			);
			const parsed = parseStage("concepts", () => parseConceptStage(coerceJson(conceptRaw)));
			if (decided) {
				stage = { ...parsed, concepts: applyRemembered(parsed.concepts, remembered) };
			} else {
				stage = await reconcileTerminology(parsed, transcript, cfg, budget);
				remembered = changedLabels(parsed.concepts, stage.concepts);
				decided = true;
			}
		}
		const current = stage;

		const relationPrompt = buildRelationPrompt(transcript, current, feedback.relations, transcript, focus);
		const relationRaw = await askStage("relations", () =>
			traced(budget, cfg, "relations", relationPrompt, relationTokenBudget(transcript)),
		);

		return {
			concepts: current.concepts,
			propositions: parseStage("relations", () => parsePropositions(coerceJson(relationRaw), current.concepts)),
			root: current.root,
			focusQuestion: current.focusQuestion,
		};
	};
}

/**
 * Terminology repair between the concept and relation stages: one search for the concepts, then
 * one call that proposes canonical spellings. A rewrite only lands above the confidence floor
 * (see reconcile.ts), and any failure here — search down, model silent, reply unreadable — returns
 * the stage untouched, because a map from unrewritten labels is honest while a failed build is not.
 */
async function reconcileTerminology(
	stage: ConceptStage,
	transcript: string,
	cfg: LlmConfig,
	budget: LlmBudget,
): Promise<ConceptStage> {
	// The loop is the prototype's default: the model decides what to look up, the build owns the caps.
	// `RECONCILE_LOOP=off` restores the single call, which is also the A/B baseline.
	if (budget.research && researchEnabled()) {
		const outcome = await researchTerms(
			{
				terms: stage.concepts.map((concept) => ({ key: concept.key, label: concept.label })),
				material: transcript,
				budget: budget.research,
				tracer: budget.tracer,
				signal: callSignal(budget),
			},
			{
				chat: (prompt, maxTokens, name) =>
					traced(budget, cfg, name, prompt, maxTokens),
				search: async (query) =>
					(await searchChain({ query, limit: 5, signal: callSignal(budget), tracer: budget.tracer })).hits,
				read: (url, options) => fetchPage(url, { signal: callSignal(budget), tracer: budget.tracer, ...options }),
			},
		);
		// "finish" with no rewrites is an answer ("all terms are correct"), not a failure.
		if (outcome.stop === "finish" || outcome.stop === "budget") {
			try {
				const result = applyRewrites(stage.concepts, parseRewrites({ terms: outcome.terms }), outcome.unresolved);
				budget.tracer?.event({
					kind: "rewrite",
					applied: result.applied,
					rejected: result.rejected.map((entry) => `${entry.canonical} — ${entry.why}`),
					unresolved: outcome.unresolved,
				});
				return { ...stage, concepts: result.concepts };
			} catch {
				// A finish reply the parser cannot read is a bad turn, not a failed build.
			}
		}
	}
	return reconcileOnce(stage, transcript, cfg, budget);
}

/** The single call: one search, one page per hit, one reply. Fallback and A/B baseline. */
async function reconcileOnce(
	stage: ConceptStage,
	transcript: string,
	cfg: LlmConfig,
	budget: LlmBudget,
): Promise<ConceptStage> {
	try {
		const query = `${stage.concepts.slice(0, 8).map((concept) => concept.label).join(" ")} terminology`;
		const outcome = await searchChain({ query, limit: 5, signal: callSignal(budget), tracer: budget.tracer });
		// A snippet names the source; only the page says what it claims. Reading the top hits is what
		// turns "some site mentions this term" into evidence the model can actually check, and the
		// snippets stand in when a page cannot be read.
		const evidence =
			outcome.hits.length > 0
				? await fetchEvidence(outcome.hits, { signal: callSignal(budget), tracer: budget.tracer })
				: null;
		const web = evidence ? formatEvidence(evidence) : null;
		const prompt = buildReconcilePromptFor({ material: transcript }, stage.concepts, web);
		const raw = await traced(budget, cfg, "reconcile", prompt, 1200);
		const reply = coerceJson(raw);
		const unresolvedValue = (reply as { unresolved?: unknown }).unresolved;
		const unresolved = Array.isArray(unresolvedValue)
			? unresolvedValue.filter((value): value is string => typeof value === "string")
			: [];
		const result = applyRewrites(stage.concepts, parseRewrites(reply), unresolved);
		budget.tracer?.event({
			kind: "rewrite",
			applied: result.applied,
			rejected: result.rejected.map((entry) => `${entry.canonical} — ${entry.why}`),
			unresolved,
		});
		return { ...stage, concepts: result.concepts };
	} catch {
		return stage;
	}
}

/** The canonical forms decided earlier in this build, applied to a freshly drafted label set. */
function applyRemembered(
	concepts: DraftConcept[],
	rewrites: { from: string; to: string }[],
): DraftConcept[] {
	if (rewrites.length === 0) return concepts;
	const canonical = new Map(rewrites.map((rewrite) => [rewrite.from.toLowerCase(), rewrite.to]));
	return concepts.map((concept) => {
		const to = canonical.get(concept.label.toLowerCase());
		if (to === undefined) return concept;
		return {
			...concept,
			label: to,
			provenance: "corrected" as const,
			asWritten: concept.label,
			note: "canonical form decided earlier in this build",
		};
	});
}

/** What the evidence stage changed, so a later draft can be brought in line without asking again. */
function changedLabels(before: DraftConcept[], after: DraftConcept[]): { from: string; to: string }[] {
	const label = new Map(after.map((concept) => [concept.key, concept.label]));
	return before.flatMap((concept) => {
		const to = label.get(concept.key);
		return to !== undefined && to !== concept.label ? [{ from: concept.label, to }] : [];
	});
}

/** A reply that does not parse is the model's fault, not the network's: the repair loop gets it. */
function parseStage<T>(stage: "concepts" | "relations", parse: () => T): T {
	try {
		return parse();
	} catch (error) {
		throw new DraftReplyError(stage, error instanceof Error ? error.message : String(error));
	}
}

/** The model answered with no text (budget spent on reasoning). Distinct from an HTTP failure. */
class EmptyReplyError extends Error {
	override name = "EmptyReplyError";
}

/**
 * An empty reply is a bad answer, not an outage: the next attempt usually produces JSON, so it
 * goes to the repair loop. HTTP errors (429/503 after retries, 401, timeouts) still propagate.
 */
async function askStage(stage: "concepts" | "relations", ask: () => Promise<string>): Promise<string> {
	try {
		return await ask();
	} catch (error) {
		if (error instanceof EmptyReplyError) throw new DraftReplyError(stage, error.message);
		throw error;
	}
}

export type ItemsResult = {
	draft: DraftItems;
	model: string;
	promptVersion: string;
	durationMs: number;
};

export async function extractItems(
	transcript: string,
	concepts: string[],
	cfg: LlmConfig,
	budget: LlmBudget,
): Promise<ItemsResult> {
	const started = Date.now();
	const items: TestItem[] = [];

	// One 5-item reply is ~2.6k completion tokens and mistral-medium drops a
	// brace at that size. Two items per call stays small enough to stay valid,
	// and a failed batch is retried once with an explicit repair instruction.
	for (let from = 0; from < ITEM_COUNT; from += ITEM_BATCH) {
		const count = Math.min(ITEM_BATCH, ITEM_COUNT - from);
		const covered = items.map((item) => item.topic);
		// Removing covered labels from the menu matters more than the instruction:
		// the model copies what it can see.
		const menu = concepts.filter(
			(concept) =>
				!covered.some(
					(topic) =>
						topic.toLowerCase().includes(concept.toLowerCase()) ||
						concept.toLowerCase().includes(topic.toLowerCase()),
				),
		);
		let batch: TestItem[] | null = null;
		let lastError: unknown = null;

		for (let attempt = 0; attempt < 2 && !batch; attempt += 1) {
			try {
				const prompt = buildItemPrompt(transcript, menu.length >= count ? menu : concepts, from, count, attempt > 0, covered);
				const raw = await traced(budget, cfg, `items ${from + 1}-${from + count}`, prompt, 2400);
				batch = parseItems(coerceJson(raw), from).items;
			} catch (error) {
				lastError = error;
			}
		}

		if (!batch) {
			const reason = lastError instanceof Error ? lastError.message : "unknown error";
			throw new Error(`item batch ${from + 1}-${from + count} failed: ${reason}`);
		}
		items.push(...batch);
	}

	return {
		draft: { items },
		model: cfg.model,
		promptVersion: ITEMS_PROMPT_VERSION,
		durationMs: Date.now() - started,
	};
}

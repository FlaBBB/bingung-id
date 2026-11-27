import type { Drafter } from "@/lib/draft.ts";
import { buildItemPrompt, ITEM_BATCH, ITEM_COUNT, ITEMS_PROMPT_VERSION, parseItems } from "@/lib/items.ts";
import { buildConceptPrompt, buildRelationPrompt } from "@/lib/prompt.ts";
import type { DraftConcept, DraftItems, DraftProposition, TestItem } from "@/lib/types.ts";

/**
 * OpenAI-compatible Chat Completions client (Mistral by default).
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
	reasoningEffort?: "none" | "low" | "high" | "xhigh" | "max";
};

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

/** Strip a markdown fence and any prose around the JSON body. */
export function coerceJson(raw: string): unknown {
	let s = raw.trim();
	const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
	if (fence) s = fence[1]!.trim();

	const first = s.indexOf("{");
	const last = s.lastIndexOf("}");
	if (first === -1 || last === -1 || last < first) throw new Error("response contained no JSON object");
	return JSON.parse(s.slice(first, last + 1));
}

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

export function parsePropositions(value: unknown, concepts: DraftConcept[]): DraftProposition[] {
	const v = value as { propositions?: unknown };
	if (!Array.isArray(v.propositions)) throw new Error("JSON is missing propositions[]");

	const keys = new Set(concepts.map((concept) => concept.key));
	return v.propositions.map((proposition, index) => {
		const o = proposition as { concept?: unknown; link?: unknown; to?: unknown; evidence?: unknown };
		const concept = typeof o.concept === "string" ? o.concept.trim() : "";
		const to = typeof o.to === "string" ? o.to.trim() : "";
		const link = typeof o.link === "string" ? o.link.trim() : "";
		if (!keys.has(concept) || !keys.has(to)) {
			throw new Error(`proposition ${index + 1} references a concept outside the extracted set`);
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

/**
 * One OpenAI-compatible chat call. Returns the assistant text; the caller owns
 * parsing, so a malformed reply is reported next to the prompt that produced it.
 */
async function chatJson(
	cfg: LlmConfig,
	prompt: string,
	opts: { maxTokens?: number; temperature?: number; signal?: AbortSignal } = {},
): Promise<string> {
	const body: Record<string, unknown> = {
		model: cfg.model,
		messages: [{ role: "user", content: prompt }],
		max_tokens: opts.maxTokens ?? 2000,
		temperature: opts.temperature ?? 0.2,
	};
	if (cfg.reasoningEffort) body.reasoning_effort = cfg.reasoningEffort;

	const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
		method: "POST",
		headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal: opts.signal,
	});

	const json: unknown = await res.json().catch(() => null);
	if (!res.ok) throw new Error(errorMessage(json, res.status));

	const raw = completionText(json);
	if (!raw) throw new Error("model returned empty content (check max_tokens vs reasoning budget)");
	return raw;
}

/**
 * One drafting pass: concepts first, then relations restricted to those
 * concepts. `feedback` is the repair note from the previous failed attempt.
 */
export function llmDrafter(transcript: string, cfg: LlmConfig, signal?: AbortSignal): Drafter {
	return async (feedback) => {
		const conceptRaw = await chatJson(cfg, buildConceptPrompt(transcript, feedback.concepts), {
			maxTokens: 800,
			temperature: 0,
			signal,
		});
		const concepts = parseConcepts(coerceJson(conceptRaw));

		const relationRaw = await chatJson(
			cfg,
			buildRelationPrompt(transcript, concepts, feedback.relations),
			{ maxTokens: 2000, temperature: 0, signal },
		);

		return { concepts, propositions: parsePropositions(coerceJson(relationRaw), concepts) };
	};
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
	signal?: AbortSignal,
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
				const raw = await chatJson(
					cfg,
					buildItemPrompt(transcript, menu.length >= count ? menu : concepts, from, count, attempt > 0, covered),
					{ maxTokens: 2400, signal },
				);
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

/** Read LLM config from env. Returns null when not configured. */
export function llmConfigFromEnv(): LlmConfig | null {
	const apiKey = process.env.MISTRAL_API_KEY;
	if (!apiKey) return null;
	return {
		baseUrl: process.env.LLM_BASE_URL ?? "https://api.mistral.ai/v1",
		apiKey,
		model: process.env.LLM_MODEL ?? "mistral-medium-latest",
	};
}

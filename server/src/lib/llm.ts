import { buildExtractPrompt, PROMPT_VERSION } from "@/lib/prompt.ts";
import type { DraftMap } from "@/lib/types.ts";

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

export type ExtractResult = {
	draft: DraftMap;
	model: string;
	promptVersion: string;
	durationMs: number;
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
		const b = body as { detail?: unknown; error?: { message?: unknown }; message?: unknown };
		if (typeof b.detail === "string") return `${status}: ${b.detail}`;
		if (b.error && typeof b.error.message === "string") return `${status}: ${b.error.message}`;
		if (typeof b.message === "string") return `${status}: ${b.message}`;
	}
	return `${status}: request failed`;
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

export function parseDraft(value: unknown): DraftMap {
	const v = value as { concepts?: unknown; propositions?: unknown };
	if (!Array.isArray(v.concepts) || !Array.isArray(v.propositions)) {
		throw new Error("JSON is missing concepts[] or propositions[]");
	}
	const concepts = v.concepts.map((c, i) => {
		const o = c as { key?: unknown; label?: unknown; id?: unknown };
		const label = typeof o.label === "string" ? o.label.trim() : "";
		const key = typeof o.key === "string" ? o.key : typeof o.id === "string" ? o.id : `c${i + 1}`;
		if (!label) throw new Error(`concept ${key} has no label`);
		return { key, label };
	});
	const propositions = v.propositions.map((p) => {
		const o = p as { concept?: unknown; link?: unknown; to?: unknown };
		return {
			concept: String(o.concept ?? ""),
			link: String(o.link ?? "").trim(),
			to: String(o.to ?? ""),
		};
	});
	return { concepts, propositions };
}

export async function extractDraft(
	transcript: string,
	cfg: LlmConfig,
	signal?: AbortSignal,
): Promise<ExtractResult> {
	const started = Date.now();

	const body: Record<string, unknown> = {
		model: cfg.model,
		messages: [{ role: "user", content: buildExtractPrompt(transcript) }],
		max_tokens: 2000,
		temperature: 0.2,
	};
	if (cfg.reasoningEffort) body.reasoning_effort = cfg.reasoningEffort;

	const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
		method: "POST",
		headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal,
	});

	const json: unknown = await res.json().catch(() => null);
	if (!res.ok) throw new Error(errorMessage(json, res.status));

	const choice = (json as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0];
	const raw = contentToText(choice?.message?.content);
	if (!raw) throw new Error("model returned empty content (check max_tokens vs reasoning budget)");

	return {
		draft: parseDraft(coerceJson(raw)),
		model: cfg.model,
		promptVersion: PROMPT_VERSION,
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

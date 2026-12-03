/**
 * OpenAI-compatible Chat Completions adapter, usable by any vendor that speaks the same wire format
 * (Mistral, DeepSeek, Ollama, vLLM, InferHub…). It also serves the `document` capability through
 * `visionReader`, because reading a page image is a chat completion with an image part.
 *
 * Wire quirks normalised here, so no caller ever sees them:
 *  - `message.content` may be a string, a parts array, or null;
 *  - reasoning models return [thinking…, text…] parts: only text parts are kept;
 *  - an exhausted reasoning budget comes back as `finish_reason: "length"` with no text at all.
 */

import { tracePrompt } from "@/lib/trace.ts";
import { postJson } from "@/providers/http.ts";
import {
	isProviderError,
	type ChatProvider,
	type ChatReply,
	type ChatRequest,
	type DocumentProvider,
	type PageImage,
	type ProviderCredentials,
	ProviderError,
	type ReasoningEffort,
} from "@/providers/contract.ts";

/** Token allowance added on top of the completion budget when reasoning is on. */
const REASONING_BUDGET = 14_000;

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

/** Narrow the first choice without asserting a shape on parsed JSON. */
function firstChoice(value: unknown): { message?: unknown; finish_reason?: unknown } | null {
	if (!value || typeof value !== "object" || !("choices" in value)) return null;
	const choices = (value as { choices?: unknown }).choices;
	if (!Array.isArray(choices)) return null;
	const first: unknown = choices[0];
	if (!first || typeof first !== "object") return null;
	return first as { message?: unknown; finish_reason?: unknown };
}

export function completionText(value: unknown): string {
	const choice = firstChoice(value);
	if (!choice || !choice.message || typeof choice.message !== "object") return "";
	const message = choice.message as { content?: unknown };
	return contentToText(message.content);
}

export function finishReason(value: unknown): string | null {
	const choice = firstChoice(value);
	return choice && typeof choice.finish_reason === "string" ? choice.finish_reason : null;
}

/** A data URL is the only image transport every OpenAI-compatible vendor accepts. */
function imagePart(data: Uint8Array, mimeType: string): Record<string, unknown> {
	return {
		type: "image_url",
		image_url: { url: `data:${mimeType};base64,${Buffer.from(data).toString("base64")}` },
	};
}

function toWireMessage(message: ChatRequest["messages"][number]): Record<string, unknown> {
	if (typeof message.content === "string") return { role: message.role, content: message.content };
	return {
		role: message.role,
		content: message.content.map((part) =>
			part.type === "text" ? { type: "text", text: part.text } : imagePart(part.data, part.mimeType),
		),
	};
}

/**
 * Set once a high-effort call exhausts its budget on reasoning. After that the adapter stops paying
 * for an attempt that is known to return nothing.
 */
const reasoningDowngraded = new WeakSet<object>();

/**
 * What each model accepts for `reasoning_effort`, learned from the provider's own rejection.
 *
 * Vendors do not expose this up front, and they differ even within one vendor: the configured
 * Mistral chat model rejects `low`/`medium` with
 *   "reasoning_effort low is not supported for this model, supported values: [high, none]".
 * Failing the user's build over that would be a harness bug, so the list is parsed once, cached for
 * the process, and the configured effort is mapped onto the nearest one the model does accept.
 */
const acceptedEfforts = new WeakMap<object, ReasoningEffort[]>();

/** Effort order, for picking the nearest accepted value. */
const EFFORT_ORDER: ReasoningEffort[] = ["none", "low", "medium", "high", "xhigh", "max"];

/** Reads the allowed values out of a rejection message, or null when it is not that kind of error. */
export function supportedEfforts(detail: string): ReasoningEffort[] | null {
	if (!/reasoning_effort|reasoning effort/i.test(detail) || !/supported values|does not support/i.test(detail)) return null;
	// The list may be plain words or Python enum renderings (`<ReasoningEffort.high: 'high'>`), so the
	// effort names are matched as whole words. Only the part after "supported values" counts: the
	// sentence also names the *rejected* effort ("reasoning_effort low is not supported").
	const from = detail.search(/supported values|supports/i);
	const list = from === -1 ? detail : detail.slice(from);
	const names = [...list.matchAll(/\b(none|low|medium|high|xhigh|max)\b/gi)].map(
		(match) => match[1]!.toLowerCase() as ReasoningEffort,
	);
	const unique = [...new Set(names)].filter((effort) => effort !== undefined);
	return unique.length > 0 ? unique : null;
}

/** The nearest accepted effort: the closest lower one, else the lowest. */
export function nearestEffort(requested: ReasoningEffort, accepted: ReasoningEffort[]): ReasoningEffort {
	const target = EFFORT_ORDER.indexOf(requested);
	const lower = accepted.filter((effort) => EFFORT_ORDER.indexOf(effort) <= target).sort((a, b) => EFFORT_ORDER.indexOf(b) - EFFORT_ORDER.indexOf(a));
	if (lower[0]) return lower[0];
	return accepted.slice().sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b))[0]!;
}

/**
 * The efforts to try for one request: the configured one (mapped onto what the model accepts, once
 * that is known), then `low` when the first attempt spent its whole budget thinking.
 */
function effortLadder(requested: ReasoningEffort | undefined, config: ProviderCredentials): ReasoningEffort[] {
	if (!requested) return [];
	const accepted = acceptedEfforts.get(config);
	const effective = accepted ? nearestEffort(requested, accepted) : requested;
	if (effective === "low" || reasoningDowngraded.has(config)) return ["low"];
	return [effective, "low"];
}

/**
 * The body for one chat-completions attempt.
 *
 * Exported so the request shape can be asserted without a network call. The generic adapter stays
 * vendor-neutral: anything a specific vendor requires in the body is already on
 * `config.bodyExtras`, decided by the registry.
 */
export function chatBody(
	request: ChatRequest,
	config: ProviderCredentials,
	effort: ReasoningEffort | undefined,
): Record<string, unknown> {
	const body: Record<string, unknown> = {
		model: config.model,
		messages: request.messages.map(toWireMessage),
		max_tokens: request.maxTokens + (effort ? REASONING_BUDGET : 0),
		temperature: request.temperature ?? 0.2,
		...config.bodyExtras,
	};
	if (effort) body.reasoning_effort = effort;
	return body;
}

/**
 * One chat completion, with the reasoning-effort ladder.
 *
 * Reasoning tokens come out of the completion budget. At `max`, a model can spend the whole budget
 * thinking and return no text (measured on a 12-proposition relation prompt), so the ladder tries
 * the configured effort once and then degrades to `low` instead of failing the build.
 */
export async function chatComplete(request: ChatRequest, config: ProviderCredentials, provider: string): Promise<ChatReply> {
	const efforts = effortLadder(request.effort, config);
	const attempts: (ReasoningEffort | undefined)[] = efforts.length > 0 ? efforts : [undefined];
	const started = Date.now();
	let lastError = "model returned empty content";
	let label = request.label ?? "chat";

	for (const effort of attempts) {
		label = `${request.label ?? "chat"}${effort ? `@${effort}` : ""}`;
		const body = chatBody(request, config, effort);

		const prompt = request.messages
			.flatMap((message) =>
				typeof message.content === "string"
					? [message.content]
					: message.content.flatMap((part) => (part.type === "text" ? [part.text] : ["[image]"])),
			)
			.join("\n");
		request.tracer?.event({ kind: "stage.start", stage: label, prompt: tracePrompt(prompt), promptChars: prompt.length });

		const json = await postJson({
			provider,
			capability: "chat",
			url: `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
			json: body,
			headers: { Authorization: `Bearer ${config.apiKey}` },
			signal: request.signal,
		}).catch(async (error: unknown) => {
			// The model refuses this effort. Learn what it accepts, then ask once more with a value it
			// does support instead of failing the learner's build.
			if (!effort || !isProviderError(error) || error.kind !== "rejected") throw error;
			const accepted = supportedEfforts(error.detail ?? "");
			if (!accepted) throw error;
			acceptedEfforts.set(config, accepted);
			const effective = nearestEffort(effort, accepted);
			request.tracer?.event({
				kind: "guard",
				name: "reasoning.effort",
				dropped: [`${effort} -> ${effective} (${provider} accepts ${accepted.join(", ")})`],
			});
			// `none` means "no reasoning": sending the flag is what the model supports, and the token
			// allowance stays as it was because the configured budget already covered it.
			const retryBody: Record<string, unknown> = {
				...body,
				reasoning_effort: effective,
				max_tokens: request.maxTokens + REASONING_BUDGET,
			};
			return postJson({
				provider,
				capability: "chat",
				url: `${config.baseUrl.replace(/\/$/, "")}/chat/completions`,
				json: retryBody,
				headers: { Authorization: `Bearer ${config.apiKey}` },
				signal: request.signal,
			});
		});

		const text = completionText(json);
		request.tracer?.event({
			kind: "stage.reply",
			stage: request.label ?? "chat",
			ms: Date.now() - started,
			reply: text,
			empty: text === "",
		});
		if (text !== "") return { text, model: config.model, finishReason: finishReason(json) };

		const truncated = finishReason(json) === "length";
		if (truncated && effort && effort !== "low") reasoningDowngraded.add(config);
		lastError = truncated
			? `model spent the whole ${request.maxTokens}+${effort ? REASONING_BUDGET : 0} token budget on reasoning (effort ${effort})`
			: `model returned empty content (effort ${effort ?? "default"})`;
	}

	throw new ProviderError({
		kind: "bad_reply",
		provider,
		capability: "chat",
		message: lastError,
		detail: `stage ${label}`,
	});
}

/** The chat capability as an adapter object. */
export function openAiChat(provider: string): ChatProvider {
	return {
		kind: "chat",
		id: provider,
		complete: (request, config) => chatComplete(request, config, provider),
	};
}

const PAGE_PROMPT = `This is one page of a lecture document. Return its text as markdown.

Rules:
- Keep the reading order: heading, body, bullet lists, code blocks, table rows.
- Keep technical notation exactly: O(n log n), O(1), O(N²), a[i], x -> y.
- Reconstruct a diagram as a short list of its boxes and arrows ("inheritance -> subclass").
- Do not summarise, translate, or add commentary. If the page has no text, return exactly: NO_TEXT.`;

/** Strips the fence a model sometimes wraps around a markdown answer. */
export function stripMarkdownFence(raw: string): string {
	const fenced = /```(?:markdown|md)?\s*([\s\S]*?)```/.exec(raw);
	return (fenced ? fenced[1]! : raw).trim();
}

/**
 * The document capability, implemented with a vision-capable chat model.
 *
 * The reader prompt is fixed here rather than in `prompt.ts`: it is part of the adapter contract
 * ("page pixels in, text out"), not part of the extraction prompt versioning. A future OCR service
 * implements `readPage` directly and never sees this string.
 */
export function visionReader(provider: string, options: { effort?: ReasoningEffort } = {}): DocumentProvider {
	return {
		kind: "document",
		id: provider,
		async readPage(page: PageImage, config: ProviderCredentials, call = {}): Promise<string> {
			const reply = await chatComplete(
				{
					messages: [
						{
							role: "user",
							content: [
								{ type: "text", text: PAGE_PROMPT },
								{ type: "image", data: page.png, mimeType: page.mimeType ?? "image/png" },
							],
						},
					],
					maxTokens: 2_500,
					temperature: 0,
					effort: options.effort,
					signal: call.signal,
					tracer: call.tracer,
					label: call.label ?? `page:${page.number}`,
				},
				config,
				provider,
			);
			const text = stripMarkdownFence(reply.text);
			return text === "NO_TEXT" ? "" : text;
		},
	};
}

/**
 * Provider contract — the ports of the API's clean architecture.
 *
 * Every third-party dependency the product needs is a capability. Domain code (the drafting pipeline,
 * the ingest routes) depends only on the interfaces below; adapters in `providers/adapters/`
 * implement them; `providers/registry.ts` reads the environment and hands out the adapters.
 * Changing vendor = one adapter file + one registry entry, never an edit to a route or a prompt.
 *
 * Rules every adapter keeps:
 *  - A call returns a parsed value or throws a `ProviderError`. No half-filled results.
 *  - Auth, rate limits and timeouts are classified once (here, in `ProviderError`), so a route maps
 *    them to a status code without knowing the vendor's error envelope.
 *  - Vendor JSON enters as `unknown` and is narrowed in the adapter; nothing is asserted blindly.
 */

import type { Tracer } from "@/lib/trace.ts";

/** What a provider can do, as distinct interfaces rather than one wide one. */
export type Capability = "chat" | "transcribe" | "document";

export type ReasoningEffort = "none" | "low" | "medium" | "high" | "xhigh" | "max";

/** The message content we actually send: text, and images for vision reads. */
export type ContentPart =
	| { type: "text"; text: string }
	| { type: "image"; data: Uint8Array; mimeType: string };

export type ChatMessage = { role: "user" | "assistant"; content: string | ContentPart[] };

export type CallOptions = {
	/** Caller-owned deadline. Adapters never impose a second one. */
	signal?: AbortSignal;
	tracer?: Tracer;
	/** Where this call lives in a trace, e.g. "concepts" or "page:3". */
	label?: string;
};

export type ChatRequest = CallOptions & {
	messages: ChatMessage[];
	/** Completion budget for the answer itself (reasoning is added by the adapter). */
	maxTokens: number;
	temperature?: number;
	effort?: ReasoningEffort;
};

export type ChatReply = {
	/** Concatenated text parts of the first choice; "" when the model only reasoned. */
	text: string;
	model: string;
	finishReason: string | null;
};

/** Failures that make a vision read unusable without being an outage. */
export type ChatProvider = {
	readonly kind: "chat";
	readonly id: string;
	complete: (request: ChatRequest, config: ProviderCredentials) => Promise<ChatReply>;
};

export type TranscribeRequest = CallOptions & {
	data: Uint8Array;
	/** MIME type of `data` as received; the adapter does not re-encode audio. */
	mimeType: string;
	filename: string;
	/** BCP-47 primary subtag ("id", "en") or "auto". */
	language?: string;
};

export type TranscriptSegment = { text: string; startMs?: number; endMs?: number };

export type Transcript = {
	text: string;
	/** Detected language, or null when the provider does not report one. */
	language: string | null;
	segments: TranscriptSegment[];
	/** Audio length in seconds, when the provider reports it (billing is per second). */
	durationSec: number | null;
	model: string;
};

export type TranscribeProvider = {
	readonly kind: "transcribe";
	readonly id: string;
	transcribe: (request: TranscribeRequest, config: ProviderCredentials) => Promise<Transcript>;
};

/**
 * One picture as its reader hands it over: the bytes, its place in the document, and its type.
 *
 * A PDF page is rendered to PNG by the PDF reader. An uploaded photo keeps its own format (`png`,
 * `jpeg`, `webp`, `gif`), because re-encoding a phone photo to PNG would multiply its size; the
 * adapter sends it under the declared type.
 */
export type PageImage = { png: Uint8Array; width: number; height: number; number: number; mimeType?: string };

/**
 * Reads the text of one rendered page. This is the vision capability: the PDF reader owns the
 * document format (parsing, text layer, rendering) and calls this only when a page has no text
 * layer. The contract is the same as a chat completion, so a vision-capable chat adapter satisfies
 * it through `visionReader()`, and an OCR service can implement it directly.
 */
export type DocumentProvider = {
	readonly kind: "document";
	readonly id: string;
	readPage: (page: PageImage, config: ProviderCredentials, options?: CallOptions) => Promise<string>;
};

export type ProviderCredentials = {
	/** Raw env of the adapter, already validated by the registry. */
	env: NodeJS.ProcessEnv;
	baseUrl: string;
	apiKey: string;
	model: string;
	/**
	 * Vendor-required top-level body fields, resolved by the registry's composition root.
	 *
	 * Kept generic on purpose: an adapter for "any OpenAI-compatible vendor" must not know which
	 * vendor it is talking to. The registry decides (for example, Mistral's billing metadata) and
	 * the adapter only merges the fields into the request body.
	 */
	bodyExtras?: Record<string, unknown>;
};

/**
 * The unit the registry hands out: one adapter id with the capabilities it serves and the models
 * that make those capabilities available. `chat` and `vision` usually come from the same adapter;
 * transcribe and document may come from different ones.
 */
export type Provider = {
	readonly kind: Capability;
	readonly id: string;
};

/* ---------------------------------------------------------------------------------------------
 * Errors
 * -------------------------------------------------------------------------------------------*/

export type ProviderErrorKind =
	/** No key/base URL for this capability: the operator has to act, not the user. */
	| "not_configured"
	/** Key rejected or forbidden. */
	| "auth"
	/** 429 after retries. */
	| "rate_limited"
	/** The call hit its deadline. */
	| "timeout"
	/** The provider refused the input (bad file, unreadable document, over a limit). */
	| "rejected"
	/** 5xx or a dead connection. */
	| "unavailable"
	/** The provider answered, but not with something the contract allows. */
	| "bad_reply";

export class ProviderError extends Error {
	override readonly name = "ProviderError";
	readonly kind: ProviderErrorKind;
	readonly provider: string;
	readonly capability: Capability;
	readonly status?: number;
	/** The provider's own words, for the server log; never shown to a learner as-is. */
	readonly detail?: string;

	constructor(input: {
		kind: ProviderErrorKind;
		provider: string;
		capability: Capability;
		message: string;
		status?: number;
		detail?: string;
		cause?: unknown;
	}) {
		super(input.message);
		if (input.cause !== undefined) this.cause = input.cause;
		this.kind = input.kind;
		this.provider = input.provider;
		this.capability = input.capability;
		this.status = input.status;
		this.detail = input.detail;
	}
}

export const isProviderError = (value: unknown): value is ProviderError => value instanceof ProviderError;

/** A signal that fired, or a fetch that died for timing reasons. */
export function isTimeoutLike(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	return error.name === "TimeoutError" || error.name === "AbortError" || error.name === "AbortSignalTimeoutError";
}

/**
 * A status worth retrying: capacity (429) and upstream faults (5xx). A 4xx says the request or
 * the credential is wrong, and sending it again only spends the deadline.
 */
export function retryableStatus(status: number): boolean {
	return status === 429 || status >= 500;
}

/** The status this failure maps to on our own API. Everything unexpected is a 502. */
export function httpStatusFor(error: unknown): number {
	if (!isProviderError(error)) return 502;
	switch (error.kind) {
		case "not_configured":
			return 503;
		case "rate_limited":
			return 429;
		case "timeout":
			return 504;
		case "auth":
		case "rejected":
		case "unavailable":
		case "bad_reply":
			return 502;
	}
}

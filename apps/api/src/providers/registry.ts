/**
 * The provider registry: the composition root of the API's provider layer.
 *
 * Every capability is resolved here from the environment, and nowhere else. Routes and the drafting
 * pipeline ask for a capability (`chat`, `transcribe`, `document`) and receive a bound adapter plus
 * its credentials, or a `ProviderError("not_configured")` that a route turns into an honest 503.
 *
 * Adding a provider = write the adapter in `providers/adapters/`, add one entry to `ADAPTERS`, and
 * name it in the env var for its capability. No route, prompt, or pipeline file changes.
 *
 * Environment shape:
 *   LLM_PROVIDER=<adapter id>     chat + vision    LLM_API_KEY / LLM_BASE_URL / LLM_MODEL
 *   ASR_PROVIDER=<adapter id>     transcription    ASR_API_KEY / ASR_BASE_URL / ASR_MODEL
 *   DOC_PROVIDER=<adapter id>     page reading     DOC_MODEL / DOC_EFFORT
 *
 * A specialist adapter with no key of its own inherits the chat adapter's key and base URL when it
 * is the same vendor, so one Mistral key drives chat, vision and transcription.
 */

import type { LlmConfig } from "@/lib/llm.ts";
import { mistralTranscribe } from "@/providers/adapters/mistral-transcribe.ts";
import { openAiChat, visionReader } from "@/providers/adapters/openai-compatible.ts";
import {
	type Capability,
	type ChatProvider,
	type DocumentProvider,
	type ProviderCredentials,
	ProviderError,
	type ReasoningEffort,
	type TranscribeProvider,
} from "@/providers/contract.ts";
import { mistralBillingFields } from "@/providers/mistral-billing.ts";

/** One adapter id, its capabilities, and the defaults it needs. */
export type AdapterDefinition = {
	/** Stable id used in env values and in /health. */
	id: string;
	label: string;
	/** The vendor's wire format; decides which adapter factory serves it. */
	wire: "openai-compatible" | "mistral";
	/** Default base URL when no env var supplies one. */
	defaultBaseUrl?: string;
	/** Default model per capability the adapter serves; a missing one means "cannot serve it". */
	models: { chat?: string; transcribe?: string; document?: string };
};

export const ADAPTERS: AdapterDefinition[] = [
	{
		// One adapter for every vendor that speaks the OpenAI wire format, which includes Mistral.
		// Its default models are Mistral's because that is what this deployment runs; a different
		// vendor is selected with LLM_BASE_URL + LLM_MODEL, not with a second adapter.
		id: "openai-compatible",
		label: "OpenAI-compatible",
		wire: "openai-compatible",
		defaultBaseUrl: "https://api.mistral.ai/v1",
		models: {
			chat: "deepseek-v4-1-flash-1017",
			transcribe: "voxtral-mini-transcribe-3-0",
			document: "deepseek-v4-1-flash-1017",
		},
	},
	{
		// An OCR/vision service that is not an OpenAI-compatible chat endpoint would live here.
		// Kept as an example entry the registry already understands; unused until REs.
		id: "mistral",
		label: "Mistral (native)",
		wire: "mistral",
		defaultBaseUrl: "https://api.mistral.ai/v1",
		models: { transcribe: "voxtral-mini-transcribe-3-0" },
	},
];

export const adapterById = (id: string): AdapterDefinition | undefined => ADAPTERS.find((adapter) => adapter.id === id);

/** The adapter used when nothing is configured: it serves all three capabilities on one key. */
const DEFAULT_ADAPTER = "openai-compatible";

/** The env names each capability reads. One table, so the three resolvers cannot drift. */
const ENV_NAMES = {
	chat: { provider: "LLM_PROVIDER", key: "LLM_API_KEY", base: "LLM_BASE_URL", model: "LLM_MODEL" },
	transcribe: { provider: "ASR_PROVIDER", key: "ASR_API_KEY", base: "ASR_BASE_URL", model: "ASR_MODEL" },
	document: { provider: "DOC_PROVIDER", key: null, base: null, model: "DOC_MODEL" },
} as const satisfies Record<Capability, { provider: string; key: string | null; base: string | null; model: string }>;

/** Conventional vendor key accepted in place of LLM_API_KEY. */
const CHAT_KEY_ALIAS = "MISTRAL_API_KEY";

const isEffort = (value: string): value is ReasoningEffort =>
	["none", "low", "medium", "high", "xhigh", "max"].includes(value);

export function effortFromEnv(env: NodeJS.ProcessEnv, name: string, fallback?: ReasoningEffort): ReasoningEffort | undefined {
	const raw = env[name]?.trim().toLowerCase();
	if (!raw) return fallback;
	return isEffort(raw) ? raw : fallback;
}

/** The adapter id that serves a capability: the env var, else the default that can serve it. */
function adapterFor(capability: Capability, env: NodeJS.ProcessEnv): AdapterDefinition | null {
	const names = ENV_NAMES[capability];
	const named = env[names.provider]?.trim();
	const adapter = adapterById(named && named !== "" ? named : DEFAULT_ADAPTER);
	if (!adapter) return null;
	const model = adapter.models[capability];
	return model ? adapter : null;
}

const adapterList = (capability: Capability) =>
	ADAPTERS.filter((adapter) => adapter.models[capability])
		.map((adapter) => adapter.id)
		.join(", ");

function notConfigured(capability: Capability, detail: string): ProviderError {
	return new ProviderError({
		kind: "not_configured",
		provider: "none",
		capability,
		message: `${capability} is not configured on this server`,
		detail,
	});
}

/**
 * Credentials for one capability: its own env vars, else the chat adapter's when it is the same
 * vendor (one key for the whole Mistral stack), else the adapter's public default base URL.
 */
function credentials(adapter: AdapterDefinition, capability: Capability, env: NodeJS.ProcessEnv) {
	const names = ENV_NAMES[capability];
	const chat = ENV_NAMES.chat;
	const ownKey = names.key ? env[names.key]?.trim() ?? "" : "";
	const ownBase = names.base ? env[names.base]?.trim() ?? "" : "";
	// chat/both-vendor inheritance: the chat adapter's key and base URL, when the chat adapter is
	// this same vendor (or chat is the default and this is a specialist Mistral capability).
	const sameVendor = adapterById(env[chat.provider]?.trim() || DEFAULT_ADAPTER)?.id === adapter.id;
	// `MISTRAL_API_KEY` is accepted as a conventional alias of LLM_API_KEY: one key mints for every
	// capability, and operators already have it exported for other tools.
	const sharedKey = sameVendor ? env[chat.key]?.trim() || env[CHAT_KEY_ALIAS]?.trim() || "" : "";
	const sharedBase = sameVendor ? env[chat.base]?.trim() ?? "" : "";
	return {
		apiKey: ownKey || sharedKey,
		baseUrl: ownBase || sharedBase || adapter.defaultBaseUrl || "",
	};
}

export type ChatBinding = { provider: string; config: ProviderCredentials; chat: ChatProvider };
export type TranscribeBinding = { provider: string; config: ProviderCredentials; transcribe: TranscribeProvider };
export type DocumentBinding = { provider: string; config: ProviderCredentials; document: DocumentProvider };

/** Chat (and therefore vision) for the drafting pipeline. */
export function chatBinding(env: NodeJS.ProcessEnv = process.env): ChatBinding | ProviderError {
	const adapter = adapterFor("chat", env);
	if (!adapter) return notConfigured("chat", `LLM_PROVIDER must name one of: ${adapterList("chat")}`);
	const creds = credentials(adapter, "chat", env);
	if (!creds.apiKey) return notConfigured("chat", `LLM_API_KEY is not set (it is read from LLM_API_KEY or ${CHAT_KEY_ALIAS})`);
	if (!creds.baseUrl) return notConfigured("chat", `${ENV_NAMES.chat.base} is required for adapter ${adapter.id}`);
	const config: ProviderCredentials = {
		env,
		baseUrl: creds.baseUrl,
		apiKey: creds.apiKey,
		model: env[ENV_NAMES.chat.model]?.trim() || adapter.models.chat!,
		// Vendor policy belongs here, at the composition root: the adapter and the drafting client
		// only merge whatever this resolved.
		bodyExtras: mistralBillingFields(creds.baseUrl, env),
	};
	return { provider: adapter.id, config, chat: openAiChat(adapter.id) };
}

/** Speech to text, for the audio ingest route. */
export function transcribeBinding(env: NodeJS.ProcessEnv = process.env): TranscribeBinding | ProviderError {
	const adapter = adapterFor("transcribe", env);
	if (!adapter) return notConfigured("transcribe", `ASR_PROVIDER must name one of: ${adapterList("transcribe")}`);
	const creds = credentials(adapter, "transcribe", env);
	if (!creds.apiKey) return notConfigured("transcribe", "ASR_API_KEY is not set (LLM_API_KEY of the same vendor also works)");
	if (!creds.baseUrl) return notConfigured("transcribe", `${ENV_NAMES.transcribe.base} is required for adapter ${adapter.id}`);
	const config: ProviderCredentials = {
		env,
		baseUrl: creds.baseUrl,
		apiKey: creds.apiKey,
		model: env[ENV_NAMES.transcribe.model]?.trim() || adapter.models.transcribe!,
	};
	return { provider: adapter.id, config, transcribe: mistralTranscribe(adapter.id, adapter.defaultBaseUrl) };
}

/** Page reading: the vision chat model of the chat adapter, or a future OCR adapter. */
export function documentBinding(env: NodeJS.ProcessEnv = process.env): DocumentBinding | ProviderError {
	const adapter = adapterFor("document", env);
	if (!adapter) return notConfigured("document", `DOC_PROVIDER must name one of: ${adapterList("document")}`);
	const chat = chatBinding(env);
	if (chat instanceof ProviderError) return notConfigured("document", chat.detail ?? "chat credentials are not set");
	const config: ProviderCredentials = {
		env,
		baseUrl: chat.config.baseUrl,
		apiKey: chat.config.apiKey,
		model: env[ENV_NAMES.document.model]?.trim() || adapter.models.document!,
		bodyExtras: chat.config.bodyExtras,
	};
	return { provider: adapter.id, config, document: visionReader(adapter.id, { effort: effortFromEnv(env, "DOC_EFFORT", "low") }) };
}

/**
 * Which capabilities this process can serve right now, for `/health`. A missing capability reports
 * its reason instead of failing the whole health check.
 */
export function providerStatus(env: NodeJS.ProcessEnv = process.env) {
	const describe = (binding: { provider: string; config: ProviderCredentials } | ProviderError) =>
		binding instanceof ProviderError
			? { available: false as const, provider: null, model: null, reason: binding.detail ?? binding.message }
			: { available: true as const, provider: binding.provider, model: binding.config.model, reason: null };
	return {
		chat: describe(chatBinding(env)),
		transcribe: describe(transcribeBinding(env)),
		document: describe(documentBinding(env)),
	};
}

/**
 * The composition root for the extraction pipeline's chat client.
 *
 * It used to live in `lib/llm.ts`, which left the drafting client reading credentials and later
 * knowing about a specific vendor's billing field. Resolving it here keeps the vendor knowledge in
 * one layer: the client receives credentials and generic `bodyExtras`, nothing Mistral-specific.
 *
 * Defaults are unchanged (InferHub) so existing deployments behave the same; the registry's own
 * adapter defaults (Mistral) apply to the capabilities resolved through `chatBinding`.
 */
export function draftingConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig | null {
	const names = ENV_NAMES.chat;
	// `MISTRAL_API_KEY` is the conventional alias every other capability already accepts. Drafting
	// read only LLM_API_KEY once, so one Mistral key configured transcription and left the build
	// answering 503 — the same deployment, two answers.
	const apiKey = env[names.key]?.trim() || env[CHAT_KEY_ALIAS]?.trim();
	if (!apiKey) return null;

	const baseUrl = env[names.base]?.trim() || "https://api.inferhub.dev/v1";
	const effort = env.LLM_REASONING_EFFORT?.trim().toLowerCase();
	const jsonEffort = (env.LLM_JSON_EFFORT ?? "low").trim().toLowerCase();

	return {
		baseUrl,
		apiKey,
		// Reasoning models spend the completion budget on thinking, so chatJson reserves an
		// allowance per effort; the effort itself comes from the env.
		model: env[names.model]?.trim() || "cb/deepseek-v4.1-flash",
		reasoningEffort: effort && isEffort(effort) ? effort : undefined,
		jsonEffort: isEffort(jsonEffort) ? jsonEffort : "low",
		bodyExtras: mistralBillingFields(baseUrl, env),
	};
}

import { describe, expect, test } from "bun:test";
import { httpStatusFor, type ProviderError, ProviderError as ProviderFailure, retryableStatus } from "@/providers/contract.ts";
import { chatBinding, documentBinding, draftingConfigFromEnv, providerStatus, transcribeBinding } from "@/providers/registry.ts";
import { chatBody, nearestEffort, supportedEfforts } from "@/providers/adapters/openai-compatible.ts";
import { mistralBillingFields } from "@/providers/mistral-billing.ts";

const fail = (e: unknown): ProviderError => e as ProviderError;

const MISTRAL_ENV = {
	LLM_PROVIDER: "openai-compatible",
	LLM_API_KEY: "test-key",
	LLM_BASE_URL: "https://api.mistral.ai/v1",
	LLM_MODEL: "deepseek-v4-1-flash-1017",
} as const;

describe("registry: one adapter serves every capability", () => {
	test("chat resolves from the LLM_* env", () => {
		const binding = chatBinding({ ...MISTRAL_ENV });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.provider).toBe("openai-compatible");
		expect(binding.config.model).toBe("deepseek-v4-1-flash-1017");
		expect(binding.config.baseUrl).toBe("https://api.mistral.ai/v1");
	});

	test("transcription inherits the chat key of the same vendor", () => {
		const binding = transcribeBinding({ ...MISTRAL_ENV });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.apiKey).toBe("test-key");
		expect(binding.config.model).toBe("voxtral-mini-transcribe-3-0");
	});

	test("ASR_* overrides the inherited credentials", () => {
		const binding = transcribeBinding({ ...MISTRAL_ENV, ASR_API_KEY: "asr-key", ASR_MODEL: "custom-asr" });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.apiKey).toBe("asr-key");
		expect(binding.config.model).toBe("custom-asr");
	});

	test("MISTRAL_API_KEY works as the key alias, with no LLM_API_KEY", () => {
		const binding = chatBinding({
			LLM_PROVIDER: "openai-compatible",
			MISTRAL_API_KEY: "alias-key",
			LLM_BASE_URL: "https://api.mistral.ai/v1",
		});
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.apiKey).toBe("alias-key");
	});

	test("no key is a not_configured error, never a crash", () => {
		const binding = chatBinding({ LLM_PROVIDER: "openai-compatible" });
		expect(binding).toBeInstanceOf(ProviderFailure);
		expect(fail(binding).kind).toBe("not_configured");
		expect(httpStatusFor(binding)).toBe(503);
	});

	test("an unknown adapter id is reported, not silently replaced", () => {
		const binding = chatBinding({ ...MISTRAL_ENV, LLM_PROVIDER: "nope" });
		expect(binding).toBeInstanceOf(ProviderFailure);
		expect(fail(binding).detail).toContain("openai-compatible");
	});

	test("document reading uses the chat credential with its own model", () => {
		const binding = documentBinding({ ...MISTRAL_ENV, DOC_MODEL: "vision-x" });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.model).toBe("vision-x");
		expect(binding.config.apiKey).toBe("test-key");
	});

	test("status reports each capability separately", () => {
		const status = providerStatus({ ...MISTRAL_ENV });
		expect(status.chat.available).toBe(true);
		expect(status.transcribe.available).toBe(true);
		expect(status.document.available).toBe(true);

		const missing = providerStatus({ LLM_PROVIDER: "openai-compatible" });
		expect(missing.chat.available).toBe(false);
		expect(missing.chat.reason).toContain("LLM_API_KEY");
	});
});

describe("provider errors map to HTTP statuses", () => {
	test("each failure kind has the status a learner can act on", () => {
		const status = (kind: ProviderError["kind"]) =>
			httpStatusFor(new ProviderFailure({ kind, provider: "p", capability: "chat", message: "m" }));
		expect(status("not_configured")).toBe(503);
		expect(status("rate_limited")).toBe(429);
		expect(status("timeout")).toBe(504);
		expect(status("auth")).toBe(502);
		expect(status("rejected")).toBe(502);
		expect(status("unavailable")).toBe(502);
		expect(status("bad_reply")).toBe(502);
	});

	test("an ordinary Error is a 502, not a crash", () => {
		expect(httpStatusFor(new Error("boom"))).toBe(502);
	});
});

describe("reasoning effort is negotiated with the provider", () => {
	// The exact rejection the configured Mistral chat model returns (probed live 2026-11-30).
	const REJECTION =
		"reasoning_effort low is not supported for this model, supported values: [<ReasoningEffort.high: 'high'>, <ReasoningEffort.none: 'none'>]";

	test("the accepted values are read out of the provider's own error", () => {
		expect(supportedEfforts(REJECTION)).toEqual(["high", "none"]);
	});

	test("an unrelated error is not mistaken for an effort rejection", () => {
		expect(supportedEfforts("Audio input could not be decoded.")).toBeNull();
	});

	test("the nearest accepted effort is chosen, preferring a lower one", () => {
		expect(nearestEffort("low", ["high", "none"])).toBe("none");
		expect(nearestEffort("max", ["low", "high"])).toBe("high");
		expect(nearestEffort("none", ["medium", "high"])).toBe("medium");
	});
});

describe("Mistral bills by the request body, not by the key", () => {
	test("a chat call to api.mistral.ai carries the Vibe allowance field", () => {
		expect(mistralBillingFields("https://api.mistral.ai/v1", {})).toEqual({
			metadata: { call_source: "vibe_code" },
		});
	});

	test("another OpenAI-compatible gateway is left alone", () => {
		expect(mistralBillingFields("https://api.inferhub.dev/v1", {})).toEqual({});
		expect(mistralBillingFields("https://api.deepseek.com/v1", {})).toEqual({});
	});

	test("an explicit opt-out keeps pay-as-you-go API-budget billing", () => {
		expect(mistralBillingFields("https://api.mistral.ai/v1", { MISTRAL_VIBE_BILLING: "off" })).toEqual({});
		expect(mistralBillingFields("https://api.mistral.ai/v1", { MISTRAL_VIBE_BILLING: " OFF " })).toEqual({});
	});

	test("an unparseable or plain-HTTP base URL is not treated as Mistral", () => {
		expect(mistralBillingFields("not a url", {})).toEqual({});
		expect(mistralBillingFields("http://api.mistral.ai/v1", {})).toEqual({});
	});

	test("the registry resolves the field, and the generic body builder only merges it", () => {
		const binding = chatBinding({ ...MISTRAL_ENV });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.bodyExtras).toEqual({ metadata: { call_source: "vibe_code" } });

		const gateway = chatBinding({ ...MISTRAL_ENV, LLM_BASE_URL: "https://api.inferhub.dev/v1" });
		if (gateway instanceof ProviderFailure) throw gateway;
		expect(gateway.config.bodyExtras).toEqual({});

		const body = chatBody(
			{ messages: [{ role: "user", content: "hi" }], maxTokens: 10 },
			binding.config,
			undefined,
		);
		expect(body.metadata).toEqual({ call_source: "vibe_code" });
		expect(body.reasoning_effort).toBeUndefined();
		expect(body.max_tokens).toBe(10);

		const bare = chatBody(
			{ messages: [{ role: "user", content: "hi" }], maxTokens: 10 },
			{ ...binding.config, baseUrl: "https://api.inferhub.dev/v1", bodyExtras: {} },
			"low",
		);
		expect(bare.metadata).toBeUndefined();
		expect(bare.reasoning_effort).toBe("low");
	});

	test("document reading inherits the chat binding's body extras", () => {
		const binding = documentBinding({ ...MISTRAL_ENV });
		if (binding instanceof ProviderFailure) throw binding;
		expect(binding.config.bodyExtras).toEqual({ metadata: { call_source: "vibe_code" } });
	});
});

describe("the registry is the composition root for the drafting client", () => {
	test("a Mistral deployment gets credentials, defaults and body extras in one place", () => {
		const cfg = draftingConfigFromEnv({ ...MISTRAL_ENV });
		if (!cfg) throw new Error("config was null");
		expect(cfg.model).toBe("deepseek-v4-1-flash-1017");
		expect(cfg.baseUrl).toBe("https://api.mistral.ai/v1");
		expect(cfg.jsonEffort).toBe("low");
		expect(cfg.bodyExtras).toEqual({ metadata: { call_source: "vibe_code" } });
	});

	test("MISTRAL_API_KEY is accepted as the drafting key alias", () => {
		const cfg = draftingConfigFromEnv({
			MISTRAL_API_KEY: "alias-key",
			LLM_BASE_URL: "https://api.mistral.ai/v1",
		});
		if (!cfg) throw new Error("config was null");
		expect(cfg.apiKey).toBe("alias-key");
	});

	test("a gateway gets no vendor field, and no key is not configured", () => {
		const cfg = draftingConfigFromEnv({ ...MISTRAL_ENV, LLM_BASE_URL: "https://api.inferhub.dev/v1" });
		if (!cfg) throw new Error("config was null");
		expect(cfg.bodyExtras).toEqual({});

		expect(draftingConfigFromEnv({})).toBeNull();
	});
});

describe("retry policy", () => {
	test("capacity and upstream faults are retried", () => {
		expect(retryableStatus(429)).toBe(true);
		expect(retryableStatus(500)).toBe(true);
		expect(retryableStatus(502)).toBe(true);
		expect(retryableStatus(503)).toBe(true);
	});

	test("auth, billing and request errors are final", () => {
		expect(retryableStatus(400)).toBe(false);
		expect(retryableStatus(401)).toBe(false);
		expect(retryableStatus(402)).toBe(false);
		expect(retryableStatus(403)).toBe(false);
		expect(retryableStatus(404)).toBe(false);
	});
});

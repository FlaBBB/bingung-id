import { describe, expect, test } from "bun:test";
import { httpStatusFor, type ProviderError, ProviderError as ProviderFailure } from "@/providers/contract.ts";
import { chatBinding, documentBinding, providerStatus, transcribeBinding } from "@/providers/registry.ts";
import { nearestEffort, supportedEfforts } from "@/providers/adapters/openai-compatible.ts";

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

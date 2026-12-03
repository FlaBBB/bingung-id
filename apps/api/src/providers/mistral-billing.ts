/**
 * Mistral routes billing by the request body, not by the credential.
 *
 * A key minted through Mistral Vibe (`omp login mistral`, PKCE) is a plain API key, and a plain
 * API key is charged to the workspace API budget. With that budget spent the platform answers
 * `402 billing_api_budget_exhausted` while the Vibe Code allowance sits untouched. The request
 * field `metadata.call_source` is what moves the charge; verified live on 2026-12-03 against
 * `POST https://api.mistral.ai/v1/chat/completions` with one key and one body:
 *
 *   no metadata                              -> 402 billing_api_budget_exhausted (api 100%)
 *   metadata: { call_source: "vibe_code" }   -> 200, only `vibe_budget` rises
 *
 * The field is added only for Mistral's own chat endpoint: other OpenAI-compatible gateways are
 * under no obligation to accept an unknown top-level key. An operator holding a normal
 * pay-as-you-go key (no Vibe plan) can set `MISTRAL_VIBE_BILLING=off` to keep API-budget billing.
 *
 * Not covered: `POST /v1/audio/transcriptions`. A multipart `metadata` field was ignored and the
 * call still answered 402 on 2026-12-03, so transcription remains API-budget billed.
 */

/** The only host this app talks to when it means "Mistral". */
const MISTRAL_HOST = "api.mistral.ai";

/** True for `https://api.mistral.ai/v1` (and any path under it), false for gateways. */
export function isMistralApi(baseUrl: string): boolean {
	try {
		const url = new URL(baseUrl);
		return url.protocol === "https:" && url.hostname.toLowerCase() === MISTRAL_HOST;
	} catch {
		return false;
	}
}

/**
 * The body fields a Mistral chat request needs so a Vibe-minted key bills the Vibe allowance.
 *
 * Returns `{}` for every other vendor, so a caller can spread it into any chat body without
 * branching. The registry resolves it once per binding; `env` is passed in rather than read from
 * `process.env` so the composition root stays the only place that reads the environment.
 */
export function mistralBillingFields(baseUrl: string, env: NodeJS.ProcessEnv): Record<string, unknown> {
	if (!isMistralApi(baseUrl)) return {};
	const flag = (env.MISTRAL_VIBE_BILLING ?? "").trim().toLowerCase();
	if (flag === "off" || flag === "0" || flag === "false") return {};
	return { metadata: { call_source: "vibe_code" } };
}

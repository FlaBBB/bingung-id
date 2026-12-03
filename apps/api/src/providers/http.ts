/**
 * Outbound HTTP for provider adapters: one place that classifies failures.
 *
 * A vendor answer becomes a `ProviderError` with a kind the route layer can act on. Retries are
 * limited to capacity errors (429) and upstream faults (5xx), honour Retry-After, and never exceed
 * the caller's signal. A 4xx is final: the request or the credential is wrong.
 */

import { ProviderError, retryableStatus, type Capability, type ProviderErrorKind } from "@/providers/contract.ts";

export const CAPACITY_BACKOFF_MS = [3_000, 8_000, 15_000];

/** Sleeps `ms`, rejecting early with the signal's reason. */
export function pause(ms: number, signal?: AbortSignal): Promise<void> {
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

/** Reads a human explanation out of the three envelopes vendors use. */
export function errorText(body: unknown): string {
	if (typeof body === "string") return body.slice(0, 400);
	if (body && typeof body === "object") {
		const record = body as Record<string, unknown>;
		if (typeof record.detail === "string") return record.detail.slice(0, 400);
		const error = record.error;
		if (typeof error === "string") return error.slice(0, 400);
		if (error && typeof error === "object") {
			const message = (error as Record<string, unknown>).message;
			if (typeof message === "string") return message.slice(0, 400);
		}
		const message = record.message;
		if (typeof message === "string") return message.slice(0, 400);
	}
	return "";
}

/** Maps an HTTP status to the failure it represents. */
export function kindForStatus(status: number): ProviderErrorKind {
	if (status === 401 || status === 403) return "auth";
	if (status === 429) return "rate_limited";
	if (status === 408) return "timeout";
	// 400/413/415/422 are about the file or the request, not about us being broken.
	if (status === 400 || status === 413 || status === 415 || status === 422) return "rejected";
	return "unavailable";
}

export type PostOptions = {
	provider: string;
	capability: Capability;
	url: string;
	/** JSON body, or null for a raw `body`. */
	json?: unknown;
	/** Multipart bodies and other pre-encoded payloads. */
	body?: RequestInit["body"];
	headers?: Record<string, string>;
	signal?: AbortSignal;
};

/**
 * POSTs and returns the parsed JSON body. Capacity errors are retried; every other failure is a
 * typed throw. A body that is not JSON is a `bad_reply` (the provider answered, just not usefully).
 */
export async function postJson(options: PostOptions): Promise<unknown> {
	const { provider, capability, url, signal } = options;
	const headers: Record<string, string> = { ...options.headers };
	let body: RequestInit["body"];
	if (options.json !== undefined) {
		headers["Content-Type"] = "application/json";
		body = JSON.stringify(options.json);
	} else {
		body = options.body ?? "";
	}

	for (let attempt = 0; ; attempt += 1) {
		let res: Response;
		try {
			res = await fetch(url, { method: "POST", headers, body, signal });
		} catch (error) {
			const aborted = signal?.aborted === true;
			const timedOut = aborted || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"));
			throw new ProviderError({
				kind: timedOut ? "timeout" : "unavailable",
				provider,
				capability,
				message: timedOut ? `${provider} did not answer before the deadline` : `${provider} could not be reached`,
				detail: error instanceof Error ? error.message : String(error),
				cause: error,
			});
		}

		const busy = retryableStatus(res.status);
		if (busy && attempt < CAPACITY_BACKOFF_MS.length) {
			await res.body?.cancel();
			const retryAfter = Number(res.headers.get("retry-after")) * 1000;
			await pause(Math.max(CAPACITY_BACKOFF_MS[attempt]!, Number.isFinite(retryAfter) ? retryAfter : 0), signal);
			continue;
		}

		const text = await res.text().catch(() => "");
		let parsed: unknown = null;
		if (text !== "") {
			try {
				parsed = JSON.parse(text);
			} catch {
				parsed = text;
			}
		}
		if (!res.ok) {
			throw new ProviderError({
				kind: kindForStatus(res.status),
				provider,
				capability,
				status: res.status,
				message: `${provider} answered ${res.status}`,
				detail: errorText(parsed),
			});
		}
		if (parsed === null) {
			throw new ProviderError({
				kind: "bad_reply",
				provider,
				capability,
				status: res.status,
				message: `${provider} returned an empty body`,
			});
		}
		return parsed;
	}
}

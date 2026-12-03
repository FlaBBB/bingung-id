/**
 * Mistral speech-to-text adapter (Voxtral Mini Transcribe 3.0).
 *
 * Wire format verified against `POST https://api.mistral.ai/v1/audio/transcriptions` on 2026-11-30:
 *   multipart/form-data: file=<audio>, model=voxtral-mini-transcribe-3-0[, language=<bcp47>]
 *   -> 200 {"model":"voxtral-mini-transcribe-3-0","text":"…","language":null,
 *           "segments":[{"text":"…","start":0.0,"end":3.2}],
 *           "usage":{"prompt_audio_seconds":3.0,…}}
 *   -> 400 {"object":"error","message":"Audio input could not be decoded. ","type":"invalid_request_file"}
 *
 * The base URL is shared with the chat adapter (both live on `api.mistral.ai/v1`), so a proxy that
 * exposes both under one prefix keeps working.
 */

import { postJson } from "@/providers/http.ts";
import {
	type ProviderCredentials,
	ProviderError,
	type TranscribeProvider,
	type TranscribeRequest,
	type Transcript,
	type TranscriptSegment,
} from "@/providers/contract.ts";

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function number(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Narrow the transcription reply without asserting its shape. */
export function parseTranscriptBody(value: unknown, model: string): Transcript {
	if (!value || typeof value !== "object") throw new Error("reply is not an object");
	const body = value as { text?: unknown; language?: unknown; segments?: unknown; usage?: unknown };
	if (typeof body.text !== "string") throw new Error("reply has no text");

	const segments: TranscriptSegment[] = Array.isArray(body.segments)
		? body.segments.flatMap((raw): TranscriptSegment[] => {
				if (!raw || typeof raw !== "object") return [];
				const segment = raw as { text?: unknown; start?: unknown; end?: unknown };
				const text = str(segment.text);
				if (text === "") return [];
				const start = number(segment.start);
				const end = number(segment.end);
				return [
					{
						text,
						...(start !== null ? { startMs: Math.round(start * 1000) } : {}),
						...(end !== null ? { endMs: Math.round(end * 1000) } : {}),
					},
				];
			})
		: [];

	const usage = body.usage && typeof body.usage === "object" ? (body.usage as { prompt_audio_seconds?: unknown }) : {};
	const duration = number(usage.prompt_audio_seconds);

	return {
		text: body.text.trim(),
		language: str(body.language) || null,
		segments,
		durationSec: duration,
		model: str((value as { model?: unknown }).model) || model,
	};
}

/** File extensions the endpoint decodes, from the provider's own "could not be decoded" errors. */
export const AUDIO_EXTENSIONS: Record<string, string> = {
	"audio/wav": "wav",
	"audio/x-wav": "wav",
	"audio/wave": "wav",
	"audio/mpeg": "mp3",
	"audio/mp3": "mp3",
	"audio/mp4": "m4a",
	"audio/m4a": "m4a",
	"audio/x-m4a": "m4a",
	"audio/aac": "aac",
	"audio/x-aac": "aac",
	"audio/amr": "amr",
	"audio/3gpp": "3gp",
	"audio/3gpp2": "3g2",
	"audio/webm": "webm",
	"video/webm": "webm",
	"audio/ogg": "ogg",
	"audio/opus": "opus",
	"audio/flac": "flac",
	"audio/x-flac": "flac",
};

/** MediaRecorder reports `video/webm` for an audio-only stream; the bytes are the same container. */
export function audioFilename(filename: string, mimeType: string): string {
	const base = filename.replace(/\.[^./\\]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 80) || "recording";
	const ext = AUDIO_EXTENSIONS[mimeType.toLowerCase()] ?? "webm";
	return `${base}.${ext}`;
}

export function mistralTranscribe(provider: string, baseUrl = "https://api.mistral.ai/v1"): TranscribeProvider {
	return {
		kind: "transcribe",
		id: provider,
		async transcribe(request: TranscribeRequest, config: ProviderCredentials): Promise<Transcript> {
			const form = new FormData();
			form.set("file", new File([request.data], audioFilename(request.filename, request.mimeType), { type: request.mimeType }));
			form.set("model", config.model);
			if (request.language && request.language !== "auto") form.set("language", request.language);
			// Voxtral accepts an ISO language hint only; diarization is a request flag on newer models
			// and is deliberately not enabled: the drafting prompt wants prose, not speaker turns.

			const started = Date.now();
			request.tracer?.event({
				kind: "tool.call",
				tool: `transcribe:${provider}`,
				args: { bytes: request.data.byteLength, mimeType: request.mimeType, language: request.language ?? "auto" },
			});

			const json = await postJson({
				provider,
				capability: "transcribe",
				url: `${(config.baseUrl || baseUrl).replace(/\/$/, "")}/audio/transcriptions`,
				body: form,
				headers: { Authorization: `Bearer ${config.apiKey}` },
				signal: request.signal,
			});

			let transcript: Transcript;
			try {
				transcript = parseTranscriptBody(json, config.model);
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				request.tracer?.event({ kind: "tool.result", tool: `transcribe:${provider}`, ms: Date.now() - started, ok: false, summary: detail });
				throw new ProviderError({
					kind: "bad_reply",
					provider,
					capability: "transcribe",
					message: `${provider} transcription reply could not be read`,
					detail,
				});
			}

			request.tracer?.event({
				kind: "tool.result",
				tool: `transcribe:${provider}`,
				ms: Date.now() - started,
				ok: transcript.text !== "",
				summary: `${transcript.text.length} chars, ${transcript.durationSec ?? "?"} s audio`,
			});
			return transcript;
		},
	};
}

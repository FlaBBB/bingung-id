/**
 * Ingest routes: audio → transcript, PDF → transcript.
 *
 * Both end at the same place `/extract` starts: a plain transcript string. No route here bypasses
 * grounding or the repair loop (agent-prd §5) — they only turn a file into the text that flow needs.
 *
 * The upload is read with the platform `Request.formData()`, not an Elysia body schema: it is a
 * genuine web-standard multipart parse, keeps `File` metadata (name and MIME type) that the body
 * schema flattens, and has no dependency on the runtime adapter.
 */

import { Elysia } from "elysia";
import { createTracer, type TraceEvent } from "@/lib/trace.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";
import { ingestLimits } from "@/lib/ingest-limits.ts";
import {
	ACCEPT_ATTRIBUTE,
	ACCEPTED_AUDIO_LABELS,
	audioUploadProblem,
	NoSpeechError,
	transcribeAudio,
} from "@/ingest/audio.ts";
import { PdfReadError, readPdf } from "@/ingest/pdf.ts";
import { isProviderError, ProviderError } from "@/providers/contract.ts";
import { documentBinding, providerStatus, transcribeBinding } from "@/providers/registry.ts";

/** A sentence a learner can act on, in place of a vendor error string. */
function userMessage(error: unknown, limits: ReturnType<typeof ingestLimits>): { status: number; error: string; hint?: string } {
	if (isProviderError(error)) {
		switch (error.kind) {
			case "not_configured":
				return {
					status: 503,
					error: `${error.capability === "transcribe" ? "Audio transcription" : "PDF page reading"} is not available on this server right now.`,
					hint: "Paste the transcript instead.",
				};
			case "timeout":
				return {
					status: 504,
					error: `The provider did not answer within ${Math.round(limits.ingestTimeoutMs / 1000)} s.`,
					hint: "Try a shorter recording or a smaller PDF.",
				};
			case "rate_limited":
				return { status: 429, error: "The provider is rate-limiting this server.", hint: "Wait a moment and try again." };
			case "auth":
				return { status: 502, error: "The provider rejected this server's credential.", hint: "Check the API key in the server environment." };
			case "rejected":
				return {
					status: 422,
					error: error.capability === "transcribe" ? "The provider could not decode this audio." : "The provider could not read this page.",
					hint: error.capability === "transcribe" ? `Send one of: ${ACCEPTED_AUDIO_LABELS.join(", ")}.` : undefined,
				};
			case "unavailable":
				return { status: 502, error: "The provider is unreachable right now.", hint: "Try again in a moment." };
			case "bad_reply":
				return { status: 502, error: "The provider answered with something unusable.", hint: "Try again; if it persists the model needs attention." };
		}
	}
	return { status: 500, error: error instanceof Error ? error.message : "ingest failed" };
}

/** Reads one file field of a multipart body, or explains what was missing. */
async function readUpload(request: Request, field: string): Promise<{ data: Uint8Array; name: string; type: string } | { error: string }> {
	// Let TS infer from `request.formData()`: it is undici's FormData, not the DOM one, and the two
	// declarations disagree on the iterator types while behaving identically at runtime.
	let form: Awaited<ReturnType<Request["formData"]>>;
	try {
		form = await request.formData();
	} catch {
		return { error: "Send the file as multipart/form-data." };
	}
	const value = form.get(field);
	if (!(value instanceof Blob)) return { error: `Missing file field "${field}".` };
	const name = value instanceof File && value.name ? value.name : field;
	const data = new Uint8Array(await value.arrayBuffer());
	return { data, name, type: value.type };
}

const LANGS = new Set(["auto", "id", "en", "ms", "jv", "su"]);

/**
 * Raised by the stand-in reader when a page has no text layer and no vision provider is
 * configured. Only a page that actually needs a model can fail this way, so a text-layer PDF keeps
 * working on a server with no LLM key.
 */
class VisionUnavailable extends Error {
	constructor() {
		super("This page has no text layer, and model reading is not available on this server.");
	}
}

/**
 * Material ingestion: audio → transcript, PDF → text.
 *
 * Mounted under `/api/ingest`. Every route is behind `{ auth: true }` because both capabilities cost
 * money — transcription bills per audio second and a page without a text layer costs a vision call —
 * so an anonymous caller must not be able to spend the operator's budget.
 */
export const ingestRoutes = new Elysia({ name: "ingest" })
	.use(authPlugin)
	.guard({ auth: true })
	/**
	 * POST /api/ingest/transcribe
	 * multipart: file=<audio>[, language=id|en|auto]
	 * → { text, language, durationSec, segments, model, charsPerSecond, notation[], transcriptQuality }
	 */
	.post("/api/ingest/transcribe", async ({ request, set }) => {
		const limits = ingestLimits(process.env);
		const upload = await readUpload(request, "file");
		if ("error" in upload) {
			set.status = 400;
			return { error: upload.error };
		}

		const uploadProblem = audioUploadProblem({ data: upload.data, mimeType: upload.type, filename: upload.name }, limits);
		if (uploadProblem) {
			set.status = uploadProblem.status;
			return { error: uploadProblem.error, hint: uploadProblem.hint };
		}

		const binding = transcribeBinding(process.env);
		if (binding instanceof ProviderError) {
			set.status = 503;
			return { error: "Audio transcription is not available on this server right now.", hint: "Paste the transcript instead." };
		}

		const rawLanguage = (new URL(request.url).searchParams.get("language") ?? "auto").toLowerCase();
		const language = LANGS.has(rawLanguage) ? rawLanguage : "auto";
		// The trace travels back with the transcript: a learner who waited 40 s for a recording deserves
		// to see which provider read it, in what language and for how long.
		const trace: TraceEvent[] = [];
		const tracer = createTracer(`t${Date.now().toString(36)}`, process.env, trace);

		try {
			const outcome = await transcribeAudio({
				input: { data: upload.data, mimeType: upload.type, filename: upload.name },
				provider: binding.transcribe,
				config: binding.config,
				limits,
				language: language === "auto" ? undefined : language,
				signal: AbortSignal.timeout(limits.ingestTimeoutMs),
				tracer,
			});
			return {
				text: outcome.transcript.text,
				language: outcome.transcript.language,
				durationSec: outcome.transcript.durationSec,
				segments: outcome.transcript.segments,
				model: outcome.transcript.model,
				provider: binding.provider,
				charsPerSecond: outcome.charsPerSecond,
				// Notation the model kept ("O(n log n)"). The UI lists it so a mis-heard term can be
				// corrected before the map is built from it.
				notation: outcome.notation,
				overDuration: outcome.overDuration,
				accept: ACCEPT_ATTRIBUTE,
				trace,
			};
		} catch (error) {
			if (error instanceof NoSpeechError) {
				set.status = 422;
				return {
					error: error.message,
					hint: "Check the recording level and the language, then try again. A transcript with no speech would only produce a map about nothing.",
					durationSec: error.transcript.durationSec,
				};
			}
			const failure = userMessage(error, limits);
			console.error(`[transcribe] ${failure.status}:`, error instanceof ProviderError ? `${error.provider}/${error.kind} ${error.detail ?? ""}` : error);
			set.status = failure.status;
			return { error: failure.error, hint: failure.hint };
		}
	})

	/**
	 * POST /api/ingest/pdf
	 * multipart: file=<pdf>
	 * → { text, pageCount, scannedPages, emptyPages, pages[{ number, source, chars }] }
	 *
	 * The text layer is used wherever it exists; only pages without one cost a vision call.
	 */
	.post("/api/ingest/pdf", async ({ request, set }) => {
		const limits = ingestLimits(process.env);
		const upload = await readUpload(request, "file");
		if ("error" in upload) {
			set.status = 400;
			return { error: upload.error };
		}
		if (upload.data.byteLength === 0) {
			set.status = 400;
			return { error: "The PDF is empty." };
		}
		if (upload.data.byteLength > limits.maxPdfBytes) {
			set.status = 413;
			return { error: `This PDF is over the ${Math.round(limits.maxPdfBytes / 1024 / 1024)} MB limit.` };
		}
		// `%PDF-` must be within the first kilobyte; a file with the wrong extension is still accepted
		// if the bytes really are a PDF, because that is what the file is.
		const header = new TextDecoder("latin1").decode(upload.data.subarray(0, 1024));
		if (!header.includes("%PDF-")) {
			set.status = 415;
			return { error: "That file is not a PDF.", hint: "Export the slides as PDF, or paste the text." };
		}

		// The reader is only consulted for pages without a text layer, so its absence must not block
		// a document whose text is already there.
		const binding = documentBinding(process.env);
		const reader =
			binding instanceof ProviderError
				? {
						readPage: async () => {
							throw new VisionUnavailable();
						},
						// Never read: the reader throws before its config is touched.
						config: { env: process.env, baseUrl: "", apiKey: "", model: "" },
						provider: "unconfigured",
					}
				: {
						readPage: binding.document.readPage,
						config: binding.config,
						provider: binding.provider,
					};

		try {
			const trace: TraceEvent[] = [];
			const tracer = createTracer(`p${Date.now().toString(36)}`, process.env, trace);
			const outcome = await readPdf(upload.data, {
				reader,
				limits,
				signal: AbortSignal.timeout(limits.ingestTimeoutMs),
				tracer,
			});
			const text = outcome.pages
				.map((page) => page.markdown)
				.filter((markdown) => markdown.trim() !== "")
				.join("\n\n");
			if (text.trim() === "") {
				set.status = 422;
				return {
					error: "No text could be read from this PDF.",
					hint: "Every page is blank or unreadable. Paste the lecture text instead.",
				};
			}
			return {
				text,
				chars: text.length,
				pageCount: outcome.pageCount,
				scannedPages: outcome.scannedPages,
				emptyPages: outcome.emptyPages,
				pages: outcome.pages.map((page) => ({ number: page.number, source: page.source, chars: page.markdown.length })),
				trace,
			};
		} catch (error) {
			if (error instanceof VisionUnavailable) {
				set.status = 503;
				return {
					error: error.message,
					hint: "Paste the text instead, or configure a vision provider for scanned pages.",
				};
			}
			if (error instanceof PdfReadError) {
				set.status = 422;
				return { error: error.message, hint: "Paste the lecture text instead." };
			}
			const failure = userMessage(error, limits);
			console.error(`[pdf] ${failure.status}:`, error instanceof ProviderError ? `${error.provider}/${error.kind} ${error.detail ?? ""}` : error);
			set.status = failure.status;
			return { error: failure.error, hint: failure.hint };
		}
	})

	/**
	 * GET /api/ingest/limits
	 * What this server can accept right now: limits and the format list, for the UI to render.
	 */
	.get("/api/ingest/limits", () => {
		const limits = ingestLimits(process.env);
		return {
			audio: { accepted: ACCEPTED_AUDIO_LABELS, accept: ACCEPT_ATTRIBUTE, maxBytes: limits.maxAudioBytes, maxSeconds: limits.maxAudioSeconds },
			pdf: { maxBytes: limits.maxPdfBytes, maxPages: limits.maxPdfPages },
			providers: providerStatus(process.env),
		};
	});

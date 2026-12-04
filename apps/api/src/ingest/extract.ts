/**
 * One file in, text out.
 *
 * The ingest routes and the deferred-upload resolver both end here, so a PDF read the moment it is
 * dropped and the same PDF read when a build starts are one code path with one set of limits and one
 * set of sentences. That is the point of the split: the route answers "what is in this file", the
 * resolver answers "what does this run get", and neither owns a private copy of the rules.
 */

import {
	ACCEPT_ATTRIBUTE,
	ACCEPTED_AUDIO_LABELS,
	audioUploadProblem,
	effectiveAudioMime,
	isAcceptedAudio,
	NoSpeechError,
	transcribeAudio,
} from "@/ingest/audio.ts";
import { imageMime, imageProblem } from "@/ingest/image.ts";
import { isLegacyOffice, OfficeReadError, officeFormat, readOffice } from "@/ingest/office.ts";
import { PdfReadError, readPdf } from "@/ingest/pdf.ts";
import type { IngestLimits } from "@/lib/ingest-limits.ts";
import { createTracer, type TraceEvent } from "@/lib/trace.ts";
import { isProviderError, ProviderError } from "@/providers/contract.ts";
import { documentBinding, transcribeBinding } from "@/providers/registry.ts";

/** Kinds a file can be read into. `text` never reaches here: it is already text. */
export type ExtractKind = "audio" | "pdf" | "image" | "docx" | "pptx";

/** The one shape a multipart field and a stored upload both have. */
export type IngestFile = { data: Uint8Array; name: string; type: string };

export type ExtractOutcome = {
	ok: true;
	text: string;
	/** Everything the routes put beside `text` (pages, format, provider…), built by kind. */
	detail: Record<string, unknown>;
	trace: TraceEvent[];
};

export type ExtractFailure = { ok: false; status: number; error: string; hint?: string };

/** Raised by the stand-in reader when a page has no text layer and no vision provider is configured. */
class VisionUnavailable extends Error {
	constructor() {
		super("This page has no text layer, and model reading is not available on this server.");
	}
}

/**
 * The vision capability, or a stand-in that fails only when a model is actually needed.
 *
 * Wrapped so that every reader asks for one the same way, while a document whose text is already
 * there never depends on it (an unconfigured server keeps reading text-layer files).
 */
export function pageReader(env: NodeJS.ProcessEnv) {
	const binding = documentBinding(env);
	return binding instanceof ProviderError
		? {
				readPage: async (): Promise<string> => {
					throw new VisionUnavailable();
				},
				// Never read: the stand-in throws before its config is touched.
				config: { env, baseUrl: "", apiKey: "", model: "" },
				provider: "unconfigured",
			}
		: { readPage: binding.document.readPage, config: binding.config, provider: binding.provider };
}

/** The request's own deadline fired (`AbortSignal.timeout`), rather than a vendor timing out. */
function isAbortError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"name" in error &&
		((error as { name?: unknown }).name === "TimeoutError" || (error as { name?: unknown }).name === "AbortError")
	);
}

/** A sentence a learner can act on, in place of a vendor error string. */
function userMessage(error: unknown, limits: IngestLimits): ExtractFailure {
	if (isProviderError(error)) {
		switch (error.kind) {
			case "not_configured":
				return {
					ok: false,
					status: 503,
					error: `${error.capability === "transcribe" ? "Audio transcription" : "PDF page reading"} is not available on this server right now.`,
					hint: "Paste the transcript instead.",
				};
			case "timeout":
				return {
					ok: false,
					status: 504,
					error: `The provider did not answer within ${Math.round(limits.ingestTimeoutMs / 1000)} s.`,
					hint: "Try a shorter recording or a smaller PDF.",
				};
			case "rate_limited":
				return { ok: false, status: 429, error: "The provider is rate-limiting this server.", hint: "Wait a moment and try again." };
			case "auth":
				return {
					ok: false,
					status: 502,
					error: "The provider rejected this server's credential.",
					hint: "Check the API key in the server environment.",
				};
			case "rejected":
				return {
					ok: false,
					status: 422,
					error: error.capability === "transcribe" ? "The provider could not decode this audio." : "The provider could not read this page.",
					hint: error.capability === "transcribe" ? `Send one of: ${ACCEPTED_AUDIO_LABELS.join(", ")}.` : undefined,
				};
			case "unavailable":
				return { ok: false, status: 502, error: "The provider is unreachable right now.", hint: "Try again in a moment." };
			case "bad_reply":
				return {
					ok: false,
					status: 502,
					error: "The provider answered with something unusable.",
					hint: "Try again; if it persists the model needs attention.",
				};
		}
	}
	return { ok: false, status: 500, error: error instanceof Error ? error.message : "ingest failed" };
}

const LANGS = new Set(["auto", "id", "en", "ms", "jv", "su"]);

/** The byte cap a kind is held to, so the upload route can refuse before storing anything. */
export function maxBytesFor(kind: ExtractKind, limits: IngestLimits): number {
	switch (kind) {
		case "audio":
			return limits.maxAudioBytes;
		case "pdf":
			return limits.maxPdfBytes;
		case "image":
			return limits.maxImageBytes;
		case "docx":
		case "pptx":
			return limits.maxOfficeBytes;
	}
}

/** Bytes first for a PDF and a picture; the extension decides the two Office packages. */
export function kindOfUpload(name: string, type: string, data: Uint8Array): ExtractKind | null {
	const lower = name.toLowerCase();
	const head = new TextDecoder("latin1").decode(data.subarray(0, 1024));
	if (head.includes("%PDF-") || lower.endsWith(".pdf") || type === "application/pdf") return "pdf";
	if (lower.endsWith(".docx")) return "docx";
	if (lower.endsWith(".pptx")) return "pptx";
	if (imageMime(data, type) !== null) return "image";
	if (isAcceptedAudio(effectiveAudioMime(type, name))) return "audio";
	return null;
}

/**
 * Reads one file into text.
 *
 * Every failure is a sentence with a status, because both callers show it to a learner: the route as
 * the upload's answer, the resolver as the run's refusal.
 */
export async function extractUpload(
	file: IngestFile,
	kind: ExtractKind,
	options: { env?: NodeJS.ProcessEnv; limits: IngestLimits; language?: string },
): Promise<ExtractOutcome | ExtractFailure> {
	const env = options.env ?? process.env;
	const limits = options.limits;
	const trace: TraceEvent[] = [];
	const tracer = createTracer(`${kind}-${Date.now().toString(36)}`, env, trace);
	const startedAt = Date.now();

	/**
	 * The read's own row in the trace, then the text.
	 *
	 * A deferred upload is read at the start of the run, and this is what tells the run panel it
	 * happened: "read deck.pdf · 14 606 chars · 38 pages · 8 pictures read · 54 s".
	 */
	function done(text: string, detail: Record<string, unknown>): ExtractOutcome {
		const pages = Array.isArray(detail.pages)
			? detail.pages.length
			: typeof detail.pageCount === "number"
				? detail.pageCount
				: undefined;
		trace.push({
			kind: "material.read",
			label: file.name,
			sourceKind: kind,
			chars: text.length,
			ms: Date.now() - startedAt,
			...(pages !== undefined ? { pages } : {}),
			...(typeof detail.scannedPages === "number" ? { scannedPages: detail.scannedPages } : {}),
			...(typeof detail.imagesRead === "number" ? { imagesRead: detail.imagesRead } : {}),
			...(typeof detail.imagesSkipped === "number" ? { imagesSkipped: detail.imagesSkipped } : {}),
			...(typeof detail.pictures === "number" ? { pictures: detail.pictures } : {}),
		});
		return { ok: true, text, detail, trace };
	}
	const tooBig = (cap: number, noun: string): ExtractFailure => ({
		ok: false,
		status: 413,
		error: `This ${noun} is over the ${Math.round(cap / 1024 / 1024)} MB limit.`,
	});

	switch (kind) {
		case "pdf": {
			if (file.data.byteLength === 0) return { ok: false, status: 400, error: "The PDF is empty." };
			if (file.data.byteLength > limits.maxPdfBytes) return tooBig(limits.maxPdfBytes, "PDF");
			// `%PDF-` must be within the first kilobyte; a file with the wrong extension is still
			// accepted if the bytes really are a PDF, because that is what the file is.
			const header = new TextDecoder("latin1").decode(file.data.subarray(0, 1024));
			if (!header.includes("%PDF-")) {
				return { ok: false, status: 415, error: "That file is not a PDF.", hint: "Export the slides as PDF, or paste the text." };
			}
			const reader = pageReader(env);
			try {
				const outcome = await readPdf(file.data, {
					reader,
					limits,
					// A slide's diagram lives in a picture the text layer cannot see; its budget is
					// separate from the blank-page one, so a deck of diagrams cannot cost more than a
					// deck of scans. Asked for only when a vision provider is configured: the stand-in
					// reader would otherwise turn a deck we can already read into a 503.
					...(reader.provider === "unconfigured" ? {} : { maxImageReads: limits.maxPdfImages }),
					signal: AbortSignal.timeout(limits.ingestTimeoutMs),
					tracer,
				});
				const text = outcome.pages
					.map((page) => page.markdown)
					.filter((markdown) => markdown.trim() !== "")
					.join("\n\n");
				if (text.trim() === "") {
					return {
						ok: false,
						status: 422,
						error: "No text could be read from this PDF.",
						hint: "Every page is blank or unreadable. Paste the lecture text instead.",
					};
				}
				return done(text, {
					chars: text.length,
					pageCount: outcome.pageCount,
					scannedPages: outcome.scannedPages,
					emptyPages: outcome.emptyPages,
					skippedVision: outcome.skippedVision,
					// Per-page provenance, not only a total: a slide that is a picture (a diagram, a
					// screenshot of code) yields no text, and the reply must say so rather than let
					// the merged `text` pass for the whole deck.
					pages: outcome.pages.map((page) => ({
						number: page.number,
						source: page.source,
						chars: page.markdown.length,
						imagePages: page.imagePages,
					})),
					imagesRead: outcome.imagesRead,
					imagesSkipped: outcome.imagesSkipped,
				});
			} catch (error) {
				// The caller's own deadline, not a provider timeout: the read itself ran too long.
				if (isAbortError(error)) {
					return {
						ok: false,
						status: 504,
						error: `Reading this PDF took longer than ${Math.round(limits.ingestTimeoutMs / 1000)} s.`,
						hint: "A shorter document, or fewer pages at once, finishes in time.",
					};
				}
				if (error instanceof VisionUnavailable) {
					return {
						ok: false,
						status: 503,
						error: error.message,
						hint: "Paste the text instead, or configure a vision provider for scanned pages.",
					};
				}
				if (error instanceof PdfReadError) {
					return { ok: false, status: 422, error: error.message, hint: "Paste the lecture text instead." };
				}
				const failure = userMessage(error, limits);
				console.error(`[pdf] ${failure.status}:`, error instanceof ProviderError ? `${error.provider}/${error.kind} ${error.detail ?? ""}` : error);
				return failure;
			}
		}

		case "image": {
			if (file.data.byteLength === 0) return { ok: false, status: 400, error: "The image is empty." };
			if (file.data.byteLength > limits.maxImageBytes) {
				return {
					...tooBig(limits.maxImageBytes, "image"),
					hint: "Send a smaller export or a screenshot instead.",
				};
			}
			// The bytes decide the format, because a screenshot's reported type is often wrong or empty.
			const problem = imageProblem(file.data, file.type);
			if (problem) return { ok: false, ...problem };
			const decoded = imageMime(file.data, file.type)!;
			const reader = pageReader(env);
			try {
				// `png` is the field name the contract has always used; the type travels beside it, so a
				// JPEG photo is sent as JPEG instead of being base64'd under the wrong label.
				const text = await reader.readPage(
					{ png: file.data, width: 0, height: 0, number: 1, mimeType: decoded },
					reader.config,
					{ signal: AbortSignal.timeout(limits.ingestTimeoutMs), label: `image:${decoded}` },
				);
				const trimmed = text.trim();
				if (trimmed === "") {
					return {
						ok: false,
						status: 422,
						error: "No text could be read from this image.",
						hint: "Check that the photo is sharp, fills the frame and is not turned on its side.",
					};
				}
				return done(trimmed, { chars: trimmed.length, mimeType: decoded, provider: reader.provider });
		} catch (error) {
			if (error instanceof VisionUnavailable) {
				// The stand-in's sentence is about a PDF page ("no text layer"); a photo needs its own.
				return {
					ok: false,
					status: 503,
					error: "Pictures cannot be read on this server right now.",
					hint: "Paste the text instead, or configure a vision provider.",
				};
			}
			const failure = userMessage(error, limits);
			console.error(`[image] ${failure.status}:`, error instanceof ProviderError ? `${error.provider}/${error.kind} ${error.detail ?? ""}` : error);
			return failure;
		}
	}

	case "docx":
	case "pptx": {
		if (isLegacyOffice(file.name)) {
			return {
				ok: false,
				status: 415,
				error: "That is an old Word/PowerPoint file (.doc/.ppt); this server reads .docx and .pptx.",
				hint: "Save it as .docx/.pptx (Or: File → Save As), or export it to PDF.",
			};
		}
		const format = officeFormat(file.name);
		if (!format) {
			return { ok: false, status: 415, error: "That file is not a .docx or .pptx.", hint: "Send a .docx, a .pptx, or a PDF." };
		}
		if (file.data.byteLength === 0) return { ok: false, status: 400, error: "The document is empty." };
		if (file.data.byteLength > limits.maxOfficeBytes) return tooBig(limits.maxOfficeBytes, "document");
		try {
			const outcome = readOffice(file.data, { format, limits });
			if (outcome.text.trim() === "") {
				return {
					ok: false,
					status: 422,
					error: "No text could be read from this document.",
					hint:
						outcome.format === "pptx" && outcome.pictures > 0
							? `Every slide is a picture (${outcome.pictures}). Export the deck to PDF — this server can read the pictures in a PDF.`
							: "The document has no text. Paste its content instead.",
				};
			}
			return done(outcome.text, {
				chars: outcome.text.length,
				format: outcome.format,
				pageCount: outcome.pageCount,
				pictures: outcome.pictures,
				...(outcome.title ? { title: outcome.title } : {}),
				truncated: outcome.text.length >= limits.maxOfficeTextChars,
			});
			} catch (error) {
				if (error instanceof OfficeReadError) {
					console.error(`[office] ${error.detail}`);
					return { ok: false, status: 422, error: error.message, hint: "Export it to PDF and send that instead." };
				}
				throw error;
			}
		}

		case "audio": {
			// A phone recorder may send `.amr` with no type, so the file's own name is consulted too.
			const mimeType = effectiveAudioMime(file.type, file.name);
			const problem = audioUploadProblem({ data: file.data, mimeType, filename: file.name }, limits);
			if (problem) return { ok: false, ...problem };
			const binding = transcribeBinding(env);
			if (binding instanceof ProviderError) {
				return {
					ok: false,
					status: 503,
					error: "Audio transcription is not available on this server right now.",
					hint: "Paste the transcript instead.",
				};
			}
			const requested = (options.language ?? "auto").toLowerCase();
			const language = LANGS.has(requested) ? requested : "auto";
			try {
				const outcome = await transcribeAudio({
					input: { data: file.data, mimeType, filename: file.name },
					provider: binding.transcribe,
					config: binding.config,
					limits,
					language: language === "auto" ? undefined : language,
					signal: AbortSignal.timeout(limits.ingestTimeoutMs),
					tracer,
				});
				return done(outcome.transcript.text, {
					language: outcome.transcript.language,
					durationSec: outcome.transcript.durationSec,
					segments: outcome.transcript.segments,
					model: outcome.transcript.model,
					provider: binding.provider,
					charsPerSecond: outcome.charsPerSecond,
					// Notation the model kept ("O(n log n)"). The UI lists it so a mis-heard term can
					// be corrected before the map is built from it.
					notation: outcome.notation,
					overDuration: outcome.overDuration,
					accept: ACCEPT_ATTRIBUTE,
				});
			} catch (error) {
				if (error instanceof NoSpeechError) {
					return {
						ok: false,
						status: 422,
						error: error.message,
						hint: "Check the recording level and the language, then try again. A transcript with no speech would only produce a map about nothing.",
					};
				}
				const failure = userMessage(error, limits);
				console.error(`[transcribe] ${failure.status}:`, error instanceof ProviderError ? `${error.provider}/${error.kind} ${error.detail ?? ""}` : error);
				return failure;
			}
		}
	}
}

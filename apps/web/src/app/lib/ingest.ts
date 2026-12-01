import { apiUrl } from "@/lib/api-base";
import { recordTrace, step } from "@/lib/trajectory";
import { isRecord } from "@/lib/guards";

/**
 * Client half of the ingest paths (audio → transcript, PDF → transcript).
 *
 * Everything here ends at the same value the pasted-text path already used: a transcript string with
 * a note saying where it came from, so the drafting flow downstream never learns which one it got.
 */

export type IngestSource = "pasted" | "text-file" | "pdf" | "audio";

export type IngestNote = {
	source: IngestSource;
	/** What produced the text: a file name, "Recorded audio", "Vision (page 3)"… */
	detail: string;
	/** Which pages came from the text layer and which from a model, for a PDF. */
	pages?: { number: number; source: "text-layer" | "vision" | "empty"; chars: number }[];
	scannedPages?: number;
	emptyPages?: number;
	/** Audio length and the model's own confidence signals. */
	durationSec?: number | null;
	language?: string | null;
	charsPerSecond?: number | null;
	notation?: string[];
	model?: string;
	/** Set once the learner corrects the text in the box. */
	edited?: boolean;
};

/** Limits the server enforces, so the UI can refuse early with the same sentence. */
export type IngestLimits = {
	maxAudioBytes: number;
	maxAudioSeconds: number;
	maxPdfBytes: number;
	maxPdfPages: number;
};

export const FALLBACK_LIMITS: IngestLimits = {
	maxAudioBytes: 20 * 1024 * 1024,
	maxAudioSeconds: 1800,
	maxPdfBytes: 20 * 1024 * 1024,
	maxPdfPages: 60,
};

/** A server answer that could not be used, carrying the sentence to show the learner. */
export class IngestError extends Error {
	override readonly name = "IngestError";
	readonly hint?: string;
	readonly status: number;

	constructor(message: string, status: number, hint?: string) {
		super(message);
		this.status = status;
		this.hint = hint;
	}
}

async function readError(res: Response): Promise<IngestError> {
	const body: unknown = await res.json().catch(() => null);
	if (isRecord(body) && typeof body.error === "string") {
		return new IngestError(body.error, res.status, typeof body.hint === "string" ? body.hint : undefined);
	}
	return new IngestError(`request failed (${res.status})`, res.status);
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
	const total = Math.round(seconds);
	const mm = Math.floor(total / 60);
	const ss = total % 60;
	return `${mm}:${String(ss).padStart(2, "0")}`;
}

/** Uploads a PDF and returns the transcript-shaped text plus the per-page provenance. */
export async function uploadPdf(file: File): Promise<{ text: string; note: IngestNote }> {
	const startedAt = Date.now();
	step({ phase: "read", kind: "note", name: "read the PDF", detail: `${file.name} · ${formatBytes(file.size)}` });
	const form = new FormData();
	form.set("file", file);
	const res = await fetch(apiUrl("/ingest/pdf"), { method: "POST", body: form });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.text !== "string") throw new IngestError("the PDF reply was malformed", res.status);

	type PageSource = NonNullable<IngestNote["pages"]>[number]["source"];
	const asSource = (value: unknown): PageSource => (value === "vision" || value === "empty" ? value : "text-layer");
	const pages = Array.isArray(body.pages)
		? body.pages.flatMap<NonNullable<IngestNote["pages"]>[number]>((page) =>
				isRecord(page) && typeof page.number === "number"
					? [{ number: page.number, source: asSource(page.source), chars: typeof page.chars === "number" ? page.chars : 0 }]
					: [],
			)
		: [];

	const pdfMs = Date.now() - startedAt;
	recordTrace(body.trace, "read", startedAt);
	const fromModel = pages.filter((page) => page.source === "vision").length;
	step({
		phase: "read",
		kind: "note",
		name: "text extracted",
		detail: `${body.text.length} chars · ${pages.length} pages${fromModel > 0 ? ` · ${fromModel} read by the model` : " · text layer"}`,
		ms: pdfMs,
	});
	return {
		text: body.text,
		note: {
			source: "pdf",
			detail: file.name,
			pages,
			scannedPages: typeof body.scannedPages === "number" ? body.scannedPages : undefined,
			emptyPages: typeof body.emptyPages === "number" ? body.emptyPages : undefined,
		},
	};
}

/** Uploads an audio file or recording and returns the transcript plus what the provider reported. */
export async function uploadAudio(blob: Blob, filename: string, language: string): Promise<{ text: string; note: IngestNote }> {
	const startedAt = Date.now();
	step({
		phase: "read",
		kind: "note",
		name: "transcribe audio",
		detail: `${filename} · ${formatBytes(blob.size)} · ${language}`,
	});
	const form = new FormData();
	form.set("file", new File([blob], filename, { type: blob.type || "application/octet-stream" }));
	const query = language && language !== "auto" ? `?language=${encodeURIComponent(language)}` : "";
	const res = await fetch(apiUrl(`/ingest/transcribe${query}`), { method: "POST", body: form });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.text !== "string") throw new IngestError("the transcription reply was malformed", res.status);

	recordTrace(body.trace, "read", startedAt);
	step({
		phase: "read",
		kind: "note",
		name: "transcript ready",
		detail: `${body.text.length} chars${typeof body.language === "string" ? ` · ${body.language}` : ""}${typeof body.durationSec === "number" ? ` · ${formatDuration(body.durationSec)}` : ""}`,
		ms: Date.now() - startedAt,
	});
	return {
		text: body.text,
		note: {
			source: "audio",
			detail: filename,
			durationSec: typeof body.durationSec === "number" ? body.durationSec : null,
			language: typeof body.language === "string" ? body.language : null,
			charsPerSecond: typeof body.charsPerSecond === "number" ? body.charsPerSecond : null,
			notation: Array.isArray(body.notation) ? body.notation.filter((term): term is string => typeof term === "string") : [],
			model: typeof body.model === "string" ? body.model : undefined,
		},
	};
}

/** Reads `limits` and `providers` from the health route so the UI can refuse early. */
export async function fetchIngestLimits(): Promise<{ limits: IngestLimits; transcriptCap: number }> {
	try {
		const res = await fetch(apiUrl("/health"));
		const body: unknown = await res.json();
		if (!isRecord(body) || !isRecord(body.limits)) return { limits: FALLBACK_LIMITS, transcriptCap: 60_000 };
		const l = body.limits;
		const number = (value: unknown, fallback: number) => (typeof value === "number" && value > 0 ? value : fallback);
		return {
			limits: {
				maxAudioBytes: number(l.maxAudioBytes, FALLBACK_LIMITS.maxAudioBytes),
				maxAudioSeconds: number(l.maxAudioSeconds, FALLBACK_LIMITS.maxAudioSeconds),
				maxPdfBytes: number(l.maxPdfBytes, FALLBACK_LIMITS.maxPdfBytes),
				maxPdfPages: number(l.maxPdfPages, FALLBACK_LIMITS.maxPdfPages),
			},
			transcriptCap: number(l.maxTranscriptChars, 60_000),
		};
	} catch {
		return { limits: FALLBACK_LIMITS, transcriptCap: 60_000 };
	}
}

/**
 * Microphone recording through MediaRecorder.
 *
 * The container the browser produces is whatever it supports (WebM/Opus on Firefox and Chrome,
 * MP4/AAC on Safari); the server accepts both. Recording is a thin wrapper so a component can
 * start/stop and read elapsed time without owning browser quirks.
 */
export type Recorder = {
	stop: () => Promise<{ blob: Blob; filename: string; durationSec: number }>;
	cancel: () => void;
	elapsed: () => number;
};

export function recordingSupported(): boolean {
	return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** Opens the microphone and starts recording. Throws an `IngestError` when the speaker refuses. */
export async function startRecording(): Promise<Recorder> {
	if (!recordingSupported()) {
		throw new IngestError("This browser cannot record audio.", 0, "Upload an audio file instead, or paste the transcript.");
	}
	let stream: MediaStream;
	try {
		stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	} catch (error) {
		const denied = error instanceof Error && /denied|NotAllowed/i.test(`${error.name} ${error.message}`);
		throw new IngestError(
			denied ? "Microphone access was denied." : "The microphone could not be opened.",
			0,
			"Allow the microphone in the browser, or upload an audio file instead.",
		);
	}

	const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
	const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
	const chunks: BlobPart[] = [];
	const startedAt = Date.now();
	recorder.ondataavailable = (event) => {
		if (event.data.size > 0) chunks.push(event.data);
	};
	recorder.start(1000);

	const close = () => {
		for (const track of stream.getTracks()) track.stop();
	};

	return {
		elapsed: () => (Date.now() - startedAt) / 1000,
		cancel: () => {
			recorder.onstop = null;
			recorder.stop();
			close();
		},
		stop: () =>
			new Promise((resolve) => {
				const durationSec = (Date.now() - startedAt) / 1000;
				recorder.onstop = () => {
					close();
					const type = recorder.mimeType || "audio/webm";
					const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
					resolve({
						blob: new Blob(chunks, { type }),
						filename: `recording-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`,
						durationSec,
					});
				};
				recorder.stop();
			}),
	};
}

/* ---------------------------------------------------------------------------------------------
 * Material: one request, several attachments
 *
 * A learner attaches what they have: the recording, two slide decks, some notes. Every attachment
 * becomes one entry here and is kept apart, which is what the server expects (`sources[]`) and what
 * lets a PDF read by the model stay labelled as such.
 * -------------------------------------------------------------------------------------------*/

/** What the server accepts as a source kind. */
export type MaterialKind = "audio" | "pdf" | "text";

/** One attachment in the request builder. */
export type MaterialEntry = {
	/** Local id, stable while the learner edits the list. */
	id: string;
	kind: MaterialKind;
	/** What the learner recognises: a file name, "Recording 14:03", "Pasted text". */
	label: string;
	text: string;
	/** How the text was produced, for the honesty notes. */
	note: IngestNote;
};

/** The wire shape the API takes. Ids are assigned by the server. */
export type WireSource = { kind: MaterialKind; label: string; text: string };

export function toWireSources(entries: MaterialEntry[]): WireSource[] {
	return entries
		.filter((entry) => entry.text.trim() !== "")
		.map((entry) => ({ kind: entry.kind, label: entry.label, text: entry.text }));
}

export type TopicSummary = {
	id: string;
	title: string;
	summary: string;
	sources: string[];
	weight: number;
	recommended: boolean;
	reason: string;
};

export type TopicAnalysisReply = {
	topics: TopicSummary[];
	mixed: boolean;
	separation: { a: string; b: string; relation: "related" | "distant" | "unrelated"; why: string } | null;
	recommendation: { topicIds: string[]; label: string; reason: string };
	model: string;
	provider: string;
};

function asTopic(value: unknown): TopicSummary | null {
	if (!isRecord(value)) return null;
	const { id, title } = value;
	if (typeof id !== "string" || typeof title !== "string") return null;
	return {
		id,
		title,
		summary: typeof value.summary === "string" ? value.summary : "",
		sources: Array.isArray(value.sources) ? value.sources.filter((s): s is string => typeof s === "string") : [],
		weight: typeof value.weight === "number" ? value.weight : 0,
		recommended: value.recommended === true,
		reason: typeof value.reason === "string" ? value.reason : "",
	};
}

/** Reads the gate reply; null when it is not usable, so the caller can skip the question. */
export function readTopicAnalysis(value: unknown): TopicAnalysisReply | null {
	if (!isRecord(value) || !Array.isArray(value.topics)) return null;
	const topics = value.topics.map(asTopic).filter((topic): topic is TopicSummary => topic !== null);
	if (topics.length === 0) return null;
	const rec = isRecord(value.recommendation) ? value.recommendation : {};
	const ids = Array.isArray(rec.topicIds) ? rec.topicIds.filter((id): id is string => typeof id === "string") : [];
	const separation = isRecord(value.separation) ? value.separation : null;
	return {
		topics,
		mixed: value.mixed === true,
		separation:
			separation && typeof separation.a === "string" && typeof separation.b === "string"
				? {
						a: separation.a,
						b: separation.b,
						relation: separation.relation === "unrelated" || separation.relation === "distant" ? separation.relation : "related",
						why: typeof separation.why === "string" ? separation.why : "",
					}
				: null,
		recommendation: {
			topicIds: ids,
			label: typeof rec.label === "string" ? rec.label : "",
			reason: typeof rec.reason === "string" ? rec.reason : "",
		},
		model: typeof value.model === "string" ? value.model : "",
		provider: typeof value.provider === "string" ? value.provider : "",
	};
}

/** Asks the gate whether the material is about one subject. */
export async function analyseTopics(
	entries: MaterialEntry[],
	onTrace?: (trace: unknown, startedAt: number) => void,
): Promise<TopicAnalysisReply | null> {
	const startedAt = Date.now();
	const res = await fetch(apiUrl("/topics"), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ sources: toWireSources(entries) }),
	});
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	// The gate is a model call like any other, so its stage belongs in the run that follows it.
	if (isRecord(body)) onTrace?.(body.trace, startedAt);
	const analysis = readTopicAnalysis(body);
	// A gate that cannot be read is not worth blocking on: the build decides on its own.
	return analysis;
}

/** The learner's choice, sent with the build so the server can narrow the map. */
export type TopicChoice = { topicIds: string[]; topicTitles: string[] };

export function choiceFrom(analysis: TopicAnalysisReply, selectedIds: string[]): TopicChoice {
	return {
		topicIds: selectedIds,
		topicTitles: analysis.topics.filter((topic) => selectedIds.includes(topic.id)).map((topic) => topic.title),
	};
}

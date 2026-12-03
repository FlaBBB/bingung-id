import { apiUrl } from "@/lib/api-base";
import { isRecord } from "@/lib/guards";

/**
 * Client half of the ingest paths (audio → transcript, PDF / picture / Office → text).
 *
 * Everything here ends at the same value the pasted-text path already used: a transcript string with
 * a note saying where it came from, so the drafting flow downstream never learns which one it got.
 */

export type IngestSource = "pasted" | "text-file" | "pdf" | "audio" | "image" | "docx" | "pptx";

export type IngestNote = {
	source: IngestSource;
	/** What produced the text: a file name, "Recorded audio", "Vision (page 3)"… */
	detail: string;
	/** Which pages came from the text layer and which from a model, for a PDF. */
	pages?: { number: number; source: "text-layer" | "vision" | "empty"; chars: number }[];
	scannedPages?: number;
	emptyPages?: number;
	/** Pages left unread because the vision budget ran out, and pictures read/skipped beside them. */
	skippedPages?: number;
	imagePages?: number;
	imagesRead?: number;
	imagesSkipped?: number;
	/** For an Office package: slides in a deck, and pictures it carries (counted, not read). */
	slides?: number;
	pictures?: number;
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
	/** Pictures read out of one PDF beyond its text layers. */
	maxPdfImages: number;
	maxImageBytes: number;
	maxOfficeBytes: number;
};

export const FALLBACK_LIMITS: IngestLimits = {
	maxAudioBytes: 20 * 1024 * 1024,
	maxAudioSeconds: 1800,
	maxPdfBytes: 20 * 1024 * 1024,
	maxPdfPages: 60,
	maxPdfImages: 8,
	maxImageBytes: 10 * 1024 * 1024,
	maxOfficeBytes: 20 * 1024 * 1024,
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

	return {
		text: body.text,
		note: {
			source: "pdf",
			detail: file.name,
			pages,
			scannedPages: typeof body.scannedPages === "number" ? body.scannedPages : undefined,
			emptyPages: typeof body.emptyPages === "number" ? body.emptyPages : undefined,
			skippedPages: typeof body.skippedVision === "number" ? body.skippedVision : undefined,
			imagesRead: typeof body.imagesRead === "number" ? body.imagesRead : undefined,
			imagesSkipped: typeof body.imagesSkipped === "number" ? body.imagesSkipped : undefined,
		},
	};
}

/**
 * Uploads one picture (a whiteboard photo, a screenshot of a slide) and returns the text the vision
 * model read. One image is one model call, so the file's size is refused before the call.
 */
export async function uploadImage(file: File): Promise<{ text: string; note: IngestNote }> {
	const form = new FormData();
	form.set("file", file);
	const res = await fetch(apiUrl("/ingest/image"), { method: "POST", body: form });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.text !== "string") throw new IngestError("the image reply was malformed", res.status);
	return {
		text: body.text,
		note: {
			source: "image",
			detail: file.name,
			model: typeof body.provider === "string" ? body.provider : undefined,
		},
	};
}

/**
 * Uploads a Word or PowerPoint file. The server reads the package's own XML, so this costs no model
 * call; a deck that only holds pictures comes back as a 422 telling the learner to export a PDF.
 */
export async function uploadOffice(file: File): Promise<{ text: string; note: IngestNote }> {
	const lower = file.name.toLowerCase();
	const format = lower.endsWith(".pptx") ? "pptx" : "docx";
	const form = new FormData();
	form.set("file", file);
	const res = await fetch(apiUrl("/ingest/office"), { method: "POST", body: form });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.text !== "string") throw new IngestError("the Office reply was malformed", res.status);
	return {
		text: body.text,
		note: {
			source: format,
			detail: file.name,
			slides: typeof body.pageCount === "number" ? body.pageCount : undefined,
			pictures: typeof body.pictures === "number" ? body.pictures : undefined,
		},
	};
}

/** Uploads an audio file or recording and returns the transcript plus what the provider reported. */
export async function uploadAudio(blob: Blob, filename: string, language: string): Promise<{ text: string; note: IngestNote }> {
	const form = new FormData();
	form.set("file", new File([blob], filename, { type: blob.type || "application/octet-stream" }));
	const query = language && language !== "auto" ? `?language=${encodeURIComponent(language)}` : "";
	const res = await fetch(apiUrl(`/ingest/transcribe${query}`), { method: "POST", body: form });
	if (!res.ok) throw await readError(res);
	const body: unknown = await res.json().catch(() => null);
	if (!isRecord(body) || typeof body.text !== "string") throw new IngestError("the transcription reply was malformed", res.status);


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

/**
 * Reads what this deployment accepts, so the UI refuses early with the server's own numbers.
 *
 * `/api/ingest/limits` is the source of truth for the upload caps (it echoes `ingest-limits.ts`),
 * and `/api/health` carries the transcript cap. Both are cheap GETs and either may fail without
 * blocking the screen: the server still validates, and the fallbacks match the defaults.
 */
export async function fetchIngestLimits(): Promise<{ limits: IngestLimits; transcriptCap: number }> {
	const number = (value: unknown, fallback: number) => (typeof value === "number" && value > 0 ? value : fallback);
	const [limitsBody, healthBody] = await Promise.all([
		fetch(apiUrl("/ingest/limits"))
			.then((res) => (res.ok ? res.json() : null))
			.catch(() => null),
		fetch(apiUrl("/health"))
			.then((res) => (res.ok ? res.json() : null))
			.catch(() => null),
	]);
	const audio = isRecord(limitsBody) && isRecord(limitsBody.audio) ? limitsBody.audio : {};
	const pdf = isRecord(limitsBody) && isRecord(limitsBody.pdf) ? limitsBody.pdf : {};
	const image = isRecord(limitsBody) && isRecord(limitsBody.image) ? limitsBody.image : {};
	const office = isRecord(limitsBody) && isRecord(limitsBody.office) ? limitsBody.office : {};
	const health = isRecord(healthBody) && isRecord(healthBody.limits) ? healthBody.limits : {};
	return {
		limits: {
			maxAudioBytes: number(audio.maxBytes, FALLBACK_LIMITS.maxAudioBytes),
			maxAudioSeconds: number(audio.maxSeconds, FALLBACK_LIMITS.maxAudioSeconds),
			maxPdfBytes: number(pdf.maxBytes, FALLBACK_LIMITS.maxPdfBytes),
			maxPdfPages: number(pdf.maxPages, FALLBACK_LIMITS.maxPdfPages),
			maxPdfImages: FALLBACK_LIMITS.maxPdfImages,
			maxImageBytes: number(image.maxBytes, FALLBACK_LIMITS.maxImageBytes),
			maxOfficeBytes: number(office.maxBytes, FALLBACK_LIMITS.maxOfficeBytes),
		},
		transcriptCap: number(health.maxTranscriptChars, 60_000),
	};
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

/** What the server accepts as a source kind (`apps/api/src/lib/sources.ts`). */
export type MaterialKind = "audio" | "pdf" | "text" | "image" | "docx" | "pptx";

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

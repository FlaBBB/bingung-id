/**
 * Audio → transcript. The domain half of the audio ingest path.
 *
 * It owns what the product promises about a recording: what files are accepted, what the length
 * limit is, and that a silent or unintelligible recording is reported as a speech problem rather
 * than handed to the drafting pipeline as an empty transcript (agent-prd §5: a tool may not invent
 * text, and a fake map is worse than an honest failure).
 *
 * The transcription itself is a capability; this module never talks to a vendor.
 */

import type { IngestLimits } from "@/lib/ingest-limits.ts";
import type { TranscribeProvider, Transcript } from "@/providers/contract.ts";

export type AudioInput = { data: Uint8Array; mimeType: string; filename: string };

/**
 * What the browser and the CLI are allowed to send. Mirrors the provider's decodable formats, plus
 * the containers an Indonesian lecture recording actually arrives in: `.amr`/`.3gp` from an Android
 * recorder or a forwarded WhatsApp voice note, and `.aac`/`.opus` from a phone's voice memo app.
 */
export const ACCEPTED_AUDIO: { mime: string; label: string }[] = [
	{ mime: "audio/wav", label: "WAV" },
	{ mime: "audio/x-wav", label: "WAV" },
	{ mime: "audio/wave", label: "WAV" },
	{ mime: "audio/mpeg", label: "MP3" },
	{ mime: "audio/mp3", label: "MP3" },
	{ mime: "audio/mp4", label: "M4A" },
	{ mime: "audio/x-m4a", label: "M4A" },
	{ mime: "audio/m4a", label: "M4A" },
	{ mime: "audio/aac", label: "AAC" },
	{ mime: "audio/x-aac", label: "AAC" },
	{ mime: "audio/amr", label: "AMR / 3GP" },
	{ mime: "audio/3gpp", label: "AMR / 3GP" },
	{ mime: "audio/3gpp2", label: "AMR / 3GP" },
	{ mime: "video/3gpp", label: "AMR / 3GP" },
	{ mime: "audio/webm", label: "WebM / Opus" },
	// MediaRecorder reports an audio-only stream as video/webm on some browsers.
	{ mime: "video/webm", label: "WebM / Opus" },
	{ mime: "audio/ogg", label: "Ogg / Opus" },
	{ mime: "audio/opus", label: "Ogg / Opus" },
	{ mime: "audio/flac", label: "FLAC" },
	{ mime: "audio/x-flac", label: "FLAC" },
];

/**
 * Extensions accepted in the file picker. A phone recorder often hands the browser an empty or
 * generic type (`application/octet-stream`) for `.amr`/`.3gp`, so the extension is a second door.
 */
const ACCEPTED_EXTENSIONS = [".wav", ".mp3", ".m4a", ".mp4", ".aac", ".amr", ".3gp", ".3ga", ".webm", ".ogg", ".oga", ".opus", ".flac"];

export const ACCEPT_ATTRIBUTE = [...ACCEPTED_AUDIO.map((entry) => entry.mime), ...ACCEPTED_EXTENSIONS].join(",");

/** The browser's label list for the UI, de-duplicated. */
export const ACCEPTED_AUDIO_LABELS = [...new Set(ACCEPTED_AUDIO.map((entry) => entry.label))];

export function isAcceptedAudio(mimeType: string): boolean {
	const mime = mimeType.toLowerCase().split(";")[0]!.trim();
	return ACCEPTED_AUDIO.some((entry) => entry.mime === mime);
}

/**
 * The MIME type a file is sent as, from its reported type or, when the browser reported none, from
 * its extension. An unknown `.amr` must not be refused merely because the browser said nothing.
 */
export function effectiveAudioMime(mimeType: string, filename: string): string {
	const declared = mimeType.toLowerCase().split(";")[0]!.trim();
	if (declared !== "" && declared !== "application/octet-stream") return declared;
	const ext = (/\.[a-z0-9]+$/.exec(filename.toLowerCase())?.[0] ?? "") as string;
	return EXTENSION_MIME[ext] ?? declared;
}

const EXTENSION_MIME: Record<string, string> = {
	".wav": "audio/wav",
	".mp3": "audio/mpeg",
	".m4a": "audio/mp4",
	".mp4": "audio/mp4",
	".aac": "audio/aac",
	".amr": "audio/amr",
	".3gp": "audio/3gpp",
	".3ga": "audio/3gpp",
	".webm": "audio/webm",
	".ogg": "audio/ogg",
	".oga": "audio/ogg",
	".opus": "audio/ogg",
	".flac": "audio/flac",
};

/** A sentence fit for a learner: what is wrong and what to do next. */
export type IngestProblem = { status: number; error: string; hint?: string };

/** Cheap checks before anything is uploaded (size, container type). */
export function audioUploadProblem(input: AudioInput, limits: IngestLimits): IngestProblem | null {
	if (input.data.byteLength === 0) {
		return { status: 400, error: "The audio file is empty.", hint: "Record again, or pick a different file." };
	}
	if (input.data.byteLength > limits.maxAudioBytes) {
		const mb = (n: number) => (n / 1024 / 1024).toFixed(0);
		return {
			status: 413,
			error: `The recording is ${mb(input.data.byteLength)} MB; this server accepts up to ${mb(limits.maxAudioBytes)} MB.`,
			hint: "Trim it to one lecture, or raise MAX_AUDIO_BYTES on the server.",
		};
	}
	if (!isAcceptedAudio(effectiveAudioMime(input.mimeType, input.filename))) {
		return {
			status: 415,
			error: `"${input.mimeType || "unknown"}" is not an audio format this server can transcribe.`,
			hint: `Send one of: ${ACCEPTED_AUDIO_LABELS.join(", ")}.`,
		};
	}
	return null;
}

export type TranscribeOutcome = {
	transcript: Transcript;
	/** Characters per second of audio: a rough readability signal shown with the result. */
	charsPerSecond: number | null;
	/** Terms worth checking, found in the transcript: the notation speech-to-text mangles most. */
	notation: string[];
	/** True when the audio was longer than the policy allows; reported, never silently truncated. */
	overDuration: boolean;
};

/** Notation a lecture says aloud and a transcript must still carry ("O of n log n" → "O(n log n)"). */
const NOTATION = /\bO\([^)]{1,12}\)|\b[a-z]\w*\[[^\]]{1,8}\]|\b[A-Z]{2,6}\b/g;

/**
 * Runs the transcription and judges whether it is usable as a transcript.
 *
 * A transcript that is empty, or that is only a few characters per second of speech, means the
 * audio was silent, noisy or in a language the model could not follow. That is a speech problem and
 * it is reported as one; drafting a concept map from a handful of words would produce a map about
 * nothing, which agent-prd invariant 1 forbids.
 */
export async function transcribeAudio(args: {
	input: AudioInput;
	provider: TranscribeProvider;
	config: Parameters<TranscribeProvider["transcribe"]>[1];
	limits: IngestLimits;
	language?: string;
	signal?: AbortSignal;
	tracer?: Parameters<TranscribeProvider["transcribe"]>[0]["tracer"];
}): Promise<TranscribeOutcome> {
	const transcript = await args.provider.transcribe(
		{
			data: args.input.data,
			mimeType: args.input.mimeType,
			filename: args.input.filename,
			language: args.language,
			signal: args.signal,
			tracer: args.tracer,
			label: "transcribe",
		},
		args.config,
	);

	const duration = transcript.durationSec;
	const charsPerSecond = duration && duration > 0 ? Number((transcript.text.length / duration).toFixed(2)) : null;
	const overDuration = duration !== null && duration > args.limits.maxAudioSeconds;

	// Spoken lecture is roughly 12–20 characters per second. Two characters per second over a long
	// recording is noise, not speech; but a 30-second clip can honestly carry one sentence, so the
	// density rule only applies to audio long enough for it to mean something.
	if (transcript.text.length === 0) {
		throw new NoSpeechError("No speech was recognised in this recording.", transcript);
	}
	const long = (duration ?? 0) >= 60;
	if (charsPerSecond !== null && long && charsPerSecond < 2) {
		throw new NoSpeechError(
			`Only ${transcript.text.length} characters came out of ${Math.round(duration ?? 0)} s of audio, so this is not a usable transcript.`,
			transcript,
		);
	}

	const notation = [...new Set(transcript.text.match(NOTATION) ?? [])].slice(0, 20);
	return { transcript, charsPerSecond, notation, overDuration };
}

/** The audio had no recognisable speech. A user-facing condition, not an outage. */
export class NoSpeechError extends Error {
	override readonly name = "NoSpeechError";
	readonly transcript: Transcript;

	constructor(message: string, transcript: Transcript) {
		super(message);
		this.transcript = transcript;
	}
}

/**
 * Upload limits for the playground's ingest routes.
 *
 * These are policy limits (provider cost and context), not parser limits, so they come from the
 * environment and are echoed by `/health` for the UI. The defaults match what the upstream providers
 * accept: transcription bills per audio second and caps the upload, and a PDF page without a text
 * layer costs one vision call, so a 200-page slide deck is refused instead of silently costing money.
 * A diagram embedded in a slide is a picture of its own and is read under its own, smaller budget.
 *
 * The transcript and model-call limits stay where they were (the drafting routes); this file only
 * owns what the new ingest paths added.
 */

export type IngestLimits = {
	/** One audio upload. */
	maxAudioBytes: number;
	/** Audio length; what a lecture recording is, not a whole-semester seminar. */
	maxAudioSeconds: number;
	/** One PDF upload. */
	maxPdfBytes: number;
	/** Pages a PDF may have: each text-less page is one vision call. */
	maxPdfPages: number;
	/** Pictures inside a PDF's text pages that may be read (a diagram, a mind map on a slide). */
	maxPdfImages: number;
	/** One image upload. */
	maxImageBytes: number;
	/** One DOCX/PPTX upload. */
	maxOfficeBytes: number;
	/** Characters kept from one Office document; the rest is cut and the reply says so. */
	maxOfficeTextChars: number;
	/** One transcription or page-read call. */
	ingestTimeoutMs: number;
};

/** A positive finite number from the environment, or the fallback (an empty value never means 0). */
function positive(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
	const raw = env[name]?.trim();
	if (raw === undefined || raw === "") return fallback;
	const parsed = Number(raw);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function ingestLimits(env: NodeJS.ProcessEnv = process.env): IngestLimits {
	return {
		maxAudioBytes: positive(env, "MAX_AUDIO_BYTES", 20 * 1024 * 1024),
		maxAudioSeconds: positive(env, "MAX_AUDIO_SECONDS", 1800),
		maxPdfBytes: positive(env, "MAX_PDF_BYTES", 20 * 1024 * 1024),
		maxPdfPages: positive(env, "MAX_PDF_PAGES", 60),
		maxPdfImages: positive(env, "MAX_PDF_IMAGES", 8),
		maxImageBytes: positive(env, "MAX_IMAGE_BYTES", 10 * 1024 * 1024),
		maxOfficeBytes: positive(env, "MAX_OFFICE_BYTES", 20 * 1024 * 1024),
		maxOfficeTextChars: positive(env, "MAX_OFFICE_TEXT_CHARS", 120_000),
		ingestTimeoutMs: positive(env, "INGEST_TIMEOUT_MS", 120_000),
	};
}

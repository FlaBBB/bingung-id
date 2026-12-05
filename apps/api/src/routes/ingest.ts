/**
 * Ingest routes: audio → transcript, PDF / image / Office → text.
 *
 * Each ends at the same place `/extract` starts: a plain transcript string. No route here bypasses
 * grounding or the repair loop (agent-prd §5) — they only turn a file into the text that flow needs.
 *
 * The reading itself lives in `ingest/extract.ts`, because the deferred upload path
 * (`POST /api/uploads` → `POST /api/runs`) calls the same function when a run starts. Two copies of
 * "which pages cost a call" and "what does a learner read when this fails" would drift apart within a
 * week.
 */

import { Elysia } from "elysia";
import { ACCEPT_ATTRIBUTE, ACCEPTED_AUDIO_LABELS } from "@/ingest/audio.ts";
import { extractUpload, type ExtractKind } from "@/ingest/extract.ts";
import { IMAGE_ACCEPT, IMAGE_LABELS } from "@/ingest/image.ts";
import { OFFICE_ACCEPT, officeFormat } from "@/ingest/office.ts";
import { ingestLimits } from "@/lib/ingest-limits.ts";
import { clientIp, enterLlmGate, refusedReply } from "@/lib/llm-gate.ts";
import { readUploadForm } from "@/lib/multipart.ts";
import { providerStatus } from "@/providers/registry.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";

type Reply = { status: number; body: Record<string, unknown> };

/** The one file a route reads, answered as the route has always answered it. */
async function ingestOne(request: Request, kind: ExtractKind | "office", language?: string): Promise<Reply> {
	const limits = ingestLimits(process.env);
	const upload = await readUploadForm(request, "file");
	if ("error" in upload) return { status: 400, body: { error: upload.error } };

	// One URL takes both Office packages; the file's own name says which one it is.
	const resolved: ExtractKind = kind === "office" ? (officeFormat(upload.file.name) ?? "docx") : kind;
	const outcome = await extractUpload(upload.file, resolved, {
		env: process.env,
		limits,
		...(language ? { language } : {}),
	});
	if (!outcome.ok) {
		return { status: outcome.status, body: { error: outcome.error, ...(outcome.hint ? { hint: outcome.hint } : {}) } };
	}
	// `detail` is the kind's own provenance (pages, format, provider…), so every route keeps the reply
	// shape its client already parses.
	return { status: 200, body: { text: outcome.text, ...outcome.detail, trace: outcome.trace } };
}

/**
 * Material ingestion: audio → transcript, PDF / picture / Office → text.
 *
 * Mounted under `/api/ingest`. Every route is behind `{ auth: true }` because every capability costs
 * money — transcription bills per audio second and every image or page without a text layer costs a
 * vision call — so an anonymous caller must not be able to spend the operator's budget.
 *
 * These are the synchronous doors: a client that wants the text now (the learner flow, a script,
 * `curl`) posts a file and waits. `/app` uses `/api/uploads` instead so the wait happens at build time.
 */
export const ingestRoutes = new Elysia({ name: "ingest" })
	.use(authPlugin)
	.guard({ auth: true })
	/**
	 * POST /api/ingest/transcribe
	 * multipart: file=<audio>[, language=id|en|auto]
	 * → { text, language, durationSec, segments, model, charsPerSecond, notation[], transcriptQuality }
	 */
	.post("/api/ingest/transcribe", async ({ request, set, user }) => {
		const gate = await enterLlmGate(user.id, clientIp(request.headers));
		if (!gate.ok) return refusedReply(set, gate);
		try {
			const rawLanguage = (new URL(request.url).searchParams.get("language") ?? "auto").toLowerCase();
			const reply = await ingestOne(request, "audio", rawLanguage);
			set.status = reply.status;
			return reply.body;
		} finally {
			gate.release();
		}
	})

	/**
	 * POST /api/ingest/pdf
	 * multipart: file=<pdf>
	 * → { text, pageCount, scannedPages, emptyPages, pages[{ number, source, chars }] }
	 *
	 * The text layer is used wherever it exists; only pages without one cost a vision call. The read
	 * goes through the spending gate anyway: whether a page costs a call is only known after reading it.
	 */
	.post("/api/ingest/pdf", async ({ request, set, user }) => {
		const gate = await enterLlmGate(user.id, clientIp(request.headers));
		if (!gate.ok) return refusedReply(set, gate);
		try {
			const reply = await ingestOne(request, "pdf");
			set.status = reply.status;
			return reply.body;
		} finally {
			gate.release();
		}
	})

	/**
	 * POST /api/ingest/image
	 * multipart: file=<png|jpeg|webp|gif>
	 * → { text, chars, width, height, rotation, provider }
	 *
	 * The photo of a whiteboard, the screenshot of a slide, the picture of a diagram: the material a
	 * student actually has when they did not download anything. One image is one vision call, so the
	 * size is capped before the call.
	 */
	.post("/api/ingest/image", async ({ request, set, user }) => {
		const gate = await enterLlmGate(user.id, clientIp(request.headers));
		if (!gate.ok) return refusedReply(set, gate);
		try {
			const reply = await ingestOne(request, "image");
			set.status = reply.status;
			return reply.body;
		} finally {
			gate.release();
		}
	})

	/**
	 * POST /api/ingest/office
	 * multipart: file=<.docx|.pptx>
	 * → { text, chars, format, pageCount, pictures, title? }
	 *
	 * Text is read out of the package itself, so this route costs no model call. A picture-only deck
	 * answers 422 with the way to get its content (export as PDF, which the picture reader handles)
	 * rather than an empty transcript.
	 */
	.post("/api/ingest/office", async ({ request, set }) => {
		const reply = await ingestOne(request, "office");
		set.status = reply.status;
		return reply.body;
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
			image: { accepted: IMAGE_LABELS, accept: IMAGE_ACCEPT, maxBytes: limits.maxImageBytes },
			office: { accept: OFFICE_ACCEPT, maxBytes: limits.maxOfficeBytes },
			providers: providerStatus(process.env),
		};
	});

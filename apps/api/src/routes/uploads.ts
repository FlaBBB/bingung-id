import { Elysia } from "elysia";
import { kindOfUpload, maxBytesFor } from "@/ingest/extract.ts";
import { isLegacyOffice } from "@/ingest/office.ts";
import { ingestLimits } from "@/lib/ingest-limits.ts";
import { readUploadForm, textField } from "@/lib/multipart.ts";
import { removeUpload, saveUpload, UPLOAD_TTL_MS } from "@/lib/uploads.ts";
import { localPlugin } from "@/routes/local-plugin.ts";

/**
 * Attachments that are stored now and read later.
 *
 * A drop is bytes plus metadata — no PDF parse, no vision call, no model — so the answer comes back in
 * milliseconds even for a deck that takes a minute to read. `POST /api/topics` and `POST /api/runs`
 * take the returned id in a source (`{ kind, label, uploadId }`) and read the file there, where the
 * wait belongs to a process the learner started. Reading at upload time is what made a 38-page deck
 * freeze the drop handler for ~54 s.
 *
 * The response names the kind the server detected from the bytes, so the client does not have to
 * trust an extension; a file this server cannot read is refused here, before anything is stored.
 */
export const uploadRoutes = new Elysia({ name: "uploads" })
	.use(localPlugin)
	// A session in production; the fixed local identity on `/app`'s own machine, where the
	// workbench is the only caller and asking it to sign in would defeat the point.
	.guard({ localAuth: true })
	/**
	 * POST /api/uploads
	 * multipart: file=<any supported>[, language=id|en|auto]
	 * → { id, kind, label, bytes, expiresInMs }
	 */
	.post("/api/uploads", async ({ request, set, user }) => {
		const limits = ingestLimits(process.env);
		const upload = await readUploadForm(request, "file");
		if ("error" in upload) {
			set.status = 400;
			return { error: upload.error };
		}
		const { file, form } = upload;
		if (file.data.byteLength === 0) {
			set.status = 400;
			return { error: "That file is empty." };
		}

		const kind = kindOfUpload(file.name, file.type, file.data);
		if (!kind) {
			set.status = 415;
			return isLegacyOffice(file.name)
				? {
						error: "That is an old Word/PowerPoint file (.doc/.ppt); this server reads .docx and .pptx.",
						hint: "Save it as .docx/.pptx (Or: File → Save As), or export it to PDF.",
					}
				: {
						error: "That file type cannot be read.",
						hint: "Send a PDF, a .docx, a .pptx, a picture (PNG/JPEG/WebP/GIF) or audio.",
					};
		}

		const cap = maxBytesFor(kind, limits);
		if (file.data.byteLength > cap) {
			set.status = 413;
			return {
				error: `This file is ${Math.round(file.data.byteLength / 1024 / 1024)} MB; this kind is read up to ${Math.round(cap / 1024 / 1024)} MB.`,
				hint: "Compress it, split it, or raise the limit on the server.",
			};
		}

		// The transcription language is a property of the recording, so it travels with the file; a
		// language on a PDF is ignored rather than refused.
		const language = kind === "audio" ? textField(form, "language") : undefined;
		const record = await saveUpload(
			{ userId: user.id, kind, label: file.name, mimeType: file.type, data: file.data, ...(language ? { language } : {}) },
			process.env,
		);
		return {
			id: record.id,
			kind: record.kind,
			label: record.label,
			bytes: record.bytes,
			expiresInMs: UPLOAD_TTL_MS,
		};
	})
	/**
	 * DELETE /api/uploads/:id
	 * Removes an attachment the learner took back before building.
	 */
	.delete("/api/uploads/:id", async ({ params, set, user }) => {
		const removed = await removeUpload(params.id, user.id, process.env);
		if (!removed) {
			set.status = 404;
			return { error: "That attachment is no longer on this server." };
		}
		return { ok: true };
	});

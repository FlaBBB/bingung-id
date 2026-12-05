import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { extractUpload, type ExtractKind, type IngestFile } from "@/ingest/extract.ts";
import { ingestLimits } from "@/lib/ingest-limits.ts";
import type { SourceProblem } from "@/lib/sources.ts";
import type { TraceEvent } from "@/lib/trace.ts";

/**
 * Deferred reads: a file is stored when it is dropped and read when a run starts.
 *
 * The workbench used to read every attachment at upload time, so a 38-page deck with eight diagrams
 * held the drop handler for ~54 s before the learner saw the file at all. A drop now stores bytes and
 * answers in milliseconds; `POST /api/topics` and `POST /api/runs` resolve the id and read the file
 * there, where the wait belongs to a process the learner started and can watch.
 *
 * Storage is the local `.data/uploads` directory beside the SQLite file — the deployment already keeps
 * a writable volume for the database, and this is cached input, not a record. Files expire after a
 * day and are swept on the next upload; the extracted text is cached in memory for half an hour so the
 * topic gate and the build read a PDF once, not twice.
 */

export type UploadRecord = {
	id: string;
	userId: string;
	kind: ExtractKind;
	/** What the learner recognises: the file's own name. */
	label: string;
	mimeType: string;
	bytes: number;
	/** Transcription language for audio, captured at upload time. */
	language?: string;
	createdAt: number;
};

export type ResolvedUpload =
	| { ok: true; source: { kind: ExtractKind; label: string; text: string }; trace: TraceEvent[] }
	| { ok: false; status: number; error: string; hint?: string };

/** How long an unbuilt upload is kept. A day covers "dropped last night, built this morning". */
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
/** How long the extracted text is reused between the topic gate and the build. */
const EXTRACTED_TTL_MS = 30 * 60 * 1000;
const EXTRACTED_LIMIT = 32;

/**
 * `UPLOAD_DIR`, else `$STORAGE_DIR/uploads`, else `.data/uploads`.
 *
 * Read at call time so a test can point it elsewhere. `STORAGE_DIR` is the variable `.env.example`
 * already documents as "storage for uploaded material"; it only ever names the parent here, so a
 * deployment that already sets it gets a working upload directory without another knob.
 */
export function uploadDir(env: NodeJS.ProcessEnv = process.env): string {
	const explicit = env.UPLOAD_DIR?.trim();
	if (explicit) return explicit;
	const storage = env.STORAGE_DIR?.trim();
	return storage ? join(storage, "uploads") : join(process.cwd(), ".data/uploads");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The id arrives from a client, so it is checked before it is turned into a path. */
export function isUploadId(value: unknown): value is string {
	return typeof value === "string" && UUID.test(value);
}

export async function saveUpload(
	input: { userId: string; kind: ExtractKind; label: string; mimeType: string; data: Uint8Array; language?: string },
	env: NodeJS.ProcessEnv = process.env,
): Promise<UploadRecord> {
	const dir = uploadDir(env);
	await mkdir(dir, { recursive: true });
	const id = randomUUID();
	const record: UploadRecord = {
		id,
		userId: input.userId,
		kind: input.kind,
		label: input.label.slice(0, 160),
		mimeType: input.mimeType,
		bytes: input.data.byteLength,
		...(input.language ? { language: input.language } : {}),
		createdAt: Date.now(),
	};
	// Bytes first: a metadata file that exists always points at its own data.
	await writeFile(join(dir, `${id}.bin`), input.data);
	await writeFile(join(dir, `${id}.json`), JSON.stringify(record), "utf8");
	// Fire and forget: a stale file from yesterday must never delay or fail today's drop.
	void sweepUploads(dir).catch(() => {});
	return record;
}

export async function loadUpload(
	id: string,
	userId: string,
	env: NodeJS.ProcessEnv = process.env,
): Promise<{ record: UploadRecord; file: IngestFile } | null> {
	if (!isUploadId(id)) return null;
	const dir = uploadDir(env);
	try {
		const record = JSON.parse(await readFile(join(dir, `${id}.json`), "utf8")) as UploadRecord;
		// An id from another account is not found, not forbidden: the caller must not learn it exists.
		if (record.userId !== userId) return null;
		if (Date.now() - record.createdAt > UPLOAD_TTL_MS) return null;
		const data = new Uint8Array(await readFile(join(dir, `${id}.bin`)));
		return { record, file: { data, name: record.label, type: record.mimeType } };
	} catch {
		return null;
	}
}

export async function removeUpload(id: string, userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
	const found = await loadUpload(id, userId, env);
	if (!found) return false;
	forgetExtracted(id);
	const dir = uploadDir(env);
	await rm(join(dir, `${id}.bin`), { force: true });
	await rm(join(dir, `${id}.json`), { force: true });
	return true;
}

/** Drops metadata (and with it the data) older than the TTL. Cheap: the directory holds a handful. */
export async function sweepUploads(dir: string, now: number = Date.now()): Promise<void> {
	const entries = await readdir(dir).catch(() => []);
	for (const entry of entries) {
		if (!entry.endsWith(".json")) continue;
		const path = join(dir, entry);
		const info = await stat(path).catch(() => null);
		if (!info || now - info.mtimeMs <= UPLOAD_TTL_MS) continue;
		const id = entry.slice(0, -".json".length);
		await rm(join(dir, `${id}.bin`), { force: true }).catch(() => {});
		await rm(path, { force: true }).catch(() => {});
	}
}

/** What a stored upload turns into: one source's text and the trace of how it was read. */
type ReadUpload = { kind: ExtractKind; label: string; text: string; trace: TraceEvent[] };

/** In-flight and finished extractions, so a gate and a build share one vision call. */
const extracted = new Map<string, { at: number; result: Promise<ReadUpload | SourceProblem> }>();

/** For tests and for a deleted upload: the next resolve reads the file again. */
export function forgetExtracted(id?: string): void {
	if (id === undefined) extracted.clear();
	else extracted.delete(id);
}

async function read(uploadId: string, userId: string, env: NodeJS.ProcessEnv): Promise<ReadUpload | SourceProblem> {
	const found = await loadUpload(uploadId, userId, env);
	if (!found) {
		return {
			status: 404,
			error: "That attachment is no longer on this server.",
			hint: "Attach the file again; uploads expire after a day.",
		};
	}
	const outcome = await extractUpload(found.file, found.record.kind, {
		env,
		limits: ingestLimits(env),
		...(found.record.language ? { language: found.record.language } : {}),
	});
	if (!outcome.ok) {
		return { status: outcome.status, error: outcome.error, ...(outcome.hint ? { hint: outcome.hint } : {}) };
	}
	return { kind: found.record.kind, label: found.record.label, text: outcome.text, trace: outcome.trace };
}

/**
 * The text of one stored upload, read on first use.
 *
 * Concurrent requests for the same id share one promise, so opening a build while the topic gate is
 * still reading cannot bill the vision model twice. A failed read is not cached: a provider that was
 * down for a second must not poison the attachment.
 */
export async function resolveUpload(
	uploadId: string,
	userId: string,
	env: NodeJS.ProcessEnv = process.env,
): Promise<ResolvedUpload> {
	let entry = extracted.get(uploadId);
	if (!entry || Date.now() - entry.at >= EXTRACTED_TTL_MS) {
		entry = { at: Date.now(), result: read(uploadId, userId, env) };
		// Oldest first: a Map iterates in insertion order, and this cache only ever holds a few.
		if (extracted.size >= EXTRACTED_LIMIT) {
			const oldest = extracted.keys().next().value;
			if (oldest !== undefined) extracted.delete(oldest);
		}
		extracted.set(uploadId, entry);
	}

	const result = await entry.result;
	if ("status" in result) {
		extracted.delete(uploadId);
		return { ok: false, status: result.status, error: result.error, ...(result.hint ? { hint: result.hint } : {}) };
	}
	return { ok: true, source: { kind: result.kind, label: result.label, text: result.text }, trace: result.trace };
}

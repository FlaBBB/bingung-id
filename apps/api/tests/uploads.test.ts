import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { app } from "@/index.ts";
import { forgetExtracted, resolveUpload } from "@/lib/uploads.ts";

/**
 * A drop stores bytes; the run reads them.
 *
 * The contract these tests hold: `POST /api/uploads` never reads the file (no parse, no model, no
 * `text` in the reply), the id is owned by the account that uploaded it, and the reading happens when
 * a source with that id is resolved — which is exactly what `/api/topics` and `/api/runs` do.
 */

const dir = join(import.meta.dir, "../../.data/test-uploads");
const env = { ...process.env, UPLOAD_DIR: dir };
const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", name)));

let counter = 0;
const uniqueEmail = () => `uploads${(counter += 1)}-${Date.now()}@example.com`;

async function signUp(): Promise<{ cookie: string; userId: string }> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Uploads", email: uniqueEmail(), password: "password123" }),
		}),
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as { user?: { id?: string } };
	return { cookie: response.headers.get("set-cookie")!.split(";")[0]!, userId: body.user?.id ?? "" };
}

async function upload(cookie: string, bytes: Uint8Array, name: string, type: string) {
	const form = new FormData();
	form.set("file", new File([bytes], name, { type }));
	return app.handle(
		new Request("http://localhost:3000/api/uploads", { method: "POST", headers: { cookie }, body: form }),
	);
}

const previous = process.env.UPLOAD_DIR;

beforeAll(() => {
	process.env.UPLOAD_DIR = dir;
	forgetExtracted();
});

afterAll(async () => {
	if (previous === undefined) delete process.env.UPLOAD_DIR;
	else process.env.UPLOAD_DIR = previous;
	forgetExtracted();
	await rm(dir, { recursive: true, force: true });
});

describe("POST /api/uploads", () => {
	test("stores a PDF and answers with an id, not with its text", async () => {
		const { cookie } = await signUp();
		const bytes = fixture("text-layer.pdf");
		const response = await upload(cookie, bytes, "lecture.pdf", "application/pdf");
		expect(response.status).toBe(200);
		const body = (await response.json()) as Record<string, unknown>;
		expect(typeof body.id).toBe("string");
		expect(body.kind).toBe("pdf");
		expect(body.bytes).toBe(bytes.byteLength);
		// The whole point: nothing was read on the way in.
		expect("text" in body).toBe(false);
		expect("chars" in body).toBe(false);
	});

	test("an anonymous caller is the local workbench, but only on a local process", async () => {
		// `/app` needs no sign-in where it runs (lib/prototype-mode.ts): the workbench itself is the
		// caller. A deployed build keeps the old answer, because there is no workbench to serve.
		const local = await upload("", fixture("text-layer.pdf"), "lecture.pdf", "application/pdf");
		expect(local.status).toBe(200);

		process.env.PROTOTYPE = "off";
		try {
			const refused = await upload("", fixture("text-layer.pdf"), "lecture.pdf", "application/pdf");
			expect(refused.status).toBe(401);
		} finally {
			delete process.env.PROTOTYPE;
		}
	});

	test("a file this server cannot read is refused before it is stored", async () => {
		const { cookie } = await signUp();
		const response = await upload(cookie, new TextEncoder().encode("just a note"), "notes.txt", "text/plain");
		expect(response.status).toBe(415);
		const body = (await response.json()) as { error?: string };
		expect(body.error).toContain("cannot be read");
	});

	test("a .docx is stored as a document", async () => {
		const { cookie } = await signUp();
		const response = await upload(cookie, fixture("handout.docx"), "handout.docx", "");
		expect(response.status).toBe(200);
		const body = (await response.json()) as { kind?: string };
		expect(body.kind).toBe("docx");
	});
});

describe("reading a stored upload", () => {
	test("the text appears when it is resolved, not before", async () => {
		const { cookie, userId } = await signUp();
		const response = await upload(cookie, fixture("text-layer.pdf"), "lecture.pdf", "application/pdf");
		const { id } = (await response.json()) as { id: string };

		const resolved = await resolveUpload(id, userId, env);
		expect(resolved.ok).toBe(true);
		if (!resolved.ok) return;
		expect(resolved.source.kind).toBe("pdf");
		expect(resolved.source.label).toBe("lecture.pdf");
		expect(resolved.source.text.length).toBeGreaterThan(20);
		expect(Array.isArray(resolved.trace)).toBe(true);
	});

	test("a document is read from its own XML, so resolving costs no model call", async () => {
		const { cookie, userId } = await signUp();
		const response = await upload(cookie, fixture("handout.docx"), "handout.docx", "");
		const { id } = (await response.json()) as { id: string };
		const resolved = await resolveUpload(id, userId, env);
		expect(resolved.ok).toBe(true);
		if (resolved.ok) expect(resolved.source.text.length).toBeGreaterThan(20);
	});

	test("an id from another account is not found, not forbidden", async () => {
		const { cookie } = await signUp();
		const response = await upload(cookie, fixture("text-layer.pdf"), "lecture.pdf", "application/pdf");
		const { id } = (await response.json()) as { id: string };
		const resolved = await resolveUpload(id, "some-other-user", env);
		expect(resolved.ok).toBe(false);
		if (!resolved.ok) expect(resolved.status).toBe(404);
	});

	test("a deleted attachment is gone for the run that still references it", async () => {
		const { cookie, userId } = await signUp();
		const response = await upload(cookie, fixture("text-layer.pdf"), "lecture.pdf", "application/pdf");
		const { id } = (await response.json()) as { id: string };
		const deleted = await app.handle(
			new Request(`http://localhost:3000/api/uploads/${id}`, { method: "DELETE", headers: { cookie } }),
		);
		expect(deleted.status).toBe(200);
		const resolved = await resolveUpload(id, userId, env);
		expect(resolved.ok).toBe(false);
		if (!resolved.ok) expect(resolved.status).toBe(404);
	});

	test("an id that was never issued is refused without touching the disk", async () => {
		const resolved = await resolveUpload("../../etc/passwd", "anyone", env);
		expect(resolved.ok).toBe(false);
		if (!resolved.ok) expect(resolved.status).toBe(404);
	});
});

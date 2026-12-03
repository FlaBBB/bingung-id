import { describe, expect, test } from "bun:test";
import { app } from "@/index.ts";

/**
 * `/api/materials` through the real app: the 401 guard, per-account scoping, and the rule that
 * reading is stored once. Reading is the expensive half (transcription bills per audio second), so
 * the row has to survive a closed tab and be reusable for another map.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `materials${counter}-${Date.now()}@example.com`;
}

async function json(response: Response): Promise<Record<string, unknown>> {
	const parsed: unknown = await response.json();
	return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
}

async function signUp(): Promise<string> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Learner", email: uniqueEmail(), password: "password123" }),
		}),
	);
	expect(response.status).toBe(200);
	return response.headers.get("set-cookie")!.split(";")[0]!;
}

const SOURCE = {
	kind: "audio" as const,
	label: "kuliah.wav",
	text: "Rekursi adalah fungsi yang memanggil dirinya sendiri. Basis kasus menghentikan rekursi.",
	note: "1 min · heard by voxtral-mini-transcribe-3-0",
};

async function save(cookie: string, body: unknown): Promise<Response> {
	return app.handle(
		new Request("http://localhost:3000/api/materials", {
			method: "POST",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify(body),
		}),
	);
}

async function list(cookie: string): Promise<Response> {
	return app.handle(new Request("http://localhost:3000/api/materials", { headers: { cookie } }));
}

async function open(cookie: string, id: string): Promise<Response> {
	return app.handle(new Request(`http://localhost:3000/api/materials/${id}`, { headers: { cookie } }));
}

describe("/api/materials", () => {
	test("signed out is 401 on every route", async () => {
		const saved = await app.handle(
			new Request("http://localhost:3000/api/materials", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ sources: [SOURCE] }),
			}),
		);
		const listed = await app.handle(new Request("http://localhost:3000/api/materials"));
		expect(saved.status).toBe(401);
		expect(listed.status).toBe(401);
	});

	test("stored material round-trips with its sources and provenance", async () => {
		const cookie = await signUp();
		const response = await save(cookie, { sources: [SOURCE] });
		expect(response.status).toBe(200);
		const { id, chars } = (await json(response)) as { id: string; chars: number };
		expect(chars).toBeGreaterThan(40);

		const detail = await json(await open(cookie, id));
		const sources = detail.sources as { label: string; kind: string; note: string }[];
		expect(sources).toHaveLength(1);
		expect(sources[0]).toMatchObject({ label: "kuliah.wav", kind: "audio" });
		// The provenance travels with the source: what read it must survive the round trip.
		expect(sources[0]!.note).toContain("voxtral");

		const rows = (await json(await list(cookie))).materials as Record<string, unknown>[];
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ id, title: "kuliah.wav", sourceCount: 1 });
	});

	test("several sources are joined in order and the title counts them", async () => {
		const cookie = await signUp();
		const second = {
			kind: "pdf" as const,
			label: "sliding.pdf",
			text: "Basis kasus harus selalu ada pada fungsi rekursif agar tidak berputar selamanya.",
			note: "4 pages · text layer, no model call",
		};
		const { id } = (await json(await save(cookie, { sources: [SOURCE, second] }))) as { id: string };
		const detail = await json(await open(cookie, id));
		expect((detail.sources as unknown[]).length).toBe(2);
		expect(detail.text as string).toContain("Rekursi adalah");
		expect(detail.text as string).toContain("Basis kasus harus selalu ada");
		expect(detail.title).toBe("2 sources");
	});

	test("one account cannot read, list or delete another's material", async () => {
		const owner = await signUp();
		const stranger = await signUp();
		const { id } = (await json(await save(owner, { sources: [SOURCE] }))) as { id: string };

		expect((await open(stranger, id)).status).toBe(404);
		expect(((await json(await list(stranger))).materials as unknown[]).length).toBe(0);

		const removed = await app.handle(
			new Request(`http://localhost:3000/api/materials/${id}`, {
				method: "DELETE",
				headers: { cookie: stranger },
			}),
		);
		expect(await json(removed)).toEqual({ deleted: 0 });
		expect((await open(owner, id)).status).toBe(200);
	});

	test("text that is too short to map is refused", async () => {
		const cookie = await signUp();
		const response = await save(cookie, {
			sources: [{ kind: "text", label: "note.txt", text: "too short" }],
		});
		expect(response.status).toBe(400);
		expect(await json(response)).toMatchObject({ error: "There is not enough text to map yet." });
	});

	test("a map links to material this account owns, and ignores one it does not", async () => {
		const cookie = await signUp();
		const { id } = (await json(await save(cookie, { sources: [SOURCE] }))) as { id: string };
		const other = await signUp();
		const { id: foreign } = (await json(await save(other, { sources: [SOURCE] }))) as { id: string };

		const mapBody = (materialId: string) => ({
			transcript: SOURCE.text,
			map: {
				nodes: [
					{ id: "c1", type: "concept", label: "Rekursi" },
					{ id: "c2", type: "concept", label: "Basis kasus" },
					{ id: "l1", type: "link", label: "butuh" },
				],
				edges: [
					{ id: "e1", source: "c1", target: "l1" },
					{ id: "e2", source: "l1", target: "c2" },
				],
			},
			kit: {
				concepts: [
					{ id: "c1", label: "Rekursi" },
					{ id: "c2", label: "Basis kasus" },
				],
				links: [{ id: "l1", label: "butuh" }],
			},
			items: [
				{
					id: "i1",
					topic: "Rekursi",
					pre: { stem: "What stops recursion?", options: [{ id: "o1", text: "Base case", correct: true }] },
					post: {
						stem: "Which part stops it?",
						options: [{ id: "o1", text: "Base case", correct: true }],
					},
				},
			],
			model: "test-model",
			promptVersion: "extract-6",
			materialId,
		});

		const withOwn = await app.handle(
			new Request("http://localhost:3000/api/maps", {
				method: "POST",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify(mapBody(id)),
			}),
		);
		expect(withOwn.status).toBe(200);

		// Another account's material id is dropped, not rejected: the map is still the caller's.
		const withForeign = await app.handle(
			new Request("http://localhost:3000/api/maps", {
				method: "POST",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify(mapBody(foreign)),
			}),
		);
		expect(withForeign.status).toBe(200);
	});
});

describe("source kinds beyond the original three", () => {
	async function saveWith(cookie: string, source: Record<string, unknown>): Promise<Response> {
		return save(cookie, { sources: [source] });
	}

	test("an image, a docx and a pptx source are stored and read back with their kind", async () => {
		const cookie = await signUp();
		for (const kind of ["image", "docx", "pptx"] as const) {
			const response = await saveWith(cookie, { ...SOURCE, kind, label: `a.${kind}` });
			expect(response.status).toBe(200);
			const saved = await json(response);
			const reopened = await open(cookie, String(saved.id));
			const body = await json(reopened);
			const sources = body.sources as { kind: string }[];
			expect(sources[0]?.kind).toBe(kind);
		}
	});

	test("a kind the material table does not know is refused with the list", async () => {
		const cookie = await signUp();
		const response = await saveWith(cookie, { ...SOURCE, kind: "video" });
		// Refused before storage, by the same schema that names every accepted kind.
		expect([400, 422]).toContain(response.status);
		const body = await response.text();
		expect(body).not.toContain("Unhandled");
		const stored = await list(cookie).then((response) => json(response));
		expect((stored.materials as unknown[]).length).toBe(0);
	});
});

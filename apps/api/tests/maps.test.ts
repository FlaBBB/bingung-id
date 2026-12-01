import { describe, expect, test } from "bun:test";
import { app } from "@/index.ts";

/**
 * `/api/maps` through the real app: the 401 guard, per-account scoping, the validation that
 * keeps an impossible row out of the table, and the two write paths the flow depends on
 * (create once, patch each step).
 *
 * The store is `:memory:` (NODE_ENV=test), shared by every import in this process, so each
 * test creates its own account and only asserts on rows it created.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `maps${counter}-${Date.now()}@example.com`;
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

/** The smallest payload `POST /api/maps` accepts: two concepts, one link, one item. */
function mapBody(overrides: Record<string, unknown> = {}) {
	const concept = (id: string, label: string) => ({ id, type: "concept", label });
	return {
		transcript: "Rekursi adalah fungsi yang memanggil dirinya sendiri. Basis kasus menghentikan rekursi.",
		map: {
			nodes: [
				concept("c1", "Rekursi"),
				concept("c2", "Basis kasus"),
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
				post: { stem: "Which part stops it?", options: [{ id: "o1", text: "Base case", correct: true }] },
			},
		],
		model: "test-model",
		promptVersion: "extract-6",
		...overrides,
	};
}

async function create(cookie: string, body: unknown = mapBody()): Promise<Response> {
	return app.handle(
		new Request("http://localhost:3000/api/maps", {
			method: "POST",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify(body),
		}),
	);
}

async function list(cookie?: string): Promise<Response> {
	return app.handle(
		new Request("http://localhost:3000/api/maps", { headers: cookie ? { cookie } : {} }),
	);
}

async function patch(cookie: string, id: string, body: unknown): Promise<Response> {
	return app.handle(
		new Request(`http://localhost:3000/api/maps/${id}`, {
			method: "PATCH",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify(body),
		}),
	);
}

describe("/api/maps", () => {
	test("signed out is 401 on every route", async () => {
		const created = await create("");
		const listed = await list();
		const patched = await patch("", "00000000-0000-0000-0000-000000000000", { title: "x" });
		const removed = await app.handle(
			new Request("http://localhost:3000/api/maps/00000000-0000-0000-0000-000000000000", { method: "DELETE" }),
		);
		expect(created.status).toBe(401);
		expect(listed.status).toBe(401);
		expect(patched.status).toBe(401);
		expect(removed.status).toBe(401);
	});

	test("a map is created, listed and reopened by its owner", async () => {
		const cookie = await signUp();
		const created = await create(cookie);
		expect(created.status).toBe(200);
		const { id } = (await json(created)) as { id: string };
		expect(typeof id).toBe("string");

		const listed = await json(await list(cookie));
		const maps = listed.maps as { id: string; status: string; preTotal: number }[];
		expect(maps).toHaveLength(1);
		expect(maps[0]!.id).toBe(id);
		expect(maps[0]!.status).toBe("active");

		const opened = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { headers: { cookie } }),
		);
		expect(opened.status).toBe(200);
		const body = await json(opened);
		const payload = body.payload as { kit: { concepts: unknown[] }; items: unknown[] };
		expect(payload.kit.concepts).toHaveLength(2);
		expect(payload.items).toHaveLength(1);
	});

	test("the title comes from the item topics, not the first line of the transcript", async () => {
		const cookie = await signUp();
		const created = await json(await create(cookie));
		expect(created.title).toBe("Rekursi");
	});

	test("one account cannot read, patch or delete another account's map", async () => {
		const owner = await signUp();
		const stranger = await signUp();
		const { id } = (await json(await create(owner))) as { id: string };

		const read = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { headers: { cookie: stranger } }),
		);
		expect(read.status).toBe(404); // not 403: the reply must not confirm the id exists

		const patched = await patch(stranger, id, { title: "hijacked" });
		expect(patched.status).toBe(404);

		const removed = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { method: "DELETE", headers: { cookie: stranger } }),
		);
		expect(await json(removed)).toEqual({ deleted: 0 });

		// The owner's row is untouched.
		const still = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { headers: { cookie: owner } }),
		);
		expect(still.status).toBe(200);
	});

	test("progress patches the denormalised columns the list reads", async () => {
		const cookie = await signUp();
		const { id } = (await json(await create(cookie))) as { id: string };

		const pre = await patch(cookie, id, {
			pre: { correct: 1, total: 1, items: [], form: "pre" },
			attempts: [{ iteration: 1, score: 0.5, correct: 1, missing: 1, excessive: 0, at: Date.now() }],
			diagnosis: { score: 0.5 },
		});
		expect(pre.status).toBe(200);

		const post = await patch(cookie, id, {
			post: {
				correct: 1,
				total: 1,
				items: [],
				form: "post",
				mastery: 1,
				lucky: 0,
				misconception: 0,
				unknown: 0,
			},
			status: "completed",
		});
		expect(post.status).toBe(200);

		const maps = (await json(await list(cookie))).maps as Record<string, unknown>[];
		expect(maps[0]).toMatchObject({
			status: "completed",
			preCorrect: 1,
			postCorrect: 1,
			mastery: 1,
			mapAttempts: 1,
			mapScore: 0.5,
		});
		expect(maps[0]!.completedAt).not.toBeNull();
	});

	test("the map score is the first attempt, not the latest after a correction", async () => {
		const cookie = await signUp();
		const { id } = (await json(await create(cookie))) as { id: string };

		await patch(cookie, id, {
			attempts: [
				{ iteration: 1, score: 0.2, correct: 1, missing: 4, excessive: 0, at: Date.now() },
				{ iteration: 2, score: 0.9, correct: 4, missing: 1, excessive: 0, at: Date.now(), referenceViewed: true },
			],
		});

		const maps = (await json(await list(cookie))).maps as Record<string, unknown>[];
		expect(maps[0]).toMatchObject({ mapAttempts: 2, mapScore: 0.2 });
	});

	test("a post-test whose cells do not add up is rejected and changes nothing", async () => {
		const cookie = await signUp();
		const { id } = (await json(await create(cookie))) as { id: string };

		const bad = await patch(cookie, id, {
			post: {
				correct: 1,
				total: 5,
				items: [],
				form: "post",
				mastery: 1,
				lucky: 0,
				misconception: 0,
				unknown: 0,
			},
		});
		expect(bad.status).toBe(400);
		expect(await json(bad)).toMatchObject({ error: "post cells must add up to total" });

		const maps = (await json(await list(cookie))).maps as Record<string, unknown>[];
		expect(maps[0]!.status).toBe("active");
		expect(maps[0]!.postTotal).toBe(0);
	});

	test("a map with fewer than two concepts or a malformed item set is refused", async () => {
		const cookie = await signUp();
		const oneConcept = await create(
			cookie,
			mapBody({
				kit: { concepts: [{ id: "c1", label: "Rekursi" }], links: [] },
			}),
		);
		expect(oneConcept.status).toBe(400);

		const badItems = await create(cookie, mapBody({ items: [{ id: "i1" }] }));
		expect(badItems.status).toBe(400);
	});

	test("deleting returns how many rows went, and only the caller's", async () => {
		const cookie = await signUp();
		const { id } = (await json(await create(cookie))) as { id: string };

		const removed = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { method: "DELETE", headers: { cookie } }),
		);
		expect(await json(removed)).toEqual({ deleted: 1 });

		const again = await app.handle(
			new Request(`http://localhost:3000/api/maps/${id}`, { method: "DELETE", headers: { cookie } }),
		);
		expect(await json(again)).toEqual({ deleted: 0 });

		expect(((await json(await list(cookie))).maps as unknown[]).length).toBe(0);
	});
});

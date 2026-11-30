import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import * as schema from "@/lib/db/schema.ts";
import { app } from "@/index.ts";

/**
 * The lecturer slice: a class, its join code, and an anonymous aggregate.
 *
 * The promise under test is a privacy one, so the tests are written as an adversary would
 * probe it: can a student create a class, can a stranger read one, can a mean over four
 * people be extracted, and can a session from before joining be counted. Rows are written
 * through the real routes wherever a route exists, and straight through Drizzle only to
 * move the clock (`joined_at`) — which no route can set.
 */

let counter = 0;
function uniqueEmail(role = "student"): string {
	counter += 1;
	return `cls${role}${counter}-${Date.now()}@example.com`;
}

type Json = Record<string, unknown>;

async function json(response: Response): Promise<Json> {
	const parsed: unknown = await response.json();
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
	return parsed as Json;
}

function cookieOf(response: Response): string | null {
	const cookies = response.headers
		.getSetCookie()
		.map((header) => header.split(";")[0]!.trim())
		.filter((pair) => pair && !pair.endsWith("="));
	return cookies.length > 0 ? cookies.join("; ") : null;
}

async function request(method: string, path: string, body: unknown, cookie?: string): Promise<Response> {
	return app.handle(
		new Request(`http://localhost:3000${path}`, {
			method,
			headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
	);
}

type Account = { cookie: string; userId: string; email: string };

async function signUp(role: "student" | "lecturer" = "student"): Promise<Account> {
	const email = uniqueEmail(role);
	const response = await request("POST", "/api/auth/sign-up/email", {
		name: `Class Test ${counter}`,
		email,
		password: "password123",
		role,
	});
	const cookie = cookieOf(response);
	if (!cookie) throw new Error(`sign-up for ${email} returned no cookie (${response.status})`);
	const body = await json(response);
	const user = body.user as Json | undefined;
	const userId = typeof user?.id === "string" ? user.id : undefined;
	if (!userId) throw new Error(`sign-up for ${email} returned no user id`);
	return { cookie, userId, email };
}

/** One stored run, in the shape `/api/progress/lesson` accepts. */
function run(clientRunId: string, topic = "Rekursi, Basis kasus") {
	return {
		clientRunId,
		topic,
		promptVersion: "fixture-1",
		pre: { correct: 2, total: 5 },
		post: { correct: 4, total: 5, mastery: 3, lucky: 1, misconception: 1, unknown: 0 },
		mapAttempts: 1,
		startedAt: Date.now() - 60_000,
		finishedAt: Date.now(),
	};
}

async function storeRun(account: Account, clientRunId: string, topic?: string): Promise<void> {
	const response = await request("POST", "/api/progress/lesson", run(clientRunId, topic), account.cookie);
	if (response.status !== 200) throw new Error(`storing ${clientRunId} failed: ${response.status}`);
}

async function createClass(lecturer: Account, name = "Struktur Data A"): Promise<{ id: string; joinCode: string }> {
	const response = await request("POST", "/api/class", { name }, lecturer.cookie);
	if (response.status !== 200) throw new Error(`class creation failed: ${response.status}`);
	const body = await json(response);
	if (typeof body.id !== "string" || typeof body.joinCode !== "string") {
		throw new Error("class creation returned no id/joinCode");
	}
	return { id: body.id, joinCode: body.joinCode };
}

async function join(student: Account, code: string): Promise<Response> {
	return request("POST", "/api/class/join", { code }, student.cookie);
}

/** `n` students in one class, each with one stored run on `topic`. */
async function cohort(lecturer: Account, code: string, n: number, topic = "Rekursi, Basis kasus"): Promise<Account[]> {
	const students: Account[] = [];
	for (let index = 0; index < n; index += 1) {
		const student = await signUp();
		expect((await join(student, code)).status).toBe(200);
		await storeRun(student, `${student.userId}-1`, topic);
		students.push(student);
	}
	return students;
}

describe("POST /api/class", () => {
	test("a lecturer creates a class and gets a join code", async () => {
		const lecturer = await signUp("lecturer");
		const response = await request("POST", "/api/class", { name: "  Struktur Data A  " }, lecturer.cookie);
		expect(response.status).toBe(200);
		const body = await json(response);
		expect(body.name).toBe("Struktur Data A");
		expect(body.members).toBe(0);
		expect(typeof body.joinCode).toBe("string");
		// Short, unambiguous, uppercase: it has to survive being read off a slide.
		expect(String(body.joinCode)).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
	});

	test("a student cannot create one", async () => {
		const student = await signUp();
		const response = await request("POST", "/api/class", { name: "Sneaky" }, student.cookie);
		expect(response.status).toBe(403);
		expect(await json(response)).toHaveProperty("error");
	});

	test("a signed-out request is 401", async () => {
		expect((await request("POST", "/api/class", { name: "Nobody" })).status).toBe(401);
		expect((await request("GET", "/api/class", undefined)).status).toBe(401);
	});

	test("a too-short name is rejected", async () => {
		const lecturer = await signUp("lecturer");
		expect((await request("POST", "/api/class", { name: " A " }, lecturer.cookie)).status).toBe(400);
	});

	test("two classes get different codes", async () => {
		const lecturer = await signUp("lecturer");
		const first = await createClass(lecturer, "Algoritma");
		const second = await createClass(lecturer, "Basis Data");
		expect(first.joinCode).not.toBe(second.joinCode);
	});
});

describe("POST /api/class/join", () => {
	test("a student joins with the code, case and spaces ignored, and twice is once", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const student = await signUp();

		const first = await join(student, ` ${created.joinCode.toLowerCase()} `);
		expect(first.status).toBe(200);
		expect(await json(first)).toMatchObject({ id: created.id, alreadyJoined: false });

		const second = await join(student, created.joinCode);
		expect(second.status).toBe(200);
		expect(await json(second)).toMatchObject({ id: created.id, alreadyJoined: true });

		const list = await json(await request("GET", "/api/class", undefined, lecturer.cookie));
		const owned = (list.owned as Json[])[0]!;
		expect(owned.members).toBe(1);
	});

	test("an unknown code is 404 and writes nothing", async () => {
		const student = await signUp();
		const response = await join(student, "ZZZZZZ");
		expect(response.status).toBe(404);
		const list = await json(await request("GET", "/api/class", undefined, student.cookie));
		expect(list.joined).toEqual([]);
	});

	test("the owner cannot join their own class", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		expect((await join(lecturer, created.joinCode)).status).toBe(400);
	});

	test("rejoining does not move joinedAt", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const student = await signUp();
		await join(student, created.joinCode);
		const before = (
			await db
				.select()
				.from(schema.classMember)
				.where(eq(schema.classMember.userId, student.userId))
		)[0]!.joinedAt.getTime();

		await new Promise((resolve) => setTimeout(resolve, 5));
		await join(student, created.joinCode);

		const after = (
			await db
				.select()
				.from(schema.classMember)
				.where(eq(schema.classMember.userId, student.userId))
		)[0]!.joinedAt.getTime();
		expect(after).toBe(before);
	});
});

describe("GET /api/class/:id", () => {
	test("a stranger cannot tell an existing class from a missing one", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const outsider = await signUp();

		const existing = await request("GET", `/api/class/${created.id}`, undefined, outsider.cookie);
		const missing = await request("GET", "/api/class/does-not-exist", undefined, outsider.cookie);
		expect(existing.status).toBe(404);
		expect(missing.status).toBe(404);
		expect(await json(existing)).toEqual(await json(missing));
	});

	test("the owner sees the join code, a member does not", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const student = await signUp();
		await join(student, created.joinCode);

		const asOwner = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		expect(asOwner.role).toBe("owner");
		expect(asOwner.joinCode).toBe(created.joinCode);

		const asMember = await json(await request("GET", `/api/class/${created.id}`, undefined, student.cookie));
		expect(asMember.role).toBe("member");
		expect(asMember.joinCode).toBeNull();
	});

	test("below the threshold the aggregate is null, not a mean over a few people", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		await cohort(lecturer, created.joinCode, 4);

		const body = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		expect(body.threshold).toBe(5);
		expect(body.members).toBe(4);
		expect(body.contributors).toBe(4);
		expect(body.aggregate).toBeNull();
	});

	test("at five contributors the aggregate appears with real sums", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		await cohort(lecturer, created.joinCode, 5);

		const body = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		expect(body.aggregate).not.toBeNull();
		const aggregate = body.aggregate as Json;
		expect(aggregate.students).toBe(5);
		expect(aggregate.runs).toBe(5);
		// Five runs of the same fixture: pre 2/5, post 4/5, one confident miss each.
		expect(aggregate.preCorrect).toBe(10);
		expect(aggregate.preTotal).toBe(25);
		expect(aggregate.postCorrect).toBe(20);
		expect(aggregate.postTotal).toBe(25);
		expect(aggregate.misconception).toBe(5);

		const topics = aggregate.topics as Json[];
		expect(topics).toHaveLength(1);
		expect(topics[0]).toMatchObject({ topic: "Rekursi, Basis kasus", students: 5, runs: 5 });
		expect(aggregate.hiddenTopics).toBe(0);
	});

	test("a topic with fewer than five contributors is hidden and counted, never averaged", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const students = await cohort(lecturer, created.joinCode, 5);

		// A sixth student's private extra topic: one person, so it must not appear.
		const extra = await signUp();
		await join(extra, created.joinCode);
		await storeRun(extra, "extra-1", "Big O");
		expect(students).toHaveLength(5);

		const body = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		const aggregate = body.aggregate as Json;
		const topics = aggregate.topics as Json[];
		expect(topics.map((topic) => topic.topic)).toEqual(["Rekursi, Basis kasus"]);
		expect(aggregate.hiddenTopics).toBe(1);
		expect(body.contributors).toBe(6);
	});

	test("a run recorded before the student joined is not in the class numbers", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const early = await signUp();
		await storeRun(early, "before-1", "Rekursi, Basis kasus");
		// The floor is `created_at >= joined_at` in milliseconds, so the join has to land
		// in a later millisecond for "before joining" to mean anything.
		await new Promise((resolve) => setTimeout(resolve, 5));
		await join(early, created.joinCode);

		const body = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		expect(body.contributors).toBe(0);
		expect(body.aggregate).toBeNull();

		// A run after joining does count.
		await storeRun(early, "after-1", "Rekursi, Basis kasus");
		const later = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		expect(later.contributors).toBe(1);
	});

	test("the lecturer's own runs stay out of the class aggregate", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		await storeRun(lecturer, "lecturer-1");
		await cohort(lecturer, created.joinCode, 5);

		const body = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		const aggregate = body.aggregate as Json;
		expect(aggregate.runs).toBe(5);
		expect(aggregate.students).toBe(5);
	});

	test("a member sees the same aggregate as the owner", async () => {
		const lecturer = await signUp("lecturer");
		const created = await createClass(lecturer);
		const students = await cohort(lecturer, created.joinCode, 5);

		const asOwner = await json(await request("GET", `/api/class/${created.id}`, undefined, lecturer.cookie));
		const asMember = await json(
			await request("GET", `/api/class/${created.id}`, undefined, students[0]!.cookie),
		);
		expect(asMember.aggregate).toEqual(asOwner.aggregate);
		expect(asMember.members).toBe(5);
	});
});

describe("GET /api/class", () => {
	test("lists only the caller's own classes", async () => {
		const lecturer = await signUp("lecturer");
		const other = await signUp("lecturer");
		const mine = await createClass(lecturer, "Punyaku");
		await createClass(other, "Punya orang lain");
		const student = await signUp();
		await join(student, mine.joinCode);

		const asLecturer = await json(await request("GET", "/api/class", undefined, lecturer.cookie));
		expect((asLecturer.owned as Json[]).map((row) => row.name)).toEqual(["Punyaku"]);
		expect(asLecturer.joined).toEqual([]);

		const asStudent = await json(await request("GET", "/api/class", undefined, student.cookie));
		expect(asStudent.owned).toEqual([]);
		expect((asStudent.joined as Json[]).map((row) => row.id)).toEqual([mine.id]);
	});
});

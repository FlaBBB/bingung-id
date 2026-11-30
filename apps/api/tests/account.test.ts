import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import * as schema from "@/lib/db/schema.ts";
import { app } from "@/index.ts";

/**
 * The two destructive controls on `/settings`: "Delete my runs" and "Delete my account".
 *
 * Both are exercised through `app.handle` against the real routes and the real database,
 * because the promise on screen is a cascade, and a cascade is only true if the rows are
 * actually gone. Rows are written straight through Drizzle where a route would need a
 * 135-second model call (`lesson_session` is normally written by `/api/extract`); the
 * delete paths themselves are the real ones.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `acct${counter}-${Date.now()}@example.com`;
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

async function request(
	method: string,
	path: string,
	body: unknown,
	cookie?: string,
): Promise<Response> {
	return app.handle(
		new Request(`http://localhost:3000${path}`, {
			method,
			headers: {
				"content-type": "application/json",
				...(cookie ? { cookie } : {}),
			},
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
	);
}

async function signUp(email: string, password = "password123"): Promise<{ cookie: string; userId: string }> {
	const response = await request("POST", "/api/auth/sign-up/email", {
		name: "Account Test",
		email,
		password,
		role: "student",
	});
	const cookie = cookieOf(response);
	if (!cookie) throw new Error(`sign-up for ${email} returned no cookie (${response.status})`);
	const body = await json(response);
	const user = body.user as Json | undefined;
	const userId = typeof user?.id === "string" ? user.id : undefined;
	if (!userId) throw new Error(`sign-up for ${email} returned no user id`);
	return { cookie, userId };
}

/** One stored run, in the shape `/api/progress/lesson` accepts. */
function run(clientRunId: string) {
	return {
		clientRunId,
		topic: "Rekursi, Basis kasus",
		promptVersion: "fixture-1",
		pre: { correct: 1, total: 2 },
		post: { correct: 2, total: 2, mastery: 2, lucky: 0, misconception: 0, unknown: 0 },
		mapAttempts: 1,
		startedAt: Date.now() - 60_000,
		finishedAt: Date.now(),
	};
}

async function countRuns(userId: string): Promise<number> {
	const rows = await db.select().from(schema.lessonRun).where(eq(schema.lessonRun.userId, userId));
	return rows.length;
}

describe("DELETE /api/progress", () => {
	test("deletes only the caller's runs and reports how many", async () => {
		const mine = await signUp(uniqueEmail());
		const other = await signUp(uniqueEmail());

		expect((await request("POST", "/api/progress/lesson", run("mine-1"), mine.cookie)).status).toBe(200);
		expect((await request("POST", "/api/progress/lesson", run("mine-2"), mine.cookie)).status).toBe(200);
		expect((await request("POST", "/api/progress/lesson", run("other-1"), other.cookie)).status).toBe(200);

		const response = await request("DELETE", "/api/progress", undefined, mine.cookie);
		expect(response.status).toBe(200);
		expect(await json(response)).toEqual({ deleted: 2 });

		expect(await countRuns(mine.userId)).toBe(0);
		expect(await countRuns(other.userId)).toBe(1);

		// The account itself survives, and its dashboard now reads as empty.
		const summary = await json(await request("GET", "/api/progress", undefined, mine.cookie));
		expect(summary.runs).toEqual([]);
		expect((await request("GET", "/api/auth/get-session", undefined, mine.cookie)).status).toBe(200);
	});

	test("a second delete is a no-op, not an error", async () => {
		const account = await signUp(uniqueEmail());
		await request("POST", "/api/progress/lesson", run("once"), account.cookie);
		expect(await json(await request("DELETE", "/api/progress", undefined, account.cookie))).toEqual({
			deleted: 1,
		});
		expect(await json(await request("DELETE", "/api/progress", undefined, account.cookie))).toEqual({
			deleted: 0,
		});
	});

	test("signed out, nothing is deleted", async () => {
		const account = await signUp(uniqueEmail());
		await request("POST", "/api/progress/lesson", run("keep-me"), account.cookie);
		expect((await request("DELETE", "/api/progress", undefined)).status).toBe(401);
		expect(await countRuns(account.userId)).toBe(1);
	});
});

describe("POST /api/auth/delete-user", () => {
	/** Everything that hangs off `user`, written before the delete so the cascade is visible. */
	async function seedEverything(userId: string): Promise<void> {
		await db.insert(schema.lessonRun).values({
			userId,
			clientRunId: `seed-${userId}`,
			topic: "Rekursi",
			promptVersion: "fixture-1",
			preCorrect: 1,
			preTotal: 1,
			postCorrect: 1,
			postTotal: 1,
			mastery: 1,
			lucky: 0,
			misconception: 0,
			unknown: 0,
			mapAttempts: 1,
			startedAt: new Date(),
			finishedAt: new Date(),
			createdAt: new Date(),
		});
		await db.insert(schema.llmUsage).values({ userId, day: "2026-11-30", count: 2 });
		await db.insert(schema.lessonSession).values({
			id: `sess-${userId}`,
			userId,
			kind: "map",
			fingerprint: `fp-${userId}`,
			payload: "{}",
			createdAt: new Date(),
		});
	}

	async function counts(userId: string) {
		return {
			user: (await db.select().from(schema.user).where(eq(schema.user.id, userId))).length,
			runs: (await db.select().from(schema.lessonRun).where(eq(schema.lessonRun.userId, userId))).length,
			usage: (await db.select().from(schema.llmUsage).where(eq(schema.llmUsage.userId, userId))).length,
			sessions: (
				await db.select().from(schema.lessonSession).where(eq(schema.lessonSession.userId, userId))
			).length,
			authSessions: (await db.select().from(schema.session).where(eq(schema.session.userId, userId))).length,
		};
	}

	test("a wrong password deletes nothing", async () => {
		const account = await signUp(uniqueEmail());
		await seedEverything(account.userId);

		const response = await request(
			"POST",
			"/api/auth/delete-user",
			{ password: "not-the-password" },
			account.cookie,
		);
		expect(response.status).toBe(400);
		expect((await json(response)).code).toBe("INVALID_PASSWORD");
		expect(await counts(account.userId)).toEqual({
			user: 1,
			runs: 1,
			usage: 1,
			sessions: 1,
			authSessions: 1,
		});
	});

	test("the right password deletes the account and every row that hangs off it", async () => {
		const email = uniqueEmail();
		const account = await signUp(email);
		const bystander = await signUp(uniqueEmail());
		await seedEverything(account.userId);
		await seedEverything(bystander.userId);

		const response = await request(
			"POST",
			"/api/auth/delete-user",
			{ password: "password123" },
			account.cookie,
		);
		expect(response.status).toBe(200);
		expect(await json(response)).toMatchObject({ success: true });

		expect(await counts(account.userId)).toEqual({
			user: 0,
			runs: 0,
			usage: 0,
			sessions: 0,
			authSessions: 0,
		});

		// The other account is untouched — the cascade follows `user_id`, not the table.
		expect(await counts(bystander.userId)).toEqual({
			user: 1,
			runs: 1,
			usage: 1,
			sessions: 1,
			authSessions: 1,
		});

		// The cookie stops working: the session row it pointed at is gone.
		const after = await request("GET", "/api/auth/get-session", undefined, account.cookie);
		expect(after.status).toBe(200);
		expect(await after.json()).toBeNull();

		// And the account cannot sign in again.
		const signIn = await request("POST", "/api/auth/sign-in/email", {
			email,
			password: "password123",
		});
		expect(signIn.status).toBe(401);
	});

	test("deleting an account removes the class it owned and the membership it held", async () => {
		const lecturer = await signUp(uniqueEmail());
		const student = await signUp(uniqueEmail());

		const classId = `class-${Date.now()}`;
		await db.insert(schema.classGroup).values({
			id: classId,
			lecturerId: lecturer.userId,
			name: "Kelas Uji",
			joinCode: `JOIN${Date.now()}`,
			createdAt: new Date(),
		});
		await db.insert(schema.classMember).values({
			classId,
			userId: student.userId,
			joinedAt: new Date(),
		});

		// A student leaving takes only their membership with them.
		expect(
			(await request("POST", "/api/auth/delete-user", { password: "password123" }, student.cookie)).status,
		).toBe(200);
		expect(await db.select().from(schema.classMember).where(eq(schema.classMember.classId, classId))).toEqual(
			[],
		);
		expect(await db.select().from(schema.classGroup).where(eq(schema.classGroup.id, classId))).toHaveLength(
			1,
		);

		// The lecturer leaving takes the class (and with it the join code) with them.
		expect(
			(await request("POST", "/api/auth/delete-user", { password: "password123" }, lecturer.cookie)).status,
		).toBe(200);
		expect(await db.select().from(schema.classGroup).where(eq(schema.classGroup.id, classId))).toEqual([]);
	});

	test("signed out, the endpoint refuses", async () => {
		const response = await request("POST", "/api/auth/delete-user", { password: "password123" });
		expect(response.status).toBe(401);
	});
});

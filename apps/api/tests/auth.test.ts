import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import * as schema from "@/lib/db/schema.ts";
import { app } from "@/index.ts";

/**
 * The routes are exercised through `app.handle`, i.e. the same Elysia instance the
 * server runs, so route mounting is covered too: `/api/auth/ok` would 404 here if the
 * auth wildcard lost to the `get("/*")` static catch-all.
 *
 * `DATABASE_PATH` is `:memory:` under NODE_ENV=test, so `lib/db` never touches a file.
 * That means every import of the app shares one database, which is why each test
 * creates its own email and asserts only on rows it created.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `user${counter}-${Date.now()}@example.com`;
}

/** The auth endpoints answer JSON of varying shape; narrow once here, not per test. */
type Json = Record<string, unknown>;

async function json(response: Response): Promise<Json> {
	const parsed: unknown = await response.json();
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
	return parsed as Json;
}

function stringField(body: Json, key: string): string | undefined {
	const value = body[key];
	return typeof value === "string" ? value : undefined;
}

function nestedUser(body: Json): Json {
	const user = body.user;
	return user && typeof user === "object" && !Array.isArray(user) ? (user as Json) : {};
}

type SignUp = { status: number; cookie: string | null; body: Json };

async function signUp(email: string, role?: string, password = "password123"): Promise<SignUp> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Test Learner", email, password, ...(role ? { role } : {}) }),
		}),
	);
	const cookie = response.headers.get("set-cookie");
	return {
		status: response.status,
		cookie: cookie ? cookie.split(";")[0]! : null,
		body: await json(response),
	};
}

async function signIn(email: string, password: string): Promise<{ status: number; cookie: string | null }> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-in/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email, password }),
		}),
	);
	const cookie = response.headers.get("set-cookie");
	return { status: response.status, cookie: cookie ? cookie.split(";")[0]! : null };
}

describe("better-auth routes are reachable through the app", () => {
	test("GET /api/auth/ok answers from the auth handler, not the static catch-all", async () => {
		const response = await app.handle(new Request("http://localhost:3000/api/auth/ok"));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
	});

	test("GET /api/auth/get-session is the auth handler (200 null), not a 404", async () => {
		const response = await app.handle(new Request("http://localhost:3000/api/auth/get-session"));
		expect(response.status).toBe(200);
		expect(await response.json()).toBeNull();
	});

	test("an unknown /api path still 404s instead of falling through to index.html", async () => {
		const response = await app.handle(new Request("http://localhost:3000/api/nope"));
		expect(response.status).toBe(404);
	});
});

describe("sign-up", () => {
	test("a student sign-up creates a user row with role student", async () => {
		const email = uniqueEmail();
		const { status, body } = await signUp(email, "student");
		expect(status).toBe(200);
		const id = stringField(nestedUser(body), "id");
		expect(id).toBeDefined();

		const rows = await db.select().from(schema.user).where(eq(schema.user.id, id!));
		expect(rows[0]?.email).toBe(email);
		expect(rows[0]?.role).toBe("student");
	});

	test("role defaults to student when the client omits it", async () => {
		const { status, body } = await signUp(uniqueEmail());
		expect(status).toBe(200);
		expect(stringField(nestedUser(body), "role")).toBe("student");
	});

	test("a lecturer sign-up stores role lecturer", async () => {
		const email = uniqueEmail();
		const { status } = await signUp(email, "lecturer");
		expect(status).toBe(200);

		const rows = await db.select().from(schema.user).where(eq(schema.user.email, email));
		expect(rows[0]?.role).toBe("lecturer");
	});

	test("role admin is rejected with INVALID_ROLE and no user is created", async () => {
		const email = uniqueEmail();
		const { status, body } = await signUp(email, "admin");
		expect(status).toBe(400);
		expect(stringField(body, "code")).toBe("INVALID_ROLE");
		expect((await db.select().from(schema.user).where(eq(schema.user.email, email))).length).toBe(0);
	});

	test("a second sign-up with the same email fails", async () => {
		const email = uniqueEmail();
		expect((await signUp(email)).status).toBe(200);
		const second = await signUp(email);
		expect(second.status).toBeGreaterThanOrEqual(400);
		expect(String(stringField(second.body, "message"))).toContain("already exists");
	});

	test("a password shorter than 8 characters is rejected", async () => {
		const { status, body } = await signUp(uniqueEmail(), "student", "short");
		expect(status).toBe(400);
		expect(String(stringField(body, "message"))).toContain("Password");
	});
});

describe("sign-in", () => {
	test("sign-in returns a session that get-session accepts", async () => {
		const email = uniqueEmail();
		await signUp(email);

		const { status, cookie } = await signIn(email, "password123");
		expect(status).toBe(200);
		expect(cookie).not.toBeNull();

		const session = await app.handle(
			new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie: cookie! } }),
		);
		const user = nestedUser(await json(session));
		expect(stringField(user, "email")).toBe(email);
		expect(stringField(user, "role")).toBe("student");
	});

	test("sign-in with a wrong password fails", async () => {
		const email = uniqueEmail();
		await signUp(email);
		expect((await signIn(email, "wrong-password")).status).toBe(401);
	});
});

describe("progress routes require a session", () => {
	test("GET /api/progress without a cookie is 401", async () => {
		const response = await app.handle(new Request("http://localhost:3000/api/progress"));
		expect(response.status).toBe(401);
	});

	test("a signed-in learner gets their own empty list", async () => {
		const { cookie } = await signUp(uniqueEmail());
		const response = await app.handle(new Request("http://localhost:3000/api/progress", { headers: { cookie: cookie! } }));
		expect(response.status).toBe(200);
		const body = await json(response);
		expect(body.runs).toEqual([]);
		expect(body.last).toBeNull();
	});
});

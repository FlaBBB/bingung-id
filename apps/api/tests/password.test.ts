import { describe, expect, test } from "bun:test";
import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import * as schema from "@/lib/db/schema.ts";
import { app } from "@/index.ts";

/**
 * Password change and the reset flow, exercised through `app.handle` like a browser would.
 *
 * The reset link is not emailed (no mailer on this deployment — see `sendResetPassword` in
 * `lib/auth.ts`), so the token is read straight out of the `verification` table, which is
 * exactly what the operator copies from the log. That keeps the test on the real path:
 * the same row the log line names is the row `POST /api/auth/reset-password` consumes.
 *
 * `:memory:` database shared across imports: every test creates its own account.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `pw${counter}-${Date.now()}@example.com`;
}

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

/**
 * Better Auth answers with more than one `Set-Cookie` (the token and the cached session
 * data), so the request cookie is every name=value pair joined — `get("set-cookie")`
 * would collapse them into one unusable string.
 */
function cookieOf(response: Response): string | null {
	const cookies = response.headers
		.getSetCookie()
		.map((header) => header.split(";")[0]!.trim())
		.filter((pair) => pair && !pair.endsWith("="));
	return cookies.length > 0 ? cookies.join("; ") : null;
}

async function post(path: string, body: unknown, cookie?: string): Promise<Response> {
	return app.handle(
		new Request(`http://localhost:3000${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				...(cookie ? { cookie } : {}),
			},
			body: JSON.stringify(body),
		}),
	);
}

async function signUp(email: string, password = "password123"): Promise<string> {
	const response = await post("/api/auth/sign-up/email", {
		name: "Test Learner",
		email,
		password,
		role: "student",
	});
	const cookie = cookieOf(response);
	if (!cookie) throw new Error(`sign-up for ${email} returned no cookie (${response.status})`);
	return cookie;
}

async function signInStatus(email: string, password: string): Promise<number> {
	return (await post("/api/auth/sign-in/email", { email, password })).status;
}

/** The token is the part after `reset-password:` in the identifier; the value is the user id. */
async function resetTokenFor(userId: string): Promise<string | null> {
	const rows = await db
		.select()
		.from(schema.verification)
		.where(eq(schema.verification.value, userId));
	const row = rows.find((candidate) => candidate.identifier.startsWith("reset-password:"));
	return row ? row.identifier.slice("reset-password:".length) : null;
}

async function userIdOf(email: string): Promise<string> {
	const rows = await db.select().from(schema.user).where(eq(schema.user.email, email));
	const id = rows[0]?.id;
	if (!id) throw new Error(`no user row for ${email}`);
	return id;
}

describe("change password", () => {
	test("a signed-out caller is rejected", async () => {
		const response = await post("/api/auth/change-password", {
			currentPassword: "password123",
			newPassword: "password456",
		});
		expect(response.status).toBe(401);
	});

	test("a wrong current password is INVALID_PASSWORD and changes nothing", async () => {
		const email = uniqueEmail();
		const cookie = await signUp(email);

		const response = await post(
			"/api/auth/change-password",
			{ currentPassword: "not-the-password", newPassword: "password456" },
			cookie,
		);
		expect(response.status).toBe(400);
		expect(stringField(await json(response), "code")).toBe("INVALID_PASSWORD");
		// The old password still works, the "new" one was never stored.
		expect(await signInStatus(email, "password123")).toBe(200);
		expect(await signInStatus(email, "password456")).toBe(401);
	});

	test("a short new password is rejected before anything is stored", async () => {
		const email = uniqueEmail();
		const cookie = await signUp(email);

		const response = await post(
			"/api/auth/change-password",
			{ currentPassword: "password123", newPassword: "short" },
			cookie,
		);
		expect(response.status).toBe(400);
		expect(await signInStatus(email, "password123")).toBe(200);
	});

	test("a correct change swaps the password and signs other devices out", async () => {
		const email = uniqueEmail();
		const first = await signUp(email);
		// A second device: a separate session row for the same account.
		const secondResponse = await post("/api/auth/sign-in/email", { email, password: "password123" });
		const second = cookieOf(secondResponse)!;
		expect(second).not.toBeNull();

		const response = await post(
			"/api/auth/change-password",
			{ currentPassword: "password123", newPassword: "password456", revokeOtherSessions: true },
			second,
		);
		expect(response.status).toBe(200);
		// The caller gets a fresh session; the other device's cookie is dead.
		const replacement = cookieOf(response);
		expect(replacement).not.toBeNull();

		const firstSession = await app.handle(
			new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie: first } }),
		);
		expect(await firstSession.json()).toBeNull();

		const replacementSession = await app.handle(
			new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie: replacement! } }),
		);
		const replacementBody = await json(replacementSession);
		expect(stringField((replacementBody.user as Json | undefined) ?? {}, "email")).toBe(email);

		expect(await signInStatus(email, "password123")).toBe(401);
		expect(await signInStatus(email, "password456")).toBe(200);
	});
});

describe("request password reset", () => {
	test("a known email stores one reset token and answers the same as an unknown one", async () => {
		const email = uniqueEmail();
		await signUp(email);
		const userId = await userIdOf(email);

		const known = await post("/api/auth/request-password-reset", {
			email,
			redirectTo: "http://localhost:5173/reset-password",
		});
		expect(known.status).toBe(200);
		const knownBody = await json(known);
		expect(knownBody.status).toBe(true);

		const rows = await db
			.select()
			.from(schema.verification)
			.where(like(schema.verification.identifier, "reset-password:%"));
		const mine = rows.filter((row) => row.value === userId);
		expect(mine.length).toBe(1);
		// One hour, as configured.
		const ttlSeconds = (new Date(mine[0]!.expiresAt).getTime() - Date.now()) / 1000;
		expect(ttlSeconds).toBeGreaterThan(3500);
		expect(ttlSeconds).toBeLessThanOrEqual(3600);

		const unknown = await post("/api/auth/request-password-reset", {
			email: uniqueEmail(),
			redirectTo: "http://localhost:5173/reset-password",
		});
		expect(unknown.status).toBe(200);
		// Identical body: the response must not reveal whether the address has an account.
		expect(await json(unknown)).toEqual(knownBody);
	});

	test("the link that is written to the log is the one the app opens", async () => {
		const email = uniqueEmail();
		await signUp(email);

		const logged: string[] = [];
		const original = console.info;
		console.info = (...args: unknown[]) => {
			logged.push(args.map(String).join(" "));
		};
		try {
			await post("/api/auth/request-password-reset", {
				email,
				redirectTo: "http://localhost:5173/reset-password",
			});
		} finally {
			console.info = original;
		}

		const line = logged.find((entry) => entry.startsWith(`[auth] password reset link for ${email}: `));
		expect(line).toBeDefined();
		const link = new URL(line!.slice(`[auth] password reset link for ${email}: `.length));
		// The clickable link is the auth callback, which forwards the token to the SPA page.
		expect(link.pathname.startsWith("/api/auth/reset-password/")).toBe(true);
		expect(link.searchParams.get("callbackURL")).toBe("http://localhost:5173/reset-password");
	});
});

describe("reset password", () => {
	test("the stored token sets a new password, kills old sessions and is single-use", async () => {
		const email = uniqueEmail();
		const cookie = await signUp(email);
		const userId = await userIdOf(email);

		await post("/api/auth/request-password-reset", {
			email,
			redirectTo: "http://localhost:5173/reset-password",
		});
		const token = await resetTokenFor(userId);
		expect(token).not.toBeNull();

		const reset = await post("/api/auth/reset-password", { newPassword: "password789", token: token! });
		expect(reset.status).toBe(200);
		expect((await json(reset)).status).toBe(true);

		// `revokeSessionsOnPasswordReset`: the pre-reset session is gone.
		const oldSession = await app.handle(
			new Request("http://localhost:3000/api/auth/get-session", { headers: { cookie } }),
		);
		expect(await oldSession.json()).toBeNull();

		expect(await signInStatus(email, "password123")).toBe(401);
		expect(await signInStatus(email, "password789")).toBe(200);

		// Consumed: the same link cannot be replayed.
		expect(await resetTokenFor(userId)).toBeNull();
		const replay = await post("/api/auth/reset-password", { newPassword: "password000", token: token! });
		expect(replay.status).toBe(400);
		expect(stringField(await json(replay), "code")).toBe("INVALID_TOKEN");
	});

	test("a token that was never issued is INVALID_TOKEN", async () => {
		const response = await post("/api/auth/reset-password", {
			newPassword: "password789",
			token: "never-issued-token",
		});
		expect(response.status).toBe(400);
		expect(stringField(await json(response), "code")).toBe("INVALID_TOKEN");
	});

	test("a short new password fails without consuming the token", async () => {
		const email = uniqueEmail();
		await signUp(email);
		const userId = await userIdOf(email);
		await post("/api/auth/request-password-reset", {
			email,
			redirectTo: "http://localhost:5173/reset-password",
		});
		const token = await resetTokenFor(userId);

		const tooShort = await post("/api/auth/reset-password", { newPassword: "short", token: token! });
		expect(tooShort.status).toBe(400);
		// Still usable: the person can correct the typo and submit again.
		expect(await resetTokenFor(userId)).toBe(token!);
	});
});

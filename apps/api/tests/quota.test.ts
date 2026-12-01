import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { llmUsage } from "@/lib/db/schema.ts";
import { DEFAULT_DAILY_LLM_LIMIT, consumeLlmQuota, dailyLlmLimit, utcDay } from "@/lib/quota.ts";
import { app } from "@/index.ts";

/**
 * The drafting budget and the gate in front of the two routes that spend it.
 *
 * The 429 is reached with `LLM_DAILY_LIMIT=0`: the counter increments to 1, which is over
 * the cap, and the route answers before it builds a prompt — so no test here touches the
 * network. The 401 needs no key at all, because the guard runs before the key check.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `quota${counter}-${Date.now()}@example.com`;
}

async function signUp(): Promise<{ cookie: string; userId: string }> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Quota", email: uniqueEmail(), password: "password123" }),
		}),
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as { user?: { id?: string } };
	return { cookie: response.headers.get("set-cookie")!.split(";")[0]!, userId: body.user?.id ?? "" };
}

async function post(path: string, body: unknown, cookie?: string): Promise<Response> {
	return app.handle(
		new Request(`http://localhost:3000${path}`, {
			method: "POST",
			headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
			body: JSON.stringify(body),
		}),
	);
}

/** The routes read the key and the cap at call time, so a test can set them around one request. */
async function withEnv<T>(vars: Record<string, string | undefined>, run: () => T | Promise<T>): Promise<T> {
	const before = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
	for (const [key, value] of Object.entries(vars)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	try {
		return await run();
	} finally {
		for (const [key, value] of Object.entries(before)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
}

const TRANSCRIPT = "Inheritance lets a subclass reuse the attributes and methods of its superclass. ".repeat(2);

describe("daily LLM quota", () => {
	test("the counter increments per account and per day", async () => {
		const { userId } = await signUp();
		const now = Date.parse("2026-11-30T10:00:00Z");

		expect(await consumeLlmQuota(userId, now)).toMatchObject({ used: 1, ok: true });
		expect(await consumeLlmQuota(userId, now)).toMatchObject({ used: 2, ok: true });

		// 00:00 UTC the next day is a different row, so the budget is whole again.
		const tomorrow = Date.parse("2026-12-01T00:00:01Z");
		expect(await consumeLlmQuota(userId, tomorrow)).toMatchObject({ used: 1, ok: true });

		const rows = await db.select().from(llmUsage).where(eq(llmUsage.userId, userId));
		expect(rows.map((row) => [row.day, row.count])).toEqual([
			["2026-11-30", 2],
			["2026-12-01", 1],
		]);
	});

	test("the last allowed attempt still passes and the next one does not", async () => {
		const { userId } = await signUp();
		await withEnv({ LLM_DAILY_LIMIT: "2" }, async () => {
			expect((await consumeLlmQuota(userId)).ok).toBe(true);
			expect((await consumeLlmQuota(userId)).ok).toBe(true);
			const third = await consumeLlmQuota(userId);
			expect(third.ok).toBe(false);
			expect(third.used).toBe(3);
			expect(third.limit).toBe(2);
		});
	});

	test("a missing or junk limit falls back to the default", async () => {
		await withEnv({ LLM_DAILY_LIMIT: undefined }, () => {
			expect(dailyLlmLimit()).toBe(DEFAULT_DAILY_LLM_LIMIT);
		});
		await withEnv({ LLM_DAILY_LIMIT: "" }, () => {
			expect(dailyLlmLimit()).toBe(DEFAULT_DAILY_LLM_LIMIT);
		});
		await withEnv({ LLM_DAILY_LIMIT: "not-a-number" }, () => {
			expect(dailyLlmLimit()).toBe(DEFAULT_DAILY_LLM_LIMIT);
		});
		await withEnv({ LLM_DAILY_LIMIT: "5" }, () => {
			expect(dailyLlmLimit()).toBe(5);
		});
	});

	test("the day is the UTC date", () => {
		expect(utcDay(Date.parse("2026-11-30T23:59:59Z"))).toBe("2026-11-30");
		expect(utcDay(Date.parse("2026-12-01T00:00:00Z"))).toBe("2026-12-01");
	});
});

describe("LLM routes are gated", () => {
	test("signed out: /api/extract answers 401 without naming internal workarounds", async () => {
		const response = await post("/api/extract", { transcript: TRANSCRIPT });
		expect(response.status).toBe(401);
		const body = (await response.json()) as { error?: string };
		expect(body.error).toContain("Sign in");
		// A student sees "sign in", never a hint about how the server is configured.
		expect(body.error).not.toContain("offline demo");
		expect(body.error).not.toContain("API key");
	});

	test("signed out: /api/items answers 401", async () => {
		const response = await post("/api/items", { transcript: TRANSCRIPT, concepts: [] });
		expect(response.status).toBe(401);
	});

	test("signed in without a key: 503 and no budget spent", async () => {
		const { cookie, userId } = await signUp();
		await withEnv({ LLM_API_KEY: undefined }, async () => {
			const response = await post("/api/extract", { transcript: TRANSCRIPT }, cookie);
			expect(response.status).toBe(503);
		});
		const rows = await db.select().from(llmUsage).where(eq(llmUsage.userId, userId));
		expect(rows).toHaveLength(0);
	});

	test("signed in with the budget gone: 429 names the limit and the reset", async () => {
		const { cookie } = await signUp();
		await withEnv({ LLM_API_KEY: "test-key-not-used", LLM_DAILY_LIMIT: "0" }, async () => {
			const extract = await post("/api/extract", { transcript: TRANSCRIPT }, cookie);
			expect(extract.status).toBe(429);
			const body = (await extract.json()) as { error?: string };
			expect(body.error).toContain("0 AI drafts");
			expect(body.error).toContain("00:00 UTC");

			const items = await post("/api/items", { transcript: TRANSCRIPT, concepts: [] }, cookie);
			expect(items.status).toBe(429);
		});
	});
});

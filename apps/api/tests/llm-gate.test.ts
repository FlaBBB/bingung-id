import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { llmUsage, user } from "@/lib/db/schema.ts";
import { clientIp, enterLlmGate, resetLlmGate } from "@/lib/llm-gate.ts";
import { app } from "@/index.ts";

/** Each test uses its own day, so `llm_usage` rows of one never seed the next. */
let dayIndex = 0;
let now = 0;
const MINUTE = 60_000;

beforeEach(() => {
	resetLlmGate();
	dayIndex += 1;
	now = Date.parse("2030-01-01T10:00:00Z") + dayIndex * 86_400_000;
});

let counter = 0;
async function account(): Promise<string> {
	counter += 1;
	const id = `gate-${Date.now()}-${counter}`;
	const stamp = new Date().toISOString();
	await db.insert(user).values({
		id,
		name: "Gate",
		email: `${id}@example.com`,
		emailVerified: false,
		createdAt: stamp,
		updatedAt: stamp,
	});
	return id;
}

async function withEnv<T>(vars: Record<string, string>, run: () => Promise<T>): Promise<T> {
	const before = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
	Object.assign(process.env, vars);
	try {
		return await run();
	} finally {
		for (const [key, value] of Object.entries(before)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
}

/** Enter and leave at once; returns the refusal text, or null when admitted. */
async function attempt(userId: string, ip: string | null = null, at = now): Promise<string | null> {
	const gate = await enterLlmGate(userId, ip, at);
	if (!gate.ok) return gate.error;
	gate.release();
	return null;
}

async function used(userId: string): Promise<number> {
	const rows = await db.select().from(llmUsage).where(eq(llmUsage.userId, userId));
	return rows.reduce((sum, row) => sum + row.count, 0);
}

describe("LLM gate", () => {
	test("per account: the window refuses the extra call, costs no budget, and reopens", async () => {
		const id = await account();
		await withEnv({ LLM_PER_MINUTE_LIMIT: "2" }, async () => {
			expect(await attempt(id)).toBeNull();
			expect(await attempt(id)).toBeNull();
			const third = await enterLlmGate(id, null, now + 10_000);
			expect(third).toMatchObject({ ok: false, retryAfter: 50 });
			expect(await used(id)).toBe(2);
			expect(await attempt(id, null, now + MINUTE)).toBeNull();
		});
	});

	test("per account: concurrent requests beyond the cap are refused until one is released", async () => {
		const id = await account();
		await withEnv({ LLM_USER_CONCURRENCY: "1" }, async () => {
			const results = await Promise.all([enterLlmGate(id, null, now), enterLlmGate(id, null, now)]);
			const admitted = results.filter((result) => result.ok);
			expect(admitted).toHaveLength(1);
			const first = admitted[0]!;
			if (first.ok) {
				first.release();
				first.release();
			}
			expect(await attempt(id)).toBeNull();
		});
	});

	test("server: in-flight cap holds across accounts", async () => {
		const [a, b] = [await account(), await account()];
		await withEnv({ LLM_GLOBAL_CONCURRENCY: "1" }, async () => {
			const first = await enterLlmGate(a, null, now);
			expect(await attempt(b)).toContain("busy");
			if (first.ok) first.release();
			expect(await attempt(b)).toBeNull();
		});
	});

	test("address: many accounts behind one address share its daily cap", async () => {
		await withEnv({ LLM_IP_DAILY_LIMIT: "2" }, async () => {
			expect(await attempt(await account(), "203.0.113.5")).toBeNull();
			expect(await attempt(await account(), "203.0.113.5")).toBeNull();
			expect(await attempt(await account(), "203.0.113.5")).toContain("This network");
			expect(await attempt(await account(), "203.0.113.6")).toBeNull();
		});
	});

	test("server: the daily cap holds across accounts, survives a restart, and resets at 00:00 UTC", async () => {
		await withEnv({ LLM_GLOBAL_DAILY_LIMIT: "2" }, async () => {
			expect(await attempt(await account())).toBeNull();
			expect(await attempt(await account())).toBeNull();
			expect(await attempt(await account())).toContain("on this server");
			resetLlmGate();
			expect(await attempt(await account())).toContain("on this server");
			// beforeEach gives later tests later days, so step back to an untouched one.
			expect(await attempt(await account(), null, Date.parse("2029-06-01T00:00:01Z"))).toBeNull();
		});
	});

	test("an account over its own budget does not spend the server's", async () => {
		const [greedy, other] = [await account(), await account()];
		await withEnv({ LLM_DAILY_LIMIT: "1", LLM_GLOBAL_DAILY_LIMIT: "2" }, async () => {
			expect(await attempt(greedy)).toBeNull();
			expect(await attempt(greedy)).toContain("all 1 AI drafts");
			expect(await attempt(greedy)).toContain("all 1 AI drafts");
			expect(await attempt(other)).toBeNull();
		});
	});

	test("the address is the proxy's entry, not one the client prepended", () => {
		expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" }))).toBe("203.0.113.9");
		expect(clientIp(new Headers())).toBeNull();
	});

	test("every paid route answers 429 with Retry-After, before it reads an upload", async () => {
		const signUp = await app.handle(
			new Request("http://localhost:3000/api/auth/sign-up/email", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ name: "Gate", email: `gate-route-${Date.now()}@example.com`, password: "password123" }),
			}),
		);
		const cookie = signUp.headers.get("set-cookie")!.split(";")[0]!;
		const transcript = "Inheritance lets a subclass reuse its superclass. ".repeat(2);
		// An upload id that does not exist answers 404 once it is resolved; 429 proves the gate came first,
		// which is what keeps a refused caller from spending a vision or speech call on the read.
		const upload = { sources: [{ kind: "pdf", label: "deck.pdf", uploadId: "not-an-upload" }] };
		await withEnv({ LLM_API_KEY: "test-key-not-used", LLM_GLOBAL_DAILY_LIMIT: "0" }, async () => {
			const json: [string, unknown][] = [
				["/api/extract", upload],
				["/api/topics", upload],
				["/api/build", upload],
				["/api/runs", upload],
				["/api/items", { transcript }],
			];
			for (const [path, body] of json) {
				const response = await app.handle(
					new Request(`http://localhost:3000${path}`, {
						method: "POST",
						headers: { "content-type": "application/json", cookie },
						body: JSON.stringify(body),
					}),
				);
				expect([path, response.status]).toEqual([path, 429]);
				expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
			}
			for (const path of ["/api/ingest/pdf", "/api/ingest/image", "/api/ingest/transcribe"]) {
				const form = new FormData();
				form.set("file", new File([new Uint8Array([1, 2, 3])], "file.bin"));
				const response = await app.handle(
					new Request(`http://localhost:3000${path}`, { method: "POST", headers: { cookie }, body: form }),
				);
				expect([path, response.status]).toEqual([path, 429]);
			}
		});
	});
});

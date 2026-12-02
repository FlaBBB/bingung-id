import { afterEach, describe, expect, test } from "bun:test";
import { app } from "@/index.ts";

/**
 * `/api/health` through the real app.
 *
 * The container healthcheck reads this route every 10 s, so it must stay cheap and must never
 * fail because the model is missing: a deployment without a key is a degraded feature, not a dead
 * server, and a failed healthcheck would make deploy.sh roll back an image that is fine.
 *
 * The route reads the process environment, so each test sets and restores it.
 */

const touched = ["LLM_API_KEY", "MISTRAL_API_KEY", "LLM_PROVIDER", "LLM_BASE_URL", "LLM_MODEL"] as const;
const saved = Object.fromEntries(touched.map((name) => [name, process.env[name]]));

afterEach(() => {
	for (const name of touched) {
		const value = saved[name];
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

async function health(query = ""): Promise<Record<string, unknown>> {
	const response = await app.handle(new Request(`http://localhost:3000/api/health${query}`));
	expect(response.status).toBe(200);
	return (await response.json()) as Record<string, unknown>;
}

describe("GET /api/health", () => {
	test("without a key it is still healthy, and names the missing variable", async () => {
		delete process.env.LLM_API_KEY;
		delete process.env.MISTRAL_API_KEY;

		const body = await health();
		expect(body.ok).toBe(true);
		const llm = body.llm as Record<string, unknown>;
		expect(llm.configured).toBe(false);
		expect(llm.reachable).toBeNull();
		expect(String(llm.reason)).toContain("LLM_API_KEY");
	});

	test("with a key it names the model and base URL, and never the key", async () => {
		process.env.LLM_API_KEY = "sk-should-never-appear";
		process.env.LLM_PROVIDER = "openai-compatible";
		process.env.LLM_BASE_URL = "https://api.example.test/v1";
		process.env.LLM_MODEL = "model-x";

		const body = await health();
		const llm = body.llm as Record<string, unknown>;
		expect(llm.configured).toBe(true);
		expect(llm.model).toBe("model-x");
		expect(llm.baseUrl).toBe("https://api.example.test/v1");
		// configured: the env alone. reachable costs a call, so it is opt-in.
		expect(llm.reachable).toBeNull();
		expect(JSON.stringify(body)).not.toContain("sk-should-never-appear");
	});

	test("a probe against an unreachable model reports the failure without failing the route", async () => {
		process.env.LLM_API_KEY = "test-key";
		process.env.LLM_PROVIDER = "openai-compatible";
		// Port 9 (discard) on the loopback: refused immediately on every platform we run on.
		process.env.LLM_BASE_URL = "http://127.0.0.1:9/v1";
		process.env.LLM_MODEL = "model-x";

		const body = await health("?llm=probe");
		expect(body.ok).toBe(true);
		const llm = body.llm as Record<string, unknown>;
		expect(llm.reachable).toBe(false);
		expect(typeof llm.reason).toBe("string");
	}, 10_000);
});

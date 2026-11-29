import { describe, expect, test } from "bun:test";
import { app } from "@/index.ts";

/**
 * `/api/progress` through the real app: the 401 guard, the user scoping, the
 * idempotent insert and the delete. The store is `:memory:` (NODE_ENV=test), shared by
 * every import in this process, so each test creates its own users and asserts only on
 * the rows it posted.
 */

let counter = 0;
function uniqueEmail(): string {
	counter += 1;
	return `progress${counter}-${Date.now()}@example.com`;
}

async function json(response: Response): Promise<Record<string, unknown>> {
	const parsed: unknown = await response.json();
	return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
}

async function signUp(role = "student"): Promise<string> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Learner", email: uniqueEmail(), password: "password123", role }),
		}),
	);
	const cookie = response.headers.get("set-cookie");
	expect(response.status).toBe(200);
	return cookie!.split(";")[0]!;
}

type Cells = { mastery: number; lucky: number; misconception: number; unknown: number };

function run(clientRunId: string, topic: string, post: Cells, preCorrect = 1) {
	const total = post.mastery + post.lucky + post.misconception + post.unknown;
	return {
		clientRunId,
		topic,
		promptVersion: "extract-6",
		pre: { correct: preCorrect, total },
		post: { ...post, correct: post.mastery + post.lucky, total },
		mapAttempts: 2,
		mapScore: 0.5,
		startedAt: Date.now() - 60_000,
		finishedAt: Date.now(),
	};
}

async function postRun(cookie: string, body: unknown): Promise<Response> {
	return app.handle(
		new Request("http://localhost:3000/api/progress/lesson", {
			method: "POST",
			headers: { "content-type": "application/json", cookie },
			body: JSON.stringify(body),
		}),
	);
}

async function getProgress(cookie: string) {
	const response = await app.handle(new Request("http://localhost:3000/api/progress", { headers: { cookie } }));
	expect(response.status).toBe(200);
	return json(response);
}

type Totals = Cells;
type RunRow = { clientRunId: string; topic: string; postCorrect: number };

describe("/api/progress", () => {
	test("two posts, one repeated with the same clientRunId, count once", async () => {
		const cookie = await signUp();
		const first = run("run-a", "Big O notation", { mastery: 3, lucky: 1, misconception: 1, unknown: 0 });
		const second = run("run-b", "Recursion", { mastery: 2, lucky: 0, misconception: 2, unknown: 1 });

		expect((await postRun(cookie, first)).status).toBe(200);
		expect((await postRun(cookie, second)).status).toBe(200);
		const repeat = await postRun(cookie, first);
		expect(repeat.status).toBe(200);

		const progress = await getProgress(cookie);
		const runs = progress.runs as RunRow[];
		expect(runs.length).toBe(2);
		expect(runs.map((row) => row.clientRunId).sort()).toEqual(["run-a", "run-b"]);

		// Totals are the sum of the posted cells, not of the three POSTs.
		expect(progress.totals as Totals).toEqual({ mastery: 5, lucky: 1, misconception: 3, unknown: 1 });
	});

	test("the repeated post answers the same id as the first", async () => {
		const cookie = await signUp();
		const body = run("run-dup", "Big O notation", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 });
		const first = await json(await postRun(cookie, body));
		const second = await json(await postRun(cookie, body));
		expect(second.id).toBe(first.id);
	});

	test("last is the newest run and weakTopics lists only topics with a wrong cell", async () => {
		const cookie = await signUp();
		await postRun(cookie, run("old", "Recursion", { mastery: 0, lucky: 0, misconception: 2, unknown: 0 }));
		// No delay: both rows land in the same millisecond on a fast machine, and the
		// query orders by createdAt then id, so the second insert still sorts first.
		await postRun(cookie, run("new", "Big O notation", { mastery: 3, lucky: 0, misconception: 0, unknown: 0 }));

		const progress = await getProgress(cookie);
		expect((progress.last as RunRow).clientRunId).toBe("new");

		const weak = progress.weakTopics as { topic: string; misconception: number }[];
		expect(weak.map((entry) => entry.topic)).toEqual(["Recursion"]);
		expect(weak[0]?.misconception).toBe(2);
	});

	test("weakTopics counts only the sessions that had a wrong cell", async () => {
		const cookie = await signUp();
		await postRun(cookie, run("clean", "Recursion", { mastery: 2, lucky: 0, misconception: 0, unknown: 0 }));
		await postRun(cookie, run("dirty", "Recursion", { mastery: 1, lucky: 0, misconception: 0, unknown: 1 }));

		const weak = (await getProgress(cookie)).weakTopics as { topic: string; runs: number; unknown: number }[];
		expect(weak).toHaveLength(1);
		expect(weak[0]?.runs).toBe(1);
		expect(weak[0]?.unknown).toBe(1);
	});

	test("the overview carries the streak and the weekly goal from the stored rows", async () => {
		const cookie = await signUp();
		// `run()` finishes now, so a single post is a one-day streak that includes today.
		await postRun(cookie, run("today", "Big O notation", { mastery: 3, lucky: 1, misconception: 1, unknown: 0 }));

		const momentum = (await getProgress(cookie)).momentum as {
			streak: { current: number; longest: number; today: boolean };
			week: { sessions: number; goal: number };
			badges: { id: string; earned: boolean }[];
		};
		expect(momentum.streak).toEqual({ current: 1, longest: 1, today: true });
		expect(momentum.week).toEqual({ sessions: 1, goal: 3 });
		expect(momentum.badges.map((badge) => badge.id)).toEqual([
			"first-session",
			"streak-3",
			"clean-sweep",
			"calibrated",
			"map-builder",
		]);
		// One right answer was a guess and one wrong answer was confident: not calibrated.
		expect(momentum.badges.find((badge) => badge.id === "calibrated")?.earned).toBe(false);
		expect(momentum.badges.find((badge) => badge.id === "first-session")?.earned).toBe(true);
	});

	test("one learner never sees another learner's runs", async () => {
		const a = await signUp();
		const b = await signUp();
		await postRun(a, run("only-a", "Big O notation", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 }));

		expect((await getProgress(a)).runs as RunRow[]).toHaveLength(1);
		const bProgress = await getProgress(b);
		expect(bProgress.runs).toEqual([]);
		expect(bProgress.totals as Totals).toEqual({ mastery: 0, lucky: 0, misconception: 0, unknown: 0 });
	});

	test("DELETE empties the caller and leaves the other learner's row", async () => {
		const a = await signUp();
		const b = await signUp();
		await postRun(a, run("a-1", "Big O notation", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 }));
		await postRun(b, run("b-1", "Recursion", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 }));

		const deleted = await app.handle(
			new Request("http://localhost:3000/api/progress", { method: "DELETE", headers: { cookie: a } }),
		);
		expect(deleted.status).toBe(200);
		expect((await json(deleted)).deleted).toBe(1);

		expect((await getProgress(a)).runs).toEqual([]);
		expect((await getProgress(b)).runs as RunRow[]).toHaveLength(1);
	});

	test("cells that do not add up to the total are rejected, so a total can never disagree with its parts", async () => {
		const cookie = await signUp();
		const body = run("bad", "Big O notation", { mastery: 3, lucky: 0, misconception: 0, unknown: 0 });
		body.post.total = 9;
		const response = await postRun(cookie, body);
		expect(response.status).toBe(400);
		expect((await getProgress(cookie)).runs).toEqual([]);
	});

	test("a total above the per-cell cap is rejected by the body schema", async () => {
		const cookie = await signUp();
		const body = run("huge", "Big O notation", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 });
		body.post.total = 5_000;
		expect((await postRun(cookie, body)).status).toBe(422);
	});

	test("posting without a session is 401", async () => {
		const response = await app.handle(
			new Request("http://localhost:3000/api/progress/lesson", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(run("x", "Big O notation", { mastery: 1, lucky: 0, misconception: 0, unknown: 0 })),
			}),
		);
		expect(response.status).toBe(401);
	});
});

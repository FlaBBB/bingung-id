import { describe, expect, test } from "bun:test";
import { failuresFromTrace, getRun, listRuns, runDetail, saveRun, runSummary } from "@/lib/prototype-runs.ts";
import { db } from "@/lib/db/index.ts";
import type { ConceptMap, TestItem } from "@/lib/types.ts";
import { app } from "@/index.ts";

/**
 * The workbench's storage contract: a run survives the tab, and every run on the machine is readable.
 *
 * `/app` is local-only (see `lib/prototype-mode.ts`), so there is no other account to hide a row
 * from: the list is the machine's history and a run opens by id. The DDL/schema round trip is
 * covered by `db.test.ts`; here the point is the JSON boundary (the material, outputs and trace are
 * documents stored as text) and the two HTTP reads the list screen depends on.
 */

let counter = 0;
const uniqueEmail = () => `workbench${(counter += 1)}-${Date.now()}@example.com`;

async function signUp(): Promise<{ cookie: string; userId: string }> {
	const response = await app.handle(
		new Request("http://localhost:3000/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "Workbench", email: uniqueEmail(), password: "password123" }),
		}),
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as { user?: { id?: string } };
	return { cookie: response.headers.get("set-cookie")!.split(";")[0]!, userId: body.user?.id ?? "" };
}

const MAP: ConceptMap = {
	nodes: [
		{ id: "c1", type: "concept", label: "Rekursi" },
		{ id: "l1", type: "link", label: "membutuhkan" },
		{ id: "c2", type: "concept", label: "Kasus dasar" },
	],
	edges: [
		{ id: "e1", source: "c1", target: "l1" },
		{ id: "e2", source: "l1", target: "c2" },
	],
};

const ITEMS: TestItem[] = [
	{
		id: "i1",
		topic: "Rekursi",
		pre: {
			stem: "Apa yang menghentikan rekursi?",
			options: [
				{ id: "i1o1", text: "Kasus dasar", correct: true },
				{ id: "i1o2", text: "Iterasi", correct: false, misconception: "iterasi menghentikan rekursi" },
			],
		},
		post: {
			stem: "Mengapa setiap rekursi butuh kasus dasar?",
			options: [
				{ id: "i1o3", text: "Agar berhenti", correct: true },
				{ id: "i1o4", text: "Agar lebih cepat", correct: false, misconception: "kasus dasar mempercepat" },
			],
		},
	},
];

const TRACE = [
	{ kind: "build.start", transcriptChars: 460, words: 62, sources: 1 },
	{ kind: "attempt.start", attempt: 1, feedback: [] },
	{ kind: "stage.start", stage: "concepts", prompt: "p", promptChars: 1 },
	{ kind: "stage.reply", stage: "concepts", ms: 1200, reply: "{}", empty: false },
	{ kind: "rewrite", applied: [{ key: "c2", from: "basis kasus", to: "kasus dasar", reason: "standard" }], rejected: [], unresolved: [] },
	{ kind: "build.end", ms: 34_000, concepts: 2, propositions: 1, attempts: 1, map: true },
];

/** A build that finished, with one page it could not read and one model stage that threw. */
const TRACE_WITH_FAILURES = [
	{ kind: "tool.call", tool: "fetch:web.mit.edu", args: { url: "https://web.mit.edu/16.070/www/lecture/big_o.pdf" } },
	{ kind: "tool.result", tool: "fetch:web.mit.edu", ms: 104, ok: false, summary: "not a readable page (application/pdf)" },
	{ kind: "tool.call", tool: "search:keenable", args: { query: "big o notation" } },
	{ kind: "tool.result", tool: "search:keenable", ms: 600, ok: true, summary: "5 hits" },
	{ kind: "stage.error", stage: "relations", ms: 90_000, error: "the reply was cut at 5 200 tokens" },
];

async function stored(userId: string) {
	return saveRun(
		{
			userId,
			status: "ok",
			model: "test-model",
			promptVersion: "extract-14",
			itemsPromptVersion: "items-2",
			attempts: 1,
			durationMs: 34_000,
			totalDurationMs: 41_000,
			material: {
				sources: [{ kind: "text", label: "rekursi.txt", chars: 460 }],
				workingChars: 460,
				truncated: false,
				text: "Rekursi membutuhkan kasus dasar.",
			},
			outputs: { draft: null, map: MAP, kit: null, items: ITEMS, problems: ["proposition hub"] },
			trace: TRACE,
		},
		db,
	);
}

describe("stored runs", () => {
	test("a run round-trips with its outputs, trace and material", async () => {
		const { userId } = await signUp();
		const row = await stored(userId);
		const detail = runDetail(row);

		expect(detail.status).toBe("ok");
		expect(detail.concepts).toBe(2);
		expect(detail.propositions).toBe(1);
		expect(detail.items).toBe(1);
		expect(detail.material.text).toContain("kasus dasar");
		expect(detail.outputs?.map?.nodes).toHaveLength(3);
		expect(detail.outputs?.items?.[0]?.pre.stem).toContain("menghentikan");
		expect(detail.outputs?.problems).toEqual(["proposition hub"]);
		expect(detail.trace).toHaveLength(TRACE.length);
	});

	test("the list is the newest first and carries no outputs", async () => {
		const { userId } = await signUp();
		const first = await stored(userId);
		await new Promise((resolve) => setTimeout(resolve, 5));
		const second = await stored(userId);

		const rows = await listRuns(40, db);
		expect(rows.map((row) => row.id).indexOf(second.id)).toBeLessThan(rows.map((row) => row.id).indexOf(first.id));

		const summary = runSummary(rows[0]!) as unknown as Record<string, unknown>;
		expect(summary.outputs).toBeUndefined();
		expect(summary.trace).toBeUndefined();
		expect(summary.material).toEqual({
			sources: [{ kind: "text", label: "rekursi.txt", chars: 460 }],
			workingChars: 460,
			truncated: false,
		});
	});

	test("a run opens by id whichever account built it", async () => {
		const owner = await signUp();
		const row = await stored(owner.userId);
		expect((await getRun(row.id, db))?.id).toBe(row.id);
	});
});

describe("the failure report", () => {
	test("a failed tool and a failed stage are reported with their target", () => {
		const failures = failuresFromTrace(TRACE_WITH_FAILURES);
		expect(failures).toEqual([
			{
				kind: "tool",
				name: "fetch:web.mit.edu",
				target: "https://web.mit.edu/16.070/www/lecture/big_o.pdf",
				reason: "not a readable page (application/pdf)",
			},
			{ kind: "model", name: "relations", reason: "the reply was cut at 5 200 tokens" },
		]);
	});

	test("a successful call is not a failure", () => {
		expect(failuresFromTrace(TRACE_WITH_FAILURES).some((failure) => failure.name === "search:keenable")).toBe(false);
	});

	test("the report is stored with the run, and the list carries the count", async () => {
		const { userId } = await signUp();
		const [row] = [
			await saveRun(
				{
					userId,
					status: "ok",
					model: "test-model",
					promptVersion: "extract-15",
					attempts: 2,
					durationMs: 1_000,
					totalDurationMs: 2_000,
					material: { sources: [], workingChars: 0, truncated: false, text: "" },
					outputs: null,
					trace: TRACE_WITH_FAILURES,
				},
				db,
			),
		];
		expect(row!.failureCount).toBe(2);
		const detail = runDetail(row!);
		expect(detail.failures).toBe(2);
		expect(detail.failureDetail.map((failure) => failure.name)).toEqual(["fetch:web.mit.edu", "relations"]);
		expect(runSummary(row!).failures).toBe(2);
	});
});

describe("the run routes", () => {
	test("the list answers without a session", async () => {
		const response = await app.handle(new Request("http://localhost:3000/api/runs"));
		expect(response.status).toBe(200);
		const body = (await response.json()) as { runs?: unknown[] };
		expect(Array.isArray(body.runs)).toBe(true);
	});

	test("a stored run is listed and can be opened, and an unknown id is a 404", async () => {
		const { userId } = await signUp();
		const row = await stored(userId);

		const list = await app.handle(new Request("http://localhost:3000/api/runs"));
		const listed = (await list.json()) as { runs: { id: string; concepts: number; material: { text?: string } }[] };
		const summary = listed.runs.find((run) => run.id === row.id);
		expect(summary?.concepts).toBe(2);
		expect(summary?.material.text).toBeUndefined();

		const detail = await app.handle(new Request(`http://localhost:3000/api/runs/${row.id}`));
		expect(detail.status).toBe(200);
		const body = (await detail.json()) as { outputs?: { map?: { nodes: unknown[] } }; trace?: unknown[] };
		expect(body.outputs?.map?.nodes).toHaveLength(3);
		expect(body.trace).toHaveLength(TRACE.length);

		const missing = await app.handle(new Request("http://localhost:3000/api/runs/does-not-exist"));
		expect(missing.status).toBe(404);
	});

	test("a run built by another account is listed too", async () => {
		const owner = await signUp();
		const viewer = await signUp();
		const row = await stored(owner.userId);

		const asViewer = await app.handle(
			new Request("http://localhost:3000/api/runs", { headers: { cookie: viewer.cookie } }),
		);
		const listed = (await asViewer.json()) as { runs: { id: string }[] };
		expect(listed.runs.map((run) => run.id)).toContain(row.id);
	});
});

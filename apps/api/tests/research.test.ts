import { describe, expect, test } from "bun:test";
import { coerceJson } from "@/lib/json.ts";
import { parseAction, parsePageRange, researchBudget, researchEnabled, researchTerms } from "@/lib/research.ts";
import { createTracer, type TraceEvent } from "@/lib/trace.ts";
import type { FetchedPage, SearchHit } from "@/lib/web.ts";

const terms = [
	{ key: "c1", label: "Rekursi" },
	{ key: "c2", label: "basis kasus" },
	{ key: "c3", label: "ON" },
];

const action = (value: unknown) => JSON.stringify(value);
const page = (url: string): FetchedPage => ({
	url,
	title: "Big O notation",
	text: "O(N) tumbuh linear terhadap jumlah data.",
	chars: 39,
	truncated: false,
});
const hit: SearchHit = { title: "Big O", url: "https://x.test/big-o", snippet: "O(N) is linear" };

/** A chat that walks a scripted list of replies, then fails loudly if the loop asks for more. */
function scripted(replies: string[]) {
	let index = 0;
	const seen: string[] = [];
	return {
		chat: async (prompt: string) => {
			seen.push(prompt);
			const reply = replies[index];
			index += 1;
			if (reply === undefined) throw new Error("script exhausted");
			return reply;
		},
		seen,
	};
}

const deps = (replies: string[], overrides: Partial<Parameters<typeof researchTerms>[1]> = {}) => {
	const script = scripted(replies);
	return {
		deps: {
			chat: script.chat,
			search: async () => [hit],
			read: async (url: string) => page(url),
			...overrides,
		},
		script,
	};
};

describe("the evidence loop", () => {
	test("finishing on the first turn costs no tool call", async () => {
		const { deps: d } = deps([
			action({ action: "finish", terms: [{ key: "c3", canonical: "O(N)", confidence: 0.95, basis: "knowledge" }], unresolved: [] }),
		]);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(outcome.stop).toBe("finish");
		expect(outcome.turns).toBe(1);
		expect(outcome.tools).toBe(0);
		expect(outcome.terms).toHaveLength(1);
	});

	test("search then read then finish, in that order", async () => {
		const { deps: d, script } = deps([
			action({ action: "search", query: "O(N) big o notation", thought: "the source wrote ON" }),
			action({ action: "read", url: "https://x.test/big-o" }),
			action({ action: "finish", terms: [{ key: "c3", canonical: "O(N)", confidence: 0.95, basis: "web" }], unresolved: [] }),
		]);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(outcome.stop).toBe("finish");
		expect(outcome.turns).toBe(3);
		expect(outcome.tools).toBe(2);
		expect(outcome.steps.map((step) => step.action)).toEqual(["search", "read", "finish"]);
		expect(outcome.steps[0]!.summary).toContain("https://x.test/big-o");
		expect(outcome.steps[1]!.summary).toContain("O(N) tumbuh linear");
		// The next turn sees what the previous one found, or it would search the same thing again.
		expect(script.seen[1]).toContain("https://x.test/big-o");
	});

	test("a URL that appeared in no result is refused, and the model is told", async () => {
		let readCalls = 0;
		const { deps: d } = deps(
			[
				action({ action: "read", url: "https://invented.test/page" }),
				action({ action: "finish", terms: [], unresolved: [] }),
			],
			{ read: async (url: string) => (readCalls += 1, page(url)) },
		);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(readCalls).toBe(0);
		expect(outcome.steps[0]!.action).toBe("invalid");
		expect(outcome.steps[0]!.summary).toContain("not in a result");
		expect(outcome.stop).toBe("finish");
	});

	test("a budget that runs out still tries one answer without tools", async () => {
		const sink: TraceEvent[] = [];
		const tracer = createTracer("r1", { TRACE: "off" } as NodeJS.ProcessEnv, sink);
		// Two loop turns use the first two replies; the third is the forced finish.
		const { deps: d, script } = deps([
			action({ action: "search", query: "first" }),
			action({ action: "search", query: "second" }),
			action({ terms: [{ key: "c2", canonical: "kasus dasar", confidence: 0.9, basis: "knowledge" }], unresolved: ["c9"] }),
		]);
		const outcome = await researchTerms(
			{ terms, material: "materi", budget: researchBudget({ RECONCILE_TURNS: "2" } as NodeJS.ProcessEnv), tracer },
			d,
		);
		expect(outcome.stop).toBe("budget");
		expect(outcome.turns).toBe(2);
		expect(outcome.terms).toHaveLength(1);
		expect(outcome.unresolved).toEqual(["c9"]);
		expect(script.seen.at(-1)).toContain("turn budget is spent");
		expect(sink.some((event) => event.kind === "guard" && event.name === "research.budget")).toBe(true);
	});

	test("a budget that was already spent does not call the model at all", async () => {
		// A spent budget used to trigger a "finish now" call that re-decided every term from the
		// same prompt the single call already answered, and translated the lecture on the way.
		let calls = 0;
		const outcome = await researchTerms(
			{ terms, material: "materi", budget: { turns: 0, tools: 0, deadline: Date.now() + 1_000 } },
			{
				chat: async () => {
					calls += 1;
					return "{}";
				},
				search: async () => [],
				read: async (url: string) => page(url),
			},
		);
		expect(outcome.stop).toBe("error");
		expect(calls).toBe(0);
	});

	test("a page already read is not fetched twice", async () => {
		let reads = 0;
		const { deps: d } = deps(
			[
				action({ action: "search", query: "big o" }),
				action({ action: "read", url: "https://x.test/big-o" }),
				action({ action: "read", url: "https://x.test/big-o" }),
				action({ action: "finish", terms: [], unresolved: [] }),
			],
			{
				read: async (url: string) => {
					reads += 1;
					return page(url);
				},
			},
		);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(reads).toBe(1);
		expect(outcome.steps.some((step) => step.summary.includes("already read"))).toBe(true);
	});

	test("a page window is passed to the reader and the rest is named", async () => {
		const seen: ({ from: number; to: number } | undefined)[] = [];
		const { deps: d } = deps(
			[
				action({ action: "search", query: "big o" }),
				action({ action: "read", url: "https://x.test/big-o", pages: "1-20" }),
				action({ action: "finish", terms: [], unresolved: [] }),
			],
			{
				read: async (url: string, options: { pages?: { from: number; to: number } }) => {
					seen.push(options.pages);
					return { ...page(url), pages: 20, pageCount: 25, toPage: 20 };
				},
			},
		);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(seen[0]).toEqual({ from: 1, to: 20 });
		expect(outcome.steps.some((step) => step.summary.includes('ask for "21-25" for the rest'))).toBe(true);
	});

	test("a third PDF in one build is refused instead of read", async () => {
		const pdfHits: SearchHit[] = ["a", "b", "c"].map((name) => ({
			title: `Lecture ${name}`,
			url: `https://x.test/${name}.pdf`,
			snippet: "a lecture",
			kind: "pdf" as const,
		}));
		const { deps: d } = deps(
			[
				action({ action: "search", query: "big o" }),
				action({ action: "read", url: "https://x.test/a.pdf" }),
				action({ action: "read", url: "https://x.test/b.pdf" }),
				action({ action: "read", url: "https://x.test/c.pdf" }),
				action({ action: "finish", terms: [], unresolved: [] }),
			],
			{ search: async () => pdfHits },
		);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(outcome.steps.some((step) => step.summary.includes("already read 2 PDFs"))).toBe(true);
	});

	test("two malformed replies end the loop instead of paying for a third", async () => {
		const { deps: d } = deps(["not json", "{\"action\":\"dance\"}", "never reached"]);
		const outcome = await researchTerms({ terms, material: "materi", budget: researchBudget({}) }, d);
		expect(outcome.stop).toBe("error");
		expect(outcome.turns).toBe(2);
	});
});

describe("budget and actions", () => {
	test("the budget comes from the environment, with defaults", () => {
		const budget = researchBudget({ RECONCILE_TURNS: "4", RECONCILE_TOOLS: "3", RECONCILE_MS: "1000" } as NodeJS.ProcessEnv);
		expect(budget.turns).toBe(4);
		expect(budget.tools).toBe(3);
		expect(budget.deadline).toBeGreaterThan(Date.now());
		const fallback = researchBudget({} as NodeJS.ProcessEnv);
		expect(fallback.turns).toBe(10);
		expect(fallback.tools).toBe(8);
	});

	test("the loop is on by default and switched off by name", () => {
		expect(researchEnabled({} as NodeJS.ProcessEnv)).toBe(true);
		expect(researchEnabled({ RECONCILE_LOOP: "off" } as NodeJS.ProcessEnv)).toBe(false);
	});

	test("an action that cannot be executed is rejected, not guessed", () => {
		expect(() => parseAction({ action: "search" })).toThrow(/without a query/);
		expect(() => parseAction({ action: "read" })).toThrow(/without a url/);
		expect(() => parseAction({ action: "think" })).toThrow(/unknown action/);
		expect(parseAction({ action: "finish", terms: [{ key: "c1" }], unresolved: ["c2", 7] })).toEqual({
			action: "finish",
			terms: [{ key: "c1" }],
			unresolved: ["c2"],
		});
	});

	test("a page range is read from the action, and a bad one is rejected", () => {
		expect(parsePageRange("1-20")).toEqual({ from: 1, to: 20 });
		expect(parsePageRange("21–36")).toEqual({ from: 21, to: 36 });
		expect(parsePageRange("5")).toEqual({ from: 5, to: 5 });
		expect(parsePageRange("20-1")).toBeNull();
		expect(parsePageRange("one")).toBeNull();
		expect(parseAction({ action: "read", url: "https://x.test/a.pdf", pages: "1-20" })).toEqual({
			action: "read",
			url: "https://x.test/a.pdf",
			pages: { from: 1, to: 20 },
		});
		expect(() => parseAction({ action: "read", url: "https://x.test/a.pdf", pages: "end" })).toThrow(/page range/);
	});

	test("a fenced reply is still an action", () => {
		expect(coerceJson('```json\n{"action":"search","query":"x"}\n```')).toEqual({ action: "search", query: "x" });
	});
});

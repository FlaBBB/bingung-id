import { describe, expect, test } from "bun:test";
import { forStorage, graphHash, traceToSteps } from "@/lib/trajectory";

/**
 * The server's trace is a log; the panel shows a pipeline. This file pins the reading, because a
 * trace whose shape changes must not silently turn into rows that say nothing.
 */
describe("trace to steps", () => {
	test("a stage's question and answer become one row, not two", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "concepts", prompt: "prompt text", promptChars: 11 },
				{ kind: "stage.reply", stage: "concepts", ms: 1200, reply: '{"concepts":[]}', empty: false },
			],
			"build",
			1_000,
		);
		expect(steps).toHaveLength(1);
		expect(steps[0]!.name).toBe("draft concepts");
		expect(steps[0]!.request).toBe("prompt text");
		expect(steps[0]!.reply).toBe('{"concepts":[]}');
		expect(steps[0]!.ms).toBe(1200);
		expect(steps[0]!.detail).toContain("1200 ms");
	});

	test("a stored file read at the start of the run gets its own row, with what it cost", () => {
		const steps = traceToSteps(
			[
				{ kind: "material.read", label: "deck.pdf", sourceKind: "pdf", chars: 14_606, ms: 54_000, pages: 38, scannedPages: 2, imagesRead: 8 },
				{ kind: "build.start", transcriptChars: 14_606, words: 2_384, sources: 1 },
			],
			"build",
			1_000,
		);
		expect(steps[0]!.name).toBe("read deck.pdf");
		expect(steps[0]!.detail).toContain("38 pages");
		expect(steps[0]!.detail).toContain("8 picture(s) read");
		expect(steps[0]!.detail).toContain("54 s");
		// The read is real time the learner waited, so the next row starts after it.
		expect(steps[1]!.at).toBe(55_000);
	});

	test("rows carry the running clock, so +Ns is what the learner waited", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "relations", prompt: "a", promptChars: 1 },
				{ kind: "stage.reply", stage: "relations", ms: 5_000, reply: "b", empty: false },
				{ kind: "guard", name: "grounding", dropped: ["x"], keptIn: 3, keptOut: 2 },
			],
			"build",
			1_000,
		);
		expect(steps.map((step) => step.at)).toEqual([1_000, 6_000]);
	});

	test("a stage the model never answered still has a row", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "relations", prompt: "a", promptChars: 1 },
				{ kind: "stage.error", stage: "relations", ms: 90_000, error: "timeout" },
			],
			"build",
			0,
		);
		expect(steps).toHaveLength(1);
		expect(steps[0]!.detail).toContain("timeout");
	});

	test("guards, rubric failures and rewrites say what they did", () => {
		const steps = traceToSteps(
			[
				{ kind: "guard", name: "grounding", dropped: ["a --x--> b", "c --y--> d"], keptIn: 9, keptOut: 7 },
				{ kind: "rubric", problems: ["proposition hub", "cross-link missing"] },
				{
					kind: "rewrite",
					applied: [{ key: "c2", from: "basis kasus", to: "kasus dasar", reason: "standard term" }],
					rejected: ["bukan istilah: same as the original"],
					unresolved: [],
				},
			],
			"build",
			0,
		);
		expect(steps.map((step) => step.kind)).toEqual(["guard", "rubric", "rewrite"]);
		expect(steps[0]!.detail).toContain("2 dropped");
		expect(steps[0]!.reply).toContain("a --x--> b");
		expect(steps[1]!.reply).toContain("cross-link missing");
		expect(steps[2]!.detail).toBe("basis kasus → kasus dasar");
		expect(steps[2]!.reply).toContain("✓ basis kasus → kasus dasar — standard term");
	});

	test("the build's total duration is not added to a clock that already counted its stages", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "relations", prompt: "a", promptChars: 1 },
				{ kind: "stage.reply", stage: "relations", ms: 10_000, reply: "b", empty: false },
				{ kind: "build.end", ms: 40_000, concepts: 8, propositions: 7, attempts: 1, map: true },
				{ kind: "stage.start", stage: "items 1-3", prompt: "c", promptChars: 1 },
				{ kind: "stage.reply", stage: "items 1-3", ms: 2_000, reply: "d", empty: false },
			],
			"build",
			0,
		);
		// The questions start after the ten seconds the stages took, not after forty more.
		expect(steps.map((step) => step.at)).toEqual([0, 10_000, 10_000]);
		expect(steps[2]!.phase).toBe("items");
	});

	test("a tool call and its result are one row", () => {
		const steps = traceToSteps(
			[
				{ kind: "tool.call", tool: "search:keenable", args: { query: "rekursi terminology", limit: 5 } },
				{ kind: "tool.result", tool: "search:keenable", ms: 600, ok: true, summary: "5 hits: Rekursi" },
			],
			"build",
			0,
		);
		expect(steps).toHaveLength(1);
		expect(steps[0]!.name).toBe("search the web");
		expect(steps[0]!.detail).toContain("rekursi terminology");
		expect(steps[0]!.reply).toBe("5 hits: Rekursi");
	});

	test("a tool result keeps its whole payload, not only the one-line summary", () => {
		const steps = traceToSteps(
			[
				{ kind: "tool.call", tool: "search:keenable", args: { query: "big o terminology", limit: 5 } },
				{
					kind: "tool.result",
					tool: "search:keenable",
					ms: 600,
					ok: true,
					summary: "2 hits: Big O",
					detail: "1. Big O\n   https://x.test/a\n   O(log N) membagi dua data.\n\n2. Kompleksitas",
				},
			],
			"build",
			0,
		);
		expect(steps[0]!.reply).toContain("https://x.test/a");
		expect(steps[0]!.reply).toContain("O(log N) membagi dua data.");
	});

	test("reading a page is its own row, with the URL it opened", () => {
		const steps = traceToSteps(
			[
				{ kind: "tool.call", tool: "fetch:example.test", args: { url: "https://example.test/big-o" } },
				{ kind: "tool.result", tool: "fetch:example.test", ms: 300, ok: true, summary: "1200 chars from Big O", detail: "O(N) tumbuh linear." },
			],
			"build",
			0,
		);
		expect(steps[0]!.name).toBe("read the page");
		expect(steps[0]!.detail).toContain("https://example.test/big-o");
		expect(steps[0]!.reply).toBe("O(N) tumbuh linear.");
	});

	test("a failed tool is an error row, not a tool row with a sad detail", () => {
		const steps = traceToSteps(
			[
				{ kind: "tool.call", tool: "fetch:web.mit.edu", args: { url: "https://web.mit.edu/big_o.pdf" } },
				{ kind: "tool.result", tool: "fetch:web.mit.edu", ms: 104, ok: false, summary: "not a readable page (application/pdf)" },
				{ kind: "stage.start", stage: "relations", prompt: "p", promptChars: 1 },
				{ kind: "stage.error", stage: "relations", ms: 90_000, error: "the reply was cut" },
			],
			"build",
			0,
		);
		expect(steps.map((step) => step.kind)).toEqual(["error", "error"]);
		expect(steps[0]!.detail).toContain("failed");
		expect(steps[0]!.reply).toContain("application/pdf");
	});

	test("the end of a build says how it ended", () => {
		const delivered = traceToSteps(
			[{ kind: "build.end", ms: 34_000, concepts: 8, propositions: 7, attempts: 1, map: true }],
			"build",
			0,
		);
		expect(delivered[0]!.name).toBe("map ready");
		expect(delivered[0]!.phase).toBe("build");
		expect(delivered[0]!.detail).toContain("8 concepts");

		const failed = traceToSteps(
			[{ kind: "build.end", ms: 1_000, concepts: 0, propositions: 0, attempts: 3, map: false }],
			"build",
			0,
		);
		expect(failed[0]!.name).toBe("no map");
	});

	test("an event it does not know is skipped, not rendered as blank", () => {
		const steps = traceToSteps(
			[{ kind: "something.new", payload: 1 }, { nope: true }],
			"build",
			0,
		);
		expect(steps).toEqual([]);
	});

	test("a long reply is shown whole, and only the browser history keeps a capped copy", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "relations", prompt: "p".repeat(9_000), promptChars: 9_000 },
				{ kind: "stage.reply", stage: "relations", ms: 1, reply: "r".repeat(9_000), empty: false },
			],
			"build",
			0,
		);
		expect(steps[0]!.reply).toHaveLength(9_000);
		const stored = forStorage({ id: "r", startedAt: 0, status: "ok", sources: [], steps });
		expect(stored.steps[0]!.request!.length).toBeLessThan(9_000);
		expect(stored.steps[0]!.reply!.endsWith("…")).toBe(true);
	});

	test("the row says how long the model's reply was, not how much of it the trace kept", () => {
		const steps = traceToSteps(
			[
				{ kind: "stage.start", stage: "relations", prompt: "p", promptChars: 1 },
				{ kind: "stage.reply", stage: "relations", ms: 3_313, reply: "r".repeat(4_000), replyChars: 11_250, empty: false },
			],
			"build",
			0,
		);
		expect(steps[0]!.detail).toBe("3313 ms · 11250 chars back");
	});
});

describe("graph identity", () => {
	test("the same graph hashes the same, a changed one does not", () => {
		const map = { nodes: [{ id: "c1", type: "concept", label: "Rekursi" }], edges: [] };
		expect(graphHash(map)).toBe(graphHash({ ...map }));
		expect(graphHash(map)).not.toBe(graphHash({ ...map, edges: [{ id: "e1" }] }));
	});
});

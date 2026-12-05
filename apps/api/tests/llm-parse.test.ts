import { afterEach, describe, expect, test } from "bun:test";
import { coerceJson, contentToText, effortLadder, extractItems, parseConcepts, parsePropositions, reasoningAllowance } from "@/lib/llm.ts";
import { createTracer, type TraceEvent } from "@/lib/trace.ts";

/**
 * The model envelope is the most brittle part of the pipeline: content can be a
 * string, a parts array (reasoning models) or null, and the JSON can arrive
 * inside a fence with prose around it.
 */
describe("completion content", () => {
	test("keeps a plain string", () => {
		expect(contentToText("hello")).toBe("hello");
	});

	test("keeps only text parts from a reasoning model", () => {
		const parts = [
			{ type: "thinking", thinking: "should be dropped" },
			{ type: "text", text: '{"a":1}' },
		];
		expect(contentToText(parts)).toBe('{"a":1}');
	});

	test("returns empty for null and for junk parts", () => {
		expect(contentToText(null)).toBe("");
		expect(contentToText([{ type: "text" }, 42, null])).toBe("");
	});
});

describe("json coercion", () => {
	test("unwraps a fenced reply", () => {
		expect(coerceJson('```json\n{"items":[]}\n```')).toEqual({ items: [] });
	});

	test("ignores prose around the object", () => {
		expect(coerceJson('Sure! Here it is:\n{"ok":true}\nHope that helps.')).toEqual({ ok: true });
	});

	test("throws when there is no object", () => {
		expect(() => coerceJson("no json here")).toThrow(/no JSON object/);
	});
});

describe("concept stage", () => {
	test("falls back to positional keys when the model omits them", () => {
		const concepts = parseConcepts({
			concepts: [{ label: "inheritance" }, { label: "reuse" }],
		});
		expect(concepts.map((concept) => concept.key)).toEqual(["c1", "c2"]);
	});

	test("rejects a concept without a label", () => {
		expect(() => parseConcepts({ concepts: [{ key: "c1" }] })).toThrow(/has no label/);
	});

	test("rejects a reply that lost the array", () => {
		expect(() => parseConcepts({ propositions: [] })).toThrow(/missing concepts\[\]/);
	});
});

describe("the reasoning ladder", () => {
	test("a JSON call never offers more than a capped share of reasoning", () => {
		expect(reasoningAllowance(undefined)).toBe(0);
		expect(reasoningAllowance("none")).toBe(0);
		expect(reasoningAllowance("low")).toBe(4_000);
		expect(reasoningAllowance("medium")).toBe(14_000);
		expect(reasoningAllowance("max")).toBe(14_000);
	});

	test("the ladder ends without reasoning, because lowering the effort is not enough", () => {
		// Measured: a low-effort relation prompt spent its whole budget reasoning and returned no text.
		expect(effortLadder("low")).toEqual(["low", "none"]);
		expect(effortLadder("medium")).toEqual(["medium", "low", "none"]);
		expect(effortLadder("max")).toEqual(["max", "low", "none"]);
		expect(effortLadder(undefined)).toEqual([undefined]);
		expect(effortLadder("none")).toEqual(["none"]);
	});
});

describe("the no-reasoning rung on the wire", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("asks for reasoning_effort none instead of the model's default, and traces the empty rung", async () => {
		const bodies: Record<string, unknown>[] = [];
		globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
			bodies.push(body);
			// A reasoning model at `low` that thinks through the whole budget: no text, cut at the limit.
			const reply =
				body.reasoning_effort === "low"
					? { choices: [{ message: { content: "" }, finish_reason: "length" }] }
					: { choices: [{ message: { content: "not json" }, finish_reason: "stop" }] };
			return new Response(JSON.stringify(reply), { status: 200, headers: { "content-type": "application/json" } });
		}) as unknown as typeof fetch;

		const trace: TraceEvent[] = [];
		await expect(
			extractItems(
				"materi",
				["rekursi"],
				{ baseUrl: "http://llm.test/v1", apiKey: "k", model: "m", jsonEffort: "low" },
				{ callTimeoutMs: 5_000, tracer: createTracer("t", { TRACE: "off" }, trace) },
			),
		).rejects.toThrow(/item batch/);

		// Leaving the field out asks for the model's default, which for DeepSeek V4.1 Flash is reasoning.
		expect(bodies.every((body) => typeof body.reasoning_effort === "string")).toBe(true);
		expect(bodies[0]?.reasoning_effort).toBe("low");
		expect(bodies[1]?.reasoning_effort).toBe("none");
		expect(trace.some((event) => event.kind === "guard" && event.name === "reasoning.exhausted")).toBe(true);
	});
});

describe("relation stage", () => {
	const concepts = [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "reuse" },
	];

	test("keeps the verbatim evidence span", () => {
		const propositions = parsePropositions(
			{
				propositions: [
					{ concept: "c1", link: "bertujuan", to: "c2", evidence: "Tujuan inheritance sebenarnya untuk reuse kode." },
				],
			},
			concepts,
		);
		expect(propositions[0]!.evidence).toContain("reuse kode");
	});

	test("a proposition outside the extracted concepts is a hard error", () => {
		expect(() =>
			parsePropositions({ propositions: [{ concept: "c1", link: "x", to: "c9" }] }, concepts),
		).toThrow(/outside the extracted set/);
	});

	test("a concept label written where its key belongs is resolved to the key", () => {
		const propositions = parsePropositions(
			{ propositions: [{ concept: "Inheritance", link: "bertujuan untuk", to: "c2" }] },
			concepts,
		);
		expect(propositions[0]!.concept).toBe("c1");
	});

	test("the key and the label in one string (\"c1: inheritance\") is resolved to the key", () => {
		// The shape the model actually writes, and the one that cost a whole relation stage per attempt.
		const propositions = parsePropositions(
			{
				propositions: [
					{ concept: "c1: inheritance", link: "bertujuan untuk", to: "c2 - reuse" },
					{ concept: "c1 (inheritance)", link: "membuat", to: "reuse" },
				],
			},
			concepts,
		);
		expect(propositions.map((p) => [p.concept, p.to])).toEqual([
			["c1", "c2"],
			["c1", "c2"],
		]);
	});

	test("a proposition without a link is rejected", () => {
		expect(() =>
			parsePropositions({ propositions: [{ concept: "c1", link: " ", to: "c2" }] }, concepts),
		).toThrow(/has no link/);
	});
});

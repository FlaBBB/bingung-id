import { describe, expect, test } from "bun:test";
import { createTracer, type TraceEvent, traceDropped, tracePrompt, traceReply } from "@/lib/trace.ts";

/**
 * The trace has two readers: the JSONL file an operator greps, and the array the prototype's
 * trajectory panel reads out of the HTTP reply. Turning the file off must not blind the second one.
 */
describe("process trace", () => {
	test("the sink receives events even when the file is switched off", () => {
		const sink: TraceEvent[] = [];
		const tracer = createTracer("b1", { TRACE: "off" } as NodeJS.ProcessEnv, sink);
		tracer.event({ kind: "build.start", transcriptChars: 10, words: 2, sources: 1 });
		expect(tracer.path).toBeNull();
		expect(sink).toHaveLength(1);
		expect(sink[0]!.kind).toBe("build.start");
	});

	test("a reply keeps its whole disagreement, not only its first rows", () => {
		const reply = '{"propositions":[{"concept":"c1: Rekursi","link":"membutuhkan","to":"c2"}]}';
		expect(traceReply(reply)).toBe(reply);
	});

	test("a url slug survives redaction, a long key does not", () => {
		// The first would be redacted by a loose 32-character pattern, and it is the evidence the
		// trace exists to show.
		const url = "https://towardsdatascience.com/the-fundamentals-of-the-big-o-notation-7fe14210b675";
		expect(traceReply(url)).toBe(url);
		expect(traceReply(`token ${"A".repeat(44)} here`)).toBe("token <redacted> here");
	});

	test("a full relation reply is kept whole, an enormous one is capped", () => {
		// A 5 200-token relation reply is about 18 000 characters; the stored run must show all of it.
		const relations = `{"propositions":[${'{"concept":"c1","link":"jenis dari","to":"c2","evidence":"INNER JOIN hanya mengembalikan baris yang memiliki pasangan"},'.repeat(150)}]}`;
		expect(relations.length).toBeGreaterThan(17_000);
		expect(traceReply(relations)).toBe(relations);
		expect(traceReply("lorem ipsum ".repeat(5_000))).toHaveLength(20_000);
	});

	test("a key that slipped into a prompt is redacted", () => {
		expect(tracePrompt("Bearer sk-abcdefghij1 is not going to a trace file")).toBe(
			"Bearer <redacted> is not going to a trace file",
		);
	});

	test("a long drop list is counted, not listed", () => {
		const dropped = Array.from({ length: 30 }, (_, index) => `row ${index}`);
		const reported = traceDropped(dropped);
		expect(reported).toHaveLength(21);
		expect(reported[20]).toContain("10 more");
	});

	test("a short drop list is kept as it is", () => {
		expect(traceDropped(["a", "b"])).toEqual(["a", "b"]);
	});
});

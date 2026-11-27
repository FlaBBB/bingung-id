import { describe, expect, test } from "bun:test";
import { MIN_TRANSCRIPT, transcriptProblem } from "@/lib/limits.ts";

/** A real lecture transcript is 25-35k characters; the old 20k ceiling rejected it. */
describe("transcript bounds", () => {
	test("accepts a 29k lecture transcript at the 60k default", () => {
		expect(transcriptProblem("x".repeat(29_009), 60_000)).toBeNull();
	});

	test("accepts the 60k boundary and rejects one character more", () => {
		expect(transcriptProblem("x".repeat(60_000), 60_000)).toBeNull();
		expect(transcriptProblem("x".repeat(60_001), 60_000)).toContain("60000");
	});

	test("rejects a transcript below the minimum, naming the minimum", () => {
		const message = transcriptProblem("x".repeat(MIN_TRANSCRIPT - 1), 60_000);
		expect(message).toContain(`at least ${MIN_TRANSCRIPT}`);
	});

	test("the over-limit message says how to raise the limit", () => {
		expect(transcriptProblem("x".repeat(61_000), 60_000)).toContain("MAX_TRANSCRIPT_CHARS");
	});
});

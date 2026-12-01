import { describe, expect, test } from "bun:test";
import { applyRewrites, parseRewrites } from "@/lib/reconcile.ts";

const concepts = [
	{ key: "c1", label: "ON" },
	{ key: "c2", label: "stack" },
];

describe("terminology rewrites", () => {
	test("a confident correction lands, and says what it replaced", () => {
		const reply = JSON.parse('{"terms":[{"key":"c1","canonical":"O(N)","confidence":0.95,"reason":"ASR wrote ON"}]}');
		const result = applyRewrites(concepts, parseRewrites(reply));
		expect(result.concepts[0]!.label).toBe("O(N)");
		expect(result.concepts[0]!.provenance).toBe("corrected");
		expect(result.concepts[0]!.asWritten).toBe("ON");
		expect(result.concepts[1]!.label).toBe("stack");
	});

	test("a guess below the floor changes nothing", () => {
		const reply = JSON.parse('{"terms":[{"key":"c1","canonical":"O(N)","confidence":0.4,"reason":"maybe"}]}');
		const result = applyRewrites(concepts, parseRewrites(reply));
		expect(result.concepts[0]!.label).toBe("ON");
		expect(result.applied).toHaveLength(0);
	});

	test("a term the model itself calls unresolved is not rewritten", () => {
		const reply = JSON.parse('{"terms":[{"key":"c1","canonical":"O(N)","confidence":0.99,"reason":"x"}],"unresolved":["c1"]}');
		const result = applyRewrites(concepts, parseRewrites(reply), ["c1"]);
		expect(result.concepts[0]!.label).toBe("ON");
	});
});

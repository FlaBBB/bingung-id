import { describe, expect, test } from "bun:test";
import { propositionsOf } from "@/lib/map";
import type { ConceptMap } from "@/lib/types";

function map(edges: { id: string; source: string; target: string }[]): ConceptMap {
	return {
		nodes: [
			{ id: "c1", type: "concept", label: "inheritance" },
			{ id: "l1", type: "link", label: "bertujuan" },
			{ id: "c2", type: "concept", label: "reuse kode" },
			{ id: "c3", type: "concept", label: "duplikasi" },
		],
		edges,
	};
}

describe("reference propositions", () => {
	test("a concept -> link -> concept path reads as one proposition", () => {
		const out = propositionsOf(
			map([
				{ id: "e1", source: "c1", target: "l1" },
				{ id: "e2", source: "l1", target: "c2" },
			]),
		);
		expect(out).toHaveLength(1);
		expect(out[0]!.text).toBe("inheritance --bertujuan--> reuse kode");
	});

	test("a link with two inbound concepts yields two propositions", () => {
		const out = propositionsOf(
			map([
				{ id: "e1", source: "c1", target: "l1" },
				{ id: "e2", source: "c3", target: "l1" },
				{ id: "e3", source: "l1", target: "c2" },
			]),
		);
		expect(out).toHaveLength(2);
	});

	test("a dangling link is not a proposition", () => {
		expect(propositionsOf(map([{ id: "e1", source: "l1", target: "c2" }]))).toEqual([]);
	});
});

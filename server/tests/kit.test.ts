import { describe, expect, test } from "bun:test";
import { buildKit, composePropositions, draftToMap, validateDraft } from "@/lib/kit.ts";
import { diagnose } from "@/lib/diagnosis.ts";
import type { DraftMap } from "@/lib/types.ts";

const draft: DraftMap = {
	concepts: [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "subclass" },
		{ key: "c3", label: "superclass" },
	],
	propositions: [
		{ concept: "c2", link: "mewarisi dari", to: "c3" },
		{ concept: "c1", link: "adalah", to: "c2" },
	],
};

describe("kit generation", () => {
	test("draftToMap keeps only real concepts as nodes", () => {
		const map = draftToMap(draft);
		expect(map.nodes.filter((n) => n.type === "concept")).toHaveLength(3);
		expect(map.nodes.filter((n) => n.type === "link")).toHaveLength(2);
	});

	test("composePropositions yields one triple per concept-link-concept", () => {
		const props = composePropositions(draftToMap(draft));
		expect(props).toHaveLength(2);
		expect(props[0]!.text).toBe("subclass --mewarisi dari--> superclass");
	});

	test("buildKit strips all structure", () => {
		const kit = buildKit(draftToMap(draft));
		expect(kit.concepts).toHaveLength(3);
		expect(kit.links).toHaveLength(2);
		expect(kit).not.toHaveProperty("edges");
		expect(kit.concepts[0]).not.toHaveProperty("position");
	});

	test("validateDraft rejects unknown concept references", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "a" },
				{ key: "c2", label: "b" },
				{ key: "c3", label: "c" },
			],
			propositions: [
				{ concept: "c1", link: "x", to: "zzz" },
				{ concept: "c1", link: "y", to: "c2" },
				{ concept: "c2", link: "z", to: "c3" },
			],
		};
		expect(validateDraft(bad).some((p) => p.includes("unknown concepts"))).toBe(true);
	});
});

describe("diagnosis", () => {
	test("identical maps score 1.0 with nothing missing or excessive", () => {
		const goal = draftToMap(draft);
		const result = diagnose(goal, draftToMap(draft));
		expect(result.score).toBe(1);
		expect(result.missing).toBe(0);
		expect(result.excessive).toBe(0);
	});

	test("empty learner map marks every goal proposition missing", () => {
		const goal = draftToMap(draft);
		const result = diagnose(goal, { nodes: goal.nodes, edges: [] });
		expect(result.score).toBe(0);
		expect(result.missing).toBe(result.totalGoalPropositions);
	});

	test("an extra relation is excessive without regressing coverage", () => {
		const goal = draftToMap(draft);
		const link = goal.nodes.find((n) => n.type === "link" && n.label === "mewarisi dari")!;
		const inheritance = goal.nodes.find((n) => n.type === "concept" && n.label === "inheritance")!;
		const superclass = goal.nodes.find((n) => n.type === "concept" && n.label === "superclass")!;

		const learner = {
			nodes: goal.nodes,
			edges: [
				...goal.edges,
				{ id: "x1", source: inheritance.id, target: link.id },
				{ id: "x2", source: link.id, target: superclass.id },
			],
		};

		const result = diagnose(goal, learner);
		expect(result.correct).toBe(result.totalGoalPropositions);
		expect(result.excessive).toBe(1);
	});

	test("duplicate triples are counted once", () => {
		const goal = draftToMap(draft);
		const link = goal.nodes.find((n) => n.type === "link" && n.label === "mewarisi dari")!;
		const inheritance = goal.nodes.find((n) => n.type === "concept" && n.label === "inheritance")!;
		const superclass = goal.nodes.find((n) => n.type === "concept" && n.label === "superclass")!;

		// Two separate edges of the same shape produce the same triple twice.
		const learner = {
			nodes: goal.nodes,
			edges: [
				{ id: "a1", source: inheritance.id, target: link.id },
				{ id: "a2", source: link.id, target: superclass.id },
				{ id: "b1", source: inheritance.id, target: link.id },
				{ id: "b2", source: link.id, target: superclass.id },
			],
		};

		const result = diagnose(goal, learner);
		expect(result.excessive).toBe(1);
	});
});

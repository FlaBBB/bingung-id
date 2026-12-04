import { describe, expect, test } from "bun:test";
import { buildKit, composePropositions, draftToMap, pruneUngrounded, validateDraft } from "@/lib/kit.ts";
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

	test("a usable draft passes the whole gate", () => {
		const good: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "subclass" },
				{ key: "c3", label: "superclass" },
			],
			propositions: [
				{ concept: "c2", link: "mewarisi", to: "c3" },
				{ concept: "c1", link: "membuat", to: "c2" },
				{ concept: "c1", link: "mengandalkan", to: "c3" },
			],
		};
		expect(validateDraft(good)).toEqual([]);
	});

	test("duplicate labels are rejected — the scorer compares propositions by label", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "subclass" },
				{ key: "c2", label: "subclass" },
				{ key: "c3", label: "superclass" },
			],
			propositions: [
				{ concept: "c1", link: "mewarisi", to: "c3" },
				{ concept: "c2", link: "mewarisi", to: "c3" },
			],
		};
		expect(validateDraft(bad).some((p) => p.includes("duplicate concept label"))).toBe(true);
	});

	test("a concept in no proposition is flagged instead of parked silently", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "a" },
				{ key: "c2", label: "b" },
				{ key: "c3", label: "c" },
				{ key: "c4", label: "orphan" },
			],
			propositions: [
				{ concept: "c1", link: "x", to: "c2" },
				{ concept: "c2", link: "y", to: "c3" },
			],
		};
		const problems = validateDraft(bad);
		expect(problems.some((p) => p.includes("no proposition") && p.includes("orphan"))).toBe(true);
	});

	test("a repeated triple is a duplicate, not extra evidence", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "a" },
				{ key: "c2", label: "b" },
				{ key: "c3", label: "c" },
			],
			propositions: [
				{ concept: "c1", link: "x", to: "c2" },
				{ concept: "c1", link: "X", to: "c2" },
				{ concept: "c2", link: "y", to: "c3" },
			],
		};
		expect(validateDraft(bad).some((p) => p.includes("duplicate proposition"))).toBe(true);
	});

	test("a sentence inside a concept box is rejected", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance membuat subclass mewarisi method superclass" },
				{ key: "c2", label: "reuse" },
				{ key: "c3", label: "duplikasi" },
			],
			propositions: [
				{ concept: "c1", link: "bertujuan", to: "c2" },
				{ concept: "c2", link: "mengurangi", to: "c3" },
			],
		};
		expect(validateDraft(bad).some((p) => p.includes("read like sentences"))).toBe(true);
	});

	test("a category and its kinds are not near-duplicates", () => {
		// The lecture this comes from enumerates five kinds of JOIN. The concepts prompt requires the
		// category and every kind, so a subset test on label words rejected the correct draft
		// (run d8a16666): "JOIN" is a word of "INNER JOIN", but they are two taught ideas.
		const taxonomy: DraftMap = {
			concepts: [
				{ key: "c1", label: "JOIN" },
				{ key: "c2", label: "INNER JOIN" },
				{ key: "c3", label: "LEFT JOIN" },
				{ key: "c4", label: "kedua tabel" },
			],
			propositions: [
				{ concept: "c1", link: "memiliki jenis", to: "c2" },
				{ concept: "c1", link: "memiliki jenis", to: "c3" },
				{ concept: "c2", link: "menampilkan baris yang cocok di", to: "c4" },
			],
		};
		expect(validateDraft(taxonomy)).toEqual([]);
	});

	test("two labels that differ only in case are still a duplicate", () => {
		const bad: DraftMap = {
			concepts: [
				{ key: "c1", label: "Big O" },
				{ key: "c2", label: "BIG O" },
				{ key: "c3", label: "tahapan" },
			],
			propositions: [
				{ concept: "c1", link: "mengukur", to: "c3" },
				{ concept: "c2", link: "mengukur", to: "c3" },
			],
		};
		expect(validateDraft(bad).some((p) => p.includes("duplicate concept label(s)"))).toBe(true);
	});

	test("a verb used twice ships two link cards, one per proposition", () => {
		const map = draftToMap({
			concepts: [
				{ key: "c1", label: "O(1)" },
				{ key: "c2", label: "O(N)" },
				{ key: "c3", label: "konstan" },
			],
			propositions: [
				{ concept: "c1", link: "adalah", to: "c3" },
				{ concept: "c2", link: "adalah", to: "c3" },
			],
		});
		const links = map.nodes.filter((node) => node.type === "link");
		expect(links).toHaveLength(2);
		expect(links.map((link) => link.label)).toEqual(["adalah", "adalah"]);
		expect(buildKit(map).links).toHaveLength(2);
	});

	test("draftToMap drops a repeated triple", () => {
		const map = draftToMap({
			concepts: [
				{ key: "c1", label: "a" },
				{ key: "c2", label: "b" },
				{ key: "c3", label: "c" },
			],
			propositions: [
				{ concept: "c1", link: "x", to: "c2" },
				{ concept: "c1", link: "x", to: "c2" },
				{ concept: "c2", link: "y", to: "c3" },
			],
		});
		expect(composePropositions(map)).toHaveLength(2);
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

describe("grounding", () => {
	const transcript =
		"Tujuan inheritance sebenarnya untuk reuse kode. Subclass mewarisi atribut dan method dari superclass.";

	test("a relation whose concepts occur in the transcript is kept", () => {
		const draft: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "reuse kode" },
				{ key: "c3", label: "subclass" },
				{ key: "c4", label: "superclass" },
			],
			propositions: [
				{ concept: "c1", link: "bertujuan", to: "c2" },
				{ concept: "c3", link: "mewarisi dari", to: "c4" },
			],
		};
		const grounded = pruneUngrounded(draft, transcript);
		expect(grounded.dropped).toEqual([]);
		expect(grounded.draft.propositions).toHaveLength(2);
	});

	test("an invented concept removes its relations and the concept itself", () => {
		const draft: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "reuse kode" },
				{ key: "c3", label: "kuantum" },
			],
			propositions: [
				{ concept: "c1", link: "bertujuan", to: "c2" },
				{ concept: "c1", link: "menyebabkan", to: "c3" },
			],
		};
		const grounded = pruneUngrounded(draft, transcript);
		expect(grounded.dropped).toHaveLength(1);
		expect(grounded.draft.concepts.map((c) => c.key)).toEqual(["c1", "c2"]);
	});

	test("a paraphrase is kept only when its evidence is verbatim", () => {
		const draft: DraftMap = {
			concepts: [
				{ key: "c1", label: "pewarisan atribut" },
				{ key: "c2", label: "method superclass" },
				{ key: "c3", label: "kelas turunan" },
			],
			propositions: [
				{
					concept: "c1",
					link: "mencakup",
					to: "c2",
					evidence: "Subclass mewarisi atribut dan method dari superclass",
				},
				{
					concept: "c1",
					link: "sama dengan",
					to: "c3",
					evidence: "pewarisan atribut identik dengan kelas turunan",
				},
			],
		};
		const grounded = pruneUngrounded(draft, transcript);
		expect(grounded.draft.propositions).toHaveLength(1);
		expect(grounded.dropped).toHaveLength(1);
		expect(grounded.draft.propositions[0]!.evidence).toContain("Subclass");
	});
});

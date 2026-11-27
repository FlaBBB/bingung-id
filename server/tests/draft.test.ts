import { describe, expect, test } from "bun:test";
import {
	classifyProblems,
	draftWithRepair,
	fallbackDraft,
	pruneWeakEvidence,
	type Drafter,
	type DraftFeedback,
} from "@/lib/draft.ts";
import { normaliseDraft } from "@/lib/kit.ts";
import type { DraftMap } from "@/lib/types.ts";

const transcript =
	"Big O dan Big O notation dipakai untuk mengukur tahapan. Tujuan inheritance untuk reuse kode. Subclass mewarisi atribut dan method dari superclass.";

function fullDraft(invented = false): DraftMap {
	const propositions: DraftMap["propositions"] = [
		{ concept: "c1", link: "bertujuan", to: "c2" },
		{ concept: "c2", link: "mewarisi", to: "c3" },
		{ concept: "c3", link: "berkaitan dengan", to: "c1" },
	];
	const concepts: DraftMap["concepts"] = [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "reuse kode" },
		{ key: "c3", label: "subclass" },
	];
	if (invented) {
		concepts.push({ key: "c4", label: "kuantum" });
		propositions.push({
			concept: "c1",
			link: "menyebabkan",
			to: "c4",
			evidence: "kuantum memengaruhi inheritance pada semua program",
		});
	}
	return { concepts, propositions };
}

const tooSmall: DraftMap = {
	concepts: [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "reuse kode" },
	],
	propositions: [{ concept: "c1", link: "bertujuan", to: "c2" }],
};

describe("deterministic repair", () => {
	test("the same idea labelled twice is merged before any rejection", () => {
		const merged = normaliseDraft({
			concepts: [
				{ key: "c1", label: "Big O" },
				{ key: "c2", label: "Big O notation" },
				{ key: "c3", label: "tahapan" },
			],
			propositions: [
				{ concept: "c1", link: "mengukur", to: "c3" },
				{ concept: "c2", link: "mengukur", to: "c3" },
			],
		});
		expect(merged.concepts).toHaveLength(2);
		expect(merged.propositions).toHaveLength(1);
	});

	test("repeated triples and self-links never reach the gate", () => {
		const cleaned = normaliseDraft({
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "reuse" },
			],
			propositions: [
				{ concept: "c1", link: "bertujuan", to: "c2" },
				{ concept: "c1", link: "bertujuan", to: "c2" },
				{ concept: "c1", link: "sama", to: "c1" },
			],
		});
		expect(cleaned.propositions).toHaveLength(1);
	});
});

describe("problem routing", () => {
	test("concept problems and relation problems go to their own stage", () => {
		const feedback = classifyProblems([
			"near-duplicate concept label(s): Big O / Big O notation",
			"3 duplicate proposition(s)",
			"concept(s) appear in no proposition: x",
		]);
		expect(feedback.concepts).toHaveLength(2);
		expect(feedback.relations).toHaveLength(2);
	});
});

describe("repair loop", () => {
	test("a clean first draft costs one attempt", async () => {
		let calls = 0;
		const drafter: Drafter = async () => {
			calls += 1;
			return fullDraft();
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(1);
		expect(result.fallback).toBe(false);
		expect(result.problems).toEqual([]);
		expect(calls).toBe(1);
	});

	test("a rejected draft goes back to the model with the reason", async () => {
		const seen: DraftFeedback[] = [];
		const drafter: Drafter = async (feedback) => {
			seen.push(feedback);
			return seen.length === 1 ? tooSmall : fullDraft();
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(2);
		expect(result.fallback).toBe(false);
		expect(result.problems).toEqual([]);
		expect(seen[1]!.concepts.join(" ")).toContain("fewer than 3 concepts");
	});

	test("after three failures the extractive map is returned instead of an error", async () => {
		let calls = 0;
		const drafter: Drafter = async () => {
			calls += 1;
			return tooSmall;
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(calls).toBe(3);
		expect(result.attempts).toBe(3);
		expect(result.fallback).toBe(true);
		expect(result.problems.length).toBeGreaterThan(0);
		expect(result.draft.propositions.length).toBeGreaterThan(0);
	});

	test("a sentence that names neither concept is pruned, not repaired", () => {
		const draft: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "reuse kode" },
				{ key: "c3", label: "subclass" },
			],
			propositions: [
				{
					concept: "c1",
					link: "bertujuan",
					to: "c2",
					evidence: "Tujuan inheritance sebenarnya untuk reuse kode",
				},
				{
					concept: "c3",
					link: "mewarisi",
					to: "c1",
					evidence: "Jadi teman-teman harus semangat belajarnya ya",
				},
			],
		};
		const pruned = pruneWeakEvidence(draft);
		expect(pruned.draft.propositions).toHaveLength(1);
		expect(pruned.dropped).toHaveLength(1);
	});

	test("a throwing drafter becomes repair feedback, not a failed request", async () => {
		let calls = 0;
		const drafter: Drafter = async () => {
			calls += 1;
			if (calls === 1) throw new Error("proposition 1 references a concept outside the extracted set");
			return fullDraft();
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(2);
		expect(result.fallback).toBe(false);
		expect(result.problems).toEqual([]);
	});

	test("ungrounded relations are dropped before the draft is judged", async () => {
		const drafter: Drafter = async () => fullDraft(true);
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(1);
		expect(result.dropped).toHaveLength(1);
	});
});

describe("extractive fallback", () => {
	test("builds a connected map from the transcript's own terms", () => {
		const draft = fallbackDraft(transcript);
		expect(draft.concepts.length).toBeGreaterThanOrEqual(3);
		expect(draft.propositions.length).toBeGreaterThanOrEqual(3);

		const used = new Set(draft.propositions.flatMap((p) => [p.concept, p.to]));
		expect(draft.concepts.every((concept) => used.has(concept.key))).toBe(true);
	});

	test("never invents a term the transcript does not contain", () => {
		const draft = fallbackDraft(transcript);
		const lower = transcript.toLowerCase();
		for (const concept of draft.concepts) {
			expect(lower).toContain(concept.label.toLowerCase());
		}
	});
});

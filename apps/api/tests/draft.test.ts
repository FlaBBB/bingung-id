import { describe, expect, test } from "bun:test";
import {
	classifyProblems,
	DraftReplyError,
	draftWithRepair,
	type Drafter,
	type DraftFeedback,
} from "@/lib/draft.ts";
import { normaliseDraft } from "@/lib/kit.ts";
import type { DraftMap } from "@/lib/types.ts";

const transcript =
	"Big O dan Big O notation dipakai untuk mengukur tahapan. Inheritance membuat subclass mewarisi atribut dan method dari superclass. Tujuan inheritance adalah reuse kode. Overriding terjadi ketika subclass menulis ulang method dari superclass. Overloading terjadi dalam satu class dengan parameter berbeda, jadi overloading berbeda dari overriding.";

/** A small map that meets the quality rubric (docs/research/concept-map-quality.md §4.1). */
function fullDraft(invented = false): DraftMap {
	const propositions: DraftMap["propositions"] = [
		{ concept: "c1", link: "bertujuan untuk", to: "c2" },
		{ concept: "c1", link: "membuat", to: "c3" },
		{ concept: "c3", link: "mewarisi method dari", to: "c4" },
		{ concept: "c5", link: "dilakukan oleh", to: "c3" },
		{ concept: "c6", link: "terjadi dalam", to: "c7" },
		{ concept: "c6", link: "berbeda dari", to: "c5" },
	];
	const concepts: DraftMap["concepts"] = [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "reuse kode" },
		{ key: "c3", label: "subclass" },
		{ key: "c4", label: "superclass" },
		{ key: "c5", label: "overriding" },
		{ key: "c6", label: "overloading" },
		{ key: "c7", label: "satu class" },
	];
	if (invented) {
		concepts.push({ key: "c8", label: "kuantum" });
		propositions.push({
			concept: "c1",
			link: "menyebabkan",
			to: "c8",
			evidence: "kuantum memengaruhi inheritance pada semua program",
		});
	}
	return { concepts, propositions, root: "c1" };
}

/** Buildable (passes validateDraft) but far below the rubric: 3 concepts, a vacuous link, no root. */
const buildableButWeak: DraftMap = {
	concepts: [
		{ key: "c1", label: "inheritance" },
		{ key: "c2", label: "reuse kode" },
		{ key: "c3", label: "subclass" },
	],
	propositions: [
		{ concept: "c1", link: "bertujuan", to: "c2" },
		{ concept: "c2", link: "mewarisi", to: "c3" },
		{ concept: "c3", link: "berkaitan dengan", to: "c1" },
	],
};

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

	test("a label that names a different concept is not merged into a shorter one", () => {
		const kept = normaliseDraft({
			concepts: [
				{ key: "c1", label: "exception" },
				{ key: "c2", label: "exception handling" },
				{ key: "c3", label: "checked exception" },
			],
			propositions: [
				{ concept: "c2", link: "menangkap", to: "c1" },
				{ concept: "c3", link: "adalah jenis", to: "c1" },
			],
		});
		expect(kept.concepts).toHaveLength(3);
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
		expect(result.draft).not.toBeNull();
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
		expect(result.problems).toEqual([]);
		expect(seen[1]!.concepts.join(" ")).toContain("fewer than 3 concepts");
	});

	test("three unbuildable passes return no map at all, never an extractive sketch", async () => {
		// Two different verdicts, alternating: each pass is told something new, so the loop is not cut short.
		const variants: DraftMap[] = [
			tooSmall,
			{
				concepts: [
					{ key: "c1", label: "inheritance" },
					{ key: "c2", label: "reuse kode" },
					{ key: "c3", label: "subclass" },
				],
				propositions: [
					{ concept: "c1", link: "bertujuan untuk", to: "c2", evidence: "Tujuan inheritance adalah reuse kode" },
					{
						concept: "c3",
						link: "mewarisi dari",
						to: "c1",
						evidence: "Inheritance membuat subclass mewarisi atribut dan method dari superclass",
					},
				],
			},
		];
		let calls = 0;
		const drafter: Drafter = async () => variants[calls++ % variants.length]!;
		const result = await draftWithRepair(transcript, drafter);
		expect(calls).toBe(3);
		expect(result.attempts).toBe(3);
		expect(result.draft).toBeNull();
		expect(result.problems.length).toBeGreaterThan(0);
	});

	test("a repeated verdict ends the loop instead of paying for a third call", async () => {
		let calls = 0;
		const drafter: Drafter = async () => {
			calls += 1;
			return tooSmall;
		};
		const result = await draftWithRepair(transcript, drafter);
		// The second pass is told exactly what the first was told; another call is a stochastic retry,
		// not a repair (run d8a16666 spent a third call and made its draft worse).
		expect(calls).toBe(2);
		expect(result.attempts).toBe(2);
		expect(result.draft).toBeNull();
	});

	test("a buildable draft that misses the quality rubric is kept, with its problems", async () => {
		const seen: DraftFeedback[] = [];
		const drafter: Drafter = async (feedback) => {
			seen.push(feedback);
			return buildableButWeak;
		};
		const result = await draftWithRepair(transcript, drafter);
		// Two passes: the rubric has nothing new to say on a third, and the weak draft is still kept —
		// a slightly flawed lecture map beats no map.
		expect(result.attempts).toBe(2);
		expect(result.draft?.concepts.map((concept) => concept.label)).toContain("reuse kode");
		expect(result.problems.some((problem) => problem.includes("berkaitan dengan"))).toBe(true);
		// the vague link went back to the relation stage as repair feedback
		expect(seen[1]!.relations.join(" ")).toContain("berkaitan dengan");
	});

	test("an unusable model reply is repaired by the stage that wrote it; an outage is not", async () => {
		const seen: DraftFeedback[] = [];
		const drafter: Drafter = async (feedback) => {
			seen.push(feedback);
			if (seen.length === 1) throw new DraftReplyError("relations", "proposition 1 references a concept outside the extracted set");
			return fullDraft();
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(2);
		expect(result.draft).not.toBeNull();
		expect(seen[1]!.relations.join(" ")).toContain("outside the extracted set");
		expect(seen[1]!.concepts).toEqual([]);

		const down: Drafter = async () => {
			throw new Error("upstream 503");
		};
		await expect(draftWithRepair(transcript, down)).rejects.toThrow("upstream 503");
	});

	test("a sentence that names neither concept is reported, not cut out of the map", async () => {
		const draft: DraftMap = {
			concepts: [
				{ key: "c1", label: "inheritance" },
				{ key: "c2", label: "reuse kode" },
				{ key: "c3", label: "subclass" },
				{ key: "c4", label: "overriding" },
			],
			propositions: [
				{
					concept: "c1",
					link: "bertujuan untuk",
					to: "c2",
					evidence: "Tujuan inheritance sebenarnya untuk reuse kode",
				},
				{
					concept: "c3",
					link: "mewarisi",
					to: "c1",
					evidence: "Jadi teman-teman harus semangat belajarnya ya",
				},
				{ concept: "c4", link: "menulis ulang", to: "c3" },
			],
			root: "c1",
		};
		const result = await draftWithRepair(transcript, async () => draft);
		// The weak proposition survives: silently dropping it is what turned a connected map into two
		// components that the rubric then rejected for being disconnected.
		expect(result.draft?.propositions).toHaveLength(3);
		expect(result.problems.join(" ")).toContain("cites a sentence that names neither concept");
	});

	test("a malformed stage reply is repaired by the stage that wrote it", async () => {
		const seen: DraftFeedback[] = [];
		const drafter: Drafter = async (feedback) => {
			seen.push(feedback);
			if (seen.length === 1) throw new DraftReplyError("concepts", "reply was not JSON");
			return fullDraft();
		};
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(2);
		expect(result.problems).toEqual([]);
		expect(seen[1]!.concepts.join(" ")).toContain("reply was not JSON");
		expect(seen[1]!.relations).toEqual([]);
	});

	test("a definition back onto its category is dropped from the delivered map, not shipped", async () => {
		const lecture =
			"JOIN memiliki jenis INNER JOIN dan LEFT JOIN. INNER JOIN menampilkan baris. LEFT JOIN menampilkan baris kiri. JOIN adalah teknik menggabungkan tabel.";
		const unsound: DraftMap = {
			concepts: [
				{ key: "c1", label: "JOIN" },
				{ key: "c2", label: "INNER JOIN" },
				{ key: "c3", label: "LEFT JOIN" },
				{ key: "c4", label: "baris" },
			],
			propositions: [
				{ concept: "c1", link: "memiliki jenis", to: "c2", evidence: "JOIN memiliki jenis INNER JOIN" },
				{ concept: "c1", link: "memiliki jenis", to: "c3", evidence: "JOIN memiliki jenis LEFT JOIN" },
				{ concept: "c2", link: "menampilkan", to: "c4", evidence: "INNER JOIN menampilkan baris" },
				{
					concept: "c2",
					link: "menampilkan hanya baris yang cocok di",
					to: "c1",
					evidence: "INNER JOIN menampilkan baris",
				},
			],
			root: "c1",
		};
		const result = await draftWithRepair(lecture, async () => unsound);
		const delivered = result.draft?.propositions ?? [];
		expect(delivered.map((proposition) => proposition.link)).not.toContain("menampilkan hanya baris yang cocok di");
		expect(result.dropped.join(" ")).toContain("menampilkan hanya baris yang cocok di");
	});

	test("ungrounded relations are dropped before the draft is judged", async () => {
		const drafter: Drafter = async () => fullDraft(true);
		const result = await draftWithRepair(transcript, drafter);
		expect(result.attempts).toBe(1);
		expect(result.dropped).toHaveLength(1);
	});
});

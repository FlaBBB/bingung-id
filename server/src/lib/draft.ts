import { normaliseDraft, pruneUngrounded, validateDraft } from "@/lib/kit.ts";
import type { DraftMap, DraftProposition } from "@/lib/types.ts";

/**
 * Draft repair, then a real fallback.
 *
 * A rejected draft is a model failure, not a user error: the user typed a
 * transcript and cannot fix a duplicated label. So each rejection goes back to
 * the model with explicit feedback, and when every attempt fails the pipeline
 * still returns a map — built deterministically from the transcript's own
 * terms — instead of a dead end.
 */

export type DraftFeedback = { concepts: string[]; relations: string[] };

export type Drafter = (feedback: DraftFeedback) => Promise<DraftMap>;

export type DraftResult = {
	draft: DraftMap;
	dropped: string[];
	problems: string[];
	attempts: number;
	/** True when the model never produced a usable draft and the extractive map was used. */
	fallback: boolean;
};

export const MAX_DRAFT_ATTEMPTS = 3;

/** Which stage should hear about which problem. A problem can hit both. */
export function classifyProblems(problems: string[]): DraftFeedback {
	return {
		concepts: problems.filter((problem) => problem.includes("concept")),
		relations: problems.filter(
			(problem) => problem.includes("proposition") || problem.includes("self-referencing"),
		),
	};
}

const STOPWORDS = new Set(
	"dan atau yang untuk dengan dari pada itu ini adalah akan bisa tidak juga dalam kita kamu mereka saya kami para lebih sangat sudah belum karena agar supaya kalau jika maka saat ketika setelah sebelum oleh sebagai ada tuh ya sih deh kok nah oke okey jadi contohnya misalnya berarti harus hanya saja dapat dibuat digunakan memakai menggunakan bagian pertama kedua ketiga video materi".split(
		" ",
	),
);

const TERM = /[\p{L}][\p{L}\p{N}]*(?:\([^)\s]{1,4}\))?/gu;

type Term = { label: string; count: number; sentences: Set<number> };

/**
 * Deterministic last resort: the transcript's repeated terms and the sentences
 * that mention them. No model, no invented vocabulary, but also no guarantee of
 * pedagogical value — the UI labels it as a fallback.
 */
export function fallbackDraft(transcript: string): DraftMap {
	const sentences = transcript
		.split(/(?<=[.!?])\s+|\n+/)
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence.length > 20);

	const terms = new Map<string, Term>();
	sentences.forEach((sentence, index) => {
		for (const match of sentence.matchAll(TERM)) {
			const label = match[0];
			const key = label.toLowerCase();
			if (key.length < 4 || STOPWORDS.has(key)) continue;
			const entry = terms.get(key) ?? { label, count: 0, sentences: new Set<number>() };
			entry.count += 1;
			entry.sentences.add(index);
			terms.set(key, entry);
		}
	});

	const ranked = [...terms.entries()].sort((a, b) => b[1].count - a[1].count);
	const repeated = ranked.filter(([, term]) => term.sentences.size >= 2);
	const chosen = (repeated.length >= 4 ? repeated : ranked).slice(0, 6);
	const concepts = chosen.map(([key, term], index) => ({
		key: `c${index + 1}`,
		label: term.label,
		term: key,
	}));

	const propositions: DraftProposition[] = [];
	const seen = new Set<string>();
	for (let sentenceIndex = 0; sentenceIndex < sentences.length; sentenceIndex += 1) {
		const present = concepts.filter((concept) => terms.get(concept.term)?.sentences.has(sentenceIndex));
		for (let i = 0; i < present.length; i += 1) {
			for (let j = i + 1; j < present.length; j += 1) {
				const triple = `${present[i]!.key}|berkaitan dengan|${present[j]!.key}`;
				if (seen.has(triple)) continue;
				seen.add(triple);
				propositions.push({
					concept: present[i]!.key,
					link: "berkaitan dengan",
					to: present[j]!.key,
					evidence: sentences[sentenceIndex],
				});
			}
		}
	}

	// Co-occurrence can miss a term entirely; chain the remainder so no concept
	// is orphaned and the map stays connected.
	for (let i = 0; i < concepts.length - 1 && propositions.length < 3; i += 1) {
		const triple = `${concepts[i]!.key}|berkaitan dengan|${concepts[i + 1]!.key}`;
		if (seen.has(triple)) continue;
		seen.add(triple);
		propositions.push({
			concept: concepts[i]!.key,
			link: "berkaitan dengan",
			to: concepts[i + 1]!.key,
			evidence: sentences[0] ?? "",
		});
	}

	const used = new Set(propositions.flatMap((proposition) => [proposition.concept, proposition.to]));
	const draft: DraftMap = {
		concepts: concepts.filter((concept) => used.has(concept.key)).map(({ key, label }) => ({ key, label })),
		propositions,
	};
	return normaliseDraft(draft);
}

const normalise = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Drop propositions whose cited sentence cannot support them.
 *
 * A sentence must mention at least one of the two concepts, and either the link
 * verb or both concepts. Pruning is deterministic and cheap; asking the model to
 * redo a relation costs a slow round trip and often fails the same way.
 */
export function pruneWeakEvidence(draft: DraftMap): { draft: DraftMap; dropped: string[] } {
	const labels = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const dropped: string[] = [];

	const propositions = draft.propositions.filter((proposition) => {
		const evidence = normalise(proposition.evidence ?? "");
		if (evidence === "") return true;

		const from = normalise(labels.get(proposition.concept) ?? "");
		const to = normalise(labels.get(proposition.to) ?? "");
		const mentionsConcept = (from !== "" && evidence.includes(from)) || (to !== "" && evidence.includes(to));
		const supported =
			evidence.includes(normalise(proposition.link)) ||
			(from !== "" && to !== "" && evidence.includes(from) && evidence.includes(to));

		if (mentionsConcept && supported) return true;
		dropped.push(`${labels.get(proposition.concept)} --${proposition.link}--> ${labels.get(proposition.to)}`);
		return false;
	});

	const used = new Set(propositions.flatMap((proposition) => [proposition.concept, proposition.to]));
	return {
		draft: { concepts: draft.concepts.filter((concept) => used.has(concept.key)), propositions },
		dropped,
	};
}

export async function draftWithRepair(transcript: string, drafter: Drafter): Promise<DraftResult> {
	let feedback: DraftFeedback = { concepts: [], relations: [] };
	let draft: DraftMap = { concepts: [], propositions: [] };
	let dropped: string[] = [];
	let problems: string[] = [];

	for (let attempt = 1; attempt <= MAX_DRAFT_ATTEMPTS; attempt += 1) {
		let raw: DraftMap;
		try {
			raw = await drafter(feedback);
		} catch (error) {
			// A stage that throws (malformed JSON, a key outside the concept set)
			// is a model failure like any other: turn it into repair feedback.
			problems = [error instanceof Error ? error.message : "drafting failed"];
			feedback = classifyProblems(problems);
			continue;
		}

		const grounded = pruneUngrounded(normaliseDraft(raw), transcript);
		const weak = pruneWeakEvidence(grounded.draft);
		draft = weak.draft;
		dropped = [...grounded.dropped, ...weak.dropped];
		problems = validateDraft(draft);
		if (problems.length === 0) return { draft, dropped, problems, attempts: attempt, fallback: false };
		feedback = classifyProblems(problems);
	}

	return {
		draft: fallbackDraft(transcript),
		dropped,
		problems,
		attempts: MAX_DRAFT_ATTEMPTS,
		fallback: true,
	};
}

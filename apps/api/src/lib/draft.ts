import { type GroundingMaterial, normaliseDraft, pruneUngrounded, validateDraft } from "@/lib/kit.ts";
import { qualityProblems, type SizeBounds } from "@/lib/quality.ts";
import type { DraftMap } from "@/lib/types.ts";

/**
 * Draft repair.
 *
 * A rejected draft is a model failure, not a user error: the user typed a transcript and
 * cannot fix a duplicated label. So each rejection goes back to the model with explicit
 * feedback. When every attempt fails there is no sketch: the result carries `draft: null`
 * and the problems, and the caller says so. A map assembled from co-occurring words
 * ("terjadi berkaitan dengan program") is worse than an honest retry prompt, because the
 * learner cannot tell it apart from a real map and every diagnosis built on it is noise.
 */

export type DraftFeedback = { concepts: string[]; relations: string[] };

export type Drafter = (feedback: DraftFeedback) => Promise<DraftMap>;

/**
 * The model answered, but the answer is unusable (no JSON, missing fields, a proposition
 * between concepts that were never extracted). Unlike a network or upstream failure this is
 * repairable: the loop sends the message back to the stage that produced it.
 */
export class DraftReplyError extends Error {
	readonly stage: "concepts" | "relations";
	constructor(stage: "concepts" | "relations", message: string) {
		super(message);
		this.name = "DraftReplyError";
		this.stage = stage;
	}
}

export type DraftResult = {
	/** Null when no pass produced a buildable map; the caller reports the failure. */
	draft: DraftMap | null;
	dropped: string[];
	problems: string[];
	attempts: number;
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

const normalise = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Drop propositions whose cited sentence cannot support them.
 *
 * The sentence must mention at least one of the two concepts, and either the link
 * verb or both concepts. `pruneUngrounded` only proves the sentence exists somewhere
 * in the transcript; a real lecture can mention both words in unrelated sentences.
 * Pruning here is deterministic and cheap: sending the relation back for repair costs
 * a slow round trip and usually fails the same way.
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
		draft: {
			concepts: draft.concepts.filter((concept) => used.has(concept.key)),
			propositions,
			...(draft.root && used.has(draft.root) ? { root: draft.root } : {}),
			...(draft.focusQuestion ? { focusQuestion: draft.focusQuestion } : {}),
		},
		dropped,
	};
}

/**
 * Up to MAX_DRAFT_ATTEMPTS model passes. Each pass is repaired deterministically, then
 * judged by the basic gate (validateDraft: the map must be buildable) and by the quality
 * rubric (qualityProblems: docs/research/concept-map-quality.md §4.1). Failures go back to
 * the failing stage as feedback.
 *
 * When no pass meets the rubric, the best buildable model draft (fewest rubric failures)
 * is returned with its problems listed, because a slightly flawed lecture map is far more
 * useful than nothing. Null only when no pass produced a buildable map at all.
 */
export async function draftWithRepair(
	transcript: string,
	drafter: Drafter,
	grounding: string | GroundingMaterial = transcript,
	bounds?: SizeBounds,
): Promise<DraftResult> {
	let feedback: DraftFeedback = { concepts: [], relations: [] };
	let best: { draft: DraftMap; dropped: string[]; problems: string[] } | null = null;
	let lastProblems: string[] = [];
	let lastDropped: string[] = [];

	for (let attempt = 1; attempt <= MAX_DRAFT_ATTEMPTS; attempt += 1) {
		let raw: DraftMap;
		try {
			raw = await drafter(feedback);
		} catch (error) {
			if (!(error instanceof DraftReplyError)) throw error;
			const problem = `${error.stage === "concepts" ? "concept" : "proposition"} reply unusable: ${error.message}`;
			lastProblems = [problem];
			feedback = error.stage === "concepts" ? { concepts: [problem], relations: [] } : { concepts: [], relations: [problem] };
			continue;
		}
		const grounded = pruneUngrounded(normaliseDraft(raw), grounding);
		const weak = pruneWeakEvidence(grounded.draft);
		const dropped = [...grounded.dropped, ...weak.dropped];
		const basic = validateDraft(weak.draft);
		const problems = [...basic, ...qualityProblems(weak.draft, transcript, bounds)];
		if (problems.length === 0) {
			return { draft: weak.draft, dropped, problems, attempts: attempt };
		}
		if (basic.length === 0 && (!best || problems.length < best.problems.length)) {
			best = { draft: weak.draft, dropped, problems };
		}
		lastProblems = problems;
		lastDropped = dropped;
		feedback = classifyProblems(problems);
	}

	if (best) return { ...best, attempts: MAX_DRAFT_ATTEMPTS };
	return { draft: null, dropped: lastDropped, problems: lastProblems, attempts: MAX_DRAFT_ATTEMPTS };
}

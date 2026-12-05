import { type GroundingMaterial, normaliseDraft, pruneUngrounded, validateDraft } from "@/lib/kit.ts";
import { isKindLink, linkCarriesClause, qualityProblems, type SizeBounds } from "@/lib/quality.ts";
import { type Tracer, traceDropped } from "@/lib/trace.ts";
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

/**
 * Up to MAX_DRAFT_ATTEMPTS model passes. Each pass is repaired deterministically, then
 * judged by the basic gate (validateDraft: the map must be buildable) and by the quality
 * rubric (qualityProblems: docs/research/concept-map-quality.md §4.1). Failures go back to
 * the failing stage as feedback. Nothing is pruned between the two but ungrounded propositions:
 * a deterministic rule that removed a supported relation turned a connected map into two
 * components, which the rubric then rejected for being disconnected.
 *
 * When no pass meets the rubric, the best buildable model draft (fewest rubric failures)
 * is returned with its problems listed, because a slightly flawed lecture map is far more
 * useful than nothing. Null only when no pass produced a buildable map at all.
 *
 * A pass whose verdict is identical to the previous pass ends the loop: the next attempt would
 * be told exactly what this one was told, so it is a stochastic retry rather than a repair. The
 * observed case is a gate and a prompt that contradict each other (run d8a16666: 7 identical
 * problems twice, then a third call that made the draft worse).
 */
export async function draftWithRepair(
	transcript: string,
	drafter: Drafter,
	grounding: string | GroundingMaterial = transcript,
	bounds?: SizeBounds,
	tracer?: Tracer,
): Promise<DraftResult> {
	let feedback: DraftFeedback = { concepts: [], relations: [] };
	let best: { draft: DraftMap; dropped: string[]; problems: string[] } | null = null;
	let lastProblems: string[] = [];
	let lastDropped: string[] = [];
	let previousSignature = "";
	let attemptsUsed = 0;

	for (let attempt = 1; attempt <= MAX_DRAFT_ATTEMPTS; attempt += 1) {
		attemptsUsed = attempt;
		// What the model is told is wrong decides what the next attempt can fix, so it is recorded
		// first: an attempt that was never told about the broken component cannot be blamed for it.
		tracer?.event({ kind: "attempt.start", attempt, feedback: [...feedback.concepts, ...feedback.relations] });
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
		if (grounded.dropped.length > 0) {
			tracer?.event({
				kind: "guard",
				name: "grounding",
				dropped: traceDropped(grounded.dropped),
				keptIn: raw.propositions.length,
				keptOut: grounded.draft.propositions.length,
			});
		}
		const dropped = grounded.dropped;
		const basic = validateDraft(grounded.draft);
		const problems = [...basic, ...qualityProblems(grounded.draft, transcript, bounds)];
		if (problems.length > 0) tracer?.event({ kind: "rubric", problems });
		if (problems.length === 0) {
			return { draft: grounded.draft, dropped, problems, attempts: attempt };
		}
		if (basic.length === 0 && (!best || problems.length < best.problems.length)) {
			best = { draft: grounded.draft, dropped, problems };
		}
		lastProblems = problems;
		lastDropped = dropped;

		// Sorted, because the rubric's order is an implementation detail; the same set is the same
		// instruction to the model, whether or not it arrives in the same order.
		const signature = [...problems].sort().join("\n");
		if (signature === previousSignature) break;
		previousSignature = signature;

		feedback = classifyProblems(problems);
	}

	if (best) {
		// The best buildable draft is still a draft the rubric refused. Deliver the part of it that is
		// sound: a definition wearing a link's clothes ("INNER JOIN --menampilkan ...--> JOIN") and a
		// clause link are dropped, never shipped. A learner reads the map as the goal for the rebuild,
		// so a false proposition there is taught as truth; a dropped one is reported in `dropped` and
		// in the run's problems. Existing behaviour for everything else is unchanged.
		const sound = dropUnsound(best.draft);
		if (sound.draft.propositions.length < 3) {
			return { draft: null, dropped: [...best.dropped, ...sound.dropped], problems: best.problems, attempts: attemptsUsed };
		}
		return {
			draft: sound.draft,
			dropped: [...best.dropped, ...sound.dropped],
			// The map no longer carries these, and the run must still say they happened: a report that
			// only listed them as present would describe a map the learner never sees.
			problems:
				sound.dropped.length > 0
					? [...best.problems, `${sound.dropped.length} proposition(s) dropped at delivery: their link carried a definition, not a relation`]
					: best.problems,
			attempts: attemptsUsed,
		};
	}
	return { draft: null, dropped: lastDropped, problems: lastProblems, attempts: attemptsUsed };
}

/**
 * Removes the propositions the rubric will not call relations.
 *
 * A definition back onto the category it belongs to (the pair already holds the membership link) and
 * a link that carries a clause are the two shapes a map must not teach: they read as one long sentence,
 * and the kit hands the learner a sentence as a connector. The rest of the draft is kept as it was.
 */
export function dropUnsound(draft: DraftMap): { draft: DraftMap; dropped: string[] } {
	const label = new Map(draft.concepts.map((concept) => [concept.key, concept.label]));
	const directed = new Map<string, string>();
	const propositions: DraftMap["propositions"] = [];
	const dropped: string[] = [];

	for (const proposition of draft.propositions) {
		const membership = directed.get(`${proposition.to}|${proposition.concept}`);
		const shape = `${label.get(proposition.concept) ?? proposition.concept} --${proposition.link}--> ${label.get(proposition.to) ?? proposition.to}`;
		if (linkCarriesClause(proposition.link) || (membership !== undefined && isKindLink(membership))) {
			dropped.push(shape);
			continue;
		}
		propositions.push(proposition);
		directed.set(`${proposition.concept}|${proposition.to}`, proposition.link);
	}

	const used = new Set(propositions.flatMap((proposition) => [proposition.concept, proposition.to]));
	const root = draft.root && used.has(draft.root) ? draft.root : undefined;
	return {
		draft: {
			concepts: draft.concepts.filter((concept) => used.has(concept.key)),
			propositions,
			...(root ? { root } : {}),
			...(draft.focusQuestion ? { focusQuestion: draft.focusQuestion } : {}),
		},
		dropped,
	};
}

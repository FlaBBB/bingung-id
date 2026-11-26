import { composePropositions } from "@/lib/kit.ts";
import type { ConceptMap, Diagnosis, DiagnosisItem, Proposition } from "@/lib/types.ts";

/**
 * Compare a learner's rebuilt map against the goal map.
 *
 *  - correct   : proposition in both maps
 *  - missing   : in goal map, absent from learner map  -> concept never formed
 *  - excessive : drawn by learner, absent from goal map -> wrong relation
 *
 * The score counts goal-map coverage only, so it is never inflated or deflated
 * by excessive propositions. Excessive relations are reported separately as the
 * primary misconception signal.
 */

function propositionKey(p: Proposition, labels: Map<string, string>): string {
	return [
		labels.get(p.sourceId)?.trim().toLowerCase(),
		labels.get(p.linkId)?.trim().toLowerCase(),
		labels.get(p.targetId)?.trim().toLowerCase(),
	].join("|");
}

function labelMap(map: ConceptMap): Map<string, string> {
	return new Map(map.nodes.map((n) => [n.id, n.label]));
}

/** Dedupe by proposition key, preserving first occurrence. */
function unique(propositions: Proposition[], labels: Map<string, string>): Proposition[] {
	const seen = new Set<string>();
	return propositions.filter((p) => {
		const key = propositionKey(p, labels);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

export function diagnose(goalMap: ConceptMap, learnerMap: ConceptMap): Diagnosis {
	const goalLabels = labelMap(goalMap);
	const learnerLabels = labelMap(learnerMap);

	const goalProps = unique(composePropositions(goalMap), goalLabels);
	const learnerProps = unique(composePropositions(learnerMap), learnerLabels);

	const goalKeys = new Set(goalProps.map((p) => propositionKey(p, goalLabels)));
	const learnerKeys = new Set(learnerProps.map((p) => propositionKey(p, learnerLabels)));

	const items: DiagnosisItem[] = [];
	for (const p of goalProps) {
		items.push({
			proposition: p,
			verdict: learnerKeys.has(propositionKey(p, goalLabels)) ? "correct" : "missing",
		});
	}
	for (const p of learnerProps) {
		if (!goalKeys.has(propositionKey(p, learnerLabels))) {
			items.push({ proposition: p, verdict: "excessive" });
		}
	}

	const correct = items.filter((i) => i.verdict === "correct").length;
	const missing = items.filter((i) => i.verdict === "missing").length;
	const excessive = items.filter((i) => i.verdict === "excessive").length;

	return {
		items,
		correct,
		missing,
		excessive,
		score: goalProps.length > 0 ? Math.round((correct / goalProps.length) * 1000) / 1000 : 0,
		totalGoalPropositions: goalProps.length,
		totalLearnerPropositions: learnerProps.length,
	};
}

/** Score as a label. Never call this "correct/incorrect" in L1 UI. */
export function scoreLabel(d: Diagnosis): string {
	return `${Math.round(d.score * 100)}% similarity to the reference map`;
}

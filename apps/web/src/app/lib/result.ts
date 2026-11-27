import type { Attempt } from "@/lib/store";
import type { AnswerCell, TestItemResult, TestScore } from "@/lib/types";

/**
 * Result arithmetic. Every number on the result screen is derived here from the
 * stored pre score, post score and map attempts — nothing is recomputed from
 * the transcript at render time, and nothing is invented for the deck.
 */

export type MisconceptionOutcome = {
	itemId: string;
	topic: string;
	misconception: string;
	explanation: string;
	resolved: boolean;
	postCell: AnswerCell;
};

export function percent(score: { correct: number; total: number }): number {
	if (score.total === 0) return 0;
	return Math.round((score.correct / score.total) * 100);
}

/**
 * A misconception is only the confident+wrong cell. `resolved` means the same
 * item on the post form is now correct; anything else is still open, and the
 * cell says whether it is a persisting misconception or "not yet known".
 */
export function compareMisconceptions(pre: TestScore, post: TestScore): MisconceptionOutcome[] {
	const postByItem = new Map<string, TestItemResult>(post.items.map((item) => [item.itemId, item]));

	const outcomes: MisconceptionOutcome[] = [];
	for (const item of pre.items) {
		if (item.cell !== "misconception") continue;
		const later = postByItem.get(item.itemId);
		if (!later) continue;

		outcomes.push({
			itemId: item.itemId,
			topic: item.topic,
			misconception: item.chosen.misconception ?? "unnamed misconception",
			explanation: item.chosen.explanation ?? "",
			resolved: later.correct,
			postCell: later.cell,
		});
	}
	return outcomes;
}

export type MapDelta = { first: number; latest: number; delta: number; attempts: number };

export function mapDelta(attempts: Attempt[]): MapDelta | null {
	if (attempts.length === 0) return null;
	const first = attempts[0]!.score;
	const latest = attempts[attempts.length - 1]!.score;
	return {
		first,
		latest,
		delta: Math.round((latest - first) * 1000) / 1000,
		attempts: attempts.length,
	};
}

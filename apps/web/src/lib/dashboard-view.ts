import type { CellTotals, Momentum, ProgressRun, WeakTopic } from "~/lib/progress";

/**
 * The dashboard's arithmetic and copy, kept out of the component so it can be tested
 * without a DOM. Every function here is a pure function of what `/api/progress` returned:
 * the dashboard renders these strings and numbers verbatim, so a wrong sum or a stale
 * sentence is caught by `dashboard-view.test.ts` instead of by a screenshot.
 */

/** The four post-test cells, in the order they are shown and stacked. */
export const CELLS = [
	{ key: "mastery", label: "Right, sure", bar: "bg-mastery", text: "text-mastery" },
	{ key: "lucky", label: "Right, guessed", bar: "bg-lucky", text: "text-lucky" },
	{ key: "misconception", label: "Wrong, sure", bar: "bg-miscon", text: "text-miscon" },
	{ key: "unknown", label: "Wrong, guessed", bar: "bg-notyet", text: "text-notyet" },
] as const satisfies readonly { key: keyof CellTotals; label: string; bar: string; text: string }[];

/** `plural(1, "answer")` → `"1 answer"`; `plural(2, "answer")` → `"2 answers"`. */
export function plural(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Share of `total`, rounded to whole percent; an empty set is 0%, not NaN. */
export function percent(part: number, total: number): number {
	return total > 0 ? Math.round((part / total) * 100) : 0;
}

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

/**
 * A stored timestamp as the dashboard prints it. `timeZone` is a test seam only — the page
 * calls it without one, so the reader sees their own clock.
 */
export function formatWhen(iso: string | null, timeZone?: string): string {
	if (!iso) return "not recorded";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "not recorded";
	if (!timeZone) return when.format(date);
	return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
}

export function answeredTotal(totals: CellTotals): number {
	return totals.mastery + totals.lucky + totals.misconception + totals.unknown;
}

/** One run's four cells, in the shape `CellTotals` uses. */
export function runCells(run: ProgressRun): CellTotals {
	return {
		mastery: run.mastery,
		lucky: run.lucky,
		misconception: run.misconception,
		unknown: run.unknown,
	};
}

export type Answers = {
	pre: number;
	preTotal: number;
	post: number;
	postTotal: number;
	/** Percentage points between the pre and post shares of correct answers. */
	deltaPoints: number;
};

/** Pre and post correct answers summed over every stored run. */
export function sumAnswers(runs: readonly ProgressRun[]): Answers {
	let pre = 0;
	let preTotal = 0;
	let post = 0;
	let postTotal = 0;
	for (const run of runs) {
		pre += run.preCorrect;
		preTotal += run.preTotal;
		post += run.postCorrect;
		postTotal += run.postTotal;
	}
	return { pre, preTotal, post, postTotal, deltaPoints: percent(post, postTotal) - percent(pre, preTotal) };
}

export type NextStep = { title: string; body: string };

/**
 * The sentence in the claim card: the run's topic and numbers, exactly as stored. It is
 * the only thing a person has to go on before saying the run is theirs, so every number
 * comes from the snapshot and nothing is rounded or recalculated.
 */
export function claimSentence(snapshot: {
	topic: string;
	pre: { correct: number; total: number };
	post: { correct: number; total: number };
	mapAttempts: number;
}): string {
	return `${snapshot.topic} — pre-test ${snapshot.pre.correct}/${snapshot.pre.total}, post-test ${snapshot.post.correct}/${snapshot.post.total}, ${plural(snapshot.mapAttempts, "map attempt")}.`;
}

/**
 * The "next step" card. It names a real stored weakness when there is one, and otherwise
 * says plainly that nothing stands out — it never invents a topic or a score.
 */
export function nextStepFor(weakTopics: readonly WeakTopic[]): NextStep {
	const weak = weakTopics[0];
	if (weak) {
		const wrong = weak.misconception + weak.unknown;
		return {
			title: "Revisit a finished session",
			body: `${plural(wrong, "wrong answer")} on ${weak.topic} across ${plural(weak.runs, "session")}; ${weak.misconception} ${weak.misconception === 1 ? "was" : "were"} answered with confidence.`,
		};
	}
	return {
		title: "Run a session on a new topic",
		body: "Every stored post-test answer was right, so no topic stands out for review. A new transcript is the fastest way to find where understanding breaks.",
	};
}

/** "1 day" / "None yet". */
export function streakHeadline(momentum: Momentum): string {
	return momentum.streak.current > 0 ? plural(momentum.streak.current, "day") : "None yet";
}

/** The sentence under the streak, including the longest run when it beats the current one. */
export function streakNote(momentum: Momentum): string {
	const { current, today, longest } = momentum.streak;
	const base =
		current > 0
			? today
				? "Today is counted. Come back tomorrow to extend it."
				: "A session today keeps it alive."
			: "Finish a session today to start one.";
	return longest > current ? `${base} Longest: ${plural(longest, "day")}.` : base;
}

/** "2 of 5 earned. Hover a badge to see what unlocks it." */
export function badgeSummary(badges: Momentum["badges"]): string {
	return `${badges.filter((badge) => badge.earned).length} of ${badges.length} earned. Hover a badge to see what unlocks it.`;
}

/** One row per cell, ready to render as `count · share%`. */
export function cellSplit(totals: CellTotals): { key: keyof CellTotals; label: string; count: number; share: number }[] {
	const answered = answeredTotal(totals);
	return CELLS.map((cell) => ({
		key: cell.key,
		label: cell.label,
		count: totals[cell.key],
		share: percent(totals[cell.key], answered),
	}));
}

/**
 * Streak, weekly goal and badges — the dashboard's only "gamified" numbers.
 *
 * Every field is derived from `lesson_run` rows, so nothing here can show a figure the
 * learner did not earn. There is deliberately no points/XP score: a score would need a
 * weighting nobody agreed on, and "40 points" would read like a grade.
 *
 * Pure on purpose: the route injects `now` and the caller's UTC offset, so the tests pin
 * the clock instead of sleeping.
 */

const DAY_MS = 86_400_000;

/** Three finished sessions a week: small enough to hit, large enough to mean something. */
export const WEEKLY_GOAL = 3;

/** A map rebuild at or above this similarity counts for the map badge. */
export const MAP_BADGE_SCORE = 0.8;

export type MomentumRun = {
	/** When the run finished, falling back to when it was recorded. Epoch ms. */
	at: number;
	postTotal: number;
	postCorrect: number;
	lucky: number;
	misconception: number;
	mapScore: number | null;
};

export type BadgeId = "first-session" | "streak-3" | "clean-sweep" | "calibrated" | "map-builder";

export type Badge = {
	id: BadgeId;
	label: string;
	/** What unlocks it, phrased as an action the learner can take. */
	hint: string;
	earned: boolean;
	/** Capped at `target`, so a chip never reads "7/1". */
	current: number;
	target: number;
};

export type Momentum = {
	streak: { current: number; longest: number; today: boolean };
	week: { sessions: number; goal: number };
	badges: Badge[];
};

/**
 * Whole days since the epoch in the caller's timezone. `offsetMinutes` is
 * `Date#getTimezoneOffset()` (minutes to add to local time to reach UTC), so UTC+7 is
 * `-420` and a 23:30 UTC run lands on the next local day.
 */
function dayIndex(ms: number, offsetMinutes: number): number {
	return Math.floor((ms - offsetMinutes * 60_000) / DAY_MS);
}

function longestStreak(days: number[]): number {
	let longest = 0;
	let run = 0;
	let previous: number | null = null;
	for (const day of days) {
		run = previous !== null && day === previous + 1 ? run + 1 : 1;
		longest = Math.max(longest, run);
		previous = day;
	}
	return longest;
}

function currentStreak(days: number[], today: number): number {
	if (days.length === 0) return 0;
	const last = days[days.length - 1]!;
	// A streak survives a day that is not over yet: yesterday still counts.
	if (last < today - 1) return 0;
	let length = 1;
	for (let index = days.length - 1; index > 0; index -= 1) {
		if (days[index - 1] !== days[index]! - 1) break;
		length += 1;
	}
	return length;
}

function badge(
	id: BadgeId,
	label: string,
	hint: string,
	current: number,
	target: number,
): Badge {
	return { id, label, hint, earned: current >= target, current: Math.min(current, target), target };
}

export function momentum(runs: MomentumRun[], options: { now: number; offsetMinutes: number }): Momentum {
	const { now, offsetMinutes } = options;
	const today = dayIndex(now, offsetMinutes);
	const days = [...new Set(runs.map((run) => dayIndex(run.at, offsetMinutes)))].sort((a, b) => a - b);
	const thisWeek = days.filter((day) => day > today - 7 && day <= today).length;

	const cleanSweeps = runs.filter((run) => run.postTotal > 0 && run.postCorrect === run.postTotal).length;
	// Confident only when right: no right answer was a guess, no wrong answer was sure.
	const calibrated = runs.filter(
		(run) => run.postTotal > 0 && run.lucky === 0 && run.misconception === 0,
	).length;
	const maps = runs.filter((run) => run.mapScore !== null && run.mapScore >= MAP_BADGE_SCORE).length;

	return {
		streak: {
			current: currentStreak(days, today),
			longest: longestStreak(days),
			today: days.includes(today),
		},
		week: { sessions: thisWeek, goal: WEEKLY_GOAL },
		badges: [
			badge("first-session", "First session", "Finish one session.", runs.length, 1),
			badge("streak-3", "Three-day streak", "Finish a session on three days in a row.", longestStreak(days), 3),
			badge(
				"clean-sweep",
				"Clean sweep",
				"Get every post-test answer right in one session.",
				cleanSweeps,
				1,
			),
			badge(
				"calibrated",
				"Calibrated",
				"Be confident only when you are right: no lucky guesses, no confident misses.",
				calibrated,
				1,
			),
			badge(
				"map-builder",
				"Map builder",
				`Rebuild a map to ${MAP_BADGE_SCORE.toFixed(2)} similarity.`,
				maps,
				1,
			),
		],
	};
}

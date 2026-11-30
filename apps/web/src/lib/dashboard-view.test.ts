import { describe, expect, test } from "bun:test";
import {
	CELLS,
	answeredTotal,
	badgeSummary,
	cellSplit,
	claimSentence,
	formatWhen,
	nextStepFor,
	percent,
	plural,
	runCells,
	streakHeadline,
	streakNote,
	sumAnswers,
} from "~/lib/dashboard-view";
import type { Momentum, ProgressRun } from "~/lib/progress";

/**
 * The dashboard's arithmetic and copy. Every figure on `/dashboard` comes from one of these
 * functions over `/api/progress`, so these are the regressions that matter: a sum that
 * drifts from the rows, a share that divides by zero, a sentence that claims something the
 * data does not say. No DOM is involved — that is the point of the split.
 */

function run(overrides: Partial<ProgressRun> = {}): ProgressRun {
	return {
		id: 1,
		clientRunId: "run-1",
		topic: "Rekursi, Basis kasus",
		promptVersion: "fixture-1",
		preCorrect: 3,
		preTotal: 5,
		postCorrect: 4,
		postTotal: 5,
		mastery: 3,
		lucky: 1,
		misconception: 1,
		unknown: 0,
		mapAttempts: 1,
		mapScore: null,
		startedAt: null,
		finishedAt: null,
		createdAt: "2026-11-30T08:00:00.000Z",
		...overrides,
	};
}

function momentum(overrides: Partial<Momentum> = {}): Momentum {
	return {
		streak: { current: 0, longest: 0, today: false },
		week: { sessions: 0, goal: 3 },
		badges: [],
		...overrides,
	};
}

describe("percent", () => {
	test("rounds to whole percent", () => {
		expect(percent(1, 3)).toBe(33);
		expect(percent(2, 3)).toBe(67);
		expect(percent(5, 5)).toBe(100);
	});

	test("an empty set is 0%, never NaN or Infinity", () => {
		expect(percent(0, 0)).toBe(0);
		expect(percent(3, 0)).toBe(0);
	});
});

describe("plural", () => {
	test("singular and plural", () => {
		expect(plural(1, "answer")).toBe("1 answer");
		expect(plural(0, "answer")).toBe("0 answers");
		expect(plural(2, "day")).toBe("2 days");
	});
});

describe("formatWhen", () => {
	test("prints a stored timestamp in the reader's clock", () => {
		// The separator between date and time is ICU's business ("at" in Bun, "," in Chrome),
		// so the assertion is on the parts that must be there: the day and the shifted hour.
		const utc = formatWhen("2026-11-30T08:00:00.000Z", "UTC");
		expect(utc).toContain("30 Nov 2026");
		expect(utc).toContain("08:00");

		const jakarta = formatWhen("2026-11-30T08:00:00.000Z", "Asia/Jakarta");
		expect(jakarta).toContain("30 Nov 2026");
		expect(jakarta).toContain("15:00");
	});

	test("a missing or unparsable timestamp says so instead of inventing a date", () => {
		expect(formatWhen(null, "UTC")).toBe("not recorded");
		expect(formatWhen("not-a-date", "UTC")).toBe("not recorded");
	});
});

describe("sumAnswers", () => {
	test("sums pre and post over every run and reports the delta in points", () => {
		const answers = sumAnswers([run(), run({ id: 2, preCorrect: 1, postCorrect: 2 })]);
		expect(answers).toEqual({
			pre: 4,
			preTotal: 10,
			post: 6,
			postTotal: 10,
			deltaPoints: 20,
		});
	});

	test("no runs is a 0-point delta, not a division by zero", () => {
		expect(sumAnswers([])).toEqual({ pre: 0, preTotal: 0, post: 0, postTotal: 0, deltaPoints: 0 });
	});

	test("a drop after the map is a negative delta", () => {
		expect(sumAnswers([run({ preCorrect: 5, postCorrect: 3 })]).deltaPoints).toBe(-40);
	});

	test("an empty run array and a run with no items both stay finite", () => {
		const answers = sumAnswers([run({ preCorrect: 0, preTotal: 0, postCorrect: 0, postTotal: 0 })]);
		expect(answers.deltaPoints).toBe(0);
	});
});

describe("cell split", () => {
	test("one row per cell, in display order, with the share of all answers", () => {
		const split = cellSplit({ mastery: 3, lucky: 1, misconception: 1, unknown: 0 });
		expect(split.map((cell) => cell.key)).toEqual(CELLS.map((cell) => cell.key));
		expect(split).toEqual([
			{ key: "mastery", label: "Right, sure", count: 3, share: 60 },
			{ key: "lucky", label: "Right, guessed", count: 1, share: 20 },
			{ key: "misconception", label: "Wrong, sure", count: 1, share: 20 },
			{ key: "unknown", label: "Wrong, guessed", count: 0, share: 0 },
		]);
	});

	test("no answers yet renders four zeros, not NaN%", () => {
		const split = cellSplit({ mastery: 0, lucky: 0, misconception: 0, unknown: 0 });
		expect(split.every((cell) => cell.count === 0 && cell.share === 0)).toBe(true);
		expect(answeredTotal({ mastery: 0, lucky: 0, misconception: 0, unknown: 0 })).toBe(0);
	});

	test("answeredTotal counts the four cells", () => {
		expect(answeredTotal({ mastery: 2, lucky: 1, misconception: 3, unknown: 4 })).toBe(10);
	});

	test("runCells copies only the four cell columns", () => {
		expect(runCells(run({ mastery: 2, lucky: 1, misconception: 1, unknown: 1 }))).toEqual({
			mastery: 2,
			lucky: 1,
			misconception: 1,
			unknown: 1,
		});
	});
});

describe("next step", () => {
	test("names the first stored weakness with its real counts", () => {
		const step = nextStepFor([
			{ topic: "Rekursi, Basis kasus", misconception: 1, unknown: 2, runs: 1 },
			{ topic: "Big O", misconception: 0, unknown: 1, runs: 2 },
		]);
		expect(step.title).toBe("Revisit a finished session");
		expect(step.body).toBe(
			"3 wrong answers on Rekursi, Basis kasus across 1 session; 1 was answered with confidence.",
		);
	});

	test("singular counts read as singular", () => {
		const step = nextStepFor([{ topic: "Big O", misconception: 0, unknown: 1, runs: 1 }]);
		expect(step.body).toBe("1 wrong answer on Big O across 1 session; 0 were answered with confidence.");
	});

	test("with nothing weak it says so instead of inventing a topic", () => {
		const step = nextStepFor([]);
		expect(step.title).toBe("Run a session on a new topic");
		expect(step.body).not.toMatch(/Rekursi|Big O/);
	});
});

describe("claim sentence", () => {
	test("names the topic and the stored numbers verbatim", () => {
		expect(
			claimSentence({
				topic: "Rekursi, Basis kasus",
				pre: { correct: 3, total: 5 },
				post: { correct: 4, total: 5 },
				mapAttempts: 2,
			}),
		).toBe("Rekursi, Basis kasus — pre-test 3/5, post-test 4/5, 2 map attempts.");
	});

	test("one attempt reads as singular, none as plural", () => {
		const base = { topic: "Big O", pre: { correct: 0, total: 5 }, post: { correct: 5, total: 5 } };
		expect(claimSentence({ ...base, mapAttempts: 1 })).toEndWith("1 map attempt.");
		expect(claimSentence({ ...base, mapAttempts: 0 })).toEndWith("0 map attempts.");
	});
});

describe("momentum copy", () => {
	test("no streak yet", () => {
		expect(streakHeadline(momentum())).toBe("None yet");
		expect(streakNote(momentum())).toBe("Finish a session today to start one.");
	});

	test("a live streak counted today", () => {
		const m = momentum({ streak: { current: 1, longest: 1, today: true } });
		expect(streakHeadline(m)).toBe("1 day");
		expect(streakNote(m)).toBe("Today is counted. Come back tomorrow to extend it.");
	});

	test("a streak that has not been extended today", () => {
		const m = momentum({ streak: { current: 2, longest: 2, today: false } });
		expect(streakHeadline(m)).toBe("2 days");
		expect(streakNote(m)).toBe("A session today keeps it alive.");
	});

	test("the longest run is mentioned only when it beats the current one", () => {
		const tied = momentum({ streak: { current: 3, longest: 3, today: true } });
		expect(streakNote(tied)).not.toContain("Longest");
		const beaten = momentum({ streak: { current: 1, longest: 4, today: true } });
		expect(streakNote(beaten)).toContain("Longest: 4 days.");
	});

	test("the badge line counts earned chips out of all of them", () => {
		const badges = [
			{ id: "first-session", label: "First session", earned: true, hint: "", current: 1, target: 1 },
			{ id: "streak-3", label: "Three-day streak", earned: false, hint: "", current: 1, target: 3 },
		] as unknown as Momentum["badges"];
		expect(badgeSummary(badges)).toBe("1 of 2 earned. Hover a badge to see what unlocks it.");
		expect(badgeSummary([])).toBe("0 of 0 earned. Hover a badge to see what unlocks it.");
	});
});

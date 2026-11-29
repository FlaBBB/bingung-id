import { describe, expect, test } from "bun:test";
import { momentum, type MomentumRun } from "@/lib/momentum.ts";

/**
 * Pure streak/badge maths. `now` is pinned, so nothing here depends on the wall clock:
 * `at("2026-11-29")` is noon UTC on that day and the offset decides the local day.
 */

const NOW = Date.parse("2026-11-29T12:00:00Z");

function at(day: string, hourUtc = 12): number {
	return Date.parse(`${day}T${String(hourUtc).padStart(2, "0")}:00:00Z`);
}

function run(day: string, overrides: Partial<MomentumRun> = {}, hourUtc = 12): MomentumRun {
	return {
		at: at(day, hourUtc),
		postTotal: 5,
		postCorrect: 3,
		lucky: 1,
		misconception: 1,
		mapScore: 0.5,
		...overrides,
	};
}

function streakOf(runs: MomentumRun[], offsetMinutes = 0) {
	return momentum(runs, { now: NOW, offsetMinutes }).streak;
}

function badgeOf(runs: MomentumRun[], id: string) {
	const found = momentum(runs, { now: NOW, offsetMinutes: 0 }).badges.find((badge) => badge.id === id);
	if (!found) throw new Error(`no badge ${id}`);
	return found;
}

describe("streak", () => {
	test("three days in a row ending today", () => {
		expect(streakOf([run("2026-11-27"), run("2026-11-28"), run("2026-11-29")])).toEqual({
			current: 3,
			longest: 3,
			today: true,
		});
	});

	test("a day that is not over yet does not break the streak", () => {
		expect(streakOf([run("2026-11-27"), run("2026-11-28")])).toEqual({
			current: 2,
			longest: 2,
			today: false,
		});
	});

	test("two empty days end it", () => {
		expect(streakOf([run("2026-11-24"), run("2026-11-25"), run("2026-11-26")])).toEqual({
			current: 0,
			longest: 3,
			today: false,
		});
	});

	test("the longest run is kept across a gap", () => {
		expect(streakOf([run("2026-11-20"), run("2026-11-21"), run("2026-11-22"), run("2026-11-29")])).toEqual({
			current: 1,
			longest: 3,
			today: true,
		});
	});

	test("two sessions on one day count as one day", () => {
		const streak = streakOf([run("2026-11-29", {}, 8), run("2026-11-29", {}, 20)]);
		expect(streak).toEqual({ current: 1, longest: 1, today: true });
	});

	test("the caller's offset decides the day, so a late UTC run can count as tomorrow", () => {
		// 23:30 UTC on the 28th is 06:30 on the 29th in UTC+7.
		const late = [{ ...run("2026-11-28"), at: Date.parse("2026-11-28T23:30:00Z") }];
		expect(streakOf(late, 0).today).toBe(false);
		expect(streakOf(late, -420)).toEqual({ current: 1, longest: 1, today: true });
	});

	test("no runs at all", () => {
		expect(streakOf([])).toEqual({ current: 0, longest: 0, today: false });
	});
});

describe("weekly goal", () => {
	test("counts the last seven local days and nothing older", () => {
		const runs = [
			run("2026-11-23"), // 6 days back: inside
			run("2026-11-29"),
			run("2026-11-22"), // 7 days back: outside the rolling week
		];
		expect(momentum(runs, { now: NOW, offsetMinutes: 0 }).week).toEqual({ sessions: 2, goal: 3 });
	});
});

describe("badges", () => {
	test("first session needs one run", () => {
		expect(badgeOf([], "first-session")).toMatchObject({ earned: false, current: 0, target: 1 });
		expect(badgeOf([run("2026-11-29")], "first-session")).toMatchObject({ earned: true, current: 1 });
	});

	test("three-day streak uses the longest run, not the current one", () => {
		const runs = [run("2026-11-20"), run("2026-11-21"), run("2026-11-22")];
		expect(badgeOf(runs, "streak-3")).toMatchObject({ earned: true, current: 3, target: 3 });
	});

	test("clean sweep needs every post-test answer right", () => {
		expect(badgeOf([run("2026-11-29")], "clean-sweep").earned).toBe(false);
		expect(
			badgeOf([run("2026-11-29", { postCorrect: 5, lucky: 2, misconception: 0 })], "clean-sweep").earned,
		).toBe(true);
	});

	test("calibrated rejects lucky guesses and confident misses", () => {
		const calibrated = { postTotal: 5, postCorrect: 3, lucky: 0, misconception: 0 };
		expect(badgeOf([run("2026-11-29", calibrated)], "calibrated").earned).toBe(true);
		expect(badgeOf([run("2026-11-29", { ...calibrated, lucky: 1, postCorrect: 4 })], "calibrated").earned).toBe(
			false,
		);
		expect(badgeOf([run("2026-11-29", { ...calibrated, misconception: 1, postCorrect: 2 })], "calibrated").earned).toBe(
			false,
		);
	});

	test("map builder needs a rebuild at 0.80", () => {
		expect(badgeOf([run("2026-11-29", { mapScore: 0.79 })], "map-builder").earned).toBe(false);
		expect(badgeOf([run("2026-11-29", { mapScore: 0.8 })], "map-builder").earned).toBe(true);
		expect(badgeOf([run("2026-11-29", { mapScore: null })], "map-builder").earned).toBe(false);
	});

	test("progress is capped at the target", () => {
		const runs = Array.from({ length: 6 }, (_, index) => run("2026-11-29", { at: at("2026-11-29") + index }));
		expect(badgeOf(runs, "first-session")).toMatchObject({ current: 1, target: 1, earned: true });
	});
});

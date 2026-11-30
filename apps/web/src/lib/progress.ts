import type { RunSnapshot } from "@/lib/snapshot";

/**
 * Dashboard data client. The Bun process owns `/api/progress`; Vite proxies it in dev, so
 * these are same-origin requests and the session cookie rides along by default.
 *
 * The server sums every number (`totals`, `weakTopics`); this file only moves JSON. Types
 * mirror `apps/api/src/routes/progress.ts` and `lesson_run` in `apps/api/src/lib/db/schema.ts`.
 */

export type ProgressRun = {
	id: number;
	clientRunId: string;
	topic: string;
	promptVersion: string;
	preCorrect: number;
	preTotal: number;
	postCorrect: number;
	postTotal: number;
	mastery: number;
	lucky: number;
	misconception: number;
	unknown: number;
	mapAttempts: number;
	mapScore: number | null;
	/** ISO strings: the columns are integer milliseconds and Elysia serialises `Date`. */
	startedAt: string | null;
	finishedAt: string | null;
	createdAt: string;
};

export type CellTotals = {
	mastery: number;
	lucky: number;
	misconception: number;
	unknown: number;
};

export type WeakTopic = { topic: string; misconception: number; unknown: number; runs: number };

export type BadgeId = "first-session" | "streak-3" | "clean-sweep" | "calibrated" | "map-builder";

export type Badge = {
	id: BadgeId;
	label: string;
	/** What unlocks it, shown as the chip's tooltip while locked. */
	hint: string;
	earned: boolean;
	current: number;
	target: number;
};

/** Mirrors `apps/api/src/lib/momentum.ts`: every field is derived from the stored runs. */
export type Momentum = {
	streak: { current: number; longest: number; today: boolean };
	week: { sessions: number; goal: number };
	badges: Badge[];
};

export type ProgressSummary = {
	runs: ProgressRun[];
	totals: CellTotals;
	last: ProgressRun | null;
	weakTopics: WeakTopic[];
	momentum: Momentum;
};

export async function fetchProgress(): Promise<ProgressSummary> {
	// The streak is a calendar fact, so the server needs the caller's offset (UTC+7 → -420).
	const tzOffset = new Date().getTimezoneOffset();
	const response = await fetch(`/api/progress?tzOffset=${tzOffset}`, {
		headers: { accept: "application/json" },
	});
	if (!response.ok) throw new Error(`GET /api/progress failed: ${response.status}`);
	return (await response.json()) as ProgressSummary;
}

/** Store one finished run. Idempotent server-side: the same `clientRunId` inserts once. */
export async function postRun(snapshot: RunSnapshot): Promise<void> {
	const response = await fetch("/api/progress/lesson", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(snapshot),
	});
	if (!response.ok) throw new Error(`POST /api/progress/lesson failed: ${response.status}`);
}

/**
 * Delete every run stored on the signed-in account. Scoped server-side to `user.id`, so
 * this can only ever remove the caller's own rows; the response says how many went.
 */
export async function deleteRuns(): Promise<number> {
	const response = await fetch("/api/progress", {
		method: "DELETE",
		headers: { accept: "application/json" },
	});
	if (!response.ok) throw new Error(`DELETE /api/progress failed: ${response.status}`);
	const body = (await response.json()) as { deleted?: unknown };
	return typeof body.deleted === "number" ? body.deleted : 0;
}

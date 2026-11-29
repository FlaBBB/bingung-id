import { Elysia, t } from "elysia";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { lessonRun } from "@/lib/db/schema.ts";
import { momentum } from "@/lib/momentum.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";

/**
 * The dashboard's only data source. Every route is behind `{ auth: true }` and every
 * query is scoped to `user.id`, so no request can read or delete another learner's
 * rows. Numbers are summed by SQL over `lesson_run`; the client never sends a total.
 */

/** One summary row per finished L1 run. Caps keep a bad client from writing junk. */
const runBody = t.Object({
	clientRunId: t.String({ minLength: 1, maxLength: 120 }),
	topic: t.String({ minLength: 1, maxLength: 200 }),
	promptVersion: t.String({ minLength: 1, maxLength: 60 }),
	pre: t.Object({
		correct: t.Integer({ minimum: 0, maximum: 100 }),
		total: t.Integer({ minimum: 0, maximum: 100 }),
	}),
	post: t.Object({
		correct: t.Integer({ minimum: 0, maximum: 100 }),
		total: t.Integer({ minimum: 0, maximum: 100 }),
		mastery: t.Integer({ minimum: 0, maximum: 100 }),
		lucky: t.Integer({ minimum: 0, maximum: 100 }),
		misconception: t.Integer({ minimum: 0, maximum: 100 }),
		unknown: t.Integer({ minimum: 0, maximum: 100 }),
	}),
	// A learner may iterate the board more than three times; the cap only rejects junk.
	mapAttempts: t.Integer({ minimum: 0, maximum: 99 }),
	mapScore: t.Optional(t.Union([t.Number({ minimum: 0, maximum: 1 }), t.Null()])),
	startedAt: t.Optional(t.Union([t.Integer(), t.Null()])),
	finishedAt: t.Optional(t.Union([t.Integer(), t.Null()])),
});

type RunBody = typeof runBody.static;

/** The four post-test cells partition the items, and `correct` is two of them. */
function inconsistent(body: RunBody): string | null {
	const { post } = body;
	const cells = post.mastery + post.lucky + post.misconception + post.unknown;
	if (cells !== post.total) return "post cells must add up to post.total";
	if (post.mastery + post.lucky !== post.correct) return "post.correct must equal mastery + lucky";
	if (body.pre.correct > body.pre.total) return "pre.correct cannot exceed pre.total";
	if (body.post.correct > body.post.total) return "post.correct cannot exceed post.total";
	return null;
}

const rows = {
	id: lessonRun.id,
	clientRunId: lessonRun.clientRunId,
	topic: lessonRun.topic,
	promptVersion: lessonRun.promptVersion,
	preCorrect: lessonRun.preCorrect,
	preTotal: lessonRun.preTotal,
	postCorrect: lessonRun.postCorrect,
	postTotal: lessonRun.postTotal,
	mastery: lessonRun.mastery,
	lucky: lessonRun.lucky,
	misconception: lessonRun.misconception,
	unknown: lessonRun.unknown,
	mapAttempts: lessonRun.mapAttempts,
	mapScore: lessonRun.mapScore,
	startedAt: lessonRun.startedAt,
	finishedAt: lessonRun.finishedAt,
	createdAt: lessonRun.createdAt,
};

export const progressRoutes = new Elysia({ name: "progress" })
	.use(authPlugin)
	/** Dashboard overview: this user's runs, cell totals, latest run, weak topics. */
	.get(
		"/api/progress",
		async ({ user, query }) => {
			const runs = await db
				.select(rows)
				.from(lessonRun)
				.where(eq(lessonRun.userId, user.id))
				.orderBy(desc(lessonRun.createdAt), desc(lessonRun.id))
				.limit(100);

			const totals = runs.reduce(
				(acc, run) => ({
					mastery: acc.mastery + run.mastery,
					lucky: acc.lucky + run.lucky,
					misconception: acc.misconception + run.misconception,
					unknown: acc.unknown + run.unknown,
				}),
				{ mastery: 0, lucky: 0, misconception: 0, unknown: 0 },
			);

			const byTopic = new Map<string, { topic: string; misconception: number; unknown: number; runs: number }>();
			for (const run of runs) {
				// One stored row is one session, and its `topic` is that session's topic set:
				// the aggregate cannot attribute a wrong answer to a single topic inside it.
				if (run.misconception === 0 && run.unknown === 0) continue;
				const entry = byTopic.get(run.topic) ?? { topic: run.topic, misconception: 0, unknown: 0, runs: 0 };
				entry.misconception += run.misconception;
				entry.unknown += run.unknown;
				entry.runs += 1;
				byTopic.set(run.topic, entry);
			}
			const weakTopics = [...byTopic.values()].sort(
				(a, b) => b.misconception - a.misconception || b.unknown - a.unknown || a.topic.localeCompare(b.topic),
			);

			// Streak and the weekly goal are calendar facts, so they need the caller's
			// timezone: `tzOffset` is `Date#getTimezoneOffset()` and defaults to UTC.
			const summary = momentum(
				runs.map((run) => ({
					at: (run.finishedAt ?? run.createdAt).getTime(),
					postTotal: run.postTotal,
					postCorrect: run.postCorrect,
					lucky: run.lucky,
					misconception: run.misconception,
					mapScore: run.mapScore,
				})),
				{ now: Date.now(), offsetMinutes: query.tzOffset ?? 0 },
			);

			return { runs, totals, last: runs[0] ?? null, weakTopics, momentum: summary };
		},
		{
			auth: true,
			query: t.Object({ tzOffset: t.Optional(t.Numeric({ minimum: -840, maximum: 840 })) }),
		},
	)

	/**
	 * POST /api/progress/lesson — store one finished run.
	 * `clientRunId` is stable per run, and the unique index makes this an upsert-free
	 * "insert once": reloading the dashboard cannot double count.
	 */
	.post(
		"/api/progress/lesson",
		async ({ body, user, set }) => {
			const problem = inconsistent(body);
			if (problem) {
				set.status = 400;
				return { error: problem };
			}

			const inserted = await db
				.insert(lessonRun)
				.values({
					userId: user.id,
					clientRunId: body.clientRunId,
					topic: body.topic,
					promptVersion: body.promptVersion,
					preCorrect: body.pre.correct,
					preTotal: body.pre.total,
					postCorrect: body.post.correct,
					postTotal: body.post.total,
					mastery: body.post.mastery,
					lucky: body.post.lucky,
					misconception: body.post.misconception,
					unknown: body.post.unknown,
					mapAttempts: body.mapAttempts,
					mapScore: body.mapScore ?? null,
					startedAt: body.startedAt ? new Date(body.startedAt) : null,
					finishedAt: body.finishedAt ? new Date(body.finishedAt) : null,
					createdAt: new Date(),
				})
				.onConflictDoNothing({ target: [lessonRun.userId, lessonRun.clientRunId] })
				.returning({ id: lessonRun.id });

			const id =
				inserted[0]?.id ??
				(
					await db
						.select({ id: lessonRun.id })
						.from(lessonRun)
						.where(and(eq(lessonRun.userId, user.id), eq(lessonRun.clientRunId, body.clientRunId)))
				)[0]?.id;

			if (id === undefined) {
				set.status = 500;
				return { error: "insert_failed" };
			}
			return { id };
		},
		{ auth: true, body: runBody },
	)

	/** DELETE /api/progress — the caller's own rows (data-model rule 4: deletion scope). */
	.delete(
		"/api/progress",
		async ({ user }) => {
			const deleted = await db
				.delete(lessonRun)
				.where(eq(lessonRun.userId, user.id))
				.returning({ id: lessonRun.id });
			return { deleted: deleted.length };
		},
		{ auth: true },
	);

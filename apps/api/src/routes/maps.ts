import { randomUUID } from "node:crypto";
import { Elysia, t } from "elysia";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { conceptMap, material } from "@/lib/db/schema.ts";
import { isTestItem } from "@/lib/items.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";

/**
 * A learner's own concept maps (`/maps`), as distinct from the dashboard's `/api/progress`.
 *
 * `progress` answers "how am I doing overall" by summing finished `lesson_run` rows and takes
 * no payload the client could inflate. This route answers "which maps do I have, and where
 * did each one stop", so it owns the working copy of a run: the map and kit the server
 * issued, the item set, and the pre-test / board / post-test numbers as they arrive.
 *
 * Every route is behind `{ auth: true }` and every statement is filtered by `user.id`, so a
 * signed-in caller cannot read, update or delete another account's map. A miss answers 404
 * rather than 403 on purpose: the reply must not confirm that somebody else's id exists.
 *
 * The numbers are checked against each other the way `routes/progress.ts` checks its body
 * (the four post-test cells partition the items, `correct` is mastery + lucky), because a
 * row that cannot be true would poison the list screen as well as the dashboard.
 */

const MAX_TRANSCRIPT = Number(process.env.MAX_TRANSCRIPT_CHARS ?? 60_000);

/** The parts of a run the server accepts; everything else in `payload` it writes itself. */
const saveBody = t.Object({
	transcript: t.String({ minLength: 40, maxLength: MAX_TRANSCRIPT }),
	title: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
	map: t.Object({ nodes: t.Array(t.Any()), edges: t.Array(t.Any()) }),
	kit: t.Object({ concepts: t.Array(t.Any()), links: t.Array(t.Any()) }),
	items: t.Array(t.Any()),
	draft: t.Optional(t.Any()),
	model: t.String({ maxLength: 120 }),
	promptVersion: t.String({ maxLength: 60 }),
	/** The stored material this map was built from, when it came from attachments. */
	materialId: t.Optional(t.String({ maxLength: 60 })),
});

const scoreBody = t.Object({
	correct: t.Integer({ minimum: 0, maximum: 100 }),
	total: t.Integer({ minimum: 0, maximum: 100 }),
	items: t.Array(t.Any()),
	form: t.Union([t.Literal("pre"), t.Literal("post")]),
	mastery: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
	lucky: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
	misconception: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
	unknown: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
});

const attemptBody = t.Object({
	iteration: t.Integer({ minimum: 1, maximum: 99 }),
	score: t.Number({ minimum: 0, maximum: 1 }),
	correct: t.Integer({ minimum: 0 }),
	missing: t.Integer({ minimum: 0 }),
	excessive: t.Integer({ minimum: 0 }),
	at: t.Integer(),
	/** The reference map was open before this attempt, so the score is not independent. */
	referenceViewed: t.Optional(t.Boolean()),
});

const patchBody = t.Object({
	title: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
	pre: t.Optional(scoreBody),
	post: t.Optional(scoreBody),
	attempts: t.Optional(t.Array(attemptBody, { maxItems: 99 })),
	diagnosis: t.Optional(t.Any()),
	/** The learner's canvas: placed parts and the connections between them. */
	board: t.Optional(t.Object({ nodes: t.Array(t.Any()), edges: t.Array(t.Any()) })),
	status: t.Optional(t.Union([t.Literal("active"), t.Literal("completed")])),
});

type ScoreBody = typeof scoreBody.static;

/** A score row must be internally consistent; the dashboard depends on the same partition. */
function scoreProblem(score: ScoreBody): string | null {
	if (score.correct > score.total) return "correct cannot exceed total";
	if (score.form !== "post") return null;
	const cells = [score.mastery, score.lucky, score.misconception, score.unknown];
	if (!cells.every((value) => typeof value === "number")) return null;
	const sum = (cells as number[]).reduce((total, value) => total + value, 0);
	if (sum !== score.total) return "post cells must add up to total";
	if ((score.mastery ?? 0) + (score.lucky ?? 0) !== score.correct) {
		return "correct must equal mastery + lucky";
	}
	return null;
}

/**
 * A default title.
 *
 * The topics the item set asked about are the best short label a map has — "Inheritance,
 * Overloading, Overriding" says what the map is about. A transcript's first line is the worst:
 * it is a whole spoken paragraph, so it is only the fallback, cut at the first sentence.
 */
function titleFrom(items: unknown[], transcript: string): string {
	const topics = [
		...new Set(
			items
				.map((item) =>
					item !== null && typeof item === "object" && "topic" in item && typeof item.topic === "string"
						? item.topic.trim()
						: "",
				)
				.filter(Boolean),
		),
	];
	if (topics.length > 0) {
		const shown = topics.slice(0, 3).join(", ");
		const capped = topics.length > 3 ? `${shown}…` : shown;
		// Item topics are whatever the model wrote, usually lowercase; a title starts capitalized.
		return capped.charAt(0).toUpperCase() + capped.slice(1);
	}

	const firstSentence = transcript.trim().split(/(?<=[.!?])\s/)[0] ?? "Untitled map";
	const sentence = firstSentence.length > 60 ? `${firstSentence.slice(0, 57)}…` : firstSentence;
	return sentence || "Untitled map";
}

/** What the list screen reads. Deliberately not the payload: the list has no use for it. */
const listColumns = {
	id: conceptMap.id,
	title: conceptMap.title,
	status: conceptMap.status,
	preCorrect: conceptMap.preCorrect,
	preTotal: conceptMap.preTotal,
	postCorrect: conceptMap.postCorrect,
	postTotal: conceptMap.postTotal,
	mastery: conceptMap.mastery,
	lucky: conceptMap.lucky,
	misconception: conceptMap.misconception,
	unknown: conceptMap.unknown,
	mapAttempts: conceptMap.mapAttempts,
	mapScore: conceptMap.mapScore,
	createdAt: conceptMap.createdAt,
	updatedAt: conceptMap.updatedAt,
	completedAt: conceptMap.completedAt,
};

/** Read one map back, or null when it is not this caller's. */
async function owned(userId: string, id: string) {
	const [row] = await db
		.select()
		.from(conceptMap)
		.where(and(eq(conceptMap.id, id), eq(conceptMap.userId, userId)))
		.limit(1);
	return row ?? null;
}

function parsePayload(raw: string): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(raw);
		return value !== null && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

export const mapsRoutes = new Elysia({ name: "maps" })
	.use(authPlugin)

	/** The list: newest first, one page per account. */
	.get(
		"/api/maps",
		async ({ user }) => {
			const rows = await db
				.select(listColumns)
				.from(conceptMap)
				.where(eq(conceptMap.userId, user.id))
				.orderBy(desc(conceptMap.createdAt));
			return { maps: rows };
		},
		{ auth: true },
	)

	/**
	 * Save a freshly built map. The map and kit come from `/api/extract` and the items from
	 * `/api/items`, so the material has already been paid for and validated; this route only
	 * refuses a payload it cannot render and stores the working copy under the learner.
	 */
	.post(
		"/api/maps",
		async ({ body, set, user }) => {
			if (!body.items.every(isTestItem)) {
				set.status = 400;
				return { error: "items payload is malformed" };
			}
			if (body.map.nodes.length === 0 || body.kit.concepts.length < 2) {
				set.status = 400;
				return { error: "a map needs at least two concepts" };
			}

			// A material id from another account is treated as absent rather than rejected: the map is
			// still saveable, it just is not linked to material this caller does not own.
			let materialId: string | null = null;
			if (body.materialId) {
				const [owned] = await db
					.select({ id: material.id })
					.from(material)
					.where(and(eq(material.id, body.materialId), eq(material.userId, user.id)))
					.limit(1);
				materialId = owned?.id ?? null;
			}

			const id = randomUUID();
			const now = new Date();
			const title = body.title?.trim() || titleFrom(body.items, body.transcript);
			const payload = {
				map: body.map,
				kit: body.kit,
				items: body.items,
				draft: body.draft ?? null,
				model: body.model,
				promptVersion: body.promptVersion,
				pre: null,
				post: null,
				attempts: [],
				diagnosis: null,
			};

			await db.insert(conceptMap).values({
				id,
				userId: user.id,
				title,
				source: body.transcript,
				materialId,
				payload: JSON.stringify(payload),
				status: "active",
				createdAt: now,
				updatedAt: now,
			});

			return { id, title };
		},
		{ auth: true, body: saveBody },
	)

	/** Reopen a map: the full payload plus the columns the list also shows. */
	.get(
		"/api/maps/:id",
		async ({ params, set, user }) => {
			const row = await owned(user.id, params.id);
			if (!row) {
				set.status = 404;
				return { error: "map not found" };
			}
			const { payload, ...columns } = row;
			return { ...columns, payload: parsePayload(payload) };
		},
		{ auth: true, params: t.Object({ id: t.String() }) },
	)

	/**
	 * Record progress. Each step of the flow patches the one row, so closing the tab
	 * mid-run loses the current screen but not the run. `status` becomes `completed` when
	 * the caller says the post-test is in — the flow is the only thing that knows.
	 */
	.patch(
		"/api/maps/:id",
		async ({ body, params, set, user }) => {
			const row = await owned(user.id, params.id);
			if (!row) {
				set.status = 404;
				return { error: "map not found" };
			}

			for (const score of [body.pre, body.post]) {
				const problem = score ? scoreProblem(score) : null;
				if (problem) {
					set.status = 400;
					return { error: problem };
				}
			}

			const payload = parsePayload(row.payload);
			if (body.pre) payload.pre = body.pre;
			if (body.post) payload.post = body.post;
			if (body.attempts) payload.attempts = body.attempts;
			if (body.diagnosis !== undefined) payload.diagnosis = body.diagnosis;
			if (body.board) payload.board = body.board;

			const now = new Date();
			const completed = body.status === "completed";

			await db
				.update(conceptMap)
				.set({
					payload: JSON.stringify(payload),
					title: body.title?.trim() || row.title,
					...(completed ? { status: "completed", completedAt: row.completedAt ?? now } : {}),
					...(body.pre
						? { preCorrect: body.pre.correct, preTotal: body.pre.total }
						: {}),
					...(body.post
						? {
								postCorrect: body.post.correct,
								postTotal: body.post.total,
								mastery: body.post.mastery ?? 0,
								lucky: body.post.lucky ?? 0,
								misconception: body.post.misconception ?? 0,
								unknown: body.post.unknown ?? 0,
							}
						: {}),
					...(body.attempts
						? {
								mapAttempts: body.attempts.length,
								// The first attempt is the learner's map score. Every later attempt follows a
								// revealed correction, so it measures the correction as much as the learner.
								mapScore: body.attempts.length > 0 ? body.attempts[0]!.score : null,
							}
						: {}),
					updatedAt: now,
				})
				.where(and(eq(conceptMap.id, params.id), eq(conceptMap.userId, user.id)));

			return { ok: true };
		},
		{ auth: true, params: t.Object({ id: t.String() }), body: patchBody },
	)

	/** Delete one of the caller's maps. Reports whether a row actually went. */
	.delete(
		"/api/maps/:id",
		async ({ params, user }) => {
			const removed = await db
				.delete(conceptMap)
				.where(and(eq(conceptMap.id, params.id), eq(conceptMap.userId, user.id)))
				.returning({ id: conceptMap.id });
			return { deleted: removed.length };
		},
		{ auth: true, params: t.Object({ id: t.String() }) },
	);

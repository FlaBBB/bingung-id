import { Elysia, t } from "elysia";
import { and, count, desc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db/index.ts";
import { classGroup, classMember, lessonRun, user as userTable } from "@/lib/db/schema.ts";
import { authPlugin } from "@/routes/auth-plugin.ts";

/**
 * The lecturer slice: a class is a name and a join code, membership is a row, and the only
 * thing a class can show is an **anonymous** aggregate of its members' finished runs.
 *
 * Two rules decide everything here:
 *
 * 1. **A run counts only from the moment its author joined.** `class_member.joined_at` is
 *    the floor: a student's earlier sessions were not done as part of this class, so they
 *    are not in its numbers.
 * 2. **Nothing is shown about fewer than `MIN_STUDENTS` people.** A mean over four people
 *    can name the fifth by subtraction, and a topic bucket with two contributors is one
 *    person plus noise. The response therefore carries counts and a boolean, never a
 *    partial mean: when the class is too small, `aggregate` is `null` and `contributors`
 *    says how many people are missing from the threshold.
 *
 * No route here returns a per-student row. The owner sees the class and its join code; a
 * member sees the same aggregate and nothing else.
 */

/** k-anonymity floor. A bucket (the class, or one topic) needs this many people. */
const MIN_STUDENTS = 5;

/**
 * 32 characters, no `I`/`O`/`0`/`1`, so a code read aloud or off a slide cannot be typed
 * as the wrong glyph. 256 divides by 32 exactly, so `byte % 32` is unbiased.
 */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

function newJoinCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
	return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

const className = t.String({ minLength: 2, maxLength: 80 });

type TopicBucket = {
	topic: string;
	students: Set<string>;
	runs: number;
	misconception: number;
	unknown: number;
};

export const classRoutes = new Elysia({ name: "class" })
	.use(authPlugin)
	/**
	 * GET /api/class — the classes this account owns and the ones it joined. Both lists
	 * are the caller's own rows; there is no way to enumerate classes.
	 */
	.get(
		"/api/class",
		async ({ user }) => {
			const owned = await db
				.select()
				.from(classGroup)
				.where(eq(classGroup.lecturerId, user.id))
				.orderBy(desc(classGroup.createdAt));

			const joined = await db
				.select({
					id: classGroup.id,
					name: classGroup.name,
					createdAt: classGroup.createdAt,
					lecturerName: userTable.name,
				})
				.from(classMember)
				.innerJoin(classGroup, eq(classGroup.id, classMember.classId))
				.innerJoin(userTable, eq(userTable.id, classGroup.lecturerId))
				.where(eq(classMember.userId, user.id))
				.orderBy(desc(classMember.joinedAt));

			const counts = await db
				.select({ classId: classMember.classId, members: count() })
				.from(classMember)
				.groupBy(classMember.classId);
			const membersOf = (id: string) => counts.find((row) => row.classId === id)?.members ?? 0;

			return {
				owned: owned.map((row) => ({ ...row, members: membersOf(row.id) })),
				joined: joined.map((row) => ({ ...row, members: membersOf(row.id) })),
			};
		},
		{ auth: true },
	)

	/**
	 * POST /api/class — a lecturer creates a class and gets its join code. The code is
	 * generated here, never chosen: a guessed-able code would be a way into the aggregate.
	 */
	.post(
		"/api/class",
		async ({ body, user, set }) => {
			if (user.role !== "lecturer") {
				set.status = 403;
				return { error: "Only a lecturer account can create a class." };
			}

			const name = body.name.trim();
			if (name.length < 2) {
				set.status = 400;
				return { error: "Give the class a name of at least 2 characters." };
			}

			// A collision is a `unique` failure, not an error worth surfacing: draw again.
			for (let attempt = 0; attempt < 5; attempt += 1) {
				const joinCode = newJoinCode();
				const taken = await db
					.select({ id: classGroup.id })
					.from(classGroup)
					.where(eq(classGroup.joinCode, joinCode))
					.limit(1);
				if (taken.length > 0) continue;

				const created = await db
					.insert(classGroup)
					.values({ id: crypto.randomUUID(), lecturerId: user.id, name, joinCode, createdAt: new Date() })
					.returning({ id: classGroup.id, createdAt: classGroup.createdAt });
				const row = created[0];
				if (!row) break;
				return { id: row.id, name, joinCode, createdAt: row.createdAt, members: 0 };
			}

			set.status = 503;
			return { error: "Could not allocate a join code. Try again." };
		},
		{ auth: true, body: t.Object({ name: className }) },
	)

	/**
	 * POST /api/class/join — join by code. Case and surrounding spaces do not matter.
	 * Joining twice is the same as joining once; `joinedAt` is not moved, so the run floor
	 * does not shift under a returning member.
	 */
	.post(
		"/api/class/join",
		async ({ body, user, set }) => {
			const code = body.code.trim().toUpperCase();
			if (code.length === 0) {
				set.status = 400;
				return { error: "Enter the join code your lecturer gave you." };
			}

			const found = await db.select().from(classGroup).where(eq(classGroup.joinCode, code)).limit(1);
			const group = found[0];
			if (!group) {
				set.status = 404;
				return { error: "No class has that code." };
			}
			if (group.lecturerId === user.id) {
				set.status = 400;
				return { error: "You own this class. Students join it with the code." };
			}

			const existing = await db
				.select({ classId: classMember.classId })
				.from(classMember)
				.where(and(eq(classMember.classId, group.id), eq(classMember.userId, user.id)))
				.limit(1);
			if (existing.length > 0) return { id: group.id, name: group.name, alreadyJoined: true };

			await db
				.insert(classMember)
				.values({ classId: group.id, userId: user.id, joinedAt: new Date() })
				.onConflictDoNothing();

			return { id: group.id, name: group.name, alreadyJoined: false };
		},
		{ auth: true, body: t.Object({ code: t.String({ minLength: 1, maxLength: 20 }) }) },
	)

	/**
	 * GET /api/class/:id — the class overview. A non-member gets the same 404 as a missing
	 * id: whether a class exists is not something an outsider may learn.
	 */
	.get(
		"/api/class/:id",
		async ({ params, user, set }) => {
			const found = await db.select().from(classGroup).where(eq(classGroup.id, params.id)).limit(1);
			const group = found[0];
			if (!group) {
				set.status = 404;
				return { error: "Class not found." };
			}

			const isOwner = group.lecturerId === user.id;
			if (!isOwner) {
				const membership = await db
					.select({ classId: classMember.classId })
					.from(classMember)
					.where(and(eq(classMember.classId, group.id), eq(classMember.userId, user.id)))
					.limit(1);
				if (membership.length === 0) {
					set.status = 404;
					return { error: "Class not found." };
				}
			}

			const [memberCount] = await db
				.select({ members: count() })
				.from(classMember)
				.where(eq(classMember.classId, group.id));

			// Only the members' runs, and only from the day each one joined. The lecturer is
			// not a member, so their own sessions stay out of the class numbers.
			const runs = await db
				.select({
					userId: lessonRun.userId,
					topic: lessonRun.topic,
					preCorrect: lessonRun.preCorrect,
					preTotal: lessonRun.preTotal,
					postCorrect: lessonRun.postCorrect,
					postTotal: lessonRun.postTotal,
					mastery: lessonRun.mastery,
					lucky: lessonRun.lucky,
					misconception: lessonRun.misconception,
					unknown: lessonRun.unknown,
				})
				.from(lessonRun)
				.innerJoin(
					classMember,
					and(eq(classMember.userId, lessonRun.userId), eq(classMember.classId, group.id)),
				)
				.where(gte(lessonRun.createdAt, classMember.joinedAt));

			const students = new Set(runs.map((run) => run.userId));
			const byTopic = new Map<string, TopicBucket>();
			for (const run of runs) {
				const bucket = byTopic.get(run.topic) ?? {
					topic: run.topic,
					students: new Set<string>(),
					runs: 0,
					misconception: 0,
					unknown: 0,
				};
				bucket.students.add(run.userId);
				bucket.runs += 1;
				bucket.misconception += run.misconception;
				bucket.unknown += run.unknown;
				byTopic.set(run.topic, bucket);
			}

			const topics = [...byTopic.values()];
			const shown = topics
				.filter((bucket) => bucket.students.size >= MIN_STUDENTS)
				.map((bucket) => ({
					topic: bucket.topic,
					students: bucket.students.size,
					runs: bucket.runs,
					misconception: bucket.misconception,
					unknown: bucket.unknown,
				}))
				.sort((a, b) => b.misconception - a.misconception || b.unknown - a.unknown || a.topic.localeCompare(b.topic));

			const total = runs.reduce(
				(acc, run) => ({
					preCorrect: acc.preCorrect + run.preCorrect,
					preTotal: acc.preTotal + run.preTotal,
					postCorrect: acc.postCorrect + run.postCorrect,
					postTotal: acc.postTotal + run.postTotal,
					mastery: acc.mastery + run.mastery,
					lucky: acc.lucky + run.lucky,
					misconception: acc.misconception + run.misconception,
					unknown: acc.unknown + run.unknown,
				}),
				{
					preCorrect: 0,
					preTotal: 0,
					postCorrect: 0,
					postTotal: 0,
					mastery: 0,
					lucky: 0,
					misconception: 0,
					unknown: 0,
				},
			);

			const enough = students.size >= MIN_STUDENTS;

			return {
				id: group.id,
				name: group.name,
				createdAt: group.createdAt,
				role: isOwner ? ("owner" as const) : ("member" as const),
				joinCode: isOwner ? group.joinCode : null,
				members: memberCount?.members ?? 0,
				contributors: students.size,
				threshold: MIN_STUDENTS,
				/** `null` below the threshold: a partial mean is a way to read one person. */
				aggregate: enough
					? {
							runs: runs.length,
							students: students.size,
							preCorrect: total.preCorrect,
							preTotal: total.preTotal,
							postCorrect: total.postCorrect,
							postTotal: total.postTotal,
							mastery: total.mastery,
							lucky: total.lucky,
							misconception: total.misconception,
							unknown: total.unknown,
							topics: shown,
							hiddenTopics: topics.length - shown.length,
						}
					: null,
			};
		},
		{ auth: true, params: t.Object({ id: t.String({ minLength: 1, maxLength: 120 }) }) },
	);

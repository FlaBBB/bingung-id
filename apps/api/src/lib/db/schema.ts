import { sqliteTable, text, integer, real, uniqueIndex, index } from "drizzle-orm/sqlite-core";

/**
 * SQLite schema. `migrate.ts` holds the matching DDL and runs it at boot; a test
 * inserts and selects through these tables so a column that drifts from the DDL
 * fails CI instead of failing at runtime.
 *
 * Better Auth owns `user`/`session`/`account`/`verification` and addresses them by
 * model name with camelCase fields, so the column names here are camelCase too
 * (`emailVerified`, `createdAt`). Date fields are `text`: the Drizzle adapter
 * converts a `Date` to an ISO string for string columns and parses it back on read.
 * `lesson_run` is ours and uses integer milliseconds.
 */

export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: integer("emailVerified", { mode: "boolean" }).notNull().default(false),
	image: text("image"),
	/** "student" | "lecturer" — the enum is enforced by Better Auth on sign-up. */
	role: text("role").notNull().default("student"),
	createdAt: text("createdAt").notNull(),
	updatedAt: text("updatedAt").notNull(),
});

export const session = sqliteTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: text("expiresAt").notNull(),
		token: text("token").notNull().unique(),
		createdAt: text("createdAt").notNull(),
		updatedAt: text("updatedAt").notNull(),
		ipAddress: text("ipAddress"),
		userAgent: text("userAgent"),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("session_userId_idx").on(table.userId)],
);

export const account = sqliteTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("accountId").notNull(),
		providerId: text("providerId").notNull(),
		userId: text("userId")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("accessToken"),
		refreshToken: text("refreshToken"),
		idToken: text("idToken"),
		accessTokenExpiresAt: text("accessTokenExpiresAt"),
		refreshTokenExpiresAt: text("refreshTokenExpiresAt"),
		scope: text("scope"),
		/** Scrypt hash for email/password accounts; null for OAuth (none configured yet). */
		password: text("password"),
		createdAt: text("createdAt").notNull(),
		updatedAt: text("updatedAt").notNull(),
	},
	(table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = sqliteTable(
	"verification",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: text("expiresAt").notNull(),
		createdAt: text("createdAt").notNull(),
		updatedAt: text("updatedAt").notNull(),
	},
	(table) => [index("verification_identifier_idx").on(table.identifier)],
);

/**
 * One completed run of the L1 flow, summarised. The browser is still the only
 * place the full session lives (answers, board, attempt detail); this row is what
 * the dashboard reads, so every number on it is traceable to a stored column.
 *
 * `client_run_id` is derived by the client from the session's start time, prompt
 * version and post-test size, so re-opening the dashboard cannot double count.
 */
export const lessonRun = sqliteTable(
	"lesson_run",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		clientRunId: text("client_run_id").notNull(),
		topic: text("topic").notNull(),
		promptVersion: text("prompt_version").notNull(),
		preCorrect: integer("pre_correct").notNull(),
		preTotal: integer("pre_total").notNull(),
		postCorrect: integer("post_correct").notNull(),
		postTotal: integer("post_total").notNull(),
		/** The four post-test cells; `correct` is their sum, so they are stored separately. */
		mastery: integer("mastery").notNull(),
		lucky: integer("lucky").notNull(),
		misconception: integer("misconception").notNull(),
		unknown: integer("unknown").notNull(),
		mapAttempts: integer("map_attempts").notNull(),
		/** Latest attempt score, 0..1. Null when the learner never built the map. */
		mapScore: real("map_score"),
		startedAt: integer("started_at", { mode: "timestamp_ms" }),
		finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [uniqueIndex("lesson_run_user_client_idx").on(table.userId, table.clientRunId)],
);

export type LessonRunRow = typeof lessonRun.$inferSelect;
export type LessonRunInsert = typeof lessonRun.$inferInsert;

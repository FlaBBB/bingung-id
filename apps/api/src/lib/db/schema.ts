import { sqliteTable, text, integer, real, uniqueIndex, index, primaryKey } from "drizzle-orm/sqlite-core";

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

/**
 * LLM budget per account per UTC day. `/api/extract` and `/api/items` each spend real
 * money, so an authenticated account gets a fixed number of *attempts* per day — a failed
 * draft still costs a call, so the counter increments before the request, not after.
 *
 * `day` is the UTC date (`YYYY-MM-DD`), so the window resets at midnight UTC for everyone;
 * a caller's local midnight would let one account straddle two windows.
 */
export const llmUsage = sqliteTable(
	"llm_usage",
	{
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		day: text("day").notNull(),
		count: integer("count").notNull().default(0),
	},
	(table) => [primaryKey({ columns: [table.userId, table.day] })],
);

/**
 * Content the server issued and will score against: the drafted map (`kind = "map"`) or
 * the item set (`kind = "items"`), keyed by the fingerprint of the *stripped* copy that
 * was handed to the browser. Scoring looks the row up by that fingerprint and reads the
 * payload, so a client cannot rescore against an item set it edited — and, for items, the
 * correct option never leaves this table.
 *
 * `id` is returned to the client as `sessionId` (additive; the prototype ignores it) so a
 * future client can address the session directly instead of by fingerprint.
 */
export const lessonSession = sqliteTable(
	"lesson_session",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		kind: text("kind").notNull(),
		fingerprint: text("fingerprint").notNull(),
		/** JSON: the full map/kit or item set, answers included. Never leaves the server. */
		payload: text("payload").notNull(),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [
		uniqueIndex("lesson_session_user_fingerprint_idx").on(table.userId, table.fingerprint),
		index("lesson_session_user_kind_idx").on(table.userId, table.kind),
	],
);

/**
 * A concept map a signed-in learner owns: the material it came from, the map and kit the
 * server issued, the item set, and the numbers the learner reached.
 *
 * This is the account-facing record (`/maps`), as distinct from `lesson_run`, which is the
 * dashboard's *summarised* finished run. One map row is created when the map is built and
 * updated as the learner moves through pre-test, board and post-test, so an interrupted run
 * is still there on the next visit — the reason the flow lives on the server at all.
 *
 * `payload` is the JSON body (`{ map, kit, items, draft, attempts, diagnosis, … }`); the
 * columns beside it denormalise only what the list screen shows, so listing never parses it.
 * `status` is `active` while a run is in progress and `completed` once the post-test is in.
 */
export const conceptMap = sqliteTable(
	"concept_map",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		/** The combined text the map was built from, kept so a reopened map can be audited. */
		source: text("source").notNull(),
		/** The stored material behind it, when the run was built from attachments. */
		materialId: text("material_id"),
		payload: text("payload").notNull(),
		status: text("status").notNull().default("active"),
		preCorrect: integer("pre_correct").notNull().default(0),
		preTotal: integer("pre_total").notNull().default(0),
		postCorrect: integer("post_correct").notNull().default(0),
		postTotal: integer("post_total").notNull().default(0),
		mastery: integer("mastery").notNull().default(0),
		lucky: integer("lucky").notNull().default(0),
		misconception: integer("misconception").notNull().default(0),
		unknown: integer("unknown").notNull().default(0),
		mapAttempts: integer("map_attempts").notNull().default(0),
		/** Latest diagnosis score, 0..1. Null until the learner submits a board. */
		mapScore: real("map_score"),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
		completedAt: integer("completed_at", { mode: "timestamp_ms" }),
	},
	(table) => [index("concept_map_user_created_idx").on(table.userId, table.createdAt)],
);

/**
 * Material a learner attached and the server read: the sources, their provenance, and the text the
 * drafting call used.
 *
 * It is a row of its own because reading is the expensive half — transcription bills per audio
 * second — and a lecture usually covers more than one topic. Stored once, it can back several maps
 * and survive a closed tab; without it, mapping a second subject means paying for the same recording
 * again.
 */
export const material = sqliteTable(
	"material",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** What the list can show without parsing the sources. */
		title: text("title").notNull(),
		/** JSON: `[{ kind, label, text, note }]`, one entry per attached source. */
		sources: text("sources").notNull(),
		/** The concatenated text handed to drafting, so a rebuild does not re-read the files. */
		text: text("text").notNull(),
		sourceCount: integer("source_count").notNull(),
		chars: integer("chars").notNull(),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [index("material_user_created_idx").on(table.userId, table.createdAt)],
);

export type MaterialRow = typeof material.$inferSelect;
export type MaterialInsert = typeof material.$inferInsert;

export type ConceptMapRow = typeof conceptMap.$inferSelect;
export type ConceptMapInsert = typeof conceptMap.$inferInsert;

/**
 * A class is a lecturer's group and a join code. There is deliberately no approved goal map
 * and no "open session" yet (docs/scope-l2.md K4/K5 are still 🔴): the only thing this buys
 * is an anonymous aggregate over the runs members finish *after* joining.
 */
export const classGroup = sqliteTable("class", {
	id: text("id").primaryKey(),
	lecturerId: text("lecturer_id")
		.notNull()
		.references(() => user.id, { onDelete: "cascade" }),
	name: text("name").notNull(),
	joinCode: text("join_code").notNull().unique(),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Membership, with the moment the student joined: earlier runs are not counted. */
export const classMember = sqliteTable(
	"class_member",
	{
		classId: text("class_id")
			.notNull()
			.references(() => classGroup.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [primaryKey({ columns: [table.classId, table.userId] })],
);

export type ClassRow = typeof classGroup.$inferSelect;
export type ClassMemberRow = typeof classMember.$inferSelect;

/**
 * One prototype build, kept after the tab is closed.
 *
 * `/app` is a workbench for the harness: material goes in, a concept map and its question pairs
 * come out, and the process that produced them is the thing under review. That used to live only in
 * the browser (`localStorage`), so a run could not be opened from another machine, compared across
 * days, or found again once the browser was cleared — and a bad map could not be looked at after
 * the fact at all.
 *
 * The outputs and the trace are JSON columns because they are documents, not query targets: the
 * columns beside them denormalise only what the list screen shows, so listing never parses them.
 */
export const prototypeRun = sqliteTable(
	"prototype_run",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
		/** `ok` when the build finished (even with problems reported), `error` when it failed. */
		status: text("status").notNull(),
		model: text("model").notNull(),
		promptVersion: text("prompt_version").notNull(),
		itemsPromptVersion: text("items_prompt_version"),
		attempts: integer("attempts").notNull().default(0),
		durationMs: integer("duration_ms").notNull().default(0),
		totalDurationMs: integer("total_duration_ms").notNull().default(0),
		/** JSON: `{ sources: [{kind,label,chars}], workingChars, truncated, text }`. */
		material: text("material").notNull(),
		conceptCount: integer("concept_count").notNull().default(0),
		propositionCount: integer("proposition_count").notNull().default(0),
		itemCount: integer("item_count").notNull().default(0),
		/** JSON: `{ draft, map, kit, items, problems }`. Null when the build produced no map. */
		outputs: text("outputs"),
		/** How many tool calls and model stages failed; the list shows it without parsing the trace. */
		failureCount: integer("failure_count").notNull().default(0),
		/** JSON: `[{ kind, name, target, reason }]` — a page that could not be read is a result too. */
		failures: text("failures"),
		/** JSON: the same events the trajectory panel reads, so the process survives a reload. */
		trace: text("trace"),
		error: text("error"),
	},
	(table) => [index("prototype_run_user_created_idx").on(table.userId, table.createdAt)],
);

export type PrototypeRunRow = typeof prototypeRun.$inferSelect;
export type PrototypeRunInsert = typeof prototypeRun.$inferInsert;

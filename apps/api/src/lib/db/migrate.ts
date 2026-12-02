/**
 * Schema DDL, run at boot. Not `drizzle-kit` output on purpose: the runtime image
 * ships only `apps/api/dist` + `apps/web/dist`, so there is no migrations directory
 * to copy and no dev dependency to run one. Every statement is idempotent
 * (`IF NOT EXISTS`), so a restart on an existing volume is a no-op.
 *
 * `schema.ts` is the source of truth; `tests/db.test.ts` inserts and selects through
 * Drizzle against this DDL, so a column that drifts fails CI.
 */
const DDL = `
CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "emailVerified" integer NOT NULL DEFAULT 0,
  "image" text,
  "role" text NOT NULL DEFAULT 'student',
  "createdAt" text NOT NULL,
  "updatedAt" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY NOT NULL,
  "expiresAt" text NOT NULL,
  "token" text NOT NULL UNIQUE,
  "createdAt" text NOT NULL,
  "updatedAt" text NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" ("userId");

CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY NOT NULL,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" text,
  "refreshTokenExpiresAt" text,
  "scope" text,
  "password" text,
  "createdAt" text NOT NULL,
  "updatedAt" text NOT NULL
);
CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" ("userId");

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY NOT NULL,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expiresAt" text NOT NULL,
  "createdAt" text NOT NULL,
  "updatedAt" text NOT NULL
);
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");

CREATE TABLE IF NOT EXISTS "lesson_run" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "client_run_id" text NOT NULL,
  "topic" text NOT NULL,
  "prompt_version" text NOT NULL,
  "pre_correct" integer NOT NULL,
  "pre_total" integer NOT NULL,
  "post_correct" integer NOT NULL,
  "post_total" integer NOT NULL,
  "mastery" integer NOT NULL,
  "lucky" integer NOT NULL,
  "misconception" integer NOT NULL,
  "unknown" integer NOT NULL,
  "map_attempts" integer NOT NULL,
  "map_score" real,
  "started_at" integer,
  "finished_at" integer,
  "created_at" integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_run_user_client_idx" ON "lesson_run" ("user_id", "client_run_id");

CREATE TABLE IF NOT EXISTS "llm_usage" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "day" text NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("user_id", "day")
);

CREATE TABLE IF NOT EXISTS "lesson_session" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "fingerprint" text NOT NULL,
  "payload" text NOT NULL,
  "created_at" integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_session_user_fingerprint_idx" ON "lesson_session" ("user_id", "fingerprint");
CREATE INDEX IF NOT EXISTS "lesson_session_user_kind_idx" ON "lesson_session" ("user_id", "kind");

CREATE TABLE IF NOT EXISTS "prototype_run" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "created_at" integer NOT NULL,
  "status" text NOT NULL,
  "model" text NOT NULL,
  "prompt_version" text NOT NULL,
  "items_prompt_version" text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "duration_ms" integer DEFAULT 0 NOT NULL,
  "total_duration_ms" integer DEFAULT 0 NOT NULL,
  "material" text NOT NULL,
  "concept_count" integer DEFAULT 0 NOT NULL,
  "proposition_count" integer DEFAULT 0 NOT NULL,
  "item_count" integer DEFAULT 0 NOT NULL,
  "outputs" text,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "failures" text,
  "trace" text,
  "error" text
);
CREATE INDEX IF NOT EXISTS "prototype_run_user_created_idx" ON "prototype_run" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "material" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "sources" text NOT NULL,
  "text" text NOT NULL,
  "source_count" integer NOT NULL,
  "chars" integer NOT NULL,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL
);
CREATE INDEX IF NOT EXISTS "material_user_created_idx" ON "material" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "concept_map" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "source" text NOT NULL,
  "payload" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "pre_correct" integer NOT NULL DEFAULT 0,
  "pre_total" integer NOT NULL DEFAULT 0,
  "post_correct" integer NOT NULL DEFAULT 0,
  "post_total" integer NOT NULL DEFAULT 0,
  "mastery" integer NOT NULL DEFAULT 0,
  "lucky" integer NOT NULL DEFAULT 0,
  "misconception" integer NOT NULL DEFAULT 0,
  "unknown" integer NOT NULL DEFAULT 0,
  "map_attempts" integer NOT NULL DEFAULT 0,
  "map_score" real,
  "created_at" integer NOT NULL,
  "updated_at" integer NOT NULL,
  "completed_at" integer
);
CREATE INDEX IF NOT EXISTS "concept_map_user_created_idx" ON "concept_map" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "class" (
  "id" text PRIMARY KEY NOT NULL,
  "lecturer_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "join_code" text NOT NULL UNIQUE,
  "created_at" integer NOT NULL
);

CREATE TABLE IF NOT EXISTS "class_member" (
  "class_id" text NOT NULL REFERENCES "class"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "joined_at" integer NOT NULL,
  PRIMARY KEY ("class_id", "user_id")
);
`;

/** Minimal surface of a `bun:sqlite` handle, so tests can pass their own. */
type SqliteLike = { exec(sql: string): unknown };

export function migrate(sqlite: SqliteLike): void {
	// WAL lets the dashboard read while a sign-in writes; foreign_keys is off by
	// default in SQLite and the cascade from user -> session/lesson_run needs it.
	sqlite.exec("PRAGMA journal_mode = WAL");
	sqlite.exec("PRAGMA foreign_keys = ON");
	sqlite.exec(DDL);

	// Added after the first release: a map built from stored material records which one. SQLite has
	// no `ADD COLUMN IF NOT EXISTS`, so an existing database raises a duplicate-column error that we
	// swallow; a fresh one takes the column here.
	try {
		sqlite.exec('ALTER TABLE "concept_map" ADD COLUMN "material_id" text');
	} catch {
		// already present
	}

	// Added with the failure report: an existing database has the table but not the two columns.
	// SQLite has no `ADD COLUMN IF NOT EXISTS`; a duplicate-column error means it is already there.
	try {
		sqlite.exec('ALTER TABLE "prototype_run" ADD COLUMN "failure_count" integer DEFAULT 0 NOT NULL');
	} catch {
		// already present
	}
	try {
		sqlite.exec('ALTER TABLE "prototype_run" ADD COLUMN "failures" text');
	} catch {
		// already present
	}
}

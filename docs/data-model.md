# Data model

**Implemented today (SQLite):** the four Better Auth tables and one table of our own,
`lesson_run`. Everything below "Target model" is still design for L2 — no code, no
migration. The interim schema is `apps/api/src/lib/db/schema.ts` and the DDL that runs at
boot is `apps/api/src/lib/db/migrate.ts`; `apps/api/tests/db.test.ts` fails when the two
drift.

## Implemented: `apps/api/src/lib/db/`

SQLite through Drizzle (`sqlite-core`), one file at `DATABASE_PATH` (default
`./.data/bingung.db`, `:memory:` when `NODE_ENV=test`). **Interim, not the final model:** a
single writer, no connection pool, no replicas. Postgres arrives with L2, when a class
writes in bursts and more than one API process may run.

### Auth tables (Better Auth's own model)

Better Auth's Drizzle adapter addresses the model fields directly, so these keep
camelCase columns and `text` timestamps — do not "tidy" them to snake_case.

| Table | Columns |
|---|---|
| `user` | `id` (pk), `name`, `email` (unique), `emailVerified` (bool), `image`, `role` (`student` \| `lecturer`, default `student`), `createdAt`, `updatedAt` |
| `session` | `id` (pk), `userId` (fk → `user`, cascade), `token` (unique), `expiresAt`, `ipAddress`, `userAgent`, `createdAt`, `updatedAt`; index on `userId` |
| `account` | `id` (pk), `userId` (fk, cascade), `accountId`, `providerId`, `password`, timestamps; index on `userId` |
| `verification` | `id` (pk), `identifier`, `value`, `expiresAt`, timestamps; index on `identifier` |

`role` is enforced by `databaseHooks.user.create.before` in `apps/api/src/lib/auth.ts`
(`INVALID_ROLE` → 400, no row), not by `additionalFields` alone.

### `lesson_run` — one finished L1 session

Ours, so snake_case and integer-ms timestamps.

| Column | Meaning |
|---|---|
| `id` | autoincrement pk |
| `user_id` | fk → `user`, cascade |
| `client_run_id` | the browser's id for the run; **unique with `user_id`** |
| `topic` | the session's distinct item topics, joined with `", "` |
| `prompt_version` | which extraction prompt produced the map |
| `pre_correct`, `pre_total` | pre-test score |
| `post_correct`, `post_total` | post-test score |
| `mastery`, `lucky`, `misconception`, `unknown` | the four post-test cells (`correct`+`confident`, `correct`+`unsure`, wrong+`confident`, wrong+`unsure`) |
| `map_attempts`, `map_score` | attempts made, latest similarity score (`0..1`, nullable) |
| `started_at`, `finished_at`, `created_at` | integer ms |

Rules the table already enforces:

1. `(user_id, client_run_id)` is unique → posting the same run twice is a no-op, so a
   dashboard reload cannot double count.
2. Every request is scoped to `user.id`; there is no route that reads across accounts.
3. The API rejects an internally inconsistent body (`cells == total`,
   `mastery + lucky == correct`, `correct <= total`), so a stored row cannot disagree with
   itself.
4. **Granularity limit:** one row is one session, with aggregate cells. A wrong answer
   cannot be attributed to a single topic inside it, which is why the dashboard groups by
   the run's topic *set*.

## Target model (L2 — design only, nothing implemented)

Postgres once L2 needs concurrent writers. Entities and rules below are unchanged from the
original design.

## Entities

**User** — L1: lightweight account / pseudonym, no personal data required. L2: lecturer account.
`id, handle (pseudonym), role (student|lecturer), createdAt`

**Class** (L2) — `id, lecturerId, name, joinCode, term, createdAt`
`joinCode` is short and class-scoped, not a global session code.

**Material** — one uploaded file or one recording attached to a session (or a class in L2).
`id, sourceType (file|recording|pasted_text), storageRef, transcript, uploadedBy, createdAt`
Recordings are deleted once the map is generated. Store `deletedAt` explicitly so privacy claims are checkable.

**ReferenceMap** — the AI-drafted map. **Frozen after generation** — never auto-regenerated.
`id, materialId, status (ai_draft|lecturer_approved), frozenAt, modelUsed, promptVersion, classId?`
`status = lecturer_approved` → becomes the *goal map* for L2 sessions.

**Concept** — a node in a map. `id, mapId, label, aliases[], createdAt`
Labels are editable by students; `aliases` records the original AI label so edits stay auditable.

**Proposition** — an edge between concepts. `id, mapId, fromConceptId, toConceptId, verb, createdAt`
A relation is one directed triple `(from, verb, to)`. Matching for scoring is on the normalised triple.

**Kit** — the shuffled set of concepts + propositions handed to the student (M4).
`id, mapId, conceptIds[], propositionIds[]` (generated once, stored so every student sees the same kit)

**Session** — one run of M5–M10. Today this is `lesson_run` (aggregates only); L2 needs the
per-answer rows below.
`id, userId, mapId, classId?, state (pre_test|study|map_1|feedback|map_n|post_test|done), startedAt, finishedAt`

**TestItem** — an MC question. `id, mapId, phase (pre|post), topic, stem, options[], misconceptionTags`

**Option** — `id, itemId, text, isCorrect, misconceptionId?` — every wrong option carries a misconception.

**TestAnswer** — `id, sessionId, itemId, optionId, confidence (confident|unsure), correct, createdAt`
`correct` is **derived from `optionId`**, not trusted from the client.

**MapAttempt** — one structure-check submission.
`id, sessionId, iteration, submittedPropositions[], confidence?, createdAt`
Scoring output (`Resolution`, `FeedbackItem`) is derived and stored separately so it can be recomputed without touching the raw attempt.

**Resolution** — per proposition comparison for an attempt.
`id, mapAttemptId, propositionKey, verdict (correct|missing|excessive)`

**FeedbackItem** — targeted feedback delivered after an attempt.
`id, sessionId, source (test|map), misconceptionId?, resolutionId?, body, shownAt`

**Misconception** — reusable catalogue entry. `id, topic, statement, explanation, createdAt`

**Result** — the final M11 artefact. `id, sessionId, preScore, postScore, mapScoreIter1, mapScoreIterN, resolvedMisconceptionIds[], persistingMisconceptionIds[], computedAt`
Store the numbers — never recompute them at render time from stale data.

## Rules the schema must enforce

1. `ReferenceMap` is immutable after `frozenAt` — structure edits are rejected at the API layer, labels only.
2. `TestAnswer.correct` and every score are server-derived. The client never sends a score.
3. Every `Result` number is traceable to rows (`TestAnswer` / `Resolution`). No number rendered without a backing query.
4. Recordings and personal data are deletion-scoped to a semester.

## Deliberately undecided

- Whether `Session` can exist without a `UserId` (fully anonymous L1) or always needs a pseudonym row. Today an account is required: the prototype stores the run locally and only the signed-in dashboard posts it.
- Whether confidence is stored on `MapAttempt` (open question 4) — schema allows it, product may not use it.
- Empty-map handling (open question 6): `MapAttempt` with zero propositions is currently legal; whether it scores 0 or is flagged `not_attempted` is undecided.

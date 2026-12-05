# API contract (implemented)

Routes live in `apps/api/src/routes/` — `prototype.ts` (extraction, scoring, reports),
`auth.ts` (Better Auth's own endpoints), `progress.ts` (the dashboard's data), plus
`auth-plugin.ts` (the `{ auth: true }` guard) — all mounted by `apps/api/src/index.ts`.
Every mutation validates its body with Elysia's `t` schema. The LLM drafts content; it
never produces a score. All scoring is deterministic code in `apps/api/src/lib/`
(`diagnosis.ts`, `items.ts`), so the same input always yields the same numbers.

## Extraction (session required) and scoring (open)

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| GET | `/api/health` | liveness + limits (container healthcheck; the web reads `limits`) + which LLM is bound | `?llm=probe` (optional) | `{ ok, llm{ configured, reachable, provider, model, baseUrl, reason, latencyMs }, limits }` — `configured` is the env alone and costs nothing; `reachable` is `null` unless `?llm=probe`, which spends one tiny model call. A missing or unreachable model never fails the route (`ok` stays `true`) |
| POST | `/api/extract` | material → draft map + kit | `{ sources[] }` (or the old `{ transcript }`) | `{ draft, map\|null, kit\|null, problems[], model, promptVersion, durationMs, sessionId\|null, material{ sources, attachedChars, workingChars, truncated } }` |
| POST | `/api/items` | material → 5 pre/post item pairs | `{ sources[], concepts?[] }` (or the old `{ transcript }`) | `{ items\|null, problems[], model, promptVersion, durationMs, disclaimer, sessionId\|null, material{…} }` |
| POST | `/api/score/test` | score one form (`pre` or `post`) | `{ items, form, answers[{ itemId, optionId, confidence }] }` | `{ form, items[], correct, total, mastery, lucky, misconception, unknown, disclaimer, basis }` |
| POST | `/api/diagnose` | goal map vs learner map | `{ goalMap, learnerMap }` | `{ items[], correct, missing, excessive, score, totalGoalPropositions, totalLearnerPropositions, basis, disclaimer }` |
| POST | `/api/report` | "report a wrong map" | `{ kind, detail?, context? }` | `{ id }` — one JSONL line in `REPORT_PATH` |

`/api/extract`, `/api/topics`, `/api/build`, `/api/runs`, `/api/items` and the paid ingest routes
(`/api/ingest/pdf`, `/image`, `/transcribe`) can spend a model call, so all of them require a session and
go through one spending gate (`lib/llm-gate.ts`):

- `401 { error }` without a session. The message names the way out: the offline demo on the
  same screen needs no account.
- `503 { error }` when `LLM_API_KEY` is unset. No budget is consumed — the key is checked
  before the counter.
- `429 { error }` with a `Retry-After` header (seconds) when a cap is reached: a draft of this
  account already in flight (`LLM_USER_CONCURRENCY`, 2) or the server busy (`LLM_GLOBAL_CONCURRENCY`, 4),
  more than `LLM_PER_MINUTE_LIMIT` (4) in a minute, the client address over `LLM_IP_DAILY_LIMIT` (40) or the
  server over `LLM_GLOBAL_DAILY_LIMIT` (100) for the UTC day, or the account over its `LLM_DAILY_LIMIT`
  (default 20). The account counter increments *before* the upstream call, so a call that times out is still
  billed; the message names the limit and the 00:00 UTC reset. On the routes that accept an `uploadId` the
  gate runs **before** the upload is read, because reading it is itself a vision or speech call.

`sessionId` is the stored copy of what the route just issued (`lesson_session`, keyed by
`(user_id, fingerprint)`). It is additive — a caller that ignores it behaves as before.


## Accounts — `/api/auth/*` (Better Auth 1.7)

The whole surface is Better Auth's: the handler is registered on an explicit wildcard per
method (`apps/api/src/routes/auth.ts`), so `/api/auth/<anything>` reaches Better Auth and
not the static catch-all. Config lives in `apps/api/src/lib/auth.ts`.

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| POST | `/api/auth/sign-up/email` | create an account and sign in | `{ name, email, password, role?: "student" \| "lecturer" }` | `{ token, user }` + `Set-Cookie` |
| POST | `/api/auth/sign-in/email` | sign in | `{ email, password }` | `{ token, user }` + `Set-Cookie` |
| POST | `/api/auth/sign-out` | drop the session | — | `{ success: true }`, cookie cleared |
| POST | `/api/auth/change-password` | replace the password (session required) | `{ currentPassword, newPassword, revokeOtherSessions? }` | `{ token, user }` + `Set-Cookie` |
| POST | `/api/auth/request-password-reset` | create a one-hour reset token | `{ email, redirectTo }` | `{ status: true, message }` |
| GET | `/api/auth/reset-password/:token?callbackURL=…` | forward the token to the app | — | `302` to `callbackURL?token=…` or `?error=INVALID_TOKEN` |
| POST | `/api/auth/reset-password` | set a new password from a token | `{ newPassword, token }` | `{ status: true }` |
| POST | `/api/auth/delete-user` | delete the account and everything tied to it | `{ password }` | `{ success: true }` + cookie cleared |
| GET | `/api/auth/get-session` | current session | — | `{ session, user }` or `null` |
| GET | `/api/auth/ok` | handler liveness | — | `{ ok: true }` |

Rules:

- **Role is an enum, enforced server-side.** Omitted → `student`. Anything else →
  `400 { code: "INVALID_ROLE" }` and no row is written.
- **Password minimum is 8 characters.** A duplicate email answers ≥ 400 with
  `"… already exists"`; a wrong password on sign-in answers 401.
- **Session cookie** is Better Auth's (`httpOnly`, signed). There is no cookie cache: a
  revoked session stops working on the next request, not within a five-minute window.
  That is what makes "change the password, other devices are out" true rather than
  eventual.
- **`change-password`** verifies `currentPassword` (wrong → `400 { code: "INVALID_PASSWORD" }`)
  and, with `revokeOtherSessions: true`, deletes every other session and answers with a
  fresh `Set-Cookie` for the caller. A password reset always revokes every session.
- **Reset tokens are single-use and expire after one hour**
  (`resetPasswordTokenExpiresIn`), stored as a `verification` row
  `identifier = "reset-password:<token>"`, `value = <userId>`. A used or expired token
  answers `400 { code: "INVALID_TOKEN" }`. A too-short `newPassword` fails *before* the
  token is consumed, so a typo does not burn the link.
- **`request-password-reset` does not reveal whether an address has an account**: known
  and unknown emails get the identical `{ status: true, message }` body. `redirectTo` must
  be a trusted origin.
- **`delete-user` requires the password** (`user.deleteUser.enabled` is on; without the
  password Better Auth falls back to session freshness, which would make the button fail
  after 24 h). Wrong password → `400 { code: "INVALID_PASSWORD" }` and nothing is touched.
  On success the session rows go, the cookie is cleared, and every table that references
  `user` — `lesson_run`, `llm_usage`, `lesson_session`, `class`, `class_member` — drops its
  rows through `ON DELETE CASCADE` (`PRAGMA foreign_keys = ON` in `lib/db/migrate.ts`).
- **Nothing is emailed.** There is no mailer on this deployment, so `sendResetPassword`
  writes the link to the server log (`[auth] password reset link for <email>: <url>`); the
  `/forgot-password` page says so instead of promising an email. `emailVerified` stays
  `false`, and there is no OAuth.

## Progress — `/api/progress*` (session required)

Every route below answers `401 { "error": "unauthorized" }` without a valid session
cookie, and every query is scoped to the caller's `user.id`.

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| GET | `/api/progress` | dashboard overview | `?tzOffset=-420` (optional) | `{ runs[], totals{ mastery, lucky, misconception, unknown }, last\|null, weakTopics[], momentum }` |
| POST | `/api/progress/lesson` | store one finished run | see below | `{ id }` |
| DELETE | `/api/progress` | delete the caller's runs | — | `{ deleted }` |

`POST /api/progress/lesson` body:

```ts
{
  clientRunId: string,        // 1..120, stable per run
  topic: string,              // 1..200, the session's topic set
  promptVersion: string,      // 1..60
  pre:  { correct: int, total: int },                                  // 0..100
  post: { correct: int, total: int, mastery: int, lucky: int, misconception: int, unknown: int },
  mapAttempts: int,           // 0..99
  mapScore?: number | null,   // 0..1
  startedAt?: int | null,     // epoch ms
  finishedAt?: int | null,
}
```

- **Idempotent.** `(user_id, client_run_id)` is unique; a repeat post returns the existing
  `id` instead of inserting, so reloading the dashboard cannot double count.
- **Self-consistency is rejected, not stored.** The body must satisfy
  `mastery + lucky + misconception + unknown === post.total`,
  `mastery + lucky === post.correct`, and `correct <= total`; otherwise
  `400 { error }` naming the broken invariant.
- **`runs` is capped at 100**, newest first (`created_at desc, id desc`).
- **`weakTopics`** groups by the run's `topic` string and skips runs with no wrong cell —
  one row is a session with a topic *set*, so a wrong answer cannot be attributed to a
  single topic inside it.
- **`totals`** sums the four cells over the returned runs, in SQL-returned order.
- **`momentum`** is the dashboard's gamification, and it is derived, never stored:
  `{ streak: { current, longest, today }, week: { sessions, goal }, badges[] }`. Every badge is a
  boolean over the same `runs`, so no number on screen can be invented
  (`apps/api/src/lib/momentum.ts`):
  `first-session` (≥1 run), `streak-3` (longest run of consecutive days ≥3), `clean-sweep`
  (any run with `post.correct === post.total`), `calibrated` (any run with no lucky guess and no
  confident miss), `map-builder` (any run with `mapScore ≥ 0.8`). Each badge carries
  `earned`, `hint`, and `current`/`target` (capped at `target`). There is no points or XP score.
- **`DELETE /api/progress` is scoped to the caller.** It removes every `lesson_run` of the
  signed-in account and answers `{ deleted }` (a second call answers `{ deleted: 0 }`); the
  account, password and class memberships are untouched. Deleting the *account* is
  `POST /api/auth/delete-user`.
- **`tzOffset`** is `Date#getTimezoneOffset()` in minutes, i.e. minutes to add to local time to
  reach UTC: UTC+7 sends `-420`. Optional, clamped to `-840..840`, default `0` (UTC). Streaks are
  calendar facts, so the client supplies its offset; the server never guesses one. A day that is
  not over yet does not break a streak, and two runs on one day count as one day.

## Class — `/api/class*` (session required)

A class is a name and a join code; membership is a row in `class_member`. The only thing a
class returns is an **anonymous** aggregate of its members' finished runs.

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| GET | `/api/class` | the caller's own classes | — | `{ owned: [{ id, name, createdAt, members }], joined: [{ id, name, createdAt, members, lecturerName }] }` |
| POST | `/api/class` | create a class (lecturer only) | `{ name }` | `{ id, name, joinCode, createdAt, members: 0 }` |
| POST | `/api/class/join` | join by code | `{ code }` | `{ id, name, alreadyJoined }` |
| GET | `/api/class/:id` | one class and its aggregate | — | see below |

- **Only a `lecturer` account creates.** A student's `POST /api/class` is `403`. The name is
  trimmed and must be 2..80 characters (`400` otherwise).
- **The server generates the code, never the client.** Six characters from a 32-symbol
  alphabet with no `I`/`O`/`0`/`1` (so a code read off a slide cannot be mistyped); a
  collision is redrawn, and five failures answer `503`. `join_code` is `unique`.
- **Joining is case- and space-insensitive and idempotent.** `" 29lcpj "` joins the class
  whose code is `29LCPJ`; a second join answers `{ alreadyJoined: true }` and does **not**
  move `joined_at`, so the run floor stays where it was. An unknown code is `404`, and the
  owner joining their own class is `400`.
- **A non-member cannot tell a class from a missing one.** Both answer the same
  `404 { "error": "Class not found." }`. `GET /api/class` lists only the caller's rows, so
  there is no way to enumerate classes.
- **`GET /api/class/:id` shape:**

```ts
{
  id, name, createdAt,
  role: "owner" | "member",
  joinCode: string | null,   // null for a member
  members: number,           // every membership row
  contributors: number,      // members with at least one counted run
  threshold: 5,
  aggregate: null | {
    runs, students,
    preCorrect, preTotal, postCorrect, postTotal,
    mastery, lucky, misconception, unknown,
    topics: [{ topic, students, runs, misconception, unknown }],
    hiddenTopics: number,
  },
}
```

- **Only runs recorded on or after `joined_at` count**, matched per member
  (`lesson_run.created_at >= class_member.joined_at`). A session finished before joining was
  not done as part of the class. The lecturer's own runs never count: they are not a member.
- **Below five contributors `aggregate` is `null`.** No sum, no mean, no partial bucket is
  returned — a mean over four people is a description of those four people. The response
  still carries `contributors` and `threshold` so the page can say how many are missing.
- **Every topic bucket has the same floor.** A topic contributed by fewer than five students
  is omitted from `topics` and counted in `hiddenTopics`; the client says how many were
  hidden and never averages them.
- **The owner and a member see the same aggregate.** The only difference is `joinCode` and
  `role`; no route returns a per-student row.

## Rules the routes enforce

- **Correctness is server-derived.** `/api/score/test` rejects an answer that does not belong to the form;
  the client never sends a verdict. When the caller is signed in and the item set matches one this server
  issued, the *stored* copy is scored, so an edited payload cannot rescore itself. `basis` says which copy
  decided the result: `server_items` or `client_items`.
- **A wrong answer can name its misconception.** Every distractor without `correct: true` must carry
  `misconception` and `explanation`; `/api/items` returns `problems[]` and `items: null` when the draft breaks
  that contract.
- **Parallel forms.** Each item carries `pre` and `post` forms with the same misconception set and different
  wording; identical stems are rejected by the validator.
- **Timeouts and limits.** Upstream LLM calls abort after `LLM_TIMEOUT_MS` (default 90 s, answered as 504).
  Transcripts are capped at `MAX_TRANSCRIPT_CHARS` (default 60 000 — a 30-minute lecture).
- **CORS is not wildcard.** Localhost on any port plus any origin listed in `WEB_ORIGIN`. Better Auth
  separately trusts `WEB_ORIGIN` plus the localhost dev origins.
- **Results carry their basis.** `/api/score/test` returns `basis: "server_items" | "client_items"` and
  `/api/diagnose` returns `basis: "server_map" | "client_map"`, plus a `disclaimer` string. The `server_*`
  values mean a signed-in caller's own issued copy decided the numbers; the `client_*` values mean the
  payload did, which is what the signed-out offline demo gets. The UI renders the returned disclaimer
  instead of hardcoding it, so an L2 `lecturer_approved` basis cannot silently keep the AI label.
- **A learner's rows are theirs.** No route returns another account's row; `/api/progress` and
  `/api/progress/lesson` are the only endpoints that touch `lesson_run` under the session's `user.id`, and
  `lesson_session` is read and written under the same rule. The one place a route reads across accounts is
  `/api/class/:id`, and it can only ever return sums over at least five members — never a per-student row,
  never a bucket below the floor.
- **Scoring and diagnosis stay open.** `/api/score/test`, `/api/diagnose` and `/api/report` need no session —
  the `/app` prototype must score its shipped fixture while signed out and offline. Only the two routes that
  spend a model call (`/api/extract`, `/api/items`) require an account, and only those are metered; see
  `docs/status.md`.

## Maps, materials and ingest (added 2026-12-01 — these were live but undocumented)

All three groups require a session, and every `/:id` route returns `404` for a row owned by another
account rather than `403`, so an id never confirms that someone else's row exists.

| Route | Purpose |
|---|---|
| `GET /api/maps` | the caller's saved concept maps |
| `POST /api/maps` | save a map plus its item set (`body.items` must all be valid test items) |
| `GET /api/maps/:id` | one owned map |
| `PATCH /api/maps/:id` | edit it (labels only, per the L1 edit rule) |
| `DELETE /api/maps/:id` | delete it and its concepts |
| `POST /api/materials` | store one or more sources (`body.sources`) joined in order, with provenance |
| `GET /api/materials` | the caller's stored material |
| `GET /api/materials/:id` | one owned material |
| `DELETE /api/materials/:id` | delete one owned material |
| `POST /api/ingest/transcribe` | audio → transcript (`?language=` or `auto`). Accepts the phone-recorder containers too (`.amr`, `.3gp`, `.aac`, `.opus`) and falls back to the file extension when the browser sends no type |
| `POST /api/ingest/pdf` | PDF → text. The reply names every page's provenance (`source: "text-layer" \| "vision" \| "empty"`, `imagePages`), and `imagesRead` / `imagesSkipped` count the pictures found inside text pages |
| `POST /api/ingest/image` | PNG/JPEG/WebP/GIF → text, one vision call. The bytes decide the format; HEIC and AVIF are refused with the way to convert |
| `POST /api/ingest/office` | `.docx` / `.pptx` → text, **no model call** (the package's own XML is read). Replies `format`, `pageCount` (slides), `pictures` (counted, not read), `truncated`. A picture-only deck is a 422 that says to export it to PDF |
| `GET /api/ingest/limits` | the size/duration caps and accepted formats this deployment allows (`audio`, `pdf`, `image`, `office`, `providers`) |
| `POST /api/uploads` | multipart `file` (plus `language` for audio) → `{ id, kind, label, bytes, expiresInMs }`. Stores the bytes and reads nothing: no parse, no model call, and no `text` in the reply. The kind is what the bytes are, so a misnamed export still lands in the right reader. A type this server cannot read is refused here (415) before anything is stored |
| `DELETE /api/uploads/:id` | drop an attachment the learner took back. `404` for an id owned by another account; files also expire after a day |

**Deferred reading (`uploadId`).** A source in `POST /api/topics`, `POST /api/build`, `POST /api/runs`
and `POST /api/extract` may be `{ kind, label, uploadId }` instead of `{ kind, label, text }`. The server
reads that file at the start of the request — the same `ingest/extract.ts` path `/api/ingest/*` uses —
and reports it in `trace` before any model event, so the run says which pages came from the text layer,
which a vision model read, and how many pictures it read. A read that fails stops the request with the
reader's own sentence (422 for an unreadable file, 503 when no vision provider is configured). The
topic gate and the build share one in-memory extraction per id, so a deck is read once, not twice.

`POST /api/materials` accepts the same source kinds as the drafting routes: `audio`, `pdf`, `text`,
`image`, `docx`, `pptx` (one list, `lib/sources.ts`; an unknown kind is refused rather than stored).

Two routes added with the topic gate and the single build request (2026-12-01):

| Route | Purpose |
|---|---|
| `POST /api/topics` | material → did the learner attach one subject or several? Runs **before** an expensive build and never blocks one: an unreadable reply falls back to "one subject". A reply with no distant/unrelated pair is reported as **one topic** (the model's sections of one lecture are not a choice), so `mixed: false` and the UI never asks. Only a provider failure (bad key, outage) is reported, because that would stop the build anyway. Metered. |
| `POST /api/build` | material → the map **and** its five question pairs in one request. `/api/extract` and `/api/items` stay: the eval scores a map alone, and regenerating only the questions must not pay for another full build. Metered. |

### The process trace on `/api/build` and `/api/topics`

Both replies carry `trace: TraceEvent[]` (and `/api/build` a `buildId`): the same events the server writes to
`.traces/<buildId>.jsonl`, returned to the caller that sent the material so the prototype can show what the
harness did. Events are `build.start`, `attempt.start`, `stage.start` / `stage.reply` / `stage.error` (one per
model call: `concepts`, `reconcile` (then `reconcile 2`… for each evidence-loop turn, and `reconcile finish` when the budget forced the answer), `relations`, `items n-m`, `topics`), `tool.call` / `tool.result` (web search, page fetch,
transcription, vision page — `tool.result` carries `summary` and, when there is a payload, `detail` with
what the tool actually returned), `guard` (deterministic checks that dropped something), `rubric` (what blocked an
attempt), `rewrite` (terminology corrections applied or rejected) and `build.end`. Prompts are truncated to 2 000
characters and replies to 20 000 (a whole relation reply), and both are redacted; `stage.reply.replyChars` is the
length the model actually sent. The trace never leaves the request that produced it and
`TRACE=off` stops the file, not the reply. The trace is additive: a client that ignores it behaves as before.

### The workbench: stored runs (added 2026-12-02)

**Local-only, no session.** `/app` is a test harness, not a product surface: the server that serves it is a local
process (`NODE_ENV !== "production"`, or `PROTOTYPE=on`), and a deployed build answers `404` for the page and for
these routes. Because there is no second person on the machine, the routes need no account and are not
account-scoped: the list is every stored run and `/:id` opens any of them. A signed-in local call is still stored
against its account; a signed-out one is stored against the fixed `local-workbench` row.

A run's **failure report** is derived from its trace when it is stored: every `tool.result` with `ok: false`
(a page that could not be read, a search that failed) and every `stage.error` (a model call that threw),
with the URL or query that failed and the reason. `POST /api/runs` writes `failureCount` and the list beside
the counts, so a page nobody could read is visible before anyone opens the trace — it is a result of the
build, not an exception that vanished.

| Route | Purpose |
|---|---|
| `POST /api/runs` | material → the same build `/api/build` performs, **stored**: the map, the kit, the question pairs, the problems, the material and the process trace. No session, but metered like every other paid route (`lib/llm-gate.ts`): a workbench build charges the local identity's daily budget, so the bill is bounded even when the workbench is opened on a server with `PROTOTYPE=on`. A failed build stores a row with `status: "error"` and the reason, so a failure is findable too. A build that finished with failed tool calls or a model stage that threw keeps those in the same row: see the failure report below. The reply is the whole run. |
| `GET /api/runs` | every run on the machine, newest first: id, time, status, model, prompt version, attempts, durations, counts, **failure count**, source labels. No outputs, no trace, no material text. |
| `GET /api/runs/:id` | one run with its outputs, material text, **failure report** (`failureDetail`) and trace. 404 for an id that is not stored. |

Ingest and the LLM routes are the metered ones; see the daily cap in `docs/status.md`.

## Not implemented

`/api/materi`, `/api/materi/transkrip` (audio), `/api/draft/label`, `/api/draft/freeze`, `/api/kit`, `/api/sesi`,
`/api/jawaban`, `/api/peta`, `/api/hasil`, and every `/api/kelas*` route from the old draft (`/api/class*` is a
different, smaller thing: create, join, and an anonymous aggregate). There is no route
that lists or resumes a stored `lesson_session`: the map and item set are reachable only through the reply that
issued them, so "pick up this lesson on another device" is not implemented. A finished run is still posted once,
by `/dashboard`. Class material, an approved goal map per class, a class session, and normalized gain are L2 and
unbuilt.

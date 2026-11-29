# API contract (implemented)

Routes live in `apps/api/src/routes/` — `prototype.ts` (extraction, scoring, reports),
`auth.ts` (Better Auth's own endpoints), `progress.ts` (the dashboard's data), plus
`auth-plugin.ts` (the `{ auth: true }` guard) — all mounted by `apps/api/src/index.ts`.
Every mutation validates its body with Elysia's `t` schema. The LLM drafts content; it
never produces a score. All scoring is deterministic code in `apps/api/src/lib/`
(`diagnosis.ts`, `items.ts`), so the same input always yields the same numbers.

## Extraction and scoring (no account required)

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| GET | `/api/health` | liveness + limits (container healthcheck; the web reads `limits`) | — | `{ ok, limits }` |
| POST | `/api/extract` | transcript → draft map + kit | `{ transcript }` | `{ draft, map\|null, kit\|null, problems[], model, promptVersion, durationMs }` |
| POST | `/api/items` | transcript → 5 pre/post item pairs | `{ transcript, concepts?[] }` | `{ items\|null, problems[], model, promptVersion, durationMs, disclaimer }` |
| POST | `/api/score/test` | score one form (`pre` or `post`) | `{ items, form, answers[{ itemId, optionId, confidence }] }` | `{ form, items[], correct, total, mastery, lucky, misconception, unknown, disclaimer, basis }` |
| POST | `/api/diagnose` | goal map vs learner map | `{ goalMap, learnerMap }` | `{ items[], correct, missing, excessive, score, totalGoalPropositions, totalLearnerPropositions, basis, disclaimer }` |
| POST | `/api/report` | "report a wrong map" | `{ kind, detail?, context? }` | `{ id }` — one JSONL line in `REPORT_PATH` |

## Accounts — `/api/auth/*` (Better Auth 1.7)

The whole surface is Better Auth's: the handler is registered on an explicit wildcard per
method (`apps/api/src/routes/auth.ts`), so `/api/auth/<anything>` reaches Better Auth and
not the static catch-all. Config lives in `apps/api/src/lib/auth.ts`.

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| POST | `/api/auth/sign-up/email` | create an account and sign in | `{ name, email, password, role?: "student" \| "lecturer" }` | `{ token, user }` + `Set-Cookie` |
| POST | `/api/auth/sign-in/email` | sign in | `{ email, password }` | `{ token, user }` + `Set-Cookie` |
| POST | `/api/auth/sign-out` | drop the session | — | `{ success: true }`, cookie cleared |
| GET | `/api/auth/get-session` | current session | — | `{ session, user }` or `null` |
| GET | `/api/auth/ok` | handler liveness | — | `{ ok: true }` |

Rules:

- **Role is an enum, enforced server-side.** Omitted → `student`. Anything else →
  `400 { code: "INVALID_ROLE" }` and no row is written.
- **Password minimum is 8 characters.** A duplicate email answers ≥ 400 with
  `"… already exists"`; a wrong password on sign-in answers 401.
- **Session cookie** is Better Auth's (`httpOnly`, signed) with a 5-minute cookie cache, so
  a sign-out takes effect within that window.
- **No email verification, no password reset, no OAuth.** `emailVerified` stays `false`;
  nothing is ever mailed.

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
- **`tzOffset`** is `Date#getTimezoneOffset()` in minutes, i.e. minutes to add to local time to
  reach UTC: UTC+7 sends `-420`. Optional, clamped to `-840..840`, default `0` (UTC). Streaks are
  calendar facts, so the client supplies its offset; the server never guesses one. A day that is
  not over yet does not break a streak, and two runs on one day count as one day.

## Rules the routes enforce

- **Correctness is server-derived.** `/api/score/test` reads `correct` from the item payload it was given and
  rejects an answer that does not belong to the form; the client never sends a verdict.
- **A wrong answer can name its misconception.** Every distractor without `correct: true` must carry
  `misconception` and `explanation`; `/api/items` returns `problems[]` and `items: null` when the draft breaks
  that contract.
- **Parallel forms.** Each item carries `pre` and `post` forms with the same misconception set and different
  wording; identical stems are rejected by the validator.
- **Timeouts and limits.** Upstream LLM calls abort after `LLM_TIMEOUT_MS` (default 90 s, answered as 504).
  Transcripts are capped at `MAX_TRANSCRIPT_CHARS` (default 60 000 — a 30-minute lecture).
- **CORS is not wildcard.** Localhost on any port plus any origin listed in `WEB_ORIGIN`. Better Auth
  separately trusts `WEB_ORIGIN` plus the localhost dev origins.
- **Scores carry their basis.** Both scoring routes return `basis: "ai_reference"` and a `disclaimer` string;
  the UI renders the returned disclaimer instead of hardcoding it, so an L2 `lecturer_approved` basis cannot
  silently keep the AI label.
- **A learner's rows are theirs.** No route reads across accounts; `/api/progress` and `/api/progress/lesson`
  are the only endpoints that touch `lesson_run`, and both filter on the session's `user.id`.
- **Extraction and scoring stay open.** `/api/extract`, `/api/items`, `/api/score/test`, `/api/diagnose` and
  `/api/report` need no session — the `/app` prototype must run signed out and offline. They are also
  unauthenticated and not rate-limited; see `docs/status.md`.

## Not implemented

`/api/materi`, `/api/materi/transkrip` (audio), `/api/draft/label`, `/api/draft/freeze`, `/api/kit`, `/api/sesi`,
`/api/jawaban`, `/api/peta`, `/api/hasil`, and every `/api/kelas*` route from the old draft. An unfinished run
still lives in the browser; only a finished run is posted, once, by `/dashboard`. Class aggregates and sharing
are L2.

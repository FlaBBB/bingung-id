# API contract (implemented)

Routes live in `apps/api/src/routes/prototype.ts` (mounted by `apps/api/src/index.ts`). Every mutation validates its
body with Elysia's `t` schema. The LLM drafts content; it never produces a score. All scoring is deterministic code in
`apps/api/src/lib/` (`diagnosis.ts`, `items.ts`), so the same input always yields the same numbers.

| Method | Route | Purpose | Input | Output |
|---|---|---|---|---|
| GET | `/api/health` | liveness + limits (container healthcheck; the web reads `limits`) | — | `{ ok, limits }` |
| POST | `/api/extract` | transcript → draft map + kit | `{ transcript }` | `{ draft, map\|null, kit\|null, problems[], model, promptVersion, durationMs }` |
| POST | `/api/items` | transcript → 5 pre/post item pairs | `{ transcript, concepts?[] }` | `{ items\|null, problems[], model, promptVersion, durationMs, disclaimer }` |
| POST | `/api/score/test` | score one form (`pre` or `post`) | `{ items, form, answers[{ itemId, optionId, confidence }] }` | `{ form, items[], correct, total, mastery, lucky, misconception, unknown, disclaimer, basis }` |
| POST | `/api/diagnose` | goal map vs learner map | `{ goalMap, learnerMap }` | `{ items[], correct, missing, excessive, score, totalGoalPropositions, totalLearnerPropositions, basis, disclaimer }` |
| POST | `/api/report` | "report a wrong map" | `{ kind, detail?, context? }` | `{ id }` — one JSONL line in `REPORT_PATH` |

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
- **CORS is not wildcard.** Localhost on any port plus any origin listed in `WEB_ORIGIN`.
- **Scores carry their basis.** Both scoring routes return `basis: "ai_reference"` and a `disclaimer` string;
  the UI renders the returned disclaimer instead of hardcoding it, so an L2 `lecturer_approved` basis cannot
  silently keep the AI label.
- **No endpoint returns another student's answers.** There are no accounts yet; class aggregates are L2.

## Not implemented

`/api/materi`, `/api/materi/transkrip` (audio), `/api/draft/label`, `/api/draft/freeze`, `/api/kit`, `/api/sesi`,
`/api/jawaban`, `/api/peta`, `/api/hasil`, and every `/api/kelas*` route from the old draft. Session state lives in
the browser; L1 has no persistence on the server beyond the report sink.

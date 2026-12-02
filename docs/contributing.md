# Contribution tracks

Read [WORKFLOW.md](../WORKFLOW.md) first — it is the team agreement. This file only says **who owns
which lane** and **where the shared surface is**.

Two independent tracks, one shared core flow. Build them in parallel; they only meet at the shared
surface below.

> **This file goes stale faster than the code.** The paths below were verified against the tree on
> 2026-12-01. If a path here does not exist, the path is wrong, not the code — fix this file in the same
> PR rather than creating the directory to match it.

## Track A — L1 Core flow (student-facing)

Owner: _TBD_
Scope: `docs/scope-l1.md`. Steps M1–M14, no lecturer grading.
Touches:

- `apps/web/src/app/**` — the prototype workbench (`/app`: run list, new run, one run's outputs and process).
  Its `components/` still holds the old learner screens (source → board → test → result); nothing routes to them
  from `/app` any more, so do not treat them as live behaviour.
- `apps/web/src/routes/` — the account surfaces (`/dashboard`, `/settings`, `/classes`) and the learner flow at
  `/maps`, with `apps/web/src/components/maps/` (`BoardCanvas.tsx`) and the test UI it uses.
- `apps/api/src/routes/prototype.ts`, `apps/api/src/routes/maps.ts`, `apps/api/src/routes/materials.ts`,
  `apps/api/src/routes/ingest.ts`.
- `apps/api/src/lib/prompt.ts`, `apps/api/src/lib/quality.ts`, `apps/api/src/lib/items.ts` — prompt and
  rubric code. **Bump the prompt version; never edit a prompt in place.**

## Track B — L2 Class (lecturer-facing)

Owner: _TBD_
Scope: class creation, join code, material upload, review & approve, session opening, anonymous topic map.
Touches:

- `apps/api/src/routes/class.ts`, `apps/api/src/routes/progress.ts`.
- The lecturer surfaces under `apps/web/src/routes/` (`/classes`, the class view).

L2 must **not** modify the flow M5–M10. If it needs to, the change belongs in the shared core, agreed by
both tracks.

## Shared surface (agreed before merge)

| Surface | Path | Rule |
|---|---|---|
| Database schema | `apps/api/src/lib/db/schema.ts` **and** the hand-written idempotent DDL in `apps/api/src/lib/db/migrate.ts` | Change together or `tests/db.test.ts` fails. Both owners sign off. |
| Prompts | `apps/api/src/lib/prompt.ts` (`PROMPT_VERSION`), `apps/api/src/lib/items.ts` (`ITEMS_PROMPT_VERSION`) | Never edit in place; add a version. `ReferenceMap.promptVersion` records it. |
| Scoring & rubric | `apps/api/src/lib/quality.ts` and the deterministic score/diagnose paths | The LLM drafts, never scores. Tested in `apps/api/tests/quality.test.ts`. |
| LLM I/O | `apps/api/src/lib/llm.ts`, `apps/api/src/providers/` | Two HTTP clients already exist; reuse one, don't add a third. Deadlines are per call (90 s) plus a build cap (300 s). |
| UI primitives | `apps/web/src/components/ui/` | A change here changes every screen. |
| Contracts | `docs/api-contract.md`, `docs/data-model.md` | Add the route to the contract in the same PR. |

Note: `lib/scoring/` and `lib/ai/` were merged away — scoring lives in `lib/quality.ts` and the score
routes, prompts in `lib/prompt.ts` / `lib/items.ts`. Do not recreate the old directory layout.

## Review track (non-coding contribution)

Owner: Fikri
Traceable outputs, per the competition's rule that any member may be questioned:
- Design & UX critique of every screen before it is called done.
- QA: a written test pass for each core flow. The placeholder dirs `tests/unit/` and `tests/e2e/` hold
  only `.gitkeep`; real tests live in `apps/api/tests/` and beside the code in `apps/web/src/`. Put a
  manual QA pass in `docs/notes/` (see `2026-11-concept-map-quality-fikri.md` for the format).
- Validation plan and pilot-class coordination.
- Proposal + video copy, checked against `status.md` so nothing is claimed that isn't built.

## Merge convention

- Branch from `origin/main`: `feat/<area>-<thing>`, `fix/<area>-<thing>`, `docs/<topic>`, `chore/<thing>`.
- Squash-merge, then delete the branch. Never `backup/*`.
- `docs/status.md` row changes state in the same PR as the feature.
- No feature merges with a number in the UI that isn't backed by a query.

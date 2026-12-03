# Agent notes

You are working in a repo owned by **two developers**, both of whom drive you. Assume another agent
is editing another checkout of this repo **right now**. Read this file before your first tool call and
follow it; `WORKFLOW.md` is the human-facing version of the same rules.

Stack: Bun workspaces monorepo. `apps/api` is Elysia on Bun; `apps/web` is a SolidJS 1.9 SPA on Vite with Tailwind v4, serving the landing page at `/`, the build workbench at `/app` (`apps/web/src/app`, `@/…` imports), and the account surfaces plus the learner flow under `apps/web/src/routes/` (`/dashboard`, `/maps`, `/classes`). Prototype API routes live in `apps/api/src/routes/prototype.ts` (build, topics, stored runs, items); ingest is `apps/api/src/routes/ingest.ts`. Read `docs/agent-prd.md` before touching extraction or prompts. `docs/status.md` is the source of truth for what is built; `docs/data-model.md` and `docs/api-contract.md` are the contracts. See README "Tech stack" and "Getting started".

## 0. Start here, every task

1. `git status` — read it before you trust any earlier message, including your own summary. If the tree is dirty with work you did not do, **stop and say so**.
2. Confirm which directory you are in. Do **not** `cd` into another checkout, and never into a sibling
   `../bingung-*` directory. You see one developer's checkout; that is not the team's truth.
3. `bun run hooks` once per clone — it points `core.hooksPath` at the tracked `.githooks/`, which
   refuses a commit whose author or committer email is a placeholder (`@localhost`, `@*.local`,
   `@example.com`). `git clone` does not copy this setting. The identity is in the commit forever:
   a wrong one cannot be repaired without rewriting a branch two people share.
4. `git fetch origin && git switch -c <type>/<area>-<thing> origin/main`. Branch from `origin/main`, never
   from another feature branch and never from a stale local `main` (local `main` is currently many
   commits behind and is not a safe base).
5. Read the one or two files that actually decide the change before writing anything. Prefer `grep`/glob
   over guessing a path: `docs/contributing.md` and older plans name directories that **no longer exist**
   (`lib/scoring/`, `lib/ai/`, `routes/{sesi,hasil,peta}`).

## 1. Hard rules

- **Never commit to `main`.** Never `git push --force`, never `git rebase` a pushed branch, never
  `git reset --hard`, never `git clean -xfd`, never `git stash` work you did not create. Each of those has
  destroyed a teammate's uncommitted work elsewhere; ask the human instead.
- **Never create `backup/*` branches.** A merged PR is the backup.
- **Never `--no-verify` past the identity check.** A commit authored as `…@localhost` cannot be linked
  to GitHub, and the only repair is rewriting a branch two people share.
- **Scope the diff to the task.** If you find yourself touching 15+ files, stop and report a plan instead.
  One PR-sized outcome per branch.
- **Never delete or "tidy" a file you cannot prove is dead.** Kebab-case `.gitkeep` dirs, `preview.html`,
  `test-transcripts/` and `apps/web/public/media/*` are deliberate.
- **Never edit a prompt in place.** Bump `PROMPT_VERSION` (`apps/api/src/lib/prompt.ts`) or
  `ITEMS_PROMPT_VERSION` (`apps/api/src/lib/items.ts`). An in-place edit makes past and future scores
  incomparable.
- **Never write a number to the UI that is not computed from a stored row.** STACK 2026 disqualifies
  fabricated evidence. Anything simulated carries a `SampleTag`.
- **`apps/web/src/app/**` is the prototype bundle.** It must not import the auth client: the workbench calls the
  API with same-origin `fetch` and the session cookie, and the account surfaces own the auth client. Do not
  "unify" it with the dashboard. Since 2026-12-02 `/app` is a **build workbench over stored runs**
  (`POST/GET /api/runs`, table `prototype_run`); the five-screen learner flow lives at `/maps` in
  `apps/web/src/routes/`, not in the bundle. The dashboard is still the only writer of `lesson_run`.
- **Schema changes are negotiated.** `apps/api/src/lib/db/schema.ts` plus the hand-written idempotent DDL
  in `apps/api/src/lib/db/migrate.ts` must change together — `tests/db.test.ts` fails on drift. Flag it to
  the human first.
- **Never add a lockfile other than `bun.lock`.** No npm/pnpm/yarn. Use `bun install` / `bun run <script>`.
- **Never commit secrets or local state.** `.env.local`, `.data/`, `.traces/`, `.reports/`, `.storage/`,
  `eval-results/`, `node_modules/`, `dist/` are ignored. Do not add anything that looks like a credential,
  a runtime trace, a downloaded page, or a local cache.

## 2. Before you say "done"

Run the gate and paste the real result — not a description of it:

```bash
bun run lint && bun run typecheck && bun run test && bun run build
```

All four pass on a clean clone today (280 API + 68 web tests). **Lint trap:** `eslint .` walks the
directory, not git. Local caches such as `.buncache/`, `.buntmp/`, `.shots/` (hidden from git by
`.git/info/exclude`, so invisible in `git status`) produce thousands of third-party lint errors while CI
stays green. Those are **not** yours to fix: do not touch them, do not add per-file ignores, do not
"fix" the errors. If lint explodes with errors inside a cache dir, report it.

Then:

- Update `docs/status.md` in the **same** commit when you flip a 🟢/🟡/🔴 row. Legend: 🟢 built & verified · 🟡 partial / mock · 🔴 not started · ⚪ out of scope. Only mark 🟢 for something you actually ran.
- Add a **Decision log** row (date, decision, why) whenever you made a choice the other developer might
  undo: a workaround, a version pin, a dependency, a new field, a deliberate trade-off.
- Add the route to `docs/api-contract.md` when you add or change an endpoint. Drift is constant here:
  `/api/build` and `/api/topics` were live and undocumented within a day of being written.
- Write the commit subject in Conventional Commits with a scope: `feat(maps): …`, `fix(api): …`,
  `docs(ingest): …`. The body explains **why**, in full sentences.
- Report your diff honestly. If a test fails, say which one and what the output was.

## 3. Conventions that are easy to get wrong

- Frontend is Solid, not React: no props destructuring, `class` not `className`, `<For>`/`<Show>` for
  lists/conditions, kebab-case style keys. Icons: per-icon imports `lucide-solid/icons/<name>`.
- Animations use the vanilla `motion` API through the primitives in
  `apps/web/src/components/landing/motion/` (Reveal, SplitTitle, Enter, flip, …). Anything that loops or
  changes markup must respect reduced motion. Several files already import `motion` directly and skip
  that check — do not add another; fix it if you are in the file anyway.
- Tailwind v4 dev quirk: classes in `.tsx` files created after `vite` started may be missing until the dev
  server restarts. Restart Vite before you change CSS to chase an unstyled element.
- The LLM drafts; it never scores. `/api/score/test` and `/api/diagnose` are deterministic.
- A prototype run keeps its own process: the trace events and the failure report stored with it
  (`prototype_run.trace` / `failures`). A failed tool call belongs in that report, not only in a log line —
  see `lib/prototype-runs.ts`.
- Env parsing belongs in `apps/api/src/providers/registry.ts`, not scattered through routes — the registry
  says so, but several `process.env` reads live elsewhere and one constant is copy-pasted across
  `routes/maps.ts` and `routes/prototype.ts`. Do not add a third copy; do not refactor it unasked.
- Two HTTP clients already exist (`providers/http.ts` and `postWithCapacityRetry` in `lib/llm.ts`) with
  their own retry/deadline logic. Reuse one; do not write a third.

## 4. When you are unsure

Ask the human one short, concrete question and stop. Do not pick between two architectural options by
yourself in a repo two people share — that decision has to be written down, and only they can approve it.
If you must proceed, say in your final message exactly what you chose and what you left undecided.

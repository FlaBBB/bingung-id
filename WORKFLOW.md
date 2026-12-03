# How we work together

Two developers, both working by driving an AI agent. This file says how we avoid stepping on each
other. It is written for **us**; the rules an agent must follow live in [AGENTS.md](./AGENTS.md).

Read this once. When something here feels wrong, change it in a PR — that is cheaper than a
`backup/pre-rebase-…` branch that nobody remembers.

---

## 1. The one rule

> **Nobody edits `main` directly. Nobody works in a directory the other person can see.**

Everything else in this document follows from those two lines. The failure mode that has cost us the
most time is not bad code: it is two agents writing different versions of the same file into the same
working tree, and a human then untangling it by hand.

---

## 2. One checkout per developer

We already hit this: this checkout contains worktrees from earlier experiments (`.buncache`,
`.buntmp`, `.shots`, `.tmpwork`, `.vite-auth` are in `.git/info/exclude` — local only, hidden from
`git status`). A cache directory in the repo root silently poured **10,006 lint errors** into
`bun run lint`, and CI was green the whole time because CI checks out clean. We spent that afternoon
suspecting the wrong file.

**Each developer owns one directory. Never point your agent at the other person's checkout.**

```
~/bingung-id-<yourname>/     # your working copy; your agent's cwd
```

Rules:

- Start the agent in **your** directory, and only that directory.
- A "clean checkout" is not a debugging step you can improvise — `git clean -xfd` in a shared tree
  deletes the other person's `node_modules`, `.env.local` and database. Never suggest it, never run it.
- If a file must be ignored locally, put it in `.git/info/exclude`. Never in `.gitignore`, unless the
  whole team should ignore it.
- `git status` must be the first thing your agent runs and the thing you read before believing
  anything else it says.
- **Run `bun run hooks` once per clone.** It points `core.hooksPath` at the tracked `.githooks/`,
  which refuses a commit whose author or committer email is a placeholder (`@localhost`, `@*.local`,
  `@example.com`). `git clone` does not copy that setting, so it is one command per checkout. The bug
  it catches is real: this repository committed as `flab@localhost` for a week, and 89 commits — 45
  already on `main` — cannot be linked to a GitHub account now without rewriting a shared branch.

---

## 3. Branches and PRs

| Rule | Why |
|---|---|
| `main` is the only long-lived branch. It must always pass the gate. | Deployed on every push (`.github/workflows/deploy.yml`). |
| One branch per *outcome*, not per session. `feat/<area>-<thing>`, `fix/<area>-<thing>`, `docs/<topic>`, `chore/<thing>`. | `feat/auth-concept-maps` carried 3 PRs (#3, #4, #5) and kept growing after each merge. |
| Branch from **`origin/main`**, freshly fetched. Never from another feature branch. | Branch-from-branch is how `feat/integrate-prototype` ended up 25 commits behind and 19 ahead. |
| Merge **daily**, not at the end. A branch older than ~2 days is a red flag. | Small diffs merge; big diffs conflict. |
| **Squash-merge**, then *delete the branch on GitHub*. | One commit per outcome; keeps `git log` readable and stops a merged branch being reopened. |
| Never rebase or force-push a branch the other person is reviewing. | It invalidates their review and their agent's context. |
| **No `backup/*` branches.** A merged PR *is* the backup. | Four exist today and none of them will ever be read. |

### What a PR must contain

1. **One sentence** saying what changes for the user, and what does not.
2. **The gate, run locally** — see §4. Paste the result if anything is unusual.
3. **A `docs/status.md` row update in the same PR** if the change flips a 🟢/🟡/🔴.
4. **A `docs/status.md` Decision-log row** if you made a choice the other person might undo — a
   workaround, a version pin, a new dependency, a schema field.
5. **No number in the UI that isn't computed from a stored row** (README ground rules).

A PR that cannot be described in one sentence is two PRs.

---

## 4. The gate

CI runs it on every PR, and it is the same thing a clean clone runs:

```bash
bun install --frozen-lockfile
bun run lint && bun run typecheck && bun run test && bun run build
```

Run the same four before you open the PR. They all pass today (280 API + 68 web tests), so anything
red is yours.

Two traps, both of which have already bitten us:

- **Lint finds files you can't see.** `eslint .` walks the directory, not git. If it reports thousands
  of errors in `.buncache/`, `node_modules/`, `.shots/` and so on, your checkout has junk the CI clone
  does not. Do not "fix" them and do not add them to the ignore list one by one. Move them out, or add
  the directory to `.git/info/exclude` **and** to `eslint.config.js` `ignores` if it is genuinely a
  project-wide cache.
- **The dev server must be restarted after adding a `.tsx` file.** Tailwind v4 misses new files'
  classes until Vite restarts. If a screen looks unstyled and every class looks right, restart Vite
  before you change the CSS.

---

## 5. Who owns what

Two people, one codebase, so ownership means *"ask before you restructure it"*, not *"you may not
touch it"*.

We already have lanes in [docs/contributing.md](./docs/contributing.md). Use them, and fix them if
they are stale — they currently describe `apps/api/src/lib/scoring/`, `apps/api/src/lib/ai/` and
`apps/web/src/routes/{sesi,hasil,peta}`, and **none of those directories exist**.

**The shared surface — negotiate before touching:**

| Surface | Path | Why it hurts |
|---|---|---|
| Database schema | `apps/api/src/lib/db/schema.ts` + the hand-written DDL run at boot | `tests/db.test.ts` fails on drift; a wrong column reaches production data |
| Prompts | `apps/api/src/lib/prompt.ts`, `apps/api/src/lib/items.ts` | **Never edit a prompt in place. Bump `PROMPT_VERSION` / `ITEMS_PROMPT_VERSION`.** A silent change makes old vs new scores incomparable |
| Scoring | wherever the four-cell classification and map score live | Deterministic; the LLM must never score |
| LLM I/O | `apps/api/src/lib/llm.ts`, `apps/api/src/providers/` | There are already two HTTP clients (`providers/http.ts` and `postWithCapacityRetry` in `llm.ts`). Adding a third is how we lose a deadline |
| UI primitives | `apps/web/src/components/ui/` | Changing one changes every screen |
| Contracts | `docs/api-contract.md`, `docs/data-model.md` | every live route is listed today (checked 2026-12-02); add yours in the same commit, or the next reader assumes it is not built |

`apps/web/src/app/**` is the **prototype bundle**, and since 2026-12-02 it is a build workbench over stored
runs (`POST/GET /api/runs`) rather than the five-screen learner flow. It must not import the auth client: it talks
to the API with same-origin `fetch` and the session cookie. The learner flow is `/maps` in `apps/web/src/routes/`.
Say so to your agent explicitly — agents love to "unify" it with the dashboard.

---

## 6. What "done" means

A change is done when all six are true:

- [ ] The gate passes locally and on the PR.
- [ ] `docs/status.md` reflects reality — 🟢 only for something you actually ran, not something that compiles.
- [ ] Anything not built is **labelled as not built in the UI**, not hidden.
- [ ] A test covers the behaviour, or the PR says why not.
- [ ] The PR description is one sentence.
- [ ] The branch is deleted.

The `status.md` legend is the contract: 🟢 built & verified · 🟡 partial / mock · 🔴 not started ·
⚪ out of scope. It currently claims "280 API + 68 web tests"; that figure moves every day, so re-run the
suite rather than trusting either number.
That is the kind of drift that makes the whole document untrustworthy, so update it as you go.

---

## 7. When two agents disagree

This will happen: both agents are confident, both produced a plan, and neither has read the other's.
Escalate on **evidence**, not on eloquence.

1. **Stop.** Do not let either agent keep editing. Two agents editing one file is the failure case.
2. **Ask for the diff and the command output**, not the summary. A summary is an opinion; `git diff`
   and a failing test are facts.
3. **Prefer the version that keeps the gate green and the doc true.** Between two working options,
   pick the smaller diff.
4. **Write the outcome into the Decision log** in `docs/status.md` with today's date and *why*. The
   next agent reads the repo, not your chat. An undocumented decision gets re-litigated tomorrow.
5. If you still disagree after that, the person whose lane it is wins. It is a competition with a
   deadline, not a standards committee.

---

## 8. Before you hand the agent the keyboard

A short checklist, because most of our lost time came from prompts, not from code:

- Say **which directory** to work in, and that it is your checkout.
- Say **"read `AGENTS.md` first"** — it is the file that makes the agent follow §3–§6.
- State the **outcome**, and the **files you believe are involved**.
- Say what **not** to touch: `main`, `docs/agent-prd.md`'s invariants, the `/app` workbench bundle,
  `bun.lock`.
- Ask for **one PR-sized change**. If the agent proposes 15 files, split it.
- After the agent is done: **read `git status` and `git diff --stat` yourself** before you trust the
  description. That is the whole of review for most commits.

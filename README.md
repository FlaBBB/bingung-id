# bingung.id

> Topic-level diagnostic tests that show *where* a student's programming understanding breaks down — and *why*.

Submission prototype for **STACK 2026 — GDGoC ITB** (Case 1: Smarter Campus and Learning).
Team: **Paguyuban Lara Ati** — Naufal Ardian, Aqsa Herry Prastyo, Fikri Muhammad Abdillah, Haikal Maghsin.

---

## Status (honest, per milestone)

| Layer | Scope | Status |
|---|---|---|
| **Prototype** | build workbench at `/app` (**local-only**, no account): stored runs, their outputs (reference map, pre/post question pairs) and the process that produced them | 🟢 see `docs/status.md` |
| **L1 — Core flow** | text → AI map + items → confidence-rated pre-test → rebuild → feedback → post-test → personal result | 🟡 runs end to end at `/maps` (live drafting needs `LLM_API_KEY` and a signed-in account) |
| **Accounts + dashboard** | email/password sign-up for `student`/`lecturer`, finished runs stored per account, progress overview at `/dashboard` | 🟢 built and browser-verified; password change and reset (the link goes to the server log — no mailer), no verification email |
| **L2 — Class** | class + join code → lecturer approves map/items → class topic map | 🟡 class creation, join code and an anonymous aggregate at `/classes`; material upload, map approval and a class session are not built — see `docs/scope-l2.md` |
| **L3 — Expansion** | practice mode, peer suggestions, cross-session history | ⚪ out of scope |

The prototype at `/app` is a **build workbench**, not a learner walkthrough. It is served only by a local process
(a deployed build answers `404`) and asks for no account: start a run or open any run already stored on that machine —
every run, not one account's — and each one keeps what went in (sources and the working character count), what came
out (reference map, kit, five pre-test/post-test pairs with the correct option and each distractor's misconception)
and the process that produced it (every stage, tool call, rewrite and failure), opened in the trajectory panel that
belongs to that run. The learner flow itself lives on the account side at
`/maps` — map, pre-test, board, post-test, result — so the prototype can be read without playing the student.

The learner flow works end to end at `/maps`: the map and kit are generated → five pre-test items with a confidence
rating → rebuild the map on a pannable canvas where every part is already placed → the server reports matched /
missing / excessive → parallel post-test → a result that separates resolved misconceptions from persisting ones.
The landing page is at `/`.
Sign up at `/sign-up`, sign in at `/sign-in`; `/dashboard` shows the runs stored against your account, and every
number there comes from `GET /api/progress` — no placeholders. It also keeps a streak, a weekly goal and five
badges, all derived from those same stored runs (no points, no XP). A lecturer can create a class at `/classes` and a
student can join it with the code; the class view is an anonymous aggregate of its members' finished sessions, and it
stays empty until five students have contributed.
What does **not** work: label editing, class material or a class-run session. Audio transcription and PDF reading
work only when a provider key is configured (`ASR_*` / `DOC_*`, or `MISTRAL_API_KEY`); without one the ingest route
answers with a sentence instead of a transcript. The old five-screen flow inside `/app` is no longer routed — its
components remain in the tree, the learner surface is `/maps`.
`docs/status.md` is the authority — do not describe anything as working that isn't listed there.
Before changing extraction, prompts, or ingestion, read `docs/agent-prd.md`: it is the harness contract
(no user-facing model failures, deterministic repair before model repair, bounded loop, labelled fallback).

---

## What the product does (one paragraph)

A lecturer's explanation becomes a concept map via an LLM. That same map is used twice: once as study material,
once as a diagnostic instrument. Students reassemble the map from a kit of parts; the system compares their map
against the reference and flags *missing* and *excessive* propositions. Multiple-choice items are scored with a
per-answer confidence rating, so every answer falls into one of four cells — and only one of them
(**wrong + confident**) is treated as a misconception. AI never grades students; it only drafts.

Full flow, metrics and risk table: `docs/plan.md`.

---

## Repository layout

```
bingung-id/                  # Bun workspaces monorepo
├── apps/
│   ├── api/                 # @bingung/api — Elysia on Bun
│   │   ├── src/
│   │   │   ├── index.ts     # app: mounts route groups + static web (exports type App for Eden)
│   │   │   ├── web.ts       # serves apps/web/dist with SPA fallback
│   │   │   ├── routes/
│   │   │   │   ├── prototype.ts  # health, build, topics, runs (workbench), extract, items, score/test, diagnose, report
│   │   │   │   ├── auth.ts       # Better Auth's endpoints under /api/auth/*
│   │   │   │   ├── auth-plugin.ts # the { auth: true } session guard other groups `.use()`
│   │   │   │   └── progress.ts   # /api/progress — the dashboard's only data source
│   │   │   ├── lib/         # kit, diagnosis, draft, items, llm, prompt, quality, research (evidence loop), trace (process trace), web (search + fetch), prototype-runs (stored runs), auth
│   │   │   │   ├── db/           # Drizzle schema, boot-time DDL, connection (SQLite)
│   │   │   │   └── integrations/ # ASR, storage — not wired yet
│   │   │   └── types/
│   │   └── tests/           # bun test (kit, draft, items, limits, model-envelope parsing, db, auth, progress)
│   └── web/                 # @bingung/web — SolidJS 1.9 + Vite + Tailwind v4
│       ├── index.html       # meta/OG tags (SPA)
│       ├── preview.html     # dev-only single-section preview of the landing (?only=<Section>)
│       ├── public/          # icon.svg, og-image.png, brand/, media/ (video + interview photos)
│       └── src/
│           ├── main.tsx     # picks the entry from the URL: /app → prototype, /sign-in|/sign-up|/dashboard → dashboard, else landing
│           ├── landing.tsx, App.tsx, styles.css
│           ├── components/landing/  # landing sections, motion primitives, content.ts
│           ├── components/ui/       # shadcn-style primitives for the dashboard (button, card, sheet, …)
│           ├── components/layout/   # AuthLayout, DashboardShell, PrototypeLink
│           ├── lib/         # cn, auth-client (Better Auth), progress (typed /api/progress calls)
│           ├── routes/      # App.tsx router + sign-in/sign-up/dashboard screens
│           └── app/         # the prototype (`@/…` imports): App.tsx workbench shell,
│                            # components/workbench/ (run list, new run, run detail, trace), components/ (legacy
│                            # learner screens), lib/ (+ *.test.ts), fixtures/ (unrouted offline demos), styles.css
├── docs/                    # plan, scope, data model, API contract, harness PRD, status — read these first
├── scripts/
│   ├── gen-fixture.ts       # regenerates apps/web/src/app/fixtures/*.ts offline demos
│   ├── eval-maps.ts         # live map-quality eval (needs LLM_API_KEY)
│   ├── test-scenarios.sh    # manual smoke scenarios against a running dev server
│   └── fixtures/            # demo-source.json (OOP), big-o-source.json (YouTube course)
├── test-transcripts/        # lecture transcripts used by the eval and smoke tests
├── tests/{unit,e2e}/
├── deploy/                  # VPS: deploy.sh (forced-command target), docker-compose.prod.yml
└── .github/workflows/       # CI (lint, typecheck, build) + deploy on push to main
```

Empty directories carry a `.gitkeep`. Delete it when you add the first real file.

---

## Tech stack

| Layer | Choice |
|---|---|
| Runtime / package manager | Bun (version pinned in root `package.json` `packageManager`) |
| Backend | Elysia (`apps/api`). When the web app adopts typed calls, add `@elysiajs/eden` and use Eden Treaty with `import type { App } from "@bingung/api"` |
| Frontend | SolidJS 1.9 SPA on Vite (`apps/web`): landing at `/`, workbench at `/app`, account/dashboard and the learner flow at `/maps`, `/dashboard` |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite`; landing theme in `apps/web/src/styles.css`, prototype theme (adapted from [kitbuild-cf](https://github.com/elianiva/kitbuild-cf), MIT — see `NOTICE`) in `apps/web/src/app/styles.css` |
| Animation | `motion` (vanilla API) wrapped in small Solid primitives in `apps/web/src/components/landing/motion/` |
| Map UI | learner board (`apps/web/src/app/components/ConceptBoard.tsx`) and read-only reference map (`apps/web/src/app/components/ReferenceMap.tsx`), both laid out with dagre |
| DB | **SQLite** (`bun:sqlite`) + Drizzle ORM `sqlite-core`; one file at `DATABASE_PATH` (default `./.data/bingung.db`), DDL run at boot |
| Auth | **Better Auth 1.7** — email + password, `student`/`lecturer` role, sessions in the same SQLite file |
| LLM | InferHub (OpenAI-compatible), model `cb/deepseek-v4.1-flash`; JSON calls cap their reasoning allowance and walk an effort ladder (configured → `low` → no reasoning) — **draft only** |
| ASR / PDF | `POST /api/ingest/transcribe` (Mistral Voxtral) and `POST /api/ingest/pdf` (text layer, vision for scanned pages); both need a provider key and are metered |

In production one Bun process (`apps/api/dist/server.js`) serves `/api/*` and the built web app, and owns the SQLite
file on a Docker volume. Postgres arrives with L2 (`docs/data-model.md`).

---

## Getting started

```bash
bun install
bun run hooks        # once per clone: refuse a commit with a placeholder identity (see WORKFLOW.md §2)
cp .env.example .env.local   # fill LLM_API_KEY to draft live; without it a build answers with a sentence
bun run dev          # Elysia on :3000 (watch) + Vite on :5173, which proxies /api to Elysia
bun run lint && bun run typecheck && bun run test && bun run build   # what CI runs (+ tests)
bun run start        # serve the production build on :3000
```

Open http://localhost:5173 (landing) and http://localhost:5173/app for the build workbench — it is local-only and
needs no account, and it lists every run stored on the machine. http://localhost:5173/sign-up makes an account for
the product side: http://localhost:5173/dashboard, `/maps` and `/classes`.
Working on one landing section? `http://localhost:5173/preview.html?only=Demo` renders just that file.

**Accounts and storage need nothing extra in development.** The SQLite file is created on first boot at
`./.data/bingung.db` (gitignored; override with `DATABASE_PATH`, `:memory:` under `NODE_ENV=test`), and Better Auth
uses a built-in development secret outside production. These variables matter in production:

| Variable | Purpose |
|---|---|
| `DATABASE_PATH` | where the SQLite file lives; must be on the volume (the image sets `/app/.data/bingung.db`) |
| `BETTER_AUTH_SECRET` | signs session cookies; **the server refuses to boot in production without it** (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | public origin the cookie is issued for (empty → `http://localhost:$PORT`) |
| `WEB_ORIGIN` | extra origins allowed to call `/api/auth/*`, comma separated; localhost is always allowed |
| `PROTOTYPE` | `on`/`off`; overrides the rule that serves `/app` unless `NODE_ENV=production` |

To reset all accounts and stored runs in development, stop the server and delete `.data/`.

**No API key?** A build answers with a sentence instead of a map; the workbench still lists the runs already stored
on the machine. The old offline demos (OOP inheritance, the Big O course) still exist as fixtures under
`apps/web/src/app/fixtures/`, but nothing routes to them any more — they belonged to the learner flow that moved to
`/maps`.

Other scripts:

```bash
bun run fixture     # regenerate the offline demos after editing scripts/fixtures/*.json
bun run eval:maps   # live map-quality eval over test-transcripts/ (needs LLM_API_KEY)
```

---

## Deployment

`.github/workflows/deploy.yml` runs on every push and pull request against **either `main` or `dev`**:

1. **check** (all branches): `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build` — one step each, so the checks list names the gate that failed. The workflow sets fake `LLM_API_KEY` / `BETTER_AUTH_SECRET` / `NODE_ENV=test` for these steps: nothing in CI reads `.env.local`, and the tests that call a model stub their own HTTP client.
2. **deploy** (push to `main` only): build the Docker image `bingung-id:<sha>`, boot it once to prove `/api/health` answers, then `docker save | gzip | ssh … load` to the VPS, then `ssh … "up <sha>"`. Starting a deploy is never cancelled by a newer push (see `concurrency`); a superseded PR run is.

On the VPS (`~/bingung-id`), the CI key in `~/.ssh/authorized_keys` is bound to `deploy.sh` with a forced command, so it can only run `load` and `up <sha>`. `up` copies `deploy/docker-compose.prod.yml` out of the image, starts the container on `127.0.0.1:3110`, waits for the `/api/health` healthcheck, and rolls back to the previous tag if it fails. Caddy serves it at **https://bingung-id.noopal.my.id**.

- Repo secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER`.
- Runtime secrets go in `~/bingung-id/.env` on the VPS (read through `env_file`), never in the repo. `BETTER_AUTH_SECRET` is **required** there — the server throws at boot in production without it.
- **Turning on live drafting.** The LLM key is a runtime secret on the VPS, not a repo secret: CI never puts it in the image, so adding it to GitHub changes nothing. On the VPS, edit `~/bingung-id/.env` and add the four lines from `.env.example`:

  ```
  LLM_PROVIDER=openai-compatible        # the only adapter that serves chat; the default
  LLM_BASE_URL=https://api.mistral.ai/v1
  LLM_MODEL=deepseek-v4-1-flash-1017
  LLM_API_KEY=<the key>                 # MISTRAL_API_KEY is accepted as an alias
  ```

  Then `docker compose up -d` in `~/bingung-id`. `env_file` is read when the container is created, not when the app boots, so a restart is enough — no redeploy needed. On the VPS itself, `curl -s localhost:3110/api/health` shows `"llm":{"configured":true,...}`; add `?llm=probe` to spend one tiny call and see `"reachable":true`. From any machine, `curl -s https://bingung-id.noopal.my.id/api/health` says the same thing about `configured` (it never spends the key unless you ask for a probe).

  Until that key is in place every build route answers **503** and the UI falls back to the offline demo. `/api/health` names the missing variable in `llm.reason`, which is the fastest way to tell "no key here" from "the key was rejected".
- Spending caps, all with defaults and all env vars read at call time (`.env.example`): `LLM_DAILY_LIMIT` (per account, 20 per UTC day), `LLM_IP_DAILY_LIMIT` (per client address, 40), `LLM_GLOBAL_DAILY_LIMIT` (whole server, 100), `LLM_PER_MINUTE_LIMIT` (4 per account), `LLM_USER_CONCURRENCY` / `LLM_GLOBAL_CONCURRENCY` (2 / 4 in flight). They guard every route that can call a paid model (`apps/api/src/lib/llm-gate.ts`).
- Optional knobs, all off when unset: `WEB_SEARCH_PROVIDERS` / `WEB_FETCH` (outside evidence in the terminology stage; Keenable is keyless, a self-hosted SearXNG can be named with `SEARXNG_ENDPOINT`), `RECONCILE_LOOP` (the search/read loop), `ASR_*` (audio ingest; falls back to the chat key). One switch defaults **on**: chat calls to `api.mistral.ai` carry `metadata.call_source=vibe_code` so a Vibe-minted key bills the Vibe allowance instead of the workspace API budget; `MISTRAL_VIBE_BILLING=off` restores API-budget billing for an ordinary pay-as-you-go key (see `.env.example`).
- "Report a wrong map" lines go to the `reports` volume (`/app/.reports/reports.jsonl`).
- Accounts and stored runs live in the `db` volume (`/app/.data/bingung.db`, `DATABASE_PATH`). Back it up by copying that file; deleting it deletes every account. One SQLite file means one API process — do not scale the container to two replicas.
- `deploy/deploy.sh` is not updated by CI. After changing it, copy it by hand: `scp deploy/deploy.sh nopal:bingung-id/deploy.sh`.

---

## Ground rules for contributors

- **Read [WORKFLOW.md](./WORKFLOW.md) before your first commit** — one checkout per developer, branch from
  `origin/main`, squash-merge, delete the branch. Agents must read [AGENTS.md](./AGENTS.md), which carries
  the same rules in executable form. Ownership lanes are in `docs/contributing.md`.
- The gate is `bun run lint && bun run typecheck && bun run test && bun run build`; CI runs it on every PR.
- **Every number shown in the UI must trace to a stored record.** No invented percentages, no fake
  "87% of students agree" copy.
- Anything simulated, mocked, or not-yet-built is **labelled as such in the UI** — STACK 2026 disqualifies
  fabricated evidence.
- In L1 the reference map is AI-generated and unverified, so scores say *"similarity to AI reference"*, never
  "correct/incorrect", and the map shows the API's "reference map not verified by a lecturer" disclaimer.
- Students can edit **labels only**, never the structure of the reference map.
- Normalized gain is **L2 only**. L1 reports the map-score delta iteration 1 → n instead.
- The LLM drafts. It never scores: `/api/score/test` and `/api/diagnose` are deterministic.

---

## AI assistance disclosure

Required by the competition (`General Competition Rules`, AI Usage). Fill this in truthfully as the code is
written — do not pre-fill with tools we "might" use.

| Tool | Role | Scope |
|---|---|---|
| _TBD_ | _TBD_ | _TBD_ |

---

## Licence / attribution

Third-party libraries, datasets and APIs used must be listed here with their licence before submission.

The Big O offline demo's transcript is adapted from **“Pengenalan Big O Notation untuk Pemula”** by
**Programmer Zaman Now** (YouTube, <https://www.youtube.com/watch?v=Sk-R6PDwP-0>). The transcript is
condensed from the video's auto-captions; the concept map and five test items were written by the team
for this prototype. See `NOTICE`.

References: Hirashima et al. (2015) Kit-Build; Khudhur et al. (2023); Hake (1998); Tew & Guzdial (2011) FCS1 — full list in `docs/references.md`.

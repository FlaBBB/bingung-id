# bingung.id

> Topic-level diagnostic tests that show *where* a student's programming understanding breaks down — and *why*.

Submission prototype for **STACK 2026 — GDGoC ITB** (Case 1: Smarter Campus and Learning).
Team: **Paguyuban Lara Ati** — Naufal Ardian, Aqsa Herry Prastyo, Fikri Muhammad Abdillah, Haikal Maghsin.

---

## Status (honest, per milestone)

| Layer | Scope | Status |
|---|---|---|
| **Prototype** | source → pre-test → board → post-test → result, five screens | 🟡 see `docs/status.md` |
| **L1 — Core flow** | text → AI map + items → confidence-rated pre-test → rebuild → feedback → post-test → personal result | 🟡 runs end to end at `/app` (live drafting needs `LLM_API_KEY`; open audit findings); ASR missing |
| **Accounts + dashboard** | email/password sign-up for `student`/`lecturer`, finished runs stored per account, progress overview at `/dashboard` | 🟢 built and browser-verified; password change and reset (the link goes to the server log — no mailer), no verification email |
| **L2 — Class** | class + join code → lecturer approves map/items → class topic map | 🟡 class creation, join code and an anonymous aggregate at `/classes`; material upload, map approval and a class session are not built — see `docs/scope-l2.md` |
| **L3 — Expansion** | practice mode, peer suggestions, cross-session history | ⚪ out of scope |

What works today, at `/app`: paste a lecture transcript (or load the offline demo) → the map and kit are generated →
five pre-test items with a confidence rating → rebuild the map on a pannable canvas where every part is already
placed → the server reports matched / missing / excessive → parallel post-test → a result that separates
resolved misconceptions from persisting ones. The landing page is at `/`.
Sign up at `/sign-up`, sign in at `/sign-in`; `/dashboard` shows the runs stored against your account, and every
number there comes from `GET /api/progress` — no placeholders. It also keeps a streak, a weekly goal and five
badges, all derived from those same stored runs (no points, no XP). A lecturer can create a class at `/classes` and a
student can join it with the code; the class view is an anonymous aggregate of its members' finished sessions, and it
stays empty until five students have contributed.
What does **not** work: audio transcription, label editing, class material or a class-run session, and an in-flight
session surviving a cleared browser (only a finished run is stored server-side).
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
│   │   │   │   ├── prototype.ts  # health, extract, items, score/test, diagnose, report
│   │   │   │   ├── auth.ts       # Better Auth's endpoints under /api/auth/*
│   │   │   │   ├── auth-plugin.ts # the { auth: true } session guard other groups `.use()`
│   │   │   │   └── progress.ts   # /api/progress — the dashboard's only data source
│   │   │   ├── lib/         # kit.ts, diagnosis.ts, draft.ts, items.ts, llm.ts, prompt.ts, limits.ts, guards.ts, types.ts, auth.ts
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
│           └── app/         # the prototype (`@/…` imports): App.tsx five-step shell, components/,
│                            # fixtures/ (generated offline demos), lib/ (+ *.test.ts, snapshot.ts), styles.css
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
| Frontend | SolidJS 1.9 SPA on Vite (`apps/web`): landing at `/`, prototype at `/app` |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite`; landing theme in `apps/web/src/styles.css`, prototype theme (adapted from [kitbuild-cf](https://github.com/elianiva/kitbuild-cf), MIT — see `NOTICE`) in `apps/web/src/app/styles.css` |
| Animation | `motion` (vanilla API) wrapped in small Solid primitives in `apps/web/src/components/landing/motion/` |
| Map UI | own board (`apps/web/src/app/components/ConceptBoard.tsx`) with dagre auto-layout |
| DB | **SQLite** (`bun:sqlite`) + Drizzle ORM `sqlite-core`; one file at `DATABASE_PATH` (default `./.data/bingung.db`), DDL run at boot |
| Auth | **Better Auth 1.7** — email + password, `student`/`lecturer` role, sessions in the same SQLite file |
| LLM | InferHub ([OI]-compatible), model `cb/deepseek-v4.1-flash`; JSON calls at low reasoning effort — **draft only** |
| ASR | not implemented; the UI says so |

In production one Bun process (`apps/api/dist/server.js`) serves `/api/*` and the built web app, and owns the SQLite
file on a Docker volume. Postgres arrives with L2 (`docs/data-model.md`).

---

## Getting started

```bash
bun install
cp .env.example .env.local   # fill LLM_API_KEY to draft live; without it /app runs the offline demos
bun run dev          # Elysia on :3000 (watch) + Vite on :5173, which proxies /api to Elysia
bun run lint && bun run typecheck && bun run test && bun run build   # what CI runs (+ tests)
bun run start        # serve the production build on :3000
```

Open http://localhost:5173 (landing), http://localhost:5173/app (prototype), or http://localhost:5173/sign-up to make
an account and land on http://localhost:5173/dashboard.
Working on one landing section? `http://localhost:5173/preview.html?only=Demo` renders just that file.

**Accounts and storage need nothing extra in development.** The SQLite file is created on first boot at
`./.data/bingung.db` (gitignored; override with `DATABASE_PATH`, `:memory:` under `NODE_ENV=test`), and Better Auth
uses a built-in development secret outside production. Four variables matter in production:

| Variable | Purpose |
|---|---|
| `DATABASE_PATH` | where the SQLite file lives; must be on the volume (the image sets `/app/.data/bingung.db`) |
| `BETTER_AUTH_SECRET` | signs session cookies; **the server refuses to boot in production without it** (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | public origin the cookie is issued for (empty → `http://localhost:$PORT`) |
| `WEB_ORIGIN` | extra origins allowed to call `/api/auth/*`, comma separated; localhost is always allowed |

To reset all accounts and stored runs in development, stop the server and delete `.data/`.

**No API key?** Step 01 of `/app` has two offline demos: **Load offline demo** (OOP inheritance) and **Load Big O
course** (transcript adapted from a YouTube course, credit shown on the screen). Each loads a stored extraction plus
a hand-written five-item set, labelled as such in the UI, so the whole flow runs with no network.

Other scripts:

```bash
bun run fixture     # regenerate the offline demos after editing scripts/fixtures/*.json
bun run eval:maps   # live map-quality eval over test-transcripts/ (needs LLM_API_KEY)
```

---

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`:

1. **check**: `bun run lint`, `bun run typecheck`, `bun run build` (also runs on PRs).
2. **deploy** (push to `main` only): build the Docker image `bingung-id:<sha>`, `docker save | gzip | ssh … load` to the VPS, then `ssh … "up <sha>"`.

On the VPS (`~/bingung-id`), the CI key in `~/.ssh/authorized_keys` is bound to `deploy.sh` with a forced command, so it can only run `load` and `up <sha>`. `up` copies `deploy/docker-compose.prod.yml` out of the image, starts the container on `127.0.0.1:3110`, waits for the `/api/health` healthcheck, and rolls back to the previous tag if it fails. Caddy serves it at **https://bingung-id.noopal.my.id**.

- Repo secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER`.
- Runtime secrets go in `~/bingung-id/.env` on the VPS (read through `env_file`), never in the repo. `LLM_API_KEY` there turns on live drafting at `/app`; leave it unset until the LLM routes are rate-limited (see the audit notes in the PR). `BETTER_AUTH_SECRET` is **required** there — the server throws at boot in production without it.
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

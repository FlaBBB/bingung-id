# bingung.id

> Topic-level diagnostic tests that show *where* a student's programming understanding breaks down — and *why*.

Submission prototype for **STACK 2026 — GDGoC ITB** (Case 1: Smarter Campus and Learning).
Team: **Paguyuban Lara Ati** — Naufal Ardian, Aqsa Herry Prastyo, Fikri Muhammad Abdillah, Haikal Maghsin.

---

## Status (honest, per milestone)

| Layer | Scope | Status |
|---|---|---|
| **L1 — Core flow (MVP)** | record/upload → AI draft map + questions → structure check → targeted feedback → post-test → personal result | 🔴 not started — scope frozen, see `docs/scope-l1.md` |
| **L2 — Class** | teacher creates class → join code → review & approve map/questions → class topic map | 🔴 not started — see `docs/scope-l2.md` |
| **L3 — Expansion** | practice mode, peer suggestion, cross-session history | ⚪ out of scope for now |

Nothing here is built yet. This repo currently contains **structure + plan + the landing page** (Solid SPA served by an Elysia server with `/api/health`, CI/CD) — see `docs/status.md`.
Do not describe any screen in this repo as "working" until it exists and is listed there.

---

## What the product does (one paragraph)

A lecturer's explanation (recording) or uploaded material becomes a concept map via an LLM. That same map is used twice: once as study material, once as a diagnostic instrument. Students reassemble the map from a kit of parts; the system compares their map against the reference and flags *missing* and *excessive* propositions. Combined with multiple-choice tests scored with a per-answer confidence rating, every answer falls into one of four cells — and only one of them (**wrong + confident**) is treated as a misconception. AI never grades students; it only drafts.

Full flow, metrics and risk table: `docs/plan.md`.

---

## Repository layout

```
bingung-id/                  # Bun workspaces monorepo
├── apps/
│   ├── api/                 # @bingung/api — Elysia on Bun
│   │   └── src/
│   │       ├── index.ts     # app: /api/* routes + static web (exports type App for Eden)
│   │       ├── web.ts       # serves apps/web/dist with SPA fallback
│   │       ├── routes/      # route groups — see docs/api-contract.md
│   │       ├── lib/
│   │       │   ├── scoring/      # map score, 4-cell classification, iter 1→2 delta
│   │       │   ├── kit/          # kit generation from reference map
│   │       │   ├── ai/           # LLM adapters (draft only — never scoring)
│   │       │   ├── db/           # Drizzle schema & queries (PostgreSQL)
│   │       │   ├── schema/       # request/response validators
│   │       │   └── integrations/ # ASR, storage
│   │       └── types/
│   └── web/                 # @bingung/web — SolidJS 1.9 + Vite + Tailwind v4
│       ├── index.html       # meta/OG tags (SPA)
│       ├── preview.html     # dev-only single-section preview (?only=<Section>)
│       ├── public/          # icon.svg, og-image.png, brand/, media/ (video + interview photos)
│       └── src/
│           ├── components/
│           │   ├── landing/ # landing page sections, motion primitives, content.ts
│           │   ├── peta/    # graph canvas, drag-drop kit, proposition diff
│           │   ├── kuis/    # MC question + confidence rating
│           │   ├── ui/      # primitives
│           │   └── layout/
│           └── routes/      # masuk, daftar (L1 accounts) · sesi, hasil, peta (L1) · kelas (L2)
├── docs/                    # plan, scope, data model, status — read these first
├── scripts/                 # seed, migration helpers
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
| Backend | Elysia (`apps/api`). When the web app makes its first API call, add `@elysiajs/eden` and use Eden Treaty with `import type { App } from "@bingung/api"` for end-to-end types |
| Frontend | SolidJS 1.9 SPA on Vite (`apps/web`) |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite`, configured in `apps/web/src/styles.css` (no `tailwind.config`) |
| Animation | `motion` (vanilla API) wrapped in small Solid primitives in `apps/web/src/components/landing/motion/` |
| DB | PostgreSQL + Drizzle ORM (not added yet) |
| Map UI | a Solid graph library (TBD) |
| LLM | Gemini or equivalent — **draft only** |
| ASR | Whisper or hosted ASR, with manual-text fallback |

In production one Bun process (`apps/api/dist/server.js`) serves `/api/*` and the built web app.

---

## Getting started

```bash
bun install
bun run dev          # Elysia on :3000 (watch) + Vite on :5173, which proxies /api to Elysia
bun run lint && bun run typecheck && bun run build   # same checks CI runs
bun run start        # serve the production build on :3000
```

Working on one landing section? `http://localhost:5173/preview.html?only=Demo` renders just that file.

`.env.example` lists the variables planned for later features; copy it to `.env.local` at the repo root (both apps read it). Nothing reads them yet.

---

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`:

1. **check**: `bun run lint`, `bun run typecheck`, `bun run build` (also runs on PRs).
2. **deploy** (push to `main` only): build the Docker image `bingung-id:<sha>`, `docker save | gzip | ssh … load` to the VPS, then `ssh … "up <sha>"`.

On the VPS (`~/bingung-id`), the CI key in `~/.ssh/authorized_keys` is bound to `deploy.sh` with a forced command, so it can only run `load` and `up <sha>`. `up` copies `deploy/docker-compose.prod.yml` out of the image, starts the container on `127.0.0.1:3110`, waits for the `/api/health` healthcheck, and rolls back to the previous tag if it fails. Caddy serves it at **https://bingung-id.noopal.my.id**.

- Repo secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER`.
- Runtime secrets go in `~/bingung-id/.env` on the VPS (read through `env_file`), never in the repo.
- `deploy/deploy.sh` is not updated by CI. After changing it, copy it by hand: `scp deploy/deploy.sh nopal:bingung-id/deploy.sh`.
- There is no database container yet. Add Postgres to `docker-compose.prod.yml` together with the Drizzle schema in `apps/api/src/lib/db/`.

---

## Ground rules for contributors

- **Every number shown in the UI must trace to a stored record.** No invented percentages, no fake "87% of students agree" copy.
- Anything simulated, mocked, or not-yet-built is **labelled as such in the UI** — STACK 2026 disqualifies fabricated evidence.
- In L1 the reference map is AI-generated and unverified, so scores say *"similarity to AI reference"*, never "correct/incorrect", and the map shows the banner *"reference map not verified by a lecturer"*.
- Students can edit **labels only**, never the structure of the reference map.
- Normalized gain is **L2 only**. L1 reports map-score delta iteration 1 → 2 instead.

---

## AI assistance disclosure

Required by the competition (`General Competition Rules`, AI Usage). Fill this in truthfully as the code is written — do not pre-fill with tools we "might" use.

| Tool | Role | Scope |
|---|---|---|
| _TBD_ | _TBD_ | _TBD_ |

---

## Licence / attribution

Third-party libraries, datasets and APIs used must be listed here with their licence before submission.

References: Hirashima et al. (2015) Kit-Build; Khudhur et al. (2023); Hake (1998); Tew & Guzdial (2011) FCS1 — full list in `docs/references.md`.

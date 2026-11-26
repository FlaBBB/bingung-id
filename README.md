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

Nothing here is built yet. This repo currently contains **structure + plan + an empty Next.js shell** (placeholder page, `/api/health`, CI/CD) — see `docs/status.md`.
Do not describe any screen in this repo as "working" until it exists and is listed there.

---

## What the product does (one paragraph)

A lecturer's explanation (recording) or uploaded material becomes a concept map via an LLM. That same map is used twice: once as study material, once as a diagnostic instrument. Students reassemble the map from a kit of parts; the system compares their map against the reference and flags *missing* and *excessive* propositions. Combined with multiple-choice tests scored with a per-answer confidence rating, every answer falls into one of four cells — and only one of them (**wrong + confident**) is treated as a misconception. AI never grades students; it only drafts.

Full flow, metrics and risk table: `docs/plan.md`.

---

## Repository layout

```
bingung-id/
├── docs/                    # plan, scope, data model, status — read these first
├── prisma/                  # schema.prisma (empty until data model is finalised)
├── src/
│   ├── app/
│   │   ├── (auth)/          # masuk/, daftar/ — L1 lightweight accounts
│   │   ├── (app)/
│   │   │   ├── sesi/        # M5–M10: pre-test → map → feedback → post-test
│   │   │   ├── hasil/       # M11: personal result
│   │   │   ├── kelas/       # L2 only: class, join code, lecturer dashboard
│   │   │   └── peta/        # reference map preview + label-only edit
│   │   └── api/             # route handlers — see docs/api-contract.md
│   ├── components/
│   │   ├── peta/            # graph canvas, drag-drop kit, proposition diff
│   │   ├── kuis/            # MC question + confidence rating
│   │   ├── ui/              # primitives
│   │   └── layout/
│   ├── lib/
│   │   ├── scoring/         # map score, 4-cell classification, iter 1→2 delta
│   │   ├── kit/             # kit generation from reference map
│   │   ├── ai/              # LLM adapters (draft only — never scoring)
│   │   ├── db/              # prisma client & queries
│   │   ├── schema/          # zod validators
│   │   └── integrations/    # ASR, storage
│   └── types/
├── public/{icons,mock}/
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
| Frontend | Next.js (App Router) + React |
| Styling | Tailwind CSS |
| DB | PostgreSQL + Prisma |
| Map UI | React Flow (or equivalent) |
| LLM | Gemini or equivalent — **draft only** |
| ASR | Whisper or hosted ASR, with manual-text fallback |

`output: "standalone"` is set in `next.config.ts` for the Docker image. Tailwind v4 is configured from `src/app/globals.css` (no `tailwind.config`).

---

## Getting started

```bash
pnpm install                   # pnpm version pinned in package.json "packageManager"
pnpm dev
pnpm lint && pnpm typecheck && pnpm build   # same checks CI runs
```

`.env.example` lists the variables planned for later features; the current shell reads none of them.

---

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`:

1. **check**: `pnpm lint`, `pnpm typecheck`, `pnpm build` (also runs on PRs).
2. **deploy** (push to `main` only): build the Docker image `bingung-id:<sha>`, `docker save | gzip | ssh … load` to the VPS, then `ssh … "up <sha>"`.

On the VPS (`~/bingung-id`), the CI key in `~/.ssh/authorized_keys` is bound to `deploy.sh` with a forced command, so it can only run `load` and `up <sha>`. `up` copies `deploy/docker-compose.prod.yml` out of the image, starts the container on `127.0.0.1:3110`, waits for the `/api/health` healthcheck, and rolls back to the previous tag if it fails. Caddy serves it at **https://bingung-id.noopal.my.id**.

- Repo secrets: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER`.
- Runtime secrets go in `~/bingung-id/.env` on the VPS (read through `env_file`), never in the repo.
- `deploy/deploy.sh` is not updated by CI. After changing it, copy it by hand: `scp deploy/deploy.sh nopal:bingung-id/deploy.sh`.
- There is no database container yet. Add Postgres to `docker-compose.prod.yml` together with `prisma/schema.prisma`.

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

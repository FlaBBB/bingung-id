# bingung.id

> Topic-level diagnostic tests that show *where* a student's programming understanding breaks down — and *why*.

Submission prototype for **STACK 2026 — GDGoC ITB** (Case 1: Smarter Campus and Learning).
Team: **Paguyuban Lara Ati** — Naufal Ardian, Aqsa Herry Prastyo, Fikri Muhammad Abdillah, Haikal Maghsin.

---

## Status (honest, per milestone)

| Layer | Scope | Status |
|---|---|---|
| **Prototype** | source → pre-test → board → post-test → result, five screens | 🟡 see `docs/status.md` |
| **L1 — Core flow** | text → AI map + items → confidence-rated pre-test → rebuild → feedback → post-test → personal result | 🟢 built and running live; ASR missing |
| **L2 — Class** | class + join code → lecturer approves map/items → class topic map | 🔴 not started — see `docs/scope-l2.md` |
| **L3 — Expansion** | practice mode, peer suggestions, cross-session history | ⚪ out of scope |

What works today: paste a lecture transcript (or load the offline demo) → the map and kit are generated → five
pre-test items with a confidence rating → rebuild the map on a pannable canvas where every part is already
placed → the server reports matched / missing / excessive → parallel post-test → a result that separates
resolved misconceptions from persisting ones.
What does **not** work: audio transcription, label editing, persistence beyond the browser, and every L2 feature.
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
bingung-id/
├── docs/                    # plan, scope, data model, API contract, harness PRD, status — read these first
├── server/                  # ElysiaJS API on Bun
│   ├── src/
│   │   ├── index.ts         # routes: health, extract, items, score/test, diagnose, report
│   │   └── lib/             # kit.ts, diagnosis.ts, items.ts, llm.ts, prompt.ts, guards.ts, types.ts
│   └── tests/               # bun test (kit, diagnosis, items, model-envelope parsing)
├── web/                     # SolidJS + Vite frontend
│   ├── src/
│   │   ├── App.tsx          # five-step shell + session timer
│   │   ├── components/      # SourceScreen, TestScreen, WorkspaceScreen, ConceptBoard, ResultScreen, ReportWrongMap
│   │   ├── fixtures/        # generated offline demo (do not edit by hand)
│   │   └── lib/             # store.ts (persisted signals), board.ts, edges.ts, layout.ts, result.ts, guards.ts
│   │                        # plus *.test.ts for the framework-free helpers (board, edges, result)
│   └── ...
├── scripts/
│   ├── dev.sh               # runs API + web together
│   ├── gen-fixture.ts       # regenerates both web/src/fixtures/*.ts offline demos
│   └── fixtures/            # demo-source.json (OOP), big-o-source.json (YouTube course)
├── prisma/                  # design only; no schema yet
└── package.json             # dev / build / test / typecheck / fixture
```

Empty directories carry a `.gitkeep`. Delete it when you add the first real file.

---

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | **Bun** |
| API | **ElysiaJS** (`server/`) |
| Frontend | **SolidJS + Vite** (`web/`) |
| Styling | **Tailwind v4** |
| DB | PostgreSQL + Prisma — **not wired**; L1 state is localStorage |
| LLM | Mistral API, default `deepseek-v4-1-flash-1017` (reasoning; JSON calls at low effort) — **draft only** |
| ASR | not implemented; the UI says so |

Design tokens are adapted from [kitbuild-cf](https://github.com/elianiva/kitbuild-cf) (MIT) — see `NOTICE`.

---

## Getting started

Bun is required. Two processes, or one script:

```bash
cp .env.example server/.env     # then fill MISTRAL_API_KEY
(cd server && bun install)
(cd web && bun install)
bun run dev                     # API :3101 + web :3100
```

Open http://localhost:3100.

**Docker** (API + built frontend on one origin; reads secrets from `server/.env`):

```bash
docker compose up -d --build     # http://localhost:3101
docker compose logs -f bingung   # startup + request log
```

The image installs dependencies with the committed lockfiles, builds the frontend, and runs as the
unprivileged `bun` user. `.reports/` is a named volume, so reported maps survive a rebuild.
`MISTRAL_API_KEY` is never baked into the image.

**No API key?** Step 01 has two offline demos: **Load offline demo** (OOP inheritance) and **Load Big O
course** (transcript adapted from a YouTube course, credit shown on the screen). Each loads a stored
extraction plus a hand-written five-item set, labelled as such in the UI, so the whole flow — including
scoring and the result screen — runs with no network.

Checks:

```bash
bun run test        # server + web
bun run typecheck   # both packages
bun run fixture     # regenerate the offline demos after editing scripts/fixtures/*.json
bun server/scripts/eval-map.ts test-transcripts/05-big-o-notation.txt 3   # map-quality loop against a running API
```

Single-process deployment:

```bash
bun run build                 # web/dist
SERVE_WEB=1 bun server/src/index.ts
```

Set `WEB_ORIGIN` to the deployed origin; CORS allows localhost by default and nothing else.

---

## Ground rules for contributors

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

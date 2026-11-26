# bingung.id

> Topic-level diagnostic tests that show *where* a student's programming understanding breaks down — and *why*.

Submission prototype for **STACK 2026 — GDGoC ITB** (Case 1: Smarter Campus and Learning).
Team: **Paguyuban Lara Ati** — Naufal Ardian, Aqsa Herry Prastyo, Fikri Muhammad Abdillah, Haikal Maghsin.

---

## Status (honest, per milestone)

| Layer | Scope | Status |
|---|---|---|
| **Prototype** | transcript → concept map → kit → diagnosis, three clickable screens | 🟡 partial — see `docs/status.md` |
| **L1 — Core flow (MVP)** | record/upload → AI draft map + questions → structure check → targeted feedback → post-test → personal result | 🟡 map + kit + diagnosis work; tests, feedback, persistence 🔴 |
| **L2 — Class** | teacher creates class → join code → review & approve map/questions → class topic map | 🔴 not started — see `docs/scope-l2.md` |
| **L3 — Expansion** | practice mode, peer suggestion, cross-session history | ⚪ out of scope for now |

What works today: paste a lecture transcript → Mistral extracts concepts and propositions → the kit is
generated with all structure stripped → you rebuild it → the server diagnoses correct / missing /
excessive. What does **not** work: audio transcription, link drawing, pre/post tests, confidence
ratings, persistence. `docs/status.md` is the authority — do not describe anything as working that
isn't listed there.

---

## What the product does (one paragraph)

A lecturer's explanation (recording) or uploaded material becomes a concept map via an LLM. That same map is used twice: once as study material, once as a diagnostic instrument. Students reassemble the map from a kit of parts; the system compares their map against the reference and flags *missing* and *excessive* propositions. Combined with multiple-choice tests scored with a per-answer confidence rating, every answer falls into one of four cells — and only one of them (**wrong + confident**) is treated as a misconception. AI never grades students; it only drafts.

Full flow, metrics and risk table: `docs/plan.md`.

---

## Repository layout

```
bingung-id/
├── docs/                    # plan, scope, data model, status — read these first
├── server/                  # ElysiaJS API on Bun
│   ├── src/
│   │   ├── index.ts         # routes: /api/health, /api/extract, /api/diagnose
│   │   └── lib/             # kit.ts, diagnosis.ts, llm.ts, prompt.ts, types.ts
│   └── tests/               # bun test
├── web/                     # SolidJS + Vite frontend
│   ├── src/
│   │   ├── App.tsx          # three-step shell
│   │   ├── components/      # VoiceScreen, KitScreen, StartGoalScreen
│   │   └── lib/             # store.ts (signals), types.ts
│   └── src/styles.css       # Tailwind v4 tokens
├── prisma/
├── scripts/
└── tests/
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
| DB | PostgreSQL + Prisma (not wired yet) |
| LLM | Mistral (`mistral-medium-latest`) — **draft only** |
| ASR | not implemented; the UI says so |

Design tokens are adapted from [kitbuild-cf](https://github.com/elianiva/kitbuild-cf) (MIT) — see `NOTICE`.

---

## Getting started

Two processes. Bun is required.

```bash
# terminal 1 — API (port 3101)
cd server
cp ../.env.example .env      # then fill MISTRAL_API_KEY
bun install
bun run dev

# terminal 2 — web (port 3100, proxies /api to 3101)
cd web
bun install
bun run dev
```

Then open http://localhost:3100.

Tests and typechecks:

```bash
cd server && bun test && bunx tsc --noEmit
cd web && bunx tsc --noEmit
```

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

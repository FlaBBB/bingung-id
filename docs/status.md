# Status — what actually exists

Last updated: 2026-11-26.

This file is the single source of truth for "is this built?". Update it in the same commit as the feature.
The submission video and deck must match this file. If it's ⚪ here, do not show it as working.

Legend: 🟢 built & tested · 🟡 partial / mock · 🔴 not started · ⚪ out of scope

## Stack (decided 2026-11-26)

| Layer | Choice | Why |
|---|---|---|
| Runtime | **Bun 1.4.5** | single binary, fast start |
| API | **ElysiaJS 1.4** | typed route + body validation, tiny footprint |
| Frontend | **SolidJS 1.9 + Vite 6** | fine-grained reactivity, no VDOM — low RAM/CPU next to Next.js |
| Styling | **Tailwind v4** | tokens adapted from kitbuild-cf (MIT, see NOTICE) |
| LLM | Mistral `mistral-medium-latest` via OpenAI-compatible API | drafting only |

## Verified working (2026-11-26, real runs)

| Item | State | Evidence |
|---|---|---|
| Transcript → draft map + kit (`POST /api/extract`) | 🟢 | live call: 10 concepts / 10 propositions / 4.2 s |
| Kit generation from goal map | 🟢 | 16 propositions → 18 parts (10 concepts + 8 links) |
| Map diagnosis (`POST /api/diagnose`) | 🟢 | returns correct / missing / excessive + score |
| Unit tests (kit, diagnosis) | 🟢 | 8 pass via `bun test` |
| Screen 01 Voice (paste transcript) | 🟢 | browser-verified end to end |
| Screen 02 Kit (drag parts) | 🟢 | 18/18 parts placed with real drag events |
| Screen 03 Start & Goal | 🟢 | session timer + diagnosis panel |
| Typecheck (server + web) | 🟢 | `tsc --noEmit` clean on both |

## L1 — Core flow

| Step | Item | State | Owner | Note |
|---|---|---|---|---|
| M1 | Upload written material | 🟡 | — | paste + .txt only |
| M1 | Record / upload audio → transcript | 🔴 | — | **ASR not implemented**; the UI says so |
| M2 | AI drafts concept map | 🟢 | — | Mistral |
| M2 | AI drafts pre/post questions + misconception tags | 🔴 | — | next milestone |
| M3 | Draft preview, label-only edit, unverified banner | 🟡 | — | banner 🟢, label editing 🔴 |
| M4 | Kit generation from reference map | 🟢 | — | |
| M5 | Pre-test + confidence rating | 🔴 | — | next milestone |
| M6 | Study material step | 🔴 | — | |
| M7 | Structure check (assemble map), correct/missing/excessive | 🟡 | — | part placement 🟢, **link drawing 🔴** |
| M8 | Targeted feedback per misconception | 🔴 | — | |
| M9 | Re-assemble loop (max 3×, stop at ≥ 0.8) | 🔴 | — | |
| M10 | Post-test (parallel items) | 🔴 | — | |
| M11 | Personal result + "AI reference, not lecturer-verified" label | 🟡 | — | diagnosis 🟢, per-student result 🔴 |
| P1 | Fallback question bank when LLM fails | 🔴 | — | |

## L2 — Class

| Item | State | Owner | Note |
|---|---|---|---|
| Lecturer account + class creation + join code | 🔴 | — | |
| Lecturer uploads class material | 🔴 | — | |
| Review & approve map + questions (goal map) | 🔴 | — | |
| Open session for the class | 🔴 | — | |
| Class topic map (anonymous aggregate) | 🔴 | — | |
| Normalized gain per topic | 🔴 | — | needs pilot data |

## Known limitations

- **No persistence.** State lives in browser memory; reloading loses the session. No database wired yet.
- **No audio.** The "voice" step takes text. ASR is unbuilt and labelled as such in the UI.
- **Link drawing is not implemented.** Learners place parts; structure is kept from the goal map, so the
  diagnosis reports *which parts were dropped*, not *how they were connected*.
- Reference map quality in L1 is not guaranteed. This risk is open and must be stated in the proposal.
- `deepseek-v4-1-flash-1017` on Mistral returns empty content for this JSON task (budget spent on
  reasoning); `mistral-medium-latest` is used instead.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-11-26 | Committed repo layout before any code | Team builds L1 and L2 on separate tracks; layout prevents merge collisions |
| 2026-11-26 | Next.js + Node → Bun + ElysiaJS + SolidJS | Next.js memory/CPU cost was unacceptable for the demo machine |
| 2026-11-26 | Styling tokens reused from kitbuild-cf (MIT); algorithms written fresh | wanted that look; avoids repackaging another project's code |

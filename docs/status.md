# Status — what actually exists

Last updated: 2026-11-27.

This file is the single source of truth for "is this built?". Update it in the same commit as the feature.
The submission video and deck must match this file. If it's ⚪ here, do not show it as working.

Legend: 🟢 built & verified · 🟡 partial / mock · 🔴 not started · ⚪ out of scope

## Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | **Bun 1.4.5** | single binary, fast start |
| API | **ElysiaJS 1.4** | typed route + body validation, tiny footprint |
| Frontend | **SolidJS 1.9 + Vite 6** | fine-grained reactivity, no VDOM |
| Styling | **Tailwind v4** | tokens adapted from kitbuild-cf (MIT, see NOTICE) |
| LLM | Mistral API, default `deepseek-v4-1-flash-1017` via OpenAI-compatible endpoint | drafting only, 150 s timeout |
| Reasoning | effort `max` for reasoning, `low` for JSON drafting (`LLM_JSON_EFFORT`) | max effort spends the whole budget thinking and emits no JSON |
| Storage (L1) | **localStorage**, versioned keys | no database yet; reload keeps the session |

## Verified working (2026-11-27, this build)

Evidence column says *how* it was checked, not that it "should" work.

| Item | State | Evidence |
|---|---|---|
| Transcript → draft map + kit (`POST /api/extract`) | 🟢 | two-stage extraction (concepts, then relations restricted to those concepts) + verbatim-evidence grounding + a 3-attempt repair loop: a rejected draft goes back to the model with the exact problems, and only a thrice-rejected draft reaches the user; live 2026-11-27 on the 29 010-char Big O transcript: 10 concepts, 12 propositions, 0 dropped, ~8 s |
| Draft → 5 pre/post item pairs (`POST /api/items`) | 🟢 | live call 2026-11-27 with the 29 010-char Big O transcript: 5 items, distinct topics, `problems: []`, 18–20 s. A single 5-item reply produced invalid JSON, so items are drafted in batches (3+2) and each batch is validated |
| Test scoring (`POST /api/score/test`) | 🟢 | unit tests (four cells, feedback, rejects malformed answers) + endpoint smoke: 4/5 correct, 1 misconception |
| Map diagnosis (`POST /api/diagnose`) | 🟢 | unit tests + browser run: 10 missing / 1 excessive, score 0.0 |
| Report a wrong map (`POST /api/report`) | 🟢 | browser click → JSONL line written to `.reports/reports.jsonl`; receipt id shown |
| Offline demo (no API key) | 🟢 | browser run end to end from `web/src/fixtures/demo.ts` |
| Offline Big O course demo (YouTube transcript + team-written items) | 🟢 | browser run 2026-11-27: 5 items rendered, pre-test scored, board 10 concepts / 8 links, adapted transcript visible; credit link on screen 01 |
| Screen 01 Source (+ .txt/.md upload) | 🟢 | browser-verified |
| Screen 02 Pre-test (5 items, confidence per item) | 🟢 | browser-verified |
| Screen 03 Board (pannable canvas, all parts pre-placed, reference-map toggle, connect, drag, auto-layout, zoom/fit) | 🟢 | browser-verified with real pointer events: pan changes the transform, wheel zoom 86% → 115%, complete triple counts as one proposition; parts cannot be removed; a connector card accepts one input and one output (one card ships per proposition); a connection is selected first and only then removed; the reference map opens on demand and marks any attempt made after viewing it |
| Screen 03 Attempts (max 3, 1→n delta, ≥80% stop hint) | 🟢 | browser-verified: attempt #1 stored, later attempts blocked at 3 |
| Screen 04 Post-test (parallel form) | 🟢 | browser-verified |
| Screen 05 Result (pre/post, map delta, resolved vs persisting misconceptions) | 🟢 | browser-verified: 80% → 100%, 1/1 resolved |
| Reload keeps the session | 🟢 | browser reload on the result screen |
| Single-process deploy (`SERVE_WEB=1`) | 🟢 | Docker image healthy; index, hashed assets, SPA fallback, `/api/*` on one port; missing assets 404 |
| Tests | 🟢 | 26 server + 14 web tests pass (`bun test` in each package) |
| Typecheck (server + web) | 🟢 | `tsc --noEmit` clean on both |

## L1 — Core flow

| Step | Item | State | Note |
|---|---|---|---|
| M1 | Upload written material | 🟡 | paste + `.txt`/`.md` only |
| M1 | Record / upload audio → transcript | 🔴 | **ASR not implemented**; the UI says so |
| M2 | AI drafts concept map | 🟡 | works live; see note above |
| M2 | AI drafts pre/post questions + misconception tags | 🟡 | prompt/API/validator built; live call pending |
| M3 | Draft preview, label-only edit, unverified banner | 🟡 | banner 🟢, label editing 🔴 |
| M4 | Kit generation from reference map | 🟢 | |
| M5 | Pre-test + confidence rating | 🟢 | parallel post form per item |
| M6 | Study material step | 🟡 | transcript collapsible on the board; no separate screen |
| M7 | Structure check (assemble map), correct/missing/excessive | 🟢 | link drawing via click-to-connect |
| M8 | Targeted feedback per misconception | 🟢 | on the result screen: misconception + what is true |
| M9 | Re-assemble loop (max 3×, stop at ≥ 0.8) | 🟢 | attempts stored, delta shown |
| M10 | Post-test (parallel items) | 🟢 | |
| M11 | Personal result + "AI reference, not lecturer-verified" label | 🟢 | every number from stored answers |
| P1 | Fallback when the LLM fails | 🟡 | offline demo fixture (stored extraction + hand-written items); no automatic retry or question bank |

## L2 — Class

| Item | State |
|---|---|
| Lecturer account + class creation + join code | 🔴 |
| Lecturer uploads class material | 🔴 |
| Review & approve map + questions (goal map) | 🔴 |
| Open session for the class | 🔴 |
| Class topic map (anonymous aggregate) | 🔴 |
| Normalized gain per topic | 🔴 |

## Known limitations

- **No database.** State lives in localStorage; the API is stateless. Prisma is not wired; `docs/data-model.md` is design only.
- **No audio.** The "source" step takes text. ASR is unbuilt and labelled as such.
- **Reference map quality in L1 is not guaranteed**; scores say "similarity", never "correct". Automatic concept-map extraction is a hard task: the current benchmark leader reaches ~25–28 METEOR F1 on WIKI (Galletti, Blin & Ilkou, LDK 2025), and relation extraction — not concept naming — is the weakest part. Our two-stage pipeline plus evidence grounding removes invented relations, but it cannot guarantee that every kept relation is the pedagogically important one; a model can still cite a meta sentence ("di video ini…") as evidence.
- **Scoring integrity is client-carried in L1.** The goal map travels from the browser to `/api/diagnose`, so a learner with devtools can score themselves against an edited map. Acceptable for self-study; L2 must score server-side against a frozen goal map.
- **One browser, one session.** No accounts, no sharing, no aggregate view.
- **Report sink is a local JSONL file** (`.reports/`, gitignored). Nothing emails or triages it.
- `deepseek-v4-1-flash-1017` with `reasoning_effort=max` spends the entire completion budget on reasoning and returns no text for these JSON prompts (measured: 16 000 reasoning tokens, 0 characters). JSON drafting therefore runs at `LLM_JSON_EFFORT=low` (~8–10k reasoning tokens, 20–30 s), and `chatJson` degrades from the configured effort once more if a call still truncates.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-11-26 | Committed repo layout before any code | Team builds L1 and L2 on separate tracks; layout prevents merge collisions |
| 2026-11-26 | Next.js + Node → Bun + ElysiaJS + SolidJS | Next.js memory/CPU cost was unacceptable for the demo machine |
| 2026-11-26 | Styling tokens reused from kitbuild-cf (MIT); algorithms written fresh | wanted that look; avoids repackaging another project's code |
| 2026-11-27 | Items use two parallel forms (`pre`/`post`) in one item set | a pre/post comparison against one reused form would inflate the gain |
| 2026-11-27 | Correctness is derived on the server from the item set | the client never sends a score, so a wrong answer cannot be relabelled |
| 2026-11-27 | localStorage instead of a database for L1 | keeps the demo reload-safe without inventing an account system before L2 |
| 2026-11-27 | Offline demo ships a hand-written item set, labelled as such | the demo must run with no API key and must not pass team-written items off as AI output |
| 2026-11-27 | Items are drafted in batches (3+2), one retry per batch, covered topics removed from the next menu | a single 5-item reply (~2.6k completion tokens) made mistral-medium drop a brace and return invalid JSON; batching keeps each reply small and lets a bad batch fail alone |
| 2026-11-27 | Board is a pannable/zoomable canvas with every kit part pre-placed (kitbuild-cf style), replacing the tray | dragging 22 parts in before thinking about structure is busywork; position carries no meaning in Kit-Build, and a drawing-tool canvas is the interaction the judges will compare against |
| 2026-11-27 | Parts are durable; only connections are destructive, and only after selection (Delete / toolbar / two-step reset) | with no tray there is no way to put a part back, so removing one would be a one-way door; an unconnected part already means "not used". A single tap on a thin line must not destroy work |
| 2026-11-27 | Reference map is drawn as a left-to-right diagram with straight edges; the board also dropped curved edges | curved edges measurably slow path tracing (Xu 2012; Couch 2015; Holten & van Wijk 2009) while straight links with a small arrowhead are read fastest (Okoe & Jianu 2015); hierarchy reads best top-to-bottom/left-to-right with few crossings (Purchase 1997; Ware 2002; Burch 2021 survey) |
| 2026-11-27 | Extraction gate rejects duplicate concept labels, orphan concepts, duplicate triples, and sentence-length labels | a map is read as propositions; duplicates make two ideas indistinguishable to the scorer, and "sentences in boxes" are the standard novice error (Novak & Cañas 2008) |
| 2026-11-27 | A rejected draft is repaired automatically: deterministic merge/dedupe, then up to 3 model passes with stage-targeted feedback, then a labelled extractive fallback | the user cannot fix a model's duplicated label, so surfacing that error was a harness bug; the contract now lives in `docs/agent-prd.md` |
| 2026-11-27 | Default model is `deepseek-v4-1-flash-1017`; JSON drafting uses `LLM_JSON_EFFORT=low` while reasoning stays `max` | measured: max effort spent the whole 16k completion budget on reasoning and emitted 0 characters; low emits the JSON in ~20–30 s |
| 2026-11-27 | Weak evidence is pruned deterministically instead of sent back for repair; a throwing drafting stage becomes repair feedback | loop test (`server/scripts/eval-map.ts`, 2 runs) on the Big O transcript: evidence-supported links 5/8 → 7/7, verb reuse 4 → 2, hub share 0.63–0.75 → 0.29–0.5; a hard "both concepts in evidence" gate caused 3-attempt loops and one 504, so it became a prune |

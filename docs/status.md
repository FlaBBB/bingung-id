# Status — what actually exists

Last updated: 2026-11-30.

This file is the single source of truth for "is this built?". Update it in the same commit as the feature.
The submission video and deck must match this file. If it's ⚪ here, do not show it as working.

Legend: 🟢 built & verified · 🟡 partial / mock · 🔴 not started · ⚪ out of scope

## Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | **Bun 1.4.5** | single binary, fast start |
| API | **ElysiaJS 1.4** | typed route + body validation, tiny footprint |
| Frontend | **SolidJS 1.9 + Vite 8** (landing `/`, prototype `/app`) | fine-grained reactivity, no VDOM |
| Styling | **Tailwind v4** | tokens adapted from kitbuild-cf (MIT, see NOTICE) |
| LLM | InferHub (OpenAI-compatible), `cb/deepseek-v4.1-flash` | drafting only; 90 s per model call, 300 s per build |
| Reasoning | effort `max` for reasoning, `low` for JSON drafting (`LLM_JSON_EFFORT`) | max effort spends the whole budget thinking and emits no JSON |
| Storage (in-flight run) | **localStorage**, versioned keys | the prototype stays offline-capable; a finished run is offered to the signed-in account and posted only on confirmation |
| Storage (finished runs) | **SQLite** (`DATABASE_PATH`, Drizzle `sqlite-core`) | one file on a volume, no second service; the container is capped at 256 MB |
| Auth | **Better Auth 1.7** (email + password, `student`/`lecturer` role) | sessions in the same SQLite file; password change and reset built, reset link delivered via the server log (no mailer), no email verification |

## Verified working (2026-11-30, this build)

Evidence column says *how* it was checked, not that it "should" work.

| Item | State | Evidence |
|---|---|---|
| Transcript → draft map + kit (`POST /api/extract`) | 🟡 | two-stage extraction + verbatim-evidence grounding + 3-attempt repair loop against `validateDraft` **and** the map-quality rubric (`lib/quality.ts`, `docs/research/concept-map-quality.md` §4.1). Live eval 2026-11-28, prompt `extract-6`, `cb/deepseek-v4.1-flash-sg`, 3 transcripts / 6 runs (recursion ×3, exception handling, searching ×2): **GOOD 0 · ACCEPTABLE 0 · REJECT 2 · NO MAP 1 · ERROR 3**. The judge timed out on every run (`judgement: null`), so nothing could be scored GOOD or ACCEPTABLE, and the three ERRORs are 90 s call timeouts, not quality verdicts; the 2 REJECTs are structural (`proposition cross-link missing`, `proposition hub … receives 4 of 10`) and the NO MAP is a `validateDraft` near-duplicate label. Link labels are now validated for length (≤ 3 words), literal translations (B6) and co-variation labels (B7): 0 of 47 delivered propositions uses a banned label, 0 has a link over 3 words, 47/47 read as a sentence (self-assessed; no judge, no blind lecturer rating yet). Previous row for comparison — `extract-5`, 6 transcripts × 2 runs: **GOOD 2 · ACCEPTABLE 3 · REJECT 7** (baseline `extract-3`: 0 · 0 · 6 of 6); 2 of the 7 REJECTs were extractive fallback maps, which no longer exist — with the current code those two runs return no map at all, so the tally over delivered maps is 2 · 3 · 5 plus 2 no-map. Judge `ag/gemini-3.8-flash-high` is **uncalibrated**: regression signal only. Remaining failures are semantic (direction, modality, missing key ideas), see `docs/notes/2026-11-concept-map-quality-fikri.md` §4 |
| Draft → 5 pre/post item pairs (`POST /api/items`) | 🟢 | live call 2026-11-27 with the 29 010-char Big O transcript: 5 items, distinct topics, `problems: []`, 18–20 s. A single 5-item reply produced invalid JSON, so items are drafted in batches (3+2) and each batch is validated |
| Test scoring (`POST /api/score/test`) | 🟢 | unit tests (four cells, feedback, rejects malformed answers) + endpoint smoke: 4/5 correct, 1 misconception |
| Map diagnosis (`POST /api/diagnose`) | 🟢 | unit tests + browser run: 10 missing / 1 excessive, score 0.0 |
| Report a wrong map (`POST /api/report`) | 🟢 | browser click → JSONL line written to `.reports/reports.jsonl`; receipt id shown |
| Drafting gate: `/api/extract` + `/api/items` need a session, and each account gets `LLM_DAILY_LIMIT` drafts per UTC day | 🟢 | `bun test` covers 401 signed out (the message names the offline demo), 503 with no key and **zero** `llm_usage` rows, 429 naming the limit and `00:00 UTC` at `LLM_DAILY_LIMIT=0`, the last-allowed/next-denied boundary at 2, per-day rows, and the UTC boundary at 23:59:59 → 00:00:00 |
| Issued map and item set are stored (`lesson_session`) and a signed-in score/diagnosis uses that copy | 🟢 | `bun test`: the projection carries only `id`/`text` per option, key order does not move a fingerprint while array order does, flipping `correct` does not move the item fingerprint, `issueSession` is idempotent per fingerprint, `findSession` returns the answers only for the exact set, cross-account reads return null, `issuedMapFor` matches through a label edit and returns the stored labels |
| Offline demo (no API key) | 🟢 | browser run end to end from `apps/web/src/app/fixtures/demo.ts` |
| Offline Big O course demo (YouTube transcript + team-written items) | 🟢 | map rewritten 2026-11-28 to pass the quality rubric (12 concepts / 12 propositions, root, cross-links); browser run: 5 items, pre-test scored, board and reference map render; `bun run fixture` now refuses a fixture with HARD failures |
| Screen 01 Source (+ .txt/.md upload) | 🟢 | browser-verified |
| Screen 02 Pre-test (5 items, confidence per item) | 🟢 | browser-verified |
| Screen 03 Board (pannable canvas, all parts pre-placed, reference-map toggle, connect, drag, auto-layout, zoom/fit) | 🟢 | browser-verified with real pointer events: pan changes the transform, wheel zoom 86% → 115%, complete triple counts as one proposition; parts cannot be removed; a connector card accepts one input and one output (one card ships per proposition); a connection is selected first and only then removed; the reference map opens on demand and marks any attempt made after viewing it |
| Screen 03 Attempts (max 3, 1→n delta, ≥80% stop hint) | 🟢 | browser-verified: attempt #1 stored, later attempts blocked at 3 |
| Screen 04 Post-test (parallel form) | 🟢 | browser-verified |
| Screen 05 Result (pre/post, map delta, resolved vs persisting misconceptions) | 🟢 | browser-verified: 80% → 100%, 1/1 resolved |
| Reload keeps the session | 🟢 | browser reload on the result screen |
| Single-process deploy | 🟡 | API + landing + `/app` from one Bun process (`bun run start`): index, hashed assets, SPA fallback, `/api/*`; the Docker image is built by CI on deploy, not re-verified locally after the merge |
| Tests | 🟢 | 146 API + 55 web tests pass (`bun run test`) |
| Typecheck (api + web) | 🟢 | `bun run typecheck` clean |
| Accounts: sign up / sign in / sign out, `student` + `lecturer` role | 🟢 | browser: `/sign-up` with the role radio → `/dashboard`; `/sign-in` after sign out; reload keeps the session. `bun test` covers `USER_ALREADY_EXISTS`, `PASSWORD_TOO_SHORT`, a rejected `role: "admin"` (400 `INVALID_ROLE`, no row), 401 without a cookie |
| Password change (`/settings`) and reset (`/forgot-password` → `/reset-password?token=…`) | 🟢 | browser, live API: forgot → the "nothing is emailed, the link is in the API log" panel → the logged link → new password → lands on `/sign-in` → signs in with it; `/settings` with a wrong current password shows "That current password is wrong.", the right one shows "Password changed. Other devices were signed out.". `bun test`: 401 signed out, `INVALID_PASSWORD` changes nothing, short new password rejected, `revokeOtherSessions` kills the other cookie and returns a fresh one, known/unknown emails get identical reset bodies, the token row is one hour out, the reset swaps the password, kills pre-reset sessions and cannot be replayed, and a too-short new password does not consume the token |
| Finished run → `lesson_run` row | 🟢 | browser: offline demo run (5 topics, pre 5/5, post 4/5, 1 map attempt) → `/dashboard` shows the "Add this session to …" card and stores nothing; "Add to my account" stores one row and the card does not return on reload; "Not mine" stores no row and is remembered. `sqlite3 .data/bingung.db 'select count(*) from lesson_run'` → 1 after two dashboard loads. A second account signing in on the same browser saw no card for that run (`bun test` pins the four claim states in `apps/web/src/lib/run-claim.test.ts`) |
| Dashboard `/dashboard` (greeting, next step, momentum, cell split, pre/post, last lesson, sessions to revisit, recent sessions, lecturer panel) | 🟢 | browser at 1280 px and 420 px: every number matches `/api/progress` for the same account; empty state before the first run; lecturer sees "Class tools are not built yet". `bun test` pins the arithmetic and the copy (`apps/web/src/lib/dashboard-view.ts` → `dashboard-view.test.ts`): percent rounding and the 0/0 case, plural agreement, timestamps in two timezones plus the "not recorded" fallback, pre/post sums and the signed delta, the four-cell split and its shares, the next-step sentence for one and many wrong answers, the four streak states, the badge count, and the claim sentence |
| Account data controls on `/settings`: delete my sessions, delete my account | 🟢 | browser, live API: the card reads "1 finished session stored on this account"; "Delete my sessions" → "Delete this session? This cannot be undone." → "Deleted 1 session. Your account and password are unchanged." and `/api/progress` answers `runs: []`. "Delete my account" with a wrong password → "That password is wrong. Nothing was deleted." and the session survives; the right password → lands on `/`, `get-session` is `null`, sign-in with the old password answers 401, and `sqlite3 .data/bingung.db` finds **no** orphan `lesson_run` / `llm_usage` / `lesson_session` / `class_member` rows. `bun test` (`tests/account.test.ts`): `DELETE /api/progress` removes only the caller's runs and reports the count, a second call answers `0`, signed out is 401; `POST /api/auth/delete-user` rejects a wrong password with `INVALID_PASSWORD` and leaves every row, then with the right password removes the user, its runs, usage, stored sessions and auth sessions, leaves a bystander account intact, kills the cookie, and cascades a joined membership and an owned class |
| Momentum card: streak, weekly goal (`3` sessions), five badges | 🟢 | browser: on an account with no runs the card still renders — "None yet" / "0/3" / "0 of 5 earned", all five chips locked — and one stored run turns it into "1 day" + "Today is counted", `1/3` this week, `first-session` earned (check icon, `mastery` chip) with the rest locked (lock icon, muted, `title` = hint). `bun test` pins the clock: streak continuity/breaks/longest, same-day dedupe, a UTC+7 late-night run, the 7-day window, every badge rule, and the `target` cap. No XP/score: each badge is a boolean over stored runs |

## L1 — Core flow

| Step | Item | State | Note |
|---|---|---|---|
| M1 | Upload written material | 🟡 | paste + `.txt`/`.md` only |
| M1 | Record / upload audio → transcript | 🔴 | **ASR not implemented**; the UI says so |
| M2 | AI drafts concept map | 🟡 | works live; see note above |
| M2 | AI drafts pre/post questions + misconception tags | 🟡 | works live (see above); option order and topic labels still leak the answer (audit K1) |
| M3 | Draft preview, label-only edit, unverified banner | 🟡 | banner 🟢, label editing 🔴 |
| M4 | Kit generation from reference map | 🟢 | |
| M5 | Pre-test + confidence rating | 🟢 | parallel post form per item |
| M6 | Study material step | 🟡 | transcript collapsible on the board; no separate screen |
| M7 | Structure check (assemble map), correct/missing/excessive | 🟢 | link drawing via click-to-connect |
| M8 | Targeted feedback per misconception | 🟢 | on the result screen: misconception + what is true |
| M9 | Re-assemble loop (max 3×, stop at ≥ 0.8) | 🟡 | attempts stored, delta shown; ≥ 0.8 is a hint, not a stop; the diagnosis after attempt 1 reveals the reference propositions (audit K3) |
| M10 | Post-test (parallel items) | 🟢 | |
| M11 | Personal result + "AI reference, not lecturer-verified" label | 🟢 | every number from stored answers |
| M12 | Account (email + password, `student`/`lecturer` role) | 🟢 | Better Auth in the same SQLite file; password change at `/settings`, reset link at `/forgot-password` (delivered through the server log, no mailer); delete my sessions and delete my account at `/settings` (password-confirmed, cascading); no verification email |
| M13 | Finished run kept per account | 🟢 | `lesson_run`, unique on `(user_id, client_run_id)`, so a reload cannot double count |
| M14 | Progress overview at `/dashboard` | 🟢 | every figure summed by `/api/progress` from that account's rows |
| P1 | Behaviour when the LLM fails | 🟡 | no sketch map: three failed passes return `draft: null` and `SourceScreen` shows a labelled retry message; offline demo fixture (stored extraction + hand-written items) for the no-key case; no automatic retry or question bank |

## L2 — Class

| Item | State | Note |
|---|---|---|
| Lecturer account | 🟢 | the `lecturer` role exists and `/dashboard` labels it; it only shows the learner view plus a "class tools are not built" panel |
| Class creation + join code | 🔴 | |
| Lecturer uploads class material | 🔴 | |
| Review & approve map + questions (goal map) | 🔴 | |
| Open session for the class | 🔴 | |
| Class topic map (anonymous aggregate) | 🔴 | |
| Normalized gain per topic | 🔴 | |

## Infrastructure

| Item | State | Note |
|---|---|---|
| Landing page (English, animated design-preview mockups, 3-question interactive demo, interactive topic map, logo, illustrations, video + interview-photo slots) | 🟢 | nothing in it is a working product feature; mockups use sample data; video/photos show "coming soon" until `MEDIA` in `content.ts` is filled |
| CI: lint, typecheck, build on push/PR | 🟢 | `.github/workflows/deploy.yml` |
| CD: Docker image → VPS, healthcheck + rollback | 🟢 | `deploy/`; see README "Deployment" |
| Public URL https://bingung-id.noopal.my.id | 🟢 | Caddy → 127.0.0.1:3110, Let's Encrypt cert |
| Database (SQLite via Drizzle) | 🟢 | one file at `DATABASE_PATH` (default `./.data/bingung.db`, `:memory:` under `NODE_ENV=test`); hand-written idempotent DDL runs at boot; a Docker volume keeps it across deploys |

## Known limitations

- **The prototype's in-flight run still lives in localStorage.** A *finished* run is offered to the account on `/dashboard` and stored only when the person confirms (`apps/web/src/app/lib/snapshot.ts` is the read-only bridge, `~/lib/run-claim` holds the answer). An unfinished session survives a reload but not a cleared browser.
- **A finished run is offered, not taken.** A run lives in this browser, not in an account, so `/dashboard` shows a card — "Add this session to <name>'s account?" with the run's topic and numbers — and posts nothing until the person answers. "Add to my account" stores the row; "Not mine" keeps the run on the device and records no run. The answer is remembered per `clientRunId` (`~/lib/run-claim`), so a second person signing in on the same machine is never silently handed the first person's session, and the question is asked once per finished run. A run that is added stays on the device; clearing site data removes the offer but the stored row survives.
- **SQLite is a single writer.** Every request that writes a run or a session serialises on one file. Fine for one demo process and a few hundred learners; a second API replica or a class-sized write burst needs Postgres (`docs/data-model.md`).
- **No email verification, no mailer, no rate limit on `/api/auth/*`.** A forgotten password is recoverable: `/forgot-password` mints a one-hour, single-use token, and `/reset-password?token=…` sets the new password and signs every other device out. But there is no mail server, so the link is written to the API log (`[auth] password reset link for <email>: <url>`) instead of being emailed, and the page says exactly that. `emailVerified` stays `false`, there is no OAuth, and the sign-in form relies on Better Auth's own limiter.
- **Deleting an account deletes the server's rows, not the browser's copy.** `POST /api/auth/delete-user` cascades through every table keyed on `user_id`, but the finished run in this browser's localStorage is not a server row: it stays on the device, and the claim record still points at the deleted id, so a new account in the same browser is offered nothing. Clearing site data is what removes it.
- **No audio.** The "source" step takes text. ASR is unbuilt and labelled as such.
- **Reference map quality in L1 is not guaranteed**; scores say "similarity", never "correct". Automatic concept-map extraction is a hard task: the current benchmark leader reaches ~25–28 METEOR F1 on WIKI (Galletti, Blin & Ilkou, LDK 2025), and relation extraction — not concept naming — is the weakest part. Our two-stage pipeline plus evidence grounding removes invented relations, but it cannot guarantee that every kept relation is the pedagogically important one; a model can still cite a meta sentence ("di video ini…") as evidence. Live quality is measured with `bun run eval:maps` (rubric in `docs/research/concept-map-quality.md`).
- **Scoring integrity is client-carried only for a signed-out caller.** `/api/extract` and `/api/items` now store what they issued (`lesson_session`), and a signed-in caller's score/diagnosis is computed against that stored copy, with `basis: "server_items" | "server_map"` naming it. Two gaps remain. The reply to `/api/items` still carries `correct`, because the frozen `/app` bundle refuses an item without it — so a signed-in learner can still *read* the answer key, though an edited set no longer matches the stored fingerprint and falls back to `client_items` scoring. And the offline demo scores the shipped fixture with no account at all, which is `client_items` by design. L2 must stop shipping the key to the browser (which means changing the prototype bundle) before the key can be called private.
- **No sharing and no aggregate view.** Each account sees only its own runs; there is no class, no join code and no cohort view.
- **Report sink is a JSONL file** (`REPORT_PATH`, a Docker volume in production). Nothing emails or triages it.
- **The drafting budget is per account per UTC day, not per person.** `/api/extract` and `/api/items` require a session and are capped by `LLM_DAILY_LIMIT` (default 20) attempts; the counter increments before the upstream call, so a timed-out call still counts. Two consequences worth knowing: one person with two accounts gets two budgets, and an account that hits the cap is told the limit and the 00:00 UTC reset rather than getting a silent failure. There is no global spend cap and no per-IP limit.
- DeepSeek V4.1 Flash with `reasoning_effort=max` spends the entire completion budget on reasoning and returns no text for these JSON prompts (measured: 16 000 reasoning tokens, 0 characters). JSON drafting therefore runs at `LLM_JSON_EFFORT=low`, and `chatJson` degrades from the configured effort once more if a call still truncates.

## Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-11-26 | Committed repo layout before any code | Team builds L1 and L2 on separate tracks; layout prevents merge collisions |
| 2026-11-26 | Next.js 16 + pnpm shell, deployed as a Docker image to the team VPS via GitHub Actions (same pattern as the jagadana deploy) | Every merge to `main` is live for review; forced-command SSH key limits what CI can run on the VPS |
| 2026-11-26 | Styling tokens for the prototype reused from kitbuild-cf (MIT); algorithms written fresh | wanted that look; avoids repackaging another project's code |
| 2026-11-27 | Rewrote the app on Bun: Elysia backend (`apps/api`) + SolidJS 1.9 SPA (`apps/web`) in one workspace; one container serves `/api` and the built web; Drizzle chosen for the future DB | Team stack decision; Next.js memory/CPU cost was unacceptable for the demo machine |
| 2026-11-27 | Items use two parallel forms (`pre`/`post`) in one item set | a pre/post comparison against one reused form would inflate the gain |
| 2026-11-27 | Correctness is computed on the server from the item set the client sends back | the client never sends a verdict; it can still send an edited item set (see Known limitations) |
| 2026-11-27 | localStorage instead of a database for L1 | keeps the demo reload-safe without inventing an account system before L2 |
| 2026-11-27 | Offline demo ships a hand-written item set, labelled as such | the demo must run with no API key and must not pass team-written items off as AI output |
| 2026-11-27 | Items are drafted in batches (3+2), one retry per batch, covered topics removed from the next menu | a single 5-item reply (~2.6k completion tokens) made mistral-medium drop a brace and return invalid JSON; batching keeps each reply small and lets a bad batch fail alone |
| 2026-11-27 | Board is a pannable/zoomable canvas with every kit part pre-placed (kitbuild-cf style), replacing the tray | dragging 22 parts in before thinking about structure is busywork; position carries no meaning in Kit-Build, and a drawing-tool canvas is the interaction the judges will compare against |
| 2026-11-27 | Parts are durable; only connections are destructive, and only after selection (Delete / toolbar / two-step reset) | with no tray there is no way to put a part back, so removing one would be a one-way door; an unconnected part already means "not used". A single tap on a thin line must not destroy work |
| 2026-11-27 | Reference map is drawn as a left-to-right diagram with straight edges; the board also dropped curved edges | curved edges measurably slow path tracing (Xu 2012; Couch 2015; Holten & van Wijk 2009) while straight links with a small arrowhead are read fastest (Okoe & Jianu 2015); hierarchy reads best top-to-bottom/left-to-right with few crossings (Purchase 1997; Ware 2002; Burch 2021 survey) |
| 2026-11-27 | Extraction gate rejects duplicate concept labels, orphan concepts, duplicate triples, and sentence-length labels | a map is read as propositions; duplicates make two ideas indistinguishable to the scorer, and "sentences in boxes" are the standard novice error (Novak & Cañas 2008) |
| 2026-11-27 | A rejected draft is repaired automatically: deterministic merge/dedupe, then up to 3 model passes with stage-targeted feedback, then a labelled extractive fallback | the user cannot fix a model's duplicated label, so surfacing that error was a harness bug; the contract now lives in `docs/agent-prd.md` |
| 2026-11-27 | Weak evidence is pruned deterministically instead of sent back for repair; a throwing drafting stage becomes repair feedback | loop test (`server/scripts/eval-map.ts`, 2 runs) on the Big O transcript: evidence-supported links 5/8 → 7/7, verb reuse 4 → 2, hub share 0.63–0.75 → 0.29–0.5; a hard "both concepts in evidence" gate caused 3-attempt loops and one 504, so it became a prune |
| 2026-11-27 | DeepSeek V4.1 Flash for drafting; JSON drafting uses `LLM_JSON_EFFORT=low` | measured: max effort spent the whole 16k completion budget on reasoning and emitted 0 characters; low emits the JSON |
| 2026-11-27 | Prototype merged into the monorepo: API routes in `apps/api/src/routes/prototype.ts`, UI at `/app` in `apps/web/src/app/`; LLM via InferHub `cb/deepseek-v4.1-flash` | one image and one deploy pipeline for the landing page and the product; InferHub routes to several providers behind one OpenAI-compatible key |
| 2026-11-28 | Reference maps are gated on a research-based rubric; after 3 attempts the best buildable model draft is kept (problems listed); when nothing is buildable the API returns `draft: null` instead of the old extractive map | the old gate only checked buildability, so hub-and-spoke maps with interchangeable links ("memiliki", "mengikuti") reached learners; in Kit-Build an interchangeable link makes the diagnosis meaningless. A flawed lecture map still teaches more than an extractive sketch, and the extractive sketch itself was removed: its co-occurrence links ("terjadi berkaitan dengan program") looked like a map, so learners could not tell it apart from a real one |
| 2026-11-28 | LLM deadlines are per call (90 s) plus a whole-build cap (300 s), not one 150 s deadline shared by every call | one deadline covered up to 3 repair attempts x 2 stages. A measured 1509-char lecture took 49 s for attempt 1 and 66 s for attempt 2, so the build died at 150 s with "LLM timed out" while attempt 3 was still running — the learner saw a model failure on a transcript that produced a clean 18-node map. With the split, the same transcript completes in 111-160 s |
| 2026-11-28 | Link labels are chosen by reading the proposition out loud as a sentence, from a short reusable vocabulary; the rubric rejects literal translations (B6) and co-variation links (B7) | the recursion map shown to students carried "faktorial **mengilustrasikan** rekursi", "iterasi **menggantikan** rekursi", "call stack **bertambah seiring** recursive case", "memoisasi **menghindari perhitungan ulang** Fibonacci" — grammatical, but each one is the English verb rendered word for word or an inverted direction, so a lecturer would never say it and a student cannot tell which way the arrow runs. After `extract-6`: 0 of 47 delivered propositions uses a banned label, 0 has a link over 3 words, and the same lecture now produces "faktorial adalah contoh rekursi", "recursive case menambah call stack", "memoisasi mempercepat Fibonacci rekursif", "rekursi dapat diganti dengan iterasi" |
| 2026-11-29 | Accounts and finished runs go in **SQLite via Drizzle**, not Postgres | no second service to run, and the container is capped at `mem_limit: 256m`; a single writer is enough for one API process, and the trade-off is written into `docs/data-model.md` |
| 2026-11-29 | Migrations are hand-written idempotent DDL run at boot, not a generated migration folder | the runtime image ships only `dist/`, so a migration runner would need the SQL anyway; `tests/db.test.ts` fails when the DDL and `schema.ts` drift |
| 2026-11-29 | The `role` field is enforced by `databaseHooks.user.create.before`, not by `additionalFields[].type` | measured: Better Auth 1.7.28 accepted `signUpEmail({ role: "admin" })` verbatim with only `additionalFields`; the hook returns 400 `INVALID_ROLE` and writes no row |
| 2026-11-29 | The `auth` macro lives in its own Elysia plugin (`apps/api/src/routes/auth-plugin.ts`) | a macro is typed only on the instance that declares it, so a route group that merely runs under a guarding app works at runtime but fails `tsc` |
| 2026-11-29 | The dashboard is the only writer of `lesson_run`; the prototype never imports the auth client | `/app` must stay a self-contained, offline-capable bundle (build check: the auth client appears only in the dashboard chunk), so it stores the run locally and the dashboard posts it once |
| 2026-11-29 | A stored run is bound to the account that first posted it (`bingung.v2.runOwner` in localStorage) | observed: signing up a second account in the same browser posted the first learner's finished session into the new account. The owner record makes a run unclaimable by anyone else, and a new run gets a new `clientRunId` |
| 2026-11-30 | The dashboard **asks** before it posts a run; nothing is claimed on mount | the owner record fixed the second-account bug but kept the silent part: whoever finished a session while signed out still had it land in the next account that opened the dashboard, with no way to say "not mine". The card names the topic and numbers, and the answer is stored per `clientRunId` — "mine" or "declined" |
| 2026-11-29 | `/` and `/app` are plain anchors, and the dashboard router runs with `explicitLinks` | without it the router's document-level click handler turned every `href="/app"` into a client route and answered "That page does not exist"; `PrototypeLink` is the single component that renders those anchors |
| 2026-11-29 | "Sessions to revisit" groups by the run's **topic set** and counts only runs with a wrong cell | one row is one session and stores aggregate cells, so a wrong answer cannot be attributed to a single topic; counting clean sessions made the copy claim "1 wrong answer across 2 sessions" |
| 2026-11-30 | `/api/extract` and `/api/items` require a session; the daily cap is counted per account in `llm_usage` | these are the only routes that spend a paid call, and leaving them open made the API key a public expense. Scoring and diagnosis stay open because the offline demo scores the shipped fixture with no account |
| 2026-11-30 | The cap counts **attempts**, and increments before the upstream call | a call that times out is already billed; refunding it lets a broken prompt burn the key at no cost to the caller. The window is UTC, not the caller's offset, so one account cannot straddle two windows and the 429 can name one reset instant |
| 2026-11-30 | Issued maps and item sets are stored in `lesson_session`, keyed by `(user_id, fingerprint)` over the stripped projection | both sides must hash the same value, and a fingerprint over the *answer-free* projection means re-issuing identical content reuses one row. `issuedMapFor` matches on node ids, not the whole map, because label editing is the one edit L1 allows |
| 2026-11-30 | `/api/items` still returns `correct`, even though the key is now stored server-side | the frozen `/app` bundle's `isTestItem` rejects an item without it, and `apps/web/src/app/**` is off-limits; the store's value is that an *edited* set no longer matches the fingerprint, so a signed-in rescore uses the server's answers. `basis` names which copy decided the result |
| 2026-11-30 | The password-reset link is written to the server log, not emailed | there is no mailer on this deployment. A page that promises an email would be a lie and a dead end; a one-hour single-use token plus a log line the operator can hand over is a real recovery path, and `/forgot-password` says where the link goes |
| 2026-11-30 | Better Auth's session cookie cache is **off** | measured: with `cookieCache.enabled` the cached signed cookie kept answering `get-session` for a session that `revokeOtherSessions` had already deleted, so "changing the password signs other devices out" was true only after the cache expired. The cost is one indexed SQLite read per authenticated request |

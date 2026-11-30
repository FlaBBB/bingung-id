# Concept-map flow v2 — UX plan

Agreed 2026-11-30 after a review of the first implementation. **Not built yet**; `docs/status.md` remains
the source of truth for what works. This file records what we decided and why, so the next PR can be
reviewed against a written spec instead of a screenshot.

Four decisions taken in review:

1. Port the unpushed ingest work rather than reimplement it — recordings and PDFs become the primary input.
2. Colour the map immediately after a check; retries are unlimited and free.
3. The board stays the same canvas on phones, with a zoomed layout.
4. Unlimited retries; the first attempt remains the learner's map score.

---

## 1. What was wrong with v1

| Symptom | Cause | Consequence |
|---|---|---|
| The map step was three dropdowns | Replaced a spatial task with a form | Removed the only thing the exercise does: arranging structure |
| A relation could serve several propositions | "Improvement" over the prototype | Made per-edge verdicts ambiguous, so the correction view could not be built |
| The source step was a paste box | Built from what the API accepted | Asked for the one thing a student does not have |
| Feedback lived in a panel, not on the map | Screens were designed separately | The learner had to leave the artifact to learn what was wrong with it |

The correction is not "add a canvas next to the form". It is: **the map is the screen**, and the
feedback is painted on it.

## 2. Who this is for

A student who has just left a lecture with a 40–50 minute recording on their phone, and possibly the
lecturer's slides. They have two minutes now and an exam later. The question they are asking is not
"what is a concept map" — it is **"did I actually understand that?"**

That framing drives everything below: the input is a file, the activity is spatial, the answer is
visual, and the result must be honest about what it measured.

## 3. The flow (decided)

| # | Screen | The learner's question | What the screen answers |
|---|---|---|---|
| 1 | **My maps** | "Where do I start?" | Attach a lecture; show unfinished runs and how each went |
| 2 | **Attach** | "Will it take my recording?" | Drop zone + record; audio, PDF, slides, several at once; text collapsed underneath |
| 3 | **Confirm transcript** (new) | "Did it hear me right?" | What was read, by which provider; editable before it costs anything |
| 4 | **Baseline test** | "Why am I tested before being taught?" | A baseline, not an exam; wrong answers are the point |
| 5 | **Build the map** | "What am I supposed to do?" | Parts are placed; connect concept → relation → concept |
| 6 | **Check** | "How did I do?" | Score only, no corrections yet |
| 7 | **Feedback** | "What did I get wrong?" | Green, red and dashed edges on the map itself |
| 8 | **Post-test** | "Did it stick?" | Parallel questions, after the corrected map |
| 9 | **Result** | "Where am I?" | First-attempt map accuracy, pre/post, what to fix |

Step 3 is new. Without it, a misheard name produces a bad map and the learner blames themselves.

## 4. Screen specifications

### 4.0 My maps (`/maps`)

- **First run is a teaching screen, not an empty table.** One sentence of purpose, three numbered steps
  (attach → rebuild → see), a primary "Attach a lecture" and a secondary "See how it works" (demo).
- **Returning runs**: title, "Stopped at: rebuild the map", first-attempt map accuracy, last activity,
  and one primary action — "Continue".
- Rename the destination **My maps**. "Concept map" is the researcher's term; it stays in the explainer
  copy and in the result, not in the navigation.
- Progress over time is the reason to come back: show first-attempt accuracy across maps, not a
  post-test average that retries can inflate.

### 4.1 Attach

- Hero: a large dashed drop zone with "Drop a recording or slides", plus a **Record** button
  (`MediaRecorder`, audio/webm) for "I'm in class right now".
- Material is a **list**, several of each kind: recordings, PDFs, .txt/.md, pasted notes.
- Each row: kind, name, duration or page count, state (uploading → transcribing → reading → ready →
  failed), provenance once processed ("42 min · Indonesian · read by voxtral"; "18 pages, 3 read by a
  model"), and remove.
- **Text is a disclosure at the bottom**: "Or paste text". Never the first thing on the screen.
- Sticky footer: "Build my map · 2 sources", with the limits inline (file size, total minutes).
- Failures are specific: "We couldn't hear enough speech in this recording" beats "upload failed".
- Privacy line, once: the material is yours, only you can see it, and deleting the map deletes it.

### 4.2 Confirm transcript (new)

- The extracted text, per source, with the provenance label kept visible.
- Editable, because ASR mangles names and jargon. Editing here is cheaper than a bad map.
- Primary: "This looks right — build the map". Secondary: "Remove this source".
- Pages a model read (scanned slides) are labelled, so no page is passed off as a text layer.

### 4.3 Baseline test

- Reframe the intro: "Five quick questions first. Wrong answers are expected — this is how we know
  what to explain later."
- Confidence stays ("I'm sure" / "Guessing"), with the reason stated once: a sure-but-wrong answer is a
  misconception; a guessed one is a gap.
- Progress and one primary action; no timer theatre.

### 4.4 Build the map — the core screen

**Layout.** Full-bleed canvas at `100dvh` minus the header. No page scroll, no card, no heading block
above the canvas. Chrome floats:

- top-left: counts — `8 connected · 24 parts`;
- top-right: **Show the reference** — disabled until the first check;
- bottom-centre toolbar: auto-layout, −, zoom %, +, fit, undo;
- bottom-right: primary action — **Check my map**.

**Node roles.** Distinguishable by role, not by colour alone:

- **Concept** — solid surface card, ink text, 12–13 px, wraps to two lines, 2 px left rule.
- **Relation** — pill with a dashed border and a small connector glyph; reads as a *connector*, not a
  button and not an alert.
- **Connected relation** — brand-tinted fill; the pill shows both attached sides.

**Interaction** (click-to-connect, works with a pointer, a finger and a keyboard):

1. Tap a concept → relations with a free input pulse gently and are announced.
2. Tap a relation → concepts are highlighted as possible targets; a dashed rubber band follows the
   pointer (or the focused candidate).
3. Tap the concept → the proposition is drawn and counted; the pair becomes inert.
4. Invalid taps are refused with a reason: "That relation already points somewhere."
5. Tap an edge to select it; Delete or the undo button removes it.
6. Constraints: each relation accepts **one input and one output**. This is not decoration — it keeps
    every edge owned by exactly one proposition, which is what makes the verdict colouring in 4.5
   well-defined.

**Keyboard and screen readers.** Tab through parts in reading order; Enter/Space selects; Escape
cancels; an `aria-live` region narrates "Rekursi selected — choose a relation" and "Proposition added".

**Phones.** Same canvas. Under 640 px, auto-layout uses two columns instead of six, the toolbar keeps
three buttons, labels enlarge on tap, and the feedback panel becomes a bottom sheet. Fit-to-width is the
default only when the labels remain legible; otherwise the board opens at readable zoom, centred on the
concept row.

**What we deliberately do not do.** No free placement, no panning as the primary interaction, no
decorative pan/zoom showing off. The task is the connections.

### 4.5 Feedback — paint the map

After a check, every edge on the canvas changes state, and the result sheet appears beside it (right
panel on desktop, bottom sheet on mobile). The canvas stays visible and coloured behind the sheet.

| State | Meaning | On the canvas | In the score |
|---|---|---|---|
| **Green** | In both maps | Solid mastery edge, both nodes tinted | Matched |
| **Red** | Drawn, but the material never says it | Solid misconception edge | Excessive — the misconception signal |
| **Dashed** | The material says it, you did not draw it | Ghost edge between the parts already on the board | Missed, raises the target |

The dashed edges are the part the prototype misses, and they are possible *because* every part is
pre-placed: the absent relation can be drawn between two nodes that are already there. Missing is the
more common failure (one measured run: 12 missing, 0 excessive), so it cannot be a footnote in a panel.

- Legend on the canvas, always visible while coloured.
- Counts in the sheet: "3 matched · 2 not in the material · 4 missed".
- Primary action after a check: **Try again**; secondary: **Continue to the post-test**.
- **Retries are unlimited.** After the first reveal they are practice; the attempt list labels them
  "after feedback", and the result reports the **first** attempt as the map score.
- The reference map is locked until after the first check, so the answer is never one click from the
  struggle. Opening it marks later attempts, as the prototype already does.

### 4.6 Post-test

Unchanged in substance: five parallel items, same topics, same confidence control. The framing changes
to "the same ideas, asked a different way".

### 4.7 Result

- Headline: **first-attempt map accuracy** — the one number the learner could not have copied.
- Pre/post with the four cells; the delta is labelled as learning after the corrected map.
- Progress across attempts ("42% → 100% in 3 attempts") as practice, not as achievement.
- "What to work on next": confident-and-wrong answers with what is true, and the relations never
  connected. Optional, collapsed until asked for.
- Every AI-derived number keeps the "not verified by a lecturer" line.

## 5. Design direction

- **The board is the only edge-to-edge surface in the product.** Everything else stays on the account
  grid (`max-w-5xl`, paper background, rounded-xl cards) so the canvas reads as "work" and the rest as
  chrome.
- **Drop the prototype's crimson.** On the old board, brand and danger are both red, so a relation pill
  reads as an alert. The account surface has purple brand, green mastery, red misconception, blue
  not-yet — verdict colours are then unambiguous. The board uses brand purple for *selection* only.
- **Type**: Bricolage display for screen titles; Geist for body; Geist Mono for counts and for the
  proposition text (`A --relation--> B`). Board labels 12–13 px, medium, tight leading; relation labels
  are already capped at three words by the prompt rules.
- **Motion**: rubber band follows the pointer; edges draw in over 200 ms; verdict colours transition
  over 180 ms; dashed ghosts draw on reveal. All of it off under `prefers-reduced-motion`, and nothing
  blocks interaction behind an entrance sequence.
- **One primary action per screen.** Before a check: Check. After: Try again. On the result: back to
  maps.

## 6. Data-model changes

`concept_map` gains, in `apps/api/src/lib/db/schema.ts` + `migrate.ts`:

- `sources` (JSON) — kind, label, character count, provenance per source, replacing the single `source`
  text (which stays as the combined transcript for the drafting call).
- `map_first_score` (real) — the first attempt's score, kept separately from the latest, so the result
  can report an uncopied number.
- `feedback_seen` (integer/timestamp) — when corrections were first shown; retries after it are practice.

The DDL is idempotent `CREATE TABLE IF NOT EXISTS`, so a new column needs an explicit
`ALTER TABLE … ADD COLUMN` guarded by a check of `PRAGMA table_info`, or a documented dev-only reset.
`tests/db.test.ts` inserts through Drizzle and will fail on drift, which is the guard.

## 7. What must be ported (Phase 0)

The ingest work exists on the local `feat/integrate-prototype`, 19 commits ahead of and 14 behind
`origin/dev`; it is **not** on this branch. The files are additive — none of them exist here — so the
work is a re-integration, not a merge:

| Area | Files | Note |
|---|---|---|
| Providers | `providers/contract.ts`, `registry.ts`, `http.ts`, `adapters/openai-compatible.ts`, `adapters/mistral-transcribe.ts` | Capability resolution stays in the registry; no vendor calls elsewhere |
| Ingest | `playground/ingest/audio.ts`, `playground/ingest/pdf.ts`, `playground/limits.ts` | Domain rules: accepted formats, size/length caps, "no speech" is an error, text-layer pages are never re-read by a model |
| Routes | `playground/http/ingest-routes.ts` (+ `urls.ts`) | `POST /transcribe`, `POST /extract/pdf`, `GET /ingest` (limits) — move under `apps/api/src/routes/` |
| Web | attachment list + provenance UI (11 files) | Redesigned per §4.1, not copied |
| Deps | `@napi-rs/canvas`, `pdfjs-dist` | Must stay external in the bun build (see `apps/api/package.json` build script) |
| Env | `ASR_PROVIDER`, `ASR_API_KEY`, `ASR_BASE_URL`, `ASR_MODEL`, `DOC_*` | `.env.example` already documents ASR; `MISTRAL_API_KEY` is present locally |

Call sites need adapting: this branch's `lib/llm.ts` talks to the vendor directly, while the ported code
expects `providers/registry.ts`. The minimum for v2 is to route transcription and page reading through
the registry and leave the chat path as it is; unifying all three is a follow-up.

## 8. Phases

| Phase | Delivers | Demoable result |
|---|---|---|
| **P0** Port ingest | Providers, ingest domain, routes, deps, env | Upload a recording → transcript; upload a PDF → text |
| **P1** Full-page board | Canvas at `100dvh`, pre-placed parts, click-to-connect, toolbar, keyboard, 2-column mobile layout | Rebuild a map the way the prototype intends |
| **P2** Feedback | Green/red/dashed edges, legend, result sheet, unlimited retries, first-attempt score | See what is wrong *on the map* |
| **P3** Source redesign | Drop zone, record, multi-source list, transcript confirmation, text collapsed | Attach a lecture as a file, nothing else |
| **P4** List and result | First-run teaching, resume states, "My maps", result copy | A first-time user knows what to do |
| **P5** Finish | Mobile, reduced motion, a11y pass, tests, status.md | Ship |

Rough order of magnitude: P0 half a day to a day (conflicts), P1 one to one and a half days, P2 half a
day to one, P3 half to one, P4 half, P5 one.

## 9. Risks

- **The port is the risk.** 70 files diverge across the two lineages. If P0 fights back, the honest
  fallback is to land the ingest files and route them, and keep the chat path unchanged.
- **ASR costs money per minute.** A 50-minute recording is not free. The daily quota already exists for
  drafting; transcription needs its own cap and a visible "this will transcribe 47 minutes" line.
- **Long jobs.** Transcribing and drafting take minutes. Today a closed tab loses the request. For v2
  the minimum is an honest stage indicator and a warning; a resumable server job is a later phase.
- **CI does not run on PRs to `dev`** (the workflow triggers on `main` only), so the integration branch
  has no automated gate. Worth fixing separately.
- **Two surfaces, one flow.** `/app` and `/maps` will drift unless `/app` becomes the no-account demo.
  Out of scope here, but it should not be left forever.

## 10. Non-goals for v2

Lecturer approval of a map, class comparison of maps, multi-language UI, offline use, and free placement
of parts. Each is either out of L1 scope or a deliberate constraint of Kit-Build.

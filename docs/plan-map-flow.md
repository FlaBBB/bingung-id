# Concept-map flow v2 — UX plan

Agreed 2026-11-30, revised the same day after reading `wip/ingest-audio-pdf`: **the prototype's source
flow is the product's source flow.** `docs/status.md` remains the source of truth for what works.

The first slice of P0 has landed: the provider layer and the two ingest routes (audio → transcript,
PDF → text) are on this branch, behind a session, with 29 ported tests. Nothing of the flow — material
persistence, the gate, the board, the feedback — is built yet.

Decisions taken in review:

1. Port the prototype's ingest and material flow rather than reimplement it — recordings and PDFs are
   the primary input.
2. Colour the map immediately after a check; retries are unlimited and free.
3. The board stays the same canvas on phones, with a zoomed layout.
4. Unlimited retries; the first attempt remains the learner's map score.

---

## 1. What was wrong with v1

| Symptom | Cause | Consequence |
|---|---|---|
| The map step was three dropdowns | Replaced a spatial task with a form | Removed the only thing the exercise does: arranging structure |
| A relation could serve several propositions | "Improvement" over the prototype | Made per-edge verdicts ambiguous, so the correction view could not be built |
| The source step was a paste box | Built from what one endpoint accepted | Asked for the one thing a student does not have |
| Feedback lived in a panel, not on the map | Screens were designed separately | The learner had to leave the artifact to learn what was wrong with it |

A second mistake, corrected here: v1 treated the source screen as a text field with an upload button,
when the prototype already treats material as **a list of sources with provenance, an edit step, and a
topic decision**. That is the flow to carry over.

## 2. The canonical prototype flow

From `wip/ingest-audio-pdf` (19 commits, now published). Every claim below is in that branch's code:

| Step | What happens | Endpoint |
|---|---|---|
| Attach | Recordings (`MediaRecorder` or upload), PDFs, `.txt`/`.md`, pasted text; several of each; each row removable | — |
| Read | Audio → transcript with detected language and billed seconds; PDF → text from the text layer, or a rendered page read by a vision model; each page labelled `text` or `vision` | `POST /transcribe`, `POST /extract/pdf` |
| Edit | Any source opens an editor; a correction is flagged `edited` | — |
| Gate | The model decides whether the material covers one subject. If it does not, the learner chooses topics: switches, the AI recommendation pre-selected, an off topic states *why*, at least one must stay on, and the button names what will be mapped | `POST /topics` |
| Build | Map + kit + five items in one request, focused on the chosen topics | `POST /pipeline` |
| Learn | Pre-test (confidence per item) → board → post-test → result | `/score/test`, `/diagnose` |

Two properties worth keeping deliberately:

- **The gate never blocks.** A gate reply that cannot be read falls back to "one subject" and the build
  proceeds. A learner is never stuck behind an analysis.
- **Provenance is attached to every source.** Pages, how many pages a model read, audio length and
  language, and whether the text was edited. Honesty rules in `AGENTS.md` require that a page read by a
  model is never passed off as a text layer.

Measured on that branch: a mixed 3-source request produced a 10-concept / 15-proposition map and five
items in one request, **93 s** total (81 s build, 12 s items).

## 3. What the account flow must add on top

The prototype stores everything in `localStorage`; the account has a database and a signed-in user. Four
consequences, and they are the reason the flow is not a straight copy:

1. **Material and map are separate things.** One attachment set can cover several topics, and the gate
   exists precisely because it usually does. Re-uploading and re-transcribing a 47-minute recording for
   the second topic is hostile and costs real money (ASR is billed per audio second). So material is
   stored once, and a map references it.
2. **Map another topic from the same material.** After a finished map, the learner sees the topics they
   did not map: "Map another topic from this lecture". No upload, no transcription, no cost.
3. **The expensive part must survive a closed tab.** Transcription and reading are paid work. The
   material is persisted *before* a build starts, so a failure or a closed tab costs the build only.
4. **The 81 s build should hide behind the baseline test.** Items take ~12 s, the map ~81 s. Generate the
   items first, let the learner start the pre-test, and build the map while they answer. The wait stops
   being a wall, and the board is ready when the test ends. If the build fails, the pre-test answers are
   kept and a retry is offered on the board step.

## 4. The revised flow

| # | Screen | The learner's question | What the screen answers |
|---|---|---|---|
| 1 | **My maps** | "Where do I start?" | Attach a lecture; unfinished runs; how each map went; materials with topics left unmapped |
| 2 | **Attach** | "Will it take my recording?" | Drop zone + Record; a list of sources; text collapsed underneath |
| 3 | **Review** | "Did it hear me right?" | Per-source text, editable, with provenance; what the caps did |
| 4 | **Topic** (conditional) | "Which part should this map cover?" | The gate: switches, recommendation, why; button names the outcome |
| 5 | **Baseline test** | "Why am I tested before being taught?" | A baseline, not an exam; the map builds while you answer |
| 6 | **Build the map** | "What am I supposed to do?" | Parts are placed; connect concept → relation → concept |
| 7 | **Check** | "How did I do?" | Score only, no corrections yet |
| 8 | **Feedback** | "What did I get wrong?" | Green, red and dashed edges on the map itself |
| 9 | **Post-test** | "Did it stick?" | Parallel questions, after the corrected map |
| 10 | **Result** | "Where am I?" | First-attempt map accuracy, pre/post, what to fix, "map another topic" |

Steps 3 and 4 are conditional in presentation, not in logic: a single clean text source skips the
review screen (nothing to review) and a coherent material skips the gate.

## 5. Screen specifications

### 5.1 My maps (`/maps`)

- **First run teaches.** One sentence of purpose, three steps (attach → rebuild → see), a primary
  "Attach a lecture" and a secondary "See how it works" (demo). No empty table.
- **Returning runs** are two lists, because they are two different things:
  - **Maps**: title, topic, "Stopped at: rebuild the map", first-attempt accuracy, last activity, one
    primary action — "Continue".
  - **Materials**: what was attached and when, how many topics were found and how many were mapped,
    with "Map another topic" on the ones with topics left.
- Rename the destination **My maps**. "Concept map" is the researcher's term; it survives in the
  explainer and the result, not in the navigation.
- Progress over time is the reason to return: first-attempt accuracy across maps, not a post-test
  average that retries can inflate.

### 5.2 Attach

- Hero: a large dashed drop zone ("Drop a recording or slides") plus **Record** (`MediaRecorder`) for
  "I'm in class right now".
- The list accepts several of each kind; each row shows kind, name, duration or page count, state
  (uploading → transcribing → reading → ready → failed) and, once processed, provenance.
- **Text is a disclosure at the bottom** — "Or paste text". Never the first thing on the screen.
- Sticky footer: "Continue · 2 sources", with the limits inline.
- Failures are specific: "We couldn't hear enough speech in this recording" beats "upload failed".
- Privacy, once: your material is yours, only you can see it, deleting a map or a material deletes it.

### 5.3 Review

- One card per source: the extracted text, editable, with its provenance label kept visible.
- Editing marks the source `edited`; a map built before the edit is labelled stale with a rebuild action.
- **Caps are shown as facts, not errors.** `MAX_INPUT_CHARS` (256k) accepted on attach,
  `MAX_WORKING_CHARS` (60k) mapped at a time. When `material.truncated`, say exactly what was mapped and
  what was left out — never drop material silently.
- Pages a model read are labelled per page.

### 5.4 Topic gate (conditional)

- Appears **only when the analysis says the material is mixed**, and only after the review step — not
  as a surprise after pressing Build.
- Copy is plain: "This material covers 3 topics. Which should this map be about?" Not "mixed: true".
- Each topic is a switch; the recommendation is pre-selected; an off topic states why in the
  recommendation's own words; at least one stays on; the primary button names the outcome
  ("Map Big O notation").
- **Recommend one topic per map.** The quality rubric punishes a single map with disconnected clusters,
  and two unrelated topics is exactly that shape. Extra topics become separate maps through
  "Map another topic", which the account can offer for free.
- A failed gate never blocks: fall back to "one subject" and build.

### 5.5 Baseline test

- Reframe the intro: "Five quick questions first. Wrong answers are expected — this is how we know what
  to explain."
- Confidence stays ("I'm sure" / "Guessing"), with the reason stated once.
- The map builds in the background while the learner answers; a quiet line says so, and failure is
  reported on the board step, not as a dialog over the test.

### 5.6 Build the map — the core screen

**Layout.** Full-bleed canvas at `100dvh` minus the header. No page scroll, no card, no heading block
above the canvas. Chrome floats:

- top-left: counts — `8 connected · 24 parts`;
- top-right: **Show the reference** — disabled until the first check;
- bottom-centre toolbar: auto-layout, −, zoom %, +, fit, undo;
- bottom-right: primary — **Check my map**.

**Node roles.** Distinguishable by role, not colour alone: concepts are solid surface cards with ink
text and a 2 px left rule; relations are pills with a dashed border and a connector glyph; a connected
relation is brand-tinted and shows both sides.

**Interaction** (pointer, touch and keyboard):

1. Tap a concept → relations with a free input are highlighted and announced.
2. Tap a relation → concepts become possible targets; a dashed rubber band follows the pointer or the
   focused candidate.
3. Tap the concept → the proposition is drawn and counted; the pair becomes inert.
4. Invalid taps are refused with a reason ("That relation already points somewhere").
5. Tap an edge to select; Delete or undo removes it.
6. Each relation accepts **one input and one output**. This is what keeps every edge owned by exactly
   one proposition, which makes the verdict colouring below well-defined.

**Keyboard and screen readers.** Tab through parts in reading order; Enter/Space selects; Escape
cancels; an `aria-live` region narrates "Rekursi selected — choose a relation" and "Proposition added".

**Phones.** Same canvas. Under 640 px, auto-layout uses two columns, the toolbar keeps three buttons,
labels enlarge on tap, and feedback becomes a bottom sheet. The board opens at a readable zoom centred
on the concept row rather than fit-to-width.

### 5.7 Check and feedback

Check is blind: score only, no corrections. After the first check, the map is painted:

| State | Meaning | On the canvas | In the score |
|---|---|---|---|
| **Green** | In both maps | Solid mastery edge, both nodes tinted | Matched |
| **Red** | Drawn, but the material never says it | Solid misconception edge | Excessive — the misconception signal |
| **Dashed** | The material says it, you did not draw it | Ghost edge between parts already on the board | Missed, raises the target |

- Dashed ghosts are possible *because* every part is pre-placed, and they matter: one measured run had
  12 missing against 0 excessive.
- Legend always visible while coloured; sheet counts "3 matched · 2 not in the material · 4 missed".
- After a check: **Try again** (primary), **Continue to the post-test** (secondary).
- Retries are unlimited and labelled "after feedback"; the result reports the **first** attempt as the
  map score.
- The reference is locked until after the first check, so the answer is never one click from the
  struggle.

### 5.8 Result

- Headline: **first-attempt map accuracy** — the number that could not have been copied.
- Pre/post with the four cells; the delta is labelled as learning after the corrected map.
- Attempts as practice ("42% → 100% in 3 attempts").
- "What to work on next": confident-and-wrong answers with what is true, and the relations never
  connected. Collapsed until asked for.
- Provenance of the map: which sources, and which pages a model read.
- Next action: **Map another topic from this material** when topics remain, otherwise "Back to my maps".

## 6. Data model

| Table | Holds | Why |
|---|---|---|
| `material` | `id`, `user_id`, `sources` (JSON: kind, label, text, provenance, `edited`), `attached_chars`, `working_chars`, `truncated`, `created_at` | Uploaded and transcribed once; reusable across topics; the expensive artifact survives a closed tab |
| `topic_set` (or a column on `material`) | The gate's topics, which were mapped, and the recommendation | Lets "map another topic" list what is left without re-analysing |
| `concept_map` | `id`, `user_id`, `material_id`, `topics` (JSON), `title`, `payload` (map, kit, items, pre/post, attempts, diagnosis), `status`, `map_first_score`, `map_attempts`, `map_score`, timestamps | One map = one run on one topic; the list and the result read the denormalised columns |

`concept_map.source` (a single transcript) is replaced by `material_id` + `topics`. The DDL is
idempotent `CREATE TABLE IF NOT EXISTS`, so new tables are free; a removed column needs a documented
dev reset or an `ALTER TABLE` guarded by `PRAGMA table_info`. `tests/db.test.ts` is the drift guard.

## 7. What must be ported (Phase 0)

The prototype flow exists on `origin/wip/ingest-audio-pdf`, 19 commits based on an older layout, 14
behind `dev`. None of these files exist on the account branch, so the work is a re-integration, not a
merge.

| Area | Files | Note |
|---|---|---|
| Providers | `providers/{contract,registry,http}.ts`, `adapters/{openai-compatible,mistral-transcribe}.ts` | Capability resolution stays in the registry; no vendor call in a route |
| Ingest | `playground/ingest/{audio,pdf}.ts`, `playground/limits.ts` | Accepted formats, caps, "no speech" is a 422, a text-layer page never costs a vision call |
| Multi-source domain | source parsing/joining, `MAX_INPUT_CHARS` / `MAX_WORKING_CHARS`, truncation reporting | Evidence spans must be found in their own source; caps split |
| Topics | the gate's analysis + choice handling (`POST /topics`) | Never blocks a build |
| Pipeline | `POST /pipeline` (map + items in one request), or `/items` + `/extract` when the build is overlapped with the pre-test | The overlap in §3.4 needs the split form |
| Routes | `playground/http/{ingest-routes,urls}.ts` | Move under `apps/api/src/routes/`; the prefix is one constant |
| Deps | `@napi-rs/canvas`, `pdfjs-dist` | Must stay external in the bun build |
| Env | `ASR_PROVIDER`, `ASR_API_KEY`, `ASR_BASE_URL`, `ASR_MODEL`, `DOC_*`, caps | `MISTRAL_API_KEY` is present locally |
| Web | `MaterialList`, `SourceInputs`, `TopicGate` | Behaviour reference only — the account screens are rebuilt in the landing language |

Call sites need adapting: this branch's `lib/llm.ts` calls the vendor directly, while the ported code
expects `providers/registry.ts`. The minimum is transcription and page reading through the registry;
unifying chat is a follow-up.

## 8. Phases

| Phase | Delivers | Demoable result |
|---|---|---|
| **P0** Port the flow's API | Providers, ingest, caps, topics, pipeline, routes, deps, env | Upload a recording → transcript; PDF → text; mixed sources → topics |
| **P1** Material persistence | `material` table + routes, sources saved before build | Close the tab after upload; the material is still there |
| **P2** Attach + review + gate UI | Drop zone, record, source list, edit, provenance, caps, gate | Attach a lecture, fix a name, choose a topic |
| **P3** Full-page board | Canvas at `100dvh`, pre-placed parts, click-to-connect, toolbar, keyboard, 2-column mobile | Rebuild a map the way the prototype intends |
| **P4** Feedback | Green/red/dashed edges, legend, result sheet, unlimited retries, first-attempt score | See what is wrong *on the map* |
| **P5** List, result, reuse | First-run teaching, resume, "map another topic", result copy | A first-time user knows what to do; a second topic costs nothing |
| **P6** Finish | Mobile, reduced motion, a11y, tests, `status.md` | Ship |

Order of magnitude: P0 one to one and a half days (conflicts), P1 half, P2 one, P3 one to one and a
half, P4 half to one, P5 half to one, P6 one.

## 9. Risks and open issues

- **The port is the risk.** 70 files diverge between the two lineages. If P0 fights back, the fallback is
  ingest only, with the source screen built on text while the rest of the flow lands.
- **93 s is a long time.** Overlapping the build with the pre-test is the main mitigation; a resumable
  server job is the real fix and belongs in a later phase.
- **ASR costs money per minute.** Transcription needs its own daily cap, separate from drafting, and the
  UI should say what a 47-minute recording will transcribe.
- **Caps will be hit by real material.** A 3-hour recording or five decks exceed the 60k working cap.
  Topic selection is the tool for cutting it down; the UI must say what was mapped.
- **`status.md` on `wip/ingest-audio-pdf` contradicts itself** about the gate: one row says the UI is
  built and verified, a later row says "UI for the gate is not built yet (backend + tests only)". The
  code has `TopicGate.tsx`, imported and rendered. Whichever is true must be settled before porting,
  because `status.md` is declared the source of truth.
- **CI does not run on PRs to `dev`** (the workflow triggers on `main` only), so the integration branch
  has no automated gate.
- **Two surfaces, one flow.** `/app` and `/maps` will drift unless `/app` becomes the no-account demo.

## 10. Non-goals for v2

Lecturer approval of a map, class comparison of maps, multi-language UI, offline use, and free placement
of parts.

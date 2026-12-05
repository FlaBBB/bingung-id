# PRD — Drafting harness (read this before touching extraction)

Status: active · Owner: L1 pipeline · Last updated 2026-12-02

This is the contract for how the product turns a transcript into a concept map. It exists because the
first version surfaced model failures to the user ("Draft rejected: near-duplicate concept label(s)…")
for mistakes the user cannot fix. That is a harness bug, not an input error.

## 1. Goal

A learner pastes or uploads a lecture and always gets a usable map. The AI may fail; the harness may not.

Non-goals: guaranteeing pedagogical quality (lecturer approval is L2), replacing the lecturer's judgement,
or hiding that a map is machine-made.

## 2. Invariants

1. **Never a fake map.** `problems[]` is telemetry for the operator and the repair loop; the UI shows a
   labelled failure with a retry when extraction does not work out. What it must never do is fill the gap
   with a map the model did not write: a learner cannot tell such a map from a real one, and every diagnosis
   built on it is noise.
2. **Deterministic repair before model repair.** The order is: `normaliseDraft` → `pruneUngrounded` →
   `validateDraft` (buildable) → `qualityProblems` (the map-quality rubric in `lib/quality.ts`, from
   `docs/research/concept-map-quality.md` §4.1). Anything a script can fix (merged labels, duplicate
   triples, self-links, orphan concepts) must never cost a model call. What a script cannot decide is
   *reported*, not silently removed: evidence that exists but names neither end of its relation (E2) goes
   back as feedback, because pruning it once cut a supported edge out of a connected map and the rubric then
   rejected the map for being disconnected.
3. **Feedback is stage-targeted.** Concept problems go back to the concept prompt; relation problems go to
   the relation prompt. Both prompts accept a `REPAIR:` block listing the exact failures.
4. **Bounded loop, then the best draft, then an honest failure.** At most `MAX_DRAFT_ATTEMPTS = 3` model
   passes. When none meets the rubric, the buildable model draft with the fewest rubric problems is returned
   with `problems` listed: a lecture map with one weak link teaches more than nothing. When no pass was
   buildable at all, `draft` is `null`, the route returns `map: null`, and the UI says the map could not be
   built and offers to build again. There is no extractive fallback: co-occurrence links ("terjadi berkaitan
   dengan program") look like a map and teach nothing.
5. **Grounding is non-negotiable.** Every relation must be supported by a verbatim span from the
   transcript, or by both concept labels occurring in it. Unsupported relations are dropped and counted
   (`dropped`).
6. **A connector card has one input and one output.** The kit ships one link card per proposition, even when
   the same verb recurs, and the board refuses to reuse a card for a second edge.
7. **The LLM never scores.** Scoring is deterministic (`diagnose`, `scoreTest`). No model call may produce
   a number a learner sees.
8. **Three stages, not one.** Concepts first, then terminology (an evidence loop over the open web), then
   relations restricted to those concept keys. Evidence from the literature: decomposed prompting beats a
   single end-to-end prompt for concept-map extraction (Galletti, Blin & Ilkou, LDK 2025) — and a transcript
   from ASR is not authority on how its own terms are spelled, so the middle stage checks them against
   outside sources before anything is drafted from them.
9. **The evidence loop is free in what it asks, bounded in what it spends.** The model chooses per turn
   between `search`, `read` and `finish`; the harness owns the caps (10 turns, 8 tool calls, 90 s per
   **build**, shared by every repair attempt), refuses a URL that did not appear in a result, and reads the
   final answer through the same deterministic rewrite rules (`applyRewrites`: confidence floor, 1–4 words,
   no collisions, keep the lecturer's language). A spent budget never fails the build: terminology is
   decided once per build, and a loop that cannot answer falls back to a single call.
10. **The harness records what it did.** Every build writes a process trace (stages, tools, guards, rubric
    failures, rewrites) and stores it with the run, along with a failure report for every tool call that
    failed and every model stage that threw. A page that could not be read is a result of the build, not a
    line in a log nobody opens.
11. **Honesty labels travel with the data.** `basis: "ai_reference"` and the unverified-map disclaimer are
   returned by the API; the UI renders the returned string.

## 3. Pipeline

```mermaid
flowchart TD
    A[transcript / pdf / audio] --> B[concept pass]
    B --> C[normaliseDraft]
    C --> M{terminology loop}
    M -->|search| S[web search]
    M -->|read| R[page fetch]
    S --> M
    R --> M
    M -->|finish + applyRewrites| D[relation pass]
    D --> E[pruneUngrounded]
    E --> F{validateDraft + qualityProblems}
    F -- problems --> G[feedback to the failing stage]
    G --> B
    F -- clean --> H[map + kit]
    F -- 3 attempts, some buildable --> K[best buildable draft, problems listed]
    K --> H
    F -- 3 attempts, none buildable --> I[draft: null, problems listed]
    I --> L[UI: labelled failure, build again]
    H --> J[UI: reference map + pre/post questions]
```

The loop in the middle is `lib/research.ts`: the model picks one action per turn (`search`, `read`,
`finish`), the harness executes it and appends a bounded observation to the next prompt. The caps live on the
build (`RECONCILE_TURNS` 10, `RECONCILE_TOOLS` 8, `RECONCILE_MS` 90 000), so a repair attempt cannot multiply
them, and `RECONCILE_LOOP=off` restores the single search-then-read call that remains the A/B baseline.

## 4. Failure taxonomy

| Failure | Guard | Fallback | What the user sees |
|---|---|---|---|
| Same idea labelled twice ("Big O" / "Big O notation") | `normaliseDraft` merges by normalised containment | — | nothing |
| Duplicate triple / self-link | `normaliseDraft` drops | — | nothing |
| Concept unused by any relation | `normaliseDraft` drops it | — | nothing |
| Relation not supported by the transcript | `pruneUngrounded` drops it | — | `dropped` in the API, no UI noise |
| Sentence-length label, too few concepts, no prose | `validateDraft` → repair prompt | attempt 2, 3 | nothing |
| Weak map: vacuous/generic links, hub concept, disconnected parts, no root, flat hierarchy, no cross-link, label not in the transcript | `qualityProblems` → repair prompt | attempt 2, 3, then best draft | nothing |
| Model returns invalid JSON | parse error → repair prompt | attempt 2, 3 | nothing |
| Model reply cut at the token limit | `finishReason` recorded as `reply.truncated`; the relation budget scales with the proposition target (1200 + 220 × max, cap 5 200) | the same call retries at a lower effort, then with no reasoning at all | nothing |
| Reasoning eats the whole drafting budget | reasoning allowance capped per effort (4k at `low`) and the ladder ends with `reasoning_effort: "none"` (never omitted: an omitted field is the model's default, which reasons); the empty rung is traced as `reasoning.exhausted`; once reached, the process stays there | next call starts without reasoning | nothing |
| A page or a search cannot be read | public-address guard, 8 s/page, "not a readable page"; the failure is recorded | the snippet stands in for the page; the run's failure report names it | nothing in the map; the run screen lists it |
| A PDF is longer than one read | the page window: 20 pages per read, 40 per build, 2 documents per build; the window is read and the rest is named | the next window (`"pages": "21-36"`), another result, or finish | nothing — a partial read is a result, not a failure |
| Model returns nothing buildable in three passes | — | `draft: null` | "No usable map after 3 attempts — the model failed, not your transcript. Press Build again." |
| Model unreachable / timeout | route returns 502/504; each ladder rung gets its own 90 s inside the build's 300 s | — | error with the request id; retry is an infrastructure action |
| Terminology loop runs out of turns/tools/time | `research.budget` guard in the trace; forced finish without tools | the forced answer, or the single call | nothing |
| Transcript too short/long | `transcriptProblem` | — | actionable limit message |

## 5. Tooling contract (ingest)

The same invariants apply to every input type. A tool may not invent text.

| Input | Status | Contract |
|---|---|---|
| Pasted text / `.txt` / `.md` | built | sent as-is, `MAX_TRANSCRIPT_CHARS` applies |
| PDF | built (`POST /api/ingest/pdf`) | text layer first; a page without one is read by vision when configured, and labelled "vision"; no page is ever OCR-guessed silently. Pictures inside a page that *has* a text layer (the diagram on a slide) are read separately and marked `[picture n on page p]`, under their own budget (`MAX_PDF_IMAGES`) and **largest first** — a deck's diagrams are usually the biggest images, while page order would spend the budget on a header; the reply carries per-page provenance, so a slide we could not read is visible instead of silently absent |
| Audio | built (`POST /api/ingest/transcribe`) | Mistral Voxtral; returns text, language, duration and the notation it kept. A transcript that fails the length/quality gate is the speech error, not a fake map. AMR/3GP/AAC/Opus are accepted: they are what an Android recorder and a phone voice memo produce |
| Picture (PNG/JPEG/WebP/GIF) | built (`POST /api/ingest/image`) | the whiteboard photo and the screenshot of a slide. One vision call; the bytes decide the format, HEIC/AVIF are refused with "share it as JPEG". The text it returns is the only evidence the drafting step may quote |
| DOCX / PPTX | built (`POST /api/ingest/office`) | read from the package's own XML: headings, bullets, tables and slides keep their order and shape, no model call. Pictures and SmartArt inside the package are **counted, not read** and the reply says so; a picture-only deck is refused with "export it to PDF" (the PDF path reads pictures). Legacy `.doc`/`.ppt` are refused by name |
| Web page | built, **terminology only** | the evidence loop searches and reads pages to settle how a term is spelled (`lib/web.ts`, `lib/research.ts`). A page may never become material: every relation still needs a verbatim span from the uploaded lecture |
| Web PDF | built, **terminology only** | the same rule as an uploaded PDF: the text layer is read for free, and a page without one goes to vision (`documentBinding`). Caps: 10 MB, 20 pages per read, 4 vision pages per document, 20 s per document; per build, two documents, 40 pages and six vision pages. A long document is **read in windows** — the first 20 pages come back with the rest named, and the model may ask for `"pages": "21-36"` instead of losing the source. A PDF that cannot yield any text is a reported failure, and the loop picks another result |

Every new ingest path must end at the same build pipeline (`/api/runs` for the workbench, `/api/build` for the
account flow); none may bypass grounding or the repair loop.

## 6. Prompt rules (do not delete)

Current version: `extract-17` (`lib/prompt.ts`). The checks behind every rule are in `lib/quality.ts`; the
evidence and thresholds are in `docs/research/concept-map-quality.md`. Every prompt edit bumps the version —
past and future maps are only comparable when the rules that produced them are named.

- Concept stage returns `focusQuestion`, `root` (the most general concept) and the concepts. Size scales with
  the material (`sizeTargets`), with both a soft target and hard bounds the rubric reads: under 400 words
  **6–8 concepts** (hard 5–9), under 1500 **8–12** (hard 6–14), longer **10–15** (hard 8–20).
- Concepts: 1–4 words in the lecturer's own words, unique, no sentences, technical notation preserved
  (`O(1)`, `O(N²)`); include the intermediate concepts that stop one concept becoming a hub. When the lecture
  enumerates kinds of one idea, keep the category and every kind — the enumeration is the map's spine.
- Relations: only extracted keys; one connected map; at most **4** propositions into one concept and at most
  **6** out of it (a category with four kinds plus what it measures legitimately opens five or six); at least
  3 levels below the root; at least one cross-link once the map has 9+ concepts (below that it is a tree by
  definition and a forced cross-link is an invented edge); at most one proposition per concept pair.
- **Spine first**: when the lecture says "ada empat…", "jenisnya…", "contohnya…", every kind hangs from the
  category with the same link. A kind connected only to its effect is a broken map, and rubric C7 flags an
  unparented family when the transcript carries an enumeration cue.
- Links: a specific phrase that reads as a sentence, not a full sentence (the `SENTENCE` check, not a word
  count). Never a literal translation of the English verb (`mengilustrasikan`, `menggambarkan`,
  `mendemonstrasikan` → `adalah contoh`; `menggantikan` → `dapat diganti dengan`); never a co-variation label
  (`bertambah seiring`, `seiring dengan`); never a link that repeats a node label. Tier A ("terkait",
  "melibatkan") is banned, Tier B ("adalah", "memiliki") is capped at a quarter, Tier C verbs ("meningkat",
  "tumbuh") need their complement; the same link at most twice.
- **Terminology** (the loop): one action per reply — `search`, `read` or `finish` — with a one-line `thought`. A `read` may name a page window (`"pages": "1-20"`); a partial read says which pages it covered and what is left.
  A rewrite carries `canonical`, `confidence`, `reason` and `basis`; only what the evidence supports is
  rewritten, the lecturer's language is kept, and terms that are already correct are left alone. A URL must
  have appeared in a result this build.
- Evidence: verbatim 8–25 word span from the transcript; never meta-talk ("di video ini…"). A proposition
  whose evidence names neither end of the relation (E2) is reported, not pruned; a label that is notation
  (`O(N²)`) is exempt from that wording check, because the lecture spells it out in words.
- Repair block: list the exact problems from the previous attempt; never restate generic advice.
- Temperature 0 for extraction and relations.
- Reasoning: JSON drafting uses `LLM_JSON_EFFORT` (default `low`) with a **capped allowance** (0 / 4 000 /
  14 000 by effort) and an effort ladder that ends with `reasoning_effort: "none"`. A relation reply that is
  cut at the limit is recorded as `reply.truncated`, a rung that returned no text as `reasoning.exhausted`, and
  the term budget scales with the proposition target.

## 7. Acceptance criteria

- Unit: `draft.test.ts` (loop, best-draft rule, routing, null-draft failure), `kit.test.ts` (normalise,
  prune, gate), `quality.test.ts` (rubric on the weak and the good Big O map, the enumeration spine, the
  category fan-out, notation labels), `llm-parse.test.ts` (parsers, envelope, the reasoning ladder),
  `research.test.ts` (the evidence loop against a scripted model), `web.test.ts` (page text, the SSRF guard,
  evidence formatting), `trace.test.ts` (the trace sink and redaction), `prototype-runs.test.ts` (stored runs
  and their failure report).
- Live: `bun run eval:maps` drafts every lecture in `test-transcripts/` with the production pipeline and
  scores it with the rubric plus an LLM judge from another model family (§4.2–4.3 of the research note).
  Target: no HARD failure, verdict GOOD or ACCEPTABLE on every transcript. The judge is uncalibrated; use
  it as a regression signal.
- UI: a model failure renders the labelled retry message the build surface returns (the workbench's New run
  screen shows it verbatim), never a sketch map and never a raw error code.
- No regression: `bun run test`, `bun run typecheck`, Docker image healthy.

## 8. Metrics to watch

| Metric | Why | Target |
|---|---|---|
| `attempts` distribution | prompt/guard health | ≥90% of builds at attempt 1 |
| `dropped` per build | grounding pressure | report, do not target 0 blindly |
| no-map rate (`draft: null`) | harness quality | <5% of builds |
| extraction latency | demo reliability | 88 s measured for the 4 820-word Big O lecture (3 attempts); keep a build under ~3 minutes |
| loop turns / tools per build | how much research the stage needs | report; most builds should finish in 1–3 turns and 0–2 tool calls |
| run failure count | tool/provider health | 0 model failures; a failed page is reported and is not a build failure |

## 9. How to change this safely

1. Change a prompt → bump `PROMPT_VERSION`.
2. Add a guard → add a unit test for the failure it catches, and decide whether it is repair (script) or
   feedback (model).
3. Add an ingest tool → route it through the same pipeline; never let it bypass grounding.
4. Change the evidence loop → keep the caps on the **build** (not the attempt), keep the final answer going
   through `applyRewrites`, and add a case to `tests/research.test.ts` for the new exit.
5. Add a tool or a stage that can fail → make it part of the run's failure report (`failuresFromTrace`), not
   only a trace line. `tests/prototype-runs.test.ts` is where that is checked.
6. Never reintroduce a user-facing "please retry" for model output; fix the harness instead.

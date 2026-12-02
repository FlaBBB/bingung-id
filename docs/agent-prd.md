# PRD — Drafting harness (read this before touching extraction)

Status: active · Owner: L1 pipeline · Last updated 2026-11-27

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
   triples, self-links, orphan concepts) must never cost a model call.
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
8. **Two stages, not one.** Concepts first, then relations restricted to those concept keys. Evidence from
   the literature: decomposed prompting beats a single end-to-end prompt for concept-map extraction
   (Galletti, Blin & Ilkou, LDK 2025).
9. **Honesty labels travel with the data.** `basis: "ai_reference"` and the unverified-map disclaimer are
   returned by the API; the UI renders the returned string.

## 3. Pipeline

```mermaid
flowchart TD
    A[transcript / pdf / audio] --> B[concept pass]
    B --> C[normaliseDraft]
    C --> D[relation pass]
    D --> E[pruneUngrounded]
    E --> F{validateDraft + qualityProblems}
    F -- problems --> G[feedback to the failing stage]
    G --> B
    F -- clean --> H[map + kit]
    F -- 3 attempts, some buildable --> K[best buildable draft, problems listed]
    K --> H
    F -- 3 attempts, none buildable --> I[draft: null, problems listed]
    I --> L[UI: labelled failure, build again]
    H --> J[UI: reference map, labelled]
```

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
| Model returns nothing buildable in three passes | — | `draft: null` | "No usable map after 3 attempts — the model failed, not your transcript. Press Build again." |
| Model unreachable / timeout | route returns 502/504 | — | error with the request id; retry is an infrastructure action |
| Transcript too short/long | `transcriptProblem` | — | actionable limit message |

## 5. Tooling contract (ingest)

The same invariants apply to every input type. A tool may not invent text.

| Input | Status | Contract |
|---|---|---|
| Pasted text / `.txt` / `.md` | built | sent as-is, `MAX_TRANSCRIPT_CHARS` applies |
| PDF | planned | text layer only; a scanned PDF must be rejected with "no text layer", never OCR-guessed silently. Same limit after extraction |
| Audio | planned | transcription endpoint returns text + duration; if the transcript fails the length/quality gate, the user gets the speech error, not a fake map |
| Web page / video URL | considered | only as a source of a transcript; no browsing during extraction, nothing used that the shown transcript does not contain |

Every new ingest path must end at the same `/api/extract` pipeline; none may bypass grounding or the repair
loop.

## 6. Prompt rules (do not delete)

Current version: `extract-6` (`lib/prompt.ts`). The checks behind every rule are in `lib/quality.ts`; the
evidence and thresholds are in `docs/research/concept-map-quality.md`.

- Concept stage returns `focusQuestion`, `root` (the most general concept) and the concepts. Size scales with
  the transcript (`sizeTargets`): under 400 words 7–9 concepts, under 1500 words 8–12, longer 10–15.
- Concepts: 1–4 words in the lecturer's own words, unique, no sentences, technical notation preserved
  (`O(1)`, `O(N²)`); include the intermediate concepts that stop one concept becoming a hub.
- Relations: only extracted keys; every concept used; one connected map; at most 4 propositions into or out of
  one concept; at least 3 levels below the root and at least one cross-link between branches once there
  are 8+ concepts; at most one proposition per concept pair.
- Links: a specific verb phrase of 1–3 words that reads as a sentence. Never a literal translation of the
  English verb (`mengilustrasikan`, `menggambarkan`, `mendemonstrasikan` → `adalah contoh`; `menggantikan` →
  `dapat diganti dengan`); never a co-variation label (`bertambah seiring`, `seiring dengan`). Never Tier A
  ("terkait", "melibatkan", "berhubungan dengan"); at most a quarter Tier B ("adalah", "memiliki",
  "menggunakan", "termasuk"…); Tier C verbs ("meningkat", "tumbuh") need their complement ("tumbuh sebanding
  dengan"); the same link at most twice. Prefer dynamic propositions (cause, condition, consequence) and the
  relations a confused student would get wrong.
- Evidence: verbatim 8–25 word span from the transcript; never meta-talk ("di video ini…").
- Repair block: list the exact problems from the previous attempt; never restate generic advice.
- Temperature 0 for extraction and relations.
- Reasoning effort is configurable, but JSON drafting uses `LLM_JSON_EFFORT` (default `low`): at `max` the
  model can spend the entire completion budget thinking and emit no JSON at all. A truncated call degrades
  once more inside `chatJson`, so effort never becomes a user-visible failure.

## 7. Acceptance criteria

- Unit: `draft.test.ts` (loop, best-draft rule, routing, null-draft failure), `kit.test.ts` (normalise,
  prune, gate), `quality.test.ts` (rubric on the weak and the good Big O map from the research note),
  `llm-parse.test.ts` (two-stage parsers, envelope).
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
| extraction latency | demo reliability | <15 s for a 30-minute lecture |

## 9. How to change this safely

1. Change a prompt → bump `PROMPT_VERSION`.
2. Add a guard → add a unit test for the failure it catches, and decide whether it is repair (script) or
   feedback (model).
3. Add an ingest tool → route it through the same pipeline; never let it bypass grounding.
4. Never reintroduce a user-facing "please retry" for model output; fix the harness instead.

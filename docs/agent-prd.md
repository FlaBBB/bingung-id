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

1. **No user-facing model failure.** `problems[]` is telemetry for the operator and the repair loop. It may
   appear in the UI only as a labelled fallback notice, never as a dead end that asks the user to retry the
   model by hand.
2. **Deterministic repair before model repair.** The order is: `normaliseDraft` → `pruneUngrounded` →
   `validateDraft`. Anything a script can fix (merged labels, duplicate triples, self-links, orphan
   concepts) must never cost a model call.
3. **Feedback is stage-targeted.** Concept problems go back to the concept prompt; relation problems go to
   the relation prompt. Both prompts accept a `REPAIR:` block listing the exact failures.
4. **Bounded loop, then a real fallback.** At most `MAX_DRAFT_ATTEMPTS = 3` model passes. When all fail,
   `fallbackDraft()` builds a map from the transcript's repeated terms and the sentences that mention them.
   The response carries `fallback: true` and the UI says so.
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
8. **Honesty labels travel with the data.** `basis: "ai_reference"` and the unverified-map disclaimer are
   returned by the API; the UI renders the returned string. A fallback map is labelled as a fallback.

## 3. Pipeline

```mermaid
flowchart TD
    A[transcript / pdf / audio] --> B[concept pass]
    B --> C[normaliseDraft]
    C --> D[relation pass]
    D --> E[pruneUngrounded]
    E --> F{validateDraft}
    F -- problems --> G[feedback to the failing stage]
    G --> B
    F -- clean --> H[map + kit]
    F -- 3 attempts failed --> I[fallbackDraft: transcript terms]
    I --> H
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
| Model returns invalid JSON | parse error → repair prompt | attempt 2, 3 | nothing |
| Model fails all three passes | — | `fallbackDraft` (no LLM) | warning banner: "Fallback map… rough sketch" |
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

Every new ingest path must end at the same `/api/extract` pipeline; none may bypass grounding, the repair
loop, or the fallback.

## 6. Prompt rules (do not delete)

- Concepts: 6–10, 1–3 words, unique, no sentences, technical notation preserved (`O(1)`, `O(N²)`).
- Relations: 1–3 word verb, only extracted keys, 8–12 propositions, every concept used, no duplicate triple,
  one connected map.
- Evidence: verbatim 8–25 word span from the transcript; never meta-talk ("di video ini…").
- Repair block: list the exact problems from the previous attempt; never restate generic advice.
- Temperature 0 for extraction and relations.
- Reasoning effort is configurable, but JSON drafting uses `LLM_JSON_EFFORT` (default `low`): at `max` the
  model can spend the entire completion budget thinking and emit no JSON at all. A truncated call degrades
  once more inside `chatJson`, so effort never becomes a user-visible failure.

## 7. Acceptance criteria

- Unit: `draft.test.ts` (loop, routing, extractive fallback), `kit.test.ts` (normalise, prune, gate),
  `llm-parse.test.ts` (two-stage parsers, envelope).
- Live smoke on a 29k-character lecture: `attempts ≤ 3`, `dropped` reported, `problems: []` or `fallback: true`,
  duration recorded.
- UI: a model failure never renders "Draft rejected"; the fallback banner appears only with `fallback: true`.
- No regression: `bun run test`, `bun run typecheck`, Docker image healthy.

## 8. Metrics to watch

| Metric | Why | Target |
|---|---|---|
| `attempts` distribution | prompt/guard health | ≥90% of builds at attempt 1 |
| `dropped` per build | grounding pressure | report, do not target 0 blindly |
| fallback rate | harness quality | <5% of builds |
| extraction latency | demo reliability | <15 s for a 30-minute lecture |

## 9. How to change this safely

1. Change a prompt → bump `PROMPT_VERSION`.
2. Add a guard → add a unit test for the failure it catches, and decide whether it is repair (script) or
   feedback (model).
3. Add an ingest tool → route it through the same pipeline; never let it bypass grounding.
4. Never reintroduce a user-facing "please retry" for model output; fix the harness instead.

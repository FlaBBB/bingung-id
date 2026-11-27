# Data model (draft — not final, no code yet)

The Drizzle schema (PostgreSQL) lands in `apps/api/src/lib/db/schema.ts` once this is agreed. Nothing here is implemented.

## Entities

**User** — L1: lightweight account / pseudonym, no personal data required. L2: lecturer account.
`id, handle (pseudonym), role (student|lecturer), createdAt`

**Class** (L2) — `id, lecturerId, name, joinCode, term, createdAt`
`joinCode` is short and class-scoped, not a global session code.

**Material** — one uploaded file or one recording attached to a session (or a class in L2).
`id, sourceType (file|recording|pasted_text), storageRef, transcript, uploadedBy, createdAt`
Recordings are deleted once the map is generated. Store `deletedAt` explicitly so privacy claims are checkable.

**ReferenceMap** — the AI-drafted map. **Frozen after generation** — never auto-regenerated.
`id, materialId, status (ai_draft|lecturer_approved), frozenAt, modelUsed, promptVersion, classId?`
`status = lecturer_approved` → becomes the *goal map* for L2 sessions.

**Concept** — a node in a map. `id, mapId, label, aliases[], createdAt`
Labels are editable by students; `aliases` records the original AI label so edits stay auditable.

**Proposition** — an edge between concepts. `id, mapId, fromConceptId, toConceptId, verb, createdAt`
A relation is one directed triple `(from, verb, to)`. Matching for scoring is on the normalised triple.

**Kit** — the shuffled set of concepts + propositions handed to the student (M4).
`id, mapId, conceptIds[], propositionIds[]` (generated once, stored so every student sees the same kit)

**Session** — one run of M5–M10.
`id, userId, mapId, classId?, state (pre_test|study|map_1|feedback|map_n|post_test|done), startedAt, finishedAt`

**TestItem** — an MC question. `id, mapId, phase (pre|post), topic, stem, options[], misconceptionTags`

**Option** — `id, itemId, text, isCorrect, misconceptionId?` — every wrong option carries a misconception.

**TestAnswer** — `id, sessionId, itemId, optionId, confidence (confident|unsure), correct, createdAt`
`correct` is **derived from `optionId`**, not trusted from the client.

**MapAttempt** — one structure-check submission.
`id, sessionId, iteration, submittedPropositions[], confidence?, createdAt`
Scoring output (`Resolution`, `FeedbackItem`) is derived and stored separately so it can be recomputed without touching the raw attempt.

**Resolution** — per proposition comparison for an attempt.
`id, mapAttemptId, propositionKey, verdict (correct|missing|excessive)`

**FeedbackItem** — targeted feedback delivered after an attempt.
`id, sessionId, source (test|map), misconceptionId?, resolutionId?, body, shownAt`

**Misconception** — reusable catalogue entry. `id, topic, statement, explanation, createdAt`

**Result** — the final M11 artefact. `id, sessionId, preScore, postScore, mapScoreIter1, mapScoreIterN, resolvedMisconceptionIds[], persistingMisconceptionIds[], computedAt`
Store the numbers — never recompute them at render time from stale data.

## Rules the schema must enforce

1. `ReferenceMap` is immutable after `frozenAt` — structure edits are rejected at the API layer, labels only.
2. `TestAnswer.correct` and every score are server-derived. The client never sends a score.
3. Every `Result` number is traceable to rows (`TestAnswer` / `Resolution`). No number rendered without a backing query.
4. Recordings and personal data are deletion-scoped to a semester.

## Deliberately undecided

- Whether `Session` can exist without a `UserId` (fully anonymous L1) or always needs a pseudonym row.
- Whether confidence is stored on `MapAttempt` (open question 4) — schema allows it, product may not use it.
- Empty-map handling (open question 6): `MapAttempt` with zero propositions is currently legal; whether it scores 0 or is flagged `not_attempted` is undecided.

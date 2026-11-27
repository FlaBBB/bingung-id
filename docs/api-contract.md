# API contract (draft — not final, no code yet)

Elysia route groups live under `apps/api/src/routes/`. Every mutation validates its body with Elysia's `t` schemas (shared ones in `apps/api/src/lib/schema/`).

**Invariant:** the LLM drafts content; it never produces a score. All scoring is deterministic code in `apps/api/src/lib/scoring/`.

| Method | Route | Purpose | Layer | Input | Output |
|---|---|---|---|---|---|
| POST | `/api/materi` | upload file or pasted text | L1 | multipart / `{ text }` | `{ materialId }` |
| POST | `/api/materi/transkrip` | upload recording → transcript | L1 | multipart audio | `{ transcript }` |
| POST | `/api/draft` | run extraction → draft map + items | L1 | `{ materialId }` | `{ referenceMapId, conceptCount, propositionCount, itemCount }` |
| PATCH | `/api/draft/label` | rename a concept label | L1 | `{ conceptId, label }` | `{ ok }` — structure edits rejected here |
| POST | `/api/draft/freeze` | freeze the map | L1 | `{ referenceMapId }` | `{ kitId }` |
| POST | `/api/kit` | fetch kit for a session | L1 | `{ sessionId }` | `{ concepts[], propositions[] }` |
| POST | `/api/sesi` | start a session | L1 | `{ referenceMapId, classId? }` | `{ sessionId, state }` |
| POST | `/api/jawaban` | submit a test answer | L1 | `{ sessionId, itemId, optionId, confidence }` | `{ correct, misconceptionId? }` |
| POST | `/api/peta` | submit a map attempt | L1 | `{ sessionId, iteration, propositions[] }` | `{ mapScore, correct, missing, excessive }` |
| GET | `/api/hasil/:sessionId` | personal result | L1 | — | `{ preScore, postScore, mapDelta, resolved[], persisting[], disclaimer }` |
| POST | `/api/kelas` | create class | L2 | `{ name, term }` | `{ classId, joinCode }` |
| POST | `/api/kelas/join` | join with code | L2 | `{ joinCode }` | `{ classId }` |
| PATCH | `/api/draft/approve` | lecturer approves map + items → goal map | L2 | `{ referenceMapId }` | `{ goalMapId }` |
| GET | `/api/kelas/:classId/topic-map` | anonymous class aggregate | L2 | — | `{ topics[] }` |

## Response rules

- Every response that carries a score also carries its basis: `{ score, basis: 'ai_reference' | 'lecturer_approved' }`.
- `/api/hasil` always includes the unverified-reference disclaimer string when `basis === 'ai_reference'`. The UI renders what the API returns; it does not hardcode the label.
- No endpoint returns another student's individual answers. Class aggregates are anonymous and small-count-suppressed (suppress groups under n = 5).
- `/api/draft` is idempotent per `materialId` once frozen — a second call returns the existing map, never regenerates (risk: unstable AI output).
